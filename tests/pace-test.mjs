// The frame-rate keeper: when it gives up sharpness, when it asks for it back, what it remembers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
let clock = 0;
const kept = new Map();
const src = readFileSync(new URL("../rendering.js", import.meta.url), "utf8"),
  body = src.slice(src.indexOf("const STEPS ="), src.indexOf("export class Visuals"));
const make = (most = 1.5) =>
  new Function("quality", "performance", "localStorage", "innerWidth", "innerHeight", "devicePixelRatio", `${body};return new Pace(${most})`)(
    { minRatio: 0.75, budget: 16.7 },
    { now: () => clock },
    { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
    1728, 1000, 2
  );
const run = (pace, seconds, ms, busy = true, late = 0) => {
  let changes = 0;
  for (let t = 0, i = 0; t < seconds * 1000; i++) {
    const d = late && i % late === 0 ? 33.4 : ms;
    clock += d;
    t += d;
    changes += pace.next(d / 1000, busy);
  }
  return changes;
};
test("standing still never asks for a bigger picture", () => {
  kept.clear();
  const p = make();
  run(p, 120, 16.7, false);
  assert.equal(p.ratio, 1);
});
test("clean riding earns a bigger picture, one step at a time", () => {
  kept.clear();
  const p = make();
  run(p, 13, 16.7);
  assert.equal(p.ratio, 1.15);
});
test("one late frame in ten is given up on within three seconds", () => {
  kept.clear();
  const p = make();
  run(p, 3, 16.7, true, 10);
  assert.ok(p.ratio < 1);
});
test("a single bad second changes nothing", () => {
  kept.clear();
  const p = make();
  run(p, 1.05, 16.7, true, 10);
  run(p, 5, 16.7);
  assert.equal(p.ratio, 1);
});
test("a size that failed is not tried again, and the next visit starts from the one that held", () => {
  kept.clear();
  const p = make();
  run(p, 13, 16.7);
  run(p, 1.3, 16.7, true, 8);
  assert.equal(p.ratio, 1);
  run(p, 300, 16.7);
  assert.equal(p.ratio, 1);
  const next = make();
  assert.equal(next.ratio, 1);
  run(next, 300, 16.7);
  assert.equal(next.ratio, 1);
});
test("a stall or a hidden tab says nothing", () => {
  kept.clear();
  const p = make();
  assert.equal(run(p, 60, 400), 0);
});
