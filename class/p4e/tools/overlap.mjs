// Overlap check for the deck export. Flags any two visible text or img boxes
// on the same slide whose rects intersect by more than TOLERANCE px on both
// axes. A screenshot strip once covered 3 decision-tree nodes and nobody
// caught it until a person looked, so this runs on every export.
//
// An element that overlaps on purpose (a caption laid over a photo) opts out
// with data-overlap-ok on itself or an ancestor; cap.mjs drops those boxes.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

// 2px: sub-pixel rounding and 1px borders on touching boxes, guessed, never
// measured against a real false positive.
export const TOLERANCE = 2;

export function overlapPx(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return { w, h };
}

// slides: array (index 0 = slide 1) of arrays of {x, y, w, h, d}.
export function findOverlaps(slides, tolerance = TOLERANCE) {
  const hits = [];
  slides.forEach((boxes, i) => {
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const { w, h } = overlapPx(boxes[a], boxes[b]);
        if (w > tolerance && h > tolerance) {
          hits.push({
            slide: i + 1,
            a: boxes[a].d,
            b: boxes[b].d,
            w: Math.round(w),
            h: Math.round(h),
          });
        }
      }
    }
  });
  return hits;
}

export function report(hits, log = console.error) {
  for (const o of hits) {
    log(`OVERLAP slide ${o.slide}: ${o.a}  <->  ${o.b}  (${o.w}x${o.h}px)`);
  }
  if (hits.length)
    log(
      `${hits.length} overlap(s). Fix the slide, or mark a deliberate one with data-overlap-ok.`,
    );
}

// Standalone: node overlap.mjs out/boxes.json
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const file = process.argv[2] || "out/boxes.json";
  const hits = findOverlaps(JSON.parse(fs.readFileSync(file, "utf8")));
  report(hits);
  if (hits.length) process.exit(1);
  console.log("no overlaps");
}
