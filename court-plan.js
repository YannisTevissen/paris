// The court under the terrace, on paper: what is paved, where things stand.
// Pavement, park, people, lamps and bicycles all read this one drawing. No three.js here.
const WAY = 6;
export const COURT = { half: 36, wall: -35.35, foot: -50, end: -95.7, way: WAY };
const SIDE = 32.6,
  APRON = -40.6,
  RIM = 0.34;
// Flags on one side of the axis, [from x, to x, from z, to z, kind]; the first that fits counts.
const flags = [
  // A dark edging round the gravel panels, and dark lines that lead the eye to the doors.
  [WAY - RIM, WAY, APRON, COURT.end, "sidewalk"],
  [WAY, SIDE, APRON - RIM, APRON, "sidewalk"],
  [WAY, SIDE, -48, -48 + RIM, "sidewalk"],
  [SIDE - RIM, SIDE, APRON, -48, "sidewalk"],
  [0, COURT.half, APRON, COURT.wall, "esplanade"],
  [0, WAY, COURT.foot, APRON, "esplanade"],
  [SIDE, COURT.half, COURT.foot, APRON, "esplanade"],
  [WAY, SIDE, COURT.foot, -48, "esplanade"],
  // Past the stairs only a ladder of stone goes on, down to the rim of the basin.
  [WAY - 1.6, WAY, COURT.end, COURT.foot, "esplanade"],
  ...[0, 1, 2, 3, 4, 5, 6].map((i) => [0, WAY, -57.3 - 6.4 * i, -55.7 - 6.4 * i, "esplanade"]),
].map(([a, b, c, d, kind]) => [a, b, Math.min(c, d), Math.max(c, d), kind]);
export function courtFlag(x, z) {
  const u = Math.abs(x);
  for (const [a, b, c, d, kind] of flags) if (u >= a && u < b && z >= c && z < d) return kind;
  return "gravel";
}
export const courtPaved = (x, z) => z > COURT.end && courtFlag(x, z) !== "gravel";
// Every line where the kind of floor can change.
export const COURT_LINES = {
  x: [...new Set(flags.flatMap(([a, b]) => [a, b, -a, -b]))].sort((a, b) => a - b),
  z: [...new Set([...flags.flatMap((f) => [f[2], f[3]]), COURT.foot])].sort((a, b) => b - a),
};

// Leaves the wind has swept into the corners by the stairs, more of them than fell there.
export const courtDrift = (x, z) => (z > COURT.foot ? 0.75 * Math.exp(-((36 - Math.abs(x)) ** 2) / 30 - ((z + 37) ** 2) / 60) + 0.12 * (Math.abs(x) < 36) : 0);
export const BEASTS = { x: 19.3, z: -44.4, w: 4.1, d: 1.62, h: 1.34 };
// Low ledges beside the way to the doors: to sit on, or to slide along.
export const COURT_LEDGE = { x: 8.1, z0: -42.2, z1: -46.6, h: 0.42 };
export const BENCHES = [28.5, 23.75, 19, -19, -23.75, -28.5].map((x) => ({ x, z: -36.36, w: 2.7, d: 0.5, h: 0.45 }));
export const TUBS = [26.13, 16.63, -16.63, -26.13].map((x, i) => ({ x, z: -36.95 - (i % 2) * 0.03, yaw: [0.03, -0.02, 0.05, -0.04][i], form: i % 3 ? "tiers" : "cone" }));
// Chairs, dragged about by whoever sat there last: x, z, the way they face.
export const COURT_CHAIRS = [[26.9, -45.6, 2.7], [28.0, -45.9, -2.7], [27.7, -44.2, 0.5], [12.6, -45.9, 2.2], [-13.1, -42.3, 3.5], [-14.2, -42.5, 2.6], [-27.2, -45.9, 3.4], [-29.9, -42.6, 1.2], [-28.7, -42.1, -2.2]];
// People on the steps, a few together and close to the cheek walls, so the middle stays free: x, z.
export const STEP_SEATS = [
  [[36.95, -44.9], [37.72, -44.9]],
  [[70.95, -40.8], [70.2, -40.8], [69.5, -41.2]],
  [[-37.0, -31.2], [-37.75, -31.2]],
  [[-70.9, -45.2], [-70.1, -45.2]],
];
// What they put down beside them: what, x, z, which way it is turned.
export const STEP_THINGS = [["guitar", 36.4, -46.1, 0], ["bag", 38.3, -44.75, 0.3], ["bag", 71.35, -42.2, 1.2], ["bag", -38.35, -31.1, -0.4], ["bag", -69.55, -45.0, 0.1]];
// Bicycles against the stone: which one, x, z, which way it points, how far it leans.
export const COURT_BIKES = [[1, -33.3, -36.62, 1.6, 0.13], [4, -32.7, -36.98, 1.52, 0.17], [2, 33.5, -36.62, -1.57, -0.13]];
export const courtLamps = [-1, 1].map((s) => ({ x: s * 12.6, z: -49, yaw: 0 }));
// The squared blocks the cheek walls of the stairs end on, each under a street lamp.
export const STAIR_BLOCKS = [-1, 1].flatMap((s) => [
  { x: s * 35.8, z: -50.4, w: 1.36, d: 1.6, base: -13, h: 1.02 },
  { x: s * 72.2, z: -50.4, w: 1.36, d: 1.6, base: -13, h: 1.02 },
  { x: s * 72.2, z: -20.3, w: 1.3, d: 1.3, base: -1.25, h: 0.86 },
]);
courtLamps.push(...STAIR_BLOCKS.map(({ x, z, base, h }) => ({ x, z, yaw: 0, y: base + h + 0.045 })));
// Low lights let into the walls beside the steps: the face they sit in, z, the side it looks to.
export const STEP_LIGHTS = [-1, 1].flatMap((s) => [-23.4, -28.6, -33.2, -38.6, -43, -47.4].flatMap((z) => [{ x: s * 36.26, z, out: s }, { x: s * 71.75, z, out: -s }]));
// The hall lights the ground in front of its windows.
export const courtGlows = [0, 9.5, 19, 28.5].flatMap((x) => (x ? [x, -x] : [0])).map((x) => ({ x, z: -38.2, r: 9, power: x ? 0.62 : 0.95, color: 0xffc27a }));
courtGlows.push(...STEP_LIGHTS.map(({ x, z, out }) => ({ x: x + 1.1 * out, z, r: 6.5, power: 0.5, color: 0xffb866 })));
