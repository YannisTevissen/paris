// node tests/loose-test.mjs
// Loose things without a browser: do they settle, do they react to the chair
// like real ones, does energy ever appear from nowhere, and what does it cost?
import { World, Body } from "../rigid.js";
import { FORMS } from "../looseforms.js";
import { groundHeight, grade } from "../terrain.js";
import { segment } from "../contacts.js";

const DT = 1 / 120;
const flat = () => 0;
let failures = 0;
const check = (ok, text) => {
  if (!ok) failures++;
  console.log((ok ? "  ok    " : "  FAIL  ") + text);
};
let seed = 7;
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const yaw = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
function world(ground = flat, obstacles = []) {
  const w = new World(ground, ground === groundHeight ? grade : flat, obstacles);
  w.put = (kind, x, y, z, q = yaw(0), awake = true) => {
    const b = w.add(new Body(FORMS[kind], x, y, z, q));
    b.kind = kind;
    if (awake) w.wake(b);
    return b;
  };
  return w;
}
const run = (w, seconds, each = () => {}, player = null) => {
  for (let i = 0; i < seconds * 120; i++) {
    if (player) player.move(DT);
    const events = w.step(DT, player);
    each(i * DT, events);
  }
};
// How far the lowest probe is under the ground.
const sunk = (w, b) => {
  let d = 0;
  const { count, probes } = b.form;
  for (let i = 0; i < count; i++) d = Math.max(d, w.ground(b.points[i * 3], b.points[i * 3 + 2]) + probes[i * 4 + 3] - b.points[i * 3 + 1]);
  return d;
};
const at = {};
const place = (b) => b.origin(at) && { ...at };
const energy = (w) => w.bodies.reduce((n, b) => n + b.energy, 0);
// The chair on a flat street: a motor that wants its speed back.
const chair = (v, z = -6) => ({
  x: 0, y: 0, z, yaw: 0, vx: 0, vy: 0, vz: v, wy: 0,
  want: v,
  move(dt) {
    this.vz += Math.max(-6, Math.min(6, (this.want - this.vz) * 1.8)) * dt;
    this.vx -= Math.max(-12 * dt, Math.min(12 * dt, this.vx));
    this.wy *= Math.exp(-10 * dt);
    this.yaw += this.wy * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
  },
});

console.log("Standing still");
const upright = Object.keys(FORMS).filter((k) => !["bike", "scooter"].includes(k));
for (const kind of upright) {
  const w = world(),
    b = w.put(kind, 0, 0.003, 0, yaw(0.4));
  let t = 0;
  run(w, 3, (now) => !b.asleep && (t = now));
  const p = place(b);
  check(b.asleep && t < 1.6 && Math.hypot(p.x, p.z) < 0.02 && b.m[4] > 0.995 && sunk(w, b) < 0.006, `${kind.padEnd(9)} asleep after ${t.toFixed(2)} s, moved ${(Math.hypot(p.x, p.z) * 1000).toFixed(1)} mm, sunk ${(sunk(w, b) * 1000).toFixed(1)} mm`);
}
for (const [kind, lean] of [["bike", 0.105], ["scooter", 0.12]]) {
  const w = world(),
    b = w.put(kind, 0, 0.005, 0, [0, 0, Math.sin(-lean / 2), Math.cos(lean / 2)]);
  let t = 0;
  run(w, 4, (now) => !b.asleep && (t = now));
  check(b.asleep && b.m[4] > 0.98, `${kind.padEnd(9)} on its stand, asleep after ${t.toFixed(2)} s, up ${b.m[4].toFixed(3)}`);
}

console.log("Stacks");
{
  const w = world(),
    list = [0, 1, 2, 3].map((i) => w.put("crate", 0.02 * (i % 2), 0.003 + i * 0.293, 0, yaw(0.06 * i)));
  let t = 0;
  run(w, 5, (now) => list.some((b) => !b.asleep) && (t = now));
  const top = place(list[3]);
  check(list.every((b) => b.asleep) && Math.abs(top.y - 0.87) < 0.02 && Math.hypot(top.x - 0.02, top.z) < 0.03, `four crates asleep after ${t.toFixed(2)} s, top at ${top.y.toFixed(3)} m, slid ${(Math.hypot(top.x - 0.02, top.z) * 1000).toFixed(0)} mm`);
  const c = world(),
    cans = [];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) cans.push(c.put("can", (i - (3 - r) / 2) * 0.072, 0.001 + r * 0.116, 0));
  t = 0;
  run(c, 5, (now) => cans.some((b) => !b.asleep) && (t = now));
  check(cans.every((b) => b.asleep && b.m[4] > 0.99), `ten cans in a pyramid asleep after ${t.toFixed(2)} s, highest ${Math.max(...cans.map((b) => place(b).y)).toFixed(3)} m`);
  const m = world(),
    table = m.put("table", 0, 0.002, 0),
    bottle = m.put("bottle", 0.1, 0.752, 0.05);
  run(m, 4);
  check(table.asleep && bottle.asleep && bottle.m[4] > 0.99, `bottle on a table rests at ${place(bottle).y.toFixed(3)} m`);
}

