import * as THREE from "./vendor/three.module.js";
import { Clay, FINISH as F, board, dice, finish, lumps, pipe, shape, tint, turned } from "./park-kit.js";
import { PRINT } from "./park-prints.js";
import { horseStatue, picture } from "./carousel.js";
import { groundHeight } from "./terrain.js";
import { segment } from "./contacts.js";

// What people built in the gardens: seats, a crêpe kiosk, a bandstand, a
// playground, a footbridge, urns, boards, bins and low iron hoops.
// Every object faces +z in its own frame; `at(x, z)` finds the block it joins.
const { PI, sin, cos } = Math;
const rnd = dice(23);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ink = finish("#ffffff", 0.6, 0, "print");
const glow = finish("#ffcf8a", 0.3, 0, "bulb");
const on = (a, r, y = 0) => [sin(a) * r, y, cos(a) * r];
// A point of an object's frame, in the world.
const from = (x, z, yaw, u, v) => [x + cos(yaw) * u + sin(yaw) * v, z - sin(yaw) * u + cos(yaw) * v];
const y0 = (x, z) => groundHeight(x, z);

export const seats = [];
const seat = (x, z, yaw, h = 0.44) => seats.push({ x, y: y0(x, z) + h, z, yaw });

// ---- Seats -------------------------------------------------------------------------
// The city's long bench: cast-iron ends, painted slats worn pale on the seat.
export function bench(at, x, z, yaw, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z);
  k.push(x, y, z, yaw);
  for (const u of [-0.86, 0, 0.86]) {
    k.tube([[u, 0, 0.24], [u, 0.03, 0.2], [u, 0.2, 0.14], [u, 0.39, 0.2], [u, 0.41, 0.24]], 0.02, F.green, 5, 7);
    k.tube([[u, 0, -0.3], [u, 0.03, -0.26], [u, 0.2, -0.16], [u, 0.4, -0.2], [u, 0.62, -0.27], [u, 0.88, -0.36]], 0.021, F.green, 5, 8);
    k.tube([[u, 0.2, 0.14], [u, 0.27, 0], [u, 0.2, -0.16]], 0.014, F.green, 5, 6);
    k.box(0.036, 0.034, 0.46, F.green, u, 0.4, 0.01);
    if (u) k.tube([[u, 0.4, 0.22], [u, 0.6, 0.24], [u, 0.655, 0.14], [u, 0.64, -0.05], [u, 0.66, -0.26]], 0.016, F.green, 5, 7);
  }
  for (let i = 0; i < 5; i++) k.box(2.08, 0.032, 0.076, tint(F.greenWorn, 1 + 0.12 * Math.sin(i * 7 + x)), 0, 0.434 - 0.008 * Math.sin((i / 4) * PI), 0.2 - i * 0.092);
  for (let i = 0; i < 3; i++) k.box(2.08, 0.094, 0.028, tint(F.greenWorn, 1 + 0.1 * Math.sin(i * 5 + z)), 0, 0.57 + i * 0.125, -0.235 - i * 0.046, 0, -0.34);
  k.pop();
  const [ax, az] = from(x, z, yaw, -0.86, -0.02),
    [bx, bz] = from(x, z, yaw, 0.86, -0.02);
  obstacles.push(segment({ h: y + 0.86, label: "Banc" }, ax, az, bx, bz, 0.24));
  for (const u of [-0.65, 0, 0.65]) seat(...from(x, z, yaw, u, 0.02), yaw);
}
// The green metal armchairs of Paris gardens, dragged wherever the sun is.
export function chairShape(k) {
  const pipe5 = (p, r = 0.011, steps = p.length * 2) => k.tube(p, r, F.green, 4, steps);
  for (const s of [-1, 1]) {
    pipe5([[s * 0.26, 0, 0.25], [s * 0.255, 0.3, 0.24], [s * 0.255, 0.6, 0.22], [s * 0.255, 0.655, 0.16], [s * 0.255, 0.65, -0.05], [s * 0.235, 0.66, -0.22]]);
    pipe5([[s * 0.25, 0, -0.33], [s * 0.235, 0.36, -0.2], [s * 0.225, 0.62, -0.24], [s * 0.21, 0.88, -0.33]]);
    pipe5([[s * 0.255, 0.4, 0.23], [s * 0.24, 0.36, -0.2]], 0.009, 3);
  }
  pipe5([[-0.21, 0.88, -0.33], [-0.12, 0.915, -0.342], [0.12, 0.915, -0.342], [0.21, 0.88, -0.33]]);
  for (let i = 0; i < 9; i++) {
    const u = (i - 4) * 0.053;
    k.add(slat(), F.green, u);
  }
}
const slat = (() => {
  let g;
  // One strip of steel that runs from the front of the seat up the back.
  return () => {
    if (g) return g;
    const path = [[0.25, 0.385], [0.23, 0.408], [0.1, 0.402], [-0.1, 0.375], [-0.19, 0.38], [-0.225, 0.45], [-0.27, 0.65], [-0.335, 0.895]],
      pos = [],
      nor = [],
      index = [];
    path.forEach(([z, y], i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(path.length - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = [0, -(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (const face of [1, -1])
        for (const s of [-1, 1]) {
          pos.push(s * 0.019, y + n[1] * 0.002 * face, z + n[2] * 0.002 * face);
          nor.push(0, n[1] * face, n[2] * face);
        }
      if (i < path.length - 1) {
        const o = i * 4;
        index.push(o, o + 1, o + 4, o + 1, o + 5, o + 4, o + 2, o + 6, o + 3, o + 3, o + 6, o + 7);
      }
    });
    return (g = shape(pos, nor, null, index));
  };
})();
export function gardenChairs(scene, material, geometry, spots, obstacles) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length),
    o = new THREE.Object3D(),
    coats = new Float32Array(spots.length * 3);
  spots.forEach(([x, z, yaw], i) => {
    const y = y0(x, z);
    o.position.set(x, y, z);
    o.rotation.y = yaw;
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    coats.set([i * 0.37, i * 0.61, i * 0.17], i * 3);
    obstacles.push({ x, z, radius: 0.27, w: 0.54, d: 0.54, h: y + 0.88, label: "Chaise de jardin" });
    seat(x, z, yaw, 0.41);
  });
  geometry.setAttribute("coat", new THREE.InstancedBufferAttribute(coats, 3));
  mesh.castShadow = mesh.receiveShadow = mesh.userData.static = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

// ---- Small furniture ------------------------------------------------------------------
// The see-through bin: a steel hoop on a post with a slumped green bag.
export function bin(at, x, z, yaw, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z);
  k.push(x, y, z, yaw);
  k.rod([0, 0, -0.24], [0, 1.02, -0.24], 0.028, F.iron, 0.028, 8);
  k.tube(Array.from({ length: 17 }, (_, i) => on((i / 16) * 2 * PI, 0.205, 0.93)), 0.014, F.zinc, 5, 20);
  k.tube(Array.from({ length: 17 }, (_, i) => on((i / 16) * 2 * PI, 0.19, 0.2)), 0.009, F.zinc, 4, 16);
  for (let i = 0; i < 6; i++) k.rod(on(i * 1.047 + 0.3, 0.205, 0.93), on(i * 1.047 + 0.3, 0.19, 0.2), 0.006, F.zinc, 0.006, 4);
  const bag = turned([[0.02, 0.22], [0.1, 0.225], [0.155, 0.29], [0.17, 0.42], [0.165, 0.6], [0.18, 0.78], [0.2, 0.93], [0.222, 0.95], [0.225, 0.88]], 14),
    p = bag.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i)),
      f = 1 + 0.07 * lumps(sin(a) * 4 + x, p.getY(i) * 6, cos(a) * 4);
    p.setXYZ(i, p.getX(i) * f, p.getY(i), p.getZ(i) * f);
  }
  bag.computeVertexNormals();
  k.add(bag, finish("#7f9a7c", 0.3, 0, "cloth"));
  k.pop();
  obstacles.push({ x, z, radius: 0.22, w: 0.44, d: 0.44, h: y + 0.98, label: "Corbeille" });
}
// Garden plan on two legs, tilted for reading.
export function boardPanel(at, x, z, yaw, obstacles, print = PRINT.plan, w = 1.3, h = 0.65) {
  const { kit: k } = at(x, z),
    y = y0(x, z);
  k.push(x, y, z, yaw);
  for (const u of [-w / 2 + 0.09, w / 2 - 0.09]) {
    k.box(0.065, 1.36, 0.065, F.green, u, 0.68, -0.04);
    k.add(turned([[0.05, 0], [0.05, 0.02], [0.03, 0.05], [0, 0.07]], 10), F.green, u, 1.36, -0.04);
  }
  k.push(0, 1.08, 0.02, 0, 1, -0.32);
  k.box(w + 0.1, h + 0.1, 0.035, F.green, 0, 0, 0);
  k.add(picture(w, h, print), ink, 0, 0, 0.0195);
  k.pop().pop();
  const [ax, az] = from(x, z, yaw, -w / 2, 0),
    [bx, bz] = from(x, z, yaw, w / 2, 0);
  obstacles.push(segment({ h: y + 1.4, label: "Panneau" }, ax, az, bx, bz, 0.09));
}
export function label(at, x, z, yaw, print = PRINT.trees) {
  const { kit: k } = at(x, z);
  k.push(x, y0(x, z), z, yaw);
  k.rod([0, 0, 0], [0, 0.5, 0], 0.011, F.iron, 0.011, 6);
  k.push(0, 0.52, 0.015, 0, 1, -0.5);
  k.box(0.24, 0.24, 0.012, F.green);
  k.add(picture(0.215, 0.215, print), ink, 0, 0, 0.007);
  k.pop().pop();
}
// Overlapping iron hoops along a line, the low fence of every Paris lawn.
export function hoops(at, line, obstacles, solid = true) {
  const arch = pipe([[-0.26, -0.05, 0], [-0.26, 0.2, 0], [-0.17, 0.32, 0], [0, 0.365, 0], [0.17, 0.32, 0], [0.26, 0.2, 0], [0.26, -0.05, 0]], 0.0095, 3, 8);
  let last = line[0],
    wait = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1],
      [bx, bz] = line[i],
      l = Math.hypot(bx - ax, bz - az);
    for (let s = wait; s < l; s += 0.36) {
      const x = ax + ((bx - ax) * s) / l,
        z = az + ((bz - az) * s) / l;
      at(x, z).kit.add(arch, F.green, x, y0(x, z), z, 0, Math.atan2(-(bz - az), bx - ax) + 0.08, 0);
      wait = s + 0.36 - l;
    }
    if (solid && (i % 4 === 0 || i === line.length - 1)) {
      obstacles.push(segment({ h: Math.max(y0(...last), y0(bx, bz)) + 0.36, label: "Arceau" }, last[0], last[1], bx, bz, 0.04));
      last = line[i];
    }
  }
}

