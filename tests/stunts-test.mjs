import assert from "node:assert/strict";
import { createVehicle, stepVehicle, jumpVehicle } from "../physics.js";
const dt = 1 / 120,
  flat = () => 0,
  rail = { id: "test", ax: 0, az: 20, bx: 0, bz: -12, height: 0.82 },
  collider = { x: 0, z: 4, w: 0.14, d: 32, h: 0.82, railId: "test" };
function run(s, input = {}, seconds = 1, rails = [], obstacles = []) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    stepVehicle(s, { throttle: 0, steer: 0, ...input }, dt, flat, obstacles, rails);
    for (const k of ["x", "y", "z", "health", "tiltPitch", "tiltRoll"]) assert(Number.isFinite(s[k]));
  }
}
for (const [stance, lean] of [
  ["wheelie", { leanForward: -1 }],
  ["nose", { leanForward: 1 }],
  ["left", { leanSide: 1 }],
  ["right", { leanSide: -1 }],
]) {
  const s = createVehicle();
  s.vz = -3;
  run(s, { balance: true, ...lean }, 0.8);
  assert.equal(s.stance, stance);
  const angle = Math.abs(s.tiltPitch) + Math.abs(s.tiltRoll);
  assert(angle > 0.09 && angle < 0.3, "lift builds through angular acceleration");
  run(s, {}, 2.2);
  assert.equal(s.state, "riding");
  assert.equal(s.stance, "");
  assert(Math.abs(s.tiltPitch) + Math.abs(s.tiltRoll) < 0.01, "release restores balance before tipping point");
  assert(s.stanceFinished.clean && s.stanceFinished.points > 0);
  const tipped = createVehicle();
  tipped.vz = -3;
  run(tipped, { balance: true, ...lean }, 2);
  assert.equal(tipped.state, "fallen", "holding past support edge tips chair");
  assert(tipped.health < 100);
  assert(!tipped.stanceFinished.clean);
}
let s = createVehicle();
run(s, { balance: true, leanSide: 1 }, 0.8);
run(s, {}, 1);
assert(!s.stanceFinished, "no stationary score farming");
// Airborne motion conserves momentum; neither motor nor steering can turn flight instantly.
s = createVehicle();
s.vz = -3;
s.yawRate = 0.5;
jumpVehicle(s);
run(s, { throttle: 1, boost: true, steer: -1 }, 0.25);
assert(Math.abs(s.vz + 3) < 1e-10);
assert(s.spin > 0);
assert.equal(s.yawRate, 0.5);
function approach(x = 0.04) {
  const s = createVehicle();
  s.x = x;
  s.z = 15;
  s.y = 0.82;
  s.vy = -2;
  s.vz = -4;
  s.grounded = false;
  return s;
}
s = approach(0);
run(s, {}, 0.15, [rail], [collider]);
assert(s.rail, "automatic catch without a grind key");
assert.equal(s.health, 100);
assert.equal(s.x, 0);
assert(Math.abs(s.y - 0.7) < 1e-8);
const v = Math.abs(s.railSpeed);
run(s, { boost: true, throttle: 1 }, 0.6, [rail], [collider]);
assert(Math.abs(s.railSpeed) < v, "friction removes energy, boost cannot drive on chassis");
assert(s.railDistance > 2);
assert(jumpVehicle(s));
assert(!s.rail && s.vy === 3.8);
assert(s.railFinished.points > 0);
run(s, {}, 0.15, [rail], [collider]);
assert(s.y > 0.9 && s.health === 100);
s = approach(0.12);
run(s, {}, 0.06, [rail]);
assert(s.rail && s.x > 0.119, "does not magnetically snap to bar centre");
s = approach(0.5);
run(s, {}, 0.15, [rail]);
assert(!s.rail, "reject wide misses");
s = approach();
s.vx = 4;
s.vz = 0;
run(s, {}, 0.15, [rail]);
assert(!s.rail, "reject perpendicular approach");
s = approach();
s.vy = 3;
run(s, {}, 0.1, [rail]);
assert(!s.rail, "reject rising jump");
s = approach(0);
s.z = -11.5;
run(s, {}, 0.3, [rail], [collider]);
assert(!s.rail);
assert(s.railFinished.clean);
assert(s.vz < 0 && s.vy <= 0, "end retains momentum without fake upward launch");
s = approach(0);
run(s, { balance: true, leanSide: 1 }, 1.5, [rail], [collider]);
assert(!s.rail, "leaning off support drops from rail");
const cross = { id: "cross", ax: 0, az: 0, bx: 20, bz: 0, height: 1 };
s = approach(3);
s.z = 0;
s.y = 0.97;
s.vx = 4;
s.vz = 0;
run(s, {}, 0.1, [cross]);
assert(s.rail && s.x > 3);
console.log(
  "PASS: four torque-driven balances, release recovery, overbalance falls, no stationary farming, airborne momentum, automatic rail contact, no magnetic snap, rail friction, jump off, miss rejection, rail-end drop, sideways exit, crosswise rail."
);
