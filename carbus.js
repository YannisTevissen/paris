import { smax, ramp, all, outline, sheet, shift, fold } from "./carsurf.js";
import { FINISH, LENS, TINT, printed, OWN_NUMBER, pillow, place, rod, panel, turned } from "./carkit.js";
import { workshop, underside, plainWheels, search } from "./carbody.js";
import { SIGN } from "./carpaint.js";

// A twelve-metre city bus: low floor, black glazing band, three doors on the
// pavement side. Same conventions as carbody.js.
export const BUS = {
  L: 11.95,
  W: 2.55,
  H: 3.02,
  axles: [3.35, -2.6],
  R: 0.48,
  tyre: 1.35,
  arch: 0.06,
  sill: 0.31,
  belt: () => 1.02,
  plan: () => 1.265,
  driverAt: [4.95, 1.0, -0.72],
};
const H = BUS.L / 2;
const ends = (z) => {
  const u = z / 1.275;
  return 0.12 * u * u + 0.12 * u ** 8;
};
const front = (x, y, z) => x - H + ends(z) + 0.075 * Math.max(0, y - 0.9) + 0.1 * ramp(0.62, 0.3, y);
const rear = (x, y, z) => -x - H + ends(z) * 0.6 + 0.02 * Math.max(0, y - 1);
function hull(x, y, z) {
  const side = Math.abs(z) - 1.265 + 0.03 * Math.max(0, y - 1) ** 2 + 0.02 * ramp(0.6, 0.3, y);
  let d = smax(side, front(x, y, z), 0.2);
  d = smax(d, rear(x, y, z), 0.14);
  d = smax(d, y - BUS.H + 0.05 * z * z, 0.16);
  return smax(d, BUS.sill - y, 0.05);
}
const GRID = [
  { step: 0.5, rows: [1, 3, 4, 3, 6], cap: 7 },
  { step: 1.2, rows: [1, 2, 2, 2, 3], cap: 4 },
  { step: 3.9, rows: [1, 1, 1, 1, 2], cap: 2 },
];
function ring(rows) {
  const path = [[0.26, 0.8], [0.3, 1.275], [1.02, 1.275], [2.55, 1.24], [2.92, 1.13], [3.1, 0]];
  const points = path.slice(1).flatMap(([y1, z1], i) => {
    const [y0, z0] = path[i];
    return Array.from({ length: rows[i] + (i === 4 ? 1 : 0) }, (_, j) => [y0 + ((y1 - y0) * j) / rows[i], z0 + ((z1 - z0) * j) / rows[i]]);
  });
  return () => points;
}
function stations(step) {
  const n = Math.round((2 * H - 0.8) / step);
  return [-H, -H + 0.12, -H + 0.27, ...Array.from({ length: n + 1 }, (_, i) => -H + 0.42 + ((2 * H - 0.9) * i) / n), H - 0.3, H - 0.13, H];
}
const DOORS = [4.62, 0.35, -4.35];

export function buildBus(level) {
  const shop = workshop(hull, level),
    { kit, near, far, take, metal, hem, slim, pocket } = shop,
    { step, rows, cap } = GRID[level];
  const ahead = (s) => (x, y, z) => (x > H - 0.9 ? s(x, y, z) : 1),
    behind = (s) => (x, y, z) => (x < 0.9 - H ? s(x, y, z) : 1);
  const whole = sheet(hull, { xs: stations(step), ring: ring(rows), cap, core: H - 1.4, height: 1.3 });
  let shell = whole;
  for (const a of BUS.axles) {
    const [, rest] = take(shell, (x, y, z) => (z > 0.6 ? Math.hypot(x - a, y - BUS.R) - BUS.R - BUS.arch : 0.4));
    hem(rest.mark, 0.04, 0.006);
    shell = rest;
  }
  shell = windows(shop, shell, ahead, behind);
  shell = lamps(shop, shell, ahead, behind);
  // Livery: a green skirt that sweeps up over the engine.
  const [skirt, upper] = take(shell, (x, y) => y - 0.8 - 2.4 * ramp(-3.4, -6.4, x) ** 1.4);
  metal(skirt, (t) => kit.trim(t, FINISH.jade));
  metal(upper);
  underside({ T: BUS, kit, far, reach: BUS.R + BUS.arch });
  doors(shop, whole);
  if (far) plainWheels(kit, BUS);
  else inside(kit, near);
  signs(kit, near);
  if (near) fittings(kit);
  return kit.done();
}

