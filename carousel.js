import * as THREE from "./vendor/three.module.js";
import { Clay, FINISH as F, Kit, board, finish, lumps, pipe, shape, tint, turned } from "./park-kit.js";
import { PRINT } from "./park-prints.js";

// A Belle Époque carousel: carved horses on brass poles, painted rounding
// boards, a striped canvas top and a few hundred bulbs. It turns slowly all day.
const { PI, sin, cos } = Math;
const SIDES = 12,
  FLOOR = 0.42,
  EAVES = 3.35,
  R = 4.95;
const white = finish("#f3ecdc", 0.3),
  ruby = finish("#8a1a24", 0.32),
  mint = finish("#5d8f86", 0.36),
  lamp = finish("#ffd9a0", 0.3, 0, "bulb"),
  saddle = finish("#ffffff", 0.34, 0, "tinted"),
  mirror = finish("#cfd6d8", 0.07, 1);

// ---- Horses --------------------------------------------------------------------
// Modelled nose to +x, mid-gallop, one foreleg tucked.
function body() {
  const c = new Clay();
  c.ball(0, 0.63, 0, 0.43, 0.185, 0.158, 0.05)
    .ball(0.3, 0.66, 0, 0.19, 0.21, 0.15, 0.12)
    .ball(-0.33, 0.675, 0, 0.21, 0.19, 0.17, 0.12)
    .ball(0.15, 0.79, 0, 0.16, 0.06, 0.06, 0.1)
    .ball(-0.02, 0.5, 0, 0.28, 0.1, 0.13, 0.1);
  // Neck, arched and flat-sided.
  c.limb([0.34, 0.76, 0], [0.52, 0.99, 0], 0.135, 0.1, 0.1)
    .limb([0.5, 0.97, 0], [0.655, 1.14, 0], 0.1, 0.075, 0.07)
    .limb([0.42, 0.98, 0], [0.6, 1.18, 0], 0.045, 0.045, 0.08);
  // Head: cheek, nose, muzzle and chin.
  c.ball(0.7, 1.085, 0, 0.082, 0.085, 0.062, 0.05)
    .limb([0.7, 1.12, 0], [0.885, 0.93, 0], 0.062, 0.043, 0.05)
    .ball(0.9, 0.905, 0, 0.052, 0.045, 0.043, 0.03)
    .ball(0.866, 0.872, 0, 0.034, 0.02, 0.028, 0.02);
  for (const s of [-1, 1]) {
    c.limb([0.645, 1.18, s * 0.036], [0.628, 1.285, s * 0.05], 0.024, 0.006, 0.02);
    c.ball(0.752, 1.105, s * 0.056, 0.024, 0.018, 0.013, 0.014);
    c.hollow((x, y, z) => Math.hypot(x - 0.925, y - 0.912, z - s * 0.033) - 0.011, 0.014);
    // Cheekbone and the hollow above the eye.
    c.limb([0.765, 1.075, s * 0.05], [0.86, 0.965, s * 0.032], 0.012, 0.008, 0.03);
    c.hollow((x, y, z) => Math.hypot(x - 0.715, y - 1.13, z - s * 0.075) - 0.016, 0.03);
  }
  c.hollow((x, y, z) => Math.max(Math.abs((y - 0.888) + (x - 0.9) * 0.35) - 0.004, Math.abs(x - 0.905) - 0.05, Math.abs(z) - 0.06), 0.008);
  // Legs: muscle, joint, cannon, fetlock and hoof.
  const leg = (z, points) => {
    points.forEach(([x, y, r], i) => {
      const n = points[i + 1];
      if (n) c.limb([x, y, z * (i ? 1 : 0.86)], [n[0], n[1], z], r, n[2], i ? 0.028 : 0.09);
    });
    const [kx, ky, kr] = points[2];
    c.ball(kx, ky, z, kr * 1.3, kr * 1.4, kr * 1.15, 0.03);
    const [hx, hy] = points.at(-1),
      [px, py] = points.at(-2),
      a = Math.atan2(hy - py, hx - px);
    c.limb([hx, hy, z], [hx + cos(a) * 0.045, hy + sin(a) * 0.045, z], 0.032, 0.042, 0.012);
  };
  leg(0.088, [[0.27, 0.6, 0.1], [0.4, 0.45, 0.062], [0.555, 0.455, 0.032], [0.56, 0.29, 0.024], [0.5, 0.235, 0.024]]);
  leg(-0.088, [[0.27, 0.6, 0.1], [0.42, 0.42, 0.062], [0.62, 0.35, 0.033], [0.69, 0.19, 0.023], [0.655, 0.115, 0.024]]);
  leg(0.095, [[-0.34, 0.64, 0.13], [-0.36, 0.43, 0.082], [-0.55, 0.31, 0.034], [-0.63, 0.12, 0.024], [-0.7, 0.075, 0.024]]);
  leg(-0.095, [[-0.34, 0.64, 0.13], [-0.43, 0.44, 0.08], [-0.65, 0.4, 0.034], [-0.8, 0.27, 0.024], [-0.875, 0.265, 0.024]]);
  return c;
}
const strand = (points, r) => {
  const c = new Clay();
  for (const [i, p] of points.entries()) {
    const n = points[i + 1];
    if (n) c.limb(p, n, r * (1.05 - (0.8 * i) / points.length), r * (1.05 - (0.8 * (i + 1)) / points.length), 0.05);
  }
  return c;
};
// Mane and tail are combed into deep locks, as a carver would cut them.
function hair() {
  const c = new Clay();
  for (let i = 0; i < 9; i++) {
    const t = i / 8,
      x = 0.37 + 0.27 * t,
      y = 0.95 + 0.27 * Math.sqrt(t) + 0.02 * sin(i * 2),
      side = 0.07 + 0.012 * sin(i * 3);
    for (const p of strand(
      [[x, y, 0], [x - 0.05, y + 0.015, side * 0.6], [x - 0.1, y - 0.08, side + 0.03], [x - 0.11 + 0.05 * sin(i * 1.7), y - 0.19, side + 0.045], [x - 0.17, y - 0.25, side + 0.05]],
      0.036
    ).list)
      c.list.push(p);
  }
  for (const p of strand([[0.65, 1.2, 0], [0.71, 1.2, 0.01], [0.745, 1.14, 0.02]], 0.03).list) c.list.push(p);
  for (const [k, z] of [[0, 0], [1, 0.04], [2, -0.035], [3, 0.012]]) {
    const w = 0.012 * k;
    for (const p of strand(
      [[-0.51, 0.76, 0], [-0.63, 0.84 + w, z * 0.4], [-0.77, 0.79 + w * 2, z], [-0.86, 0.62, z * 1.5], [-0.84 - w, 0.42, z * 1.7], [-0.92 + w * 3, 0.24 + w, z * 1.6]],
      0.062
    ).list)
      c.list.push(p);
  }
  return c.relief((x, y, z) => 0.007 * sin((x * 0.8 + y * 0.55) * 95 + z * 70 + 5 * sin(y * 9)));
}
// The saddle and its cloth are the horse's own back, grown outwards.
function tack(horse) {
  const back = horse.distance,
    cloth = new Clay();
  const within = (x, y, z, w, low) => Math.max(Math.abs(x + 0.03) - w, low - y + 0.03 * cos(x * 30), Math.abs(z) - 0.3);
  cloth.mass((x, y, z) => Math.max(back(x, y, z) - 0.013, within(x, y, z, 0.19, 0.53), 0.35 - y));
  const seat = new Clay();
  seat.mass((x, y, z) => Math.max(back(x, y, z) - 0.03, Math.abs(x + 0.03) - 0.135 + 0.2 * Math.max(0, 0.74 - y), 0.62 - y));
  seat.ball(-0.15, 0.845, 0, 0.035, 0.055, 0.1, 0.05).ball(0.1, 0.83, 0, 0.03, 0.05, 0.05, 0.05);
  return [cloth, seat];
}
function horseGeometry(cell, coat) {
  const k = new Kit(),
    horse = body(),
    box = [-0.98, 0, -0.24, 1.0, 1.34, 0.24];
  const shade = (x, y, z, nx, ny) => {
    const hoof = y < 0.29 && (Math.hypot(x - 0.47, y - 0.21) < 0.06 || Math.hypot(x - 0.64, y - 0.08) < 0.06 || Math.hypot(x + 0.74, y - 0.05) < 0.06 || Math.hypot(x + 0.92, y - 0.265) < 0.05);
    const eye = Math.hypot(x - 0.757, y - 1.106, Math.abs(z) - 0.064) < 0.017;
    const dapple = coat.dapple * Math.max(0, lumps(x * 17, y * 17, z * 17)) * Math.max(0, 0.75 - y * 0.3);
    const v = eye ? 0.03 : hoof ? 0.2 : (0.82 + 0.18 * ny) * (1 - dapple);
    return [v, v * (eye || hoof ? 0.9 : 1), v];
  };
  k.add(horse.skin(box, cell, shade), coat.body);
  k.add(hair().skin([-1.02, 0.16, -0.12, 0.8, 1.28, 0.2], cell * 0.92, (x, y, z) => {
    const v = 0.72 + 0.24 * sin((x * 0.8 + y * 0.55) * 95 + z * 70 + 5 * sin(y * 9));
    return [v, v, v];
  }), coat.mane);
  const [cloth, seat] = tack(horse);
  k.add(cloth.skin([-0.24, 0.48, -0.24, 0.2, 0.92, 0.24], cell, (x, y) => (y < 0.565 + 0.03 * cos(x * 30) || Math.abs(x + 0.03) > 0.17 ? [2.6, 1.7, 0.5] : [1, 1, 1])), saddle);
  k.add(seat.skin([-0.22, 0.56, -0.24, 0.18, 0.94, 0.24], cell), tint(F.dark, 0.9));
  // Harness: breast strap with rosettes, bridle and reins.
  // Every strap is laid on the coat: its points slide to the horse's surface.
  const lie = ([x, y, z], out = 0.004) => {
    const f = horse.distance,
      e = 0.004;
    for (let n = 0; n < 4; n++) {
      const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)],
        l = (f(x, y, z) - out) / (Math.hypot(...g) || 1);
      x -= g[0] * l;
      y -= g[1] * l;
      z -= g[2] * l;
    }
    return [x, y, z];
  };
  const strap = (pts, r = 0.008, look = ruby, taut = false) => {
    const steps = pts.length * (cell < 0.045 ? 4 : 2),
      c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...(taut ? p : lie(p)))));
    k.add(pipe(c.getPoints(steps).map((p) => (taut ? p : new THREE.Vector3(...lie(p.toArray())))), r, 4, steps), look);
  };
  strap([[0.12, 0.7, 0.158], [0.32, 0.66, 0.168], [0.47, 0.67, 0.1], [0.5, 0.68, 0], [0.47, 0.67, -0.1], [0.32, 0.66, -0.168], [0.12, 0.7, -0.158]], 0.011);
  strap([[-0.2, 0.74, 0.16], [-0.42, 0.72, 0.17], [-0.54, 0.7, 0.06], [-0.54, 0.7, -0.06], [-0.42, 0.72, -0.17], [-0.2, 0.74, -0.16]], 0.011);
  strap([[0.83, 1.035, 0], [0.82, 0.99, 0.052], [0.8, 0.94, 0.03], [0.8, 0.93, 0], [0.8, 0.94, -0.03], [0.82, 0.99, -0.052], [0.83, 1.035, 0]], 0.007);
  strap([[0.69, 1.2, 0], [0.7, 1.13, 0.068], [0.8, 0.99, 0.056]], 0.007);
  strap([[0.69, 1.2, 0], [0.7, 1.13, -0.068], [0.8, 0.99, -0.056]], 0.007);
  for (const s of [-1, 1]) {
    strap([[0.835, 0.93, s * 0.052], [0.66, 0.93, s * 0.125], [0.36, 0.93, s * 0.13], [0.12, 0.9, s * 0.03]], 0.006, ruby, true);
    for (const [x, y, z] of [[0.33, 0.665, 0.176], [0.455, 0.67, 0.12], [-0.42, 0.72, 0.18]])
      k.add(turned([[0.03, 0], [0.026, 0.008], [0.02, 0.005], [0.012, 0.012], [0, 0.015]], 9), F.gilt, ...lie([x, y, z * s]), (s * PI) / 2);
    // Stirrup leather and iron.
    strap([[0.03, 0.74, s * 0.165], [0.05, 0.6, s * 0.185], [0.06, 0.47, s * 0.18]], 0.007, F.dark, true);
    k.tube([[0.03, 0.4, s * 0.18], [0.02, 0.43, s * 0.18], [0.06, 0.475, s * 0.18], [0.1, 0.43, s * 0.18], [0.09, 0.4, s * 0.18], [0.03, 0.4, s * 0.18]], 0.006, F.gilt, 5, 12);
  }
  // Plume.
  k.tube([[0.66, 1.21, 0], [0.63, 1.33, 0], [0.55, 1.37, 0]], (t) => 0.012 + 0.03 * sin(PI * t) ** 0.7, saddle, 7, 8);
  return k.geometry();
}

