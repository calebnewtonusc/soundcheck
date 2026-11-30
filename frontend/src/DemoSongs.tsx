import { useEffect, useRef, useState } from "react";
import { api, type DemoHit, type DemoQuestion, type Setlist as SetlistData } from "./api";
import { go } from "./App";
import { play, stop, unlock, useStage } from "./stage";
import { Art, Avatar, Button, Page, Slide, Star, Toast, Wordmark } from "./ui";

/**
 * /demo/setlist: the class demo's ten questions and the clip each one plays.
 * Listen through before class; if a lookup found the wrong recording, swap it.
 */
export function Setlist() {
  const [data, setData] = useState<SetlistData | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const stage = useStage();

  useEffect(() => {
    api.setlist().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load the setlist."));
    return () => stop();
  }, []);

  function listen(src: string | null) {
    if (!src) return;
    unlock();
    if (stage.src === src && stage.playing) stop();
    else play(src);
  }

  const people = data?.people ?? [];
  const ready = data?.questions.filter((q) => q.preview).length ?? 0;

  return (
    <Page>
      {error && <Toast message={error} onClose={() => setError("")} />}
      <Slide tone="red" className="px-6 pb-20 pt-14 sm:px-[8%] sm:pt-16">
        <div className="rise mx-auto flex w-full max-w-3xl flex-col gap-6">
          <Wordmark stacked className="text-[clamp(40px,5vw,64px)]" />
          <p className="display text-[clamp(40px,7vw,88px)]">Setlist</p>
          <p className="caps text-[clamp(16px,1.8vw,22px)] leading-snug">
            The ten questions and the 30 second clip each one plays out loud. Listen through before class. Wrong
            version? Swap it.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <p className="caps flex items-center gap-3 rounded-md bg-mustard px-4 py-3 text-[14px] text-ink">
              <Star className="h-5 w-5 shrink-0" />
              {data ? `${ready} of ${data.questions.length} clips ready` : "Finding the clips"}
            </p>
            <Button onClick={() => go("/demo")}>
              Open the demo <span aria-hidden>&rarr;</span>
            </Button>
          </div>
        </div>
      </Slide>

      <Slide tone="cream" corner={false} className="px-4 py-10 sm:px-[6%] sm:py-14">
        <ol className="mx-auto flex max-w-4xl flex-col gap-4">
          {data?.questions.map((q, i) => (
            <Row
              key={q.id}
              q={q}
              n={i + 1}
              index={people.indexOf(q.person)}
              stage={stage}
              open={open === q.id}
              onOpen={() => setOpen(open === q.id ? null : q.id)}
              onListen={listen}
              onPicked={(d) => {
                setData(d);
                setOpen(null);
                stop();
              }}
              onError={setError}
            />
          ))}
        </ol>
      </Slide>
    </Page>
  );
}

