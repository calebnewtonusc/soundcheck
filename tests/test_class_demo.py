from fastapi.testclient import TestClient

from backend import main


def test_class_demo_quizzes_the_team_and_ranks_only_guessers():
    main.creates.clear()
    with TestClient(main.app) as c:
        code = c.post("/api/demo").json()["code"]
        host = c.post(f"/api/rooms/{code}/join-guest", json={"name": "Host"}).json()
        guests = [c.post(f"/api/rooms/{code}/join-guest", json={"name": f"Student {i}"}).json() for i in range(2)]
        everyone = [host] + guests
        state = c.get(f"/api/rooms/{code}", params=host).json()
        assert state["demo"] and state["host_id"] == host["pid"]
        team = {p["id"] for p in state["players"] if p["bot"]}
        assert len(team) == len(main.DEMO_TEAM)

        r = c.post(f"/api/rooms/{code}/start", json=host)
        assert r.status_code == 200, r.text
        state = r.json()
        total = state["question"]["total"]
        assert total >= 5
        for _ in range(total):
            q = state["question"]
            assert q["kind"] != "song"
            assert q["waiting_on"] == len(everyone)
            # Every question is about the team, never a classmate.
            room = main.rooms[code]
            assert set(room.questions[room.qi].subjects) <= team
            opts = list(team) if q["kind"] == "who" else [o["id"] for o in q["options"]]
            for i, cr in enumerate(everyone):
                state = c.post(f"/api/rooms/{code}/answer", json={**cr, "choice": opts[i % len(opts)]}).json()
            assert state["phase"] == "reveal"
            state = c.post(f"/api/rooms/{code}/next", json=host).json()
        assert state["phase"] == "report"
        scores = main.rooms[code].history[-1]["scores"]
        assert set(scores) == {cr["pid"] for cr in everyone}


def test_name_only_join_is_demo_only():
    main.creates.clear()
    with TestClient(main.app) as c:
        code = c.post("/api/rooms").json()["code"]
        assert c.post(f"/api/rooms/{code}/join-guest", json={"name": "X"}).status_code == 400
