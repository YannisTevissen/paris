// The small surprises: each starts, keeps company, leaves, and is never in the way.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./three.mjs";
const THREE = await load("vendor/three.module.js");
const { buildCity } = await load("city.js");
const { groundHeight, carriageway, inPool } = await load("terrain.js");
const { contactAt, segment } = await load("contacts.js");
const { Passenger } = await load("passenger.js");
const { Balloon } = await load("balloon.js");
const { Cousin } = await load("cousin.js");
const { Constellation } = await load("constellation.js");
const { Eggs } = await load("eggs.js");
const { TOWER } = await load("tower.js");
const { createVehicle, placeVehicle, stepVehicle } = await load("physics.js");
const { obstacles } = buildCity(new THREE.Scene(), { vista: false });
const DT = 1 / 60;

// A chair that goes where it is told, with the world that game.js hands over.
function rider(x, z, yaw = Math.PI) {
  const vehicle = createVehicle(),
    satchel = new THREE.Object3D(),
    camera = new THREE.PerspectiveCamera();
  placeVehicle(vehicle, x, groundHeight(x, z), z, yaw);
  const w = { vehicle, speed: 0, now: 0, night: 0, weather: { rain: 0, cloud: 0.2, fog: 0, wind: 2 }, satchel, camera, sound: null, shelter: () => false };
  w.go = (speed, turn = 0) => {
    const s = vehicle;
    s.yaw += turn * DT;
    s.accel = (speed - w.speed) / DT;
    s.yawRate = turn;
    s.vx = Math.sin(s.yaw) * speed;
    s.vz = Math.cos(s.yaw) * speed;
    s.x += s.vx * DT;
    s.z += s.vz * DT;
    s.y = groundHeight(s.x, s.z);
    w.speed = speed;
    w.now += DT;
    satchel.position.set(s.x - Math.sin(s.yaw) * 0.3, s.y + 0.77, s.z - Math.cos(s.yaw) * 0.3);
    satchel.rotation.y = s.yaw;
    camera.position.set(s.x - Math.sin(s.yaw) * 5, s.y + 2, s.z - Math.cos(s.yaw) * 5);
    camera.lookAt(s.x, s.y + 1, s.z);
    camera.updateMatrixWorld();
  };
  return w;
}
const run = (seconds, each) => {
  for (let i = 0; i < seconds * 60; i++) each(i * DT);
};