// ---- Stonework --------------------------------------------------------------------------
const plinth = (k, w, h, look = F.pale) => {
  k.box(w * 1.3, 0.16, w * 1.3, look, 0, 0.08, 0, 0, 0, 0, 0.02);
  k.box(w * 1.16, 0.09, w * 1.16, look, 0, 0.2, 0, 0, 0, 0, 0.03);
  k.box(w, h - 0.43, w, look, 0, h / 2, 0, 0, 0, 0, 0.012);
  for (let i = 0; i < 4; i++) {
    k.push(0, 0, 0, (i * PI) / 2);
    k.box(w * 0.72, (h - 0.43) * 0.74, 0.02, tint(look, 0.93), 0, h / 2, w / 2 + 0.002, 0, 0, 0, 0.009);
    k.pop();
  }
  k.box(w * 1.14, 0.07, w * 1.14, look, 0, h - 0.18, 0, 0, 0, 0, 0.02);
  k.box(w * 1.28, 0.11, w * 1.28, look, 0, h - 0.085, 0, 0, 0, 0, 0.025);
};
// Medici vase: gadrooned foot, frieze of swags, leafy rim.
export function urn(at, x, z, obstacles, s = 1, h = 0.95) {
  const { kit: k } = at(x, z),
    y = y0(x, z);
  k.push(x, y, z, 0.1);
  plinth(k, 0.62 * s, h);
  const vase = turned([[0.25, 0], [0.25, 0.05], [0.2, 0.07], [0.12, 0.13], [0.09, 0.2], [0.13, 0.25], [0.13, 0.28], [0.26, 0.36], [0.33, 0.47], [0.33, 0.52], [0.3, 0.55], [0.28, 0.72], [0.31, 0.88], [0.41, 0.98], [0.44, 0.985], [0.44, 1.02], [0.38, 1.02], [0.33, 0.94], [0.1, 0.92]], 30),
    p = vase.attributes.position;
  // Flutes swell on the bowl only.
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i),
      a = Math.atan2(p.getX(i), p.getZ(i)),
      f = 1 + (v > 0.27 && v < 0.5 ? 0.045 : v > 0.96 ? 0.02 : 0) * cos(a * 15);
    p.setX(i, p.getX(i) * f);
    p.setZ(i, p.getZ(i) * f);
  }
  k.add(vase, F.pale, 0, h, 0, 0, 0, 0, s);
  for (const q of [-1, 1]) k.tube([[q * 0.26 * s, h + 0.42 * s, 0], [q * 0.42 * s, h + 0.46 * s, 0], [q * 0.44 * s, h + 0.62 * s, 0], [q * 0.33 * s, h + 0.7 * s, 0]], 0.024 * s, F.pale, 7, 14);
  k.route = true;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * PI,
      b = a + PI / 8,
      c = a + PI / 4;
    k.tube([on(a, 0.29 * s, h + 0.8 * s), on((a + b) / 2, 0.305 * s, h + 0.7 * s), on(b, 0.305 * s, h + 0.665 * s), on((b + c) / 2, 0.305 * s, h + 0.7 * s), on(c, 0.29 * s, h + 0.8 * s)], (t) => (0.012 + 0.014 * sin(PI * t)) * s, F.pale, 4, 7);
    k.add(turned([[0.028, 0], [0.02, 0.012], [0, 0.016]], 7), F.pale, ...on(a, 0.292 * s, h + 0.8 * s), PI / 2, 0, -a);
  }
  k.route = false;
  k.pop();
  obstacles.push({ x, z, radius: 0.44 * s, w: 0.8 * s, d: 0.8 * s, h: y + h + s, label: "Vase" });
}
export function horseOnPlinth(at, x, z, yaw, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z);
  k.push(x, y - 0.05, z, yaw);
  k.box(3.1, 0.18, 1.7, F.pale, 0, 0.09, 0, 0, 0, 0, 0.03);
  k.box(2.7, 0.13, 1.3, F.pale, 0, 0.24, 0, 0, 0, 0, 0.04);
  k.box(2.4, 1.05, 1.02, F.pale, 0, 0.82, 0, 0, 0, 0, 0.02);
  k.box(2.7, 0.13, 1.26, F.pale, 0, 1.4, 0, 0, 0, 0, 0.035);
  k.add(boulderBase(), bronze, 0, 1.47, 0);
  k.add(horseStatue(), bronze, 0, 1.55, 0, 0, 0, 0.06, 1.42);
  k.pop();
  const [ax, az] = from(x, z, yaw, -0.85, 0),
    [bx, bz] = from(x, z, yaw, 0.85, 0);
  obstacles.push(segment({ h: y + 3, label: "Statue" }, ax, az, bx, bz, 0.72));
}
const bronze = finish("#4d5a45", 0.5, 0.55);
const boulderBase = () => {
  const c = new Clay();
  c.ball(0, -0.05, 0, 1.1, 0.16, 0.46, 0.1).ball(-0.55, 0.12, 0.05, 0.34, 0.26, 0.26, 0.2).ball(-0.1, 0.25, 0, 0.16, 0.52, 0.13, 0.2);
  c.relief((x, y, z) => 0.03 * lumps(x * 5, y * 7, z * 5));
  return c.skin([-1.15, 0, -0.5, 1.15, 0.8, 0.5], 0.06);
};
// Footbridge: a low humped deck of stone over the stream, with rough parapets.
export function footbridge(at, { x, z, yaw }, obstacles) {
  const { kit: k } = at(x, z),
    half = 4.7,
    wide = 1.75;
  const end = (s) => y0(x + cos(yaw) * s, z - sin(yaw) * s),
    left = end(-half - 0.3),
    right = end(half + 0.3);
  const deck = (u) => left + ((right - left) * (u + half)) / (2 * half) + 0.015 + 0.24 * Math.max(0, cos((u / half) * PI * 0.5)) ** 1.5;
  k.push(x, 0, z, yaw);
  k.frames.at(-1).foot = Math.min(left, right) - 0.8;
  // A plain deck for far away, and close by the worn setts laid across it.
  for (let u = -half; u < half - 0.1; u += half / 5) k.box(half / 5 + 0.02, 0.1, 2 * wide, F.rock, u + half / 10, deck(u + half / 10) - 0.085, 0, 0, 0, Math.atan2(deck(u + half / 5) - deck(u), half / 5));
  const course = 0.29;
  for (let u = -half; u < half; u += course) {
    const y = deck(u + course / 2),
      a = Math.atan2(deck(u + course) - deck(u), course);
    for (let v = -wide + 0.02, w; v < wide - 0.05; v += w) {
      w = Math.min(rnd.between(0.28, 0.48), wide - v);
      k.fine(() => k.box(course - 0.014, 0.12, w - 0.014, tint(F.rock, rnd.between(0.8, 1.15)), u + course / 2, y - 0.062 + (rnd() - 0.5) * 0.008, v + w / 2, 0, 0, a, 0.02));
    }
  }
  // Voussoirs of the arch on both faces, spandrels above, and a dark vault.
  const span = 1.9,
    crown = deck(0) - 0.2,
    spring = Math.min(left, right) - 0.75;
  for (const s of [-1, 1]) {
    const n = 13,
      rise = crown - spring,
      ring = (i) => [-cos((PI * i) / n) * (span + 0.12), spring + sin((PI * i) / n) * rise];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = ring(i),
        [bx, by] = ring(i + 1);
      k.box(Math.hypot(bx - ax, by - ay) + 0.03, 0.36, 0.34, tint(F.stone, rnd.between(0.85, 1.12)), (ax + bx) / 2, (ay + by) / 2, s * (wide - 0.12), 0, 0, Math.atan2(by - ay, bx - ax), 0.022);
    }
    // Parapet: coursed blocks with a rounded coping.
    for (let u = -half + 0.05, w; u < half - 0.1; u += w) {
      w = Math.min(rnd.between(0.42, 0.68), half - u);
      const c = u + w / 2,
        a = Math.atan2(deck(c + 0.1) - deck(c - 0.1), 0.2);
      k.box(w + 0.002, 0.42, 0.24, tint(F.stone, rnd.between(0.84, 1.14)), c, deck(c) + 0.16, s * (wide - 0.02), 0, 0, a, 0.024);
      k.box(w + 0.002, 0.1, 0.34, tint(F.stone, rnd.between(0.95, 1.16)), c, deck(c) + 0.41, s * (wide - 0.02), 0, 0, a, 0.035);
      // Spandrel stones down to the bank or the arch.
      const bed = y0(...from(x, z, yaw, c, s * wide)) - 0.3;
      for (let y = deck(c) - 0.14; y > bed; y -= 0.27) {
        const open = Math.abs(c) < span ? spring + Math.sqrt(1 - (c / span) ** 2) * (crown - spring) + 0.2 : -99;
        if (y > open) k.box(w + 0.002, 0.272, 0.22, tint(F.stone, rnd.between(0.78, 1.08)), c, y, s * (wide - 0.04), 0, 0, 0, 0.024);
      }
    }
    for (const e of [-1, 1]) {
      const c = e * (half + 0.12);
      k.box(0.46, 0.95, 0.46, F.stone, c, deck(e * half) + 0.18, s * (wide + 0.02), 0, 0, 0, 0.03);
      k.add(turned([[0.27, 0], [0.27, 0.05], [0.2, 0.1], [0.12, 0.16], [0, 0.2]], 4), F.stone, c, deck(e * half) + 0.655, s * (wide + 0.02), 0, PI / 4);
    }
    const line = [-half - 0.1, -half / 2, 0, half / 2, half + 0.1].map((u) => [...from(x, z, yaw, u, s * wide), deck(Math.max(-half, Math.min(half, u)))]);
    for (let i = 1; i < line.length; i++) obstacles.push(segment({ h: Math.max(line[i][2], line[i - 1][2]) + 0.46, label: "Parapet" }, line[i - 1][0], line[i - 1][1], line[i][0], line[i][1], 0.13));
  }
  const vault = turned([[span, -wide + 0.1], [span, wide - 0.1]], 18, PI);
  // Seen from inside only.
  vault.setIndex([...vault.index.array].reverse());
  k.add(vault, tint(F.mossy, 0.35), 0, spring, 0, PI / 2, 0, -PI / 2, 1, 1, (crown - spring) / span);
  k.pop();
  // The wheels ride on low steps under the hump, each lower than a kerb.
  for (let i = 0; i < 6; i++) {
    const reach = half - i * 0.72 - 0.5;
    const [ax, az] = from(x, z, yaw, -reach, 0),
      [bx, bz] = from(x, z, yaw, reach, 0);
    obstacles.push(segment({ h: (deck(-reach - 0.6) + deck(reach + 0.6)) / 2, label: "Pont", low: true }, ax, az, bx, bz, wide - 0.22));
  }
}

