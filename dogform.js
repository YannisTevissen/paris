import * as THREE from "./vendor/three.module.js";
import { blend, curve, ease, egg, gradient, limb, lines, loft, mirror, polygonise, simplify, slit } from "./sculpt.js";

// The body of a dog as one skin: muscle masses melted together, polygonised,
// thinned where the form is quiet, then weighted to the skeleton by its joints.
// Eyes, lids, claws, collar and hair tufts ride on the same bones.
export const BONES = ["pelvis", "loin", "chest", "neck1", "neck2", "head", "jaw", "earL1", "earL2", "earR1", "earR2", "tail1", "tail2", "tail3", "tail4"];
for (const leg of ["foreL", "foreR"]) for (const part of ["Blade", "Arm", "Shank", "Pastern", "Paw"]) BONES.push(leg + part);
for (const leg of ["hindL", "hindR"]) for (const part of ["Thigh", "Shank", "Pastern", "Paw"]) BONES.push(leg + part);
BONES.push("tag", "tongue", "lidL", "lidR");
export const bone = Object.fromEntries(BONES.map((n, i) => [n, i]));

const { lerp, clamp } = THREE.MathUtils;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

let seed = 1;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function paw(knuckle, toe, r, size) {
  const [kx, ky, kz] = knuckle,
    half = r * 0.72;
  const toes = [-1, -0.34, 0.34, 1].map((o) => {
    const middle = Math.abs(o) < 0.5,
      w = r * 0.4,
      tip = [kx + o * half * 1.08, w * 0.94, toe[2] - w - (middle ? 0 : r * 0.42)];
    return { tip, w, d: limb([kx + o * half * 0.72, ky * 0.92, lerp(kz, tip[2], 0.3)], tip, w * 1.02, w) };
  });
  const pad = egg([kx, r * 0.5, kz + 0.002 * size], [r * 0.82, r * 0.5, r * 0.75]);
  return {
    toes,
    d(x, y, z) {
      let d = pad(x, y, z);
      for (const t of toes) d = blend(d, t.d(x, y, z), 0.0055 * size);
      return d;
    },
  };
}

// Everything the skin is made of, plus the frames needed to place things on it.
function anatomy(b) {
  const size = b.height / 0.58,
    H = b.head,
    [hy, hz] = H.at,
    F = [0, -Math.sin(H.pitch), Math.cos(H.pitch)],
    U = [0, Math.cos(H.pitch), Math.sin(H.pitch)];
  const fromHead = (x, v, t) => [x, hy + U[1] * v + F[1] * t, hz + U[2] * v + F[2] * t];
  const trunk = loft(b.trunk, 2.25, 1.85, 0.56),
    skull = loft(H.skull, 2.5, 2.6, 0.52);
  const [ny, nz, nr, my, mz, mr] = b.neck,
    neckA = [0, ny, nz],
    neckB = [0, my, mz];
  const neck = limb(neckA, neckB, nr, mr, b.neckFlat);
  const dock = b.tail.at,
    set = b.tail.set,
    tailDir = [0, Math.sin(set), -Math.cos(set)];
  const croup = limb([0, dock[0] - 0.012 * size, dock[1] + 0.05 * size], add([0, dock[0], dock[1]], tailDir, 0.02 * size), b.tail.r[0] * 1.5, b.tail.r[0]);
  const [nv, nt, nrx, nry, nrt] = H.nose,
    nose = egg([0, nv, nt], [nrx, nry, nrt]),
    [ex, ev, et, er] = H.eye;
  const cheek = egg(H.cheek.slice(0, 3), H.cheek.slice(3)),
    flew = egg(H.flew.slice(0, 3), H.flew.slice(3)),
    brow = egg(H.brow.slice(0, 3), [H.brow[3] * 1.25, H.brow[3] * 0.8, H.brow[3]]),
    socket = egg([ex + er * 0.62, ev, et + er * 0.55], [er * 1.05, er * 0.95, er * 1.2]);
  const headForm = (x, y, z) => {
    const Y = y - hy,
      Z = z - hz,
      v = Y * U[1] + Z * U[2],
      t = Y * F[1] + Z * F[2];
    let d = skull(x, v, t);
    d = blend(d, cheek(x, v, t), 0.03 * size);
    d = blend(d, flew(x, v, t), 0.014 * size);
    d = blend(d, brow(x, v, t), 0.018 * size);
    if (H.roll) d = blend(d, limb([0, H.roll[0], H.roll[1]], [0.03, H.roll[0] - 0.016, H.roll[1] - 0.004], H.roll[2], H.roll[2] * 0.7)(x, v, t), 0.006);
    d = blend(d, nose(x, v, t), 0.005 * size);
    return -blend(-d, socket(x, v, t), 0.01 * size);
  };
  const body = (x, y, z) => {
    let d = blend(trunk(x, y, z), croup(x, y, z), 0.05 * size);
    if (z > nz - nr * 1.7) d = blend(d, neck(x, y, z), 0.07 * size);
    if (z > hz - 0.07) d = blend(d, headForm(x, y, z), 0.035 * size);
    return d;
  };

  const [sc, sh, el, ca, kn, to] = b.fore,
    fr = b.foreR,
    pawF = paw(kn, to, fr[5], size);
  const blade = limb(add(sc, [-0.004, -0.02, 0]), sh, fr[0] * 0.8, fr[0], 0.62),
    upper = limb(sh, el, fr[1], fr[2] * 1.02, 0.74),
    triceps = limb(add(mix(sc, el, 0.5), [0.006 * size, 0, -0.012 * size]), add(el, [0, 0.012 * size, -0.012 * size]), fr[1] * 0.9, fr[2] * 0.72, 0.62),
    shank = limb(el, ca, fr[2] * 0.98, fr[3] * 0.92, 0.88),
    muscle = limb(add(el, [0.002, 0, 0.006 * size]), mix(el, ca, 0.55), fr[2], fr[3], 0.95),
    wrist = egg(add(ca, [0, 0, -0.002]), [fr[3], fr[3] * 1.3, fr[3] * 1.12]),
    pastern = limb(ca, kn, fr[3] * 0.86, fr[4], 0.94);
  const foreLeg = (x, y, z) => {
    let d = blend(blade(x, y, z), upper(x, y, z), 0.05 * size);
    d = blend(d, triceps(x, y, z), 0.04 * size);
    if (y > el[1] + 0.09 * size) return d;
    let low = blend(shank(x, y, z), muscle(x, y, z), 0.02 * size);
    low = blend(low, wrist(x, y, z), 0.02 * size);
    low = blend(low, pastern(x, y, z), 0.016 * size);
    if (y < kn[1] * 2.6) low = blend(low, pawF.d(x, y, z), 0.014 * size);
    return blend(d, low, 0.035 * size);
  };

  const [hi, st, ho, hk, ht] = b.hind,
    rr = b.hindR,
    pawH = paw(hk, ht, rr[4], size);
  const heel = add(ho, [0, 0.012 * size, -0.012 * size]);
  const thigh = limb(hi, add(st, [0, 0.004, 0.004]), rr[0], rr[1], 0.6),
    ham = limb(add(hi, [0, 0.0, -0.045 * size]), add(mix(st, ho, 0.42), [0, 0, -0.004]), rr[0] * 0.7, rr[1] * 0.62, 0.55),
    gaskin = limb(st, ho, rr[1] * 0.84, rr[2] * 0.86, 0.8),
    achilles = limb(mix(st, ho, 0.45), heel, rr[1] * 0.42, rr[2] * 0.5, 0.75),
    hock = egg(add(ho, [0, 0, -0.003]), [rr[2] * 0.88, rr[2] * 1.25, rr[2] * 1.05]),
    cannon = limb(heel, hk, rr[3] * 0.96, rr[3], 0.92);
  const hindLeg = (x, y, z) => {
    let d = blend(thigh(x, y, z), ham(x, y, z), 0.05 * size);
    if (y > st[1] + 0.12 * size) return d;
    d = blend(d, gaskin(x, y, z), 0.03 * size);
    let low = blend(achilles(x, y, z), hock(x, y, z), 0.014 * size);
    low = blend(low, cannon(x, y, z), 0.014 * size);
    if (y < hk[1] * 2.6) low = blend(low, pawH.d(x, y, z), 0.014 * size);
    return blend(d, low, 0.02 * size);
  };

  const field = (x, y, z) => {
    let d = body(x, y, z);
    if (z > -0.06 * size && z < to[2] + 0.12) d = blend(d, foreLeg(x, y, z), lerp(0.012, 0.055, ease(y, el[1] - 0.02 * size, sh[1])) * size);
    if (z < 0.08 * size) d = blend(d, hindLeg(x, y, z), lerp(0.014, 0.07, ease(y, st[1] - 0.04 * size, hi[1])) * size);
    return d;
  };
  return { b, size, F, U, fromHead, body, foreLeg, hindLeg, headForm, field, neckA, neckB, tailDir, paws: [pawF, pawH] };
}

