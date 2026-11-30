import { useEffect, useState } from "react";
import qrcode from "qrcode-generator";
import { api, type RoomState, type Setlist } from "./api";
import { play, stop, toggle, unlock, useStage } from "./stage";
import { Avatar, Bubble, Button, Page, Slide, Star } from "./ui";

/**
 * The class demo (/demo): ten questions about the team's music, each with a
 * clip playing out loud on the projector while the class votes from phones.
 */

export const isScreen = (state: RoomState) => !!state.players.find((p) => p.id === state.me)?.screen;
const team = (state: RoomState) => state.players.filter((p) => p.bot);
const guessers = (state: RoomState) => state.players.filter((p) => !p.bot && !p.screen);

/** Keeps the projector's speaker in step with the game: a new question starts its song. */
export function SongSpeaker({ state }: { state: RoomState }) {
  const q = state.question;
  const src = q?.audio ?? null;
  const live = state.phase === "question" || state.phase === "reveal";
  const index = q?.index;
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!live || !src) {
      stop();
      return;
    }
    // Only a fresh question starts the song; the reveal lets it keep going.
    if (state.phase === "question") play(src).then((ok) => setBlocked(!ok));
  }, [live, src, index]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop(), []);
  if (!blocked || !live || !src) return null;
  return (
    <div className="fixed inset-x-3 top-3 z-50 mx-auto flex max-w-xl justify-center">
      <Button
        tone="ink"
        onClick={() => {
          unlock();
          play(src).then((ok) => setBlocked(!ok));
        }}
        className="min-h-14 bg-mustard text-ink hover:bg-paper"
      >
        <Star className="h-5 w-5" /> The browser muted it. Tap to play
      </Button>
    </div>
  );
}