// ---- Crêpe kiosk ----------------------------------------------------------------------------
export function kiosk(at, { x, z }, yaw, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z),
    r = 1.62,
    N = 8,
    A = (2 * PI) / N,
    flat = r * cos(A / 2),
    side = 2 * r * sin(A / 2);
  k.push(x, y, z, yaw);
  k.add(turned([[r + 0.16, 0], [r + 0.16, 0.08], [r + 0.1, 0.1], [0, 0.1]], 8), F.stone, 0, 0, 0, 0, A / 2);
  for (let i = 0; i < N; i++) {
    const a = i * A,
      open = i === 0 || i === 1 || i === N - 1;
    k.push(sin(a) * flat, 0, cos(a) * flat, a);
    k.box(side, 0.92, 0.05, F.green, 0, 0.56, 0);
    k.box(side - 0.24, 0.6, 0.02, F.greenWorn, 0, 0.58, 0.032, 0, 0, 0, 0.008);
    k.box(side - 0.4, 0.44, 0.02, F.green, 0, 0.58, 0.046, 0, 0, 0, 0.008);
    k.box(side, 0.1, 0.07, F.green, 0, 0.13, 0.012);
    if (open) {
      k.box(side + 0.16, 0.045, 0.42, F.oak, 0, 1.05, 0.1);
      // Striped awning on two arms.
      for (let s = 0; s < 6; s++) {
        const w = (side + 0.36) / 6,
          u = (s - 2.5) * w;
        k.box(w, 0.012, 0.98, finish(s % 2 ? "#a3222b" : "#efe5cf", 0.85, 0, "cloth"), u, 2.22, 0.5, 0, 0.42, 0, 0.003);
        k.add(board([[-w / 2, 0], [w / 2, 0], [w / 2, -0.1], [0, -0.17], [-w / 2, -0.1]], 0.01, 0.002), finish(s % 2 ? "#a3222b" : "#efe5cf", 0.85, 0, "cloth"), u, 2.02, 0.95);
      }
      for (const u of [-0.5, 0.5]) k.rod([u, 1.75, 0.03], [u, 2.03, 0.92], 0.011, F.iron, 0.011, 5);
    } else {
      k.box(side, 1.36, 0.045, F.green, 0, 1.72, 0);
      for (const u of [-0.27, 0.27]) k.box(0.44, 1.1, 0.02, F.greenWorn, u, 1.72, 0.028, 0, 0, 0, 0.008);
    }
    k.box(side + 0.06, 0.26, 0.1, F.green, 0, 2.54, 0.01);
    k.box(side + 0.12, 0.035, 0.15, F.gilt, 0, 2.69, 0.02);
    if (i % 2 === 0 && i !== 0) k.add(picture(side - 0.16, 0.13, PRINT.waffle), ink, 0, 2.54, 0.0615);
    k.pop();
    k.push(...on(a + A / 2, r, 0), a + A / 2);
    k.add(turned([[0.075, 0.1], [0.075, 0.24], [0.05, 0.28], [0.044, 2.3], [0.07, 2.36], [0.07, 2.42]], 10), F.green);
    k.pop();
  }
  // Fish-scale zinc dome with ribs and a lantern.
  const dome = [[2.02, 2.7], [2.0, 2.76], [1.72, 2.95], [1.3, 3.2], [0.86, 3.38], [0.5, 3.55], [0.34, 3.8], [0.3, 3.86]];
  k.add(turned(dome, 32), F.zinc);
  for (let i = 0; i < 16; i++) k.tube(dome.slice(1).map(([q, v]) => on((i * PI) / 8, q + 0.012, v + 0.01)), 0.017, F.zinc, 5, 10);
  for (let i = 0; i < 32; i++) k.add(turned([[0.045, 0], [0, 0.09]], 4), F.gilt, ...on((i * PI) / 16, 2.0, 2.76));
  k.add(turned([[0.3, 3.86], [0.36, 3.9], [0.22, 3.96], [0.2, 4.16], [0.27, 4.2], [0.1, 4.36], [0.03, 4.5], [0.05, 4.56], [0.015, 4.62], [0, 4.85]], 16), F.zinc);
  // Counter: two plates, a stack of crêpes, jars, cups, a till and the slate.
  k.route = true;
  k.push(0, 1.075, 1.42);
  for (const u of [-0.3, 0.24]) {
    k.add(turned([[0.2, 0], [0.2, 0.09], [0.17, 0.11], [0.17, 0.12], [0, 0.12]], 24), F.iron, u, 0, 0);
    k.add(turned([[0.155, 0], [0.15, 0.006], [0, 0.008]], 20), finish("#d9a75c", 0.7), u, 0.12, 0);
  }
  k.pop();
  k.push(...on(A, 1.5, 1.075), A);
  for (let i = 0; i < 7; i++) k.add(turned([[0.13, 0], [0.13, 0.008], [0, 0.009]], 16), finish(i % 2 ? "#c98f45" : "#dcae66", 0.8), -0.32 + 0.006 * i, i * 0.0085, 0);
  for (let i = 0; i < 5; i++) k.add(turned([[0.045, 0], [0.047, 0.1], [0.035, 0.125], [0.042, 0.13], [0.042, 0.155], [0, 0.157]], 12), finish(["#5a2413", "#b0701c", "#d8b04a", "#7c1326", "#e8dfc6"][i], 0.18), -0.06 + i * 0.11, 0, 0.03);
  k.pop();
  k.push(...on(-A, 1.5, 1.075), -A);
  for (let i = 0; i < 6; i++) k.add(turned([[0.028, 0], [0.04, 0.1], [0.043, 0.1], [0.03, 0.004]], 10), F.white, -0.3 + (i % 3) * 0.095, 0, -0.03 + (i > 2) * 0.1);
  k.box(0.24, 0.2, 0.2, F.iron, 0.2, 0.1, 0);
  k.pop();
  k.route = false;
  k.push(0, 2.54, flat + 0.075);
  k.box(1.5, 0.21, 0.03, F.gilt, 0, 0, 0);
  k.add(picture(1.44, 0.18, PRINT.sign), ink, 0, 0, 0.0165);
  k.pop();
  // Lit from within; a dark back wall keeps the depth.
  k.box(1.6, 1.4, 0.02, tint(F.dark, 0.5), 0, 1.7, -0.75);
  k.box(1.5, 0.03, 0.3, F.oak, 0, 1.6, -0.6).box(1.5, 0.03, 0.3, F.oak, 0, 2, -0.6);
  for (let i = 0; i < 12; i++) k.add(turned([[0.04, 0], [0.04, 0.14], [0.015, 0.2], [0.018, 0.25], [0, 0.25]], 9), finish(["#234a2c", "#7a3a14", "#c9b06a"][i % 3], 0.15), -0.62 + (i % 6) * 0.24, i < 6 ? 1.615 : 2.015, -0.6);
  k.add(new THREE.IcosahedronGeometry(0.07, 1), glow, 0, 2.3, 0);
  k.pop();
  obstacles.push({ x, z, radius: r + 0.1, w: 2 * r, d: 2 * r, h: y + 3.4, label: "Kiosque" });
  // Slate on the ground.
  const [mx, mz] = from(x, z, yaw, 2.15, 1.9);
  k.push(mx, y0(mx, mz), mz, yaw + 0.35);
  for (const s of [-1, 1]) {
    k.push(0, 0, s * 0.17, s > 0 ? 0 : PI, 1, -0.17);
    k.box(0.66, 0.95, 0.03, F.oak, 0, 0.5, 0);
    k.add(picture(0.58, 0.82, PRINT.menu), ink, 0, 0.52, 0.0165);
    k.pop();
  }
  k.pop();
  obstacles.push({ x: mx, z: mz, radius: 0.24, w: 0.5, d: 0.5, h: y0(mx, mz) + 0.95, label: "Ardoise" });
  // Three standing tables and the poles that carry the string lights.
  const poles = [];
  for (const [u, v] of [[-3.6, 1.6], [-2.6, 4.6], [2.7, 4.6], [3.9, 1.2]]) {
    const [px, pz] = from(x, z, yaw, u, v),
      py = y0(px, pz);
    k.push(px, py, pz);
    k.rod([0, 0, 0], [0, 2.95, 0], 0.036, F.green, 0.026, 8);
    k.add(turned([[0.12, 0], [0.12, 0.04], [0.05, 0.1], [0.04, 0.2]], 12), F.green);
    k.add(turned([[0.03, 2.93], [0.05, 2.97], [0.03, 3.02], [0, 3.05]], 8), F.gilt);
    k.pop();
    poles.push([px, py + 2.93, pz]);
    obstacles.push({ x: px, z: pz, radius: 0.06, w: 0.12, d: 0.12, h: py + 2.9, label: "Mât" });
  }
  const crown = [-1, 0.2, 1].map((a) => {
    const [px, pz] = from(x, z, yaw, sin(a) * 1.95, cos(a) * 1.95);
    return [px, y + 2.82, pz];
  });
  garland(k, crown[0], poles[0]);
  garland(k, poles[0], poles[1]);
  garland(k, crown[1], poles[1]);
  garland(k, poles[1], poles[2]);
  garland(k, crown[1], poles[2]);
  garland(k, poles[2], poles[3]);
  garland(k, crown[2], poles[3]);
  for (const [u, v] of [[-2.9, 2.7], [2.6, 3.1]]) {
    const [px, pz] = from(x, z, yaw, u, v),
      py = y0(px, pz);
    k.push(px, py, pz);
    k.add(turned([[0.24, 0], [0.24, 0.015], [0.06, 0.05], [0.028, 0.09], [0.028, 0.68], [0.08, 0.71], [0.34, 0.715], [0.345, 0.73], [0.34, 0.742], [0, 0.744]], 24), F.green);
    k.add(turned([[0.03, 0.744], [0.042, 0.83], [0.045, 0.83], [0.032, 0.75]], 10), F.white, 0.12, 0, 0.05);
    k.add(turned([[0.06, 0.744], [0.09, 0.756], [0.085, 0.757], [0, 0.75]], 14), F.white, -0.1, 0, -0.06);
    k.pop();
    obstacles.push({ x: px, z: pz, radius: 0.32, w: 0.64, d: 0.64, h: py + 0.74, label: "Table" });
  }
}
// Bulbs on a sagging wire.
function garland(k, a, b, sag = 0.35) {
  const A = V(...a),
    B = V(...b),
    p = (t) => A.clone().lerp(B, t).add(V(0, -4 * sag * t * (1 - t), 0)),
    n = Math.max(3, Math.round(A.distanceTo(B) / 0.42));
  k.tube([p(0), p(0.25), p(0.5), p(0.75), p(1)], 0.006, F.iron, 4, 12);
  const bulb = turned([[0, -0.085], [0.022, -0.075], [0.032, -0.05], [0.02, -0.02], [0.012, 0]], 6);
  for (let i = 1; i < n; i++) {
    const q = p(i / n);
    k.add(turned([[0.014, -0.02], [0.014, 0.012]], 5), F.iron, q.x, q.y - 0.012, q.z);
    k.add(bulb, glow, q.x, q.y - 0.03, q.z);
  }
}

