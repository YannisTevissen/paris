import assert from "node:assert/strict";
import { createVehicle, stepVehicle, jumpVehicle, hurtVehicle } from "../physics.js";
const dt = 1 / 120,
  flat = () => 0,
  idle = { throttle: 0, steer: 0 };
const tick = (s, input = {}, seconds = 1, obstacles = [], terrain = flat) => {
  let events = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    let e = stepVehicle(s, { ...idle, ...input }, dt, terrain, obstacles);
    if (e) events.push(e);
    for (let k of ["x", "y", "z", "vx", "vz", "vy", "health"]) assert(Number.isFinite(s[k]));
  }
  return events;
};
// Head-on collision must resolve at a thin obstacle, damage and kill at extreme impact speed.
let s = createVehicle();
s.z = 3;
s.vz = -24;
s.yaw = Math.PI;
tick(s, {}, 0.12, [{ x: 0, z: 0, w: 6, d: 0.1, h: 3, label: "Wall" }]);
assert(s.z > 0.5, "no tunnelling");
assert.equal(s.state, "dead");
assert.equal(s.health, 0);
assert.equal(s.crashId, 1);
// Slow contacts leave the rider alive, and tangential velocity survives glancing contact.
s = createVehicle();
s.z = 0.7;
s.vz = -1;
tick(s, {}, 0.3, [{ x: 0, z: 0, w: 6, d: 0.1, h: 3 }]);
assert.equal(s.health, 100);
assert.equal(s.state, "riding");
s = createVehicle();
s.z = 0.7;
s.vz = -2;
s.vx = 5;
tick(s, {}, 0.05, [{ x: 0, z: 0, w: 6, d: 0.1, h: 3 }]);
assert(s.vx > 3);
// Jump clears low rail if chair base is above it; high walls still collide in air.
s = createVehicle();
s.y = 2;
s.grounded = false;
s.z = 1;
s.vz = -10;
tick(s, {}, 0.15, [{ x: 0, z: 0, w: 5, d: 0.1, h: 0.8 }]);
assert(s.z < 0);
s = createVehicle();
s.y = 2;
s.grounded = false;
s.z = 1;
s.vz = -10;
tick(s, {}, 0.15, [{ x: 0, z: 0, w: 5, d: 0.1, h: 8 }]);
assert(s.z > 0.6);
assert(s.health < 100);
// Large fall is fatal; modest upright jump is clean; late flip causes a fall.
s = createVehicle();
s.y = 25;
s.grounded = false;
tick(s, {}, 3);
assert.equal(s.state, "dead");
s = createVehicle();
jumpVehicle(s);
let e = tick(s, {}, 1.5);
assert.equal(s.health, 100);
assert(e[0].clean);
assert.equal(s.state, "riding");
s = createVehicle();
s.y = 1;
s.grounded = false;
s.tiltPitch = 1.1;
let bad = tick(s, {}, 1);
assert.equal(s.state, "fallen");
assert(s.health < 100);
assert(!bad[0].clean);
s = createVehicle();
hurtVehicle(s, 60, "Test", true);
tick(s, {}, 5);
assert.equal(s.crashId, 1);
assert.equal(s.health, 40);
assert(s.crashTimer > 4.9);
assert(!jumpVehicle(s));
// Reset is a clean state, not accumulated damage or stale velocity.
s = createVehicle();
assert(s.health === 100 && s.state === "riding" && s.vx === 0 && s.crashTimer === 0);
console.log(
  "PASS: thin-wall collision, lethal impacts, gentle contacts, glancing response, jumping rails, airborne walls, fatal fall, clean jump, unbalanced landing, single crash event, reset."
);
// The inside of a ramp lip must never behave like a wall; the back must block entry.
const ramp = (x, z) => (z >= 0 && z < 10 ? 3 * (z / 10) ** 2 : 0);
const back = [{ x: 0, z: 10, w: 8, d: 0.15, h: 3, oneSided: "z", side: 1, label: "Ramp back" }];
s = createVehicle();
s.z = 1;
s.y = ramp(0, 1);
s.yaw = 0;
let launched = false;
for (let i = 0; i < 600; i++) {
  stepVehicle(s, { throttle: 1, steer: 0 }, dt, ramp, back);
  if (!s.grounded) {
    launched = true;
    assert.equal(s.health, 100);
    assert(s.vy > 0);
    break;
  }
}
assert(launched);
s = createVehicle();
s.z = 12;
s.vz = -10;
tick(s, {}, 0.3, back, ramp);
assert(s.z > 10.5);
assert(s.health < 100);
console.log("PASS: ramp lip launch with solid backside; rear approach blocks and damages.");