/** The projector's now-playing strip: equalizer, artist, play/pause. */
export function NowPlaying({ q }: { q: NonNullable<RoomState["question"]> }) {
  const stage = useStage();
  if (!q.audio)
    return (
      <p className="flex items-center gap-3 rounded-md border border-line px-4 py-3 font-mono text-[12px] tracking-[0.04em] text-mute">
        <Star className="h-4 w-4 shrink-0" /> NO PREVIEW FOR THIS ONE. SING IT.
      </p>
    );
  return (
    <div className="flex items-center gap-4 rounded-md bg-mustard px-4 py-3 text-ink">
      <Bars on={stage.playing} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-mono text-[11px] tracking-[0.08em] opacity-80">
          {stage.playing ? "NOW PLAYING OUT LOUD" : "PAUSED"}
        </span>
        <span className="relative mt-1.5 h-[3px] w-full bg-ink/20">
          <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${Math.round(stage.progress * 100)}%` }} />
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          unlock();
          if (!stage.src && q.audio) play(q.audio);
          else toggle();
        }}
        className="press caps rounded-full bg-ink px-4 py-2 text-[13px] text-cream hover:bg-black focus-visible:outline-2 focus-visible:outline-ink"
      >
        {stage.playing ? "Pause" : "Play"}
      </button>
    </div>
  );
}

function Bars({ on }: { on: boolean }) {
  return (
    <span aria-hidden className="flex h-7 items-end gap-[3px]">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className={`w-[5px] origin-bottom bg-ink ${on ? "eq" : ""}`}
          style={{ height: "100%", animationDelay: `${i * 140}ms`, transform: on ? undefined : "scaleY(0.25)" }}
        />
      ))}
    </span>
  );
}

/** Phones: the song is on the big screen, not here. */
export function ListenUp() {
  return (
    <p className="flex items-center gap-3 rounded-md bg-mustard px-4 py-3 font-mono text-[12px] tracking-[0.04em] text-ink">
      <Bars on />
      LISTEN UP. IT&rsquo;S PLAYING ON THE BIG SCREEN.
    </p>
  );
}

function useSetlist() {
  const [list, setList] = useState<Setlist | null>(null);
  useEffect(() => {
    api.setlist().then(setList, () => undefined);
  }, []);
  return list;
}

type LobbyProps = {
  state: RoomState;
  isHost: boolean;
  onStart: () => Promise<void>;
  onKick: (pid: string) => void;
  onLeave: () => void;
};

export function SongLobby(props: LobbyProps) {
  return isScreen(props.state) ? <ScreenLobby {...props} /> : <PhoneLobby {...props} />;
}

function ScreenLobby({ state, isHost, onStart, onKick }: LobbyProps) {
  const [starting, setStarting] = useState(false);
  const [testing, setTesting] = useState(false);
  const list = useSetlist();
  const link = `${window.location.origin}/room/${state.code}`;
  const qr = qrcode(0, "M");
  qr.addData(link);
  qr.make();
  const class_ = guessers(state);
  const total = list?.questions.length ?? 0;
  const playable = list?.questions.filter((q) => q.preview) ?? [];

  async function start() {
    unlock();
    setStarting(true);
    await onStart();
    setStarting(false);
  }

  function testSpeakers() {
    unlock();
    if (!playable.length) return;
    const pick = playable[Math.floor(Math.random() * playable.length)];
    setTesting(true);
    play(pick.preview!);
    window.setTimeout(() => {
      stop();
      setTesting(false);
    }, 5000);
  }

  return (
    <Page>
      <Slide
        tone="green"
        className="min-h-[calc(100dvh-24px)] px-6 pb-24 pt-12 sm:min-h-[calc(100dvh-48px)] sm:px-[6%] sm:pt-14"
      >
        <h2 className="display text-center text-[clamp(32px,5vw,84px)]">Whose song is it?</h2>
        <p className="caps mx-auto mt-4 max-w-[38ch] text-center text-[clamp(15px,1.6vw,24px)] leading-snug opacity-90">
          A song plays out loud. You vote whose taste it is. Most right wins.
        </p>

        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end gap-8">
              <div
                className="w-[min(100%,340px)] rounded-md bg-white p-4"
                aria-label={`QR code for ${link}`}
                role="img"
                dangerouslySetInnerHTML={{ __html: qr.createSvgTag({ scalable: true, margin: 0 }) }}
              />
              <div>
                <p className="caps text-[15px] opacity-80">Scan to join, or room code</p>
                <p className="display text-[clamp(64px,7vw,120px)] tracking-[0.04em]">{state.code}</p>
              </div>
            </div>
            <p className="caps text-[clamp(15px,1.5vw,20px)] leading-snug">
              Or go to {link.replace(/^https?:\/\//, "")}. Just your name, no music needed.
            </p>

            {isHost && (
              <>
                <p className="caps border-t-2 border-cream/25 pt-6 text-[clamp(15px,1.5vw,20px)] leading-snug">
                  {class_.length} in the room.{" "}
                  {!list
                    ? "Finding the clips."
                    : class_.length
                      ? `${playable.length} of ${total} clips ready to play.`
                      : "Waiting for the first scan."}
                </p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Button onClick={start} disabled={!class_.length || starting}>
                    {starting ? "Starting" : "Start the game"} <span aria-hidden>&rarr;</span>
                  </Button>
                  <Button variant="ghost" onClick={testSpeakers} disabled={!playable.length || testing}>
                    {testing ? "Playing a song" : "Test the speakers"}
                  </Button>
                </div>
                <p className="font-mono text-[12px] leading-relaxed opacity-80">
                  {total || 10} questions, 15 seconds each to vote. The music plays from this screen, so turn the volume up.{" "}
                  <a href="/demo/setlist" target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:opacity-100">
                    Check the setlist
                  </a>
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col gap-10">
            <div>
              <p className="caps mb-6 text-[15px] opacity-80">The lineup</p>
              <ul className="flex flex-col gap-12" aria-label="The team">
                {team(state).map((p, i) => (
                  <li key={p.id} className="rise flex flex-col">
                    <Bubble side={i % 2 ? "right" : "left"} filled={i % 2 === 1}>
                      <span className="flex items-center gap-4">
                        <Avatar name={p.name} src={p.avatar} index={i} className="h-11 w-11 text-[22px] ring-2 ring-cream" />
                        <span>
                          &ldquo;{p.name}&rdquo;
                          <span className="mt-1 block font-mono text-[12px] normal-case tracking-[0.04em] opacity-75">
                            Top song and top 3 artists
                          </span>
                        </span>
                      </span>
                    </Bubble>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="caps text-[15px] opacity-80">In the room &middot; {class_.length}</p>
              {class_.length ? (
                <ul className="mt-4 flex flex-wrap gap-2" aria-label="Players">
                  {class_.map((p, i) => (
                    <li
                      key={p.id}
                      className="rise flex items-center gap-2 rounded-full border-2 border-cream/60 py-1 pl-1 pr-3"
                    >
                      <Avatar name={p.name} src={p.avatar} index={i} className="h-8 w-8 text-[16px]" />
                      <span className="caps text-[15px]">{p.name}</span>
                      {isHost && (
                        <button
                          onClick={() => onKick(p.id)}
                          aria-label={`Remove ${p.name}`}
                          className="press rounded-full px-1 font-mono text-[16px] leading-none opacity-50 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream"
                        >
                          &times;
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 font-mono text-[13px] opacity-75">Nobody yet. Point a phone camera at the code.</p>
              )}
            </div>
          </div>
        </div>
      </Slide>
    </Page>
  );
}

function PhoneLobby({ state, onLeave }: LobbyProps) {
  const me = state.players.find((p) => p.id === state.me);
  return (
    <Page>
      <Slide
        tone="green"
        className="flex min-h-[calc(100dvh-24px)] flex-col justify-center px-6 py-16 sm:min-h-[calc(100dvh-48px)] sm:px-[10%]"
      >
        <div className="rise mx-auto flex w-full max-w-lg flex-col gap-8">
          <div>
            <p className="caps text-[15px] opacity-80">Room {state.code}</p>
            <p className="display mt-2 text-[clamp(44px,12vw,84px)]">You&rsquo;re in{me ? `, ${me.name}` : ""}</p>
          </div>
          <p className="caps text-[clamp(17px,4.4vw,24px)] leading-snug">
            Eyes on the big screen. A song plays out loud, you vote whose top song it is. Right and fast scores more.
          </p>
          <div className="border-y-2 border-cream/30 py-5">
            <p className="caps text-[14px] opacity-80">Your options</p>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-3">
              {team(state).map((p, i) => (
                <li key={p.id} className="flex items-center gap-2">
                  <Avatar name={p.name} src={p.avatar} index={i} className="h-9 w-9 text-[18px] ring-2 ring-cream" />
                  <span className="font-cond text-[26px] uppercase leading-none">{p.name}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="caps flex items-center gap-3 text-[15px]">
            <Star className="spin-slow h-6 w-6" /> {guessers(state).length} in the room. Waiting for the start.
          </p>
          <button
            onClick={onLeave}
            className="press caps self-start text-[13px] underline underline-offset-4 opacity-75 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream"
          >
            Leave
          </button>
        </div>
      </Slide>
    </Page>
  );
}
