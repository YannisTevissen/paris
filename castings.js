import { look } from "./foundry.js";
import { region } from "./prints.js";

// Municipal cast iron and joinery: benches, bollards, grates, hoops, posts and boxes.
// Every function draws one object at the origin, standing on y = 0, in metres.
const { PI, sin, cos } = Math;
export const GREEN = look("#20392b", { rough: 0.42, metal: 0.25, wear: 0.62 });
export const BRONZE = look("#22382c", { rough: 0.36, metal: 0.45, wear: 0.55 });
export const SLAT = look("#2b4634", { kind: "wood", rough: 0.55, wear: 0.62 });
export const BROWN = look("#3a3129", { rough: 0.45, metal: 0.4, wear: 0.6 });
export const STEEL = look("#8b8e8c", { kind: "metal", rough: 0.34, metal: 0.9, wear: 0.3 });
export const GALV = look("#74797a", { kind: "metal", rough: 0.5, metal: 0.75, wear: 0.35 });
export const BLACK = look("#17191a", { rough: 0.5, metal: 0.2, wear: 0.35 });
export const RUBBER = look("#141414", { kind: "cloth", rough: 0.88 });

// A dome-headed coach bolt facing up its own y axis.
export function bolt(P, k, x, y, z, rx = 0, rz = 0, r = 0.009) {
  if (!P.near) return;
  P.push(x, y, z, 0, rx, rz);
  P.turned(k, [[r, 0], [r * 0.75, r * 0.55], [0, r * 0.75]], 5, { exact: true, crease: 2 });
  P.pop();
}

// The double bench drawn by Davioud for the boulevards: two cast legs with scrolls,
// slats bowed over both seats and one shared back.
export function doubleBench(P, age = 0) {
  const L = 2.39;
  for (const x of [-0.86, 0.86]) {
    P.push(x, 0, 0);
    const bar = (pts, w = 0.017, d = 0.026, seg) => P.rod(GREEN, pts.map(([z, y]) => [0, y, z]), [d * 1.25, w * 1.3], { up: [1, 0, 0], sides: 5, seg });
    P.rod(GREEN, [[0, 0, 0], [0, 0.34, 0], [0, 0.6, 0], [0, 0.845, 0]], (t) => [0.026, 0.05 - 0.028 * t], { up: [1, 0, 0], sides: 6, seg: 3 });
    for (const s of [-1, 1]) {
      bar([[0.02 * s, 0.13], [0.13 * s, 0.1], [0.24 * s, 0.028], [0.33 * s, 0.014], [0.365 * s, 0.03]], 0.018, 0.034, 5);
      bar([[0.02 * s, 0.33], [0.2 * s, 0.385], [0.42 * s, 0.39], [0.56 * s, 0.425], [0.585 * s, 0.4], [0.565 * s, 0.385]], 0.016, 0.03, 6);
      // The brace leaves the foot, swings out and curls under the seat.
      bar([[0.1 * s, 0.105], [0.24 * s, 0.13], [0.36 * s, 0.215], [0.385 * s, 0.31], [0.32 * s, 0.355], [0.262 * s, 0.31], [0.29 * s, 0.262], [0.318 * s, 0.285]], 0.012, 0.022, 11);
      bar([[0.03 * s, 0.3], [0.1 * s, 0.31], [0.16 * s, 0.25], [0.125 * s, 0.19], [0.08 * s, 0.215], [0.1 * s, 0.245]], 0.01, 0.018, 7);
    }
    // Town medallion.
    P.push(0, 0.245, 0, PI / 2);
    P.turned(GREEN, [[0.058, -0.032], [0.066, -0.026], [0.066, 0.026], [0.058, 0.032]], 12);
    P.pop();
    for (const s of [-1, 1]) {
      P.push(s * 0.031, 0.245, 0, 0, 0, -s * PI / 2);
      P.turned(GREEN, [[0.062, 0], [0.05, 0.006], [0.046, 0.001], [0.02, 0.007], [0, 0.009]], 10);
      P.pop();
    }
    P.pop();
  }
  const seat = [[0.115, 0.436, -0.05], [0.235, 0.431, 0], [0.355, 0.434, -0.04], [0.473, 0.445, -0.12], [0.567, 0.443, 0.42]];
  for (const s of [-1, 1]) {
    seat.forEach(([z, y, r], i) => {
      const w = i === 4 ? 0.075 : 0.106,
        sag = 0.0035 * sin(i * 2.1 + s + age);
      P.block(SLAT, L + 0.01 * sin(i * 5 + s), 0.034, w, 0.004 * cos(i * 3 + s), y + sag, z * s, { rx: s * r, b: 0.008 });
      for (const x of [-0.86, 0.86]) bolt(P, GALV, x, y + 0.017 + sag, z * s, s * r);
    });
    for (const [y, h, z] of [[0.585, 0.085, 0.052], [0.712, 0.115, 0.043]]) {
      P.block(SLAT, L, h, 0.032, 0, y, z * s, { rx: -s * 0.09, b: 0.008 });
      for (const x of [-0.86, 0.86]) bolt(P, GALV, x, y, (z + 0.016) * s, (s * PI) / 2);
    }
  }
  P.block(SLAT, L + 0.02, 0.036, 0.115, 0, 0.822, 0, { b: 0.013 });
}