// The same horse in plain bronze, for a plinth.
export function horseStatue() {
  const k = new Kit(),
    plain = finish("#ffffff", 0.5);
  k.add(body().skin([-0.98, 0, -0.24, 1.0, 1.34, 0.24], 0.034), plain);
  k.add(hair().skin([-1.02, 0.16, -0.12, 0.8, 1.28, 0.2], 0.03), plain);
  return k.geometry();
}

// ---- The machine ------------------------------------------------------------------
const on = (a, r, y = 0) => [sin(a) * r, y, cos(a) * r];
function bulbs(k, points) {
  const g = shape([0, 1, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, -1, 0, -1, 0], [0, 1, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, -1, 0, -1, 0], null, [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 1]);
  for (const p of points) k.add(g, lamp, ...p, 0, 0, 0, 0.034);
}
// A flat print, x right and y up, from a cell of the shared sheet.
export function picture(w, h, [u0, v0, u1, v1], oval = false) {
  const pos = [],
    nor = [],
    uv = [],
    index = [];
  if (oval) {
    pos.push(0, 0, 0);
    nor.push(0, 0, 1);
    uv.push((u0 + u1) / 2, (v0 + v1) / 2);
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * 2 * PI;
      pos.push((cos(a) * w) / 2, (sin(a) * h) / 2, 0);
      nor.push(0, 0, 1);
      uv.push(u0 + (u1 - u0) * (0.5 + cos(a) / 2), v0 + (v1 - v0) * (0.5 + sin(a) / 2));
      if (i) index.push(0, i, i + 1);
    }
  } else {
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      pos.push((x - 0.5) * w, (y - 0.5) * h, 0);
      nor.push(0, 0, 1);
      uv.push(u0 + (u1 - u0) * x, v0 + (v1 - v0) * y);
    }
    index.push(0, 1, 2, 0, 2, 3);
  }
  return shape(pos, nor, uv, index);
}
const ink = finish("#ffffff", 0.45, 0, "print");

