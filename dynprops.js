import * as THREE from "./vendor/three.module.js";
import { World, Body } from "./rigid.js";
import { FORMS } from "./looseforms.js";
import { groups } from "./looseplan.js";
import { LooseBatch } from "./loosedraw.js";
import { Papers, Balloons, spill, flat } from "./loosefx.js";
import { carriageway, grade, groundHeight, inPool, poolGrade } from "./terrain.js";

// Everything the chair can knock over: café chairs, cones, crates, bikes.
// rigid.js moves them, loosedraw.js draws them, looseplan.js says where they
// stand. Far behind your back, all of it is quietly put back in its place.
const ROOM = 300;
// How far each kind is drawn, and how near before every detail shows.
const SIGHT = {
  chair: [130, 13],
  table: [130, 13],
  cone: [140, 12],
  crate: [120, 13],
  barrier: [150, 13],
  scooter: [130, 13],
  bike: [140, 14],
  bin: [140, 13],
  menu: [120, 16],
  olive: [160, 16],
  parasol: [190, 15],
  carton: [120, 14],
  papers: [70, 10],
  football: [80, 10],
  beachball: [100, 12],
  bottle: [45, 8],
  can: [40, 8],
  tower: [42, 7],
  weight: [60, 8],
};
// Too small to steer a passer-by.
const SMALL = /^(bottle|can|tower|weight|football|papers)/;
const FAR = 70;
const WHEELS = { bike: "bigWheel", scooter: "smallWheel" };
const HINGE = [0, 0.905, -0.3],
  LID = { length: 0.56, open: 4.35 };

const matrix = new THREE.Matrix4(),
  local = new THREE.Matrix4(),
  spot = new THREE.Vector3(),
  turn = new THREE.Quaternion(),
  size = new THREE.Vector3(),
  sphere = new THREE.Sphere(),
  frustum = new THREE.Frustum();
const modelOf = (kind) => kind.replace(/\d$/, "");

