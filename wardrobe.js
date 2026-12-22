import * as THREE from "./vendor/three.module.js";
import { B, BONES, PROP } from "./puppet.js";
import { grip } from "./scan.js";
import { KIND, PART, SLOT } from "./skin.js";

// Winter clothes, cut to each scan. The body is measured on a grid round the
// spine and along each arm; cloth is laid over those measurements with some
// ease, and what it hides of the body is left out of the drawing.
const { smoothstep, clamp, lerp } = THREE.MathUtils;
const { sin, cos, abs, max, min, PI, hypot, atan2, exp, round, floor } = Math;
const TAU = PI * 2;
const bump = (x, w) => exp(-((x / w) ** 2));
const wrap = (a) => atan2(sin(a), cos(a));

// --- Measuring --------------------------------------------------------------
const COLS = 48,
  STEP = 0.02,
  LOW = -0.98,
  HIGH = 0.36,
  ROWS = round((HIGH - LOW) / STEP) + 1,
  CAP = 0.25;

// A grid of radii, filled by drawing the scan's triangles into it.
class Field {
  constructor(cols, rows, u0, v0, dv) {
    Object.assign(this, { cols, rows, v0, dv, r: new Float32Array(cols * rows) });
  }
  draw(a, b, c) {
    // Corners are [angle, height, radius]; unroll the angle round the first.
    const { cols, dv, v0 } = this,
      du = TAU / cols;
    const U = [a, b, c].map((p) => (a[0] + wrap(p[0] - a[0])) / du),
      V = [a, b, c].map((p) => (p[1] - v0) / dv);
    if (max(...U) - min(...U) > cols * 0.4) return;
    const det = (U[1] - U[0]) * (V[2] - V[0]) - (U[2] - U[0]) * (V[1] - V[0]);
    if (abs(det) < 1e-9) return;
    for (let j = max(0, Math.ceil(min(...V))); j <= min(this.rows - 1, floor(max(...V))); j++)
      for (let i = Math.ceil(min(...U)); i <= floor(max(...U)); i++) {
        const s = ((i - U[0]) * (V[2] - V[0]) - (U[2] - U[0]) * (j - V[0])) / det,
          t = ((U[1] - U[0]) * (j - V[0]) - (i - U[0]) * (V[1] - V[0])) / det;
        if (s < -0.02 || t < -0.02 || s + t > 1.02) continue;
        const k = j * cols + ((i % cols) + cols) % cols;
        this.r[k] = max(this.r[k], a[2] * (1 - s - t) + b[2] * s + c[2] * t);
      }
  }
  // Bridge gaps and hollows the way cloth does.
  settle(passes = 2) {
    const { cols, rows } = this;
    const get = (r, i, j) => r[clamp(j, 0, rows - 1) * cols + ((i % cols) + cols) % cols];
    for (let n = 0; n < 24; n++) {
      const next = this.r.slice();
      let gaps = 0;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          if (this.r[j * cols + i] > 0) continue;
          gaps++;
          const near = [get(this.r, i - 1, j), get(this.r, i + 1, j), get(this.r, i, j - 1), get(this.r, i, j + 1)].filter((v) => v > 0);
          if (near.length) next[j * cols + i] = near.reduce((s, v) => s + v, 0) / near.length;
        }
      this.r = next;
      if (!gaps) break;
    }
    const wide = this.r.map((_, k) => {
      const i = k % cols, j = floor(k / cols);
      return max(get(this.r, i, j), 0.985 * max(get(this.r, i - 1, j), get(this.r, i + 1, j)), 0.97 * max(get(this.r, i - 2, j), get(this.r, i + 2, j)));
    });
    this.r = wide;
    for (let n = 0; n < passes; n++)
      this.r = this.r.map((_, k) => {
        const i = k % cols, j = floor(k / cols);
        return 0.4 * get(this.r, i, j) + 0.15 * (get(this.r, i - 1, j) + get(this.r, i + 1, j) + get(this.r, i, j - 1) + get(this.r, i, j + 1));
      });
    return this;
  }
  at(angle, v) {
    const { cols, rows, r } = this,
      x = (((angle / TAU) % 1) + 1) % 1 * cols,
      y = clamp((v - this.v0) / this.dv, 0, rows - 1.001);
    const i = floor(x), j = floor(y), a = x - i, b = y - j, n = (i + 1) % cols;
    const m = i % cols;
    return (r[j * cols + m] * (1 - a) + r[j * cols + n] * a) * (1 - b) + (r[(j + 1) * cols + m] * (1 - a) + r[(j + 1) * cols + n] * a) * b;
  }
}

