import type { Pass, Profile, Source } from "./profiles";

export type Player = {
  id: string;
  name: string;
  score: number;
  source: Source;
  bot: boolean;
  avatar: string | null;
  streak: number;
  right: number;
  answered: boolean;
  team: "red" | "blue" | null;
  // Song demo: the projector. It hosts and plays the music, never guesses.
  screen?: boolean;
};

export type Mode = "classic" | "wrapped" | "roadtrip" | "decades" | "genres";
export const REACTIONS = ["CALLED IT", "NO WAY", "SUS", "RESPECT"] as const;

export type Option = {
  id: string;
  label: string;
  sub: string;
  image: string | null;
  track_id?: string | null;
  mine?: boolean;
};

export type Track = { name: string; artist: string; image: string | null; id?: string | null };

export type SongCard = Option & {
  owner: string;
  votes: number;
  voters: string[];
  winner: boolean;
  points: number;
  notes: string[];
};

export type Card = {
  id: string;
  title: string;
  color: "red" | "mustard" | "green" | "blue";
  winner: string;
  pid: string;
  stat: string;
};

export type RoomState = {
  code: string;
  phase: "lobby" | "question" | "reveal" | "report";
  version: number;
  host_id: string | null;
  length: number;
  mode: Mode;
  teams: boolean;
  ai: boolean;
  soundtrack: boolean;
  // Class demo: bots are the quiz subjects, everyone else only guesses.
  demo?: boolean;
  // Song demo (/demo): every question is "whose top song is this?" with the
  // song playing on the projector.
  song_demo?: boolean;
  me: string | null;
  team_scores?: { red: number; blue: number };
  season?: Season;
  players: Player[];
  question?: {
    index: number;
    total: number;
    category: "songs" | "artists" | "genre";
    kind: "who" | "pick" | "song";
    text: string;
    hint?: string;
    step?: "pick" | "vote" | "done";
    judge?: string | null;
    deck?: Track[];
    my_pick?: Track | null;
    can_vote?: boolean;
    image: string | null;
    options: Option[];
    // Song demo: the preview the projector plays, and the artist line.
    audio?: string | null;
    sub?: string;
    seconds: number;
    time_left: number;
    elapsed?: number;
    // Seconds until the question closes even if someone hasn't answered.
    closes_in?: number;
    about_me: boolean;
    my_answer: string | null;
    waiting_on: number;
    // First question of the quiz or of Soundtrack: the rules card shows.
    round_start?: boolean;
  };
  reveal?: {
    correct: string[];
    subjects: string[];
    explain: string;
    picks: Record<string, string>;
    points: Record<string, number>;
    reactions: [string, string][];
    song?: { cards: SongCard[]; judge: string | null; missed: string[] };
  };
  cards?: Card[];
};

export type Creds = { pid: string; key: string };

/** A song search result for the class demo, with Apple's 30 second preview when it has one. */
export type DemoHit = { name: string; artist: string; album?: string; image: string | null; preview: string | null; itunes_id: number | null };
/** One of the class demo's hardcoded questions and the clip it will play. */
export type DemoQuestion = {
  id: string;
  person: string;
  kind: "song" | "artists";
  text: string;
  sub: string;
  name: string;
  artist: string;
  preview: string | null;
  image: string | null;
  track: string | null;
  track_artist: string | null;
  picked: boolean;
};
export type Setlist = { people: string[]; questions: DemoQuestion[] };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let detail = "Something went wrong. Try again.";
    try {
      const body: unknown = await res.json();
      if (
        body &&
        typeof body === "object" &&
        "detail" in body &&
        typeof body.detail === "string"
      )
        detail = body.detail;
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: "POST", body: JSON.stringify(body) });

export type Season = { games: number; table: { id: string; name: string; wins: number; points: number; here: boolean }[] };

