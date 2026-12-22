import { look } from "./foundry.js";
import { region } from "./prints.js";
import { STEEL, GALV, BLACK, RUBBER, bolt } from "./castings.js";

// Two-wheeled Paris: city bikes chained to steel hoops, and the docks of the hire scheme.
const { PI, sin, cos } = Math;
const circle = (r, n) => Array.from({ length: n }, (_, i) => [0, r * cos((i / n) * 2 * PI), r * sin((i / n) * 2 * PI)]);
const LEATHER = look("#4a2a18", { kind: "cloth", rough: 0.55 });

function wheel(P, R = 0.335) {
  P.rod(RUBBER, circle(R - 0.016, 14), 0.017, { closed: true, seg: 26, sides: 5 });
  P.rod(STEEL, circle(R - 0.042, 14), [0.007, 0.012], { closed: true, seg: 22, sides: 4 });
  P.push(0, 0, 0, 0, 0, PI / 2);
  P.turned(STEEL, [[0.012, -0.055], [0.022, -0.035], [0.016, -0.02], [0.016, 0.02], [0.022, 0.035], [0.012, 0.055]], 7);
  P.pop();
  const n = P.near ? 14 : 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * PI,
      s = i % 2 ? 1 : -1;
    P.rod(GALV, [[s * 0.026, 0.018 * cos(a + 0.6), 0.018 * sin(a + 0.6)], [0, (R - 0.045) * cos(a), (R - 0.045) * sin(a)]], 0.0014, { sides: 3, caps: false });
  }
}
// Front towards +z, standing on its tyres. turn is the angle of the handlebar.
export function bicycle(P, { color = "#27465f", step = false, basket = false, turn = 0.25, rack = true, flat = false } = {}) {
  const paint = look(color, { rough: 0.32, metal: 0.15, wear: 0.62 }),
    y = 0.335;
  const tube = (a, b, r, k = paint) => P.rod(k, [a, b], r, { sides: 7 });
  const crank = [0, 0.29, -0.06],
    seat = [0, 0.75, -0.22],
    head = [0, 0.86, 0.35],
    rear = [0, y, -0.535],
    front = [0, y, 0.55];
  P.push(...rear);
  wheel(P);
  P.pop();
  tube(crank, seat, 0.0155);
  if (step) {
    P.rod(paint, [[0, 0.72, 0.4], [0, 0.5, 0.2], [0, 0.34, 0.02], [0, 0.29, -0.06]], 0.019, { seg: 9, sides: 7 });
    P.rod(paint, [[0, 0.8, 0.38], [0, 0.62, 0.17], [0, 0.5, -0.02], [0, 0.48, -0.14]], 0.013, { seg: 9, sides: 6 });
  } else {
    tube(crank, [0, 0.72, 0.4], 0.017);
    tube([0, 0.71, -0.205], [0, 0.83, 0.365], 0.0145);
  }
  tube([0, 0.68, 0.415], [0, 0.89, 0.34], 0.0195);
  for (const s of [-1, 1]) {
    tube([s * 0.02, crank[1], crank[2]], [s * 0.055, rear[1], rear[2]], 0.0095);
    tube([s * 0.014, 0.71, -0.21], [s * 0.055, rear[1], rear[2]], 0.008);
  }
  P.rod(STEEL, [[0, 0.74, -0.215], [0, 0.93, -0.28]], 0.0125, { sides: 6 });
  // Saddle: wide at the back, a nose in front.
  P.push(0, 0.95, -0.27);
  P.skin(LEATHER, P.segments(12, 6), P.segments(8, 4), (u, v) => {
    const a = u * 2 * PI,
      w = 0.018 + 0.066 * (1 - v) ** 1.4;
    return [w * cos(a) * (v < 0.02 || v > 0.98 ? 0.4 : 1), 0.02 * sin(a) + 0.012 * (1 - v) + (sin(a) < 0 ? -0.012 * (1 - v) : 0), -0.13 + v * 0.27];
  }, { loopU: true });
  P.pop();
  // Steering: fork, wheel, stem and bar turn together.
  P.push(0, 0, 0.35, 0);
  P.push(0, 0, 0, turn);
  P.push(0, y, front[2] - 0.35);
  wheel(P);
  P.pop();
  for (const s of [-1, 1]) P.rod(paint, [[s * 0.05, y, 0.2], [s * 0.052, 0.5, 0.125], [s * 0.045, 0.69, 0.07]], (t) => 0.009 + 0.005 * t, { seg: 4, sides: 6 });
  P.rod(paint, [[-0.05, 0.69, 0.068], [0.05, 0.69, 0.068]], 0.016, { sides: 6 });
  tube([0, 0.88, -0.002], [0, 1.0, -0.045], 0.012, STEEL);
  P.rod(STEEL, flat ? [[-0.3, 1.02, -0.03], [-0.1, 1.0, 0], [0.1, 1.0, 0], [0.3, 1.02, -0.03]] : [[-0.27, 1.03, -0.24], [-0.27, 1.04, -0.1], [-0.18, 1.03, 0], [0, 1.0, 0.01], [0.18, 1.03, 0], [0.27, 1.04, -0.1], [0.27, 1.03, -0.24]], 0.011, { seg: 14, sides: 6 });
  for (const s of [-1, 1]) {
    if (flat) P.rod(RUBBER, [[s * 0.21, 1.013, -0.017], [s * 0.31, 1.022, -0.032]], 0.016, { sides: 6 });
    else P.rod(LEATHER, [[s * 0.27, 1.037, -0.13], [s * 0.27, 1.028, -0.25]], 0.016, { sides: 6 });
    if (P.near) P.rod(BLACK, [[s * 0.16, 1.03, 0.0], [s * 0.1, 1.06, 0.1], [s * 0.03, 0.9, 0.09], [0, 0.72, 0.08]], 0.0028, { seg: 7, sides: 3 });
  }
  P.push(0, 0.93, 0.07, 0, PI / 2);
  P.turned(STEEL, [[0, -0.04], [0.026, -0.03], [0.036, 0.01], [0.036, 0.02]], 9);
  P.turned(look("#f4f1df", { kind: "enamel", rough: 0.1, wear: 0 }), [[0.034, 0.018], [0.02, 0.024], [0, 0.026]], 9);
  P.pop();
  if (basket) {
    const wire = look("#6b4d2c", { kind: "cloth", rough: 0.8, print: region("weaveRed") }),
      wicker = look("#7d5a33", { kind: "cloth", rough: 0.85 });
    P.skin(wicker, P.segments(20, 8), P.segments(4, 2), (u, v) => {
      const a = u * 2 * PI,
        c = cos(a),
        s = sin(a),
        k = 0.84 + 0.16 * v,
        ribs = 1 + 0.012 * sin(v * 40) + 0.01 * sin(a * 26);
      return [0.17 * k * ribs * Math.sign(c) * Math.abs(c) ** 0.5, 0.76 + 0.22 * v, 0.26 - 0.125 * k * ribs * Math.sign(s) * Math.abs(s) ** 0.5];
    }, { loopU: true, flip: false });
    P.block(wicker, 0.28, 0.012, 0.2, 0, 0.765, 0.26, { b: 0.004 });
    P.rod(wire, Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * 2 * PI;
      return [0.17 * Math.sign(cos(a)) * Math.abs(cos(a)) ** 0.5, 0.98, 0.26 + 0.125 * Math.sign(sin(a)) * Math.abs(sin(a)) ** 0.5];
    }), 0.011, { closed: true, seg: 20, sides: 5 });
  }
  P.pop();
  P.pop();
  // Mudguards hug the tyres.
  const guard = (z, from, to, steer) => {
    P.push(0, y, z, steer);
    P.rod(paint, Array.from({ length: 7 }, (_, i) => {
      const a = from + ((to - from) * i) / 6;
      return [0, 0.362 * sin(a), 0.362 * cos(a)];
    }), [0.024, 0.004], { up: [1, 0, 0], seg: 12, sides: 6 });
    P.pop();
  };
  guard(rear[2], 0.35, 3.0);
  if (Math.abs(turn) < 0.12) guard(front[2], 0.7, 2.7);
  // Drive: ring, chain case, cranks and pedals at rest.
  P.push(0.042, crank[1], crank[2], 0, 0, PI / 2);
  P.turned(STEEL, [[0.082, -0.002], [0.086, 0], [0.082, 0.002], [0.03, 0.003]], 18);
  P.pop();
  P.push(0.034, crank[1], crank[2], -PI / 2);
  P.plate(BLACK, [[0.1, -0.05], [0.115, 0.02], [0.07, 0.095], [-0.02, 0.1], [-0.46, 0.085], [-0.52, 0.045], [-0.46, 0.0], [0, -0.09]].reverse(), 0.012, { b: 0.003 });
  P.pop();
  for (const s of [-1, 1]) {
    const a = 0.7 + (s > 0 ? PI : 0),
      p = [s * 0.075, crank[1] + 0.17 * sin(a), crank[2] + 0.17 * cos(a)];
    P.rod(STEEL, [[s * 0.058, crank[1], crank[2]], p], 0.008, { sides: 5 });
    P.block(BLACK, 0.09, 0.022, 0.075, s * 0.125, p[1], p[2], { b: 0.005 });
  }
  if (rack) {
    for (const s of [-1, 1]) {
      P.rod(BLACK, [[s * 0.055, 0.73, -0.26], [s * 0.06, 0.74, -0.5], [s * 0.05, 0.735, -0.72]], 0.006, { seg: 5, sides: 4 });
      P.rod(BLACK, [[s * 0.056, 0.735, -0.56], [s * 0.06, y, -0.54]], 0.005, { sides: 4 });
    }
    for (let i = 0; i < 4; i++) P.rod(BLACK, [[-0.056, 0.738, -0.34 - i * 0.11], [0.056, 0.738, -0.34 - i * 0.11]], 0.005, { sides: 4 });
    P.push(0, 0.62, -0.905, 0, -PI / 2);
    P.turned(look("#b3160f", { kind: "enamel", rough: 0.18, wear: 0 }), [[0.028, 0], [0.024, 0.012], [0, 0.017]], 9);
    P.pop();
  }
}

