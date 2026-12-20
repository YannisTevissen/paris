import assert from "node:assert/strict";
import { createVehicle, jumpVehicle, stepVehicle, flipVehicle, TUNE } from "../physics.js";
const dt = 1 / 120,
  flat = () => 0,
  neutral = { throttle: 0, steer: 0 };
function run(s, input, seconds, terrain = flat, obstacles = []) {
  let landings = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    let l = stepVehicle(s, input, dt, terrain, obstacles);
    if (l) landings.push(l);
    for (const k of ["x", "y", "z", "vx", "vz", "yaw"]) assert(Number.isFinite(s[k]));
  }
  return landings;
}
let s = createVehicle();
run(s, { ...neutral, throttle: 1 }, 2);
let v = Math.hypot(s.vx, s.vz);
assert(v > 10 && v < 13, "about 40 km/h after two seconds");
run(s, { ...neutral, throttle: 1 }, 4);
assert(Math.abs(Math.hypot(s.vx, s.vz) - 13.4) < 0.6, "cruise near 48 km/h");
v = Math.hypot(s.vx, s.vz);
run(s, neutral, 1.5);
assert(Math.hypot(s.vx, s.vz) > 0 && Math.hypot(s.vx, s.vz) < v * 0.5, "progressive automatic braking");
run(s, neutral, 3);
assert(Math.hypot(s.vx, s.vz) < 0.15, "stops without a brake key");
s = createVehicle();
run(s, { ...neutral, throttle: 1 }, 6);
let t = 0;
while (Math.hypot(s.vx, s.vz) > 0.15 && t < 3) {
  run(s, { ...neutral, throttle: -1 }, 0.05);
  t += 0.05;
}
assert(t < 2, "brake key stops from cruise in under two seconds");
s = createVehicle();
run(s, { ...neutral, throttle: 1, boost: true }, 2);
assert(Math.hypot(s.vx, s.vz) > 17, "nitro passes 60 km/h in two seconds");
assert(s.nitro < 60);
run(s, neutral, 2);
assert(s.nitro > 60);
s = createVehicle();
run(s, { ...neutral, throttle: 1 }, 5);
let y0 = s.yaw;
run(s, { ...neutral, throttle: 1, steer: 1 }, 1);
assert(Math.abs(s.yaw - y0) > 0.6, "turns sharply at cruise");
assert(s.slip > 0.5 && s.state === "riding", "slides into a drift without tipping");
const tarmacSlip = s.slip;
s = createVehicle();
run(s, { ...neutral, throttle: 1 }, 5);
run(s, { ...neutral, throttle: 1, steer: 1, surface: { grip: 0.78, rolling: 0.45 } }, 1);
assert(s.slip > tarmacSlip, "loose gravel slides further than tarmac");
s = createVehicle();
s.yaw = Math.atan2(5, -7);
s.z = 0.65;
s.vz = -7;
s.vx = 5;
const yawBefore = s.yawRate;
stepVehicle(s, { ...neutral }, dt, flat, [{ x: 0, z: 0, w: 30, d: 0.2, h: 3, label: "Wall" }]);
assert(Math.abs(s.yawRate - yawBefore) > 0.3, "glancing impacts spin the chair");
s = createVehicle();
assert(jumpVehicle(s));
assert(!jumpVehicle(s));
let land = run(s, neutral, 1);
assert.equal(land.length, 1);
assert(land[0].duration > 0.7 && land[0].duration < 0.85, "ballistic jump duration");
assert.equal(land[0].flip, 0);
assert(s.grounded && s.y === 0);
s = createVehicle();
run(s, { ...neutral, throttle: 1, boost: true }, 3, flat, [{ x: 0, z: 10, w: 10, d: 2, h: 5 }]);
assert(s.z > 11.5, "no wall tunneling");
const ramp = (x, z) => (z >= 0 && z < 10 ? 3 * (z / 10) ** 2 : 0);
s = createVehicle();
s.z = 1;
s.y = ramp(0, 1);
s.yaw = 0;
let launched = false;
for (let i = 0; i < 600; i++) {
  stepVehicle(s, { ...neutral, throttle: 1 }, dt, ramp);
  if (!s.grounded) {
    launched = true;
    assert(s.vy > 0, "ramp launch carries upward momentum");
    break;
  }
}
assert(launched);
s = createVehicle();
run(s, { ...neutral, throttle: 1 }, 2);
let prior = { vx: s.vx, vz: s.vz };
stepVehicle(s, { ...neutral, throttle: 1, steer: 1 }, dt, flat);
assert(Math.abs(s.vx - prior.vx) < 0.1, "turning does not instantly rotate velocity");
// Fast hard turns drift and lift the inside wheels without tipping; from rest the chair spins on the spot; half stick gives about half speed.
s = createVehicle();
run(s, { ...neutral, throttle: 1 }, 5);
run(s, { ...neutral, throttle: 1, steer: 1 }, 0.8);
assert(s.drift > 0.5, "drift engages at speed");
assert(Math.abs(s.tiltRoll) > 0.15 && s.state === "riding", "inside wheels lift in a fast turn");
run(s, neutral, 3);
assert(Math.abs(s.tiltRoll) < 0.01, "wheels settle back after the turn");
s = createVehicle();
const yawRest = s.yaw,
  x0 = s.x,
  z0 = s.z;