export function buildDynamicProps(scene, obstacles) {
  const world = new World(groundHeight, grade, obstacles),
    batch = new LooseBatch(ROOM),
    papers = new Papers(batch),
    balloons = new Balloons(batch);
  world.water = (x, z) => (inPool(x, z) ? -12.86 + poolGrade : -1e9);
  scene.add(batch.mesh);
  for (const group of groups()) stand(world, group, (item, x, z) => add(item, x, z));
  settle(world);
  const { bodies } = world;
  for (const b of bodies) {
    b.home = { ...b.origin({}), q: [b.qx, b.qy, b.qz, b.qw] };
    before(b);
    draw(batch, b, 1);
    if (b.balloons) balloons.tie(b, b.balloons);
    if (SMALL.test(b.kind)) continue;
    b.ob = { radius: Math.min(0.5, b.reach * 0.6), loose: true, label: b.kind };
    b.ob.w = b.ob.d = 2 * b.ob.radius;
    mark(b);
    obstacles.push(b.ob);
  }

  function add(item, x, z) {
    if (item.kind === "mat") {
      flat(matrix, x, z, item.yaw, 1);
      const mat = batch.add("mat", { reach: 70, detail: 14, dirt: 0.3 });
      return batch.place(mat, matrix);
    }
    const { kind, yaw, y, lean = 0, tint, dirt, dent = 0, scale } = item,
      b = new Body(FORMS[kind]);
    turn.setFromEuler(new THREE.Euler(0, yaw, -lean, "YXZ"));
    // Something laid on its side starts just clear of the ground.
    b.place(x, groundHeight(x, z) + y + 0.002 + (lean > 1 ? 0.28 : 0), z, turn.toArray());
    const [reach, detail] = SIGHT[modelOf(kind)],
      look = { tint, dirt, reach, detail, seed: 1 + world.bodies.length * 0.37 };
    Object.assign(b, { kind, scale, dent, balloons: item.balloons, last: new Float64Array(7), parts: [batch.add(modelOf(kind), { ...look, dent })] });
    if (WHEELS[kind]) for (const _ of [0, 1]) b.parts.push(batch.add(WHEELS[kind], look));
    if (item.lid) {
      b.parts.push(batch.add("lid", { ...look, tint: item.lid }));
      b.lid = { angle: 0, was: 0, spin: 0, v: [0, 0, 0], w: 0 };
    }
    b.spins = b.form.rims.map(() => ({ angle: Math.random() * 6, was: 0, speed: 0 }));
    world.add(b);
  }

  const bumps = [];
  let clock = 0;
  // One physics tick. Returns the shoves the chair has to answer for.
  function step(dt, player) {
    for (const b of world.awake) before(b);
    const events = world.step(dt, player);
    for (const e of events) react(e, player);
    for (const c of world.hits) {
      if (c.kind < 2 && c.closing < -2.2 && bumps.length < 6) bumps.push([c.a.px + c.ox, c.a.py + c.oy, c.a.pz + c.oz, -c.closing, c.a.form.mass]);
      crumple(c.a, -c.closing);
      if (c.b.form) crumple(c.b, -c.closing);
      // A flying table is as bad as a chair, for whoever stands in its way.
      if (c.other?.actor && c.a.form.mass > 6) c.other.onContact?.(-c.closing * Math.min(1, c.a.form.mass / 22), c.nx, c.nz);
      c.closing = 0;
    }
    roll(world, dt);
    for (const b of world.awake) {
      b.stirred = true;
      if (b.lid) swing(b, dt);
      if (b.kind === "olive" && !b.spilt && b.m[4] < 0.45) b.spilt = spill(batch, b);
    }
    return events;
  }
  function react({ body: b, vrel }, player) {
    b.stirred = true;
    for (const s of b.spins) s.speed += (Math.random() - 0.5) * vrel * 5;
    if (b.kind === "papers" && vrel > 2.4) {
      papers.burst(b, player);
      b.hidden = true;
      b.asleep = true;
      world.awake.splice(world.awake.indexOf(b), 1);
      batch.show(b.parts[0], false);
    }
    if (b.balloons && vrel > 3) balloons.release(b);
  }
  function crumple(b, speed) {
    if (!b.kind.startsWith("carton") || speed < 2.5) return;
    b.dent = Math.min(1, b.dent + speed * 0.05);
    batch.dent(b.parts[0], b.dent);
  }

  // Once a frame: put every moving copy where it is between two ticks.
  step.draw = (dt, ahead, eye, player, particles, wind) => {
    for (const b of bodies)
      if (!b.asleep || b.drawn) {
        draw(batch, b, b.asleep ? 1 : ahead);
        b.drawn = !b.asleep;
        if (b.ob) mark(b);
      }
    for (const [x, y, z, v, mass] of bumps)
      particles.burst("dust", x, y + 0.03, z, Math.min(5, 1 + v * 0.35 + mass * 0.05) | 0, Math.min(1.5, 0.25 + v * 0.1));
    bumps.length = 0;
    papers.update(dt, player, wind);
    balloons.update(dt, player, wind);
    for (const b of bodies) if (b.spilt?.grow < 1) b.spilt.spread(dt);
    clock += dt;
    if (clock > 0.7) {
      clock = 0;
      tidy(eye, player);
    }
  };
  function tidy(eye, player) {
    const gone = bodies.filter((b) => b.stirred && b.asleep && far(b.px, b.pz, player) && far(b.home.x, b.home.z, player));
    if (!gone.length) return;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    const seen = (x, y, z, r) => frustum.intersectsSphere(sphere.set(spot.set(x, y, z), r));
    for (const b of gone) {
      if (seen(b.px, b.py, b.pz, 1.5) || seen(b.home.x, b.home.y + 0.6, b.home.z, 1.5)) continue;
      b.place(b.home.x, b.home.y, b.home.z, b.home.q);
      b.hidden = b.stirred = false;
      if (b.lid) Object.assign(b.lid, { angle: 0, was: 0, spin: 0, w: 0 });
      if (b.balloons) balloons.tie(b, b.balloons);
      if (b.kind === "papers") papers.clear(b);
      b.spilt?.clear();
      b.spilt = null;
      batch.show(b.parts[0], true);
      before(b);
      b.drawn = true;
    }
  }
  return step;
}
const far = (x, z, p) => (x - p.x) ** 2 + (z - p.z) ** 2 > FAR * FAR;

// --- Placing ------------------------------------------------------------------------------------
// The city changes under these groups. Shift each one a little until all of it
// has room, then leave out whatever still does not.
function stand(world, { x, z, things, mat }, add) {
  const list = things.filter(Boolean);
  const fits = (t, dx, dz) => {
    const [a, b] = [x + t.x + dx, z + t.z + dz];
    return world.free(a, b, width(FORMS[t.kind]) + 0.05) && !carriageway(a, b) && !inPool(a, b);
  };
  let best = { count: -1 };
  for (const r of [0, 0.35, 0.7, 1.1])
    for (let i = 0; i < (r ? 8 : 1); i++) {
      const dx = Math.sin((i * Math.PI) / 4) * r,
        dz = Math.cos((i * Math.PI) / 4) * r,
        count = list.filter((t) => fits(t, dx, dz)).length;
      if (count > best.count) best = { count, dx, dz };
    }
  const { dx, dz } = best;
  if (mat !== undefined) add({ kind: "mat", yaw: mat }, x + dx, z + dz);
  for (const t of list) if (fits(t, dx, dz)) add(t, x + t.x + dx, z + t.z + dz);
}
const width = ({ probes, count, com }) => {
  let w = 0;
  for (let i = 0; i < count * 4; i += 4) if (probes[i + 1] + com[1] < 1.9) w = Math.max(w, Math.hypot(probes[i] + com[0], probes[i + 2] + com[2]) + probes[i + 3]);
  return w;
};
// Let everything find its feet on the real slope before anyone looks.
function settle(world) {
  for (const b of world.bodies) world.wake(b);
  for (let i = 0; i < 200 && world.awake.length; i++) world.step(1 / 120, null);
  for (const b of world.awake.splice(0)) world.rest(b);
}