// The park bench in gondola shape: narrow slats following one S from the knees to the shoulders.
export function gondolaBench(P) {
  const line = [[0.335, 0.375], [0.345, 0.425], [0.27, 0.445], [0.1, 0.418], [-0.08, 0.402], [-0.2, 0.43], [-0.27, 0.53], [-0.325, 0.69], [-0.39, 0.835], [-0.45, 0.85]];
  const spots = [[0.345, 0.405, 1.35], [0.305, 0.445, 0.35], [0.24, 0.446, -0.1], [0.175, 0.437, -0.16], [0.11, 0.426, -0.14], [0.045, 0.416, -0.12], [-0.02, 0.41, -0.05], [-0.085, 0.411, 0.12], [-0.148, 0.424, 0.34], [-0.205, 0.458, 0.75], [-0.244, 0.51, 1.12], [-0.27, 0.572, 1.24], [-0.292, 0.636, 1.25], [-0.315, 0.7, 1.21], [-0.342, 0.762, 1.12], [-0.376, 0.818, 0.9], [-0.425, 0.851, 0.3]];
  for (const x of [-0.78, 0, 0.78]) {
    P.push(x, 0, 0);
    const bar = (pts, w = 0.011, d = 0.02, seg) => P.rod(GREEN, pts.map(([z, y]) => [0, y, z]), [d, w], { up: [1, 0, 0], sides: 6, seg });
    bar(line.map(([z, y]) => [z - 0.004, y - 0.022]), 0.011, 0.022, 14);
    if (x) {
      bar([[0.38, 0.012], [0.33, 0.05], [0.27, 0.2], [0.25, 0.34], [0.2, 0.415]], 0.016, 0.022, 7);
      bar([[-0.44, 0.012], [-0.39, 0.05], [-0.29, 0.2], [-0.17, 0.32], [-0.05, 0.385]], 0.016, 0.022, 7);
      bar([[0.27, 0.2], [0.12, 0.27], [-0.06, 0.26], [-0.29, 0.2]], 0.01, 0.018, 6);
      bar([[-0.22, 0.25], [-0.3, 0.36], [-0.31, 0.5], [-0.29, 0.6]], 0.01, 0.018, 6);
      for (const z of [0.38, -0.44]) P.block(GREEN, 0.07, 0.014, 0.1, 0, 0.007, z, { b: 0.004 });
    }
    P.pop();
  }
  spots.forEach(([z, y, r], i) => P.block(SLAT, 1.98 + 0.008 * sin(i * 4), 0.024, 0.05, 0.003 * sin(i * 7), y, z, { rx: r, b: 0.007 }));
}

