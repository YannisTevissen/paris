import { avenues, at, cemetery } from "./avenues.js";
import { map } from "./geodata.js";
import { grade, groundHeight } from "./terrain.js";
import { skin, shade } from "./kit.js";
import { front } from "./fronts.js";
import * as T from "./trades.js";
// Where the ride ends and the town does not. Every avenue is closed by
// something a city really puts there, and past it the street goes on: road,
// pavements, trees and house fronts, to a cross street that shuts the view.
const { rand } = T;
const stone = skin("#cbbda2", { layer: "ashlar", scale: 0.86 }),
  coping = skin("#b8ae9c", { layer: "render" }),
  tomb = skin("#a8a69c", { layer: "render" }),
  iron = skin("#1f2b25", { layer: "railing", rough: 1.1, metal: 0.4, foot: false }),
  bar = skin("#1f2b25", { rough: 1, metal: 0.4 }),
  yew = skin("#5f7350", { layer: "leaves", rough: 1.15, foot: false }),
  ivy = skin("#6d8450", { layer: "leaves", rough: 1.1, foot: false });

// Puts draw() every `step` metres from a to b, x running along the line.
function run(K, [ax, az], [bx, bz], step, draw) {
  const L = Math.hypot(bx - ax, bz - az),
    n = Math.max(1, Math.round(L / step)),
    ry = -Math.atan2(bz - az, bx - ax);
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) / n;
    K.on(ax + (bx - ax) * q, az + (bz - az) * q, ry);
    draw(L / n, i, n);
    K.pop();
  }
}
// The line itself: nobody squeezes between two panels.
function hold(K, a, b, h, label) {
  K.push(0, 0, 0);
  K.ground = Math.max(groundHeight(...a), groundHeight(...b));
  K.rod(...a, ...b, 0.03, h, label).pop();
}
const railings = (K, a, b) => {
  run(K, a, b, 2.1, (w) => T.crowdBarrier(K, w - 0.04));
  hold(K, a, b, 1.1, "Barrière");
};
const palisade = (K, a, b, tint) => {
  run(K, a, b, 2, (w) => T.siteFence(K, w, tint));
  hold(K, a, b, 2.05, "Palissade");
};
const on = (K, a, s, t, turn, draw) => {
  K.on(...at(avenues[a], s, t), avenues[a].yaw + turn);
  draw();
  K.pop();
};
const { PI } = Math;