// --- Moving parts -------------------------------------------------------------------------------
// Wheels follow the ground while they touch it and spin on when they do not.
function roll(world, dt) {
  for (let i = 0; i < world.count; i++) {
    const { wheel, a, b, jn, ox, oy, oz } = world.contacts[i];
    if (!wheel || !jn || b.form) continue;
    const s = a.spins[a.form.rims.indexOf(wheel)],
      m = a.m,
      v = [a.vx + a.wy * oz - a.wz * oy, a.vy + a.wz * ox - a.wx * oz, a.vz + a.wx * oy - a.wy * ox];
    s.speed = (v[0] * m[6] + v[1] * m[7] + v[2] * m[8]) / (wheel.R + wheel.r);
  }
  for (const b of world.awake)
    for (const s of b.spins) {
      s.angle += s.speed * dt;
      s.speed *= 1 - 0.5 * dt;
    }
}
// The lid of a bin hangs on its hinge and feels every knock of the bin.
function swing(b, dt) {
  const { lid, m } = b,
    [x, y, z] = HINGE.map((v, i) => v - b.form.com[i]),
    [ox, oy, oz] = [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
  const v = [b.vx + b.wy * oz - b.wz * oy, b.vy + b.wz * ox - b.wx * oz, b.vz + b.wx * oy - b.wy * ox],
    w = -(b.wx * m[0] + b.wy * m[1] + b.wz * m[2]);
  const pull = [lid.v[0] - v[0], lid.v[1] - v[1] - 9.81 * dt, lid.v[2] - v[2]],
    up = pull[0] * m[3] + pull[1] * m[4] + pull[2] * m[5],
    ahead = pull[0] * m[6] + pull[1] * m[7] + pull[2] * m[8];
  lid.spin += (1.5 / LID.length) * (up * Math.cos(lid.angle) - ahead * Math.sin(lid.angle)) - (w - lid.w);
  lid.spin = Math.max(-16, Math.min(16, lid.spin * (1 - 0.9 * dt)));
  lid.angle += lid.spin * dt;
  if (lid.angle < 0 || lid.angle > LID.open) {
    lid.angle = Math.max(0, Math.min(LID.open, lid.angle));
    lid.spin *= Math.abs(lid.spin) < 0.6 ? 0 : -0.32;
  }
  lid.v = v;
  lid.w = w;
  // The bin has come to rest but its lid has not.
  if (Math.abs(lid.spin) > 0.3) b.still = 0;
}

// --- Drawing ------------------------------------------------------------------------------------
function before(b) {
  b.origin(b);
  b.last.set([b.x, b.y, b.z, b.qx, b.qy, b.qz, b.qw]);
  for (const s of b.spins) s.was = s.angle;
  if (b.lid) b.lid.was = b.lid.angle;
}
const mix = (a, b, t) => a + (b - a) * t;
function draw(batch, b, t) {
  const o = b.last,
    { x, y, z } = b.origin(b),
    same = o[3] * b.qx + o[4] * b.qy + o[5] * b.qz + o[6] * b.qw < 0 ? -1 : 1;
  turn.set(mix(o[3] * same, b.qx, t), mix(o[4] * same, b.qy, t), mix(o[5] * same, b.qz, t), mix(o[6] * same, b.qw, t)).normalize();
  matrix.compose(spot.set(mix(o[0], x, t), mix(o[1], y, t), mix(o[2], z, t)), turn, size.fromArray(b.scale ?? [1, 1, 1]));
  const [main, ...rest] = b.parts;
  put(batch, main, matrix);
  if (b.lid) {
    local.makeRotationX(-mix(b.lid.was, b.lid.angle, t)).setPosition(...HINGE);
    put(batch, rest[0], local.premultiply(matrix));
  } else
    rest.forEach((part, i) => {
      const { c } = b.form.rims[i],
        { com } = b.form,
        { was, angle } = b.spins[i];
      local.makeRotationX(mix(was, angle, t)).setPosition(c[0] + com[0], c[1] + com[1], c[2] + com[2]);
      put(batch, part, local.premultiply(matrix));
    });
}
function put(batch, part, m) {
  batch.place(part, m);
  batch.choose(part);
}
function mark(b) {
  b.ob.x = b.px;
  b.ob.z = b.pz;
  b.ob.h = b.py + b.reach * 0.6;
}