// Pavement posts, about a metre high, with a collar and a ball or a plain rounded cap.
export function bollard(P, ball) {
  const top = ball
    ? [[0.036, 0.9], [0.05, 0.905], [0.05, 0.93], [0.03, 0.945], [0.05, 0.965], [0.062, 1], [0.05, 1.035], [0.026, 1.055], [0, 1.06]]
    : [[0.05, 0.93], [0.053, 0.94], [0.053, 1], [0.044, 1.022], [0.022, 1.034], [0, 1.036]];
  P.turned(BROWN, [[0.1, 0], [0.1, 0.012], [0.078, 0.02], [0.072, 0.05], [0.05, 0.075], [0.046, 0.12], [0.041, 0.72], [0.053, 0.735], [0.053, 0.765], [0.04, 0.78], [0.036, 0.9], ...top.slice(1)], 12);
  if (!ball) P.turned(look("#c9c6b8", { rough: 0.5, wear: 0.5 }), [[0.0405, 0.83], [0.0405, 0.89]], 12);
}

// Tree grate in four castings, laid flush, standing proud of the paving by its rim.
export function treeGrate(P) {
  const iron = look("#8a8b86", { kind: "relief", rough: 0.55, metal: 0.5, wear: 0.5, print: region("grate") }),
    R = 0.95,
    n = P.near ? 32 : 14;
  const top = P.count;
  P.vertex(iron, 0, 0.012, 0, 0, 1, 0, 0.5, 0.5);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * PI;
    P.vertex(iron, cos(a) * R * 0.99, 0.012, sin(a) * R * 0.99, 0, 1, 0, 0.5 + cos(a) * 0.495, 0.5 - sin(a) * 0.495);
    if (i) P.idx.push(top, top + i + 1, top + i);
  }
  if (P.near) P.turned(look("#3b3c39", { kind: "metal", rough: 0.7, metal: 0.5, wear: 0.9 }), [[R + 0.05, -0.02], [R + 0.045, 0.004], [R - 0.012, 0.0125]], n, { exact: true });
}

// Any flat cover set in the paving: name of the drawing, width, length, round or not.
export function cover(P, name, w, d) {
  const iron = look("#93948e", { kind: "relief", rough: 0.5, metal: 0.55, wear: 0.45, print: region(name) }),
    frame = look("#4a4b47", { kind: "metal", rough: 0.75, metal: 0.4, wear: 0.9 });
  if (!d) {
    const n = 24,
      top = P.count,
      r = w / 2;
    P.vertex(iron, 0, 0.007, 0, 0, 1, 0, 0.5, 0.5);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * PI;
      P.vertex(iron, cos(a) * r, 0.007, sin(a) * r, 0, 1, 0, 0.5 + cos(a) * 0.495, 0.5 - sin(a) * 0.495);
      if (i) P.idx.push(top, top + i + 1, top + i);
    }
    P.turned(frame, [[r + 0.055, -0.012], [r + 0.05, 0.004], [r - 0.004, 0.0075]], n, { exact: true });
    return;
  }
  P.block(frame, w + 0.07, 0.026, d + 0.07, 0, -0.008, 0, { b: 0.004 });
  P.quad(iron, [-w / 2, 0.0065, d / 2], [w / 2, 0.0065, d / 2], [w / 2, 0.0065, -d / 2], [-w / 2, 0.0065, -d / 2]);
}