function windows({ kit, near, far, take, hem, slim }, shell, ahead, behind) {
  const band = (x, y, z) => (z > 0.9 ? all(0.07, 1.04 - y, y - 2.6, x - H + 0.62, -H + 0.5 - x) : 1),
    screen = ahead((x, y, z) => all(0.12, 0.92 - y, y - 2.9, z - 1.12)),
    aft = behind((x, y, z) => all(0.1, 1.72 - y, y - 2.72, z - 1.0));
  const parts = [
    [band, (x, y) => Math.max(0.045 - Math.abs(((x + 60.4) % 1.42) - 0.71), 1.1 - y, y - 2.5), TINT.coach],
    [screen, (x, y, z) => all(0.1, 0.96 - y, y - 2.5, z - 1.08), TINT.coach],
    [aft, (x, y, z) => all(0.08, 1.78 - y, y - 2.4, z - 0.93), TINT.privacy],
  ];
  for (const [s, pane, tint] of parts) {
    let piece;
    [piece, shell] = take(shell, s);
    if (far) {
      kit.trim(slim(piece), FINISH.glazing);
      continue;
    }
    hem(shell.mark, 0.008, 0.002);
    const [glass, frame] = take(piece, pane);
    kit.trim(shift(slim(frame), near ? -0.004 : 0), FINISH.gloss);
    kit.glass(shift(slim(glass), near ? -0.004 : 0), tint);
  }
  return shell;
}

function lamps({ kit, near, far, take, hem, slim, pocket }, shell, ahead, behind) {
  const eye = outline([[0.6, 0.55], [1.0, 0.57], [1.12, 0.68], [0.98, 0.72], [0.64, 0.68]], 0.02);
  let lamp;
  [lamp, shell] = take(shell, ahead((x, y, z) => eye(z, y)));
  hem(shell.mark, 0.01, 0.002);
  if (near) {
    pocket(lamp, 0.09, FINISH.gloss, FINISH.graphite);
    kit.glass(shift(slim(lamp), -0.002), TINT.cover);
    for (const [z, r] of [[0.7, 0.045], [0.84, 0.05]]) {
      const x = search((v) => hull(v, 0.63, z), 4, 8) - 0.04;
      kit.trim(place(turned([[r * 1.24, 0.03], [r * 1.05, -0.006], [r * 0.96, -0.05]], 18), x, 0.63, z, 0, Math.PI / 2, 0), FINISH.chrome);
      kit.lens(place(turned([[0.0001, 0.012], [r * 0.6, 0.007], [r * 0.98, -0.012]], 16), x, 0.63, z, 0, Math.PI / 2, 0), LENS.beam);
    }
    const [strip] = take(lamp, (x, y, z) => Math.max(0.93 - z, y - 0.64));
    kit.lens(shift(slim(strip), -0.02), LENS.day);
  } else kit.lens(slim(lamp), LENS.day);
  for (const [y0, y1, lens] of [[0.86, 1.08, LENS.turn], [1.12, 1.34, LENS.tail], [1.38, 1.6, LENS.brake]]) {
    const ring = outline([[1.06, y0], [1.16, y0], [1.16, y1], [1.06, y1]], 0.02);
    [lamp, shell] = take(shell, behind((x, y, z) => ring(z, y)));
    hem(shell.mark, 0.01, 0.002);
    kit.lens(shift(slim(lamp), near ? -0.003 : 0), lens);
  }
  // Bumper, and the louvres of the engine bay.
  let dark;
  [dark, shell] = take(shell, ahead((x, y) => y - 0.46));
  kit.trim(slim(dark), FINISH.plastic);
  [dark, shell] = take(shell, behind((x, y, z) => all(0.03, 0.98 - y, y - 1.52, z - 0.78)));
  if (!near) kit.trim(slim(dark), FINISH.plastic);
  else {
    hem(shell.mark, 0.014, 0.003);
    pocket(dark, 0.05, FINISH.plastic, FINISH.void);
    for (let y = 1.03; y < 1.5; y += 0.055) {
      const [slat, rest] = take(dark, (x, v) => Math.abs(v - y) - 0.016),
        set = shift(slim(slat), -0.012);
      kit.trim(set, FINISH.plastic);
      kit.trim(fold(set, 0.02, { mark: slat.mark, radius: 0 }), FINISH.plastic);
      dark = rest;
    }
  }
  return shell;
}

// Glazed doors, a little proud of the right-hand side only.
function doors({ kit, near, far, take, slim }, whole) {
  kit.once(() => {
    for (const at of DOORS) {
      const [door] = take(whole, (x, y, z) => (z > 0.9 ? all(0.05, Math.abs(x - at) - 0.64, 0.36 - y, y - 2.62) : 1));
      const frame = shift(slim(door), 0.036);
      if (far) {
        kit.trim(frame, FINISH.gloss);
        continue;
      }
      kit.trim(fold(frame, 0.04, { mark: door.mark, radius: 0.003 }), FINISH.gloss);
      const [leaf, edge] = take(frame, (x, y) => all(0.05, Math.abs(Math.abs(x - at) - 0.315) - 0.255, 0.46 - y, y - 2.5));
      kit.trim(slim(edge), FINISH.gloss);
      kit.trim(shift(slim(leaf), -0.006), { ...FINISH.gloss, rough: 0.03 });
      if (near) kit.trim(rod([[at + 0.05, 0.95, 1.35], [at + 0.05, 1.3, 1.36], [at + 0.05, 1.7, 1.35]], 0.014, 6), FINISH.satin);
    }
  });
}