export function measure(info) {
  const { at } = info.rig,
    { body, head } = info.parts,
    k = at.Head.y / 1.587;
  const c = new THREE.Vector3(0, at.Spine2.y - 0.02 * k, (at.Spine2.z + at.Spine.z) / 2);
  const p = new THREE.Vector3(),
    torso = new Field(COLS, ROWS, 0, LOW, STEP);
  const polar = (q) => {
    const h = hypot(q.x, q.z - c.z),
      up = q.y - c.y;
    return up < 0 ? [atan2(q.x, q.z - c.z), up, h] : [atan2(q.x, q.z - c.z), atan2(up, h) * CAP, hypot(h, up)];
  };
  const shoulder = at.LUpperArm.x;
  const each = (m, wanted, place, field) => {
    for (let i = 0; i < m.index.length; i += 3) {
      const t = [0, 1, 2].map((n) => m.index[i + n]);
      if (!t.every((v) => wanted(m, v))) continue;
      field.draw(...t.map((v) => place(p.fromArray(m.position, v * 3))));
    }
  };
  const trunk = (m, v) => {
    const b = m.main[v];
    if (m.region[v * 4] !== PART.body && m.region[v * 4] !== PART.head) return false;
    if (b === B.LUpperArm || b === B.RUpperArm) return abs(m.position[v * 3]) < shoulder + 0.025;
    return b <= B.Neck || b === B.LClavicle || b === B.RClavicle || /Thigh|Calf/.test(BONES[b]);
  };
  each(body, trunk, polar, torso);
  each(head, trunk, polar, torso);
  torso.settle(3);
  // Arms, straight out along the line from shoulder to wrist.
  const arms = ["L", "R"].map((s) => {
    const S = at[s + "UpperArm"], E = at[s + "Forearm"], W = at[s + "Hand"];
    const d = W.clone().sub(S), length = d.length();
    d.normalize();
    const u = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(),
      w = d.clone().cross(u);
    const bend = E.clone().sub(S).dot(d);
    const axis = (l, out = new THREE.Vector3()) => (l < bend ? out.copy(S).lerp(E, l / bend) : out.copy(E).lerp(W, (l - bend) / (length - bend)));
    const q = new THREE.Vector3();
    const field = new Field(24, 40, 0, -0.06, (length + 0.1) / 39);
    const place = (v) => {
      const l = q.copy(v).sub(S).dot(d);
      q.copy(v).sub(axis(l, new THREE.Vector3()));
      return [atan2(q.dot(w), q.dot(u)), l, q.length()];
    };
    const mine = new RegExp("^" + s + " (UpperArm|Forearm|Clavicle)");
    each(body, (m, v) => mine.test(BONES[m.main[v]]) && place(p.fromArray(m.position, v * 3))[1] > -0.05, place, field);
    field.settle(2);
    return { field, axis, u, w, d, length, place };
  });
  // Neck ring, for collars and scarves.
  const ring = { x: 0, lo: 9, hi: -9 };
  const y = lerp(at.Neck.y, at.Head.y, 0.55);
  for (let i = 0; i < head.count; i++) {
    p.fromArray(head.position, i * 3);
    if (abs(p.y - y) > 0.022 || head.region[i * 4] !== PART.head) continue;
    ring.x = max(ring.x, abs(p.x));
    ring.lo = min(ring.lo, p.z);
    ring.hi = max(ring.hi, p.z);
  }
  const neck = { x: min(ring.x, 0.075 * k), z: min((ring.hi - ring.lo) / 2, 0.078 * k), y: at.Neck.y, c: (ring.hi + ring.lo) / 2 };
  return { c, k, at, torso, arms, neck, polar, weights: lender(info), shoulder };
}
// Cloth moves with the skin nearest to it.
function lender(info) {
  const cell = 0.045,
    grid = new Map(),
    key = (x, y, z) => ((floor(x / cell) + 200) * 1000 + floor(y / cell) + 200) * 1000 + floor(z / cell) + 200;
  for (const m of [info.parts.body, info.parts.head])
    for (let i = 0; i < m.count; i++) {
      const b = m.main[i];
      if ((b >= B.Head && b <= B.MJaw) || /Hand|Finger|Toe/.test(BONES[b])) continue;
      const q = [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2], m, i];
      const k = key(...q);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(q);
    }
  return (p, reach = 5) => {
    // The nearest few, kept in order while widening the search.
    const best = [];
    for (let r = 1; r < 7 && best.length < reach; r++) {
      best.length = 0;
      for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
        const list = grid.get(key(p.x + x * cell, p.y + y * cell, p.z + z * cell));
        if (list) for (const q of list) {
          const d = (q[0] - p.x) ** 2 + (q[1] - p.y) ** 2 + (q[2] - p.z) ** 2;
          if (best.length === reach && d >= best[reach - 1][0]) continue;
          let at = best.length;
          while (at && best[at - 1][0] > d) at--;
          best.splice(at, 0, [d, q]);
          if (best.length > reach) best.pop();
        }
      }
    }
    const sum = new Map();
    for (const [d, [, , , m, i]] of best)
      for (let c = 0; c < 4; c++) {
        const b = m.joint[i * 4 + c];
        sum.set(b, (sum.get(b) ?? 0) + m.grip[i * 4 + c] / (d + 2e-4));
      }
    return [...sum];
  };
}

// --- Cloth ------------------------------------------------------------------
class Cloth {
  constructor() {
    Object.assign(this, { count: 0, position: [], normal: [], uv: [], joint: [], grip: [], region: [], levels: [[], [], [], []] });
  }
  vertex(p, n, u, v, slot, kind, open, weights) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    const o = { joint: [0, 0, 0, 0], grip: [0, 0, 0, 0] };
    grip(o, 0, weights);
    this.joint.push(...o.joint);
    this.grip.push(...o.grip);
    this.region.push(PART.cloth, slot, kind, round(clamp(open, 0, 1) * 255));
    return this.count++;
  }
  // A sheet of rows and columns. `strides` thin it out for each distance.
  sheet(R, C, at, { slot, kind, closed = false, weights, flip = false, strides = [[1, 1], [2, 2], [4, 4], [8, 8]], levels = 4 }) {
    const pts = [];
    for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) pts.push(at(j / R, i / C, j, i));
    const P = (j, i) => {
      if (closed) i = ((i % C) + C) % C;
      return pts[clamp(j, 0, R) * (C + 1) + clamp(i, 0, C)].p;
    };
    const base = this.count, a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
    pts.forEach((q, k) => {
      const j = floor(k / (C + 1)), i = k % (C + 1);
      a.subVectors(P(j, i + 1), P(j, i - 1));
      b.subVectors(P(j + 1, i), P(j - 1, i));
      n.crossVectors(a, b).multiplyScalar(flip ? -1 : 1);
      if (n.lengthSq() < 1e-14) n.set(0, 1, 0);
      this.vertex(q.p, n.normalize(), q.u, q.v, q.slot ?? slot, q.kind ?? kind, q.open ?? 1, weights(q.p, q));
    });
    for (let l = 0; l < levels; l++) {
      const [dj, di] = strides[l],
        rows = steps(R, dj), cols = steps(C, di);
      for (let j = 0; j < rows.length - 1; j++)
        for (let i = 0; i < cols.length - 1; i++) {
          const q = [rows[j] * (C + 1) + cols[i], rows[j] * (C + 1) + cols[i + 1], rows[j + 1] * (C + 1) + cols[i], rows[j + 1] * (C + 1) + cols[i + 1]].map((v) => v + base);
          this.levels[l].push(...(flip ? [q[0], q[2], q[1], q[1], q[2], q[3]] : [q[0], q[1], q[2], q[1], q[3], q[2]]));
        }
    }
    return this;
  }
  // An ordinary geometry, stiffly attached.
  solid(geometry, slot, kind, weights, { levels = 3, open = 1, matrix } = {}) {
    const g = matrix ? geometry.clone().applyMatrix4(matrix) : geometry,
      base = this.count,
      { position, normal } = g.attributes,
      p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i);
      const side = abs(n.x) > abs(n.z);
      this.vertex(p, n, side ? p.z : p.x, abs(n.y) > 0.7 ? p.z : p.y, slot, kind, open, typeof weights === "function" ? weights(p) : weights);
    }
    const index = g.index ? g.index.array : [...Array(position.count).keys()];
    for (let l = 0; l < levels; l++) for (const i of index) this.levels[l].push(i + base);
    return this;
  }
  done() {
    this.position = new Float32Array(this.position);
    this.normal = new Float32Array(this.normal);
    this.uv = new Float32Array(this.uv);
    for (const k of ["joint", "grip", "region"]) this[k] = new Uint8Array(this[k]);
    return this;
  }
}
function steps(n, d) {
  const out = [];
  for (let i = 0; i < n; i += d) out.push(i);
  out.push(n);
  return out;
}