// ---- What stops you, avenue by avenue ----
function stops(K) {
  // Wilson: the market has the street; barriers and a no-entry sign keep it.
  const w = [at(avenues.wilson, 163, -19), at(avenues.wilson, 163, 24)];
  railings(K, ...w);
  for (const t of [-14.4, 4.4, 15.6]) on(K, "wilson", 162, t, -PI / 2, () => T.signPost(K, ["noEntry"]));
  for (let s = 168; s < 236; s += 4.7)
    for (const [t, turn] of [[-11.4, 0], [-1.6, PI], [1.2, 0], [15.5, PI], [21.6, PI]])
      if (rand() < 0.86) on(K, "wilson", s, t, turn, () => T.stall(K, 4.2));

  // Kléber: a water main is being relaid under the crossroads.
  palisade(K, at(avenues.kleber, 159, -12.4), at(avenues.kleber, 159, -4.4), "#8fa39a");
  palisade(K, at(avenues.kleber, 159, 10.6), at(avenues.kleber, 159, 21.8), "#8fa39a");
  const k = [at(avenues.kleber, 159, -4.4), at(avenues.kleber, 159, 10.6)];
  run(K, ...k, 1.7, (len) => T.boardBarrier(K, len - 0.06));
  hold(K, ...k, 1, "Barrière de chantier");
  on(K, "kleber", 158, -5.2, -PI / 2, () => T.signPost(K, ["works", "detour"], 0.7));
  on(K, "kleber", 166.5, 4.5, 2.5, () => T.digger(K));
  on(K, "kleber", 164.6, -0.4, 0, () => T.spoil(K, 1.9, 1.15));
  on(K, "kleber", 170, 8, 0, () => T.spoil(K, 2.3, 1.3, "#8f8273"));
  on(K, "kleber", 165, 9.4, 1.2, () => T.cabinet(K));
  pipes(K, "kleber", 168, -1);

  // Poincaré: facade works take the whole width.
  palisade(K, at(avenues.poincare, 119, -12), at(avenues.poincare, 119, 12), "#c9c4b6");
  on(K, "poincare", 117.4, 2.4, -PI / 2, () => T.signPost(K, ["works"], 0.7));
  for (const [s, t] of [[117.2, -2.2], [116.9, 0.2], [117.3, 4.6]]) on(K, "poincare", s, t, 0, () => T.cone(K, 0, 0));
  on(K, "poincare", 127, -7.2, 0, () => T.skip(K));

  // Eylau: given back to people on foot, behind barriers and trees in tubs.
  railings(K, at(avenues.eylau, 97, -17.4), at(avenues.eylau, 97, 18.2));
  for (const t of [-13.6, -5, 0, 5, 13.8]) on(K, "eylau", 98.6, t, 0, () => T.tub(K, 0.66));
  on(K, "eylau", 96.2, 2.4, -PI / 2, () => T.signPost(K, ["noEntry"]));
  for (const s of [102, 107]) for (const t of [-4.4, 4.4]) on(K, "eylau", s, t, PI / 2, () => T.planter(K, 1.6, { bloom: "#d85f74" }));

  // Mandel: new trees going in, the central walk fenced off with the road.
  palisade(K, at(avenues.mandel, 121, -30.8), at(avenues.mandel, 121, -14.6), "#8fa39a");
  const m = [at(avenues.mandel, 121, -14.6), at(avenues.mandel, 121, 12.4)];
  run(K, ...m, 1.7, (len) => T.boardBarrier(K, len - 0.06));
  hold(K, ...m, 1, "Barrière de chantier");
  palisade(K, at(avenues.mandel, 121, 12.4), at(avenues.mandel, 121, 28.4), "#8fa39a");
  on(K, "mandel", 119.6, 4.2, -PI / 2, () => T.signPost(K, ["works", "detour"], 0.7));
  on(K, "mandel", 126, -1.2, 0.8, () => T.spoil(K, 1.7, 0.9, "#6d5a45"));
  on(K, "mandel", 131, 7.5, 2.9, () => T.digger(K));
  for (const t of [-8.6, -3.8, 1.2]) on(K, "mandel", 124.4, t, 0, () => T.tub(K, 0.55));
  railings(K, at(avenues.greuze, 9, -5.3), at(avenues.greuze, 9, 4.7));
  on(K, "greuze", 8, 1.6, -PI / 2, () => T.signPost(K, ["noEntry"], 0.5));

  // Doumer: a bric-a-brac sale; its side street is fenced for deliveries.
  railings(K, [213.9, 109.1], [221.2, 149.6]);
  for (const [x, z, r] of [[221.5, 118.6, 0.35], [226.4, 120.4, 0.35], [231.3, 122.2, 0.35], [222.4, 136, 3.49], [227.2, 137.8, 3.49], [219.6, 131.2, -1.2]]) {
    K.on(x, z, r);
    T.stall(K, 4, { kind: "cloth" });
    K.pop();
  }
  on(K, "doumer", 64, -4, -PI / 2, () => T.signPost(K, ["noEntry"]));
  railings(K, [218.3, 157.1], [207.6, 169.4]);

  // Franklin and rue de Chaillot: trees in tubs behind one line of barriers.
  railings(K, [207.8, 30], [204.4, 7.3]);
  for (const [x, z] of [[209.6, 27.6], [207.6, 13.4], [210.6, 19.4]]) {
    K.on(x, z);
    T.tub(K, 0.66);
    K.pop();
  }
  railings(K, [214.3, 48.6], [215.4, 64.6]);
  for (const z of [51, 57.6, 61.4]) {
    K.on(217.4, z);
    T.tub(K, 0.6);
    K.pop();
  }
}
function pipes(K, a, s, t) {
  const blue = skin("#3e6f95", { layer: "vinyl" });
  on(K, a, s, t, 0.1, () => {
    for (const [z, y] of [[0, 0.17], [0.34, 0.17], [0.68, 0.17], [0.17, 0.46], [0.51, 0.46]]) K.tube(blue, [[-2.6, y, z], [2.6, y, z]], 0.165, 12);
    K.rod(-2.5, 0.34, 2.5, 0.34, 0.5, 0.6, "Canalisation");
  });
}
// Four walls to run into, for a house within reach.
function solid(K, [ax, az], [bx, bz], deep) {
  const L = Math.hypot(bx - ax, bz - az),
    u = ((bz - az) / L) * deep,
    v = ((ax - bx) / L) * deep,
    ring = [[ax, az], [bx, bz], [bx + u, bz + v], [ax + u, az + v]];
  ring.forEach((p, i) => hold(K, p, ring[(i + 1) % 4], 20, "Façade"));
}

