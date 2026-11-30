import { useEffect, useState } from "react";

/**
 * The projector's speaker for the song demo. One audio element for the whole
 * page: browsers only let a page play sound after a click, and Safari only
 * lets the element that was clicked play later. So every host click (start,
 * next, test the speakers) calls unlock(), and each song reuses it.
 */
let el: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();

// 0.1s of silence, enough to count as playing.
const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

function audio(): HTMLAudioElement {
  if (!el) {
    el = new Audio();
    el.preload = "auto";
    for (const ev of ["play", "pause", "ended", "timeupdate", "error"])
      el.addEventListener(ev, () => listeners.forEach((f) => f()));
  }
  return el;
}

let unlocked = false;

/** Call inside a click handler, before any await. */
export function unlock() {
  if (unlocked) return;
  const a = audio();
  if (a.src && !a.src.startsWith("data:")) {
    unlocked = true;
    return;
  }
  a.src = SILENCE;
  a.play().then(
    () => {
      unlocked = true;
    },
    () => undefined,
  );
}

let current: string | null = null;

/**
 * Start a song from the top. Resolves false only when the browser blocked
 * sound (no click yet); a preview that fails to load is not the host's to fix.
 */
export async function play(src: string): Promise<boolean> {
  const a = audio();
  if (current !== src) {
    current = src;
    a.src = src;
  }
  a.currentTime = 0;
  try {
    await a.play();
    unlocked = true;
    return true;
  } catch (e) {
    listeners.forEach((f) => f());
    return !(e instanceof DOMException && e.name === "NotAllowedError");
  }
}

export function toggle() {
  const a = audio();
  if (a.paused) a.play().catch(() => undefined);
  else a.pause();
}

export function stop() {
  const a = audio();
  a.pause();
  current = null;
}

export type StageState = { src: string | null; playing: boolean; progress: number };

export function useStage(): StageState {
  const read = (): StageState => {
    const a = el;
    return {
      src: current,
      playing: !!a && !a.paused && !a.ended && current !== null,
      progress: a && a.duration ? a.currentTime / a.duration : 0,
    };
  };
  const [s, set] = useState(read);
  useEffect(() => {
    const f = () => set(read());
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return s;
}
