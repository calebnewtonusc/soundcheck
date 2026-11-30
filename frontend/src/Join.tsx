import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, type Creds, type RoomState } from "./api";
import {
  forgetPass,
  loadPass,
  passAge,
  savePass,
  type Pass,
  type Profile,
  type Source,
} from "./profiles";
import { StatsConnect, TasteBuilder } from "./Taste";
import { Avatar, Button, Page, Slide, Star, Wordmark } from "./ui";

const READS = [
  {
    scope: "Top tracks and artists",
    detail: "Your last 4 weeks and last 12 months. Every question starts here.",
  },
  {
    scope: "Recently played",
    detail:
      "Your last 50 plays and what hour they happened. Powers the on-repeat, last-song and late-night questions.",
  },
];
const NEVER = [
  "Your playlists, likes or follows",
  "Your email, password or payment info",
  "Playing, pausing or changing anything",
];

export const SOURCE_LABEL: Record<Source, string> = {
  picks: "Quick picks",
  export: "Spotify data upload",
  spotify: "Spotify login",
  sample: "Sample listener",
  statsfm: "Spotify via stats.fm",
  guest: "Guessing only",
};

type JoinProps = {
  code: string;
  state: RoomState;
  onJoined: (c: Creds) => void;
  onError: (m: string) => void;
  blocked?: string | null;
};

