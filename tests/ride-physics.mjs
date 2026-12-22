// node tests/ride-physics.mjs
// Rides the chair without a picture and checks that it behaves like one:
// speeds, stopping, cornering, drifting, slopes, kerbs, stairs, hops, falls,
// and a long careless ride. Prints what it measured; exits with 1 if any fails.
import { TUNE, WHEELS, createVehicle, placeVehicle, stepVehicle, jumpVehicle, flipVehicle } from "../physics.js";
import { groundHeight } from "../terrain.js";

const DT = 1 / 120;
const DEG = 180 / Math.PI;
const GROUND = {
  dry: { kind: "stone", grip: 1, rolling: 0, wet: 0, rough: 0.12, loose: 0 },
  wet: { kind: "stone", grip: 0.76, rolling: 0.16, wet: 1, rough: 0.12, loose: 0 },
  rain: { kind: "stone", grip: 0.45, rolling: 0.16, wet: 1, rough: 0.12, loose: 0 },
  cobbles: { kind: "road", grip: 0.88, rolling: 0.15, wet: 0, rough: 1, loose: 0 },
  gravel: { kind: "gravel", grip: 0.8, rolling: 0.35, wet: 0, rough: 0.7, loose: 1 },
  grass: { kind: "grass", grip: 0.85, rolling: 0.5, wet: 0, rough: 0.45, loose: 0.03 },
  puddle: { kind: "water", grip: 0.62, rolling: 1.05, wet: 1, rough: 0.12, loose: 0 },
};
const flat = () => 0;
const kerb = (h, z0 = 3) => (x, z) => (z > z0 ? h : 0);