export const api = {
  joinStatsfm: (code: string, name: string, handle: string) =>
    post<Creds & { name: string; avatar: string | null; profile: Profile; handle: string }>(`/api/rooms/${code}/join-statsfm`, { name, handle }),
  joinProfile: (code: string, name: string, source: Source, profile: Profile, avatar: string | null = null) =>
    post<Creds>(`/api/rooms/${code}/join-profile`, { name, source, profile, avatar }),
  updateProfile: (code: string, c: Creds, source: Source, profile: Profile) => post<RoomState>(`/api/rooms/${code}/profile`, { ...c, source, profile }),
  myProfile: (code: string, c: Creds) => post<Omit<Pass, "saved">>(`/api/rooms/${code}/my-profile`, c),
  create: () => post<{ code: string }>("/api/rooms", {}),
  state: (code: string, c: Creds | null) => call<RoomState>(`/api/rooms/${code}?${new URLSearchParams(c ? { pid: c.pid, key: c.key } : {})}`),
  createDemo: () => post<Creds & { code: string }>("/api/demo", {}),
  setlist: () => call<Setlist>("/api/demo/setlist"),
  demoSearch: (q: string) => call<DemoHit[]>(`/api/demo/song-search?${new URLSearchParams({ q })}`),
  pickClip: (qid: string, hit: DemoHit) => post<Setlist>(`/api/demo/setlist/${qid}`, hit),
  resetClip: (qid: string) => call<Setlist>(`/api/demo/setlist/${qid}`, { method: "DELETE" }),
  joinGuest: (code: string, name: string) => post<Creds>(`/api/rooms/${code}/join-guest`, { name }),
  joinSample: (code: string, name: string, recent: boolean) => post<Creds>(`/api/rooms/${code}/join-sample`, { name, recent }),
  bots: (code: string, c: Creds) => post<RoomState>(`/api/rooms/${code}/bots`, c),
  leave: (code: string, c: Creds) => post<RoomState>(`/api/rooms/${code}/leave`, c),
  kick: (code: string, c: Creds, target: string) => post<RoomState>(`/api/rooms/${code}/kick/${target}`, c),
  settings: (code: string, c: Creds, s: { length?: number; mode?: Mode; teams?: boolean; ai?: boolean; soundtrack?: boolean }) =>
    post<RoomState>(`/api/rooms/${code}/settings`, { ...c, ...s }),
  shuffleTeams: (code: string, c: Creds) => post<RoomState>(`/api/rooms/${code}/shuffle-teams`, c),
  react: (code: string, c: Creds, label: string) => post<RoomState>(`/api/rooms/${code}/react`, { ...c, label }),
  start: (code: string, c: Creds) => post<RoomState>(`/api/rooms/${code}/start`, c),
  answer: (code: string, c: Creds, choice: string) => post<RoomState>(`/api/rooms/${code}/answer`, { ...c, choice }),
  pick: (code: string, c: Creds, t: Track) => post<RoomState>(`/api/rooms/${code}/pick`, { ...c, ...t }),
  searchTracks: (q: string) => call<Track[]>(`/api/search?${new URLSearchParams({ q, kind: "track" })}`),
  next: (code: string, c: Creds) => post<RoomState>(`/api/rooms/${code}/next`, c),
  rematch: (code: string, c: Creds) => post<RoomState>(`/api/rooms/${code}/rematch`, c),
  health: () => call<{ spotify: boolean; ai: boolean; search: boolean; spotify_spots_left: number }>("/api/health"),
  loginUrl: (code: string, name: string, recent: boolean) =>
    `/api/login?${new URLSearchParams({ room: code, name, tz: String(new Date().getTimezoneOffset()), recent: recent ? "1" : "0" })}`,
};

const KEY = (code: string) => `soundcheck:${code}`;

export function loadCreds(code: string): Creds | null {
  try {
    const raw = localStorage.getItem(KEY(code));
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (
      v &&
      typeof v === "object" &&
      "pid" in v &&
      "key" in v &&
      typeof v.pid === "string" &&
      typeof v.key === "string"
    ) {
      return { pid: v.pid, key: v.key };
    }
  } catch {
    // Private mode or blocked storage: the player rejoins.
  }
  return null;
}

export function saveCreds(code: string, c: Creds) {
  try {
    localStorage.setItem(KEY(code), JSON.stringify(c));
  } catch {
    // Storage blocked: creds live only in memory for this tab.
  }
}

export function clearCreds(code: string) {
  try {
    localStorage.removeItem(KEY(code));
  } catch {
    // Nothing stored to clear.
  }
}