// ---- Bandstand ------------------------------------------------------------------------------------
export function bandstand(at, { x, z }, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z),
    R = 3.9,
    N = 8,
    A = (2 * PI) / N,
    H = 3.05;
  k.push(x, y, z, A / 2);
  // One low step, so wheels can roll in from any side that is open.
  k.add(turned([[R + 0.42, 0], [R + 0.42, 0.12], [R + 0.36, 0.16], [R + 0.1, 0.16]], N), F.pale);
  k.add(turned([[R + 0.1, 0.16], [0, 0.165]], N), F.larch);
  for (let i = 0; i < 34; i++) {
    const u = (i - 16.5) * 0.232,
      l = Math.sqrt(Math.max(0, (R * 0.93) ** 2 - u * u));
    if (l > 0.2) k.box(0.009, 0.004, 2 * l, finish("#2b2118", 1), u, 0.167, 0, 0, 0, 0, 0.001);
  }
  const scroll = (pts, r = 0.013) => k.fine(() => k.tube(pts, r, F.green, 4, pts.length * 2));
  for (let i = 0; i < N; i++) {
    const a = i * A,
      flat = R * cos(A / 2),
      w = 2 * R * sin(A / 2);
    // Slender iron column with collars and a flared capital.
    k.push(...on(a, R, 0.16), a);
    k.add(turned([[0.13, 0], [0.13, 0.1], [0.085, 0.14], [0.085, 0.75], [0.11, 0.79], [0.07, 0.84], [0.052, 0.95], [0.046, 2.45], [0.075, 2.5], [0.05, 2.55], [0.1, 2.78], [0.13, 2.8], [0.13, 2.89]], 14), F.green);
    k.add(turned([[0.076, 2.485], [0.09, 2.5], [0.076, 2.515]], 14), F.gilt);
    k.pop();
    obstacles.push({ x: x + sin(a + A / 2) * R, z: z + cos(a + A / 2) * R, radius: 0.12, w: 0.24, d: 0.24, h: y + H, label: "Colonne" });
    k.push(...on(a + A / 2, flat, 0.16), a + A / 2);
    // Frieze, with brackets curling into the columns.
    k.box(w, 0.06, 0.06, F.green, 0, 2.86, 0).box(w - 0.1, 0.035, 0.04, F.green, 0, 2.5, 0);
    for (let n = 0; n < 11; n++) {
      const u = (n - 5) * (w / 11.6);
      scroll([[u - 0.09, 2.52, 0], [u - 0.1, 2.66, 0], [u, 2.8, 0], [u + 0.1, 2.66, 0], [u + 0.09, 2.52, 0]], 0.009);
    }
    for (const s of [-1, 1]) scroll([[s * (w / 2 - 0.06), 2.02, 0], [s * (w / 2 - 0.1), 2.3, 0], [s * (w / 2 - 0.42), 2.49, 0], [s * (w / 2 - 0.52), 2.4, 0], [s * (w / 2 - 0.42), 2.33, 0], [s * (w / 2 - 0.36), 2.4, 0]], 0.014);
    // Railing between the ways in: you can ride straight through, north to south or east to west.
    if (i % 2 === 0) {
      k.box(w - 0.14, 0.05, 0.075, F.green, 0, 0.98, 0, 0, 0, 0, 0.018).box(w - 0.14, 0.03, 0.03, F.green, 0, 0.14, 0);
      for (let n = 0; n < 9; n++) {
        const u = (n - 4) * ((w - 0.2) / 9);
        scroll([[u - 0.12, 0.15, 0], [u - 0.03, 0.4, 0], [u + 0.1, 0.62, 0], [u, 0.8, 0], [u - 0.08, 0.68, 0], [u - 0.01, 0.6, 0]], 0.01);
        k.rod([u + 0.14, 0.14, 0], [u + 0.14, 0.97, 0], 0.009, F.green, 0.009, 5);
      }
      const b = a + A;
      obstacles.push(segment({ h: y + 1.15, label: "Balustrade" }, x + sin(b - A / 2) * R, z + cos(b - A / 2) * R, x + sin(b + A / 2) * R, z + cos(b + A / 2) * R, 0.05));
    }
    k.pop();
  }
  // Bell-shaped zinc roof, boarded underneath, with a gilded lyre on top.
  const roof = [[R + 0.52, H + 0.02], [R + 0.5, H + 0.1], [R * 0.78, H + 0.42], [R * 0.5, H + 0.95], [R * 0.24, H + 1.42], [0.42, H + 1.62], [0.4, H + 1.7]];
  k.add(turned(roof, N), F.zinc);
  const under = turned([[R + 0.48, H + 0.02], [R * 0.5, H + 0.42], [0.1, H + 0.62]], N);
  under.setIndex([...under.index.array].reverse());
  under.attributes.normal.array.forEach((v, i, all) => (all[i] = -v));
  k.add(under, F.larch);
  for (let i = 0; i < N; i++) {
    k.tube(roof.slice(1).map(([q, v]) => on(i * A, q, v + 0.012)), 0.035, F.zinc, 6, 12);
    for (let n = 1; n < 5; n++) {
      const a = i * A + (n / 5) * A,
        e = cos(A / 2) / cos(a - i * A - A / 2);
      k.fine(() => k.tube(roof.slice(1, -1).map(([q, v]) => on(a, q * e, v + 0.008)), 0.012, F.zinc, 3, 6));
    }
    k.push(...on((i + 0.5) * A, (R + 0.51) * cos(A / 2), H + 0.03), (i + 0.5) * A);
    const w = 2 * (R + 0.5) * sin(A / 2),
      n = 9,
      fringe = new THREE.Shape();
    fringe.moveTo(-w / 2, 0.06);
    for (let q = 0; q < n; q++) {
      const u = -w / 2 + (q * w) / n;
      fringe.lineTo(u + 0.01, -0.07);
      fringe.quadraticCurveTo(u + w / n / 2, -0.24, u + w / n - 0.01, -0.07);
    }
    fringe.lineTo(w / 2, 0.06);
    k.add(board(fringe, 0.016, 0, 3), F.cream);
    for (let q = 0; q < 7; q++) k.add(new THREE.IcosahedronGeometry(0.032, 0), glow, (q - 3) * (w / 7), -0.02, 0.05);
    k.pop();
  }
  k.add(turned([[0.42, H + 1.68], [0.46, H + 1.72], [0.3, H + 1.8], [0.28, H + 2.02], [0.36, H + 2.06], [0.12, H + 2.26], [0.05, H + 2.42], [0, H + 2.44]], 16), F.zinc);
  k.push(0, H + 2.42, 0);
  for (const s of [-1, 1]) k.tube([[s * 0.02, 0, 0], [s * 0.17, 0.1, 0], [s * 0.15, 0.3, 0], [s * 0.1, 0.42, 0], [s * 0.2, 0.52, 0]], 0.018, F.gilt, 5, 12);
  k.rod([-0.13, 0.42, 0], [0.13, 0.42, 0], 0.012, F.gilt);
  for (let i = -2; i < 3; i++) k.rod([i * 0.03, 0.04, 0], [i * 0.03, 0.42, 0], 0.004, F.gilt, 0.004, 4);
  k.pop();
  k.pop();
  // Two music stands and folding chairs, left out in the corners after a rehearsal.
  k.push(x, y + 0.165, z);
  for (const [u, v, r] of [[-1.6, 1.9, 0.3], [1.7, -1.1, -0.5]]) {
    k.push(u, 0, v, r);
    for (let i = 0; i < 3; i++) k.rod([0, 0.3, 0], on(i * 2.09, 0.24, 0.01), 0.009, F.iron, 0.009, 5);
    k.rod([0, 0.28, 0], [0, 1.08, 0], 0.01, F.iron, 0.008, 6);
    k.box(0.5, 0.34, 0.008, F.iron, 0, 1.2, 0.02, 0, -0.35).box(0.42, 0.28, 0.006, F.white, 0.01, 1.215, 0.034, 0, -0.35);
    k.pop();
    k.push(u, 0, v - 0.75, r).fine(() => chairShape(k)).pop();
  }
  k.pop();
  obstacles.push({ x, z, radius: R + 0.3, w: 2 * R, d: 2 * R, h: y + 0.165, label: "Kiosque à musique", low: true });
}