// --- Coats ------------------------------------------------------------------
// hem and v are heights relative to the middle of the chest.
export const COATS = {
  overcoat: { drop: 0.36, ease: 0.017, kind: KIND.wool, opening: 0.23, collar: "fold", hang: 0.995, flare: 0.05, sleeve: 0.008 },
  peacoat: { drop: 0.06, ease: 0.017, kind: KIND.wool, opening: 0.16, collar: "fold", hang: 0.985, flare: 0.02, sleeve: 0.009 },
  puffer: { drop: 0.05, ease: 0.026, kind: KIND.nylon, opening: 0.045, collar: "stand", hang: 0.99, flare: 0, quilt: 0.088, sleeve: 0.018 },
  parka: { drop: 0.22, ease: 0.024, kind: KIND.canvas, opening: 0.06, collar: "hood", hang: 0.996, flare: 0.025, sleeve: 0.013 },
};
export function coat(M, name) {
  const S = COATS[name],
    { c, k, at, torso, neck } = M,
    out = new Cloth();
  const hip = at.LThigh.y - c.y,
    hem = hip - S.drop * k,
    top = 0.262 * (0.4 + 0.6 * k),
    vee = top - S.opening * k;
  const hang = drape(torso, S.hang, hem);
  const quilted = (v) => (S.quilt ? 0.017 * (Math.pow(abs(sin((PI * (v - hem)) / (S.quilt * k))), 0.6) - 0.62) : 0);
  // Half angle of the opening at the front, at each height.
  const gap = (v) => (v < vee ? 0 : S.collar === "fold" ? 0.62 * Math.pow((v - vee) / (top - vee), 0.85) : 0.5 * Math.pow((v - vee) / (top - vee), 1.5));
  const surface = (a, v, extra = 0) => {
    const down = smoothstep(-v, -hip * 0.7, -hem);
    let r = hang(a, v) + S.ease * k * (0.65 + 0.35 * smoothstep(-v, -0.18, 0.1)) + S.flare * down * (0.75 + 0.35 * abs(sin(a)));
    // Soft folds, deeper towards the hem.
    r += (0.0035 + 0.011 * down * (S.quilt ? 0 : 1)) * sin(a * 7 + 1.3 * sin(a * 2 + v * 3)) * (S.quilt ? 0.5 : 1);
    if (v < 0.14) r += quilted(v);
    else r += quilted(v) * 0.75;
    r += extra;
    if (v < 0) return new THREE.Vector3(sin(a) * r, c.y + v, c.z + cos(a) * r);
    const f = v / CAP;
    const p = new THREE.Vector3(sin(a) * cos(f) * r, c.y + sin(f) * r, c.z + cos(a) * cos(f) * r);
    const edge = M.shoulder + 0.012 * k;
    if (abs(p.x) > edge) p.x = Math.sign(p.x) * (edge + (abs(p.x) - edge) * 0.3);
    return p;
  };
  const weights = (p, q) => skirt(M, p, q?.a ?? atan2(p.x, p.z - c.z), hip);
  const lines = S.quilt ? round(((top - hem) / (S.quilt * k)) * 4) : 30,
    R = lines + 3,
    C = 40;
  out.sheet(
    R,
    C,
    (_, s, j) => {
      // The first rows turn the hem in, so no edge is paper thin.
      const v = j < 3 ? [hem + 0.05, hem + 0.004, hem][j] : lerp(hem, top, (j - 2) / (R - 2)),
        inner = j < 3 ? [-0.016, -0.012, -0.004][j] : 0;
      const g = gap(v),
        a = g + (TAU - 2 * g) * s;
      // One front laps over the other.
      const lap = v < vee + 0.02 ? 0.006 * (1 - smoothstep(s, 0, 0.035)) : 0;
      const p = surface(a + (v < vee ? 0.07 * (1 - smoothstep(s, 0, 0.05)) * -1 : 0), v, inner + lap);
      const r = hypot(p.x, p.z - c.z);
      const crease = S.quilt ? 0.62 + 0.38 * smoothstep(quilted(v), -0.011, 0.0) : 1;
      const placket = min(1, 0.45 + abs(wrap(a) * r - 0.0) * 30);
      return { p, a, u: wrap(a) * r, v: p.y, open: (j < 2 ? 0.25 : 1) * crease * (v < vee ? placket : 1) * (1 - 0.35 * bump(v - 0.02, 0.09) * bump(abs(abs(wrap(a)) - 1.55), 0.35)) };
    },
    { slot: SLOT.coat, kind: S.kind, weights, strides: [[1, 1], [2, 2], [3, 4], [6, 5]] }
  );
  for (const [n, arm] of M.arms.entries()) sleeve(out, M, arm, n ? -1 : 1, S);
  if (S.collar === "fold") {
    lapels(out, S, surface, gap, vee, top, weights);
    foldedCollar(out, M, S, gap(top));
    buttons(out, surface, vee, hem, weights, name === "peacoat" ? 2 : 1, k);
  } else {
    standCollar(out, M, S, gap(top) * 0.8);
    if (S.collar === "hood") hood(out, M);
    zip(out, surface, vee, hem, weights);
  }
  pockets(out, surface, S, hip, weights, k);
  // What the coat hides.
  const covers = (p, b) => {
    for (const arm of M.arms) {
      const [, l, r] = arm.place(p);
      if (/UpperArm|Forearm/.test(BONES[b]) && p.x * arm.d.x > 0 && l > -0.05) return l < arm.length - 0.055 * k && r < 0.2;
    }
    if (/Hand|Finger|Head/.test(BONES[b])) return false;
    const [a, v] = M.polar(p);
    if (v < hem + 0.13 * k || v > top - 0.03 * k) return false;
    return !(v > vee - 0.05 * k && abs(a) < gap(max(v, vee + 0.01)) + 0.42);
  };
  return { cloth: out.done(), covers };
}
// Cloth falls straight from the widest point above it.
function drape(field, keep, hem) {
  const hung = new Field(field.cols, field.rows, 0, field.v0, field.dv);
  hung.r.set(field.r);
  const from = round((-0.02 - field.v0) / field.dv);
  for (let j = from; j >= 0; j--)
    for (let i = 0; i < field.cols; i++) hung.r[j * field.cols + i] = max(field.r[j * field.cols + i], hung.r[(j + 1) * field.cols + i] * keep);
  return (a, v) => hung.at(a, v);
}
// Below the hips a coat follows both thighs, loosely.
function skirt(M, p, a, hip) {
  const depth = M.c.y + hip - p.y,
    k = 0.72 * smoothstep(depth, -0.05, 0.27);
  if (k < 0.01) return M.weights(p);
  const left = smoothstep(p.x, -0.075, 0.075);
  const legs = [[B.LThigh, k * left], [B.RThigh, k * (1 - left)], [B.Pelvis, 1 - k]];
  const mix = smoothstep(depth, -0.08, 0.04);
  if (mix >= 1) return legs;
  const own = M.weights(p), total = own.reduce((s, w) => s + w[1], 0);
  return [...legs.map(([b, w]) => [b, w * mix]), ...own.map(([b, w]) => [b, (w / total) * (1 - mix)])].reduce((list, [b, w]) => {
    const same = list.find((e) => e[0] === b);
    if (same) same[1] += w;
    else list.push([b, w]);
    return list;
  }, []);
}
function sleeve(out, M, arm, side, S) {
  const { field, axis, u, w, length } = arm,
    k = M.k,
    end = length + 0.004,
    q = new THREE.Vector3();
  const R = (S.quilt ? round(((end + 0.02) / (S.quilt * k)) * 4) : 18) + 3, C = 16;
  out.sheet(
    R,
    C,
    (_, s, j) => {
      const l = j < 3 ? [end - 0.05, end - 0.004, end][j] : lerp(end, -0.035 * k, (j - 2) / (R - 2)),
        inner = j < 3 ? [-0.012, -0.009, -0.002][j] : 0;
      const a = s * TAU;
      const crook = bump(l - length * 0.5, 0.09);
      // Deltoid and chest blur together near the armpit: keep the cap slim.
      const cap = lerp(0.047, 0.062, smoothstep(l, 0.02, 0.16)) * k;
      let r = max(min(field.at(a, l), cap), (0.041 + 0.014 * smoothstep(length - l, 0, 0.3)) * k) + S.sleeve * k * lerp(0.45, 1, smoothstep(l, 0, 0.16)) + inner;
      if (S.quilt) r += 0.013 * smoothstep(l, -0.02, 0.08) * (Math.pow(abs(sin((PI * (end - l)) / (S.quilt * k))), 0.6) - 0.6);
      else r += (0.002 + 0.0045 * crook) * sin(l * 95 + a * 2 + side) + 0.0025 * sin(a * 3 + l * 21);
      r *= 1 - 0.42 * smoothstep(-l, -0.045, 0.035);
      axis(l, q);
      const p = q.clone().addScaledVector(u, cos(a) * r).addScaledVector(w, sin(a) * r);
      const crease = S.quilt ? 0.6 + 0.4 * Math.pow(abs(sin((PI * (end - l)) / (S.quilt * k))), 0.6) : 1;
      return { p, l, u: a * 0.065 + 0.4 * side, v: l, open: (j < 2 ? 0.2 : 1) * crease * (0.72 + 0.28 * smoothstep(l, 0.02, 0.14)) };
    },
    {
      slot: SLOT.coat,
      kind: S.kind,
      closed: true,
      flip: true,
      strides: [[1, 1], [2, 2], [4, 4], [9, 5]],
      weights: (p) => M.weights(p),
    }
  );
}
function lapels(out, S, surface, gap, vee, top, weights) {
  for (const s of [1, -1])
    out.sheet(
      10,
      4,
      (t, e) => {
        const v = lerp(vee - 0.015, top - 0.02, t),
          wide = 0.085 * Math.pow(sin(PI * min(1, 0.09 + t * 0.62)), 1.2) * (t > 0.86 ? 0.72 : 1);
        const a = gap(v) + (e * wide) / 0.13 - 0.03;
        const p = surface(s * a, v, 0.006 + 0.008 * sin(PI * min(1, e * 1.1 + 0.05)) - 0.003 * e);
        return { p, a, u: 0.8 + e * wide, v: p.y, open: 0.8 + 0.2 * e };
      },
      { slot: SLOT.coat, kind: S.kind, flip: s < 0, weights, levels: 2, strides: [[1, 1], [2, 2]] }
    );
}
function neckRing(M, a, y, grow, tilt = 0.0) {
  const { neck, at } = M,
    t = (y - neck.y) / (at.Head.y - neck.y + 1e-5),
    z = lerp(neck.c - 0.012, neck.c + 0.004, t);
  return new THREE.Vector3(sin(a) * (neck.x + grow), y + tilt * cos(a), z + cos(a) * (neck.z + grow));
}
function foldedCollar(out, M, S, gap) {
  const { neck, k } = M,
    base = neck.y - 0.024 * k;
  // Up the neck, over the fold, and down on the shoulders.
  const shape = [[0.022, -0.012], [0.017, 0.012], [0.017, 0.036], [0.023, 0.044], [0.031, 0.036], [0.043, 0.012], [0.058, -0.012], [0.064, -0.021]];
  out.sheet(
    7,
    24,
    (_, s, j) => {
      const g = gap * 0.8 - 0.1 * smoothstep(j, 4, 7),
        a = g + (TAU - 2 * g) * s,
        [grow, up] = shape[j],
        front = Math.pow(max(0, cos(a)), 1.5);
      const p = neckRing(M, a, base + (up - 0.05 * front * (1 - j * 0.05)) * k, (grow + 0.012 * front) * k);
      // Wider at the sides, where it lies on the shoulders.
      p.x *= 1 + 0.16 * smoothstep(j, 4, 7);
      return { p, u: a * 0.09, v: 2 + j * 0.02, open: j < 2 ? 0.35 : 1 };
    },
    { slot: SLOT.coat, kind: S.kind, weights: (p) => collarWeights(M, p), strides: [[1, 1], [2, 2], [7, 4]], levels: 3 }
  );
}
const collarWeights = (M, p) => {
  const t = smoothstep(p.y, M.neck.y - 0.01, M.neck.y + 0.06);
  return [[B.Spine2, 0.86 - 0.3 * t], [B.Neck, 0.14 + 0.3 * t]];
};
function standCollar(out, M, S, gap) {
  const { neck, k } = M,
    base = neck.y - 0.03 * k;
  const shape = [[0.05, -0.012], [0.039, 0.012], [0.034, 0.035], [0.034, 0.055], [0.029, 0.064], [0.021, 0.058], [0.015, 0.03], [0.012, 0]];
  out.sheet(
    7,
    24,
    (_, s, j) => {
      const g = gap,
        a = g + (TAU - 2 * g) * s,
        [grow, up] = shape[j],
        front = Math.pow(max(0, cos(a)), 2);
      const p = neckRing(M, a, base + (up - 0.045 * front) * k, (grow + 0.012 * front + 0.003 * sin(a * 9)) * k);
      return { p, u: a * 0.09, v: 2 + j * 0.015, open: j > 4 ? 0.35 : 0.9 };
    },
    { slot: SLOT.coat, kind: S.kind, weights: (p) => collarWeights(M, p), strides: [[1, 1], [2, 2], [7, 4]], levels: 3 }
  );
}
// A hood lying down the back, edged with fur.
function hood(out, M) {
  const { neck, k } = M;
  const path = (a, e, r) => {
    const back = Math.pow(max(0, -cos(a)), 1.2),
      f = e * TAU;
    const p = neckRing(M, a, neck.y - 0.012 * k - 0.05 * back * k + 0.012 * max(0, cos(a)), 0.05 * k + 0.035 * back * k);
    const out1 = new THREE.Vector3(sin(a), 0, cos(a));
    const fat = r * (0.55 + 0.75 * back) * k;
    return p.addScaledVector(out1, cos(f) * fat * 0.9).add(new THREE.Vector3(0, sin(f) * fat * (1.05 + 0.75 * back) - 0.03 * back * k, 0));
  };
  out.sheet(
    20,
    10,
    (t, e) => {
      const a = lerp(0.75, TAU - 0.75, t);
      const p = path(a, e, 0.044 + 0.003 * sin(a * 11));
      return { p, u: a * 0.1, v: 2.4 + e * 0.2, open: 0.75 + 0.25 * sin(e * TAU) };
    },
    { slot: SLOT.coat, kind: KIND.canvas, closed: true, weights: (p) => collarWeights(M, p), strides: [[1, 1], [2, 2], [4, 5]], levels: 3 }
  );
  out.sheet(
    28,
    8,
    (t, e, j) => {
      const a = lerp(0.62, TAU - 0.62, t),
        back = Math.pow(max(0, -cos(a)), 1.2),
        f = e * TAU,
        r = (0.018 + 0.0015 * sin(j * 2.4)) * k * (0.75 + 0.6 * back);
      const p = neckRing(M, a, neck.y + (0.024 + 0.022 * back) * k, (0.034 + 0.015 * back) * k);
      p.x += sin(a) * cos(f) * r;
      p.z += cos(a) * cos(f) * r;
      p.y += sin(f) * r;
      return { p, u: a * 0.1, v: e * 0.1 };
    },
    { slot: SLOT.trim, kind: KIND.fur, closed: true, weights: (p) => collarWeights(M, p), strides: [[1, 1], [2, 2], [4, 4]], levels: 3 }
  );
}
function buttons(out, surface, vee, hem, weights, rows, k) {
  const g = new THREE.CylinderGeometry(0.0105, 0.0115, 0.005, 12).rotateX(PI / 2);
  const n = rows === 2 ? 3 : 3;
  for (let i = 0; i < n; i++)
    for (const s of rows === 2 ? [-1, 1] : [1]) {
      const v = vee - (0.03 + i * 0.105) * k,
        a = s * (rows === 2 ? 0.34 : 0.09);
      if (v < hem + 0.1) continue;
      const p = surface(a, v, 0.005), q = surface(a, v, 0.05).sub(p).normalize();
      const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), q), new THREE.Vector3(1, 1, 1));
      out.solid(g, SLOT.trim, KIND.hard, () => weights(p), { matrix: m, levels: 1 });
    }
}
function zip(out, surface, vee, hem, weights) {
  out.sheet(
    14,
    2,
    (t, e) => {
      const v = lerp(hem + 0.012, vee + 0.035, t),
        a = (e - 0.5) * 0.05 - 0.035;
      const p = surface(a, v, 0.0095 - 0.003 * abs(e - 0.5));
      return { p, a, u: e * 0.01, v: p.y, open: 0.75 };
    },
    { slot: SLOT.trim, kind: KIND.hard, weights, levels: 1 }
  );
}
function pockets(out, surface, S, hip, weights, k) {
  for (const s of [-1, 1])
    out.sheet(
      5,
      2,
      (t, e) => {
        const v = hip + (0.045 + 0.13 * t) * k,
          a = s * (0.62 + 0.13 * (1 - t) + e * 0.15);
        const p = surface(a, v, 0.0045 + 0.005 * sin(PI * e));
        return { p, a, u: 1.4 + e * 0.02, v: p.y, open: e < 0.4 ? 0.35 : 1 };
      },
      { slot: SLOT.coat, kind: S.kind, flip: s < 0, weights, levels: 1 }
    );
}