// Joint positions in the standing pose, left side for paired bones.
function skeleton(b, A) {
  const line = curve(b.trunk),
    spine = lerp(line(1, 0), line(0, 0), 0.74),
    hip = b.hind[0],
    blade = b.fore[0];
  const loinZ = lerp(hip[2], blade[2], 0.26),
    chestZ = lerp(hip[2], blade[2], 0.58);
  const at = {
    pelvis: [0, hip[1], hip[2]],
    loin: [0, spine, loinZ],
    chest: [0, spine, chestZ],
    neck1: mix(A.neckA, A.neckB, 0.12),
    neck2: mix(A.neckA, A.neckB, 0.56),
    head: A.fromHead(0, -0.004 * A.size, 0.004),
    jaw: A.fromHead(0, b.head.mouth[0] * 0.6, b.head.mouth[1] * 0.42),
  };
  const ear = b.ear.path;
  at.ear1 = A.fromHead(...ear[0]);
  at.ear2 = A.fromHead(...ear[2]);
  for (let i = 0; i < 4; i++) at["tail" + (i + 1)] = add([0, b.tail.at[0], b.tail.at[1]], A.tailDir, (b.tail.length * i) / 4);
  ["Blade", "Arm", "Shank", "Pastern", "Paw"].forEach((n, i) => (at["fore" + n] = b.fore[i]));
  ["Thigh", "Shank", "Pastern", "Paw"].forEach((n, i) => (at["hind" + n] = b.hind[i]));
  return at;
}

// Height of the lips along the muzzle, in the head's frame (dogcoat.js draws the same line).
function lips(b, t) {
  const [low, corner] = b.head.mouth,
    s = b.height / 0.58,
    k = clamp((t - corner) / (b.head.nose[1] - corner), 0, 1);
  return low + 0.005 * s * Math.sin(k * 2.6) - 0.012 * s * (1 - k) * (1 - k);
}