// ---- Playground -----------------------------------------------------------------------------------------
export function playground(at, { x, z, r }, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z),
    solid = (u, v, radius, h, label) => obstacles.push({ x: x + u, z: z + v, radius, w: radius * 2, d: radius * 2, h: y + h, label });
  k.push(x, y, z);
  // Soft floor: warm rubber with two paler islands.
  const floor = (cx, cz, a, look, lift) => {
    const outline = Array.from({ length: 49 }, (_, i) => {
      const t = (i / 48) * 2 * PI,
        q = a * (1 + 0.09 * sin(t * 3 + cx) + 0.05 * sin(t * 5));
      return [cx + sin(t) * q, lift, cz + cos(t) * q];
    });
    const pos = [cx, lift, cz],
      index = [];
    outline.forEach((p, i) => {
      pos.push(...p);
      if (i) index.push(0, i, i + 1);
    });
    k.add(shape(pos, pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), null, index), look);
  };
  floor(0.4, 0, r * 0.8, finish("#7d4a39", 0.95), 0.012);
  floor(-3, -2.6, 2.7, finish("#a98657", 0.95), 0.02);
  floor(3.4, 2.2, 2.3, finish("#5d7478", 0.95), 0.02);
  const robinia = tint(F.larch, 0.92),
    pole = (a, b, q = 0.065) => {
      const m = a.map((v, i) => (v + b[i]) / 2 + (i === 1 ? 0 : (rnd() - 0.5) * 0.07));
      k.tube([a, m, b], [q * 1.08, q, q * 0.9], robinia, 8, 6);
    };
  // Swings: rough-peeled robinia posts, chains and rubber seats.
  k.push(-3, 0, -2.6, 0.5);
  for (const u of [-1.7, 1.7]) for (const v of [-0.95, 0.95]) pole([u * 1.06, 0, v], [u, 2.45, v * 0.05], 0.07);
  pole([-1.95, 2.46, 0], [1.95, 2.44, 0], 0.075);
  for (const [u, swing] of [[-0.72, 0.16], [0.72, -0.07]]) {
    const s = sin(swing),
      c = cos(swing);
    for (const q of [-0.21, 0.21]) {
      k.rod([u + q, 2.4, 0], [u + q, 2.4 - 1.92 * c, 1.92 * s], 0.0065, F.steel, 0.0065, 4);
      k.add(turned([[0.03, -0.03], [0.036, 0], [0.03, 0.03]], 8), F.steel, u + q, 2.4, 0);
    }
    k.box(0.48, 0.035, 0.19, F.iron, u, 2.4 - 1.94 * c, 1.94 * s, 0, -swing, 0, 0.012);
  }
  k.pop();
  for (const [u, v] of [[-1.7, -0.95], [-1.7, 0.95], [1.7, -0.95], [1.7, 0.95]]) solid(-3 + cos(0.5) * u + sin(0.5) * v, -2.6 - sin(0.5) * u + cos(0.5) * v, 0.09, 2.4, "Portique");
  // Tower with a shingled roof, a slide, a net and a ladder.
  k.push(3, 0, -2.4, -0.7);
  for (const u of [-0.62, 0.62]) for (const v of [-0.62, 0.62]) pole([u, 0, v], [u * 0.95, 2.75, v * 0.95], 0.07);
  for (let i = 0; i < 9; i++) k.box(1.32, 0.045, 0.142, robinia, 0, 1.3, (i - 4) * 0.148);
  for (const v of [-0.64, 0.64]) for (let i = 0; i < 7; i++) if (v < 0) k.box(0.15, 0.62 + 0.05 * sin(i * 4), 0.03, tint(robinia, 0.9 + 0.05 * i), (i - 3) * 0.175, 1.62, v, 0, 0, (rnd() - 0.5) * 0.06);
  for (let i = 0; i < 4; i++) {
    k.push(0, 0, 0, (i * PI) / 2);
    for (let j = 0; j < 7; j++) {
      const w = 1.75 * (1 - j / 7.4);
      k.box(w, 0.022, 0.24, tint(finish("#74553a", 0.85, 0, "wood"), 0.85 + 0.3 * rnd()), 0, 2.72 + j * 0.125, 0.86 - j * 0.118, 0, 0.8, 0, 0.006);
    }
    k.pop();
  }
  // Slide: a polished chute that flattens out before the ground.
  const run = [[0, 1.32, 0.62], [0, 1.28, 0.85], [0, 0.82, 1.55], [0, 0.42, 2.2], [0, 0.27, 2.62], [0, 0.25, 2.95]].map((p) => V(...p)),
    path = new THREE.CatmullRomCurve3(run).getPoints(16),
    pos = [],
    nor = [],
    index = [];
  path.forEach((p, i) => {
    const q = path[Math.min(16, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize();
    [[-0.26, 0.17], [-0.235, 0.03], [-0.17, 0], [0.17, 0], [0.235, 0.03], [0.26, 0.17]].forEach(([u, h], j) => {
      pos.push(p.x + u, p.y + h * q.z, p.z - h * q.y);
      const lean = [0.9, 0.7, 0.15, -0.15, -0.7, -0.9][j],
        m = Math.sqrt(1 - lean * lean);
      nor.push(lean, m * q.z, -m * q.y);
      if (i < 16 && j < 5) {
        const o = i * 6 + j;
        index.push(o, o + 6, o + 1, o + 1, o + 6, o + 7);
        index.push(o + 1, o + 6, o, o + 7, o + 6, o + 1);
      }
    });
  });
  k.add(shape(pos, nor, null, index), F.steel);
  for (const s of [-1, 1]) k.tube(path.filter((_, i) => i % 2 === 0).map((p) => [p.x + s * 0.265, p.y + 0.17, p.z]), 0.022, F.red, 6, 14);
  k.rod([0.2, 0, 2.3], [0.2, 0.38, 2.3], 0.02, F.steel).rod([-0.2, 0, 2.3], [-0.2, 0.38, 2.3], 0.02, F.steel);
  for (let i = 0; i < 5; i++) k.rod([0.72 + (4 - i) * 0.09, 0.2 + i * 0.25, -0.36], [0.72 + (4 - i) * 0.09, 0.2 + i * 0.25, 0.36], 0.024, robinia, 0.024, 6);
  for (const v of [-0.4, 0.4]) pole([1.14, 0, v], [0.66, 1.36, v], 0.04);
  // Climbing net.
  for (let i = 0; i < 6; i++) {
    const v = (i - 2.5) * 0.23;
    k.rod([-0.66, 1.3, v], [-1.75, 0.02, v * 1.25], 0.011, finish("#b03a2a", 0.8), 0.011, 5);
    const t = (i + 0.5) / 6;
    k.rod([-0.66 - 1.09 * t, 1.3 - 1.28 * t, -0.62 * (1 + 0.2 * t)], [-0.66 - 1.09 * t, 1.3 - 1.28 * t, 0.62 * (1 + 0.2 * t)], 0.011, finish("#b03a2a", 0.8), 0.011, 5);
  }
  k.pop();
  solid(3, -2.4, 0.95, 2.8, "Cabane");
  {
    const [ax, az] = from(x + 3, z - 2.4, -0.7, 0, 0.9),
      [bx, bz] = from(x + 3, z - 2.4, -0.7, 0, 2.7);
    obstacles.push(segment({ h: y + 0.6, label: "Toboggan" }, ax, az, bx, bz, 0.24));
  }
  // Spring animals: a duck and a small horse, cut from painted board.
  const spring = (u, v, turn, draw, look) => {
    k.push(u, 0, v, turn);
    k.tube(Array.from({ length: 41 }, (_, i) => [0.085 * sin(i * 0.95), 0.03 + i * 0.0092, 0.085 * cos(i * 0.95)]), 0.013, F.iron, 5, 90);
    k.box(0.5, 0.035, 0.2, F.iron, 0, 0.42, 0);
    const s = new THREE.Shape();
    draw(s);
    for (const w of [-0.11, 0.11]) k.add(board(s, 0.028, 0.006, 8), look, 0, 0.44, w);
    k.box(0.28, 0.035, 0.24, F.oak, -0.05, 0.7, 0, 0, 0, 0, 0.012);
    k.rod([0.2, 0.86, -0.2], [0.2, 0.86, 0.2], 0.014, F.steel);
    k.rod([0.08, 0.53, -0.24], [0.08, 0.53, 0.24], 0.014, F.steel);
    k.pop();
    solid(u, v, 0.28, 0.85, "Jeu à ressort");
  };
  spring(2.6, 2.6, 0.8, (s) => {
    s.moveTo(-0.44, 0.24);
    s.bezierCurveTo(-0.4, 0, 0.1, -0.03, 0.24, 0.05);
    s.bezierCurveTo(0.38, 0.13, 0.34, 0.3, 0.3, 0.38);
    s.bezierCurveTo(0.44, 0.4, 0.5, 0.45, 0.48, 0.5);
    s.bezierCurveTo(0.42, 0.62, 0.2, 0.68, 0.13, 0.52);
    s.bezierCurveTo(0.08, 0.4, 0.14, 0.3, 0.02, 0.26);
    s.bezierCurveTo(-0.16, 0.22, -0.34, 0.28, -0.44, 0.24);
  }, finish("#e0a92e", 0.35));
  spring(4.4, 1.5, -0.5, (s) => {
    s.moveTo(-0.4, 0.02);
    s.lineTo(0.24, 0.02);
    s.bezierCurveTo(0.26, 0.2, 0.3, 0.28, 0.36, 0.38);
    s.bezierCurveTo(0.46, 0.4, 0.52, 0.42, 0.5, 0.5);
    s.bezierCurveTo(0.4, 0.62, 0.28, 0.68, 0.24, 0.72);
    s.bezierCurveTo(0.08, 0.66, 0.06, 0.42, 0, 0.3);
    s.bezierCurveTo(-0.16, 0.24, -0.3, 0.32, -0.42, 0.26);
    s.bezierCurveTo(-0.52, 0.16, -0.46, 0.06, -0.4, 0.02);
  }, finish("#2f6a8f", 0.35));
  // Sandpit rimmed with logs.
  k.push(-1.6, 0, 3.4, 0.2);
  k.add(turned([[1.35, 0.05], [0.9, 0.12], [0.3, 0.2], [0, 0.17]], 26), finish("#c9ab78", 1, 0, "earth"));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 2 * PI,
      b = a + (2 * PI) / 10 - 0.03;
    k.rod(on(a, 1.42, 0.1), on(b, 1.42, 0.1), 0.115, robinia, 0.11, 9);
  }
  k.add(turned([[0.07, 0], [0.095, 0.15], [0.1, 0.15], [0.08, 0.01]], 14), F.red, 0.5, 0.14, 0.2, 0.5, 0, 0.2);
  k.pop();
  obstacles.push({ x: x - 1.6, z: z + 3.4, radius: 1.5, w: 3, d: 3, h: y + 0.2, label: "Bac à sable", low: true });
  k.pop();
}

