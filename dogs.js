import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";
import { BREEDS } from "./breeds.js";
import { BONES, bone, buildDog } from "./dogform.js";
import { coatMaterial } from "./dogcoat.js";

// Dogs that walk. Paws are planted in the world and stay there until lifted, so
// they never slide; the legs, spine, head, ears and tail follow from them.
const { clamp, lerp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const Y = V(0, 1, 0);
const settle = (rate, dt) => 1 - Math.exp(-rate * dt);
const ease = (t) => t * t * (3 - 2 * t);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Shapes, coats and textures are made once per breed and shared.
const shapes = new Map(),
  coats = new Map();
const once = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);

// When each paw leaves the ground, as a fraction of the stride, per gait:
// a walk in four beats, a trot on diagonals, a bounding gallop.
//                 hind L, hind R, fore L, fore R, share of the stride on the ground
const WALK = [0, 0.5, 0.25, 0.75, 0.63],
  TROT = [0, 0.5, 0.5, 1, 0.46],
  GALLOP = [0, 0.1, 0.52, 0.64, 0.3];

// How the neck shares the way down to the ground: base, middle, head.
const BOW = [0.78, 0.55, -0.62];

const q1 = new THREE.Quaternion(),
  v1 = V(),
  v2 = V(),
  v3 = V(),
  v4 = V();
const turn = (out, x, y, z) => out.setFromEuler(euler.set(x, y, z));
const euler = new THREE.Euler(0, 0, 0, "YXZ");

// Middle joint of two bones between `a` and `c`, folding towards `pole`.
function fold(a, c, l1, l2, pole, out) {
  v1.subVectors(c, a);
  const d = clamp(v1.length(), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995);
  v1.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  v2.copy(pole).addScaledVector(v1, -pole.dot(v1)).normalize();
  return out
    .copy(a)
    .addScaledVector(v1, x)
    .addScaledVector(v2, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
}

export function makeDog(i) {
  const breed = BREEDS[i % BREEDS.length],
    shape = breed.shape,
    form = once(shapes, shape, () => buildDog(shape));
  const scale = 0.94 + Math.random() * 0.12,
    k = shape.bulk * scale,
    colours = breed.coats[Math.floor(i / BREEDS.length + Math.random() * 1.4) % breed.coats.length];
  const { size, joints } = form,
    rest = joints.map((p) => V(...p));
  const root = new THREE.Group(),
    neck = new THREE.Group(),
    lod = new THREE.LOD();
  root.scale.setScalar(scale);
  const bones = BONES.map((name, n) => {
    const o = new THREE.Bone();
    o.name = "dog-" + name;
    o.position.copy(rest[n]);
    root.add(o);
    return o;
  });
  neck.position.set(...form.ring).sub(rest[bone.neck2]);
  bones[bone.neck2].add(neck);
  const skeleton = new THREE.Skeleton(
    bones,
    rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z))
  );
  const reach = new THREE.Sphere(V(0, shape.height * 0.6, 0.05), shape.height * 1.35);
  const skin = (geometry, tuft) => {
    const coat = once(coats, colours, () => ({}));
    const o = new THREE.SkinnedMesh(geometry, (coat[tuft ? "tuft" : "hide"] ??= coatMaterial(shape, colours, tuft)));
    o.boundingSphere = reach;
    o.castShadow = !tuft;
    o.receiveShadow = true;
    o.bind(skeleton, new THREE.Matrix4());
    return o;
  };
  const near = new THREE.Group(),
    far = new THREE.Group();
  near.add(skin(form.near, false));
  if (form.tufts) near.add(skin(form.tufts, true));
  far.add(skin(form.far, false));
  lod.addLevel(near, 0);
  lod.addLevel(far, 24, 0.06);
  root.add(lod);
  root.traverse((o) => (o.userData.static = true));
  const move = motion({ shape, form, root, bones, rest, size, scale });
  return { root, head: bones[bone.head], neck, k, update: move };
}