// Steel hoop set in the paving, polished where bikes rub.
export function hoop(P) {
  P.rod(STEEL, [[0, -0.02, -0.39], [0, 0.55, -0.39], [0, 0.71, -0.35], [0, 0.79, -0.23], [0, 0.8, 0], [0, 0.79, 0.23], [0, 0.71, 0.35], [0, 0.55, 0.39], [0, -0.02, 0.39]], 0.024, { seg: 26, sides: 8 });
  for (const z of [-0.39, 0.39]) {
    P.push(0, 0, z);
    P.turned(GALV, [[0.07, 0], [0.07, 0.007], [0.028, 0.009], [0.026, 0.02]], 12);
    for (let i = 0; i < 3; i++) bolt(P, GALV, 0.05 * sin(i * 2.1), 0.008, 0.05 * cos(i * 2.1));
    P.pop();
  }
}
// Lock: a hardened chain in a sleeve, thrown round the hoop and the frame.
export function lock(P, color = "#23262b") {
  const sleeve = look(color, { kind: "cloth", rough: 0.75 });
  P.push(0, 0, 0.39);
  P.rod(sleeve, [[-0.02, 0.64, 0], [0.14, 0.6, 0.08], [0.24, 0.52, 0], [0.16, 0.44, -0.1], [0.0, 0.48, -0.08], [-0.05, 0.58, -0.03]], 0.014, { closed: true, seg: 22, sides: 6 });
  P.block(STEEL, 0.045, 0.06, 0.03, 0.2, 0.47, -0.04, { rz: 0.5, b: 0.006 });
  P.pop();
}

