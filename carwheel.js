import { all, refine, part, fold, thin, loose } from "./carsurf.js";
import { Kit, FINISH, pillow, place, turned } from "./carkit.js";

// Wheels at a radius of one metre's third, scaled to each car. The axle is z,
// the street side faces +z.
export const WHEEL = 0.315;
const TAU = Math.PI * 2;
const tyre = [
  [0.2, -0.082], [0.24, -0.1], [0.285, -0.099], [0.3085, -0.076], [0.3147, -0.034], [0.307, -0.032], [0.307, -0.023],
  [0.315, -0.021], [0.315, 0.021], [0.307, 0.023], [0.307, 0.032], [0.3147, 0.034], [0.3085, 0.076], [0.293, 0.095],
  [0.265, 0.103], [0.236, 0.098], [0.211, 0.074],
];
const plainTyre = [[0.2, -0.09], [0.27, -0.1], [0.31, -0.075], [0.315, 0], [0.31, 0.075], [0.27, 0.1], [0.211, 0.08]];

// The openings between spokes, as a signed distance over the wheel's face.
const twin = (n, spread, half) => (x, y) => {
  const r = Math.hypot(x, y),
    step = TAU / n,
    a = Math.atan2(y, x),
    b = a - step * Math.round(a / step),
    across = Math.abs(r * Math.sin(b)),
    spoke = Math.abs(across - spread * (0.35 + r * 3.2)) - half * (1.25 - r * 1.4);
  return all(0.014, -spoke, 0.062 - r, r - 0.19);
};
const slots = (n) => (x, y) => {
  const r = Math.hypot(x, y),
    step = TAU / n,
    a = Math.atan2(y, x),
    b = a - step * Math.round(a / step);
  return Math.hypot(Math.max(0, Math.abs(r - 0.148) - 0.018), r * Math.sin(b)) - 0.0145;
};
const DESIGNS = {
  sport: { holes: twin(5, 0.021, 0.0125), metal: FINISH.alloy, dish: 0.03 },
  fine: { holes: twin(9, 0.0001, 0.0092), metal: FINISH.graphite, dish: 0.022 },
  cover: { holes: slots(9), metal: FINISH.satin, dish: -0.012 },
};
function build({ holes, metal, dish }, near) {
  const kit = new Kit(),
    seg = near ? 26 : 10;
  kit.half = false;
  kit.trim(turned(near ? tyre : plainTyre, seg), FINISH.tyre);
  const lip = [[0.211, 0.074], [0.2115, 0.08], [0.207, 0.082], [0.203, 0.076], [0.196, 0.05], [0.19, 0.02], [0.186, -0.06]];
  kit.trim(turned(near ? lip : [[0.212, 0.078], [0.204, 0.08], [0.19, 0.0]], seg), metal);
  const height = (r) => 0.05 + dish * (r / 0.2) ** 2,
    rings = near ? 7 : 3;
  let face = loose(turned(Array.from({ length: rings + 1 }, (_, i) => [0.012 + (0.193 * i) / rings, height(0.012 + (0.193 * i) / rings)]).reverse(), near ? 30 : 15));
  face = part(refine(face, holes, null, near ? 0.0014 : 0.006, near ? 0.013 : 0.04), holes)[1];
  const mark = face.mark;
  face = thin(face, near ? { tol: 0.0009, bend: 0.09 } : { tol: 0.003, bend: 0.3 });
  kit.trim(face, metal);
  if (near) kit.trim(fold(face, 0.022, { mark, radius: 0.0022 }), metal);
  // Brake disc, drum and the dark behind them.
  kit.trim(turned([[0.0001, -0.02], [0.186, -0.02]].reverse(), near ? 16 : 8), FINISH.void);
  if (near) {
    kit.trim(turned([[0.075, 0.012], [0.138, 0.012], [0.139, 0]].reverse(), 24), FINISH.steel);
    kit.trim(turned([[0.0001, 0.026], [0.07, 0.024], [0.076, 0.0]].reverse(), 14), FINISH.cast);
    kit.trim(turned([[0.0001, 0.0585], [0.018, 0.0575], [0.0265, 0.054], [0.028, 0.048]].reverse(), 12), FINISH.graphite);
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * TAU;
      kit.trim(place(pillow(0.0075, 0.0075, 0.007, { n: 2.6, around: 6, rings: 4 }), 0.044 * Math.cos(a), 0.044 * Math.sin(a), 0.053), FINISH.steel);
    }
  }
  return kit.done().trim;
}
export const wheelNames = Object.keys(DESIGNS);
export const buildWheel = (name, level) => build(DESIGNS[name], level === 0);