console.log("Dropped from a metre, any way up");
for (const kind of Object.keys(FORMS)) {
  let worst = 0,
    longest = 0,
    gained = 0,
    asleep = 0;
  const N = 8;
  for (let n = 0; n < N; n++) {
    const w = world(),
      q = [rand() - 0.5, rand() - 0.5, rand() - 0.5, rand() - 0.5],
      l = Math.hypot(...q);
    const b = w.put(kind, 0, 1.2 + FORMS[kind].reach, 0, q.map((v) => v / l));
    let before = energy(w),
      t = 0;
    run(w, 14, (now) => {
      const e = energy(w);
      gained = Math.max(gained, (e - before) / (FORMS[kind].mass * 9.81));
      before = e;
      if (!b.asleep) t = now;
      if (now > 1) worst = Math.max(worst, sunk(w, b));
    });
    longest = Math.max(longest, t);
    if (b.asleep) asleep++;
  }
  const round = FORMS[kind].ball;
  check(asleep === N && worst < 0.03 && gained < 0.012 && longest < (round ? 13 : 9), `${kind.padEnd(9)} all still after ${longest.toFixed(1)} s, deepest ${(worst * 1000).toFixed(0)} mm, energy up at most ${(gained * 1000).toFixed(1)} mm of height`);
}

console.log("Hit by the chair");
console.log("            speed  chair after   thing: top speed  highest  travel  still after");
for (const kind of ["chair", "table", "cone", "bin", "bike", "scooter", "barrier", "olive", "parasol", "menu", "crate", "carton0", "football", "bottle", "can", "tower1"])
  for (const v of [5, 12, 20]) {
    const w = world(),
      b = w.put(kind, 0.08, 0.002, 0, yaw(0.5), false),
      s = chair(v);
    let top = 0,
      high = 0,
      slow = v,
      t = 0,
      shoves = 0,
      hit = 0;
    run(w, 14, (now, events) => {
      top = Math.max(top, Math.hypot(b.vx, b.vz));
      high = Math.max(high, b.py - b.form.com[1]);
      if (events.length) (hit ||= now), shoves++;
      if (hit && now < hit + 0.25) slow = Math.min(slow, s.vz);
      if (hit && now > hit + 1.2) (s.want = 0), (s.x = 60); // Out of the way again.
      if (!b.asleep) t = now;
    }, s);
    const travel = Math.hypot(b.px, b.pz);
    const light = b.form.mass < 5;
    const ok =
      shoves > 0 && b.asleep && top < v * 1.55 + 0.5 && top > (b.form.mass > 30 ? 0.2 : 0.35) * v && high < 0.5 + v * 0.1 && sunk(w, b) < 0.03 && (light ? slow > v * 0.93 : slow < v);
    check(ok, `${kind.padEnd(9)} ${String(v).padStart(2)}  ${slow.toFixed(1).padStart(6)}  ${top.toFixed(1).padStart(14)}  ${high.toFixed(2).padStart(10)}  ${travel.toFixed(1).padStart(8)}  ${(t - hit).toFixed(1).padStart(6)}`);
  }