run(s, { ...neutral, steer: 1 }, 1);
assert(Math.abs(s.yaw - yawRest) > 1.3 && Math.hypot(s.x - x0, s.z - z0) < 0.05, "spins on the spot from rest");
s = createVehicle();
run(s, { ...neutral, throttle: 0.5 }, 6);
assert(Math.abs(Math.hypot(s.vx, s.vz) - TUNE.cruise * 0.5) < 1, "half stick gives about half speed");
// Air flips: a full turn off a kicker lands clean and keeps riding; two turns from a flat hop do not.
for (const dir of [1, -1]) {
  s = createVehicle();
  s.vz = -12;
  s.vy = 7;
  s.grounded = false;
  s.y = 1;
  assert(flipVehicle(s, dir));
  let fl = run(s, neutral, 2.5);
  assert(fl.length && fl[0].clean && Math.abs(Math.abs(fl[0].flip) - Math.PI * 2) < 0.05, "full flip lands clean");
  assert.equal(s.state, "riding");
}
s = createVehicle();
assert(!flipVehicle(s, 1), "no flip on the ground");
jumpVehicle(s);
flipVehicle(s, 1);
flipVehicle(s, 1);
run(s, neutral, 2);
assert.notEqual(s.state, "riding", "double flip from a hop is too much");
// Transitions: a quarter (radius 2 m, up to 1.6 m along z) costs speed to climb, and a chair that stalls on
// the steep wall rolls back down instead of parking on it.
{
  const quarter = (x, z) => (z <= 0 ? 0 : z >= 1.9 ? 2 - Math.sqrt(4 - 1.9 * 1.9) : 2 - Math.sqrt(4 - z * z));
  quarter.smooth = () => true;
  let q = createVehicle();
  Object.assign(q, { z: -0.2, vz: 5 });
  let peak = 0;
  for (let i = 0; i < 240; i++) {
    stepVehicle(q, neutral, dt, quarter);
    peak = Math.max(peak, q.z);
  }
  assert(peak > 0.5 && peak < 1.9, "coasting climbs part way up the wall");
  assert(q.z < peak - 0.3 && q.vz < 0, "stalls and rolls back down the transition");
}
console.log(
  "PASS: transitions trade speed for height and roll back; acceleration, cruise, automatic braking, brake key, nitro, cornering drift, surface grip, impact spin, recharge, jump lockout, ballistic flight, landing, wall collision, ramp launch, finite grip, drift, two-wheel lift, spin on the spot, proportional stick, air flips."
);