export function buildDog(b) {
  seed = 7;
  const A = anatomy(b),
    { size, F, U, fromHead, field } = A,
    at = skeleton(b, A),
    H = b.head;
  const half = 0.02 + Math.max(...b.trunk.map((k) => k[3])) + 0.012;
  const headZ = H.at[1] - 0.02,
    headY = H.at[0] - 0.09 * size,
    toeZ = b.fore[5][2];
  const step = Math.pow(size, 0.75);
  const xs = lines(0, Math.max(half, b.fore[2][0] + 0.055 * size), (x) => (x < 0.05 ? 0.0064 : 0.0095) * step),
    ys = lines(-0.012, headY + 0.17 * size + 0.05, (y) => (y < 0.045 * size ? 0.0062 : y > headY ? 0.0064 : 0.0125) * step),
    zs = lines(
      b.trunk[0][0] - 0.09,
      H.at[1] + H.skull[H.skull.length - 1][0] + 0.035,
      (z) => (z > headZ ? 0.0062 : z > b.fore[4][2] - 0.02 && z < toeZ + 0.01 ? 0.0085 : 0.0125) * step
    );
  const raw = polygonise(field, xs, ys, zs);
  // The face and the feet are what one looks at.
  const care = (x, y, z) => (z > headZ && y > headY ? 14 : y < 0.05 * size ? 5 : 1);
  const fine = simplify(raw, 2150, care),
    coarse = simplify(fine, 470, (x, y, z) => (z > headZ && y > headY ? 3 : 1));

  // Weights along a chain: each joint is a soft plane across the limb.
  const chain = (names, joints) => (p) => {
    let rest = 1;
    const w = [];
    joints.forEach(([j, dir, soft], i) => {
      const u = ease(dot(sub(p, j), dir), -soft, soft);
      w.push([names[i], rest * (1 - u)]);
      rest *= u;
    });
    w.push([names[joints.length], rest]);
    return w;
  };
  const along = (a, b, c) => unit(add(unit(sub(b, a)), unit(sub(c, b))));
  const rise = unit(sub(A.neckB, A.neckA));
  const spine = chain(
    ["pelvis", "loin", "chest", "neck1", "neck2", "head"],
    [
      [at.loin, [0, 0, 1], 0.075 * size],
      [at.chest, [0, 0, 1], 0.08 * size],
      [at.neck1, rise, 0.055 * size],
      [at.neck2, rise, 0.055 * size],
      [at.head, unit(add(rise, F, 1.1)), 0.026 * size],
    ]
  );
  const fore = chain(
    ["foreBlade", "foreArm", "foreShank", "forePastern", "forePaw"],
    [
      [at.foreArm, along(at.foreBlade, at.foreArm, at.foreShank), 0.05 * size],
      [at.foreShank, along(at.foreArm, at.foreShank, at.forePastern), 0.03 * size],
      [at.forePastern, along(at.foreShank, at.forePastern, at.forePaw), 0.017 * size],
      [at.forePaw, along(at.forePastern, at.forePaw, b.fore[5]), 0.012 * size],
    ]
  );
  const hind = chain(
    ["hindThigh", "hindShank", "hindPastern", "hindPaw"],
    [
      [at.hindShank, along(at.hindThigh, at.hindShank, at.hindPastern), 0.034 * size],
      [at.hindPastern, along(at.hindShank, at.hindPastern, at.hindPaw), 0.018 * size],
      [at.hindPaw, along(at.hindPastern, at.hindPaw, b.hind[4]), 0.012 * size],
    ]
  );
  // How much of a point belongs to a leg rather than to the trunk.
  const share = (p) => {
    const d = A.body(...p),
      m = 0.034 * size;
    const f = p[2] > -0.05 * size ? ease(d - A.foreLeg(...p), -m, m) : 0,
      h = p[2] < 0.06 * size ? ease(d - A.hindLeg(...p), -m, m) : 0;
    return f > h ? [1, f] : [2, h];
  };
  const jawLine = (p) => {
    const y = p[1] - H.at[0],
      z = p[2] - H.at[1];
    return [y * U[1] + z * U[2], y * F[1] + z * F[2]];
  };
  // Everything known about a place on the skin. x may be negative: the right side.
  function place(P, N, lip = 0) {
    const p = [Math.abs(P[0]), P[1], P[2]],
      side = P[0] < 0 ? "R" : "L",
      [v, t] = jawLine(p);
    const [kind, g] = share(p),
      w = new Map(),
      put = (n, k) => k > 0.004 && w.set(bone[n], (w.get(bone[n]) || 0) + k);
    let face = 0,
      nape = 0;
    for (const [n, k] of spine(p)) {
      if (n === "head") {
        face = k;
        const jaw = (lip ? lip < 0 : v < lips(b, t)) ? ease(t, H.mouth[1] - 0.004, H.mouth[1] + 0.026 * size) : 0;
        put("jaw", k * (1 - g) * jaw);
        put("head", k * (1 - g) * (1 - jaw));
      } else put(n, k * (1 - g));
      if (n === "neck1" || n === "neck2") nape += k;
    }
    if (g > 0.004) for (const [n, k] of (kind === 1 ? fore : hind)(p)) put(n.slice(0, 4) + side + n.slice(4), k * g);
    const q = {
      x: P[0],
      y: P[1],
      z: P[2],
      t,
      v,
      size,
      up: N[1],
      back: -N[2],
      face: face * (1 - g),
      nape: nape * (1 - g),
      limb: g > 0.5 ? kind : 0,
      hind: g > 0.5 && kind === 2,
      tail: 0,
      ear: 0,
    };
    return { q, w: [...w] };
  }

  const surfaceNormal = (P, out = [0, 0, 0]) => {
    gradient(field, Math.abs(P[0]), P[1], P[2], out);
    if (P[0] < 0) out[0] = -out[0];
    if (P[0] === 0) out[0] = 0;
    return unit(out);
  };
  // Light reaching the skin: the open distance along the normal.
  const open = (P, N) => {
    let s = 0;
    for (const h of [0.02, 0.05, 0.1]) {
      const d = field(Math.abs(P[0] + N[0] * h * size), P[1] + N[1] * h * size, P[2] + N[2] * h * size);
      s += clamp(d / (h * size), 0, 1) / 3;
    }
    return 0.34 + 0.66 * Math.pow(s, 0.8) - 0.12 * ease(-N[1], 0, 1) * ease(P[1], 0.05, 0.25);
  };

  // Metres of coat across and along the lie of the hair, per part of the body.
  function lie(q, P, wrap) {
    if (q.limb) {
      const j = q.limb === 1 ? b.fore : b.hind;
      let i = 0;
      while (i < j.length - 3 && P[1] < j[i + 1][1]) i++;
      const k = clamp((P[1] - j[i][1]) / (j[i + 1][1] - j[i][1] || 1), 0, 1),
        c = mix(j[i], j[i + 1], k);
      return [Math.atan2(Math.abs(P[0]) - c[0], P[2] - c[2]) * 0.035 * size, P[1]];
    }
    if (q.face > 0.5) return [Math.atan2(P[0], q.v) * 0.045 * size, q.t];
    const s = b.trunk[5],
      c = q.nape > 0.5 ? lerp(A.neckA[1], A.neckB[1], clamp((P[2] - A.neckA[2]) / (A.neckB[2] - A.neckA[2]), 0, 1)) : (s[1] + s[2]) / 2;
    return [Math.atan2(P[0], P[1] - c) * 0.1 * size, P[2]];
  }
  const partOf = (q) => (q.limb ? q.limb + (q.x < 0 ? 2 : 0) : q.face > 0.5 ? 5 : q.nape > 0.5 ? 6 : 0);

  function skinOf({ pos, tri, tag, rim }, detail) {
    const S = sheet(),
      n = pos.length / 3,
      info = [];
    for (let i = 0; i < n; i++) {
      const P = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]],
        N = surfaceNormal(P),
        { q, w } = place(P, N, detail ? tag[i] : 1);
      info.push({ P, N, q, w, ao: open(P, N) });
    }
    relax(info, tri, detail ? 2 : 1);
    // Each triangle takes the lie of one body part; its corners are shared with
    // neighbours of the same part, so partings only fall in the noise of the coat.
    const known = new Map();
    for (let i = 0; i < tri.length; i += 3) {
      const c = [tri[i], tri[i + 1], tri[i + 2]],
        parts = c.map((v) => partOf(info[v].q)),
        part = parts[1] === parts[2] ? parts[1] : parts[0],
        lead = info[c[parts.indexOf(part)]].q;
      const uv = c.map((v) => lie({ ...info[v].q, limb: lead.limb, face: lead.face, nape: lead.nape }, info[v].P)),
        turn = 2 * Math.PI * (lead.limb ? 0.035 : lead.face > 0.5 ? 0.045 : 0.1) * size;
      const high = Math.max(uv[0][0], uv[1][0], uv[2][0]);
      const ids = c.map((v, e) => {
        const wrap = high - uv[e][0] > turn / 2 ? 1 : 0,
          key = v * 16 + part * 2 + wrap;
        let id = known.get(key);
        if (id === undefined) {
          const { P, N, q, w, ao } = info[v],
            [a, c2] = b.marks(q);
          id = S.point(P, N, [uv[e][0] + wrap * turn, uv[e][1]], [a, c2, 1, ao], [0, 0, 0, 0], w);
          known.set(key, id);
        }
        return id;
      });
      S.tri.push(...ids);
    }
    if (rim) gums(rim, info, S);
    return S;
  }
  // Palate and floor of the mouth, from each lip in to the middle.
  function gums(rim, info, S) {
    for (const [a, b2] of rim)
      for (const k of [0, 1]) {
        const N = unit([0, k ? U[1] : -U[1], k ? U[2] : -U[2]]),
          ids = [a[k], b2[k]].flatMap((v) => {
            const { P, w } = info[v],
              deep = add([P[0] * 0.05, P[1], P[2]], F, -0.012 * size);
            return [
              S.point(P, N, [0, 0], [0, 0, 0, 0.7], [0.03, 0.012, 0.011, 0.55], w),
              S.point(add(deep, N, -0.006 * size), N, [0, 0], [0, 0, 0, 0.5], [0.16, 0.04, 0.036, 0.6], w),
            ];
          });
        S.tri.push(...(k ? [ids[0], ids[2], ids[1], ids[2], ids[3], ids[1]] : [ids[0], ids[1], ids[2], ids[2], ids[1], ids[3]]));
      }
  }

  const mouth = slit(
    fine,
    (x, y, z) => {
      const [v, t] = jawLine([x, y, z]);
      return v - lips(b, t);
    },
    (x, y, z) => z > headZ && jawLine([x, y, z])[1] > H.mouth[1]
  );
  const near = skinOf(mirror(mouth), true),
    far = skinOf(mirror(coarse), false);
  const kit = { A, b, at, place, surfaceNormal, field, open };
  tail(kit, near, 13, 8);
  tail(kit, far, 5, 4);
  ears(kit, near, 9, 6);
  ears(kit, far, 3, 2);
  const lids = eyes(kit, near),
    tongueAt = tongue(kit, near);
  claws(kit, near);
  const collarAt = collar(kit, near, 22);
  collar(kit, far, 7);
  glint(kit, far);
  const tufts = hair(kit, mirror(fine));

  const joints = BONES.map((n) => {
    if (n === "tag") return collarAt.tag;
    if (n === "tongue") return tongueAt;
    if (n === "lidL") return lids;
    if (n === "lidR") return [-lids[0], lids[1], lids[2]];
    const m = /^(fore|hind|ear)([LR])(.*)$/.exec(n);
    if (!m) return at[n];
    const p = at[m[1] + m[3]];
    return m[2] === "R" ? [-p[0], p[1], p[2]] : p;
  });
  return { b, size, near: near.geometry(), far: far.geometry(), tufts, joints, ring: collarAt.ring, nose: fromHead(0, H.nose[0], H.nose[1] + H.nose[4]) };
}