// Litter hoop: a bent tube, a ring and a see-through liner, so everyone can see what is inside.
export function litterHoop(P, G, full = 0.5) {
  const tube = look("#3f4642", { rough: 0.42, metal: 0.35, wear: 0.55 });
  P.turned(tube, [[0.09, 0], [0.09, 0.01], [0.045, 0.018], [0.034, 0.05], [0.032, 0.06]], 10);
  P.rod(tube, [[0, 0.03, 0], [0, 0.8, 0], [0, 1.17, 0.01], [0, 1.275, 0.08], [0, 1.28, 0.2], [0, 1.268, 0.33]], 0.03, { seg: 10, sides: 8 });
  // Lid held by the arm: rain stays out, the opening faces the street.
  P.push(0, 1.262, 0.25, 0, 0.1);
  P.turned(tube, [[0.232, -0.028], [0.238, -0.02], [0.236, -0.004], [0.17, 0.02], [0.06, 0.034], [0, 0.036]], 18);
  P.turned(BLACK, [[0, -0.022], [0.232, -0.028]], 14);
  P.pop();
  P.push(0, 1.0, 0.25);
  P.rod(tube, Array.from({ length: 8 }, (_, i) => [0.215 * sin((i * PI) / 4), 0, 0.215 * cos((i * PI) / 4)]), 0.0125, { closed: true, seg: 20, sides: 6 });
  for (const s of [-1, 1]) P.rod(tube, [[0.02 * s, 0, -0.245], [0.09 * s, 0, -0.205]], 0.012, { sides: 5 });
  P.pop();
  P.push(0, 0.92, -0.034, PI);
  P.block(look("#ffffff", { kind: "enamel", rough: 0.4, wear: 0.4, print: region("label") }), 0.13, 0.17, 0.006, 0, 0, 0, { b: 0.002 });
  P.pop();
  if (!G) return;
  const liner = look("#a9bfa2", { rough: 0.24, metal: 0.42, wear: 0.62 }),
    n = G.segments(22, 8);
  G.push(0, 0, 0.25);
  // Folded over the ring, pleated below it, slack at the bottom.
  G.skin(liner, n, G.segments(12, 5), (u, v) => {
    const a = u * 2 * PI,
      pleat = sin(a * 9 + sin(a * 2) * 2) * 0.012 * (1 - v) + sin(a * 5 + v * 7) * 0.007,
      over = v < 0.08;
    const y = over ? 0.95 + v * 0.75 : 1.012 - (v - 0.08) * 0.69 - 0.02 * sin(a + 1) * v,
      r = over ? 0.236 : (0.2 + 0.018 * sin(v * 5)) * (1 - Math.max(0, v - 0.7) ** 1.7 * 5.6);
    return [sin(a) * (r + pleat), y, cos(a) * (r + pleat)];
  }, { loopU: true });
  G.pop();
  // What people threw away today.
  const junk = ["#b9a588", "#7d3a2c", "#d6d2c6", "#3c5b77", "#8c8c84", "#c9b14a"];
  P.push(0, 0.42, 0.25);
  for (let i = 0; i < 7 * full + 2; i++) {
    const a = i * 2.4,
      r = 0.03 + 0.07 * ((i * 0.37) % 1);
    P.block(look(junk[i % 6], { rough: 0.7, wear: 0 }), 0.12, 0.09, 0.1, sin(a) * r, 0.03 + i * 0.035 * full, cos(a) * r, { ry: a, rx: a * 0.7, b: 0.03 });
  }
  P.pop();
}