// Long trousers over a scan wearing shorts.
export function trousers(M) {
  const { at, k } = M,
    out = new Cloth();
  for (const s of ["L", "R"]) {
    const side = s === "L" ? 1 : -1,
      H = at[s + "Thigh"], K = at[s + "Calf"], F = at[s + "Foot"];
    out.sheet(
      22,
      16,
      (t, e, j) => {
        const u = j < 1 ? 0.96 : lerp(1.02, 0.12, (j - 1) / 21),
          a = e * TAU,
          half = H.distanceTo(K) / (H.distanceTo(K) + K.distanceTo(F));
        const p = u < half ? H.clone().lerp(K, u / half) : K.clone().lerp(F, (u - half) / (1 - half));
        let r = lerp(0.103, 0.073, smoothstep(u, 0.1, half)) * k;
        r = lerp(r, 0.068 * k, smoothstep(u, half, 1)) - (j < 1 ? 0.012 : 0);
        r += 0.004 * sin(a * 3 + u * 30) * smoothstep(u, 0.6, 1) + 0.005 * sin(u * 70) * smoothstep(u, 0.84, 1) + 0.004 * sin(u * 80 + a) * bump(u - half, 0.06);
        p.x += sin(a) * r;
        p.z += cos(a) * r * 1.06 + 0.006;
        return { p, t: u, half, u: a * 0.07 + side, v: p.y, open: j < 1 ? 0.3 : 1 };
      },
      {
        slot: SLOT.bottom,
        kind: KIND.canvas,
        closed: true,
        strides: [[1, 1], [2, 2], [4, 4], [11, 5]],
        weights: (p, q) => {
          const knee = smoothstep(q.t, q.half - 0.09, q.half + 0.09);
          return [[B[s + "Thigh"], 1 - knee], [B[s + "Calf"], knee]];
        },
      }
    );
  }
  const covers = (p, b) => /Thigh|Calf/.test(BONES[b]) && p.y > at.LFoot.y + 0.05 * k && p.y < at.LThigh.y - 0.1 * k;
  return { cloth: out.done(), covers };
}