// Dock of the hire scheme: a rounded post with a slot, a status light and a rail in the ground.
export function dock(P, free = true) {
  const shell = look("#b8bcb8", { rough: 0.42, metal: 0.25, wear: 0.35 }),
    dark = look("#2a302e", { rough: 0.5, wear: 0.3 });
  P.push(0, 0, 0);
  P.block(dark, 0.42, 0.02, 0.62, 0, 0.004, 0.2, { b: 0.006 });
  P.plate(shell, [[-0.17, 0], [0.17, 0], [0.175, 0.42], [0.15, 0.66], [0.085, 0.76], [0, 0.785], [-0.085, 0.76], [-0.15, 0.66], [-0.175, 0.42]], 0.19, { b: 0.028, curve: 8, crease: 1.1 });
  P.block(dark, 0.07, 0.24, 0.02, 0, 0.5, 0.092, { b: 0.006 });
  P.block(look("#1d7f4b", { rough: 0.4, wear: 0.35 }), 0.3, 0.05, 0.012, 0, 0.25, 0.094, { b: 0.004 });
  P.block(look(free ? "#38d27c" : "#e0452c", { kind: "enamel", rough: 0.2, wear: 0, glow: 0.3, lamp: 14 }), 0.05, 0.016, 0.01, 0, 0.69, 0.096, { b: 0.003 });
  P.pop();
}
export function terminal(P) {
  const shell = look("#b8bcb8", { rough: 0.4, metal: 0.25, wear: 0.3 });
  P.block(look("#2a302e", { rough: 0.6, wear: 0.4 }), 0.6, 0.05, 0.4, 0, 0.02, 0, { b: 0.012 });
  P.block(shell, 0.52, 2.1, 0.2, 0, 1.08, 0, { b: 0.03 });
  P.block(look("#1d7f4b", { rough: 0.35, wear: 0.4 }), 0.53, 0.2, 0.215, 0, 2.05, 0, { b: 0.03 });
  P.block(look("#ffffff", { kind: "enamel", rough: 0.24, wear: 0.2, glow: 0.05, lamp: 13, print: region("terminal") }), 0.42, 1.0, 0.012, 0, 1.36, 0.1, { b: 0.003 });
  P.block(look("#ffffff", { kind: "enamel", rough: 0.24, wear: 0.2, print: region("plan") }), 0.42, 0.42, 0.012, 0, 1.5, -0.1, { b: 0.003 });
}