// ---- Beyond ----
// Houses along an avenue from s0 to s1 at distance t, facing the road.
// The first one turns the corner, so nobody sees a blank party wall.
function row(K, a, t, s0, s1, { low = 19, high = 27, deep = 11, cap = 0.6, rear = false } = {}) {
  const side = [at(avenues[a], s0 - 0.5, t < 0 ? t - deep : t), at(avenues[a], s0 - 0.5, t < 0 ? t : t + deep)];
  shut(K, ...side, undefined, 0.5, cap);
  for (let s = s0; s < s1 - 6; ) {
    const e = Math.min(s1, s + 13 + rand() * 9),
      p = at(avenues[a], s, t),
      q = at(avenues[a], e, t),
      y = Math.min(grade(...p), grade(...q));
    const [from, to] = t < 0 ? [p, q] : [q, p];
    front(K, ...from, ...to, { h: low + rand() * (high - low), y, detail: 1, deep, rear, shops: 0.7 });
    if (rear) solid(K, from, to, deep);
    s = e;
  }
}
// A house front across the end, between two points, facing left of the walk.
function shut(K, [ax, az], [bx, bz], y, deep = 11, shops = 0.6) {
  const L = Math.hypot(bx - ax, bz - az),
    n = Math.max(1, Math.round(L / 17));
  for (let i = 0; i < n; i++) {
    const p = (q) => [ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n];
    front(K, ...p(i), ...p(i + 1), { h: 20 + rand() * 7, y: y ?? Math.min(grade(...p(i)), grade(...p(i + 1))), detail: 1, deep, shops });
  }
}
// Road and pavements past the edge of the survey, on the terrain's own slope.
function ground(B, M, a, s0, s1, t0, t1, material, lift) {
  for (let s = s0; s < s1; s += 9) {
    const e = Math.min(s1, s + 9),
      p = [[s, t1], [e, t1], [e, t0], [s, t0]].map(([u, v]) => {
        const [x, z] = at(avenues[a], u, v);
        return [x, grade(x, z) + lift, z];
      });
    B.quad(material, ...p, 3);
  }
}
const street = (B, M, a, s0, s1, l, r, wide) => {
  ground(B, M, a, s0, s1, l, r, M.asphalt, -0.15);
  ground(B, M, a, s0, s1, l - wide, l, M.sidewalk, -0.02);
  ground(B, M, a, s0, s1, r, r + wide, M.sidewalk, -0.02);
};
const alley = (trees, a, s0, s1, ts, step = 9.5) => {
  for (let s = s0; s < s1; s += step)
    for (const t of ts) {
      const [x, z] = at(avenues[a], s, t);
      trees.push({ x, z, y: groundHeight(x, z), scale: 0.78 + rand() * 0.2, lite: true });
    }
};
function beyond(K, B, M, trees) {
  street(B, M, "wilson", 196, 306, -13.6, 14.6, 12);
  // This row and the one on rue Franklin back on to the gardens.
  row(K, "wilson", 24, 157, 300, { rear: true });
  row(K, "wilson", -19, 206, 300);
  shut(K, at(avenues.wilson, 304, -36), at(avenues.wilson, 304, 40));
  alley(trees, "wilson", 214, 300, [-15, 17]);

  street(B, M, "kleber", 194, 322, -3.2, 9.9, 14);
  row(K, "kleber", -12.8, 226, 316);
  row(K, "kleber", 22.2, 203, 316);
  shut(K, at(avenues.kleber, 320, -34), at(avenues.kleber, 320, 42));
  alley(trees, "kleber", 206, 316, [-5.2, 12]);

  street(B, M, "poincare", 156, 262, -5.7, 5.1, 9);
  row(K, "poincare", 12.4, 180, 256);
  row(K, "poincare", -12.3, 186, 256);
  shut(K, at(avenues.poincare, 260, -30), at(avenues.poincare, 260, 34));
  alley(trees, "poincare", 178, 254, [-7.3, 7.2]);

  street(B, M, "eylau", 124, 226, -5, 5, 5);
  row(K, "eylau", 8.4, 138, 222);
  row(K, "eylau", -8.4, 138, 222);
  shut(K, at(avenues.eylau, 226, -20), at(avenues.eylau, 226, 20));

  street(B, M, "mandel", 158, 300, -15.3, 12.7, 17);
  row(K, "mandel", 28.7, 178, 296);
  row(K, "mandel", -31, 236, 296);
  shut(K, at(avenues.mandel, 300, -46), at(avenues.mandel, 300, 46));
  alley(trees, "mandel", 172, 296, [-18, -3.5, 1.5, 17]);

  street(B, M, "doumer", 96, 246, -13, 2.5, 8);
  row(K, "doumer", -21, 128, 242);
  row(K, "doumer", 9.2, 142, 242);
  shut(K, at(avenues.doumer, 246, -36), at(avenues.doumer, 246, 26));
  alley(trees, "doumer", 104, 240, [-15.6]);

  street(B, M, "tour", 104, 230, -8.3, -1.2, 5);
  row(K, "tour", 4, 152, 226);
  row(K, "tour", -12.4, 142, 226);
  shut(K, at(avenues.tour, 230, -28), at(avenues.tour, 230, 20));

  // Rue Franklin straightens out past the wing of the palace.
  street(B, M, "passy", 22, 110, -3, 4, 5);
  row(K, "passy", -8, -25.5, 106, { deep: 14, cap: 0, rear: true });
  row(K, "passy", 21, 47, 106);
  shut(K, [330, -12], [330, 40]);
  street(B, M, "chaillot", 78, 164, -2.6, 2.8, 4);
  row(K, "chaillot", -5.7, 104, 160);
  row(K, "chaillot", 8.7, 90, 160);
  shut(K, at(avenues.chaillot, 164, -20), at(avenues.chaillot, 164, 20));

  street(B, M, "greuze", 34, 100, -3.6, 3.2, 2.4);
  row(K, "greuze", 5, 52, 96);
  row(K, "greuze", -5.6, 60, 96);
  shut(K, at(avenues.greuze, 98, -14), at(avenues.greuze, 98, 14));

  // Across rue de Longchamp and the street under the market.
  shut(K, [-252, 56], [-252, 160]);
}