test("a pigeon comes to a chair at rest, rides along gently and leaves a chair in a hurry", () => {
  const flock = { guests: [] }, p = new Passenger(flock), w = rider(0, 40);
  const step = (v) => (w.go(v), p.update(DT, w));
  run(20, () => step(0));
  assert.equal(p.state, "away", "too soon");
  run(16, () => step(0));
  assert.equal(p.state, "riding");
  let far = 0;
  run(6, (t) => {
    step(Math.min(2.5, t));
    far = Math.max(far, Math.hypot(p.bird.x - w.satchel.position.x, p.bird.z - w.satchel.position.z));
  });
  assert.equal(p.state, "riding");
  assert(far < 0.08, `it slid ${far.toFixed(2)} m off the bag`);
  run(1, () => step(7));
  assert.equal(p.state, "leaving");
  run(30, () => step(0));
  assert.equal(p.state, "away");
  assert.equal(flock.guests.length, 0);
  // Not again straight away, not at night.
  run(60, () => step(0));
  assert.equal(p.state, "away");
});
test("the red balloon slips loose, follows, never enters a wall and goes up in the end", () => {
  const b = new Balloon(new THREE.Scene(), obstacles), w = rider(-17, 45);
  const step = (v, turn) => (w.go(v, turn), b.update(DT, w));
  step(9);
  run(1.4, () => step(9));
  assert.equal(b.state, "away", "it only follows walking pace");
  placeVehicle(w.vehicle, -15, 0, 30, Math.PI);
  run(1, () => step(1.5));
  assert.equal(b.state, "along");
  let worst = 0, wet = 0;
  run(60, (t) => {
    step(3, 0.42 * Math.sin(t * 0.3) + 0.3);
    if (t > 4) worst = Math.max(worst, Math.hypot(b.pos.x - w.vehicle.x, b.pos.z - w.vehicle.z));
    for (const o of obstacles) if (o.h > b.pos.y && !(o.minY > b.pos.y + 0.3) && contactAt(b.pos.x, b.pos.z, 0.02, o)) wet++;
    assert(b.pos.y > groundHeight(b.pos.x, b.pos.z) + 1 && b.links.every(({ p }) => Number.isFinite(p.x + p.y + p.z)));
  });
  assert(worst < 6, `lost it by ${worst.toFixed(1)} m`);
  assert(wet < 30, `${wet} frames inside something`);
  run(120, () => step(0));
  assert.equal(b.state, "away");
  assert.equal(b.body.visible, false);
});
const model = () => ({ root: new THREE.Group(), body: new THREE.Group(), eyes: new THREE.Group(), mast: new THREE.Group(), wheels: [new THREE.Group()], led: {}, tail: {} });
test("the small robot wakes, keeps pace, stays off roads and stairs, and goes home", () => {
  const list = [...obstacles], c = new Cousin(new THREE.Scene(), list, model()), w = rider(12, 50, 0);
  const home = [c.x, c.z];
  let nearest = 9, gap = 0;
  const step = (v, turn) => {
    w.go(v, turn);
    c.update(DT, w);
    const s = w.vehicle, u = Math.sin(s.yaw), f = Math.cos(s.yaw), dx = c.x - s.x, dz = c.z - s.z;
    // From the middle line of the chair to the edge of the robot.
    const along = Math.max(-0.35, Math.min(0.45, dx * u + dz * f));
    nearest = Math.min(nearest, Math.hypot(dx - u * along, dz - f * along) - 0.29);
    assert(!carriageway(c.x, c.z) && !inPool(c.x, c.z));
    assert(Number.isFinite(c.x + c.y + c.v));
  };
  run(3, () => step(1.5));
  assert.equal(c.state, "following");
  run(30, (t) => {
    step(3, -0.75 - 0.1 * Math.sin(t));
    if (t > 3) gap = Math.max(gap, Math.hypot(c.x - w.vehicle.x, c.z - w.vehicle.z));
  });
  assert.equal(c.state, "following");
  assert(gap < 6, `fell ${gap.toFixed(1)} m behind`);
  assert(nearest > 0.2, `came within ${nearest.toFixed(2)} m of the seat`);
  run(130, () => step(0));
  assert.equal(c.state, "asleep");
  assert(c.strayed || Math.hypot(c.x - home[0], c.z - home[1]) < 0.4);
});
test("driving at the robot, or into it against a wall, never stops the chair", () => {
  const list = [...obstacles], c = new Cousin(new THREE.Scene(), list, model()), wall = list.find((o) => o.label === "Muret" && Math.abs(o.x - 18) < 0.5 && o.z > 48);
  for (const [x, z, yaw, state] of [[c.x - 4, c.z, Math.PI / 2, "following"], [c.x, c.z - 5, 0, "asleep"], [c.x - 3, c.z + 3, 2.4, "homing"]]) {
    const alone = createVehicle(), s = createVehicle(), w = rider(x, z, yaw);
    let close = 9;
    c.park();
    c.state = state;
    c.rest = 99;
    c.side = 1;
    for (const v of [alone, s]) placeVehicle(v, x, groundHeight(x, z), z, yaw);
    w.vehicle = s;
    const input = { throttle: 1, steer: 0, boost: false, surface: { kind: "stone", grip: 1, rolling: 0, wet: 0, rough: 0, loose: 0 } };
    run(2.5, () => {
      for (let k = 0; k < 2; k++) {
        stepVehicle(s, input, 1 / 120, groundHeight, list);
        stepVehicle(alone, input, 1 / 120, groundHeight, obstacles);
      }
      w.speed = Math.hypot(s.vx, s.vz);
      c.update(DT, w);
      close = Math.min(close, Math.hypot(c.x - s.x, c.z - s.z));
    });
    assert(close > 0.6, `${state}: the chair rolled over it, ${close.toFixed(2)} m`);
    assert.equal(s.x, alone.x);
    assert.equal(s.z, alone.z);
  }
  assert(wall, "the wall it sleeps by has moved");
});
test("the robot lies still where nobody needs to pass, and people see it", () => {
  const list = [...obstacles], c = new Cousin(new THREE.Scene(), list, model());
  assert(list.includes(c.ob) && c.ob.actor && c.ob.soft);
  assert.equal(c.model.root.position.x, c.x, "it stands elsewhere until the ride starts");
  assert(!obstacles.some((o) => !o.soft && o.h > c.floor + 0.05 && contactAt(c.x, c.z, 0.3, o)));
});
test("the stars keep to clear nights, and draw their figure for whoever stops", () => {
  const c = new Constellation(new THREE.Scene()), w = rider(0, 0);
  const step = (v) => (w.go(v), c.update(DT, w));
  step(0);
  assert.equal(c.group.visible, false);
  w.night = 1;
  run(1, () => step(3));
  assert(c.group.visible && c.shown < 0.05);
  run(12, () => step(0));
  assert(c.shown > 0.9);
  w.weather.cloud = 0.9;
  step(0);
  assert.equal(c.group.visible, false);
});
test("the Tower answers a flip at night, not by day", () => {
  const eggs = new Eggs(new THREE.Scene(), [], { guests: [] }), w = rider(0, 0);
  const step = () => (w.go(0.5), eggs.update(DT, w));
  step();
  w.vehicle.proud++;
  run(2, step);
  assert(!TOWER.wink);
  w.night = 1;
  w.vehicle.proud++;
  run(2, step);
  assert.equal(TOWER.wink, true);
  run(9, step);
  assert.equal(TOWER.wink, false);
});
test("asleep they cost next to nothing", () => {
  const eggs = new Eggs(new THREE.Scene(), [...obstacles], { guests: [] }), w = rider(0, 0);
  for (let i = 0; i < 2000; i++) eggs.update(DT, w);
  const t = performance.now();
  for (let i = 0; i < 20000; i++) eggs.update(DT, w);
  const each = (performance.now() - t) / 20000;
  console.log(`# ${(each * 1000).toFixed(1)} microseconds a frame`);
  assert(each < 0.05);
});