function inside(kit, near) {
  const v = (x, y, z, ny) => ({ x, y, z, nx: 0, ny, nz: 0 }),
    slab = (y, ny, z = 1.2) => [
      [v(-H + 0.3, y, 0, ny), v(H - 0.4, y, 0, ny), v(H - 0.4, y, z, ny)],
      [v(-H + 0.3, y, 0, ny), v(H - 0.4, y, z, ny), v(-H + 0.3, y, z, ny)],
    ];
  kit.trim(slab(0.75, 1), FINISH.tub);
  kit.trim(slab(2.66, -1, 1.1), FINISH.white);
  // Ceiling lights, which is how one sees a bus coming at night.
  kit.lens(place(pillow(H - 1.2, 0.012, 0.05, { n: 8, around: 8, rings: 4 }), 0.2, 2.64, 0.55), LENS.day);
  const fine = near ? { around: 10, rings: 6 } : { around: 6, rings: 4 };
  kit.once(() => {
    for (let i = 0; i < 9; i++)
      for (const z of [-0.98, -0.52, 0.98, 0.52]) {
        const x = 3.6 - i * 0.92;
        if (z > 0 && DOORS.some((d) => Math.abs(d - x) < 0.8)) continue;
        kit.trim(place(pillow(0.04, 0.36, 0.2, { n: 3.4, ...fine }), x, 1.25, z, 0, 0, 0.12), FINISH.seat);
        // Somebody on every third seat.
        if ((i * 7 + Math.round(z * 10)) % 3 || !near) continue;
        kit.trim(place(pillow(0.12, 0.28, 0.19, { n: 2.6, ...fine }), x + 0.16, 1.36, z), i % 2 ? FINISH.coat : FINISH.cloth);
        kit.trim(place(pillow(0.09, 0.115, 0.075, { n: 2.2, ...fine }), x + 0.17, 1.78, z), FINISH.skin);
        kit.trim(place(pillow(0.095, 0.09, 0.082, { n: 2.2, ...fine }), x + 0.15, 1.81, z), FINISH.hair);
      }
    if (!near) return;
    for (let i = 0; i < 6; i++) kit.trim(rod([[3 - i * 1.4, 0.75, 0.3], [3 - i * 1.4, 1.7, 0.3], [3 - i * 1.4, 2.66, 0.3]], 0.016, 6), FINISH.brass);
  });
}

// Destination, line number and number plates, readable from afar.
function signs(kit, near) {
  const plate = (y, w, h, row, dir, rough) => {
    const x = dir * search((v) => hull(dir * v, y, 0), 4, 8) + dir * (near ? 0.012 : 0.045);
    kit.trim(panel(x, y, 0, w, h, dir, dir * -0.075 * (y > 1)), printed(row, rough));
  };
  kit.once(() => {
    plate(2.66, 1.7, 0.2, SIGN.bus, 1, 0.15);
    plate(2.56, 0.42, 0.2, SIGN.line, -1, 0.15);
    plate(0.53, 0.52, 0.11, OWN_NUMBER, 1);
    plate(0.68, 0.52, 0.11, OWN_NUMBER, -1);
  });
}

function fittings(kit) {
  // Mirrors on long arms.
  kit.trim(rod([[H - 0.32, 2.72, 1.05], [H + 0.12, 2.74, 1.24], [H + 0.2, 2.6, 1.36], [H + 0.2, 2.45, 1.38]], 0.018, 6), FINISH.plastic);
  kit.trim(place(pillow(0.07, 0.21, 0.12, { n: 3, around: 14, rings: 8 }), H + 0.18, 2.26, 1.38, 0, 0.2, 0), FINISH.plastic);
  kit.trim(place(pillow(0.004, 0.18, 0.1, { n: 3.4, around: 14, rings: 6 }), H + 0.112, 2.26, 1.395, 0, 0.2, 0), FINISH.mirror);
  kit.once(() => {
    const at = (y, z) => search((x) => hull(x, y, z), 4, 8);
    for (const [z0, z1] of [[-0.95, -0.1], [0.05, 0.9]]) {
      const p = (z, y) => [at(y, z) + 0.014, y, z];
      kit.trim(rod([p(z0, 1.06), p((z0 + z1) / 2, 1.12), p(z1, 1.18)], 0.009, 5), FINISH.rubber);
      kit.trim(rod([p(z0 + 0.5, 0.93), p((z0 + z1) / 2, 1.13)], 0.012, 5), FINISH.plastic);
    }
  });
}