console.log("Walls, kerbs and stairs");
{
  const wall = [segment({ h: 3 }, -5, 3, 5, 3, 0.09)];
  for (const kind of ["crate", "can", "football", "chair", "cone"]) {
    const w = world(flat, wall),
      b = w.put(kind, 0, 0.01, 0);
    b.vz = 26;
    let far = -9;
    run(w, 5, () => (far = Math.max(far, b.pz)));
    check(far < 3, `${kind} thrown at a wall at 26 m/s stops at ${far.toFixed(2)} m of 2.91`);
  }
  const w = world(flat, wall),
    b = w.put("bin", 0, 0.002, 1.5, yaw(Math.PI), false),
    s = chair(5, -3);
  run(w, 6, () => {}, s);
  check(b.pz < 2.95 && s.z < 2.6 && Math.abs(s.vz) < 0.6, `bin wedged against a wall holds the chair: chair at ${s.z.toFixed(2)} m doing ${s.vz.toFixed(2)} m/s, bin at ${b.pz.toFixed(2)}`);
  const stairs = world(groundHeight);
  const drop = ["football", "can", "crate", "cone", "chair", "bottle"].map((k, i) => {
    const x = 42 + i * 1.6,
      c = stairs.put(k, x, groundHeight(x, -19) + 0.02, -19);
    c.vz = -4;
    return c;
  });
  let deep = 0;
  run(stairs, 30, () => (deep = Math.max(deep, ...drop.map((c) => c.py - groundHeight(c.px, c.pz)).map((v) => -v))));
  check(deep < 0.02 && drop.every((c) => c.asleep), `down the long stairs: all at rest, ${drop.map((c) => c.kind + " " + groundHeight(c.px, c.pz).toFixed(1)).join(", ")}`);
  const kerb = world(groundHeight),
    x = 20,
    z = 77.2;
  const toRoad = ["cone", "football", "crate"].map((k, i) => {
    const c = kerb.put(k, x + i * 1.2, groundHeight(x + i * 1.2, z) + 0.02, z);
    c.vz = 5;
    return c;
  });
  run(kerb, 14);
  check(toRoad.every((c) => c.asleep && sunk(kerb, c) < 0.03), `off the kerb into the road: ${toRoad.map((c) => c.kind + " z " + c.pz.toFixed(1)).join(", ")}`);
}

console.log("Water");
{
  // A basin 0.8 m deep.
  const w = world(() => -0.8);
  w.water = () => 0;
  const list = ["football", "beachball", "papers", "crate", "table"].map((k, i) => w.put(k, i * 1.5, 0.6, 0));
  run(w, 14);
  const y = Object.fromEntries(list.map((b) => [b.kind, b.py]));
  check(Math.abs(y.football) < 0.12 && Math.abs(y.beachball) < 0.22, `balls float: football ${y.football.toFixed(2)} m, beach ball ${y.beachball.toFixed(2)} m from the surface`);
  check(y.table < -0.3 && list.every((b) => b.speed < 0.05), `a table sinks to ${y.table.toFixed(2)} m, everything calm: fastest ${Math.max(...list.map((b) => b.speed)).toFixed(3)} m/s`);
}
console.log("Cost");
{
  const w = world(groundHeight);
  const kinds = ["chair", "chair", "table", "cone", "crate", "crate", "carton0", "bin", "bike", "barrier", "scooter", "bottle", "can", "football", "chair", "cone", "crate", "table", "menu", "olive"];
  for (let i = 0; i < 150; i++) w.put("chair", 60 + (i % 15) * 2, 0, 20 + i, yaw(0), false);
  const list = kinds.map((k, i) => w.put(k, ((i % 5) - 2) * 0.62, groundHeight(0, 40) + 0.02 + Math.floor(i / 10) * 1.3, 40 + Math.floor((i % 10) / 5) * 0.8, yaw(i)));
  const s = Object.assign(chair(0, 36), { x: 0, y: groundHeight(0, 36) });
  const times = [];
  let contacts = 0;
  for (let i = 0; i < 2400; i++) {
    if (i % 240 === 0) for (const b of list) (b.vy = 3 * rand()), (b.vx = 4 * (rand() - 0.5)), (b.wx = 5 * (rand() - 0.5)), w.wake(b);
    s.z = 36 + ((i / 120) % 8);
    s.vz = 1;
    const n = w.awake.length,
      t = performance.now();
    w.step(DT, s);
    if (n >= 18) times.push(performance.now() - t);
    contacts = Math.max(contacts, w.count);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  check(mean < 0.4, `${times.length} steps with 18 to 20 awake of 170: mean ${mean.toFixed(3)} ms, 95% ${times[Math.floor(times.length * 0.95)].toFixed(3)} ms, up to ${contacts} contacts`);
  for (const b of w.bodies) w.rest(b);
  w.awake.length = 0;
  const t = performance.now();
  for (let i = 0; i < 20000; i++) w.step(DT, s);
  console.log(`          everything asleep: ${(((performance.now() - t) / 20000) * 1000).toFixed(1)} µs a step`);
}
console.log(failures ? failures + " checks failed" : "all good");
process.exit(failures ? 1 : 0);
