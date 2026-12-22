import { map } from "./geodata.js";
import { COLUMNS, PANELS } from "./ads.js";
import { wells, wellDepth } from "./terrain.js";
const names = ["Wilson", "Kléber", "Poincaré", "Georges Mandel", "Cimetière de Passy", "Paul Doumer"];
export const stations = map.metro.map(([ref], i) => {
  const { x, z, a, b } = wells[i];
  return { x, z, name: ref + " · " + names[ref - 1], exit: [x + 2.35 * a, z + 2.35 * b, Math.atan2(a, b)] };
});
// The two walk-through rooms under the palace.
export function shelter(x, z) {
  return Math.abs(x) > 27.7 && Math.abs(x) < 35.5 && Math.abs(z - (x > 0 ? 35.6 : 35.05)) < 1.9;
}
// Things to do nearby, never things you must do.
export function activity(x, z) {
  if ([...COLUMNS, ...PANELS].some((c) => Math.hypot(x - c.x, z - c.z) < 6.5)) return { posters: true, key: "V", text: "See the posters" };
  const i = wellDepth(x, z, 1.6)
    ? wells.reduce((best, w, k) => (Math.hypot(w.x - x, w.z - z) < Math.hypot(wells[best].x - x, wells[best].z - z) ? k : best), 0)
    : -1;
  if (i < 0) return null;
  const to = stations[(i + 1) % stations.length];
  return { key: "X", text: "Métro to " + to.name.split(" · ")[1], to };
}