// --- Worn on the head and neck ----------------------------------------------
const stuck = (b) => [[b, 1]];
export function beanie(info, pom) {
  const { skull, skullSize: S } = info,
    out = new Cloth();
  // Cuff first, folded up, then the crown.
  const rows = [[-0.02, 1.0], [-0.03, 1.05], [0.03, 1.095], [0.2, 1.1], [0.24, 1.075], [0.235, 1.045], [0.42, 1.06], [0.6, 1.075], [0.76, 1.09], [0.88, 1.1], [0.96, 1.1], [1, 1.1]];
  const place = (h, grow, a, slouch = 0) => {
    const f = min(1, max(-0.1, h)), r = Math.sqrt(max(0, 1 - f * f)) * grow;
    const back = -cos(a);
    // Worn tilted: down on the nape, clear of the brow.
    return new THREE.Vector3(skull.x + sin(a) * r * S.x, skull.y + S.y * (0.1 + h * 0.94 * grow) - 0.032 * back * (1 - f) + 0.0012 * sin(a * 24), skull.z + cos(a) * r * S.z * 1.02 - slouch * f * f);
  };
  out.sheet(
    rows.length - 1,
    24,
    (_, s, j) => {
      const a = s * TAU, [h, g] = rows[j];
      return { p: place(h, g, a, 0.02), u: a * 0.095, v: h * 0.16 + j * 0.004, open: j === 5 ? 0.45 : 1 };
    },
    { slot: SLOT.hat, kind: KIND.knit, closed: true, weights: () => stuck(B.Head), strides: [[1, 1], [2, 2], [3, 4], [4, 6]] }
  );
  if (pom) {
    const g = new THREE.IcosahedronGeometry(0.036, 3), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(1 + 0.12 * sin(v.x * 260) * sin(v.y * 230 + 1) * sin(v.z * 250 + 2));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const at = place(1, 1.1, 0, 0.02);
    out.solid(g, SLOT.trim, KIND.fur, stuck(B.Head), { matrix: new THREE.Matrix4().makeTranslation(at.x, at.y + 0.018, at.z), levels: 2 });
  }
  return out.done();
}
export function beret(info) {
  const { skull, skullSize: S } = info,
    out = new Cloth();
  // A band hugging the head, then felt that slumps to one side and the back.
  const rows = [[0.13, 1.0], [0.16, 1.05], [0.27, 1.06], [0.4, 1.17], [0.53, 1.29], [0.68, 1.31], [0.82, 1.2], [0.94, 0.96], [1.02, 0.6], [1.05, 0.25], [1.055, 0.02]];
  out.sheet(
    rows.length - 1,
    24,
    (_, s, j) => {
      const a = s * TAU, [h, g] = rows[j],
        slump = smoothstep(j, 2, 5), side = sin(a), back = -cos(a);
      const r = g * (1 + 0.1 * slump * (0.6 * side + 0.5 * back)) + 0.02 * slump * sin(a * 4 + j * 0.8);
      return {
        p: new THREE.Vector3(skull.x + side * r * S.x + 0.012 * slump, skull.y + S.y * h - (0.026 * side + 0.02 * back) * slump * min(1, g) - 0.02 * back * (1 - slump) + 0.003 * sin(a * 5 + j), skull.z - back * r * S.z * 0.98 - 0.008 * slump),
        u: a * 0.1, v: j * 0.02, open: j < 2 ? 0.7 : 1,
      };
    },
    { slot: SLOT.hat, kind: KIND.wool, closed: true, weights: () => stuck(B.Head), strides: [[1, 1], [2, 2], [2, 4], [5, 6]] }
  );
  return out.done();
}
export function scarf(M, long) {
  const { neck, k, c } = M,
    out = new Cloth();
  // Two loose turns that cross at the front.
  out.sheet(
    52,
    9,
    (t, e) => {
      const a = t * TAU * 2 + 0.5, f = e * TAU,
        fold = 0.18 * sin(f * 2 + a * 1.5) + 0.12 * sin(f * 3 - a * 2);
      const outer = t * 0.011, r = 0.021 * (1 + fold) * (0.35 + 0.65 * smoothstep(sin(PI * t), 0, 0.16)),
        front = max(0, cos(a));
      const p = neckRing(M, a, neck.y + (0.012 - 0.022 * front + 0.018 * sin(a * 0.5 + 1)) * k, (0.03 + outer + 0.014 * front) * k);
      p.x += sin(a) * cos(f) * r * k;
      p.z += cos(a) * cos(f) * r * k;
      p.y += sin(f) * r * 1.65 * k;
      return { p, u: f * 0.03, v: a * 0.09, open: 0.6 + 0.4 * smoothstep(cos(f), -0.6, 0.4) };
    },
    { slot: SLOT.scarf, kind: KIND.knit, closed: true, weights: (p) => [[B.Neck, 0.4 + 0.3 * smoothstep(p.y, neck.y, neck.y + 0.05)], [B.Spine2, 0.4]], strides: [[1, 1], [2, 3], [4, 3], [13, 3]] }
  );
  const L = (long ? 0.46 : 0.24) * k,
    chest = drape(M.torso, 0.998, LOW);
  for (const [s, len] of long ? [[1, L], [-1, L * 0.82]] : [[1, L]])
    out.sheet(
      12,
      6,
      (t, e) => {
        const y = neck.y - 0.005 * k - t * len,
          v = y - c.y,
          x = s * (0.034 + 0.018 * t) * k + (e - 0.5) * (0.075 + 0.05 * t) * k;
        // Lie on the chest, thick enough to clear the coat.
        const a = atan2(x, 0.12), h = hypot(x, 0.12),
          r = v < 0 ? chest(a, v) : M.torso.at(a, min(HIGH, (atan2(v, h) + 0.12) * CAP)) * cos(min(1.2, v / CAP));
        const z = max(c.z + cos(a) * r, neck.c + neck.z * lerp(1, 0.6, t)) + (0.052 + 0.006 * sin(e * 14 + s) + 0.005 * sin(t * 9)) * k;
        return { p: new THREE.Vector3(x, y, z), u: e * 0.12, v: 3 + t * len, open: 0.85 + 0.15 * sin(e * 14 + s) };
      },
      { slot: SLOT.scarf, kind: KIND.knit, flip: true, weights: (p) => [[B.Spine2, 0.75], [B.Spine1, 0.6 * smoothstep(c.y - p.y, -0.15, 0.15)]], strides: [[1, 1], [3, 2], [6, 3], [12, 6]] }
    );
  return out.done();
}
export function glasses(info, dark) {
  const { eyes } = info,
    out = new Cloth(),
    k = info.rig.at.Head.y / 1.587;
  const rim = new THREE.TorusGeometry(0.0225, 0.0016, 6, 22).scale(1.12, 0.92, 1),
    stem = new THREE.BoxGeometry(0.002, 0.004, 0.1),
    glass = new THREE.CircleGeometry(0.0222, 18).scale(1.12, 0.92, 1);
  const z = eyes.z + 0.031 * k;
  for (const s of [-1, 1]) {
    const at = (x, y, w, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, w);
    out.solid(rim, SLOT.hard, KIND.hard, stuck(B.Head), { matrix: at(s * 0.0325, eyes.y - 0.003, z, s * 0.14), levels: 2 });
    out.solid(stem, SLOT.hard, KIND.hard, stuck(B.Head), { matrix: at(s * 0.0685, eyes.y + 0.004, z - 0.052, s * -0.1), levels: 2 });
    if (dark) out.solid(glass, SLOT.hard, KIND.hard, stuck(B.Head), { matrix: at(s * 0.0325, eyes.y - 0.003, z + 0.0005, s * 0.14), levels: 3 });
  }
  out.solid(new THREE.BoxGeometry(0.018, 0.002, 0.002), SLOT.hard, KIND.hard, stuck(B.Head), { matrix: new THREE.Matrix4().makeTranslation(0, eyes.y + 0.004, z), levels: 1 });
  return out.done();
}