export function Join({ code, state, onJoined, onError, blocked = null }: JoinProps) {
  const [pass, setPass] = useState<Pass | null>(() => loadPass());
  const [name, setName] = useState(() => loadPass()?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState(true);
  const [health, setHealth] = useState({ spotify: false, search: true, spotsLeft: 0 });
  const [builder, setBuilder] = useState<"picks" | "export" | "statsfm" | null>(null);
  const [showSpotify, setShowSpotify] = useState(false);
  // P4d testing 11/22: joining scored 3.8/5, two of five testers gave it a 2.
  // One default path in, the rest behind this toggle.
  const [more, setMore] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.health().then(
      (h) => setHealth({ spotify: h.spotify, search: h.search, spotsLeft: h.spotify_spots_left }),
      () => setHealth({ spotify: false, search: false, spotsLeft: 0 }),
    );
    if (!loadPass() && window.matchMedia("(pointer: fine)").matches)
      inputRef.current?.focus();
  }, []);

  const started = state.phase !== "lobby";
  const named = name.trim().length > 0;
  const [nudge, setNudge] = useState(false);

  function needName(then: () => void) {
    if (named) {
      setNudge(false);
      then();
      return;
    }
    setNudge(true);
    inputRef.current?.focus();
  }

  async function joinWith(
    source: Source,
    profile: Profile,
    through?: string,
    avatar: string | null = null,
    who = name.trim(),
  ) {
    if (!who) {
      onError("Add your name first.");
      return;
    }
    setBusy(true);
    try {
      const c = await api.joinProfile(code, who, source, profile, avatar);
      savePass({
        name: who,
        avatar,
        source,
        profile,
        saved: Date.now(),
        through,
      });
      onJoined(c);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't join.");
      setBusy(false);
    }
  }

  async function joinStats(handle: string, who = name.trim()) {
    setBusy(true);
    try {
      const r = await api.joinStatsfm(code, who, handle);
      savePass({ name: r.name, avatar: r.avatar, source: "statsfm", profile: r.profile, saved: Date.now(), handle: r.handle });
      onJoined({ pid: r.pid, key: r.key });
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't connect.");
      setBusy(false);
    }
  }

  async function guest() {
    if (!named) return;
    setBusy(true);
    try {
      onJoined(await api.joinGuest(code, name.trim()));
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't join.");
      setBusy(false);
    }
  }

  async function sample() {
    if (!named) return;
    setBusy(true);
    try {
      onJoined(await api.joinSample(code, name.trim(), recent));
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't join.");
      setBusy(false);
    }
  }

  function spotify(e: FormEvent) {
    e.preventDefault();
    if (!named || !health.spotify) return;
    setBusy(true);
    window.location.href = api.loginUrl(code, name.trim(), recent);
  }

  // The projector in a song demo room is not a friend who joined.
  const shown = state.players.filter((p) => !p.screen);

  return (
    <Page>
      <Slide
        tone="red"
        className="flex min-h-[calc(100dvh-24px)] flex-col justify-center px-6 py-16 sm:min-h-[calc(100dvh-48px)] sm:px-[10%]"
      >
        <div className="rise mx-auto flex w-full max-w-lg flex-col gap-8">
          <Wordmark stacked className="text-[clamp(40px,5vw,64px)]" />
          <div className="min-w-0 border-y-2 border-cream/30 py-5">
            <p className="caps text-[14px] opacity-80">You're joining room</p>
            <p className="display text-[clamp(56px,8vw,96px)] tracking-[0.04em]">
              {code}
            </p>
            {shown.length > 0 ? (
              <div className="mt-5 flex items-center gap-3">
                <div className="flex -space-x-3">
                  {shown.slice(0, 6).map((p, i) => (
                    <Avatar
                      key={p.id}
                      name={p.name}
                      src={p.avatar}
                      index={i}
                      className="h-11 w-11 text-[20px] ring-4 ring-red"
                    />
                  ))}
                </div>
                <p className="caps text-[clamp(15px,1.5vw,20px)]">
                  {shown.length === 1
                    ? `${shown[0].name} is here`
                    : `${shown.length} friends are here`}
                </p>
              </div>
            ) : (
              <p className="caps mt-3 text-[clamp(15px,1.6vw,22px)]">
                You're first in.
              </p>
            )}
            {state.season && state.season.games > 0 && (
              <p className="caps mt-4 text-[14px] opacity-85">
                {state.season.games}{" "}
                {state.season.games === 1 ? "game" : "games"} played here.{" "}
                {state.season.table[0]?.name} leads the season.
              </p>
            )}
          </div>

          <form
            onSubmit={spotify}
            className="flex w-full min-w-0 flex-col gap-6"
          >
            {blocked !== null && <RequestAccess code={code} name={blocked || name} />}

            {started ? (
              <p className="caps text-[18px]">
                This game already started. Hang tight for the rematch.
              </p>
            ) : state.demo ? (
              <div className="flex flex-col gap-4">
                <label htmlFor="guest-name" className="caps text-[15px]">
                  Your name
                </label>
                <input
                  id="guest-name"
                  ref={inputRef}
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 20))}
                  placeholder="NAME"
                  autoComplete="off"
                  className="caps min-h-12 rounded-full border-2 border-cream/80 bg-transparent px-6 text-[18px] text-cream placeholder:text-cream/55 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream"
                />
                <Button type="button" disabled={busy || !named} onClick={guest}>
                  {busy ? "Joining" : "Join and guess"}
                </Button>
                <p className="font-mono text-[12px] leading-relaxed opacity-85">
                  {state.song_demo
                    ? "No music needed. A song from the team's top songs plays on the big screen, you vote whose it is. Right and fast tops the leaderboard."
                    : "No music needed. Every question is about the team's taste. Guess right, fast, to top the leaderboard."}
                </p>
              </div>
            ) : pass && !builder ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-4 rounded-md border-2 border-cream p-4">
                  <Avatar
                    name={pass.name}
                    src={pass.avatar}
                    className="h-14 w-14 text-[26px]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-cond text-[34px] uppercase leading-none">
                      {pass.name}
                    </p>
                    <p className="mt-1 font-mono text-[12px] opacity-80">
                      {SOURCE_LABEL[pass.source]} / saved {passAge(pass)}
                      {pass.through ? ` / plays through ${pass.through}` : ""}
                    </p>
                    <p className="mt-1 truncate text-[13px] opacity-80">
                      {pass.profile.top_artists_long
                        .slice(0, 3)
                        .map((a) => a.name)
                        .join(", ")}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    pass.source === "statsfm" && pass.handle
                      ? joinStats(pass.handle, pass.name)
                      : joinWith(pass.source, pass.profile, pass.through, pass.avatar, pass.name)
                  }
                >
                  {busy ? "Joining" : `Join as ${pass.name}`}
                </Button>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <button
                    type="button"
                    onClick={() => setPass(null)}
                    className="press caps text-[13px] underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream"
                  >
                    Use different taste
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      forgetPass();
                      setPass(null);
                      setName("");
                    }}
                    className="press caps text-[13px] underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream"
                  >
                    Forget me on this phone
                  </button>
                </div>
              </div>
            ) : (
              <>
                <label className="caps flex flex-col gap-2 text-[14px]">
                  <span className="opacity-80">
                    1 &nbsp;What do your friends call you?
                  </span>
                  <input
                    ref={inputRef}
                    value={name}
                    onChange={(e) => setName(e.target.value.slice(0, 20))}
                    placeholder="YOUR NAME"
                    autoComplete="given-name"
                    enterKeyHint="next"
                    aria-invalid={nudge && !named}
                    className={`caps border-b-[3px] bg-transparent pb-2 text-[clamp(26px,3vw,40px)] text-cream outline-none placeholder:text-cream/40 focus:border-cream ${nudge && !named ? "border-mustard" : "border-cream/60"}`}
                  />
                  {nudge && !named && <span className="text-[13px] normal-case text-mustard">Add your name first, then pick how to bring your music.</span>}
                </label>
                <span className="caps -mb-3 text-[14px] opacity-80">
                  2 &nbsp;Bring your taste
                </span>

                {builder === "statsfm" ? (
                  <StatsConnect busy={busy} onCancel={() => setBuilder(null)} onConnect={(h) => joinStats(h)} />
                ) : builder ? (
                  <TasteBuilder
                    kind={builder}
                    onCancel={() => setBuilder(null)}
                    onDone={(r) => joinWith(r.source, r.profile, r.through)}
                  />
                ) : (
                  <div className="flex flex-col gap-3">
                    {health.search && (
                      <SourceButton
                        disabled={busy}
                        onClick={() => needName(() => setBuilder("picks"))}
                        title="Quick picks"
                        line="No account needed. Pick a few artists and songs you love, about a minute."
                        primary
                      />
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      aria-expanded={more || !health.search}
                      onClick={() => setMore(!more)}
                      className="press caps self-start text-[13px] underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream disabled:opacity-40"
                    >
                      {more ? "Fewer ways to join" : "More ways to join"}
                    </button>
                    {(more || !health.search) && (
                      <SourceButton
                        disabled={busy}
                        onClick={() => needName(() => setBuilder("statsfm"))}
                        title="Connect Spotify"
                        line="Through stats.fm, free. About a minute the first time, one tap after."
                        primary={!health.search}
                      />
                    )}
                    {more && health.search && (
                      <SourceButton
                        disabled={busy}
                        onClick={() => needName(() => setBuilder("export"))}
                        title="Upload Spotify data"
                        line="Your real year of listening, read on this phone. Most accurate."
                      />
                    )}
                    {more && health.spotify && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => needName(() => setShowSpotify(!showSpotify))}
                        className="press caps self-start text-[13px] underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream disabled:opacity-40"
                      >
                        On the SoundCheck Spotify list? Sign in directly
                      </button>
                    )}
                    {showSpotify && health.spotify && (
                      <div className="rounded-md border-2 border-cream/40 p-4">
                        <ul className="flex flex-col gap-3 text-[14px] leading-snug">
                          {READS.map((r, i) => (
                            <li
                              key={r.scope}
                              className="flex items-start gap-3"
                            >
                              {i === 1 ? (
                                <input
                                  id="recent"
                                  type="checkbox"
                                  checked={recent}
                                  onChange={(e) => setRecent(e.target.checked)}
                                  className="mt-0.5 h-5 w-5 shrink-0 accent-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
                                />
                              ) : (
                                <Star className="mt-0.5 h-5 w-5 shrink-0" />
                              )}
                              <label
                                htmlFor={i === 1 ? "recent" : undefined}
                                className={i === 1 ? "cursor-pointer" : ""}
                              >
                                <span className="caps block">
                                  {r.scope}
                                  {i === 0 ? " (required)" : ""}
                                </span>
                                <span className="opacity-80">{r.detail}</span>
                              </label>
                            </li>
                          ))}
                        </ul>
                        <p className="caps mt-4 text-[12px] opacity-75">
                          Never: {NEVER.join(" / ")}
                        </p>
                        <Button
                          type="submit"
                          disabled={busy}
                          className="mt-4 w-full"
                        >
                          {busy ? "Opening Spotify" : "Continue to Spotify"}
                        </Button>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => needName(sample)}
                      className="press caps self-start text-[13px] underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream disabled:opacity-40"
                    >
                      Just trying it? Use a sample listener
                    </button>
                  </div>
                )}
              </>
            )}
            <p className="font-mono text-[12px] leading-relaxed opacity-75">
              Your taste saves on this phone so next game is one tap. The room
              keeps it while you're in it: leave and it's deleted, and rooms
              clear out after 30 quiet days.
            </p>
          </form>
        </div>
      </Slide>
    </Page>
  );
}