// Two passes of neighbourly averaging: joints bend, they do not fold.
function relax(info, tri, passes) {
  const near = info.map(() => new Set());
  for (let i = 0; i < tri.length; i += 3)
    for (let e = 0; e < 3; e++) {
      near[tri[i + e]].add(tri[i + ((e + 1) % 3)]);
      near[tri[i + e]].add(tri[i + ((e + 2) % 3)]);
    }
  for (let k = 0; k < passes; k++) {
    const next = info.map((v, i) => {
      const sum = new Map(v.w);
      for (const o of near[i]) for (const [j, w] of info[o].w) sum.set(j, (sum.get(j) || 0) + w / near[i].size);
      return [...sum];
    });
    info.forEach((v, i) => (v.w = next[i]));
  }
}

// Growing vertex buffers with the four strongest bones per vertex.
function sheet() {
  const pos = [],
    nor = [],
    uv = [],
    coat = [],
    trim = [],
    bones = [],
    weights = [],
    root = [],
    tri = [];
  return {
    tri,
    point(p, n, t, c, r, w, from = p) {
      pos.push(...p);
      nor.push(...n);
      uv.push(...t);
      coat.push(...c);
      trim.push(...r);
      root.push(...from);
      const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4),
        sum = top.reduce((s, e) => s + e[1], 0) || 1;
      for (let i = 0; i < 4; i++) {
        bones.push(top[i]?.[0] ?? 0);
        weights.push((top[i]?.[1] ?? 0) / sum);
      }
      return pos.length / 3 - 1;
    },
    grid(rows, cols, make, { flip = false, closed = false } = {}) {
      const id = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) id.push(make(j, i));
      for (let j = 0; j < rows - 1; j++)
        for (let i = 0; i < cols - (closed ? 0 : 1); i++) {
          const a = id[j * cols + i],
            b = id[j * cols + ((i + 1) % cols)],
            c = id[(j + 1) * cols + i],
            d = id[(j + 1) * cols + ((i + 1) % cols)];
          tri.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
        }
      return id;
    },
    geometry(withRoot) {
      const g = new THREE.BufferGeometry(),
        set = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
      set("position", pos, 3);
      set("normal", nor, 3);
      set("uv", uv, 2);
      set("coat", coat, 4);
      if (withRoot) set("root", root, 3);
      else set("trim", trim, 4);
      g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(bones, 4));
      set("skinWeight", weights, 4);
      g.setIndex(tri);
      return g;
    },
  };
}