function motion({ shape, form, root, bones, rest, size, scale }) {
  const pos = rest.map((p) => p.clone()),
    rot = rest.map(() => new THREE.Quaternion());
  const B = bone;
  // A bone hangs from its parent by the offset between them in the standing pose.
  const hang = (n, parent, local) => {
    pos[n].subVectors(rest[n], rest[parent]).applyQuaternion(rot[parent]).add(pos[parent]);
    rot[n].copy(rot[parent]);
    if (local) rot[n].multiply(local);
  };
  const point = (n, from, to) => {
    // The direction a limb bone took at rest, turned to where it points now.
    v3.subVectors(rest[to], rest[n]).normalize();
    v4.subVectors(pos[to], from).normalize();
    pos[n].copy(from);
    rot[n].setFromUnitVectors(v3, v4);
  };
  const L = (a, b) => rest[a].distanceTo(rest[b]);

  const legs = [
    ["hindL", 0],
    ["hindR", 1],
    ["foreL", 2],
    ["foreR", 3],
  ].map(([name, slot]) => {
    const fore = slot > 1,
      paw = B[name + "Paw"],
      side = slot % 2 ? -1 : 1;
    const toe = fore ? shape.fore[5] : shape.hind[4];
    return {
      slot,
      fore,
      side,
      paw,
      upper: B[name + (fore ? "Arm" : "Thigh")],
      lower: B[name + "Shank"],
      pastern: B[name + "Pastern"],
      blade: fore ? B[name + "Blade"] : 0,
      home: rest[paw].clone(),
      l1: L(B[name + (fore ? "Arm" : "Thigh")], B[name + "Shank"]),
      l2: L(B[name + "Shank"], B[name + "Pastern"]),
      l3: L(B[name + "Pastern"], paw),
      lean: Math.atan2(rest[B[name + "Pastern"]].z - rest[paw].z, rest[B[name + "Pastern"]].y - rest[paw].y),
      toe: toe[2] - rest[paw].z,
      plant: V(),
      from: V(),
      now: V(),
      swing: -1,
      time: 0.2,
    };
  });
  const shoulder = rest[B.foreLArm].y,
    trunk = rest[B.foreLBlade].z - rest[B.pelvis].z;
  // Seated, the back slopes at about fifty degrees with the rump just off the ground.
  const spanY = rest[B.foreLBlade].y - rest[B.pelvis].y,
    slant = Math.hypot(trunk, spanY) * 0.87,
    seatY = clamp(rest[B.foreLBlade].y - 0.05 * shape.height - slant, 0.28 * shape.height, 0.4 * shape.height),
    sag = Math.max(0.03 * shape.height, rest[B.foreLBlade].y - seatY - slant);
  const last = V(),
    vel = V(),
    slope = { front: 0, back: 0 };
  let placed = false,
    lastYaw = 0,
    yawRate = 0,
    phase = Math.random(),
    gait = 0,
    clock = Math.random() * 40,
    sit = 0,
    sitting = 0,
    sniff = 0,
    look = 0,
    lookUp = 0,
    wag = Math.random() * 6,
    wagging = 0.4,
    curl = 0,
    shake = 0,
    nextShake = 12 + Math.random() * 30,
    pant = 0,
    glance = 0,
    blink = 0,
    stoop = 0;
  const flop = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0 },
    headWas = V(),
    headVel = V();
  const nose = V(...form.nose);

  // How far the neck must bend for the nose to brush the ground.
  const bow = (() => {
    const tip = (a, crouch) => {
      const p = [rest[B.neck1], rest[B.neck2], rest[B.head], nose];
      let y = p[0].y - crouch,
        angle = 0;
      for (let e = 0; e < 3; e++) {
        angle += a * BOW[e];
        const dy = p[e + 1].y - p[e].y,
          dz = p[e + 1].z - p[e].z;
        y += dy * Math.cos(angle) - dz * Math.sin(angle);
      }
      return y;
    };
    // The neck may point steeply down, but never back between the legs.
    const rise = Math.atan2(rest[B.head].y - rest[B.neck1].y, rest[B.head].z - rest[B.neck1].z),
      most = Math.min(1.7, (rise + 1.05) / (BOW[0] + BOW[1]));
    let a = 0,
      crouch = 0;
    while (a < most && tip(a, crouch) > 0.03) a += 0.02;
    while (crouch < 0.09 * shape.height && tip(a, crouch) > 0.03) crouch += 0.004;
    return { a, crouch, spare: Math.min(0.35, most - a) };
  })();

  const local = (p, out) => {
    // World to the dog's own space: the root only ever turns about the vertical here.
    const c = Math.cos(root.rotation.y),
      s = Math.sin(root.rotation.y),
      x = (p.x - root.position.x) / scale,
      z = (p.z - root.position.z) / scale;
    return out.set(x * c - z * s, (p.y - root.position.y) / scale, x * s + z * c);
  };
  // Where a paw wants to be on the ground, `ahead` seconds from now.
  const ground = (leg, ahead, out) => {
    const yaw = root.rotation.y + yawRate * ahead,
      narrow = 1 - 0.3 * Math.min(1, vel.length()) * (1 - sit),
      hx = leg.home.x * narrow * scale * (leg.fore ? 1 : 1 + 0.5 * sit),
      hz = (leg.home.z + shape.height * sit * (leg.fore ? -0.08 : 0.42)) * scale;
    out.set(
      root.position.x + vel.x * ahead + hx * Math.cos(yaw) + hz * Math.sin(yaw),
      0,
      root.position.z + vel.z * ahead - hx * Math.sin(yaw) + hz * Math.cos(yaw)
    );
    const drop = groundHeight(out.x, out.z) - groundHeight(root.position.x, root.position.z);
    out.y = root.position.y + clamp(drop, -0.3 * shape.height, 0.3 * shape.height) + leg.home.y * scale;
    return out;
  };

  function stand() {
    for (const leg of legs) {
      ground(leg, 0, leg.plant);
      leg.now.copy(leg.plant);
      leg.swing = -1;
    }
    last.copy(root.position);
    lastYaw = root.rotation.y;
    vel.set(0, 0, 0);
    placed = true;
  }

  return function update(dt, speed, mode = "walk", eye = null) {
    if (!dt) return;
    dt = Math.min(dt, 0.1);
    clock += dt;
    // Bowled over: the legs fold in and paddle until the ground is under them again.
    const tumble = clamp(1 - v1.set(0, 1, 0).applyQuaternion(root.quaternion).y, 0, 1);
    if (!placed || mode === "down" || last.distanceTo(root.position) > 1.2) stand();
    // Real ground speed, from where the dog has actually been put.
    v1.subVectors(root.position, last).divideScalar(dt);
    v1.y = 0;
    vel.lerp(v1, settle(14, dt));
    yawRate += (wrap(root.rotation.y - lastYaw) / dt - yawRate) * settle(10, dt);
    last.copy(root.position);
    lastYaw = root.rotation.y;
    const v = vel.length(),
      hipHeight = shoulder * scale,
      brisk = v / Math.sqrt(9.81 * hipHeight);

    // --- Mood -------------------------------------------------------------
    const still = v < 0.18 && Math.abs(yawRate) < 1.2;
    sitting = still && mode === "sit" && !shape.lean ? sitting + dt : 0;
    sit += ((sitting > 0.7 ? 1 : 0) - sit) * settle(sitting ? 3.6 : 9, dt);
    // Sniffing comes in bouts; between two, the head comes up to look around.
    const bout = Math.sin(clock * 0.7) + 0.5 * Math.sin(clock * 0.31 + 2) > -0.35;
    sniff += ((mode === "sniff" && v < 0.5 && bout ? 1 : 0) - sniff) * settle(3, dt);
    pant += ((mode === "play" || brisk > 0.9 ? 1 : 0.15) - pant) * settle(0.8, dt);
    let aim = 0.3 * Math.sin(clock * 0.43) * Math.sin(clock * 0.17 + 1) * (1 - 0.7 * Math.min(1, v)),
      aimUp = 0;
    if (eye) {
      const dx = eye.x - root.position.x,
        dz = eye.z - root.position.z,
        d = Math.hypot(dx, dz);
      glance = d < 7 && d > 0.2 ? Math.min(6, glance + dt) : 0;
      const a = wrap(Math.atan2(dx, dz) - root.rotation.y);
      if (glance && glance < 4.5 && Math.abs(a) < 2.2) {
        aim = clamp(a, -1.25, 1.25);
        aimUp = clamp(Math.atan2(1.15 + (eye.y ?? root.position.y) - root.position.y - shape.height, d), -0.1, 0.6);
      }
    }
    look += (aim * (1 - sniff) - look) * settle(4.5, dt);
    lookUp += (aimUp * (1 - sniff) - lookUp) * settle(4, dt);
    nextShake -= dt;
    if (nextShake < 0 && v < 1.6 && sniff < 0.3) {
      shake = 1;
      nextShake = 25 + Math.random() * 45;
    }
    shake = Math.max(0, shake - dt / 1.25);

    // --- Stride -----------------------------------------------------------
    const want = brisk < 0.66 ? 0 : brisk < 1.75 ? 1 : 2;
    gait += (want - gait) * settle(5, dt);
    const A = gait < 1 ? WALK : TROT,
      Bg = gait < 1 ? TROT : GALLOP,
      g = gait < 1 ? gait : gait - 1,
      duty = lerp(A[4], Bg[4], g);
    const span = Math.min(2.35 * Math.pow(Math.max(brisk, 0.05), 0.62) * hipHeight, (1.02 * hipHeight) / duty),
      stretch = 1 + 0.35 * Math.max(0, gait - 1),
      rate = clamp(v / Math.max(span * stretch, 0.12 * size), 0, 4.2);
    // Someone has to step while a paw is off its mark, even when the dog is only turning.
    let astray = 0;
    for (const leg of legs) {
      ground(leg, 0, v1);
      leg.off = Math.hypot(v1.x - leg.plant.x, v1.z - leg.plant.z);
      if (leg.swing < 0) astray = Math.max(astray, leg.off);
    }
    const slack = 0.09 * shape.height,
      moving = v > 0.12;
    const beat = Math.max(rate, astray > slack || legs.some((l) => l.swing >= 0) ? 1.7 / Math.sqrt(size) : 0);
    const before = phase;
    phase = (phase + beat * dt) % 1;
    for (const leg of legs) {
      const start = lerp(A[leg.slot], Bg[leg.slot], g) + duty;
      const was = (((before - start) % 1) + 1) % 1,
        is = (((phase - start) % 1) + 1) % 1;
      if (leg.swing < 0) {
        const due = beat > 0 && is < was,
          late = leg.off > 0.62 * hipHeight;
        if ((due && (moving || leg.off > slack * 0.5)) || late) {
          leg.swing = 0;
          leg.time = clamp((1 - duty) / Math.max(beat, 0.4), 0.11, 0.42);
          leg.from.copy(leg.plant);
        }
      }
      if (leg.swing >= 0) {
        leg.swing = Math.min(1, leg.swing + dt / leg.time);
        const left = (1 - leg.swing) * leg.time;
        ground(leg, left + (moving ? (duty * 0.5) / Math.max(beat, 0.4) : 0), leg.plant);
        const s = leg.swing,
          // Off the ground late, down early: the paw hovers, then is set down.
          along = ease(clamp(s * 1.04, 0, 1)),
          high = Math.sin(Math.PI * Math.pow(s, 0.82)) * (0.05 + 0.055 * Math.min(1.6, brisk)) * shape.height * (leg.fore ? 1.15 : 0.9);
        leg.now.lerpVectors(leg.from, leg.plant, along);
        leg.now.y += high * scale;
        if (leg.swing >= 1) leg.swing = -1;
      } else leg.now.copy(leg.plant);
    }

    // --- Trunk ------------------------------------------------------------
    const go = Math.min(1, v / 0.5),
      trot = Math.max(0, 1 - Math.abs(gait - 1)) * go,
      run = Math.max(0, gait - 1) * go,
      walk = Math.max(0, 1 - gait) * go,
      p = phase * TAU;
    let front = 0,
      back = 0;
    for (const leg of legs) {
      const y = ((leg.swing < 0 ? leg.now.y : leg.plant.y) - root.position.y) / scale - leg.home.y;
      if (leg.fore) front += y / 2;
      else back += y / 2;
    }
    slope.front += (front - slope.front) * settle(8, dt);
    slope.back += (back - slope.back) * settle(8, dt);
    const breath = Math.sin(clock * (2.2 + 9 * pant * pant)) * (0.6 + 0.4 * pant);
    const dip = shape.height * (0.016 * go + 0.02 * run);
    const chestY =
      slope.front -
      dip -
      bow.crouch * sniff +
      size * (0.011 * walk * Math.cos(2 * p - 0.6) + 0.015 * trot * Math.cos(2 * p - 0.5) + 0.05 * run * Math.sin(p + 0.4)) -
      sag * sit;
    const hipY = slope.back - dip + size * (0.011 * walk * Math.cos(2 * p + 1.2) + 0.013 * trot * Math.cos(2 * p - 0.5) - 0.045 * run * Math.sin(p + 0.1));
    const seat = (rest[B.pelvis].y - seatY) * sit,
      gather = 0.34 * run * Math.sin(p - 0.5),
      sway = 0.055 * walk * Math.sin(p) + 0.03 * trot * Math.sin(p),
      bend = clamp(yawRate * 0.12, -0.3, 0.3),
      roll = 0.035 * walk * Math.cos(p) + 0.018 * trot * Math.cos(p),
      slouch = 0.3 * sit;
    // A shake travels from the nose to the tail as one twisting wave.
    const wring = (at) => {
      const t = (1 - shake) * 1.25 - at * 0.16;
      return shake && t > 0 && t < 0.95 ? Math.sin(t * 40) * Math.sin((Math.PI * t) / 0.95) : 0;
    };
    // The withers sit where the front legs carry them; the back tilts until the hips are at their height.
    let pitch = (hipY - seat - chestY) / trunk;
    for (let e = 0; e < 3; e++) {
      pos[B.pelvis].copy(rest[B.pelvis]);
      turn(rot[B.pelvis], pitch - slouch * 0.7 - gather * 0.5, -sway - bend * 0.5, roll + 0.32 * wring(3));
      hang(B.loin, B.pelvis, turn(q1, slouch * 0.5 + gather * 0.5, sway + bend * 0.5, 0.1 * wring(2.5)));
      hang(B.chest, B.loin, turn(q1, slouch * 0.55 + gather * 0.45, sway * 0.6 + bend * 0.5, -1.6 * roll - 0.3 * wring(3) + 0.3 * wring(1.6)));
      v1.subVectors(rest[B.foreLBlade], rest[B.chest]).setX(0).applyQuaternion(rot[B.chest]).add(pos[B.chest]);
      v2.set(
        sway * 0.05 * size + 0.011 * size * Math.sin(clock * 0.55) * (1 - go),
        rest[B.foreLBlade].y + chestY - v1.y,
        rest[B.foreLBlade].z - 0.08 * shape.height * sit - v1.z
      );
      for (const n of [B.pelvis, B.loin, B.chest]) pos[n].add(v2);
      pitch += clamp((rest[B.pelvis].y + hipY - seat - pos[B.pelvis].y) / trunk, -0.5, 0.5);
    }

    // --- Neck and head ----------------------------------------------------
    // The neck keeps the head level whatever the back does.
    const level = -(pitch - slouch * 0.7 + slouch * 1.05 + gather * 0.45),
      nod = 0.055 * walk * Math.cos(2 * p + 0.4) + 0.03 * trot * Math.cos(2 * p + 0.3) - 0.12 * run * Math.sin(p),
      forward = 0.2 * trot + 0.42 * run + 0.06 * walk,
      seek = sniff * (0.16 * Math.sin(clock * 1.9) + 0.05 * Math.sin(clock * 5.3)),
      snuff = sniff * 0.02 * Math.sin(clock * 26),
      s = (bow.a + stoop) * sniff;
    hang(
      B.neck1,
      B.chest,
      turn(q1, level * 0.5 * (1 - sniff) + s * BOW[0] + nod + forward * 0.8 - lookUp * 0.25, look * 0.34 + seek, -0.25 * wring(1.6) + 0.3 * wring(0.9))
    );
    hang(B.neck2, B.neck1, turn(q1, level * 0.25 * (1 - sniff) + s * BOW[1] - lookUp * 0.25, look * 0.3 + seek, 0.15 * wring(0.6)));
    hang(
      B.head,
      B.neck2,
      turn(
        q1,
        level * 0.25 * (1 - sniff) + s * BOW[2] - nod * 0.9 - forward * 0.75 - lookUp * 0.5 + snuff,
        look * 0.36,
        0.06 * Math.sin(clock * 0.37) * (1 - go) + 0.1 * look * Math.sin(clock * 0.6) + 0.55 * wring(0)
      )
    );
    if (sniff > 0.3) {
      const y = v1.subVectors(nose, rest[B.head]).applyQuaternion(rot[B.head]).add(pos[B.head]).y;
      stoop = clamp(stoop + (y - slope.front - 0.028) * 5 * dt, -1, bow.spare);
    }
    // Panting: the jaw drops and the tongue comes out in time with the breath.
    const gape = Math.max(0, pant - 0.35) * 1.5 * (1 - sniff),
      open = gape * shape.head.gape * (1 + 0.2 * Math.sin(clock * 11));
    hang(B.jaw, B.head, turn(q1, open, 0, 0));
    hang(B.tongue, B.jaw, turn(q1, 0.06 * Math.sin(clock * 11 + 1), 0, 0));
    pos[B.tongue].addScaledVector(v3.set(0, 0, 1).applyQuaternion(rot[B.head]), (gape - 1) * 0.03 * size);
    blink = blink > 0 ? Math.max(0, blink - dt / 0.17) : Math.random() < dt / 4.5 ? 1 : 0;
    const shut = Math.max(Math.sin(Math.PI * blink), 0.75 * Math.min(1, shake * 6));
    for (const n of [B.lidL, B.lidR]) hang(n, B.head, turn(q1, shut * 1.35, 0, 0));
    hang(B.tag, B.neck2, turn(q1, -(level + s + nod) * 0.6 + flop.x * 0.8, 0, flop.z * 0.8 + 0.6 * wring(0.5)));

    // --- Ears and tail follow late ------------------------------------------
    v1.subVectors(pos[B.head], headWas).divideScalar(dt);
    headWas.copy(pos[B.head]);
    v2.subVectors(v1, headVel).divideScalar(dt);
    headVel.copy(v1);
    const n = Math.max(1, Math.ceil(dt / 0.008)),
      h = dt / n;
    for (let e = 0; e < n; e++) {
      flop.vx += (clamp(-v2.y * 0.9 - v2.z * 0.5, -60, 60) - 210 * flop.x - 11 * flop.vx) * h;
      flop.vz += (clamp(-v2.x * 1.2, -60, 60) + 160 * wring(0) - 210 * flop.z - 11 * flop.vz) * h;
      flop.x += flop.vx * h;
      flop.z += flop.vz * h;
    }
    const loose = shape.ear.loose,
      prick = 0.12 * Math.sin(clock * 0.9) * Math.sin(clock * 2.3) - 0.35 * forward * loose;
    for (const [a, side] of [
      ["earL", 1],
      ["earR", -1],
    ]) {
      const swing = clamp(flop.x, -0.5, 0.5) * loose,
        out = clamp(-side * flop.z - 0.25 * Math.abs(flop.z) + 0.5 * Math.abs(flop.x) - forward * 0.1, -0.12, 0.9) * loose * side;
      hang(B[a + 1], B.head, turn(q1, swing * 0.5 + prick * 0.25, 0, out * 0.7));
      hang(B[a + 2], B[a + 1], turn(q1, swing * 0.8 + s * 0.25 * loose, 0, out * 0.8));
    }
    const T = shape.tail,
      glad = mode === "play" ? 1 : glance ? 0.9 : mode === "sniff" ? 0.55 : 0.32;
    wagging += (glad - wagging) * settle(2, dt);
    wag += dt * (5 + 9 * wagging);
    curl += (clamp(-hipY * 6 - pitch * 0.4, -0.4, 0.4) - curl) * settle(7, dt);
    for (let e = 0; e < 4; e++) {
      const lag = wag - e * 0.75;
      turn(
        q1,
        // Positive carriage lifts the tail; a sitting dog lays it on the ground.
        -(T.carry[e] * (0.75 + 0.5 * wagging)) + curl * 0.35 + (e ? 0 : -pitch * 0.55 - sit * (T.set < -0.5 ? 0.35 : 0.1)) - (e ? 0 : 0.35 * run + 0.12 * trot),
        Math.sin(lag) * T.wag * wagging * (0.7 + 0.25 * e) + (e ? 0 : bend * 0.8) + sway * 1.5,
        0.3 * wring(3.4 + e * 0.3)
      );
      hang(B["tail" + (e + 1)], e ? B["tail" + e] : B.pelvis, q1);
    }

    // --- Legs -------------------------------------------------------------
    for (const leg of legs) {
      const paw = local(leg.now, pos[leg.paw]);
      if (mode === "down") {
        const kick = clock * 9 + leg.slot * 2.1;
        paw
          .copy(leg.home)
          .lerp(v1.set(leg.home.x, leg.home.y + (0.16 + 0.06 * Math.sin(kick)) * shape.height, leg.home.z + 0.12 * shape.height * Math.cos(kick)), tumble);
      }
      const swing = leg.swing >= 0 ? Math.sin(Math.PI * leg.swing) : 0,
        // Travel of the paw relative to its rest place: + ahead, - behind.
        reach = paw.z - leg.home.z;
      let lean = leg.lean;
      if (leg.fore) {
        // The shoulder blade slides and turns on the ribs, which doubles the stride.
        hang(leg.blade, B.chest, turn(q1, clamp(-reach * 1.15, -0.34, 0.34) - level * 0.45 * sit, 0, 0));
        pos[leg.upper].subVectors(rest[leg.upper], rest[leg.blade]).applyQuaternion(rot[leg.blade]).add(pos[leg.blade]);
        lean += -swing * (0.75 + 0.35 * Math.min(1, brisk)) + 0.28 * clamp(-reach / (0.3 * size), 0, 1) - 0.1 * sit;
      } else {
        pos[leg.upper].subVectors(rest[leg.upper], rest[B.pelvis]).applyQuaternion(rot[B.pelvis]).add(pos[B.pelvis]);
        lean += swing * 0.35 + clamp(-reach / (0.3 * size), -0.4, 1) * 0.5;
        // Seated, the whole pastern lies along the ground behind the paw.
        lean = lerp(lean, -1.42, sit);
      }
      // Roll up over the toes until the leg is long enough.
      const joint = pos[leg.pastern],
        most = (leg.l1 + leg.l2) * 0.985;
      for (let e = 0; ; e++) {
        const heel = Math.max(0, lean - leg.lean) * (1 - sit);
        joint.set(paw.x, paw.y + Math.cos(lean) * leg.l3 + heel * leg.toe * 0.3, paw.z + Math.sin(lean) * leg.l3 + heel * leg.toe * 0.12);
        if (leg.swing >= 0 || e > 9 || joint.distanceTo(pos[leg.upper]) < most) break;
        lean += reach < 0 ? 0.09 : -0.05;
      }
      // On a tall step a short leg may still not get there: the paw lifts off rather than stretch.
      const lack = joint.distanceTo(pos[leg.upper]) - (leg.l1 + leg.l2);
      if (lack > 0) {
        v1.subVectors(pos[leg.upper], joint).setLength(lack);
        joint.add(v1);
        paw.add(v1);
      }
      joint.x += (pos[leg.upper].x - paw.x) * 0.22;
      // Elbows point back, stifles forward and a little outwards.
      fold(pos[leg.upper], joint, leg.l1, leg.l2, v3.set(leg.side * (leg.fore ? 0.12 : 0.1 + 0.5 * sit), 0, leg.fore ? -1 : 1), pos[leg.lower]);
      point(leg.upper, pos[leg.upper], leg.lower);
      point(leg.lower, pos[leg.lower], leg.pastern);
      point(leg.pastern, pos[leg.pastern], leg.paw);
      // Toes stay flat while they carry weight and trail when the paw is lifted.
      const trail = leg.swing >= 0 ? Math.sin(Math.PI * Math.min(1, leg.swing * 1.25)) * (leg.fore ? 1 : 0.75) : 0;
      turn(rot[leg.paw], trail + Math.max(0, lean - leg.lean) * 0.12 * (1 - sit), 0, 0);
    }
    for (let e = 0; e < bones.length; e++) {
      bones[e].position.copy(pos[e]);
      bones[e].quaternion.copy(rot[e]);
    }
    bones[B.tongue].scale.setScalar(0.3 + 0.7 * Math.min(1, gape));
    const air = 1 + 0.018 * breath;
    bones[B.chest].scale.set(air, 1, 1);
    bones[B.loin].scale.set(1 + 0.012 * breath, 1 + 0.008 * breath, 1);
  };
}

