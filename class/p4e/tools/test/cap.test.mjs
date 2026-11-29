// node --test class/p4e/tools/test/cap.test.mjs
// Unit tests for the overlap math, plus end-to-end runs of cap.mjs against a
// fixture deck in headless Chrome (skipped when Chrome isn't installed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findOverlaps } from "../overlap.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAP = path.join(HERE, "..", "cap.mjs");
const FIXTURE = path.join(HERE, "fixture-deck");
const CHROME =
  process.env.CHROME ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const hasChrome = fs.existsSync(CHROME);

test("findOverlaps flags boxes crossing more than 2px on both axes", () => {
  const hits = findOverlaps([
    [
      { x: 0, y: 0, w: 100, h: 50, d: "text A" },
      { x: 90, y: 10, w: 100, h: 50, d: "img B" },
    ],
  ]);
  assert.equal(hits.length, 1);
  assert.deepEqual(
    [hits[0].slide, hits[0].a, hits[0].b],
    [1, "text A", "img B"],
  );
});

test("findOverlaps passes touching boxes and a 2px graze", () => {
  const hits = findOverlaps([
    [
      { x: 0, y: 0, w: 100, h: 50, d: "a" },
      { x: 100, y: 0, w: 100, h: 50, d: "touching" },
      { x: 0, y: 48, w: 100, h: 50, d: "2px graze" },
    ],
  ]);
  assert.deepEqual(hits, []);
});

test("findOverlaps reports the right slide number", () => {
  const box = { x: 0, y: 0, w: 10, h: 10 };
  const hits = findOverlaps([
    [],
    [
      { ...box, d: "a" },
      { ...box, d: "b" },
    ],
  ]);
  assert.equal(hits[0].slide, 2);
});

function serve(dir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(
        dir,
        decodeURIComponent(new URL(req.url, "http://x").pathname),
      );
      if (
        !p.startsWith(dir) ||
        !fs.existsSync(p) ||
        fs.statSync(p).isDirectory()
      ) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        "content-type": p.endsWith(".png") ? "image/png" : "text/html",
      });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function runCap(args) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "cap-test-"));
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CAP, ...args, "--out", out], {
      cwd: out,
    });
    let text = "";
    p.stdout.on("data", (d) => (text += d));
    p.stderr.on("data", (d) => (text += d));
    p.on("close", (code) => resolve({ code, text, out }));
  });
}

test("cap.mjs refuses to run without --url and --expect", () => {
  const r = spawnSync(process.execPath, [CAP], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage/);
});

test("cap.mjs refuses a CDP port that something already listens on", async () => {
  const busy = http.createServer((req, res) => res.end("{}"));
  await new Promise((r) => busy.listen(0, "127.0.0.1", r));
  const r = await runCap([
    "--url",
    "http://127.0.0.1:1/index.html",
    "--expect",
    "X",
    "--cdp",
    String(busy.address().port),
  ]);
  busy.close();
  assert.equal(r.code, 2);
  assert.match(r.text, /already listens on CDP port/);
});

test(
  "cap.mjs end to end on the fixture deck",
  { skip: !hasChrome && "Chrome not installed" },
  async (t) => {
    const srv = await serve(FIXTURE);
    const url = `http://127.0.0.1:${srv.address().port}/index.html`;
    t.after(() => srv.close());

    await t.test("refuses a deck whose title doesn't match", async () => {
      const r = await runCap([
        "--url",
        url,
        "--expect",
        "SoundCheck P4e",
        "--cdp",
        String(await freePort()),
      ]);
      assert.equal(r.code, 4, r.text);
      assert.match(r.text, /refusing: .* serves "Fixture Deck"/);
      assert.ok(
        !fs.existsSync(path.join(r.out, "text.json")),
        "nothing captured",
      );
    });

    await t.test("clean slide passes", async () => {
      const r = await runCap([
        "--url",
        url,
        "--expect",
        "Fixture Deck",
        "--slides",
        "1",
        "--cdp",
        String(await freePort()),
      ]);
      assert.equal(r.code, 0, r.text);
      assert.match(r.text, /no overlaps/);
      assert.ok(fs.existsSync(path.join(r.out, "bg-01.png")));
    });

    await t.test(
      "deliberate overlap on slide 3 passes, slide 2 overlap is flagged",
      async () => {
        const r = await runCap([
          "--url",
          url,
          "--expect",
          "Fixture Deck",
          "--cdp",
          String(await freePort()),
        ]);
        assert.equal(r.code, 1, r.text);
        const lines = r.text.split("\n").filter((l) => l.startsWith("OVERLAP"));
        assert.equal(lines.length, 1, r.text);
        assert.match(
          lines[0],
          /^OVERLAP slide 2: .*Decision node A.*covering strip|^OVERLAP slide 2: .*covering strip.*Decision node A/,
        );
        // text.json still written so a person can inspect, only the exit code fails
        assert.equal(
          JSON.parse(fs.readFileSync(path.join(r.out, "text.json"))).length,
          3,
        );
      },
    );
  },
);
