import * as THREE from "./vendor/three.module.js";

// Skeletons for a crowd, in flat arrays. Every scan shares the same bone
// conventions, so one set of clips drives all of them, children included.
// Rotations added on top (a glance, a breath, a stagger) are given in the
// body's own frame: x to its left, y up, z forward.
const FINGERS = ["Finger0", "Finger01", "Finger1", "Finger11", "Finger2", "Finger21", "Finger3", "Finger31", "Finger4", "Finger41"];
const arm = (s) => ["Clavicle", "UpperArm", "Forearm", "Hand", ...FINGERS].map((k) => s + " " + k);
const leg = (s) => ["Thigh", "Calf", "Foot", "Toe0"].map((k) => s + " " + k);
export const BONES = [
  ...["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head", "LEye", "REye", "LEyeBlinkTop", "REyeBlinkTop", "MJaw"],
  ...arm("L"),
  ...arm("R"),
  ...leg("L"),
  ...leg("R"),
];
export const B = Object.fromEntries(BONES.map((k, i) => [k.replace(" ", ""), i]));
// Two more transforms per person, for things that are carried or pushed.
export const PROP = BONES.length;
export const SLOTS = PROP + 2;
const clean = (name) => name.replace(/_/g, " ").replace(/^Bip0\d ?/, "");
const N = BONES.length;
const { min, max, sin, cos, sqrt, hypot, floor, acos, exp } = Math;

// Bones the crowd does without lend their vertices to the nearest one it keeps.
export function keepBone(bone) {
  for (let b = bone; b; b = b.parent) {
    const i = BONES.indexOf(clean(b.name));
    if (i >= 0) return i;
  }
  return 0;
}

// Rest pose in metres, read off the loaded scan.
export function skeleton(scene) {
  scene.updateMatrixWorld(true);
  const found = new Map();
  scene.traverse((o) => o.isBone && found.set(clean(o.name), o));
  const root = found.get("Pelvis").parent,
    s = root.getWorldScale(new THREE.Vector3()).x;
  const rig = {
    parent: new Int8Array(N),
    offset: new Float32Array(N * 3),
    rest: new Float32Array(N * 4),
    unbind: new Float32Array(N * 12),
    at: {},
    base: root.getWorldPosition(new THREE.Vector3()).toArray(),
    turn: root.getWorldQuaternion(new THREE.Quaternion()).toArray(),
    unit: s,
  };
  BONES.forEach((k, i) => {
    const b = found.get(k);
    rig.parent[i] = i ? keepBone(b.parent) : -1;
    b.position.clone().multiplyScalar(s).toArray(rig.offset, i * 3);
    b.quaternion.toArray(rig.rest, i * 4);
    const p = b.getWorldPosition(new THREE.Vector3());
    const m = new THREE.Matrix4().compose(p, b.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3(1, 1, 1)).invert();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) rig.unbind[i * 12 + r * 4 + c] = m.elements[c * 4 + r];
    rig.at[k.replace(" ", "")] = p;
  });
  return rig;
}

// A clip as key arrays, evenly spaced in time.
export function motion(clip) {
  const tracks = new Map();
  for (const t of clip.tracks) {
    const [, name, kind] = /^(.*)\.(\w+)$/.exec(t.name);
    tracks.set(clean(name) + "." + kind, t);
  }
  const keys = BONES.map((k) => tracks.get(k + ".quaternion")?.values ?? null);
  return { duration: clip.duration, keys, hip: tracks.get("Pelvis.position")?.values ?? null };
}

const A = new Float32Array(N * 4),
  hipA = new Float32Array(3);
function sample(rig, clip, time, q, hip) {
  const u = time / clip.duration,
    k = u - floor(u);
  for (let b = 0; b < N; b++) {
    const o = b * 4,
      v = clip.keys[b];
    if (!v) {
      for (let c = 0; c < 4; c++) q[o + c] = rig.rest[o + c];
      continue;
    }
    const n = v.length / 4 - 1,
      f = k * n,
      i = min(n - 1, floor(f)) * 4,
      t = f - i / 4;
    const flip = v[i] * v[i + 4] + v[i + 1] * v[i + 5] + v[i + 2] * v[i + 6] + v[i + 3] * v[i + 7] < 0 ? -t : t;
    for (let c = 0; c < 4; c++) q[o + c] = v[i + c] * (1 - t) + v[i + 4 + c] * flip;
  }
  hip.fill(0);
  if (clip.hip) {
    const n = clip.hip.length / 3 - 1,
      f = k * n,
      i = min(n - 1, floor(f)) * 3,
      t = f - i / 3;
    for (let c = 0; c < 3; c++) hip[c] = clip.hip[i + c] * (1 - t) + clip.hip[i + 3 + c] * t;
  }
}