function Row({
  q,
  n,
  index,
  stage,
  open,
  onOpen,
  onListen,
  onPicked,
  onError,
}: {
  q: DemoQuestion;
  n: number;
  index: number;
  stage: ReturnType<typeof useStage>;
  open: boolean;
  onOpen: () => void;
  onListen: (src: string | null) => void;
  onPicked: (d: SetlistData) => void;
  onError: (m: string) => void;
}) {
  const on = !!q.preview && stage.src === q.preview && stage.playing;
  return (
    <li className="flex flex-col gap-4 rounded-[22px] bg-ink p-5 text-cream sm:p-6">
      <div className="flex items-start gap-4">
        <span className="font-mono text-[12px] tracking-[0.06em] text-mute">{String(n).padStart(2, "0")}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-mono text-[12px] tracking-[0.04em] opacity-80">
            <Avatar name={q.person} src={null} index={index} className="h-6 w-6 text-[13px]" />
            {q.person.toUpperCase()} / {q.kind === "song" ? "TOP SONG" : "TOP 3 ARTISTS"}
          </p>
          <p className="mt-2 font-ui text-[clamp(19px,2.2vw,26px)] font-medium leading-tight">{q.text}</p>
          <p className="mt-1 font-mono text-[12px] text-mustard">{q.sub.toUpperCase()}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-line p-2 pr-3">
        <Art src={q.image} alt="" className={`h-14 w-14 ${on ? "ring-2 ring-mustard" : ""}`} />
        <span className="flex min-w-0 flex-1 flex-col">
          {q.preview ? (
            <>
              <span className="truncate font-ui text-[15px] font-medium">{q.track}</span>
              <span className="truncate font-mono text-[12px] opacity-75">
                {q.track_artist}
                {q.picked ? " / swapped in" : ""}
              </span>
            </>
          ) : (
            <span className="caps text-[14px] text-red">No clip found yet. Swap one in.</span>
          )}
        </span>
        {q.preview && (
          <button
            type="button"
            onClick={() => onListen(q.preview)}
            className="press caps rounded-full bg-cream px-4 py-2 text-[13px] text-ink hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
          >
            {on ? "Stop" : "Listen"}
          </button>
        )}
        <button
          type="button"
          onClick={onOpen}
          aria-expanded={open}
          className="press caps rounded-full border border-cream/60 px-4 py-2 text-[13px] hover:bg-cream/10 focus-visible:outline-2 focus-visible:outline-cream"
        >
          {open ? "Close" : "Swap"}
        </button>
        {q.picked && (
          <button
            type="button"
            onClick={() => api.resetClip(q.id).then(onPicked, (e) => onError(e instanceof Error ? e.message : "Couldn't reset."))}
            className="press caps text-[12px] underline underline-offset-4 opacity-75 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-cream"
          >
            Reset
          </button>
        )}
      </div>
      {open && <Swap q={q} stage={stage} onListen={onListen} onPicked={onPicked} onError={onError} />}
    </li>
  );
}

function Swap({
  q,
  stage,
  onListen,
  onPicked,
  onError,
}: {
  q: DemoQuestion;
  stage: ReturnType<typeof useStage>;
  onListen: (src: string | null) => void;
  onPicked: (d: SetlistData) => void;
  onError: (m: string) => void;
}) {
  const [term, setTerm] = useState(`${q.name} ${q.artist}`);
  const [hits, setHits] = useState<DemoHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const t = term.trim();
    if (t.length < 2) return;
    const n = ++seq.current;
    const timer = window.setTimeout(() => {
      api.demoSearch(t).then(
        (r) => n === seq.current && setHits(r),
        (e) => n === seq.current && onError(e instanceof Error ? e.message : "Search hiccuped."),
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [term]); // eslint-disable-line react-hooks/exhaustive-deps

  async function use(h: DemoHit) {
    setBusy(true);
    try {
      onPicked(await api.pickClip(q.id, h));
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't swap that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={`swap-${q.id}`} className="sr-only">
        Search for a recording
      </label>
      <input
        id={`swap-${q.id}`}
        value={term}
        onChange={(e) => setTerm(e.target.value.slice(0, 100))}
        autoComplete="off"
        className="caps min-h-12 w-full rounded-full border-2 border-cream/80 bg-transparent px-6 text-[15px] text-cream placeholder:text-cream/55 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream"
      />
      {hits && !hits.length && <p className="font-mono text-[12px] opacity-80">Nothing found. Try fewer words.</p>}
      <ul className="flex flex-col gap-2">
        {hits?.map((h) => (
          <li key={`${h.itunes_id ?? h.name}-${h.artist}`} className="flex items-center gap-3 rounded-md border border-line p-2 pr-3">
            <Art src={h.image} alt="" className="h-12 w-12" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-ui text-[15px] font-medium">{h.name}</span>
              <span className="truncate font-mono text-[11px] opacity-75">
                {h.artist}
                {h.album ? ` / ${h.album}` : ""}
              </span>
            </span>
            {h.preview ? (
              <>
                <button
                  type="button"
                  onClick={() => onListen(h.preview)}
                  className="press shrink-0 rounded-full border border-cream/60 px-3 py-1.5 font-mono text-[12px] hover:bg-cream/10 focus-visible:outline-2 focus-visible:outline-cream"
                >
                  {stage.src === h.preview && stage.playing ? "Stop" : "Listen"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => use(h)}
                  className="press caps shrink-0 rounded-full bg-cream px-4 py-2 text-[13px] text-ink hover:bg-paper disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream"
                >
                  Use this
                </button>
              </>
            ) : (
              <span className="shrink-0 font-mono text-[11px] opacity-70">No clip</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