// --- Bags -------------------------------------------------------------------
function pillow(w, h, d, soft, seed = 0) {
  // A box with slack, swollen sides.
  const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.sign(x) * Math.pow(abs(x), soft));
    const m = 1 + 0.025 * sin(v[1] * 6 + v[0] * 4 + seed);
    p.setXYZ(i, (v[0] * w * m) / 2, (v[1] * h) / 2, (v[2] * d * m) / 2);
  }
  g.computeVertexNormals();
  return g;
}
export function backpack(M) {
  const { c, k, torso } = M,
    out = new Cloth(),
    back = c.z - torso.at(PI, 0) - 0.026;
  const hang = () => [[B.Spine2, 0.7], [B.Spine1, 0.3]];
  const at = (x, y, z) => new THREE.Matrix4().makeRotationX(-0.06).setPosition(x, y, z);
  out.solid(pillow(0.3 * k, 0.43 * k, 0.17 * k, 0.45), SLOT.bag, KIND.canvas, hang, { matrix: at(0, c.y - 0.06 * k, back - 0.075 * k), levels: 3 });
  out.solid(pillow(0.23 * k, 0.2 * k, 0.07 * k, 0.45, 2), SLOT.bag, KIND.canvas, hang, { matrix: at(0, c.y - 0.14 * k, back - 0.165 * k), levels: 2 });
  out.solid(new THREE.TorusGeometry(0.03, 0.006, 6, 12, PI), SLOT.hard, KIND.canvas, hang, { matrix: at(0, c.y + 0.15 * k, back - 0.03 * k), levels: 1 });
  straps(out, M, hang);
  return out.done();
}
// Straps run over the shoulders on top of whatever is worn.
function straps(out, M, hang) {
  const { c, k, torso } = M;
  for (const s of [-1, 1])
    out.sheet(
      20,
      2,
      (t, e) => {
        // From the back, over the shoulder at 9 cm from the neck, to the ribs.
        const x = s * (0.108 + 0.026 * smoothstep(t, 0.5, 1)) * k + (e - 0.5) * 0.034 * k,
          f = lerp(PI * 0.96, -0.32, t);
        const dz = cos(f), up = max(-0.35, sin(f));
        const v = new THREE.Vector3(x, 0, 0);
        const a = atan2(x, dz * 0.16), el = atan2(up * 0.2, hypot(x, dz * 0.16));
        const r = el > 0 ? torso.at(a, min(HIGH, el * CAP)) : torso.at(a, up * 0.42 * k);
        v.set(sin(a) * r * (el > 0 ? cos(el) : 1), c.y + (el > 0 ? sin(el) * r : up * 0.42 * k), c.z + cos(a) * r * (el > 0 ? cos(el) : 1));
        const n = new THREE.Vector3(sin(a) * cos(el), sin(max(0, el)), cos(a) * cos(el)).normalize();
        v.addScaledVector(n, (0.03 + 0.006 * sin(PI * e)) * k);
        v.x = x;
        return { p: v, u: e * 0.04, v: t * 0.6 };
      },
      { slot: SLOT.hard, kind: KIND.canvas, flip: s < 0, weights: (p) => mixTwo(M.weights(p), hang(p)), strides: [[1, 1], [2, 2], [5, 2]], levels: 3 }
    );
}
function mixTwo(a, b) {
  const sum = new Map(), total = a.reduce((s, w) => s + w[1], 0);
  for (const [k, w] of a) sum.set(k, (sum.get(k) ?? 0) + (0.6 * w) / total);
  for (const [k, w] of b) sum.set(k, (sum.get(k) ?? 0) + 0.4 * w);
  return [...sum];
}
export function crossbody(M) {
  const { c, k, torso, at } = M,
    out = new Cloth(),
    hip = at.LThigh.y - c.y + 0.02;
  const side = 1.42, r = torso.at(side, hip) + 0.055;
  const place = new THREE.Matrix4().makeRotationY(side).setPosition(sin(side) * r, c.y + hip - 0.02, c.z + cos(side) * r);
  out.solid(pillow(0.25 * k, 0.19 * k, 0.085 * k, 0.42, 1), SLOT.bag, KIND.leather, stuck(B.Pelvis), { matrix: place, levels: 3 });
  out.solid(pillow(0.255 * k, 0.1 * k, 0.09 * k, 0.4, 3), SLOT.bag, KIND.leather, stuck(B.Pelvis), { matrix: place.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.05 * k, 0.004)), levels: 1 });
  // Strap from the left hip to the right shoulder, front and back.
  for (const f of [1, -1])
    out.sheet(
      20,
      2,
      (t, e) => {
        const a = f > 0 ? lerp(side, -0.62, t) : lerp(side, TAU - 2.5, t),
          v = lerp(hip + 0.06, 0.235, Math.pow(t, 0.92)) + (e - 0.5) * 0.024;
        const q = torso.at(a, v) + 0.034 * k;
        const el = max(0, v) / CAP;
        return { p: new THREE.Vector3(sin(a) * cos(el) * q, c.y + (v < 0 ? v : sin(el) * q), c.z + cos(a) * cos(el) * q), u: e * 0.025, v: t };
      },
      { slot: SLOT.bag, kind: KIND.leather, flip: f < 0, weights: (p) => M.weights(p), strides: [[1, 1], [2, 2]], levels: 2 }
    );
  return out.done();
}