// out = a * b, quaternions inside flat arrays
function mul(out, o, a, i, b, j) {
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3];
  const bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3];
  out[o] = ax * bw + aw * bx + ay * bz - az * by;
  out[o + 1] = ay * bw + aw * by + az * bx - ax * bz;
  out[o + 2] = az * bw + aw * bz + ax * by - ay * bx;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function rotate(out, o, q, i, x, y, z) {
  const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[o] = x + w * tx + b * tz - c * ty;
  out[o + 1] = y + w * ty + c * tx - a * tz;
  out[o + 2] = z + w * tz + a * ty - b * tx;
}
function normalise(q, o) {
  const l = 1 / (hypot(q[o], q[o + 1], q[o + 2], q[o + 3]) || 1);
  for (let c = 0; c < 4; c++) q[o + c] *= l;
}
const T = new Float32Array(16),
  spin = new Float32Array(4);

export class Puppet {
  // `build`: height and girth of this person, relative to the scan.
  constructor(rig, build = {}) {
    this.rig = rig;
    this.build = { height: 1, girth: 1, belly: 1, head: 1, face: [1, 1, 1], ...build };
    this.q = new Float32Array(N * 4);
    this.world = new Float32Array(N * 4);
    this.pos = new Float32Array(N * 3);
    this.add = new Float32Array(N * 4);
    this.touched = new Uint8Array(N);
    this.hip = new Float32Array(3);
    this.lift = 0;
    this.scale = new Float32Array(N * 3).fill(1);
    this.offset = rig.offset.slice();
    const { height, girth, belly, head, face } = this.build;
    BONES.forEach((k, i) => {
      const skull = i >= B.Head && i <= B.MJaw,
        s = skull ? head : height,
        fat = skull || /Hand|Finger|Foot|Toe|Neck/.test(k) ? 1 : /Pelvis|Spine$/.test(k) ? belly : girth;
      const f = skull ? face : [1, fat, fat];
      for (let c = 0; c < 3; c++) {
        this.scale[i * 3 + c] = s * f[c];
        this.offset[i * 3 + c] *= i > B.Head && i <= B.MJaw ? head * face[c] : height;
      }
    });
    this.clear();
  }
  clear() {
    this.touched.fill(0);
    this.lift = 0;
    return this;
  }
  // Clip `a` at time `t`, optionally crossfading from clip `b`.
  play(a, t, b, tb, mix) {
    sample(this.rig, a, t, this.q, this.hip);
    if (b && mix > 0) {
      sample(this.rig, b, tb, A, hipA);
      const q = this.q;
      for (let o = 0; o < N * 4; o += 4) {
        const s = q[o] * A[o] + q[o + 1] * A[o + 1] + q[o + 2] * A[o + 2] + q[o + 3] * A[o + 3] < 0 ? -mix : mix;
        for (let c = 0; c < 4; c++) q[o + c] = q[o + c] * (1 - mix) + A[o + c] * s;
      }
      for (let c = 0; c < 3; c++) this.hip[c] += (hipA[c] - this.hip[c]) * mix;
    }
    for (let o = 0; o < N * 4; o += 4) normalise(this.q, o);
  }
  // Swing a joint further than the clip does (k > 1), or less.
  exaggerate(bone, mean, k) {
    const o = bone * 4,
      q = this.q;
    const s = q[o] * mean[o] + q[o + 1] * mean[o + 1] + q[o + 2] * mean[o + 2] + q[o + 3] * mean[o + 3] < 0 ? -1 : 1;
    for (let c = 0; c < 4; c++) q[o + c] = mean[o + c] * s + (q[o + c] - mean[o + c] * s) * k;
    normalise(q, o);
  }
  // Add a rotation to a bone, about axes of the body.
  bend(bone, x, y, z) {
    const a = hypot(x, y, z);
    if (a < 1e-5) return;
    const s = sin(a / 2) / a,
      o = bone * 4;
    spin[0] = x * s;
    spin[1] = y * s;
    spin[2] = z * s;
    spin[3] = cos(a / 2);
    if (this.touched[bone]) mul(this.add, o, spin, 0, this.add, o);
    else this.add.set(spin, o);
    this.touched[bone] = 1;
  }
  solve(from = 0, to = N) {
    const { q, world, pos, add, touched, offset, rig, hip } = this;
    for (let b = from; b < to; b++) {
      const o = b * 4,
        p = rig.parent[b];
      if (p < 0) {
        const k = rig.unit * this.build.height;
        rotate(pos, 0, rig.turn, 0, hip[0] * k, hip[1] * k, hip[2] * k);
        pos[0] += rig.base[0];
        pos[1] += rig.base[1] * this.build.height + this.lift;
        pos[2] += rig.base[2];
        mul(world, 0, rig.turn, 0, q, 0);
      } else {
        rotate(T, 0, world, p * 4, offset[b * 3], offset[b * 3 + 1], offset[b * 3 + 2]);
        for (let c = 0; c < 3; c++) pos[b * 3 + c] = pos[p * 3 + c] + T[c];
        mul(world, o, world, p * 4, q, o);
      }
      if (touched[b]) mul(world, o, add, o, world, o);
    }
  }
  // Turn a solved bone so that `end` moves onto the line towards (x, y, z).
  aim(bone, end, x, y, z) {
    const { pos, world } = this,
      a = bone * 3,
      b = end * 3;
    let ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    let vx = x - pos[a], vy = y - pos[a + 1], vz = z - pos[a + 2];
    const lu = 1 / (hypot(ux, uy, uz) || 1), lv = 1 / (hypot(vx, vy, vz) || 1);
    ux *= lu; uy *= lu; uz *= lu; vx *= lv; vy *= lv; vz *= lv;
    spin[0] = uy * vz - uz * vy;
    spin[1] = uz * vx - ux * vz;
    spin[2] = ux * vy - uy * vx;
    spin[3] = 1 + ux * vx + uy * vy + uz * vz;
    normalise(spin, 0);
    mul(world, bone * 4, spin, 0, world, bone * 4);
  }
  // Two-bone reach. `pole` is where the elbow or knee points.
  reach(upper, target, pole, amount = 1) {
    const { pos } = this,
      a = upper * 3,
      b = a + 3,
      c = a + 6;
    const tx = pos[c] + (target[0] - pos[c]) * amount,
      ty = pos[c + 1] + (target[1] - pos[c + 1]) * amount,
      tz = pos[c + 2] + (target[2] - pos[c + 2]) * amount;
    const l1 = hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]),
      l2 = hypot(pos[c] - pos[b], pos[c + 1] - pos[b + 1], pos[c + 2] - pos[b + 2]);
    let dx = tx - pos[a], dy = ty - pos[a + 1], dz = tz - pos[a + 2];
    const full = hypot(dx, dy, dz) || 1,
      d = max(Math.abs(l1 - l2) + 0.01, min(full, (l1 + l2) * 0.997));
    dx /= full; dy /= full; dz /= full;
    // Blend the pole from where the joint already is, so a half reach stays natural.
    let px = pole[0], py = pole[1], pz = pole[2];
    if (amount < 1) {
      const ex = pos[b] - (pos[a] + pos[c]) / 2, ey = pos[b + 1] - (pos[a + 1] + pos[c + 1]) / 2, ez = pos[b + 2] - (pos[a + 2] + pos[c + 2]) / 2;
      const l = hypot(ex, ey, ez) || 1, m = hypot(px, py, pz) || 1;
      px = (px / m) * amount + (ex / l) * (1 - amount);
      py = (py / m) * amount + (ey / l) * (1 - amount);
      pz = (pz / m) * amount + (ez / l) * (1 - amount);
    }
    const along = px * dx + py * dy + pz * dz;
    px -= dx * along; py -= dy * along; pz -= dz * along;
    const lp = hypot(px, py, pz) || 1,
      x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
      y = sqrt(max(0, l1 * l1 - x * x)) / lp;
    this.aim(upper, upper + 1, pos[a] + dx * x + px * y, pos[a + 1] + dy * x + py * y, pos[a + 2] + dz * x + pz * y);
    this.follow(upper + 1);
    this.follow(upper + 2);
    this.aim(upper + 1, upper + 2, pos[a] + dx * d, pos[a + 1] + dy * d, pos[a + 2] + dz * d);
    this.follow(upper + 2);
  }
  // Recompute one bone from its parent, after the parent has turned.
  follow(b) {
    const o = b * 4,
      p = this.rig.parent[b];
    rotate(T, 0, this.world, p * 4, this.offset[b * 3], this.offset[b * 3 + 1], this.offset[b * 3 + 2]);
    for (let c = 0; c < 3; c++) this.pos[b * 3 + c] = this.pos[p * 3 + c] + T[c];
    mul(this.world, o, this.world, p * 4, this.q, o);
    if (this.touched[b]) mul(this.world, o, this.add, o, this.world, o);
  }
  // Turn a bone so that it faces as `q` turns it from the rest pose.
  orient(b, q, amount) {
    const o = b * 4,
      w = this.world;
    mul(T, 0, q, 0, this.restWorld(), o);
    const s = T[0] * w[o] + T[1] * w[o + 1] + T[2] * w[o + 2] + T[3] * w[o + 3] < 0 ? -amount : amount;
    for (let c = 0; c < 4; c++) w[o + c] = w[o + c] * (1 - amount) + T[c] * s;
    normalise(w, o);
  }
  restWorld() {
    const { rig } = this;
    if (rig.world) return rig.world;
    const w = (rig.world = new Float32Array(N * 4));
    mul(w, 0, rig.turn, 0, rig.rest, 0);
    for (let b = 1; b < N; b++) mul(w, b * 4, w, rig.parent[b] * 4, rig.rest, b * 4);
    return w;
  }
  // Turn a solved bone a little further, in the body's frame.
  twist(b, x, y, z) {
    const a = hypot(x, y, z);
    if (a < 1e-5) return;
    const s = sin(a / 2) / a;
    spin[0] = x * s; spin[1] = y * s; spin[2] = z * s; spin[3] = cos(a / 2);
    mul(this.world, b * 4, spin, 0, this.world, b * 4);
  }
  // World position of a point given in the body's frame.
  locate(x, y, z, place, out) {
    rotate(T, 0, place.q, 0, x, y, z);
    return out.set(T[0] + place.x, T[1] + place.y, T[2] + place.z);
  }
  // Skinning matrices, three rows each, ready for the bone texture. `detail`
  // leaves fingers and eyes stiff for people too far away to see them move.
  write(out, start, place, detail) {
    const { pos, world, scale, rig } = this,
      u = rig.unbind;
    for (let b = 0; b < N; b++) {
      const o = start + b * 12;
      const small = b >= B.LEye && b <= B.MJaw ? B.Head : b > B.LHand && b < B.RClavicle ? B.LHand : b > B.RHand && b < B.LThigh ? B.RHand : -1;
      if (!detail && small >= 0) {
        out.copyWithin(o, start + small * 12, start + small * 12 + 12);
        continue;
      }
      mul(T, 4, place.q, 0, world, b * 4);
      const x = T[4], y = T[5], z = T[6], w = T[7];
      rotate(T, 0, place.q, 0, pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]);
      const px = T[0] + place.x, py = T[1] + place.y, pz = T[2] + place.z;
      const sx = scale[b * 3], sy = scale[b * 3 + 1], sz = scale[b * 3 + 2];
      const a = (1 - 2 * (y * y + z * z)) * sx, d = 2 * (x * y - z * w) * sy, g = 2 * (x * z + y * w) * sz;
      const e = 2 * (x * y + z * w) * sx, f = (1 - 2 * (x * x + z * z)) * sy, h = 2 * (y * z - x * w) * sz;
      const i = 2 * (x * z - y * w) * sx, j = 2 * (y * z + x * w) * sy, k = (1 - 2 * (x * x + y * y)) * sz;
      const v = b * 12;
      for (let c = 0; c < 4; c++) {
        const m0 = u[v + c], m1 = u[v + 4 + c], m2 = u[v + 8 + c];
        out[o + c] = a * m0 + d * m1 + g * m2;
        out[o + 4 + c] = e * m0 + f * m1 + h * m2;
        out[o + 8 + c] = i * m0 + j * m1 + k * m2;
      }
      out[o + 3] += px;
      out[o + 7] += py;
      out[o + 11] += pz;
    }
  }
}

// Average rotation of every joint over a clip: the pose it swings about.
export function meanPose(rig, clip) {
  const sum = new Float32Array(N * 4),
    q = new Float32Array(N * 4),
    hip = new Float32Array(3);
  for (let i = 0; i < 16; i++) {
    sample(rig, clip, (clip.duration * i) / 16, q, hip);
    for (let o = 0; o < N * 4; o += 4) {
      const s = i && sum[o] * q[o] + sum[o + 1] * q[o + 1] + sum[o + 2] * q[o + 2] + sum[o + 3] * q[o + 3] < 0 ? -1 : 1;
      for (let c = 0; c < 4; c++) sum[o + c] += q[o + c] * s;
    }
  }
  for (let o = 0; o < N * 4; o += 4) normalise(sum, o);
  return sum;
}