// ---- Lunch on the grass -------------------------------------------------------------------------------
export function picnic(at, x, z, yaw) {
  const { kit: k } = at(x, z),
    n = 14,
    pos = [],
    nor = [],
    uv = [],
    index = [];
  const cloth = (u, v) => y0(...from(x, z, yaw, u, v)) + 0.055 + 0.03 * Math.abs(lumps(u * 2.6, 1, v * 2.6)) + 0.02 * lumps(u * 7, 2, v * 7) - (Math.max(Math.abs(u), Math.abs(v)) > 0.86 ? 0.045 : 0);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const u = (i / n - 0.5) * 1.8 + 0.03 * sin(j * 1.3),
        v = (j / n - 0.5) * 1.8 + 0.03 * sin(i * 1.7),
        e = 0.03;
      pos.push(u, cloth(u, v), v);
      const g = [cloth(u - e, v) - cloth(u + e, v), 2 * e, cloth(u, v - e) - cloth(u, v + e)],
        l = Math.hypot(...g);
      nor.push(g[0] / l, g[1] / l, g[2] / l);
      const [a, b, c, d] = PRINT.cloth;
      uv.push(a + ((c - a) * i) / n, b + ((d - b) * j) / n);
      if (i < n && j < n) {
        const o = j * (n + 1) + i;
        index.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2);
      }
    }
  k.push(x, 0, z, yaw);
  k.frames.at(-1).foot = -99;
  k.add(shape(pos, nor, uv, index), finish("#ffffff", 0.95, 0, "print"));
  const put = (u, v, draw, turn = 0) => {
    k.push(u, cloth(u, v), v, turn);
    draw();
    k.pop();
  };
  // Wicker basket woven from tubes, lid ajar.
  put(-0.55, -0.45, () => {
    for (let i = 0; i < 9; i++) k.tube(Array.from({ length: 13 }, (_, j) => [0.2 * (1 + i * 0.012) * sin((j / 12) * 2 * PI) + 0.006 * sin(j * PI + i * PI), 0.015 + i * 0.024, 0.14 * (1 + i * 0.012) * cos((j / 12) * 2 * PI)]), 0.013, tint(F.oak, 1.1 + 0.15 * (i % 2)), 5, 26);
    k.tube([[-0.2, 0.2, 0], [-0.16, 0.36, 0], [0, 0.42, 0], [0.16, 0.36, 0], [0.2, 0.2, 0]], 0.014, F.oak, 6, 14);
    k.add(turned([[0.2, 0], [0.19, 0.012], [0, 0.03]], 20), F.oak, 0.16, 0.2, 0.05, 0.2, 0, -0.7, 1, 1, 0.7);
  }, 0.4);
  put(0.1, -0.3, () => k.add(turned([[0.036, 0], [0.038, 0.02], [0.038, 0.18], [0.014, 0.24], [0.014, 0.3], [0.016, 0.3], [0, 0.31]], 14), finish("#15291a", 0.12)));
  put(0.24, -0.16, () => k.add(turned([[0.03, 0], [0.004, 0.006], [0.004, 0.07], [0.03, 0.1], [0.034, 0.15], [0.03, 0.15]], 12), finish("#a8b4b2", 0.05, 0.1)));
  for (const [u, v] of [[0.4, 0.35], [-0.2, 0.45]])
    put(u, v, () => {
      k.add(turned([[0.06, 0], [0.115, 0.014], [0.113, 0.018], [0, 0.008]], 22), F.white);
      k.add(new THREE.IcosahedronGeometry(0.036, 2), finish("#a02a22", 0.3), 0.03, 0.04, 0);
      k.add(turned([[0.05, 0], [0.05, 0.02], [0, 0.03]], 12), finish("#e4cf96", 0.6), -0.04, 0.015, 0.02);
    });
  put(0.15, 0.1, () => {
    const loaf = pipe([[-0.27, 0.028, 0], [-0.1, 0.032, 0.012], [0.1, 0.032, 0], [0.28, 0.028, 0.008]], (t) => 0.034 * Math.min(1, 3.2 * Math.sin(PI * Math.min(0.97, Math.max(0.03, t)))) * (1 + 0.08 * Math.abs(sin(t * 16))), 9, 22);
    k.add(loaf, finish("#b9752f", 0.75, 0, "earth"));
  }, 0.5);
  put(-0.45, 0.2, () => k.box(0.15, 0.02, 0.21, F.blue, 0, 0.012, 0, 0.3).box(0.15, 0.012, 0.2, F.white, 0.02, 0.028, 0.01, 0.5), 0.3);
  // Two cushions and a folded plaid beside the cloth.
  for (const [u, v, c, t] of [[-1.15, 0.3, "#2d5560", 0.2], [1.12, -0.25, "#a8643a", -0.5]])
    put(u, v, () => {
      const c0 = new Clay();
      c0.mass((a, b, c) => Math.hypot(Math.max(0, Math.abs(a) - 0.15), Math.max(0, Math.abs(c) - 0.15), b * 1.7) - 0.075, 0.01);
      k.add(c0.skin([-0.27, -0.1, -0.27, 0.27, 0.1, 0.27], 0.04), finish(c, 0.95, 0, "cloth"), 0, 0.05, 0);
    }, t);
  k.pop();
}
// Pergola of round stone columns under crossed oak beams; returns where vines may climb.
export function pergola(at, { x, z }, turn, obstacles) {
  const { kit: k } = at(x, z),
    y = y0(x, z),
    R = 3.1,
    vines = [];
  k.push(x, y, z, turn);
  for (let i = 0; i < 6; i++) {
    const a = ((i - 2.5) / 6) * PI * 1.45;
    k.push(...on(a, R), a);
    k.box(0.5, 0.12, 0.5, F.pale, 0, 0.06, 0, 0, 0, 0, 0.02);
    k.add(turned([[0.23, 0.12], [0.24, 0.17], [0.2, 0.22], [0.185, 0.28], [0.19, 1.2], [0.16, 2.2], [0.2, 2.24], [0.17, 2.28], [0.24, 2.36]], 18), F.pale);
    k.box(0.5, 0.09, 0.5, F.pale, 0, 2.4, 0, 0, 0, 0, 0.015);
    k.box(0.12, 0.16, 1.5, F.oak, 0, 2.66, 0.05, 0, 0, 0, 0.02);
    k.pop();
    const p = from(x, z, turn, ...[sin(a) * R, cos(a) * R]);
    vines.push([...p, y]);
    obstacles.push({ x: p[0], z: p[1], radius: 0.24, w: 0.48, d: 0.48, h: y + 2.4, label: "Colonne" });
  }
  for (const [q, v] of [[R - 0.35, 2.52], [R + 0.3, 2.52], [R - 0.02, 2.78]])
    for (let i = 0; i < 5; i++) {
      const a = ((i - 2.62) / 6) * PI * 1.45,
        b = ((i - 1.38) / 6) * PI * 1.45;
      const A = on(a, q, v),
        B = on(b, q, v);
      k.push((A[0] + B[0]) / 2, v, (A[2] + B[2]) / 2, (a + b) / 2);
      k.box(Math.hypot(A[0] - B[0], A[2] - B[2]), 0.13, 0.09, F.oak, 0, 0, 0, 0, 0, 0, 0.015);
      k.pop();
    }
  k.pop();
  return vines;
}
