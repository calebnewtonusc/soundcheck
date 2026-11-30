"""Class demo (2026-12): ten questions about the team's real listening, two each.

Every question plays a 30 second preview out loud on the projector. The
previews come from Apple's iTunes Search API: free, no key, and the clip is
Apple's pick from the middle of the song, usually the hook. (Spotify stopped
giving preview clips to new apps in late 2024.)

The questions are hardcoded below. Which recording plays is looked up when
the server starts and can be swapped at /demo/setlist if a lookup lands on
the wrong version; swaps are kept in a JSON file and in Supabase when it's
set up, so a restart or a deploy keeps them.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import threading
import time
from pathlib import Path

import httpx

log = logging.getLogger("soundcheck.demo_songs")

PEOPLE = ["Caleb", "Maia", "Sam", "Mia", "Kaylie"]


def _song(qid: str, person: str, name: str, artist: str, itunes_id: int | None = None) -> dict:
    return {"id": qid, "person": person, "kind": "song", "text": f"Whose top song is “{name}”?",
            "sub": f"by {artist}", "name": name, "artist": artist, "itunes_id": itunes_id,
            "explain": f"“{name}” by {artist} is {person}'s top song."}


def _artists(qid: str, person: str, artists: list[str], name: str, artist: str, itunes_id: int | None = None) -> dict:
    listed = f"{', '.join(artists[:-1])} and {artists[-1]}"
    return {"id": qid, "person": person, "kind": "artists", "text": f"Whose top 3 artists are {listed}?",
            "sub": f"Playing {name} by {artist}", "name": name, "artist": artist, "itunes_id": itunes_id,
            "explain": f"{person}'s top 3 artists are {listed}."}


# The order they play in: songs and artists alternate, nobody twice in a row.
QUESTIONS = [
    _song("maia-song", "Maia", "Virtual Insanity", "Jamiroquai"),
    _artists("caleb-artists", "Caleb", ["Stevie Wonder", "Daft Punk", "Quadeca"], "Superstition", "Stevie Wonder"),
    _song("sam-song", "Sam", "make believe", "jigitz", itunes_id=1773406990),
    _artists("kaylie-artists", "Kaylie", ["Dean Blunt", "Alice in Chains", "Nujabes"], "Feather", "Nujabes"),
    _song("mia-song", "Mia", "It Ain't Me Babe", "Bob Dylan"),
    _artists("maia-artists", "Maia", ["Cavetown", "Frank Sinatra", "Toby Fox"], "Lemon Boy", "Cavetown"),
    _song("caleb-song", "Caleb", "Climb", "Will Reagan"),
    _artists("mia-artists", "Mia", ["Magdalena Bay", "Zach Bryan", "Olivia Dean"], "Image", "Magdalena Bay"),
    _song("kaylie-song", "Kaylie", "Sludge Factory", "Alice in Chains"),
    _artists("sam-artists", "Sam", ["Fred again..", "Mac Miller", "Yeat"], "Delilah (pull me out of this)", "Fred again.."),
]
BY_ID = {q["id"]: q for q in QUESTIONS}

# Saved through the rooms table under a code a real room can never get
# (room codes never use O), so it rides the same snapshot and restore path.
STORE_CODE = "SONG"
FILE = Path(os.environ.get("DEMO_SONGS_FILE") or Path(__file__).resolve().parent.parent / "data" / "demo_clips.json")

ITUNES = "https://itunes.apple.com"
PREVIEW = re.compile(r"^https://audio-ssl\.itunes\.apple\.com/[\w./%-]+$")
ART = re.compile(r"^https://is[1-5]-ssl\.mzstatic\.com/[\w./%,-]+$")

_lock = threading.RLock()
_found: dict[str, dict] = {}  # question id -> the clip a lookup found
_picked: dict[str, dict] = {}  # question id -> a clip someone chose at /demo/setlist
_version = 0
_saved_version = 0
_resolving: asyncio.Lock | None = None


def clip(qid: str) -> dict | None:
    with _lock:
        return _picked.get(qid) or _found.get(qid)


def setlist() -> list[dict]:
    """Every question with the clip it will play (preview None when none was found)."""
    out = []
    for q in QUESTIONS:
        c = clip(q["id"]) or {}
        out.append({**q, "preview": c.get("preview"), "image": c.get("image"),
                    "track": c.get("name"), "track_artist": c.get("artist"), "picked": q["id"] in _picked})
    return out


def view() -> dict:
    return {"people": PEOPLE, "questions": setlist()}


def pick(qid: str, name: str, artist: str, image: str | None, preview: str | None, itunes_id: int | None) -> None:
    global _version
    if qid not in BY_ID:
        raise ValueError("No question with that id.")
    if not preview or not PREVIEW.match(preview):
        raise ValueError("That one has no preview to play. Pick another.")
    with _lock:
        _picked[qid] = {"name": name.strip()[:200], "artist": artist.strip()[:200], "image": _art(image),
                        "preview": preview, "itunes_id": itunes_id, "at": time.time()}
        _version += 1
    _write_file()


def unpick(qid: str) -> None:
    global _version
    with _lock:
        if _picked.pop(qid, None) is not None:
            _version += 1
    _write_file()


def clear() -> None:
    """Tests only."""
    global _version
    with _lock:
        _found.clear()
        _picked.clear()
        _version += 1


def set_found(qid: str, c: dict) -> None:
    """Tests only: pretend a lookup found this clip."""
    with _lock:
        _found[qid] = c


# --- persistence ------------------------------------------------------------
def snapshot() -> dict:
    with _lock:
        return {"code": STORE_CODE, "kind": "demo_clips", "picked": dict(_picked), "version": _version}


def restore(d: dict) -> None:
    """Take saved swaps, unless this process already has some."""
    global _version, _saved_version
    picked = d.get("picked")
    if not isinstance(picked, dict):
        return
    with _lock:
        if _picked:
            return
        for qid, c in picked.items():
            if qid in BY_ID and isinstance(c, dict) and PREVIEW.match(str(c.get("preview") or "")):
                _picked[qid] = c
        _version = _saved_version = int(d.get("version") or 0)


def load_file() -> None:
    try:
        restore(json.loads(FILE.read_text()))
    except (OSError, ValueError):
        pass


def _write_file() -> None:
    try:
        FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(snapshot(), indent=1))
        tmp.replace(FILE)
    except OSError as e:
        log.warning("couldn't write %s: %s", FILE, e)


def dirty() -> bool:
    return _version != _saved_version


def mark_saved(version: int) -> None:
    global _saved_version
    _saved_version = version


# --- catalog ----------------------------------------------------------------
def _art(url: str | None) -> str | None:
    if not url or not ART.match(url):
        return None
    # The 100px thumbnail Apple returns scales to any size by its file name.
    return re.sub(r"/\d+x\d+bb\.(jpg|png)$", r"/600x600bb.\1", url)


def _hit(r: dict) -> dict | None:
    if r.get("kind") != "song" or not r.get("trackName"):
        return None
    return {
        "name": str(r["trackName"])[:200],
        "artist": str(r.get("artistName") or "?")[:200],
        "album": str(r.get("collectionName") or "")[:200],
        "image": _art(r.get("artworkUrl100")),
        "preview": r.get("previewUrl") if PREVIEW.match(str(r.get("previewUrl") or "")) else None,
        "itunes_id": r.get("trackId") if isinstance(r.get("trackId"), int) else None,
    }


async def _get(path: str, params: dict) -> list[dict]:
    async with httpx.AsyncClient(timeout=8) as c:
        r = await c.get(f"{ITUNES}/{path}", params={**params, "country": "US"})
    r.raise_for_status()
    # Apple serves this as text/javascript.
    out = [_hit(x) for x in json.loads(r.text).get("results", [])]
    return [h for h in out if h]


async def search(q: str, limit: int = 8) -> list[dict]:
    return await _get("search", {"term": q, "media": "music", "entity": "song", "limit": limit})


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def best(hits: list[dict], name: str, artist: str) -> dict | None:
    """The closest catalog match with a preview: right artist, right title, original over live and remixes."""
    want_n, want_a = _norm(name), _norm(artist)

    def score(h: dict) -> tuple:
        n, a = _norm(h["name"]), _norm(h["artist"])
        extra = any(w in n for w in ("remix", "karaoke", "instrumental", "cover", "sped up", "slowed"))
        return (want_a in a or a in want_a, n == want_n or n.startswith(want_n), not extra, "live" not in n)

    hits = [h for h in hits if h["preview"]]
    if not hits:
        return None
    top = max(hits, key=score)
    s = score(top)
    return top if s[0] and s[1] else None


async def find(q: dict) -> dict | None:
    """Look up the recording a question plays."""
    try:
        if q.get("itunes_id"):
            hits = await _get("lookup", {"id": q["itunes_id"], "entity": "song"})
            hit = best(hits, q["name"], q["artist"])
            if hit:
                return hit
        return best(await search(f"{q['name']} {q['artist']}"[:100], limit=15), q["name"], q["artist"])
    except (httpx.HTTPError, ValueError) as e:
        log.warning("lookup for %s failed: %s", q["id"], e)
        return None


async def resolve() -> None:
    """Find a clip for every question that doesn't have one yet. Safe to call often."""
    global _resolving
    if _resolving is None:
        _resolving = asyncio.Lock()
    async with _resolving:
        missing = [q for q in QUESTIONS if not clip(q["id"])]
        # Apple allows about 20 lookups a minute; ten in a burst is fine.
        for q, hit in zip(missing, await asyncio.gather(*(find(q) for q in missing))):
            if hit:
                with _lock:
                    _found[q["id"]] = hit


def game_pool() -> list[dict]:
    """What the room turns into questions."""
    return [{"person": q["person"], "text": q["text"], "sub": q["sub"], "explain": q["explain"],
             "topic": q["id"], "preview": q["preview"], "image": q["image"]} for q in setlist()]