// Traffic light, French pattern: main head above, repeater at the driver's eye level,
// pedestrian light at the side. Lamps 1 to 5 are red, amber, green, stop and walk.
const LENS = [["#a01508", 1], ["#9a5605", 2], ["#06824c", 3]];
export function signal(P, cross = PI / 2) {
  const pole = look("#39423e", { rough: 0.45, metal: 0.35, wear: 0.5 }),
    box = look("#141716", { rough: 0.55, metal: 0.05, wear: 0.35 }),
    glass = region("lens");
  P.turned(pole, [[0.15, 0], [0.15, 0.025], [0.115, 0.05], [0.105, 0.3], [0.112, 0.33], [0.092, 0.36], [0.06, 0.42], [0.054, 0.5], [0.05, 3.42], [0.056, 3.44], [0.04, 3.475], [0, 3.49]], 12);
  P.block(pole, 0.09, 0.2, 0.012, 0, 0.62, 0.052, { b: 0.003 });
  const lamp = (y, z, r, [color, id], deep) => {
    P.push(0, y, z, 0, PI / 2);
    P.turned(look(color, { kind: "enamel", rough: 0.16, wear: 0, glow: 1, lamp: id, print: glass }), [[0, 0.018], [r * 0.6, 0.013], [r, 0]].reverse(), 16, {});
    P.pop();
    // Hood: a cut tube, longer on top.
    const n = P.segments(12, 6);
    P.skin(box, n, 1, (u, v) => {
      const a = (u - 0.5) * 1.62 * PI,
        long = deep * (0.42 + 0.58 * cos(a * 0.5) ** 2);
      return [sin(a) * r * 1.09, y + cos(a) * r * 1.09, z - 0.005 + v * long];
    });
    P.skin(BLACK, n, 1, (u, v) => {
      const a = (u - 0.5) * 1.62 * PI,
        long = deep * (0.42 + 0.58 * cos(a * 0.5) ** 2);
      return [sin(a) * r * 1.05, y + cos(a) * r * 1.05, z - 0.005 + v * long];
    }, { flip: true });
  };
  P.push(0, 0, 0.055);
  for (const y of [2.62, 3.3]) P.block(pole, 0.05, 0.03, 0.09, 0, y, 0.02, { b: 0.004 });
  P.block(box, 0.31, 0.9, 0.17, 0, 2.96, 0.13, { b: 0.035 });
  P.block(look("#1b1e1d", { rough: 0.6, wear: 0.25 }), 0.48, 1.08, 0.012, 0, 2.96, 0.05, { b: 0.004 });
  P.block(look("#d8d5c8", { rough: 0.5, wear: 0.2 }), 0.5, 1.1, 0.006, 0, 2.96, 0.045, { b: 0.002 });
  LENS.forEach((l, i) => lamp(3.24 - i * 0.28, 0.222, 0.103, l, 0.2));
  P.block(box, 0.105, 0.31, 0.07, 0, 1.62, 0.04, { b: 0.018 });
  if (P.near) LENS.forEach((l, i) => lamp(1.715 - i * 0.095, 0.078, 0.032, l, 0.045));
  P.pop();
  P.push(0, 0, 0, cross);
  P.push(0, 0, 0.055);
  P.block(pole, 0.05, 0.03, 0.08, 0, 2.3, 0.01, { b: 0.004 });
  P.block(box, 0.235, 0.47, 0.13, 0, 2.3, 0.1, { b: 0.025 });
  for (const [y, name, color, id] of [[2.405, "stop", "#b01a0b", 4], [2.195, "walk", "#0a8f52", 5]]) {
    P.quad(look(color, { kind: "enamel", rough: 0.2, wear: 0, glow: 1, lamp: id, print: region(name) }), [-0.058, y - 0.09, 0.167], [0.058, y - 0.09, 0.167], [0.058, y + 0.09, 0.167], [-0.058, y + 0.09, 0.167]);
    P.block(box, 0.2, 0.012, 0.09, 0, y + 0.1, 0.2, { rx: 0.12, b: 0.003 });
    for (const s of [-1, 1]) P.block(box, 0.01, 0.19, 0.075, s * 0.098, y, 0.195, { b: 0.003 });
  }
  // Speaking button for people who cannot see the lights.
  P.block(look("#c9a21a", { rough: 0.45, wear: 0.5 }), 0.075, 0.13, 0.05, 0, 1.08, 0.02, { b: 0.012 });
  P.pop();
  P.pop();
}

// Street names on a pole at the corner: one plate per street, each turned its own way.
export function namePost(P, plates) {
  P.turned(GREEN, [[0.085, 0], [0.085, 0.015], [0.055, 0.03], [0.045, 0.16], [0.034, 0.19], [0.03, 2.95], [0.04, 2.965], [0.044, 3], [0.03, 3.03], [0, 3.045]], 10);
  plates.forEach(([i, ry], n) => {
    P.push(0, 2.68 - n * 0.4, 0, ry);
    const enamel = look("#ffffff", { kind: "enamel", rough: 0.16, wear: 0.5, print: region("street" + i) });
    P.block(enamel, 0.66, 0.33, 0.014, 0.36, 0, 0, { b: 0.004 });
    for (const y of [-0.11, 0.11]) P.block(GREEN, 0.09, 0.03, 0.03, 0.035, y, 0, { b: 0.004 });
    P.pop();
  });
}

// Letter box on its pedestal, worn at the slots.
export function letterBox(P) {
  const yellow = look("#d99f12", { rough: 0.4, metal: 0.05, wear: 0.62 }),
    foot = look("#3b3d3c", { rough: 0.55, metal: 0.3, wear: 0.6 });
  P.block(foot, 0.5, 0.03, 0.32, 0, 0.015, 0, { b: 0.008 });
  P.block(foot, 0.3, 0.52, 0.16, 0, 0.28, 0, { b: 0.02 });
  P.block(yellow, 0.6, 0.86, 0.36, 0, 0.97, 0, { b: 0.026 });
  P.block(yellow, 0.63, 0.045, 0.4, 0, 1.415, 0.005, { b: 0.018 });
  P.block(look("#ffffff", { kind: "enamel", rough: 0.36, wear: 0.62, print: region("letters") }), 0.54, 0.78, 0.012, 0, 0.965, 0.18, { b: 0.003 });
  for (const s of [-1, 1]) {
    P.block(BLACK, 0.21, 0.02, 0.02, s * 0.124, 1.205, 0.182, { b: 0.003 });
    P.block(yellow, 0.23, 0.014, 0.05, s * 0.124, 1.236, 0.198, { rx: 0.35, b: 0.004 });
  }
}

