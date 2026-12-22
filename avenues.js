import { map } from "./geodata.js";
// The survey is cut along z = 45, z = 325 and x = ±245. This module carries the
// streets on across those cuts, before anything reads the map: the terrain, the
// light probe and the occlusion bake all see one continuous quarter.
//
// Each avenue has its own frame: s metres outwards from the square, t metres to
// the right of someone walking away from it.
const frame = (ox, oz, dx, dz) => {
  const L = Math.hypot(dx, dz);
  return { ox, oz, dx: dx / L, dz: dz / L, yaw: -Math.atan2(dz, dx) };
};
export const avenues = {
  wilson: frame(-60, 102, -0.9145, -0.4046),
  kleber: frame(-60, 152, -0.947, 0.3215),
  poincare: frame(-38, 196, -0.5905, 0.807),
  eylau: frame(0, 200, 0, 1),
  mandel: frame(38, 184, 0.567, 0.8237),
  doumer: frame(150, 112, 0.94, 0.34),
  tour: frame(160, 125, 0.777, 0.63),
  franklin: frame(163, 33.2, 0.949, -0.315),
  chaillot: frame(166, 53.2, 1, 0.018),
  greuze: frame(61, 287.4, 0.31, 0.95),
  passy: frame(222, 15, 1, 0),
};
export const at = ({ ox, oz, dx, dz }, s, t) => [ox + dx * s - dz * t, oz + dz * s + dx * t];
export const local = ({ ox, oz, dx, dz }, x, z) => [
  (x - ox) * dx + (z - oz) * dz,
  (z - oz) * dx - (x - ox) * dz,
];

// Avenue du Président Wilson runs on below the palace, rue Franklin round its other wing.
map.roads.push(
  [[[-152.9, 45], [-175.6, 45], [-246, 13.9], [-246, 12], [-227.5, 12]]],
  [[[-200.1, 45], [-222.8, 45], [-240.5, 37.2], [-240.5, 45], [-246, 45], [-246, 24.7]]],
  [
    [
      [133, 45], [141, 38], [150, 32.6], [163, 27.6], [185, 20.8], [204, 15.6], [222, 12.2], [246, 12.1],
      [246, 17.5], [222, 20.6], [206, 24.3], [168, 38.4], [166.5, 41.5], [166.1, 45],
      [160.5, 45], [159.4, 41], [156.5, 39.4], [152, 41], [145.4, 45],
    ],
  ]
);
map.paving.push(
  [[[-74, 45], [-152.9, 45], [-227.5, 12], [-74, 12]]],
  [[[-175.6, 45], [-200.1, 45], [-246, 24.7], [-246, 13.9]]],
  [[[-222.8, 45], [-240.5, 45], [-240.5, 37.2]]],
  [[[133, 45], [141, 38], [150, 32.6], [163, 27.6], [185, 20.8], [204, 15.6], [222, 12.2], [222, 12], [74, 12], [74, 45]]],
  [[[145.4, 45], [152, 41], [156.5, 39.4], [159.4, 41], [160.5, 45]]],
  [[[166.1, 45], [166.5, 41.5], [168, 38.4], [206, 24.3], [222, 20.6], [246, 17.5], [246, 45]]]
);
// Where rue de la Tour leaves avenue Paul Doumer the survey shows two benches
// and no pavement under them: the refuge they stand on, with its three planes.
const soften = (ring) =>
  ring.flatMap(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return [[x * 0.76 + u * 0.24, z * 0.76 + v * 0.24], [x * 0.24 + u * 0.76, z * 0.24 + v * 0.76]];
  });
const refuge = soften(soften([[185.6, 131.8], [188.4, 129.6], [208, 136.6], [208.8, 139.6], [205.8, 150.8], [202.8, 151.6], [186.8, 139]]));
map.roads[0].push(refuge);
map.paving.push([refuge]);
map.trees.push([190.4, 134.8], [204.4, 140.4], [203.2, 147.2]);
// The even side of avenue Georges Mandel, missing from the survey: five
// houses between the cemetery and the block that closes the avenue.
const party = [80, 98.5, 117, 135.5, 154, 171.5];
[24.2, 27.1, 21.6, 26.2, 23.4].forEach((h, i) => {
  const [a, b] = [party[i], party[i + 1]],
    set = -31 - (i % 2) * 0.18;
  const ring = [[a, set], [b, set], [b, -45], [a, -45]].map(([s, t]) => at(avenues.mandel, s, t));
  map.buildings.push([h, ring, i ? [0] : [0, 3], 0]);
});
map.trees = map.trees.filter(([x, z]) => {
  const [s, t] = local(avenues.mandel, x, z);
  return !(s > 78 && s < 174 && t < -28 && t > -48);
});

// Zebra crossings: centre and the angle of the stripes' run, across each mouth
// of the square and halfway up the longer avenues.
const cross = (a, s, t) => {
  const [x, z] = at(avenues[a], s, t);
  return [x, z, Math.atan2(avenues[a].dz, avenues[a].dx)];
};
export const crossings = [
  [-30, 95, 0],
  [29, 95, 0],
  [-54, 133, Math.PI / 2],
  [54, 135, Math.PI / 2],
  cross("wilson", 26, 0.5),
  cross("wilson", 118, 0.5),
  cross("kleber", 14, 3.3),
  cross("kleber", 104, 3.3),
  cross("poincare", 9.5, -0.2),
  cross("poincare", 82, -0.2),
  cross("eylau", 7, 0),
  cross("eylau", 62, 0),
  cross("mandel", 14, -1.3),
  cross("mandel", 70, -1.3),
  cross("doumer", 0, -4.3),
  cross("doumer", 50, -5),
  cross("tour", 41, -3),
  [117.8, 69.9, -0.848],
];

// No trunk stands in the way of a crossing or on its dropped kerbs.
map.trees = map.trees.filter(([x, z]) =>
  crossings.every(([u, v, a]) => {
    const along = (x - u) * Math.cos(a) + (z - v) * Math.sin(a),
      over = (z - v) * Math.cos(a) - (x - u) * Math.sin(a);
    return Math.abs(along) > 1.9 || Math.abs(over) > 17;
  })
);

// The survey puts six planes in the great stairs, one of them in the way up.
export const onStairs = (x, z) => Math.abs(x) < 72 && z > -50 && z < 12;
map.trees = map.trees.filter(([x, z]) => !onStairs(x, z));

// Along the cuts a polygon edge is the end of the paper, not a kerb.
export const cut = (x, z, u, v) =>
  (z === v && (z === 45 || z === 12 || z >= 325)) || (Math.abs(x) >= 245 && Math.abs(u) >= 245);

// The wall of the cimetière de Passy, from the first houses of rue du
// Commandant-Schlœsing round the square and up avenue Georges Mandel.
export const cemetery = [
  [184, 153.6], [174, 148.9], [160, 138.2], [148, 131.6], [134, 129.6], [117, 130.2], [101, 128.8],
  [94.5, 130.2], [90.4, 134.6], [88.6, 146], [87.2, 158], [83.4, 172], [79.8, 186], [80.4, 198.6],
  [92, 216.2], at(avenues.mandel, 80, -31.4),
];
