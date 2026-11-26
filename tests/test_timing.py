"""A question waits for everyone still in the room (P4d playtest: timing felt rushed)."""
import random

from backend import soundtrack
from backend.game import ANSWER_FALLBACK, AWAY_SECONDS, BASE_POINTS, Room
from backend.samples import SAMPLES, sample_profile


def quiz_room(n=3, seed=4):
    room = Room(code="TIME")
    players = [room.add_player(s["name"], sample_profile(s), "sample") for s in SAMPLES[:n]]
    room.settings(length=5)
    room.start(rng=random.Random(seed))
    return room, players


def answerers(room):
    q = room.questions[room.qi]
    return [pid for pid in room.players if pid not in q.subjects]


def test_countdown_ending_does_not_close_the_question():
    room, _ = quiz_room()
    q = room.questions[room.qi]
    first, *rest = answerers(room)
    room.answer(first, q.correct[0])
    # Past the 20s speed window, one player still thinking: stay open.
    room._tick(now=room.started_at + room.seconds + 5)
    assert room.phase == "question"
    # Their late answer still counts, for base points with no speed bonus.
    late_at = room.started_at + room.seconds + 6
    for pid in rest:
        room.answers[pid] = [q.correct[0], late_at]
    room._tick(now=late_at)
    assert room.phase == "reveal"
    late = rest[-1]
    assert room.last_points[late] == BASE_POINTS


def test_everyone_in_reveals_right_away():
    room, _ = quiz_room()
    q = room.questions[room.qi]
    for pid in answerers(room):
        assert room.phase == "question"
        room.answer(pid, q.correct[0])
    assert room.phase == "reveal"


def test_one_afk_player_cannot_freeze_the_game():
    room, _ = quiz_room()
    q = room.questions[room.qi]
    first, *rest = answerers(room)
    room.answer(first, q.correct[0])
    room._tick(now=room.started_at + ANSWER_FALLBACK - 1)
    assert room.phase == "question"
    room._tick(now=room.started_at + ANSWER_FALLBACK + 1)
    assert room.phase == "reveal"


def test_a_player_who_left_is_not_waited_on():
    room, _ = quiz_room()
    q = room.questions[room.qi]
    t0 = room.started_at
    first, gone, *rest = answerers(room) + [None]
    for pid in room.players:
        room.seen(pid, t0)
    # Everyone but `gone` keeps polling; `gone` closed the tab at t0.
    later = t0 + AWAY_SECONDS + 2
    for pid in room.players:
        if pid != gone:
            room.seen(pid, later)
    for pid in [first] + [r for r in rest if r]:
        room.answers[pid] = [q.correct[0], later]
    room._tick(now=later)
    assert room.phase == "reveal"


def test_a_player_still_polling_is_waited_on():
    room, _ = quiz_room()
    q = room.questions[room.qi]
    t0 = room.started_at
    first, *rest = answerers(room)
    later = t0 + AWAY_SECONDS + 2
    for pid in room.players:
        room.seen(pid, later)
    room.answers[first] = [q.correct[0], later]
    room._tick(now=later)
    assert room.phase == "question"


def song_room(n=3, seed=5):
    room = Room(code="SONG")
    players = [room.add_player(s["name"], sample_profile(s), "sample") for s in SAMPLES[:n]]
    room.settings(length=5)
    room.start(rng=random.Random(seed))
    while room.questions[room.qi].kind != "song":
        room.next()
        room.next()
    return room, players


def test_soundtrack_pick_and_vote_wait_past_the_countdown():
    room, players = song_room(3)
    a, b, c = players
    room.pick_song(a.id, soundtrack.deck(a.profile)[0])
    room._tick(now=room.started_at + soundtrack.PICK_SECONDS + 5)
    assert room.step == "pick"
    room.pick_song(b.id, soundtrack.deck(b.profile)[0])
    room.pick_song(c.id, soundtrack.deck(c.profile)[0])
    assert room.step == "vote"
    opts = {room.song_owner[o["id"]]: o["id"] for o in room.song_options}
    room.answer(a.id, opts[b.id])
    room._tick(now=room.started_at + soundtrack.VOTE_SECONDS + 5)
    assert room.step == "vote"
    room._tick(now=room.started_at + soundtrack.VOTE_FALLBACK + 1)
    assert room.phase == "reveal"


def test_soundtrack_pick_falls_back_for_an_afk_picker():
    room, players = song_room(3)
    room.pick_song(players[0].id, soundtrack.deck(players[0].profile)[0])
    room._tick(now=room.started_at + soundtrack.PICK_FALLBACK + 1)
    assert room.step == "vote"


def test_view_reports_when_the_question_really_closes():
    room, players = quiz_room()
    v = room.view(players[0].id)["question"]
    assert v["time_left"] <= v["seconds"] < v["closes_in"] <= ANSWER_FALLBACK


def test_rules_card_flags_the_first_question_of_each_round_type():
    room, players = quiz_room(3)
    flags = []
    while room.phase != "report":
        v = room.view(players[0].id)["question"]
        flags.append((v["kind"], v["round_start"]))
        room.next()
        room.next()
    starts = [i for i, (_, f) in enumerate(flags) if f]
    first_song = next(i for i, (k, _) in enumerate(flags) if k == "song")
    assert starts == [0, first_song]