// ---- The cemetery wall above the square ----
function cemeteryWall(K, trees) {
  for (let i = 0; i < cemetery.length - 1; i++) {
    const a = cemetery[i],
      b = cemetery[i + 1];
    run(K, a, b, 6.4, (w, j) => {
      const h = 4.9 + 0.35 * Math.sin(i * 1.7 + j),
        half = w / 2 + 0.03;
      const aged = shade(stone, 0.7 + rand() * 0.24);
      K.quad(aged, [-half, -1.4, 0.02], [half, -1.4, 0.02], [half, h, -0.12], [-half, h, -0.12], [j * 0.37, 0, j * 0.37 + w / stone.tile, (h + 1.4) / stone.tile]);
      K.span(coping, -half, half, h - 0.04, h + 0.16, -0.72, 0.06, 0.04);
      K.span(coping, -half, half, -1.2, 0.46, -0.1, 0.12, 0.03);
      K.span(shade(stone, 0.86), -half - 0.24, -half + 0.3, -1.2, h + 0.3, -0.7, 0.16, 0.04);
      K.span(coping, -half - 0.32, -half + 0.38, h + 0.3, h + 0.44, -0.78, 0.24, 0.03);
      if (rand() < 0.72) trail(K, (rand() - 0.5) * w * 0.6, h);
      if (rand() < 0.8) monument(K, (rand() - 0.5) * w * 0.7, h, -2 - rand() * 2.5);
      K.rod(-half, -0.06, half, -0.06, 0.2, h, "Mur du cimetière");
    });
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 3; s < L; s += 7.5) {
      const back = 4.5 + rand() * 6,
        x = a[0] + ((b[0] - a[0]) * s) / L + ((b[1] - a[1]) / L) * back,
        z = a[1] + ((b[1] - a[1]) * s) / L - ((b[0] - a[0]) / L) * back;
      trees.push({ x, z, y: groundHeight(x, z) + 0.8, scale: 0.85 + rand() * 0.3, lite: true });
    }
  }
}
// Ivy over the coping: a ragged mat along the top, then strands that thin out
// as they hang, longest near the middle.
function trail(K, x, h) {
  const wide = 0.7 + rand() * 1.1,
    long = 0.9 + rand() * 2.4,
    leaf = (px, py, s) => {
      K.push(px, py, 0.1 + rand() * 0.1, (rand() - 0.5) * 0.7, -0.1 - rand() * 0.3, rand() * 6);
      K.quad(shade(ivy, 0.6 + rand() * 0.55), [-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0], [0, 0, 1, 1]);
      K.pop();
    };
  for (let u = -wide; u < wide; u += 0.17) {
    const middle = 1 - (u / wide) ** 2,
      reach = long * middle * (0.25 + rand() * 0.75);
    let px = x + u;
    leaf(px, h + 0.2, 0.22 + rand() * 0.1);
    for (let d = 0.1; d < reach; d += 0.15) {
      px += (rand() - 0.5) * 0.09;
      leaf(px, h + 0.12 - d, 0.24 - 0.14 * (d / reach) + rand() * 0.05);
    }
  }
}
// The tops of chapels and crosses that look over it.
function monument(K, x, h, z) {
  const c = shade(tomb, 0.8 + rand() * 0.4);
  if (rand() < 0.55) {
    const w = 0.75 + rand() * 0.3;
    K.span(c, x - w, x + w, 0, h + 0.5, z - 1.8, z, 0.02);
    for (const s of [-1, 1]) K.quad(c, [x + (s < 0 ? -w - 0.1 : 0), h + (s < 0 ? 0.5 : 1.15), z + 0.08], [x + (s < 0 ? 0 : w + 0.1), h + (s < 0 ? 1.15 : 0.5), z + 0.08], [x + (s < 0 ? 0 : w + 0.1), h + (s < 0 ? 1.15 : 0.5), z - 1.9], [x + (s < 0 ? -w - 0.1 : 0), h + (s < 0 ? 0.5 : 1.15), z - 1.9]);
    K.quad(c, [x - w - 0.1, h + 0.5, z + 0.06], [x + w + 0.1, h + 0.5, z + 0.06], [x + 0.01, h + 1.15, z + 0.06], [x - 0.01, h + 1.15, z + 0.06]);
    h += 0.65;
  } else K.span(c, x - 0.3, x + 0.3, 0, h + 0.35, z - 0.3, z + 0.3, 0.04);
  K.span(c, x - 0.06, x + 0.06, h + 0.3, h + 1.35, z - 0.05, z + 0.05, 0.02);
  K.span(c, x - 0.28, x + 0.28, h + 0.88, h + 1.0, z - 0.05, z + 0.05, 0.02);
}