// --- Carried ----------------------------------------------------------------
// Modelled about the grip, y up and z ahead of the person, on a joint of
// their own that the pose places each frame.
const held = stuck(PROP),
  pushed = stuck(PROP + 1);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d),
  tube = (a, b, r, n = 8) => {
    const A = new THREE.Vector3(...a), V = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, V.length(), n);
    return g.translate(0, V.length() / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V.normalize())).translate(A.x, A.y, A.z);
  };
export function phone() {
  const out = new Cloth();
  out.solid(pillow(0.074, 0.152, 0.009, 0.14), SLOT.hard, KIND.hard, held, { levels: 2 });
  out.solid(new THREE.PlaneGeometry(0.066, 0.142).rotateY(PI).translate(0, 0, -0.0049), SLOT.hard, KIND.screen, held, { levels: 2 });
  return out.done();
}
export function camera() {
  const out = new Cloth();
  out.solid(pillow(0.135, 0.095, 0.062, 0.3), SLOT.hard, KIND.leather, held, { levels: 2 });
  out.solid(new THREE.CylinderGeometry(0.036, 0.034, 0.075, 18).rotateX(PI / 2).translate(0, -0.006, 0.062), SLOT.hard, KIND.hard, held, { levels: 2 });
  out.solid(pillow(0.05, 0.035, 0.05, 0.4).translate(0, 0.055, 0), SLOT.hard, KIND.leather, held, { levels: 1 });
  return out.done();
}
export function cup() {
  const out = new Cloth();
  out.solid(new THREE.CylinderGeometry(0.041, 0.03, 0.115, 16), SLOT.trim, KIND.canvas, held, { levels: 2 });
  out.solid(new THREE.CylinderGeometry(0.036, 0.0435, 0.014, 16).translate(0, 0.063, 0), SLOT.hard, KIND.hard, held, { levels: 1 });
  return out.done();
}
export function umbrella() {
  const out = new Cloth(), ribs = 8, R = 0.54;
  out.sheet(
    10,
    32,
    (t, s) => {
      const a = s * TAU, scallop = abs(sin((a * ribs) / 2)),
        r = R * sin(t * 1.18) / sin(1.18) * (1 - 0.055 * t * t * scallop);
      return { p: new THREE.Vector3(sin(a) * r, 0.88 - 0.215 * (1 - cos(t * 1.32)) - 0.022 * scallop * t * (1 - t) * 4, cos(a) * r), u: s * 3, v: t * R, open: 0.92 };
    },
    { slot: SLOT.bag, kind: KIND.nylon, closed: true, weights: () => held, strides: [[1, 1], [2, 2], [5, 4], [10, 4]] }
  );
  out.solid(tube([0, -0.1, 0], [0, 0.925, 0], 0.0055), SLOT.hard, KIND.hard, held, { levels: 3 });
  out.solid(new THREE.CapsuleGeometry(0.0125, 0.09, 4, 8).translate(0, -0.06, 0), SLOT.hard, KIND.hard, held, { levels: 2 });
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU;
    out.solid(tube([0, 0.6, 0], [sin(a) * 0.33, 0.795, cos(a) * 0.33], 0.0016, 4), SLOT.hard, KIND.hard, held, { levels: 1 });
  }
  return out.done();
}
export function shopping() {
  const out = new Cloth(), g = box(0.27, 0.31, 0.11).translate(0, -0.36, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > -0.3) p.setZ(i, p.getZ(i) * 0.55);
  g.computeVertexNormals();
  out.solid(g, SLOT.trim, KIND.canvas, held, { levels: 4 });
  for (const s of [-1, 1]) out.solid(new THREE.TorusGeometry(0.062, 0.0028, 5, 14, PI).scale(1, 3.1, 1).translate(0, -0.205, s * 0.028), SLOT.hard, KIND.canvas, held, { levels: 1 });
  return out.done();
}
export function cane() {
  const out = new Cloth();
  out.solid(tube([0, -0.86, 0], [0, -0.01, 0], 0.0095), SLOT.hard, KIND.hard, held, { levels: 3 });
  out.solid(new THREE.CapsuleGeometry(0.0135, 0.1, 4, 8).rotateX(PI / 2).translate(0, 0, 0.012), SLOT.hard, KIND.leather, held, { levels: 2 });
  return out.done();
}
// Behind the hand: the handle at the grip, the case rolling on its two wheels.
export function suitcase() {
  const out = new Cloth();
  out.solid(pillow(0.38, 0.54, 0.235, 0.24), SLOT.bag, KIND.hard, pushed, { matrix: new THREE.Matrix4().makeTranslation(0, 0.33, 0), levels: 4 });
  for (let i = -3; i <= 3; i++) out.solid(box(0.012, 0.47, 0.012), SLOT.bag, KIND.hard, pushed, { matrix: new THREE.Matrix4().makeTranslation(i * 0.046, 0.33, 0.116), levels: 1 });
  for (const s of [-1, 1]) {
    out.solid(tube([s * 0.08, 0.55, -0.06], [s * 0.08, 0.98, -0.06], 0.006, 6), SLOT.hard, KIND.hard, pushed, { levels: 2 });
    out.solid(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 12).rotateZ(PI / 2).translate(s * 0.14, 0.03, -0.08), SLOT.hard, KIND.hard, pushed, { levels: 2 });
  }
  out.solid(new THREE.CapsuleGeometry(0.011, 0.15, 4, 8).rotateZ(PI / 2).translate(0, 0.985, -0.06), SLOT.hard, KIND.hard, pushed, { levels: 2 });
  return out.done();
}
export function stroller() {
  const out = new Cloth();
  const put = (g, slot, kind, levels = 2) => out.solid(g, slot, kind, pushed, { levels });
  // Origin on the ground under the axle line, handle 0.45 m behind it.
  for (const s of [-1, 1]) {
    for (const [z, r] of [[-0.24, 0.125], [0.38, 0.1]]) {
      put(new THREE.TorusGeometry(r - 0.016, 0.016, 8, 22).rotateY(PI / 2).translate(s * 0.25, r, z), SLOT.hard, KIND.leather, 3);
      put(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.03, 12).rotateZ(PI / 2).translate(s * 0.25, r, z), SLOT.hard, KIND.hard, 1);
      for (let i = 0; i < 6; i++) put(tube([s * 0.25, r, z], [s * 0.25, r + sin((i * PI) / 3) * r * 0.85, z + cos((i * PI) / 3) * r * 0.85], 0.004, 4), SLOT.hard, KIND.hard, 1);
    }
    put(tube([s * 0.235, 0.12, 0.38], [s * 0.235, 1.0, -0.42], 0.0115), SLOT.hard, KIND.hard, 3);
    put(tube([s * 0.235, 0.125, -0.24], [s * 0.235, 0.66, 0.02], 0.0105), SLOT.hard, KIND.hard, 3);
  }
  put(new THREE.CapsuleGeometry(0.016, 0.45, 4, 10).rotateZ(PI / 2).translate(0, 1.005, -0.425), SLOT.hard, KIND.leather, 3);
  // Seat, blanket and hood.
  out.sheet(
    14,
    8,
    (t, e) => {
      const x = (e - 0.5) * 0.4, y = [0.92, 0.5, 0.46, 0.2], z = [-0.2, 0.0, 0.27, 0.36];
      const i = min(2, floor(t * 3)), f = smoothstep(t * 3 - i, 0, 1);
      return { p: new THREE.Vector3(x, lerp(y[i], y[i + 1], f) + 0.05 * (2 * e - 1) ** 2, lerp(z[i], z[i + 1], f)), u: x, v: t };
    },
    { slot: SLOT.bag, kind: KIND.canvas, weights: () => pushed, strides: [[1, 1], [2, 2], [7, 4], [14, 8]] }
  );
  put(pillow(0.34, 0.2, 0.42, 0.55, 4).rotateX(0.35).translate(0, 0.575, 0.17), SLOT.scarf, KIND.knit, 3);
  out.sheet(
    10,
    12,
    (t, e) => {
      const a = lerp(-0.25, 1.85, t), b = (e - 0.5) * PI,
        ridge = 1 + 0.025 * abs(sin(t * PI * 4));
      return { p: new THREE.Vector3(sin(b) * 0.215 * ridge, 0.72 + cos(b) * sin(a) * 0.32 * ridge, -0.06 - cos(b) * cos(a) * 0.3 * ridge), u: e * 0.6, v: t * 0.6, open: 0.7 + 0.3 * abs(sin(t * PI * 4)) };
    },
    { slot: SLOT.bag, kind: KIND.canvas, flip: true, weights: () => pushed, strides: [[1, 1], [2, 2], [5, 4], [10, 6]] }
  );
  put(box(0.38, 0.02, 0.42).translate(0, 0.24, 0.04), SLOT.hard, KIND.canvas, 2);
  put(pillow(0.32, 0.15, 0.3, 0.5, 2).translate(0, 0.31, 0.03), SLOT.trim, KIND.canvas, 2);
  return out.done();
}