// A leather lead between a hand and a collar. It hangs by its own weight, more
// deeply the closer the dog comes, and trails on the ground rather than through it.
const strap = new THREE.MeshStandardMaterial({ color: "#2a1c14", roughness: 0.62 });
const SPAN = 18,
  SIDES = 5;
export function makeLeash(length = 1.45) {
  const n = SPAN + 1,
    position = new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage),
    normal = new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage),
    index = [];
  for (let j = 0; j < SPAN; j++)
    for (let i = 0; i < SIDES; i++) {
      const a = j * SIDES + i,
        b = j * SIDES + ((i + 1) % SIDES);
      index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", position);
  g.setAttribute("normal", normal);
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere();
  const mesh = new THREE.Mesh(g, strap);
  mesh.castShadow = true;
  mesh.userData.static = true;
  const line = Array.from({ length: n }, () => V()),
    along = V(),
    side = V(),
    up = V();
  let hang = 0,
    drift = 0;
  mesh.span = (hand, ring, floor) => {
    const chord = hand.distanceTo(ring),
      // The owner gathers up most of the slack.
      sag = Math.sqrt(0.375 * chord * clamp(length - chord, 0.004, 0.08 * chord));
    // The slack swings a little behind the walk.
    hang += (sag - hang) * 0.2;
    drift = 0.035 * Math.sin(performance.now() * 0.0021 + length * 9) * Math.min(1, hang * 3);
    side.set(ring.z - hand.z, 0, hand.x - ring.x).normalize();
    for (let j = 0; j < n; j++) {
      const t = j / SPAN,
        belly = 4 * t * (1 - t);
      line[j].lerpVectors(hand, ring, t).addScaledVector(side, drift * belly);
      line[j].y = Math.max(line[j].y - hang * belly, floor + 0.012);
    }
    for (let j = 0; j < n; j++) {
      along.subVectors(line[Math.min(j + 1, SPAN)], line[Math.max(j - 1, 0)]).normalize();
      side.crossVectors(along, Y).normalize();
      up.crossVectors(side, along);
      for (let i = 0; i < SIDES; i++) {
        const a = (i / SIDES) * TAU,
          c = Math.cos(a),
          s = Math.sin(a),
          k = j * SIDES + i;
        normal.setXYZ(k, side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s);
        // A flat strap: wider than it is thick.
        position.setXYZ(
          k,
          line[j].x + side.x * c * 0.0062 + up.x * s * 0.0028,
          line[j].y + side.y * c * 0.0062 + up.y * s * 0.0028,
          line[j].z + side.z * c * 0.0062 + up.z * s * 0.0028
        );
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
    g.boundingSphere.center.lerpVectors(hand, ring, 0.5);
    g.boundingSphere.radius = chord / 2 + hang + 0.1;
  };
  return mesh;
}
