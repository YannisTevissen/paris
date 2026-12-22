import { look } from "./foundry.js";
import { bolt } from "./castings.js";

// The Wallace fountain, large model, 2.71 m: a shaped pedestal, four women who carry the
// dome, and a thread of drinking water falling between them into the basin.
const { PI, sin, cos, abs, exp, sign, min, max, hypot } = Math;
const CAST = look("#1f3a2c", { rough: 0.44, metal: 0.25, wear: 0.42 }),
  DEEP = look("#0f1d16", { rough: 0.55, metal: 0.2, wear: 0.2 });
const ease = (a, b, x) => {
  const t = max(0, min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const bump = (x, c, w) => exp(-(((x - c) / w) ** 2));
function along(keys, t) {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < t) i++;
  const [a, ...p] = keys[i - 1],
    [b, ...q] = keys[i],
    k = ease(a, b, t);
  return p.map((v, n) => mix(v, q[n], k));
}

// Simplicity, Sobriety, Kindness and Charity: same pattern, different knee, arms and tunic.
const SISTERS = [
  { knee: 1, eyes: 0, tie: 0.52, arms: [[0.02, 0.6, 0.145], [0.07, 0.43, 0.12]] },
  { knee: -1, eyes: 1, tie: 0.56, arms: [[0.11, 0.5, 0.1], [-0.02, 0.62, 0.15]] },
  { knee: 1, eyes: 1, tie: 0.54, arms: [[0.135, 0.44, 0.03], [0.03, 0.585, 0.14]] },
  { knee: -1, eyes: 0, tie: 0.5, arms: [[0.055, 0.52, 0.14], [0.13, 0.44, 0.04]] },
];
// Height, half width, half depth, pleat depth, pleat count held constant around the hem.
const FIGURE = [
  [0, 0.142, 0.118, 0.03],
  [0.04, 0.132, 0.106, 0.029],
  [0.2, 0.12, 0.093, 0.024],
  [0.4, 0.115, 0.088, 0.017],
  [0.5, 0.114, 0.086, 0.013],
  [0.6, 0.084, 0.066, 0.009],
  [0.685, 0.099, 0.081, 0.005],
  [0.74, 0.121, 0.068, 0.004],
  [0.785, 0.098, 0.052, 0.002],
  [0.812, 0.041, 0.036, 0],
  [0.85, 0.034, 0.034, 0],
];
function sister(P, i) {
  const { knee, eyes, tie, arms } = SISTERS[i],
    top = 0.85;
  P.turned(CAST, [[0.165, -0.02], [0.165, 0.012], [0.15, 0.02], [0, 0.021]], 14);
  P.skin(
    CAST,
    P.segments(32, 11),
    P.segments(20, 8),
    (u, v) => {
      const y = v * top,
        a = u * 2 * PI,
        c = cos(a),
        s = sin(a),
        [w, d, fold] = along(FIGURE, y);
      const front = PI / 2 - knee * 0.55,
        da = Math.atan2(sin(a - front), cos(a - front)),
        leg = bump(da, 0, 0.45) * bump(y, 0.3, 0.13);
      const pleat = abs(sin(a * 5 + 0.7 * sin(a * 2 + i) + y * 1.5 + i)) ** 0.7 - 0.5;
      // Overfold of the tunic falling past the waist, tied under the bust.
      const hem = tie - 0.13 + 0.014 * sin(a * 8 + i),
        over = ease(hem - 0.012, hem + 0.012, y) * (1 - ease(0.62, 0.7, y));
      let r = fold * pleat * 1.7 * (1 - 0.75 * leg) + leg * 0.034 + over * 0.012 - 0.008 * bump(y, 0.612, 0.012);
      // Bust.
      for (const m of [-1, 1]) r += 0.024 * bump(Math.atan2(sin(a - PI / 2 - m * 0.42), cos(a - PI / 2 - m * 0.42)), 0, 0.33) * bump(y, 0.695, 0.036);
      const shade = 1 - 0.62 * ease(0.1, -0.5, pleat) * min(1, fold * 60) * (1 - 0.7 * leg) - 0.4 * bump(y, hem - 0.018, 0.012) - 0.35 * bump(y, 0.612, 0.01);
      const sway = knee * 0.016 * sin(PI * min(1, y / 0.75));
      return [-(w + r) * sign(c) * abs(c) ** 0.86 + sway, y, (d + r) * sign(s) * abs(s) ** 0.86, max(0.25, shade)];
    },
    { loopU: true }
  );
  // Head: long oval, bowed a little, with a centre parting and the hair gathered behind.
  P.push(0, 0.905, 0.012, knee * 0.12, 0.1);
  P.skin(
    CAST,
    P.segments(24, 7),
    P.segments(20, 6),
    (u, v) => {
      // Most of the vertices go to the face, few to the hair.
      const a = u * 2 * PI + 0.62 * cos(u * 2 * PI),
        b = (v - 0.5) * PI,
        x = -cos(b) * cos(a),
        y = sin(b),
        z = cos(b) * sin(a);
      const face = ease(0.35, 0.85, z);
      let r = 1 - 0.1 * face * ease(0.1, 0.6, -y) + 0.05 * bump(y, -0.72, 0.2) * face;
      r += face * (0.2 * bump(x, 0, 0.13) * bump(y, -0.12, 0.17) + 0.06 * bump(x, 0, 0.24) * bump(y, -0.43, 0.07));
      r -= face * (eyes ? 0.075 : 0.05) * (bump(x, 0.33, 0.17) + bump(x, -0.33, 0.17)) * bump(y, 0.08, 0.1);
      const hair = max(ease(0.32, 0.46, y + 0.42 * abs(x)), ease(0.12, -0.12, z));
      r += hair * (0.1 + 0.03 * sin(x * 30 + y * 16));
      const socket = face * (bump(x, 0.33, 0.15) + bump(x, -0.33, 0.15)) * bump(y, 0.1, 0.09) + 0.7 * face * bump(y, -0.42, 0.03) * bump(x, 0, 0.2);
      return [x * r * 0.052, y * r * 0.067, z * r * 0.059, (1 - 0.5 * socket) * (1 - hair * 0.3 * (1 + sin(x * 30 + y * 16)))];
    },
    { loopU: true }
  );
  P.turned(CAST, [[0, -0.028], [0.022, -0.02], [0.03, 0], [0.022, 0.02], [0, 0.028]], 8, { crease: 2 });
  P.pop();
  P.push(0, 0.92, -0.05);
  P.turned(CAST, [[0, -0.034], [0.026, -0.022], [0.034, 0], [0.026, 0.022], [0, 0.034]], 8, { crease: 2 });
  P.pop();
  // Cushion between the head and the dome.
  P.turned(CAST, [[0.03, 0.955], [0.058, 0.972], [0.064, 0.985], [0.05, 0.998], [0.078, 1.01], [0.08, 1.03]], 12);
  arms.forEach(([x, y, z], k) => {
    const s = k ? 1 : -1,
      hand = [s * max(0.02, x), y, z],
      elbow = [s * 0.148, 0.6 + 0.02 * k, 0.02];
    P.rod(CAST, [[s * 0.098, 0.762, 0], [s * 0.13, 0.7, 0], elbow, [(elbow[0] + hand[0]) / 2 + s * 0.012, (elbow[1] + hand[1]) / 2, (elbow[2] + hand[2]) / 2 + 0.012], hand], (t) => (t < 0.12 ? 0.03 : t < 0.5 ? 0.031 - 0.012 * (t - 0.12) : 0.026 - 0.018 * (t - 0.5)), { seg: 9, sides: 7 });
    P.push(...hand, s * 0.3, 0.5, 0, [0.8, 0.55, 1.5]);
    P.turned(CAST, [[0, -0.022], [0.016, -0.014], [0.021, 0], [0.016, 0.014], [0, 0.022]], 6, { crease: 2 });
    P.pop();
    // Short sleeve.
    P.rod(CAST, [[s * 0.078, 0.782, 0], [s * 0.116, 0.742, 0.002], [s * 0.139, 0.68, 0.008]], (t) => 0.027 + 0.02 * t + 0.004 * sin(t * 9), { seg: 4, sides: 9 });
  });
  for (const s of [-1, 1]) {
    P.push(s * 0.045, 0.02, 0.105 + (s === knee ? 0.02 : 0), 0, 0, 0, [0.8, 0.6, 1.6]);
    P.turned(CAST, [[0.026, 0], [0.024, 0.014], [0.012, 0.026], [0, 0.028]], 7, { crease: 2 });
    P.pop();
  }
}

// Square with cut corners, half width a and corner cut c.
const cut = (a, c) => [[-a, a - c], [-a + c, a], [a - c, a], [a, a - c], [a, -a + c], [a - c, -a], [-a + c, -a], [-a, -a + c]];

export function wallace(P, G) {
  // Granite footing, then the shaped pedestal.
  P.pillar(look("#a7a096", { kind: "stone", rough: 0.85 }), cut(0.62, 0.2), [[0, -0.12], [0, 0.07], [-0.02, 0.09], [-0.2, 0.092]]);
  P.pillar(CAST, cut(0.4, 0.13), [[0.09, 0.09], [0.09, 0.17], [0.07, 0.19], [0.055, 0.225], [0.02, 0.25], [0.005, 0.29], [-0.03, 0.36], [-0.055, 0.5], [-0.055, 0.68], [-0.035, 0.76], [0.01, 0.8], [0.02, 0.83], [0.05, 0.85], [0.055, 0.9], [0.03, 0.925], [-0.02, 0.935], [-0.06, 0.94]]);
  for (let k = 0; k < 4; k++) {
    P.push(0, 0, 0, (k * PI) / 2);
    // Panel with a trident and two sea serpents.
    P.push(0, 0.545, 0.35, 0, -0.03);
    P.rod(CAST, [[-0.15, -0.15, 0], [-0.17, 0.02, 0], [-0.1, 0.16, 0], [0, 0.185, 0], [0.1, 0.16, 0], [0.17, 0.02, 0], [0.15, -0.15, 0], [0, -0.175, 0]], [0.013, 0.012], { closed: true, seg: 20, sides: 5, up: [0, 0, 1] });
    if (P.near) {
      P.rod(CAST, [[0, -0.14, 0.004], [0, 0.02, 0.01], [0, 0.14, 0.004]], 0.009, { seg: 2, sides: 5 });
      P.rod(CAST, [[-0.055, 0.13, 0.004], [-0.052, 0.06, 0.008], [0, 0.03, 0.01], [0.052, 0.06, 0.008], [0.055, 0.13, 0.004]], 0.008, { seg: 8, sides: 5 });
      for (const s of [-1, 1])
        P.rod(CAST, [[s * 0.02, -0.12, 0.004], [s * 0.08, -0.09, 0.012], [s * 0.05, -0.03, 0.016], [s * 0.1, 0.015, 0.012], [s * 0.13, -0.03, 0.006]], (t) => 0.015 * (1 - 0.75 * t), { seg: 9, sides: 5 });
    }
    P.pop();
    // Scrolled brackets at the corners.
    P.push(0, 0, 0, PI / 4);
    P.rod(CAST, [[0, 0.24, 0.5], [0, 0.33, 0.515], [0, 0.45, 0.45], [0, 0.6, 0.432], [0, 0.74, 0.455], [0, 0.81, 0.52], [0, 0.77, 0.555], [0, 0.735, 0.525]], (t) => [0.03 - 0.012 * t, 0.042], { up: [1, 0, 0], seg: 16, sides: 6, turn: PI / 6 });
    bolt(P, CAST, 0, 0.93, 0.44, 0, 0, 0.026);
    P.pop();
    P.pop();
  }
  // Basin: a shallow bowl with a grating, always wet.
  P.turned(DEEP, [[0, 0.9], [0.1, 0.902], [0.18, 0.92], [0.215, 0.95], [0.235, 0.955]], 20);
  P.turned(CAST, [[0.235, 0.94], [0.25, 0.962], [0.262, 0.955], [0.262, 0.935]], 20);
  if (P.near) for (let i = -3; i <= 3; i++) P.rod(CAST, [[i * 0.028, 0.925, -0.1], [i * 0.028, 0.925, 0.1]], 0.006, { sides: 4 });
  for (let k = 0; k < 4; k++) {
    P.push(0, 0, 0, (k * PI) / 2 + PI / 4);
    P.push(0, 0.955, 0.292, 0, 0, 0, 1);
    sister(P, k);
    P.pop();
    P.pop();
  }
  // Dome: entablature, a frieze of points, fish scales, dolphins and the lance.
  P.push(0, 1.985, 0);
  P.turned(CAST, [[0.2, 0], [0.42, 0], [0.445, 0.02], [0.45, 0.055], [0.43, 0.07], [0.43, 0.105], [0.465, 0.12], [0.472, 0.15], [0.44, 0.165], [0.4, 0.17]], 32);
  P.turned(DEEP, [[0.2, 0.09], [0.36, 0.05], [0.42, 0]], 20);
  if (P.near)
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * PI;
      P.push(sin(a) * 0.47, 0.16, cos(a) * 0.47, a);
      P.quad(CAST, [-0.03, -0.01, 0], [0.03, -0.01, 0], [0.0, 0.045, -0.012], [0, 0.045, -0.012]);
      P.pop();
    }
  P.skin(CAST, P.segments(48, 14), P.segments(9, 5), (u, v) => {
    const a = -u * 2 * PI,
      t = v * 1.32,
      row = v * 8,
      side = (u * 24 + (Math.floor(row) % 2) * 0.5) % 1,
      scale = (1 - (row % 1)) * (1 - (2 * side - 1) ** 2);
    const r = 0.41 * cos(t) ** 0.8 + 0.02 * scale * (1 - v);
    return [sin(a) * r, 0.165 + 0.33 * sin(t) + 0.02 * v, cos(a) * r, 0.5 + 0.7 * scale];
  }, { loopU: true, flip: true });
  P.turned(CAST, [[0.125, 0.475], [0.1, 0.5], [0.05, 0.515], [0.042, 0.545], [0.062, 0.56], [0.05, 0.58], [0.03, 0.6], [0.02, 0.64], [0.034, 0.66], [0.018, 0.69], [0.007, 0.735], [0, 0.745]], 12);
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2 + PI / 4;
    P.push(0, 0, 0, a);
    P.rod(CAST, [[0, 0.46, 0.205], [0, 0.5, 0.18], [0, 0.525, 0.12], [0, 0.57, 0.075], [0, 0.63, 0.07], [0, 0.66, 0.1]], (t) => 0.03 * (1 - 0.72 * t) + 0.012 * bump(t, 0.12, 0.1), { seg: 8, sides: 6 });
    P.pop();
  }
  P.pop();
  // The thread of water, no thicker than a finger.
  G?.rod(look("#e8f1f2", { rough: 0.06, metal: 0.42, wear: 1 }), [[0, 2.02, 0], [0, 1.5, 0.002], [0, 0.93, 0]], (t) => 0.0046 - 0.0014 * t, { seg: 10, sides: 6 });
  G?.turned(look("#33403d", { rough: 0.04, metal: 0.25, wear: 0.4 }), [[0.19, 0.928], [0, 0.932]], 18);
}