// Roadside cabinet with louvres and years of stickers.
export function cabinet(P, w = 0.92, h = 1.28, d = 0.38) {
  const paint = look("#878d7f", { rough: 0.5, metal: 0.1, wear: 0.6 });
  P.block(look("#8f8b80", { kind: "stone", rough: 0.9 }), w + 0.08, 0.12, d + 0.08, 0, 0.05, 0, { b: 0.012 });
  P.block(paint, w, h, d, 0, 0.1 + h / 2, 0, { b: 0.014 });
  P.push(0, 0.1 + h + 0.018, 0.01, 0, 0.05);
  P.block(paint, w + 0.07, 0.036, d + 0.08, 0, 0, 0, { b: 0.012 });
  P.pop();
  P.block(look("#ffffff", { kind: "enamel", rough: 0.45, wear: 0.6, print: region("cabinet") }), w - 0.05, h - 0.09, 0.012, 0, 0.1 + h / 2, d / 2 + 0.002, { b: 0.003 });
}

// Where am I: a tall enamelled post with the plan of the district, lit from inside at night.
export function planPost(P, G) {
  const frame = look("#4a4038", { rough: 0.4, metal: 0.45, wear: 0.45 });
  for (const s of [-1, 1]) P.block(frame, 0.15, 0.024, 0.26, s * 0.44, 0.01, 0, { b: 0.006 });
  for (const s of [-1, 1]) P.rod(frame, [[s * 0.44, 0, 0], [s * 0.44, 1.2, 0], [s * 0.44, 2.2, 0]], [0.028, 0.045], { up: [1, 0, 0], sides: 8, seg: 2 });
  P.rod(frame, [[-0.44, 2.18, 0], [-0.3, 2.36, 0], [0, 2.43, 0], [0.3, 2.36, 0], [0.44, 2.18, 0]], [0.03, 0.042], { up: [0, 0, 1], sides: 8, seg: 12 });
  P.block(frame, 0.86, 1.36, 0.1, 0, 1.42, 0, { b: 0.012 });
  P.block(frame, 0.84, 0.05, 0.07, 0, 0.42, 0, { b: 0.012 });
  for (const s of [-1, 1]) {
    P.push(0, 0, 0, s > 0 ? 0 : PI);
    const sheet = look("#ffffff", { kind: "enamel", rough: 0.5, wear: 0, glow: 0.11, lamp: 13, print: region(s > 0 ? "plan" : "poster0") }),
      w = s > 0 ? 0.37 : 0.31;
    P.quad(sheet, [-w, 1.0 - (s > 0 ? 0 : 0.18), 0.053], [w, 1.0 - (s > 0 ? 0 : 0.18), 0.053], [w, 1.74 + (s > 0 ? 0 : 0.01), 0.053], [-w, 1.74 + (s > 0 ? 0 : 0.01), 0.053]);
    if (s > 0) P.block(look("#1c3f86", { kind: "enamel", rough: 0.3, wear: 0.3 }), 0.74, 0.2, 0.004, 0, 1.9, 0.052, { b: 0.001 });
    if (G) G.quad(look("#cfdfe0", { rough: 0.05, metal: 0.07, wear: 0 }), [-0.4, 0.78, 0.062], [0.4, 0.78, 0.062], [0.4, 2.06, 0.062], [-0.4, 2.06, 0.062]);
    P.pop();
  }
  // Disc on top, the old sign for a map.
  P.push(0, 2.62, 0, 0, PI / 2);
  P.turned(look("#e8c54a", { kind: "enamel", rough: 0.3, wear: 0.4 }), [[0, -0.02], [0.15, -0.02], [0.165, 0], [0.15, 0.02], [0, 0.02]], 20);
  P.pop();
  P.block(frame, 0.04, 0.09, 0.03, 0, 2.45, 0, { b: 0.006 });
}