let failed = 0;
function check(name, ok, seen) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(46)} ${seen}`);
}
const n = (x, d = 1) => (x === undefined ? "never" : x.toFixed(d));

// Ride for `secs`; `input` is a stick position or a function of time.
function ride({ x = 0, z = 0, y, yaw = 0, v = 0, secs = 3, input = {}, ground = "dry", terrain = flat, before, each }) {
  const s = placeVehicle(createVehicle(), x, y ?? terrain(x, z), z, yaw);
  s.vx = Math.sin(yaw) * v;
  s.vz = Math.cos(yaw) * v;
  for (const w of s.wheels) w.rim = v;
  before?.(s);
  const log = [];
  for (let i = 0; i < secs / DT; i++) {
    const t = i * DT,
      stick = typeof input === "function" ? input(t, s) : input;
    const landing = stepVehicle(s, { throttle: 0, steer: 0, surface: GROUND[ground], ...stick }, DT, terrain);
    each?.(s, t);
    const ahead = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw),
      side = s.vx * Math.cos(s.yaw) - s.vz * Math.sin(s.yaw);
    log.push({
      t: t + DT,
      v: Math.hypot(s.vx, s.vz),
      ahead,
      // Degrees between where the nose points and where the chair goes.
      nose: Math.atan2(-side, Math.abs(ahead)) * DEG,
      turn: s.yawRate,
      side: s.sideForce,
      pitch: s.pitch * DEG,
      roll: s.roll * DEG,
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
      loads: s.wheels.map((w) => w.load),
      air: s.grounded ? 0 : DT,
      landing,
    });
  }
  const at = (t) => log[Math.min(log.length, Math.round(t / DT)) - 1],
    sum = (f) => log.reduce((a, l) => a + f(l), 0),
    max = (f) => Math.max(...log.map(f)),
    min = (f) => Math.min(...log.map(f));
  return { s, log, at, sum, max, min, end: log.at(-1), first: (f) => log.find(f) };
}

// Speed ---------------------------------------------------------------------
{
  const cruise = ride({ secs: 7, input: { throttle: 1 } }),
    boost = ride({ secs: 9, input: { throttle: 1, boost: true } });
  check("cruising speed 12 to 13.5 m/s", cruise.end.v > 12 && cruise.end.v < 13.5, n(cruise.end.v));
  check("boost speed 21 to 24 m/s", boost.end.v > 21 && boost.end.v < 24, n(boost.end.v));
  check("moves within a tenth of a second", cruise.at(0.1).v > 0.15, `${n(cruise.at(0.1).v, 2)} m/s at 0.1 s`);
  const to = (r, v) => r.first((l) => l.v > v)?.t;
  check("0 to 12 m/s under 2.6 s", to(cruise, 12) < 2.6, `${n(to(cruise, 12), 2)} s, boost to 20 in ${n(to(boost, 20), 2)} s`);
  check("squats under power, never tips", boost.min((l) => l.pitch) > -12 && boost.min((l) => l.pitch) < -4, `${n(boost.min((l) => l.pitch))} deg`);
  const back = ride({ secs: 3, input: { throttle: -1 } });
  check("reverses straight at up to 4 m/s", back.end.v < 4.3 && back.end.v > 3 && Math.abs(back.end.x) < 0.3, `${n(back.end.v)} m/s, ${n(back.end.x, 2)} m off line`);
}

// Stopping ------------------------------------------------------------------
{
  const stop = {},
    street = Object.keys(GROUND).filter((g) => g !== "rain");
  for (const ground of street) {
    const r = ride({ v: 12.6, secs: 6, ground, input: { throttle: -1 } });
    stop[ground] = r.first((l) => l.ahead < 0.05)?.z;
  }
  const seen = Object.entries(stop).map(([k, m]) => `${k} ${n(m)}`).join(", ");
  check("brakes from cruise in 7 to 14 m everywhere", Object.values(stop).every((m) => m > 7 && m < 14), seen);
  check("wet and gravel take longer than dry", stop.wet > stop.dry * 1.1 && stop.gravel > stop.dry * 1.25, seen);
  const free = ride({ v: 12.6, secs: 8 });
  const still = free.first((l) => l.v < 0.05);
  check("let go, it glides 18 to 35 m and stands", still && still.z > 18 && still.z < 35, `${n(still?.z)} m in ${n(still?.t, 2)} s`);
  // One small nod, no shuffling to and fro, and then not a hair.
  const signs = free.log.filter((l) => Math.abs(l.ahead) > 0.01).map((l) => Math.sign(l.ahead)),
    turns = signs.filter((a, i) => i && a !== signs[i - 1]).length,
    nod = free.log.filter((l) => l.t > still.t).map((l) => l.pitch - free.end.pitch);
  check("comes to rest without rocking", turns === 0 && Math.min(...nod) > -0.1 && nod[72] < 0.5, `${turns} reversals, nose sinks ${n(nod[0])} deg once, ${n(nod[72], 2)} left after 0.6 s`);
}

// Cornering -----------------------------------------------------------------
{
  const quick = ride({ v: 12.6, secs: 0.4, input: { throttle: 1, steer: 1 } });
  check("the nose answers within a tenth of a second", quick.at(0.1).turn > 0.15, `${n(quick.at(0.1).turn, 2)} rad/s at 0.1 s, ${n(quick.at(0.25).turn, 2)} at 0.25 s`);
  // Pulling away with the stick hard over, the circle opens.
  const away = ride({ secs: 5, input: { throttle: 1, steer: 1 } });
  check("throttle and full lock from rest gather speed", away.at(2).v > 7 && away.end.v > 8, `${n(away.at(1).v)}, ${n(away.at(2).v)}, ${n(away.end.v)} m/s at 1, 2 and 5 s`);
  const tap = ride({ v: 12.6, secs: 2, input: (t) => ({ throttle: 1, steer: t > 0.2 && t < 0.5 ? 1 : 0 }) }),
    path = (t) => Math.atan2(tap.at(t).x - tap.at(t - 0.05).x, tap.at(t).z - tap.at(t - 0.05).z) * DEG;
  check("a short tap ends when the key does", path(1.9) - path(0.5) < 13, `${n(path(0.5))} deg while held, ${n(path(1.9) - path(0.5))} after`);
  const pull = {};
  for (const ground of Object.keys(GROUND).filter((g) => g !== "rain")) {
    const r = ride({ v: 12, secs: 3, ground, input: { throttle: 1, steer: 0.45 } });
    pull[ground] = { radius: r.end.v / Math.abs(r.end.turn), nose: r.end.nose, roll: r.end.roll };
  }
  check("half lock grips and holds a steady bend", Object.values(pull).every((p) => p.nose > 0 && p.nose < 12), Object.entries(pull).map(([k, p]) => `${k} r ${n(p.radius, 0)} m nose ${n(p.nose, 0)}`).join(", "));
  check("runs wide on wet stone", pull.wet.radius > pull.dry.radius * 1.15, `${n(pull.dry.radius)} m dry, ${n(pull.wet.radius)} m wet`);
  check("leans out of the bend", pull.dry.roll > 1.5 && pull.dry.roll < 9, `${n(pull.dry.roll)} deg`);
  const hard = ride({ v: 13, secs: 1, input: { throttle: 1, steer: 1 } });
  check("the inside wheel goes light at the limit", hard.min((l) => l.loads[1]) < 1.2, `${n(hard.min((l) => l.loads[1]), 2)} of ${n(WHEELS[1].load, 2)} N/kg left`);
  check("more than 1 g of grip on dry stone", hard.max((l) => l.side) > 9.8, `${n(hard.max((l) => l.side))} m/s2`);
  const weave = ride({ v: 12, secs: 6, input: (t) => ({ throttle: 1, steer: 0.6 * Math.sign(Math.sin((t * Math.PI) / 0.6)) }) });
  const late = weave.log.slice(-288);
  check("slalom keeps its pace and its line", weave.min((l) => l.v) > 11 && Math.max(...late.map((l) => Math.abs(l.nose))) < 12, `slowest ${n(weave.min((l) => l.v))} m/s, widest slip ${n(Math.max(...late.map((l) => Math.abs(l.nose))))} deg`);
}

// Turning about the drive axle -------------------------------------------------
{
  const AXLE = WHEELS[0].z,
    TAIL = WHEELS[2].z,
    point = (l, d) => [l.x + Math.sin(l.yaw) * d, l.z + Math.cos(l.yaw) * d],
    strays = (r, d) => {
      const [x, z] = point(r.log[0], d);
      return r.max((l) => Math.hypot(point(l, d)[0] - x, point(l, d)[1] - z));
    };
  check("the big wheels lead and carry 60 to 70 %", AXLE > 0.15 && TAIL < -0.2 && WHEELS[0].load * 2 >= 0.599 * 9.81 && WHEELS[0].load * 2 <= 0.701 * 9.81, `axle ${n(AXLE, 2)} m ahead of the origin, castors ${n(AXLE - TAIL, 2)} m behind it, ${n((WHEELS[0].load * 200) / 9.81, 0)} %`);
  const spin = ride({ secs: 3.2, input: (t) => ({ steer: t < 2 ? 1 : 0 }) }),
    rate = (r, t) => r.at(t).turn * DEG;
  check("a pivot stays on the drive axle", strays(spin, AXLE) < 0.08 && strays(spin, 0) > 0.35 && strays(spin, TAIL) > 0.9, `axle strays ${n(strays(spin, AXLE) * 100)} cm, seat ${n(strays(spin, 0) * 100)}, castors ${n(strays(spin, TAIL) * 100)}`);
  check("95 to 110 degrees a second on the spot", rate(spin, 1.5) > 95 && rate(spin, 1.5) < 110, `${n(rate(spin, 1.5), 0)} deg/s`);
  const full = rate(spin, 1.5),
    most = spin.first((l) => l.turn * DEG > full * 0.9)?.t;
  check("it eases in over about half a second", rate(spin, 0.1) > 2 && rate(spin, 0.1) < 20 && most > 0.4 && most < 0.8, `${[0.1, 0.2, 0.3, 0.4, 0.5].map((t) => n(rate(spin, t), 0)).join(", ")} deg/s, nine tenths after ${n(most, 2)} s`);
  check("and out again without swinging back", rate(spin, 2.1) > full * 0.6 && Math.abs(rate(spin, 2.6)) < 8 && spin.min((l) => l.turn * DEG) > -8, `${[2.1, 2.3, 2.5, 2.7].map((t) => n(rate(spin, t), 0)).join(", ")} deg/s after letting go at 2 s`);
  const half = rate(ride({ secs: 1.6, input: { steer: 0.5 } }), 1.5);
  check("half a stick turns about half as fast", half > full * 0.4 && half < full * 0.6, `${n(half, 0)} deg/s`);
  const bend = ride({ v: 2, secs: 0.6, input: { throttle: 0.15, steer: 1 } }),
    out = -Math.min(...bend.log.map((l) => point(l, TAIL)[0]));
  check("turning in, the back swings out behind", out > 0.04 && bend.end.yaw > 0.3, `${n(out * 100)} cm to the outside at 2 m/s`);
  const knocks = [];
  let seen = 0;
  ride({ z: 1, v: 6, secs: 1, input: { throttle: 1 }, terrain: kerb(0.12), each: (s, t) => s.strikeId !== seen && ((seen = s.strikeId), knocks.push([t, s.strike])) });
  check("a kerb is two knocks, the second softer", knocks.length === 2 && knocks[1][0] - knocks[0][0] > 0.05 && knocks[1][1] < knocks[0][1] * 0.8, knocks.map(([t, hit]) => `${n(hit)} m/s at ${n(t, 2)} s`).join(", "));
}

// Drifting ------------------------------------------------------------------
{
  const held = (on, off, boost) => (t) => ({ throttle: 1, boost, steer: t > on && t < off ? 1 : 0 });
  for (const [ground, boost] of [["dry", false], ["dry", true], ["wet", true], ["gravel", true], ["grass", true]]) {
    const r = ride({ v: boost ? 16 : 12.6, secs: 4.4, ground, input: held(0.2, 2.6, boost) });
    const start = r.first((l) => l.nose > 15)?.t - 0.2,
      hold = r.log.filter((l) => l.t > 1.9 && l.t < 2.6).map((l) => l.nose),
      spread = Math.max(...hold) - Math.min(...hold),
      gone = r.log.find((l) => l.t > 2.6 && Math.abs(l.nose) < 5)?.t - 2.6,
      swing = Math.min(...r.log.filter((l) => l.t > 2.6).map((l) => l.nose));
    check(
      `one key drifts on ${ground}${boost ? ", boosting" : ""}`,
      start < 1.4 && Math.min(...hold) > 18 && Math.max(...hold) < 48 && spread < 16 && gone < 1 && swing > -8,
      `15 deg after ${n(start, 2)} s, holds ${n(Math.min(...hold), 0)} to ${n(Math.max(...hold), 0)}, straight ${n(gone, 2)} s after release, ${n(r.at(2.6).v)} m/s kept`
    );
  }
  const rest = {};
  for (const ground of ["dry", "cobbles", "gravel", "rain"]) {
    const r = ride({ v: 12.6, secs: 3, ground, input: held(0.2, 9) });
    rest[ground] = { nose: r.max((l) => l.nose), v: r.end.v };
  }
  check("the ground decides the angle of a slide", rest.dry.nose < 28 && rest.gravel.nose > rest.dry.nose + 5 && rest.rain.nose > rest.gravel.nose, Object.entries(rest).map(([k, r]) => `${k} ${n(r.nose, 0)}`).join(", ") + " deg");
  check("a dry slide keeps most of its speed", rest.dry.v > 10.5, `${n(rest.dry.v)} of 12.6 m/s after 2.8 s`);
  const long = ride({ v: 16, secs: 9, input: { throttle: 1, boost: true, steer: 1 } });
  check("held for nine seconds it never spins out", long.max((l) => Math.abs(l.nose)) < 60, `widest ${n(long.max((l) => Math.abs(l.nose)))} deg`);
  const link = ride({ v: 15, secs: 6, input: (t) => ({ throttle: 1, boost: true, steer: t < 0.2 || t > 5 ? 0 : Math.floor((t - 0.2) / 1.6) % 2 ? -1 : 1 }) });
  const sides = [1.7, 3.3, 4.9].map((t) => link.at(t).nose);
  check("links left, right, left", sides[0] > 20 && sides[1] < -20 && sides[2] > 20, `${sides.map((a) => n(a, 0)).join(", ")} deg, ${n(link.at(4.9).v)} m/s at the end`);
}

// Slopes --------------------------------------------------------------------
{
  const hill = (g) => (x, z) => z * g;
  // Set down on a slope it settles on its springs; after that it may not creep.
  const parked = [0.05, 0.15, 0.25, 0.35].map((g) => {
    const r = ride({ secs: 21, terrain: hill(g) });
    return Math.hypot(r.end.x - r.at(1).x, r.end.z - r.at(1).z) * 100;
  });
  check("stands on streets of 5 to 35 %", Math.max(...parked) < 1, `crept ${parked.map((c) => n(c, 2)).join(", ")} cm in 20 s`);
  const loose = ride({ v: 5, secs: 10, terrain: hill(-0.3) });
  check("let go, it stops by itself on 30 %", loose.end.v < 0.05, `after ${n(loose.first((l) => l.v < 0.05)?.t)} s`);
  const level = ride({ v: 12, secs: 5, input: { throttle: 1 } }).end.v,
    up = ride({ v: 12, secs: 5, input: { throttle: 1 }, terrain: hill(0.2) }).end.v,
    down = ride({ v: 12, secs: 5, input: { throttle: 1 }, terrain: hill(-0.2) }).end.v;
  check("gains downhill, loses uphill", down > level + 1.2 && up < level - 0.8 && up > 6, `${n(up)} up, ${n(level)} flat, ${n(down)} down`);
  const across = ride({ v: 8, secs: 4, terrain: (x) => x * 0.25, input: { throttle: 0.6 } });
  check("crosses a 25 % bank without tipping", across.max((l) => Math.abs(l.roll)) < 26 && across.end.v > 6, `rolls ${n(across.max((l) => Math.abs(l.roll)))} deg`);
}

// Kerbs and stairs ------------------------------------------------------------
{
  const climbs = (h, v, yaw = 0) => {
    const r = ride({ z: 1.8, v, yaw, secs: 5, input: { throttle: 1 }, terrain: kerb(h) });
    return { up: r.end.y > h - 0.02, r };
  };
  for (const [h, yes] of [[0.05, true], [0.1, true], [0.15, true], [0.25, false]]) {
    const done = [0, 3, 8].map((v) => climbs(h, v).up);
    check(`${h * 100} cm kerb is ${yes ? "climbed" : "refused"}`, done.every((d) => d === yes), `from rest, 3 and 8 m/s: ${done.map((d) => (d ? "up" : "no")).join(", ")}`);
  }
  check("20 cm needs a run at it", !climbs(0.2, 0).up && climbs(0.2, 5).up && climbs(0.2, 12).up, "refused from rest, climbed from 5 and 12 m/s");
  const cost = [0.05, 0.1, 0.13, 0.15].map((h) => {
    const r = ride({ z: -4, v: 12.6, secs: 1, input: { throttle: 1 }, terrain: kerb(h) }),
      was = r.first((l) => l.z > 2)?.v,
      is = r.first((l) => l.z > 4.2)?.v;
    return { share: 1 - is / was, id: r.s.strikeId, walls: r.s.bumpId };
  });
  check("a kerb costs speed, a tall one much more", cost[0].share < 0.1 && cost[1].share > 0.15 && cost[3].share > 0.33 && cost[3].share < 0.5, cost.map((c) => `${n(c.share * 100, 0)} %`).join(", ") + " for 5, 10, 13, 15 cm");
  check("each wheel that meets an edge is a strike, not a bump", cost.every((c) => c.id >= 2 && !c.walls), cost.map((c) => c.id).join(", ") + " strikes");
  const askew = [0.05, 0.1, 0.13].map((h) => climbs(h, 5, 0.9));
  check("takes kerbs at 50 degrees, one side first", askew.every((a) => a.up && a.r.max((l) => Math.abs(l.roll)) > 2 && a.r.max((l) => Math.abs(l.roll)) < 30), askew.map(({ r }) => `${n(r.max((l) => Math.abs(l.roll)))} deg`).join(", "));
  const pop = ride({ z: -4, v: 13, secs: 2, input: { throttle: 1 }, terrain: kerb(0.13) });
  check("pops off a kerb at cruise and rides on", pop.sum((l) => l.air) > 0.15 && pop.s.state === "riding" && pop.end.v > 9, `${n(pop.sum((l) => l.air), 2)} s in the air`);
  for (const [name, throttle] of [["down the terrace stairs", 0.3], ["down them flat out", 1]]) {
    const r = ride({ x: 46, z: -16, yaw: Math.PI, secs: 6, input: { throttle }, terrain: groundHeight }),
      fall = r.end.y - groundHeight(46, -16);
    check(name, r.s.state === "riding" && fall < -6 && r.s.ax[4] > 0.8 && Math.abs(Math.sin(r.s.yaw)) < 0.3, `${n(fall)} m, pitch up to ${n(r.max((l) => Math.abs(l.pitch)), 0)} deg, ${n(r.end.v)} m/s at the end`);
  }
  // Up: always possible, never a ramp.
  const times = [],
    speeds = [];
  let tries = 0;
  for (const v of [0, 12.6])
    for (const lean of [-30, -15, 0, 15, 30])
      for (const x of [-60, -56]) {
        tries++;
        const r = ride({ x: x - Math.tan(lean / DEG) * 6, z: -51.2, yaw: lean / DEG, v, secs: 34, input: (t, s) => ({ throttle: s.z > -20 ? 0 : 1 }), terrain: groundHeight }),
          top = r.first((l) => l.z > -20.6);
        if (top && r.s.state === "riding") times.push(top.t);
        speeds.push(...r.log.filter((l) => l.z > -46 && l.z < -38).map((l) => l.v));
      }
  times.sort((a, b) => a - b);
  speeds.sort((a, b) => a - b);
  const usual = speeds[speeds.length >> 1];
  check("up the great stairs from every sensible angle", times.length === tries, `${times.length} of ${tries}, ${n(times[0], 0)} to ${n(times.at(-1), 0)} s`);
  check("and it is a labour", usual > 1 && usual < 3.2 && times[0] > 9, `${n(usual)} m/s halfway`);
}

// Hops, flips and landings ------------------------------------------------------
{
  const hop = ride({ v: 10, secs: 2, input: { throttle: 1 }, before: jumpVehicle });
  check("hops 0.7 to 1 m", hop.max((l) => l.y) > 0.7 && hop.max((l) => l.y) < 1, `${n(hop.max((l) => l.y), 2)} m`);
  for (const [name, throttle, steer] of [["front flip", 1, 0], ["back flip", -1, 0], ["spin", 0, 1]]) {
    let flipped = false;
    const r = ride({
      v: 11,
      secs: 3,
      y: 1.6,
      input: { throttle: throttle && 1, steer: 0 },
      before: (s) => ((s.grounded = false), (s.vy = 5), (s.hopped = 0.1)),
      each: (s, t) => t > 0.1 && !flipped && (flipped = flipVehicle(s, flat, throttle, steer)),
    });
    check(`${name} lands on its wheels`, flipped && r.s.proud === 1 && r.s.state === "riding" && r.s.ax[4] > 0.98, `${n(r.end.v)} m/s after`);
  }
  const tilt = (roll, pitch) => (s) => {
    s.grounded = false;
    const a = roll / 2,
      b = pitch / 2;
    s.q = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b) * Math.sin(a), Math.cos(b) * Math.cos(a)];
  };
  const one = ride({ y: 0.7, v: 8, secs: 2.5, input: { throttle: 1 }, before: tilt(0.5, 0) });
  check("lands on one wheel and settles", one.s.state === "riding" && Math.abs(one.end.roll) < 3, `rolled ${n(one.max((l) => Math.abs(l.roll)), 0)} deg`);
  for (const [name, a, b] of [["on its side", 1.6, 0], ["upside down", 3.1, 0], ["on its back", 0, -1.6]]) {
    const r = ride({ y: 0.6, secs: 4, before: tilt(a, b) });
    check(`rights itself ${name}`, r.s.ax[4] > 0.98 && r.s.grounded, `after ${n(r.log.find((l) => l.loads.every((N) => N > 0.05))?.t, 2)} s`);
  }
  const drop = ride({ y: 5, v: 8, secs: 3, input: { throttle: 1 }, before: (s) => (s.grounded = false) });
  check("a five metre drop is swallowed", drop.s.state === "riding" && drop.min((l) => l.y) > -0.12, `body never below ${n(drop.min((l) => l.y), 2)} m`);
}

// Every awkward meeting with an edge, looking only for wrong numbers ----------------
{
  let rides = 0,
    odd = 0,
    fastest = 0;
  for (let h = 0.17; h < 0.4; h += 0.03)
    for (let yaw = 0; yaw < 6.2; yaw += 0.52)
      for (const throttle of [1, -1]) {
        const r = ride({ z: 2.4, yaw, secs: 3, input: (t) => ({ throttle: t % 0.8 < 0.4 ? throttle : 0 }), terrain: kerb(h) });
        rides++;
        if (!Number.isFinite(r.sum((l) => l.x + l.y + l.pitch + l.turn + l.side + l.loads[0]))) odd++;
        fastest = Math.max(fastest, r.max((l) => Math.abs(l.turn)));
      }
  check("no edge makes a wrong number", !odd, `${odd} of ${rides} rides`);
  check("no edge whips the chair round", fastest < 5, `at most ${n(fastest)} rad/s`);
  const lost = ride({ v: 10, secs: 2, input: { throttle: 1 }, each: (s, t) => Math.abs(t - 1) < DT / 2 && (s.vx = NaN) });
  check("should one appear, the chair stands where it was", Number.isFinite(lost.end.x + lost.end.v) && lost.end.z > 9, `${n(lost.at(1).z)} m, then rides on to ${n(lost.end.z)} m`);
}

// Castors ---------------------------------------------------------------------
{
  const r = ride({ v: 4, secs: 4, input: (t) => ({ throttle: t < 1 ? 1 : -1 }) });
  const back = r.s.wheels.slice(2).map((w) => Math.abs(w.turn) * DEG);
  check("the castors swing right round in reverse", back.every((a) => a > 165), back.map((a) => n(a, 0)).join(", ") + " deg");
  let widest = 0;
  ride({ v: 5, secs: 5, ground: "cobbles", input: { throttle: 0.4 }, each: (s, t) => t > 1 && (widest = Math.max(widest, Math.abs(s.wheels[2].turn) * DEG)) });
  check("they tremble on cobbles but track", widest > 0.5 && widest < 25, `${n(widest)} deg`);
}

// A long careless ride, twice, over the real ground --------------------------------
{
  const kinds = Object.keys(GROUND);
  const wander = (seed) => {
    let r = seed;
    const dice = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const s = placeVehicle(createVehicle(), 0, groundHeight(0, 30), 30, 0);
    const under = (x, y, z) => GROUND[kinds[Math.abs(Math.floor(x / 7) + 3 * Math.floor(z / 7)) % kinds.length]];
    let stick = {},
      worst = 0,
      odd = "",
      falls = 0;
    const steps = 360 * 120,
      began = performance.now();
    for (let i = 0; i < steps; i++) {
      if (i % 30 === 0 && dice() < 0.5) stick = { throttle: Math.round(dice() * 3 - 0.9), steer: Math.round(dice() * 2.6 - 1.3), boost: dice() < 0.4, under };
      if (dice() < 0.004) jumpVehicle(s) || flipVehicle(s, groundHeight, stick.throttle, stick.steer);
      stepVehicle(s, stick, DT, groundHeight);
      if (![s.x, s.y, s.z, s.vx, s.vy, s.vz, s.wx, s.wy, s.wz, ...s.q].every(Number.isFinite) || !s.wheels.every((w) => Number.isFinite(w.fx + w.fy + w.turn + w.rim + w.work))) {
        odd = `not a number after ${n(i * DT)} s`;
        break;
      }
      worst = Math.max(worst, Math.hypot(s.vx, s.vy, s.vz));
      const lost = Math.hypot(s.x, s.z - 30) > 95;
      if (s.state !== "riding") falls++;
      if (lost || s.state !== "riding") {
        const x = dice() * 60 - 30,
          z = dice() * 60 - 10;
        s.state = "riding";
        placeVehicle(s, x, groundHeight(x, z), z, dice() * 6);
      }
    }
    return { odd, worst, falls, cost: (performance.now() - began) / steps, mark: [s.x, s.y, s.z, s.yaw, s.vx].join() };
  };
  const a = wander(4711),
    b = wander(4711);
  check("six careless minutes without a wrong number", !a.odd && a.worst < 40, a.odd || `fastest ${n(a.worst)} m/s, ${a.falls} falls`);
  check("the same ride twice ends in the same place", a.mark === b.mark, a.mark.split(",").slice(0, 3).map((v) => (+v).toFixed(4)).join(" "));
  check("a step costs under 0.15 ms", Math.min(a.cost, b.cost) < 0.15, `${n(Math.min(a.cost, b.cost), 4)} ms`);
}

console.log(failed ? `\n${failed} failed` : "\nall good");
process.exit(failed ? 1 : 0);