function tail({ A, b, at }, S, rows, cols) {
  const { length, r } = b.tail,
    D = A.tailDir,
    base = at.tail1,
    side = [1, 0, 0],
    up = cross(D, side);
  const radius = curve(r.map((v, i) => [i / (r.length - 1), v]));
  S.grid(
    rows + 1,
    cols,
    (j, i) => {
      const s = j === rows ? 1 : j / rows,
        a = (i / cols) * Math.PI * 2,
        k = j === rows ? 0.0001 : radius(0, s) * (s > 0.88 ? Math.sqrt(Math.max(0.02, (1 - s) / 0.12)) : 1);
      const n = add([Math.cos(a), 0, 0], up, Math.sin(a)),
        p = add(add(base, D, s * length), n, k),
        tilt = unit(add(n, D, j === rows ? 1 : 0.12)),
        f = s * 4,
        w = [];
      // Bones hand over half way between joints; the root still follows the croup.
      for (let e = 0; e < 4; e++) {
        const u = Math.max(0, 1 - Math.abs(f - e - 0.5)) + (e === 3 ? Math.max(0, f - 3.5) : 0);
        if (u > 0) w.push([bone["tail" + (e + 1)], u]);
      }
      if (s < 0.12) w.push([bone.pelvis, 1.6 * (1 - s / 0.12)]);
      const q = { x: p[0], y: p[1], z: p[2], t: 0, v: 0, size: A.size, up: tilt[1], back: 0, face: 0, nape: 0, limb: 0, tail: s + 0.001, ear: 0 },
        [m, m2] = b.marks(q);
      return S.point(p, tilt, [a * 0.03 * A.size, -s * length], [m, m2, 1, 0.92 - 0.2 * Math.max(0, -tilt[1])], [0, 0, 0, 0], w);
    },
    { closed: true, flip: true }
  );
}

// A leaf of skin with a curved section: fur outside, bare and pink inside.
function earLeaf(b, keys, s, u) {
  const f = s * (keys.length - 1),
    i = Math.min(keys.length - 2, Math.floor(f)),
    k = f - i;
  const P = (n) => keys[clamp(n, 0, keys.length - 1)];
  const c = [0, 1, 2].map((d) => {
    const [a, p, q, z] = [P(i - 1)[d], P(i)[d], P(i + 1)[d], P(i + 2)[d]];
    return p + 0.5 * k * (q - a + k * (2 * a - 5 * p + 4 * q - z + k * (3 * (p - q) + z - a)));
  });
  const h = Math.max(0.0008, lerp(b.ear.half[i], b.ear.half[i + 1], k * k * (3 - 2 * k)));
  return { c, h };
}
function ears({ A, b, at }, S, rows, cols) {
  const { path, side, cup } = b.ear,
    size = A.size,
    thick = 0.0032 * size;
  const point = (s, u) => {
    const { c, h } = earLeaf(b, path, s),
      d = unit(sub(earLeaf(b, path, Math.min(1, s + 0.04)).c, earLeaf(b, path, Math.max(0, s - 0.04)).c)),
      w = unit(add(side, d, -dot(side, d))),
      n = cross(d, w);
    return { p: add(add(c, w, u * h), n, cup * (u * u - 0.4) * Math.sin(Math.PI * Math.min(1, s * 0.8 + 0.2))), n };
  };
  for (const right of [1, -1])
    for (const face of [1, -1]) {
      S.grid(
        rows,
        cols + 1,
        (j, i) => {
          const s = j / (rows - 1),
            u = (i / cols) * 2 - 1,
            e = 0.02;
          const { p, n } = point(s, u),
            pu = sub(point(s, u + e).p, point(s, u - e).p),
            ps = sub(point(Math.min(1, s + e), u).p, point(Math.max(0, s - e), u).p);
          let m = unit(cross(ps, pu));
          if (dot(m, n) < 0) m = m.map((v) => -v);
          const rim = (1 - u * u) * (s > 0.97 ? 0.1 : 1);
          const local = add(p, m, face * thick * rim),
            P = A.fromHead(...local),
            // Lean the outer normals over the rim so the edge catches light like a rolled lip.
            nl = unit(
              add(
                m.map((v) => v * face),
                pu,
                u * u * u * 14
              )
            ),
            N = unit([nl[0], A.U[1] * nl[1] + A.F[1] * nl[2], A.U[2] * nl[1] + A.F[2] * nl[2]]);
          const inside = face < 0 ? ease(1 - Math.abs(u), 0.02, 0.4) * ease(s, 0.02, 0.2) * (1 - 0.7 * ease(s, 0.7, 1)) : 0;
          const L = right > 0 ? "L" : "R",
            bend = ease(s, 0.25, 0.6),
            foot = 1 - ease(s, 0, 0.2);
          const w = [
            [bone.head, foot],
            [bone["ear" + L + 1], (1 - foot) * (1 - bend)],
            [bone["ear" + L + 2], (1 - foot) * bend],
          ];
          const q = { x: P[0], y: P[1], z: P[2], t: local[2], v: local[1], size, up: N[1], back: 0, face: 1, nape: 0, limb: 0, tail: 0, ear: 1 },
            [a, c] = b.marks(q);
          return S.point(
            [P[0] * right, P[1], P[2]],
            [N[0] * right, N[1], N[2]],
            [u * 0.03 * size, s * 0.1 * size],
            [a, c, 1 - inside, 0.95 - 0.35 * inside],
            [0.44, 0.24, 0.2, inside * 0.3],
            w
          );
        },
        { flip: face > 0 === right > 0 }
      );
    }
}