function machine(ornament) {
  const k = new Kit(undefined, ornament),
    panel = (2 * PI) / SIDES;
  // Platform: planked floor, moulded and gilded rim.
  k.add(turned([[R - 0.03, FLOOR - 0.09], [R, FLOOR - 0.05], [R - 0.05, FLOOR - 0.01], [R - 0.12, FLOOR], [0, FLOOR]], 64), F.larch);
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * 2 * PI;
    k.add(new THREE.PlaneGeometry(0.012, R - 1.4), finish("#2a2018", 1), sin(a) * (R + 1.1) * 0.5, FLOOR + 0.0015, cos(a) * (R + 1.1) * 0.5, -PI / 2, 0, a);
  }
  k.add(turned([[R - 0.02, 0.02], [R - 0.02, 0.1], [R - 0.06, 0.12], [R - 0.06, FLOOR - 0.12], [R - 0.03, FLOOR - 0.09]], 64), ruby);
  k.add(turned([[R - 0.006, FLOOR - 0.078], [R + 0.016, FLOOR - 0.06], [R - 0.004, FLOOR - 0.042]], 64), F.gilt);
  for (let i = 0; i < 36; i++) {
    const a = ((i + 0.5) / 36) * 2 * PI;
    k.push(...on(a, R - 0.055, 0.22), a);
    k.fine(() => k.tube([[-0.17, 0, 0], [-0.1, 0.055, 0.01], [0, 0, 0.012], [0.1, -0.055, 0.01], [0.17, 0, 0]], 0.009, F.gilt, 5, 12));
    k.pop();
  }
  // Centre drum: mirrors and painted panels between pilasters.
  k.add(turned([[1.2, FLOOR], [1.2, FLOOR + 0.12], [1.12, FLOOR + 0.16], [1.12, 0.9], [1.17, 0.93], [1.17, 0.99], [1.06, 1.02], [1.06, 2.9], [1.2, 2.96], [1.24, 3.1], [1.36, 3.16], [1.36, 3.24], [1.1, 3.3]], SIDES), white);
  for (let i = 0; i < SIDES; i++) {
    const a = (i + 0.5) * panel,
      r = 1.06 * cos(panel / 2);
    k.push(sin(a) * r, 0, cos(a) * r, a);
    k.box(0.46, 1.72, 0.03, F.gilt, 0, 1.95, 0.012);
    if (i % 2) k.add(picture(0.4, 1.64, [0, 0, 1, 1]), mirror, 0, 1.95, 0.0285);
    else k.add(picture(0.4, 1.64, PRINT.scenes[(i / 2) % 4]), ink, 0, 1.95, 0.0285);
    k.add(picture(0.36, 0.3, PRINT.scenes[(i + 1) % 4], true), ink, 0, 0.72, 0.07);
    k.pop();
    k.rod(on(i * panel, 1.1, 1), on(i * panel, 1.1, 2.94), 0.035, F.gilt, 0.028, 8);
  }
  // Ribs, ceiling and canvas.
  const top = (r) => EAVES + 0.42 + 1.75 * (1 - (r / (R + 0.32)) ** 0.82);
  for (let i = 0; i < SIDES * 2; i++) {
    const a0 = (i * panel) / 2,
      pos = [],
      nor = [],
      uv = [],
      index = [];
    for (let j = 0; j <= 7; j++)
      for (let q = 0; q <= 3; q++) {
        // The hem is straight between the poles, just inside the boards.
        const a = a0 + ((q / 3) * panel) / 2,
          hem = ((R + 0.27) * cos(panel / 2)) / cos((a % panel) - panel / 2),
          r = 0.35 + ((hem - 0.35) * j) / 7,
          sag = 0.05 * sin((q / 3) * PI) * (r / R),
          e = 0.05,
          dy = (top(r + e) - top(r - e)) / (2 * e),
          l = Math.hypot(1, dy);
        pos.push(sin(a) * r, top(r) - sag, cos(a) * r);
        nor.push((sin(a) * -dy) / l, 1 / l, (cos(a) * -dy) / l);
        uv.push(a * r, r);
        if (j < 7 && q < 3) {
          const o = j * 4 + q;
          index.push(o, o + 4, o + 1, o + 1, o + 4, o + 5);
        }
      }
    k.add(shape(pos, nor, uv, index), finish(i % 2 ? "#a3222b" : "#f1e6cf", 0.8, 0, "cloth"));
    k.add(shape(pos.map((v, n) => (n % 3 === 1 ? v - 0.04 : v)), nor.map((v) => -v), uv, [...index].reverse()), finish("#e9dcc0", 0.7, 0, "cloth"));
  }
  k.add(turned([[0.38, top(0.36) - 0.06], [0.42, top(0.36) + 0.06], [0.3, top(0.36) + 0.16], [0.34, top(0.36) + 0.3], [0.2, top(0.36) + 0.46], [0.07, top(0.36) + 0.56], [0.05, top(0.36) + 0.72], [0.11, top(0.36) + 0.8], [0.05, top(0.36) + 0.9], [0.015, top(0.36) + 0.96], [0.012, top(0.36) + 1.6], [0, top(0.36) + 1.62]], 20), F.gilt);
  k.add(board([[0, 0], [0.5, 0.05], [0.36, 0.13], [0.52, 0.24], [0, 0.26]], 0.008, 0.002), ruby, 0.01, top(0.36) + 1.32, 0);
  const lights = [];
  for (let i = 0; i < SIDES; i++) {
    const a = i * panel,
      b = a + panel / 2,
      w = 2 * (R + 0.3) * sin(panel / 2),
      r = (R + 0.3) * cos(panel / 2);
    // Outer pole: twisted brass on a turned foot.
    k.push(...on(a, R - 0.22, 0), a);
    k.rod([0, FLOOR, 0], [0, EAVES + 0.35, 0], 0.03, F.brass, 0.03, 8);
    k.add(turned([[0.075, 0], [0.075, 0.03], [0.045, 0.06], [0.055, 0.1], [0.035, 0.14]], 12), F.brass, 0, FLOOR, 0);
    k.fine(() => k.tube(Array.from({ length: 25 }, (_, n) => [0.03 * cos(n * 1.3), FLOOR + 0.2 + n * 0.12, 0.03 * sin(n * 1.3)]), 0.008, F.brass, 3, 40));
    k.pop();
    // Rib under the canvas, with bulbs.
    k.tube([on(a, 1.2, top(1.2) - 0.08), on(a, 3, top(3) - 0.08), on(a, R + 0.2, top(R + 0.2) - 0.06)], 0.026, white, 5, 6);
    for (let n = 0; n < 9; n++) lights.push(on(a, 1.5 + n * 0.4, top(1.5 + n * 0.4) - 0.13));
    // Rounding board: moulded panel, painted oval, scrolls and a shell above.
    k.push(sin(b) * r, EAVES, cos(b) * r, b);
    k.box(w, 0.66, 0.05, i % 2 ? white : mint, 0, 0.33, 0);
    k.box(w, 0.07, 0.09, F.gilt, 0, 0.66, 0.012);
    k.box(w, 0.05, 0.08, F.gilt, 0, 0.02, 0.01);
    k.add(picture(0.98, 0.47, PRINT.scenes[i % 4], true), ink, 0, 0.34, 0.034);
    k.route = true;
    const ring = Array.from({ length: 13 }, (_, n) => [0.5 * cos((n / 12) * 2 * PI), 0.34 + 0.245 * sin((n / 12) * 2 * PI), 0.036]);
    k.tube(ring, 0.02, F.gilt, 6, 26);
    for (const s of [-1, 1]) {
      k.tube([[s * 0.6, 0.18, 0.03], [s * 0.78, 0.13, 0.036], [s * 0.93, 0.28, 0.036], [s * 0.8, 0.4, 0.036], [s * 0.7, 0.3, 0.036], [s * 0.79, 0.27, 0.036]], (t) => 0.02 - 0.01 * t, F.gilt, 6, 18);
      k.tube([[s * 1.2, 0.52, 0.03], [s * 1.05, 0.56, 0.036], [s * 0.93, 0.47, 0.036], [s * 1.04, 0.41, 0.036], [s * 1.08, 0.49, 0.036]], (t) => 0.017 - 0.008 * t, F.gilt, 6, 14);
    }
    for (let n = 0; n < 7; n++) {
      const f = (n - 3) * 0.33;
      k.rod([0, 0.68, 0.02], [sin(f) * 0.24, 0.68 + cos(f) * (0.27 - 0.012 * n * (6 - n) * 0), 0.02], 0.012, F.gilt, 0.036, 6);
    }
    for (const s of [-1, 1]) k.tube([[s * 0.2, 0.7, 0], [s * 0.5, 0.78, 0], [s * 0.86, 0.72, 0], [s * 1.18, 0.86, 0]], (t) => 0.028 - 0.012 * t, F.gilt, 6, 12);
    k.route = false;
    for (let n = 0; n < 13; n++) lights.push([sin(b) * (r + 0.062) + cos(b) * (n - 6) * 0.2, EAVES + 0.66, cos(b) * (r + 0.062) - sin(b) * (n - 6) * 0.2]);
    for (let n = 0; n < 13; n++) lights.push([sin(b) * (r + 0.055) + cos(b) * (n - 6) * 0.2, EAVES + 0.02, cos(b) * (r + 0.055) - sin(b) * (n - 6) * 0.2]);
    // Scalloped valance.
    const cut = new THREE.Shape();
    cut.moveTo(-w / 2, 0);
    for (let n = 0; n < 9; n++) cut.quadraticCurveTo(-w / 2 + ((n + 0.5) * w) / 9, -0.36, -w / 2 + ((n + 1) * w) / 9, -0.02);
    cut.lineTo(-w / 2, 0);
    k.add(board(cut, 0.012, 0.002, 4), finish("#9c2029", 0.8, 0, "cloth"), 0, 0, -0.02);
    k.pop();
  }
  bulbs(k, lights);
  // Two swan-backed benches for those who would rather sit.
  for (const [a, s] of [[0.3, 1], [0.3 + PI, 1]]) {
    k.push(...on(a, 2.75, FLOOR), a, 1.05);
    const side = new THREE.Shape();
    side.moveTo(-0.62, 0.1);
    side.bezierCurveTo(-0.8, 0.5, -0.72, 0.98, -0.42, 1.02);
    side.bezierCurveTo(-0.24, 1.02, -0.28, 0.74, -0.1, 0.62);
    side.bezierCurveTo(0.12, 0.48, 0.34, 0.6, 0.44, 0.86);
    side.bezierCurveTo(0.5, 1.12, 0.74, 1.1, 0.76, 0.92);
    side.bezierCurveTo(0.7, 0.98, 0.62, 0.9, 0.66, 0.7);
    side.bezierCurveTo(0.74, 0.4, 0.5, 0.12, 0.3, 0.08);
    side.lineTo(-0.62, 0.1);
    for (const z of [-0.42, 0.42]) {
      k.add(board(side, 0.05, 0.012, 8), mint, 0, 0, z * s);
      k.tube([[-0.6, 0.3, z * 1.075], [-0.5, 0.78, z * 1.075], [-0.24, 0.6, z * 1.075], [0.1, 0.36, z * 1.075], [0.46, 0.44, z * 1.075], [0.56, 0.8, z * 1.075]], 0.014, F.gilt, 6, 22);
    }
    k.box(0.5, 0.1, 0.8, ruby, -0.12, 0.42, 0, 0, 0, 0, 0.03);
    k.box(0.09, 0.52, 0.8, ruby, -0.42, 0.68, 0, 0, 0, 0.18, 0.03);
    k.pop();
  }
  return k;
}