// ---- Garden railings, low plinth and clipped yew ----
function gardenRailing(K, a, b) {
  run(K, a, b, 4.2, (w) => {
    const half = w / 2;
    K.span(coping, -half, half, -0.7, 0.42, -0.19, 0.19, 0.03);
    K.both(iron, [-half, 0.46, 0], [half, 0.46, 0], [half, 1.5, 0], [-half, 1.5, 0], [0, 0, 4, 1]);
    K.span(bar, -half, half, 1.5, 1.54, -0.025, 0.025, 0.008);
    K.lathe(bar, [[0.05, 0.42], [0.045, 1.62], [0.07, 1.66], [0.05, 1.74], [0, 1.8]], 8, -half);
    K.rod(-half, 0, half, 0, 0.19, 1.5, "Grille du jardin");
    for (const [z, s] of [[1.15, 1], [-1.15, -1]]) {
      // The hedge stands on the far side only: the walk keeps its width.
      if (z * hedgeSide < 0) continue;
      K.drape(shade(yew, 0.55), (u, v) => {
        const c = Math.PI * (0.02 + 0.96 * v);
        return [s * (u - 0.5) * w * 1.01, 1.45 * Math.sin(c) ** 0.45 - 0.05, z - s * 0.62 * Math.cos(c) * -1];
      }, 2, 5);
      for (let i = 0; i < 9; i++) {
        const q = 0.62 + rand() * 0.2;
        K.push((rand() - 0.5) * w, 0.5 + rand() * 0.95, z - s * (0.5 + rand() * 0.15), s > 0 ? PI : 0, 0, rand() * 6);
        K.quad(shade(yew, 0.75 + rand() * 0.35), [-q, -q, 0], [q, -q, 0], [q, q, 0], [-q, q, 0], [0, 0, 1, 1]);
        K.pop();
      }
    }
  });
}
let hedgeSide = 1;
function gardens(K, trees) {
  // Planting outside the railings hides where the ground gives out.
  for (const x of [-1, 1])
    for (let z = -226; z < 4; z += 7) {
      const u = x * (226 + rand() * 13),
        v = z + rand() * 4;
      trees.push({ x: u, z: v, y: groundHeight(u, v), scale: 0.8 + rand() * 0.5, lite: true });
    }
  hedgeSide = -1;
  gardenRailing(K, [-220, -230], [-19, -230]);
  gardenRailing(K, [19, -230], [220, -230]);
  gardenRailing(K, [220, -230], [220, -7.1]);
  hedgeSide = 1;
  gardenRailing(K, [-220, -230], [-220, 8]);
  // The gate to the bridge stands open, barred only to wheels.
  railings(K, [-19, -230], [19, -230]);
  for (const x of [-19, 19]) {
    K.on(x, -230);
    K.box(stone, 0.95, 2.7, 0.95, 0, 1.2, 0, 0, 0, 0, 0.03).box(coping, 1.15, 0.2, 1.15, 0, 2.62, 0, 0, 0, 0, 0.04);
    K.lathe(coping, [[0.2, 2.72], [0.14, 2.8], [0.34, 3.05], [0.4, 3.3], [0.24, 3.6], [0.07, 3.72], [0, 3.86]], 14);
    K.body(0.95, 0.95, 2.6, "Pilier").pop();
  }
  // Behind the wings of the palace nothing is meant to be ridden.
  railings(K, [-220, 8], at(avenues.wilson, 163, -19));
}
export function closeStreets(K, B, M, trees) {
  stops(K);
  cemeteryWall(K, trees);
  const near = K.size;
  K.size = 150;
  beyond(K, B, M, trees);
  gardens(K, trees);
  K.size = near;
}