// Wet dark eyes under almond lids.
function eyes({ A, b, field }, S) {
  const [ex, ev, et, r] = b.head.eye,
    size = A.size;
  const look = unit([0.62, 0.06, 0.78]);
  // March out of the head along the gaze to find where the lids lie.
  const start = [ex, ev, et];
  let d = -0.03;
  const at = (k) => A.fromHead(...add(start, look, k));
  while (d < 0.05 && field(...at(d)) < 0) d += 0.0008;
  const centre = add(start, look, d - r * 0.52),
    X = unit(cross([0, 1, 0], look)),
    Y = cross(look, X);
  const turn = (n) => [n[0], A.U[1] * n[1] + A.F[1] * n[2], A.U[2] * n[1] + A.F[2] * n[2]];
  const w = [[bone.head, 1]],
    almond = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a),
        x = c * (0.98 + 0.2 * Math.max(0, -c) ** 6 + 0.12 * Math.max(0, c) ** 6),
        y = s * (s > 0 ? 0.6 : 0.68);
      return { c, s, a: Math.atan2(y, x), open: Math.hypot(x, y) };
    });
  const dir = (a, c) =>
    unit(
      add(
        add(
          look.map((v) => v * Math.cos(c)),
          X,
          Math.cos(a) * Math.sin(c)
        ),
        Y,
        Math.sin(a) * Math.sin(c)
      )
    );
  let skin = almond.map(({ a, open }) => {
    let k = r * 0.5;
    while (k < r * 1.9 && field(...A.fromHead(...add(centre, dir(a, open + 0.5), k))) < 0) k += 0.0005;
    return k;
  });
  for (let e = 0; e < 2; e++) skin = skin.map((k, i) => Math.min(k, (skin[(i + 15) % 16] + 2 * k + skin[(i + 1) % 16]) / 4));
  for (const m of [1, -1]) {
    const put = (p, n, colour, gloss) => {
      const P = A.fromHead(...p),
        N = turn(n);
      return S.point([P[0] * m, P[1], P[2]], [N[0] * m, N[1], N[2]], [0, 0], [0, 0, 0, 1], [...colour, gloss], w);
    };
    const rings = [
      [0.02, [0.003, 0.002, 0.002]],
      [0.42, [0.003, 0.002, 0.002]],
      [0.5, [0.045, 0.017, 0.006]],
      [0.86, [0.032, 0.012, 0.005]],
      [1, [0.006, 0.004, 0.003]],
      [1.35, [0.05, 0.03, 0.024]],
    ];
    S.grid(
      rings.length,
      12,
      (j, i) => {
        const n = dir((i / 12) * Math.PI * 2, rings[j][0]);
        return put(add(centre, n, r), n, rings[j][1], 0.94);
      },
      { closed: true, flip: m > 0 }
    );
    // Lids: from the wet rim on the eyeball out to the skin of the face.
    S.grid(
      3,
      16,
      (j, i) => {
        const { c, s, a, open } = almond[i],
          inner = dir(a, open),
          away = add(
            X.map((v) => v * c),
            Y,
            s
          );
        if (j === 0) return put(add(centre, inner, r * 1.012), inner, [0.018, 0.012, 0.01], 0.6);
        if (j === 1) return put(add(add(centre, inner, r * 1.09), away, r * 0.09), unit(add(inner, away, 0.4)), [0.02, 0.013, 0.01], 0.32);
        const out = dir(a, open + 0.5);
        return put(add(centre, out, skin[i] - 0.001 * size), out, [0.03, 0.02, 0.015], 0.18);
      },
      { closed: true, flip: m > 0 }
    );
    // The upper lid waits under the brow and swings down over the eyeball to blink.
    const lid = [[bone[m > 0 ? "lidL" : "lidR"], 1]],
      dark = b.lid;
    S.grid(
      4,
      7,
      (j, i) => {
        const a = (i / 6 - 0.5) * 2.5,
          c = 1.12 + (j / 3) * 1.15,
          n = unit(
            add(
              add(
                X.map((v) => v * Math.sin(a)),
                Y,
                Math.cos(a) * Math.sin(c)
              ),
              look,
              Math.cos(a) * Math.cos(c)
            )
          ),
          P = A.fromHead(...add(centre, n, r * 1.035)),
          N = turn(n);
        return S.point([P[0] * m, P[1], P[2]], [N[0] * m, N[1], N[2]], [0, 0], [0, 0, 0, 0.8], [...dark, 0.2], lid);
      },
      { flip: m > 0 }
    );
  }
  return A.fromHead(...centre);
}

// Inside the muzzle until the dog pants; then it slides out over the lower lip.
function tongue({ A, b, field }, S) {
  const H = b.head,
    v = lips(b, H.nose[1]) - 0.001,
    wide = H.skull[H.skull.length - 4][3] * 0.66,
    size = A.size;
  let end = H.mouth[1];
  while (field(...A.fromHead(0, v, end)) < 0) end += 0.001;
  // Distance out of the mouth, height, half width.
  const keys = curve([
    [0, -0.05 * size, 0.001, wide * 0.9],
    [0.4, -0.01 * size, 0.001, wide],
    [0.58, 0.006 * size, -0.001 * size, wide],
    [0.8, 0.013 * size, -0.017 * size, wide * 0.95],
    [0.94, 0.012 * size, -0.034 * size, wide * 0.7],
    [1, 0.011 * size, -0.04 * size, wide * 0.2],
  ]);
  for (const side of [1, -1])
    S.grid(
      9,
      5,
      (j, i) => {
        const s = j / 8,
          u = i / 2 - 1,
          e = 0.02,
          dt = keys(0, s + e) - keys(0, s - e),
          dv = keys(1, s + e) - keys(1, s - e),
          n = unit([0, dt, -dv]).map((c) => c * side),
          edge = 1 - u * u,
          // A groove down the middle, thin edges.
          p = [
            u * keys(2, s),
            v + keys(1, s) + n[1] * 0.0022 * edge - 0.0012 * (1 - Math.abs(u)) * side,
            end - 0.012 * size + keys(0, s) + n[2] * 0.0022 * edge,
          ],
          P = A.fromHead(...p),
          N = unit([u * 0.5, A.U[1] * n[1] + A.F[1] * n[2], A.U[2] * n[1] + A.F[2] * n[2]]);
        return S.point(P, N, [0, 0], [0, 0, 0, 0.9], [0.42, 0.115, 0.105, 0.62], [[bone.tongue, 1]]);
      },
      { flip: side > 0 }
    );
  // Canines, just behind the lips: the upper pair on the skull, the lower on the jaw.
  for (const [m, up] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    const t = end - (up > 0 ? 0.02 : 0.014) * size,
      x = wide * 1.02,
      w = [[up > 0 ? bone.head : bone.jaw, 1]],
      put = (dx, dv, dt, n) => {
        const P = A.fromHead(x + dx, v + dv * up, t + dt);
        return S.point([P[0] * m, P[1], P[2]], unit([n[0] * m, n[1], n[2]]), [0, 0], [0, 0, 0, 1], [0.72, 0.66, 0.55, 0.7], w);
      },
      r = 0.0032 * size,
      ids = [put(r, 0.004, 0, [1, 0, 0]), put(0, 0.004, r, [0, 0, 1]), put(-r, 0.004, 0, [-1, 0, 0]), put(0, 0.004, -r, [0, 0, -1])],
      tip = put(0, -0.0115 * size, 0.001, [0.5, -up, 0.5]);
    for (let i = 0; i < 4; i++) S.tri.push(...(m * up > 0 ? [ids[i], ids[(i + 1) % 4], tip] : [ids[(i + 1) % 4], ids[i], tip]));
  }
  return A.fromHead(0, v, end - 0.05 * size);
}
// At a distance a dog's eyes are two dark points and a nose.
function glint({ A, b, field }, S) {
  const [ex, ev, et, r] = b.head.eye,
    look = unit([0.62, 0.06, 0.78]);
  let d = -0.02;
  while (d < 0.05 && field(...A.fromHead(...add([ex, ev, et], look, d))) < 0.002) d += 0.001;
  for (const m of [1, -1]) {
    const ids = [
      [1, 0],
      [0, 0.8],
      [-1, 0],
      [0, -0.8],
    ].map(([u, v]) => {
      const P = A.fromHead(...add([ex + u * r * 0.8, ev + v * r, et - u * r * 0.6], look, d));
      return S.point([P[0] * m, P[1], P[2]], [look[0] * m, 0.1, look[2]], [0, 0], [0, 0, 0, 1], [0.012, 0.008, 0.006, 0.9], [[bone.head, 1]]);
    });
    S.tri.push(...(m > 0 ? [ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]] : [ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]]));
  }
}

