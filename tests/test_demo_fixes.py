"""Fixes from the 11/28 live attack before the class demo (about 30 phones in one room)."""
import random

import pytest

from backend.game import AWAY_SECONDS, BASE_POINTS, MAX_PLAYERS, RULES_GRACE, SPEED_POINTS, Room
from backend.samples import SAMPLES, sample_profile


def profile(i):
    return sample_profile(SAMPLES[i % len(SAMPLES)])


def started(n=4, seed=3):
    room = Room(code="DEMO")
    ps = [room.add_player(f"P{i}", profile(i), "sample") for i in range(n)]
    room.settings(length=5)
    room.start(rng=random.Random(seed))
    return room, ps


def test_a_class_of_30_fits_and_the_cap_still_holds():
    room = Room(code="CLAS")
    for i in range(MAX_PLAYERS):
        room.add_player(f"S{i}", profile(i), "sample")
    assert len(room.players) == MAX_PLAYERS >= 30
    with pytest.raises(ValueError):
        room.add_player("One too many", profile(0), "sample")


def answer_at(room, offset):
    q = room.questions[room.qi]
    pid = next(p for p in room.players if p not in q.subjects)
    room.answers[pid] = [q.correct[0], room.started_at + offset]
    return pid


def test_rules_card_seconds_do_not_eat_the_speed_bonus():
    room, _ = started()
    assert room.grace == RULES_GRACE
    pid = answer_at(room, RULES_GRACE)  # answered the moment the card closed
    room._reveal()
    assert room.last_points[pid] == BASE_POINTS + SPEED_POINTS


def test_later_questions_get_no_grace():
    room, _ = started()
    room._reveal()
    room.next()
    assert room.phase == "question" and room.qi == 1
    assert room.grace == 0
    pid = answer_at(room, RULES_GRACE)
    room._reveal()
    assert room.last_points[pid] < BASE_POINTS + SPEED_POINTS


def test_view_hides_the_grace_but_reports_real_elapsed():
    room, ps = started()
    q = room.view(ps[0].id)["question"]
    assert q["time_left"] == room.seconds
    assert q["elapsed"] <= 1


def test_host_who_went_away_hands_over_mid_game():
    room, ps = started()
    host, other = ps[0].id, ps[1].id
    assert room.host_id == host
    t = room.started_at
    room.seen(host, t)
    room.seen(other, t + AWAY_SECONDS + 1)
    assert room.host_id == other


def test_host_still_here_keeps_hosting():
    room, ps = started()
    host, other = ps[0].id, ps[1].id
    t = room.started_at
    room.seen(host, t)
    room.seen(other, t + AWAY_SECONDS - 1)
    assert room.host_id == host


def test_no_handover_in_the_lobby():
    room = Room(code="LOBY")
    a = room.add_player("A", profile(0), "sample")
    b = room.add_player("B", profile(1), "sample")
    room.seen(a.id, 100.0)
    room.seen(b.id, 100.0 + AWAY_SECONDS + 5)
    assert room.host_id == a.id


def _who_room(n):
    room = Room(code="KNOW")
    for i in range(n):
        room.add_player(f"K{i}", profile(i), "sample")
    room.settings(length=5)
    room.start(rng=random.Random(1))
    for _ in range(12):
        q = room.questions[room.qi]
        if q.kind != "song" and q.subjects:
            return room, q
        room._reveal()
        room.next()
    pytest.skip("no question about a player in this seed")


def test_being_guessed_is_capped_in_a_big_room():
    from backend.game import KNOWN_CAP
    room, q = _who_room(30)
    for pid in room.players:
        if pid not in q.subjects:
            room.answers[pid] = [q.correct[0], room.started_at + 1]
    room._reveal()
    assert room.last_points[q.subjects[0]] == KNOWN_CAP


def test_small_room_known_points_unchanged():
    from backend.game import KNOWN_POINTS
    room, q = _who_room(4)
    guessers = [pid for pid in room.players if pid not in q.subjects][:2]
    for pid in guessers:
        room.answers[pid] = [q.correct[0], room.started_at + 1]
    room._reveal()
    assert room.last_points[q.subjects[0]] == KNOWN_POINTS * 2
