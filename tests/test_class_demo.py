from fastapi.testclient import TestClient

from backend import demo_songs, main

PREVIEW = "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/a/b/c.m4a"
ART = "https://is3-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg"


def _setup(tmp_path, monkeypatch, found=True):
    main.creates.clear()
    main.song_edits.clear()
    monkeypatch.setattr(demo_songs, "FILE", tmp_path / "clips.json")

    async def offline(q):
        return None

    monkeypatch.setattr(demo_songs, "find", offline)
    demo_songs.clear()
    if found:
        for q in demo_songs.QUESTIONS:
            demo_songs.set_found(q["id"], {"name": q["name"], "artist": q["artist"], "image": None, "preview": PREVIEW})


def test_ten_questions_two_per_person_alternating():
    qs = demo_songs.QUESTIONS
    assert len(qs) == 10
    for person in demo_songs.PEOPLE:
        mine = [q for q in qs if q["person"] == person]
        assert {q["kind"] for q in mine} == {"song", "artists"}
    assert all(a["person"] != b["person"] for a, b in zip(qs, qs[1:]))
    assert qs[0]["text"] == "Whose top song is “Virtual Insanity”?"
    assert next(q for q in qs if q["id"] == "kaylie-artists")["text"] == "Whose top 3 artists are Dean Blunt, Alice in Chains and Nujabes?"


def test_best_match_prefers_right_artist_and_original():
    hits = [
        {"name": "Virtual Insanity (Karaoke Version)", "artist": "Karaoke Kings", "preview": PREVIEW},
        {"name": "Virtual Insanity (Live)", "artist": "Jamiroquai", "preview": PREVIEW},
        {"name": "Virtual Insanity (Remastered 2013)", "artist": "Jamiroquai", "preview": PREVIEW},
        {"name": "Virtual Insanity", "artist": "Jamiroquai", "preview": None},
    ]
    assert demo_songs.best(hits, "Virtual Insanity", "Jamiroquai")["name"] == "Virtual Insanity (Remastered 2013)"
    assert demo_songs.best(hits[:1], "Virtual Insanity", "Jamiroquai") is None


def test_setlist_swap_keeps_and_resets(tmp_path, monkeypatch):
    _setup(tmp_path, monkeypatch)
    with TestClient(main.app) as c:
        v = c.get("/api/demo/setlist").json()
        assert len(v["questions"]) == 10 and all(q["preview"] == PREVIEW for q in v["questions"])
        other = PREVIEW.replace("c.m4a", "d.m4a")
        r = c.post("/api/demo/setlist/mia-song", json={"name": "It Ain't Me Babe", "artist": "Bob Dylan", "preview": other, "image": ART})
        q = next(q for q in r.json()["questions"] if q["id"] == "mia-song")
        assert q["preview"] == other and q["picked"] and q["image"].endswith("/600x600bb.jpg")
        assert c.post("/api/demo/setlist/mia-song", json={"name": "x", "artist": "y", "preview": "https://evil.example/a.m4a"}).status_code == 400
    # The swap is on disk, so a restart keeps it.
    demo_songs.clear()
    demo_songs.load_file()
    assert demo_songs.clip("mia-song")["preview"] == other
    with TestClient(main.app) as c:
        q = next(q for q in c.delete("/api/demo/setlist/mia-song").json()["questions"] if q["id"] == "mia-song")
        assert not q["picked"]


def test_demo_plays_ten_questions_ranks_by_right_and_ends_on_podium(tmp_path, monkeypatch):
    _setup(tmp_path, monkeypatch)
    with TestClient(main.app) as c:
        screen = c.post("/api/demo").json()
        code = screen.pop("code")
        state = c.get(f"/api/rooms/{code}", params=screen).json()
        assert state["song_demo"] and state["host_id"] == screen["pid"]
        assert c.post(f"/api/rooms/{code}/start", json=screen).status_code == 400  # nobody's joined yet

        guests = [c.post(f"/api/rooms/{code}/join-guest", json={"name": f"Student {i}"}).json() for i in range(3)]
        state = c.get(f"/api/rooms/{code}", params=screen).json()
        assert state["host_id"] == screen["pid"]  # a student joining doesn't take the controls
        team = {p["name"]: p["id"] for p in state["players"] if p["bot"]}
        assert set(team) == set(demo_songs.PEOPLE)

        state = c.post(f"/api/rooms/{code}/start", json=screen).json()
        assert state["question"]["total"] == 10
        for i, want in enumerate(demo_songs.QUESTIONS):
            q = state["question"]
            assert q["text"] == want["text"] and q["audio"] == PREVIEW and q["sub"] == want["sub"]
            assert q["waiting_on"] == len(guests)  # the screen never counts as a voter
            subject = team[want["person"]]
            wrong = next(pid for pid in team.values() if pid != subject)
            # Student 0 gets everything, student 1 every other one, student 2 nothing.
            for g, right in zip(guests, (True, i % 2 == 0, False)):
                state = c.post(f"/api/rooms/{code}/answer", json={**g, "choice": subject if right else wrong}).json()
            assert state["phase"] == "reveal"
            state = c.post(f"/api/rooms/{code}/next", json=screen).json()
        assert state["phase"] == "report"
        cards = {c["title"]: c["winner"] for c in state["cards"]}
        assert cards == {"1st Place": "Student 0", "2nd Place": "Student 1", "Most Consistent": "Student 0"}
        right = {p["name"]: p["right"] for p in state["players"] if not p["bot"]}
        assert right == {"Screen": 0, "Student 0": 10, "Student 1": 5, "Student 2": 0}
        assert main.rooms[code].history[-1]["winner"] == guests[0]["pid"]


def test_vote_closes_when_the_clock_runs_out(tmp_path, monkeypatch):
    _setup(tmp_path, monkeypatch, found=False)
    with TestClient(main.app) as c:
        screen = c.post("/api/demo").json()
        code = screen.pop("code")
        c.post(f"/api/rooms/{code}/join-guest", json={"name": "Quiet student"})
        state = c.post(f"/api/rooms/{code}/start", json=screen).json()
        # No clip found: the question still runs, just without sound.
        assert state["question"]["audio"] is None
        room = main.rooms[code]
        room.started_at -= room.seconds + room.grace + 1
        assert c.get(f"/api/rooms/{code}", params=screen).json()["phase"] == "reveal"