function claws({ A }, S) {
  A.paws.forEach((paw, k) => {
    for (const { tip, w } of paw.toes)
      for (const m of [1, -1]) {
        const base = add(tip, [0, w * 0.35, w * 0.62]),
          end = add(tip, [0, -w * 0.62, w * 1.55]),
          weight = [[bone[(k ? "hind" : "fore") + (m > 0 ? "L" : "R") + "Paw"], 1]];
        const ids = [];
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.785,
            n = [Math.cos(a), Math.sin(a), 0];
          ids.push(
            S.point(
              [(base[0] + n[0] * w * 0.3) * m, base[1] + n[1] * w * 0.36, base[2]],
              [n[0] * m, n[1], 0.3],
              [0, 0],
              [0, 0, 0, 0.85],
              [0.03, 0.024, 0.02, 0.45],
              weight
            )
          );
        }
        const point = S.point([end[0] * m, Math.max(0.001, end[1]), end[2]], [0, 0.4, 0.9], [0, 0], [0, 0, 0, 0.8], [0.05, 0.04, 0.034, 0.45], weight);
        for (let i = 0; i < 4; i++) S.tri.push(...(m > 0 ? [ids[i], ids[(i + 1) % 4], point] : [ids[(i + 1) % 4], ids[i], point]));
      }
  });
}

// A leather band drawn around the neck where it lies, with a ring and a tag.
function collar({ A, b, place }, S, n) {
  const c = mix(A.neckA, A.neckB, b.collarAt ?? 0.5),
    D = unit(sub(A.neckB, A.neckA)),
    X = [1, 0, 0],
    Y = cross(D, X),
    size = A.size,
    wide = 0.0115 * Math.sqrt(size),
    fluff = b.hair({ face: 0, limb: 0, nape: 1, up: 0, x: 0, y: c[1], z: c[2], back: 0, tail: 0, ear: 0, size, t: 0, v: 0 });
  const reach = (o, dir) => {
    let k = 0.02;
    while (k < 0.2 && A.field(Math.abs(o[0] + dir[0] * k), o[1] + dir[1] * k, o[2] + dir[2] * k) < 0) k += 0.001;
    return k;
  };
  const round = (i) => ((i % n) / n) * Math.PI * 2,
    ray = (a) =>
      add(
        X.map((v) => v * Math.cos(a)),
        Y,
        Math.sin(a)
      );
  // Leather is stiff: it spans the hollows between muscles.
  let fit = Array.from({ length: n }, (_, i) => Math.max(...[-1, 0, 1].map((s) => reach(add(c, D, s * wide), ray(round(i))))));
  for (let e = 0; e < 3; e++) fit = fit.map((k, i) => Math.max(k, (fit[(i + n - 1) % n] + fit[(i + 1) % n]) / 2));
  const lift = 0.004 + fluff * 0.16,
    leather = b.collar;
  // It turns nearly as one piece, so it does not crumple when the neck folds under it.
  const held = [bone.chest, bone.neck1, bone.neck2],
    share = (p, dir) => {
      const w = place(p, dir).w,
        of = held.map((h) => w.reduce((sum, [n, k]) => sum + (n === h ? k : 0), 1e-4)),
        all = of.reduce((x, y) => x + y);
      return of.map((k) => k / all);
    },
    shares = Array.from({ length: n }, (_, i) => share(add(c, ray(round(i)), fit[i]), ray(round(i)))),
    mean = held.map((_, h) => shares.reduce((sum, w) => sum + w[h] / n, 0)),
    grip = (i) => held.map((h, e) => [h, 0.3 * shares[i % n][e] + 0.7 * mean[e]]);
  const profile = [
    [-1, -0.004, -0.5],
    [-1, lift, -0.3],
    [1, lift, 0.3],
    [1, -0.004, 0.5],
  ];
  S.grid(
    4,
    n,
    (j, i) => {
      const dir = ray(round(i)),
        [s, up, lean] = profile[j],
        p = add(add(c, D, s * wide), dir, fit[i] + up);
      return S.point(p, unit(add(dir, D, lean)), [0, 0], [0, 0, 0, 0.9], [...leather, 0.42], grip(i));
    },
    { closed: true }
  );
  // Y points up and back along the neck's crest or to the throat.
  const crest = Y[1] > 0 ? Y : Y.map((v) => -v),
    throat = crest.map((v) => -v);
  const ring = add(c, crest, reach(c, crest) + lift + 0.004),
    tag = add(c, throat, reach(c, throat) + lift + 0.002);
  if (n > 10) {
    const steel = [0.62, 0.6, 0.56];
    const w = held.map((h, e) => [h, mean[e]]);
    S.grid(
      9,
      5,
      (j, i) => {
        const a = (j / 8) * Math.PI * 2,
          e = (i / 5) * Math.PI * 2,
          r = 0.0085,
          m = add(
            X.map((v) => v * Math.cos(a)),
            crest,
            Math.sin(a)
          ),
          nn = add(
            m.map((v) => v * Math.cos(e)),
            D,
            Math.sin(e)
          );
        return S.point(add(add(ring, m, r), nn, 0.0016), nn, [0, 0], [0, 0, 0, 1], [...steel, 1.7], w);
      },
      { closed: true }
    );
    // The tag hangs from the throat on its own bone.
    const r = 0.0125 * Math.sqrt(size),
      m = add(tag, [0, -r * 1.2, 0.002]);
    for (const s of [1, -1]) {
      const hub = S.point(add(m, [0, 0, s * 0.0008]), [0, 0, s], [0, 0], [0, 0, 0, 1], [0.7, 0.55, 0.26, 1.72], [[bone.tag, 1]]),
        rim = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        rim.push(
          S.point(
            add(m, [Math.cos(a) * r, Math.sin(a) * r, s * 0.0006]),
            unit([Math.cos(a) * 0.5, Math.sin(a) * 0.5, s]),
            [0, 0],
            [0, 0, 0, 1],
            [0.7, 0.55, 0.26, 1.72],
            [[bone.tag, 1]]
          )
        );
      }
      for (let i = 0; i < 12; i++) S.tri.push(...(s > 0 ? [hub, rim[i], rim[(i + 1) % 12]] : [hub, rim[(i + 1) % 12], rim[i]]));
    }
  }
  return { ring, tag };
}