export function buildCarousel(scene, material, { x, y, z }) {
  const turning = new THREE.Group();
  turning.position.set(x, y, z);
  scene.add(turning);
  const ornament = new Kit();
  machine(ornament).build(turning, material);
  const gilding = ornament.build(turning, material, false);
  const coats = [
    { body: finish("#efe6d3", 0.24), mane: finish("#c99b45", 0.36, 0.55), dapple: 0.35 },
    { body: finish("#6d3f24", 0.22), mane: finish("#ead9b4", 0.4), dapple: 0.2 },
  ];
  const cloths = ["#8a1a24", "#1c4d7a", "#1f6a4c", "#c07a1e", "#6b2a6e", "#0f7277", "#b5432b"];
  const herd = [];
  for (let i = 0; i < 16; i++) {
    const inner = i % 2,
      a = (i / 16) * 2 * PI + 0.12;
    // The benches take two places on the inside.
    if (inner && Math.abs(sin(a - 0.3)) < 0.3) continue;
    herd.push({ a, r: inner ? 2.75 : 4.05, size: inner ? 1.08 : 1.28, coat: (i >> 1) % 2 ^ inner, colour: cloths[i % 7], phase: i * 2.1 });
  }
  // Three versions of each coat; only the nearest horses need the first.
  const levels = [0.036, 0.07, 0.125].map((cell) =>
    coats.map((coat, n) => {
      const mine = herd.filter((h) => h.coat === n),
        g = horseGeometry(cell, coat);
      g.setAttribute("coat", new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 3), 3));
      const mesh = new THREE.InstancedMesh(g, material, mine.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0), 6);
      turning.add(mesh);
      return mesh;
    })
  );
  for (const h of herd) h.colour = new THREE.Color(h.colour);
  const poles = new Kit();
  for (const h of herd) {
    poles.push(...on(h.a, h.r, 0), h.a);
    poles.rod([0, FLOOR, 0], [0, 4.3, 0], 0.019, F.brass, 0.019, 8);
    poles.tube(Array.from({ length: 21 }, (_, n) => [0.019 * cos(n * 1.4), 2 + n * 0.09, 0.019 * sin(n * 1.4)]), 0.006, F.brass, 3, 26);
    poles.pop();
  }
  poles.build(turning, material);
  turning.traverse((o) => (o.userData.static = true));
  const o = new THREE.Object3D(),
    local = new THREE.Vector3();
  let turn = 0;
  return {
    update(dt, now, eye) {
      turn += dt * 0.19;
      turning.rotation.y = turn;
      turning.updateMatrixWorld();
      turning.worldToLocal(local.copy(eye));
      const far = local.length() > 38;
      gilding.visible = local.length() < 60;
      for (const mesh of levels.flat()) mesh.count = 0;
      for (const h of herd) {
        const beat = now * 1.15 + h.phase;
        o.position.set(...on(h.a, h.r, FLOOR + 0.3 + 0.17 * sin(beat)));
        o.rotation.set(0, h.a, 0.05 * cos(beat), "YXZ");
        o.scale.setScalar(h.size);
        o.updateMatrix();
        const mesh = levels[far ? 2 : o.position.distanceTo(local) < 5.5 ? 0 : 1][h.coat];
        h.colour.toArray(mesh.geometry.attributes.coat.array, mesh.count * 3);
        mesh.setMatrixAt(mesh.count++, o.matrix);
      }
      for (const mesh of levels.flat()) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = mesh.geometry.attributes.coat.needsUpdate = true;
      }
    },
  };
}