function SourceButton({
  title,
  line,
  onClick,
  disabled,
  primary = false,
}: {
  title: string;
  line: string;
  onClick: () => void;
  disabled: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`press flex items-center justify-between gap-4 rounded-md border-2 px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream disabled:cursor-not-allowed disabled:opacity-45 ${
        primary
          ? "border-cream bg-cream text-ink hover:bg-paper"
          : "border-cream/50 hover:border-cream"
      }`}
    >
      <span>
        <span className="caps block text-[15px]">{title}</span>
        <span className="block text-[13px] leading-snug opacity-80">
          {line}
        </span>
      </span>
      <span aria-hidden className="text-[20px]">
        &rarr;
      </span>
    </button>
  );
}

/** Shown when Spotify turns a sign-in away: one box to ask for a spot. */
function RequestAccess({ code, name }: { code: string; name: string }) {
  const [email, setEmail] = useState("");
  const [who, setWho] = useState(name);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "full" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function send() {
    setState("sending");
    try {
      const res = await fetch("/api/spotify-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: who.trim() || "Friend", email: email.trim(), room: code }),
      });
      if (res.status === 409) {
        setState("full");
        return;
      }
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        setMsg(body && typeof body === "object" && "detail" in body && typeof body.detail === "string" ? body.detail : "Couldn't send that. Try again.");
        setState("error");
        return;
      }
      setState("sent");
    } catch {
      setMsg("Couldn't send that. Try again.");
      setState("error");
    }
  }

  if (state === "sent") {
    return (
      <div className="rounded-md bg-cream p-4 text-ink">
        <p className="caps text-[15px]">You're on the list</p>
        <p className="mt-1 text-[14px] leading-snug">Once you're added on Spotify's side, tap Sign in with Spotify again. Want in now? Quick picks takes a minute.</p>
      </div>
    );
  }
  if (state === "full") {
    return (
      <div className="rounded-md bg-cream p-4 text-ink">
        <p className="caps text-[15px]">Spotify sign-in is full</p>
        <p className="mt-1 text-[14px] leading-snug">Spotify lets SoundCheck sign in 5 people while it's in beta. Quick picks gets you the same game in a minute.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-md bg-cream p-4 text-ink">
      <p className="caps text-[15px]">Spotify needs to let you in first</p>
      <p className="text-[14px] leading-snug">Drop the email on your Spotify account and you'll get one of the sign-in spots.</p>
      {!name && (
        <input
          value={who}
          onChange={(e) => setWho(e.target.value.slice(0, 20))}
          placeholder="Your name"
          className="rounded-md border-2 border-ink/30 bg-transparent px-3 py-2.5 text-[16px] placeholder:text-ink/50 focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
      )}
      <input
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@email.com"
        className="rounded-md border-2 border-ink/30 bg-transparent px-3 py-2.5 text-[16px] placeholder:text-ink/50 focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
      <Button type="button" tone="ink" disabled={!email.includes("@") || state === "sending"} onClick={send}>
        {state === "sending" ? "Sending" : "Ask for a spot"}
      </Button>
      {state === "error" && <p className="font-mono text-[12px]">{msg}</p>}
    </div>
  );
}