// Loose hair: tufts rooted all over a long coat, longest where it feathers.
// Each keeps the normal of the skin under it, so the coat is lit as one mass.
function hair({ A, b, at, place, surfaceNormal, open }, { pos, tri }) {
  const size = A.size,
    S = sheet(),
    spots = [];
  let total = 0;
  const P = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  for (let i = 0; i < tri.length; i += 3) {
    const [p, q, r] = [P(tri[i]), P(tri[i + 1]), P(tri[i + 2])],
      n = cross(sub(q, p), sub(r, p)),
      area = Math.hypot(...n) / 2,
      c = add(
        add(
          p.map((v) => v / 3),
          q,
          1 / 3
        ),
        r,
        1 / 3
      ),
      { q: spot } = place(c, unit(n)),
      long = b.hair(spot);
    if (long < 0.008) continue;
    // Same cover everywhere: long tufts hide more skin than short ones.
    total += area / Math.pow(long, 1.25);
    spots.push([total, p, q, r]);
  }
  if (!spots.length) return null;
  const tuft = (root, n, q, w, long, flow, ao, lit = n) => {
    const f = unit(add(flow, n, -dot(flow, n))),
      lift = 0.3 + 0.35 * rand(),
      yaw = (rand() - 0.5) * (0.5 + 0.4 * b.coat.wave),
      side0 = cross(n, f),
      d = unit(
        add(
          add(
            f.map((v) => v * Math.cos(yaw)),
            side0,
            Math.sin(yaw)
          ),
          n,
          lift
        )
      ),
      roll = (rand() - 0.5) * 1.5,
      s = unit(
        add(
          cross(n, d).map((v) => v * Math.cos(roll)),
          n,
          Math.sin(roll)
        )
      ),
      wide = Math.min(0.022 * size, long * 0.4) * (0.8 + 0.5 * rand()),
      cell = Math.floor(rand() * 4) / 4,
      [m, m2] = b.marks(q),
      base = add(root, n, -0.002 * size),
      ids = [];
    for (let j = 0; j <= 2; j++) {
      const k = j / 2,
        // Hair leaves with the lie of the coat, then its weight takes over.
        c = add(add(base, d, long * k), [0, -1, 0], long * 0.22 * k * k);
      for (const e of [-1, 1]) {
        const p = add(c, s, e * wide * (1 - 0.35 * k));
        p[1] = Math.max(p[1], 0.006);
        ids.push(S.point(p, unit(add(lit, s, e * 0.14)), [cell + (e > 0 ? 0.245 : 0.005), 1 - k], [m, m2, k, lerp(ao * 0.9, 1, k)], [0, 0, 0, 0], w, base));
      }
    }
    S.tri.push(ids[0], ids[1], ids[2], ids[1], ids[3], ids[2], ids[2], ids[3], ids[4], ids[3], ids[5], ids[4]);
  };
  const count = Math.min(560, Math.round(total * 11));
  const rise = unit(sub(A.neckB, A.neckA));
  for (let i = 0; i < count; i++) {
    const pick = ((i + rand()) / count) * total;
    let lo = 0,
      hi = spots.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (spots[m][0] < pick) lo = m + 1;
      else hi = m;
    }
    const [, p, q, r] = spots[lo],
      u = Math.sqrt(rand()),
      v = rand(),
      c = add(
        add(
          p.map((o) => o * (1 - u)),
          q,
          u * (1 - v)
        ),
        r,
        u * v
      ),
      n = surfaceNormal(c),
      { q: spot, w } = place(c, n),
      long = b.hair(spot) * (0.75 + 0.5 * rand());
    if (long < 0.006) continue;
    const flow = spot.limb
      ? [0, -1, -0.35]
      : spot.face > 0.5
      ? spot.t > 0.1
        ? [0, -1, 0.45]
        : [0, 0.4, 1]
      : spot.nape > 0.5
      ? add(
          rise.map((e) => -e),
          [0, -0.35, 0]
        )
      : [0, spot.z > 0.2 * size ? -1.1 : -0.35 - 0.3 * Math.max(0, -spot.up), -0.9];
    tuft(c, n, spot, w, long, flow, open(c, n));
  }
  // Feather along the tail, longest underneath.
  const D = A.tailDir,
    up = cross([1, 0, 0], D),
    radius = curve(b.tail.r.map((v, i) => [i / 4, v])),
    plume = b.tail.length > 0.3 ? 120 : 26;
  for (let i = 0; i < plume; i++) {
    const s = 0.06 + 0.92 * ((i + rand()) / plume),
      a = -Math.PI / 2 + (rand() - 0.5) * 4.6,
      n = unit(add([Math.cos(a), 0, 0], up, Math.sin(a))),
      root = add(add(at.tail1, D, s * b.tail.length), n, radius(0, s) * 0.8),
      f = s * 4,
      w = [];
    for (let e = 0; e < 4; e++) {
      const k = Math.max(0, 1 - Math.abs(f - e - 0.5)) + (e === 3 ? Math.max(0, f - 3.5) : 0);
      if (k > 0) w.push([bone["tail" + (e + 1)], k]);
    }
    const q = { x: root[0], y: root[1], z: root[2], t: 0, v: 0, size, up: n[1], back: 0, face: 0, nape: 0, limb: 0, tail: s, ear: 0 };
    tuft(root, n, q, w, b.hair(q) * (0.7 + 0.5 * rand()) * (1 - 0.45 * ease(s, 0.6, 1)), add(D, up, -0.3), 0.92, unit(add(n, [0, 1, 0], 0.8)));
  }
  return S.geometry(true);
}
