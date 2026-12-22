import * as THREE from "./vendor/three.module.js";
import { clone } from "./vendor/jsm/utils/SkeletonUtils.js";
import { Builder } from "./builder.js";
import { map } from "./geodata.js";
import { segment } from "./contacts.js";
import { drape } from "./contours.js";
import { grade, poolGrade, groundHeight, steps, gardenY } from "./terrain.js";
import { Town } from "./blocks.js";
import { outline, streetWalls } from "./haussmann.js";
import { PIER, doorway, palace, parapet, pedestals, piers } from "./chaillot.js";
import { flights, treadRun } from "./stairs.js";
import { foyerFront } from "./foyer.js";
import { courtFloor, plinths } from "./court.js";
import { COURT, COURT_LEDGE } from "./court-plan.js";
import { plantGardens } from "./park.js";
import { cleared } from "./park-plan.js";
import { basinWater, waterCannons } from "./water.js";
import { roadway } from "./roadway.js";
import { Kit } from "./kit.js";
import { dressStreets } from "./streets.js";
import { age } from "./grime.js";
const { PI } = Math;
function footprint([outline, ...holes]) {
  const path = (p) => p.map(([x, z]) => new THREE.Vector2(x, -z));
  const s = new THREE.Shape(path(outline));
  s.holes = holes.map((p) => new THREE.Path(path(p)));
  return s;
}
function edges(ring, draw) {
  ring.forEach(([x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length],
      dx = u - x,
      dz = v - z,
      L = Math.hypot(dx, dz);
    if (L > 0.04) draw(x, z, u, v, L, -Math.atan2(dz, dx), i);
  });
}
function nameplate(text, bg = "#1e373b") {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 144;
  const c = canvas.getContext("2d");
  c.fillStyle = bg;
  c.fillRect(0, 0, 1024, 144);
  c.fillStyle = c.strokeStyle = "#ffedbd";
  c.strokeRect(6, 6, 1012, 132);
  c.font = "70px Georgia";
  c.textAlign = "center";
  c.fillText(text, 512, 97, 960);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffdd94, emissiveIntensity: 0.23 });
}
function interior(B, M, obstacles, side, x, z, w, h) {
  // Preserve a walk-through entrance between the surveyed piers.
  B.push(x, 0, z, (-side * PI) / 2);
  const solid = (u, v, a, b, H, minY = 0) =>
    obstacles.push({ x: x - side * v, z: z + side * u, w: b, d: a, minY, h: H, label: "Chaillot" });
  B.box(w, h - 5, 7.3, M.stone[1], 0, 4.1 + (h - 5) / 2, -4.45);
  solid(0, -4, w, 8.2, h, 4.1);
  const ivory = new THREE.MeshStandardMaterial({ color: "#e4cb9e", roughness: 0.71, emissive: 0x261506 });
  const wood = new THREE.MeshStandardMaterial({ color: "#4c2b21", roughness: 0.4 });
  const panel = side === 1 ? M.paints[0] : M.paints[2];
  B.box(w, 0.06, 8, M.slate, 0, 0.005, -4);
  for (const a of [-1, 1]) {
    B.box(0.09, 4, 8, ivory, a * (w * 0.5 - 0.012), 2.02, -4);
    B.box(0.135, 1.08, 8, panel, a * (w * 0.5 - 0.021), 0.56, -4);
    B.box(0.16, 0.047, 8, M.brass, a * (w * 0.5 - 0.035), 1.12, -4);
    for (let i = 0; i < 12; i++) B.box(0.06, 1.04, 0.04, wood, a * (w * 0.5 - 0.08), 0.56, -0.3 - i * 0.66);
  }
  B.box(w, 4, 0.09, wood, 0, 2.01, -7.89);
  B.box(w, 0.16, 8, wood, 0, 4.01, -4);
  const bulb = new THREE.MeshStandardMaterial({ emissive: 0xffdba0, emissiveIntensity: 2 });
  B.box(3.96, 0.66, 0.16, M.iron, 0, 4.49, 0.09);
  B.add(
    new THREE.PlaneGeometry(3.82, 0.54),
    nameplate(side > 0 ? "CAFÉ  DE  CHAILLOT" : "G A L E R I E"),
    0,
    4.49,
    0.18
  );
  for (const v of [-1, -4, -7]) {
    B.box(0.06, 0.62, 0.06, M.brass, 0, 3.8, v);
    B.cyl(0.32, 0.43, 0.27, M.brass, 0, 3.49, v, 24);
    B.cyl(0.32, 0.32, 0.12, bulb, 0, 3.34, v, 20);
  }
  if (side > 0) {
    B.box(2.94, 1.08, 0.7, M.paints[0], 0, 0.54, -6);
    B.box(3.08, 0.09, 0.83, M.trim, 0, 1.11, -6);
    solid(0, -6, 3.1, 0.83, 1.16);
    B.box(2.92, 0.88, 0.04, wood, 0, 0.56, -5.64);
    for (let i = 0; i < 36; i++) B.box(0.045, 0.86, 0.06, panel, (i - 17.5) * 0.081, 0.56, -5.609);
    for (const y of [0.09, 1.024]) B.box(2.96, 0.053, 0.08, M.brass, 0, y, -5.61);
    B.add(new THREE.PlaneGeometry(1.46, 0.236), nameplate("C A F É   •   1 9 3 7"), 0, 0.58, -5.56);
    const menu = nameplate("CAFÉ    •    CRÈME    •    THÉ");
    B.add(new THREE.PlaneGeometry(2.86, 0.42), menu, 0, 3.34, -7.74);
    for (const a of [-1, 1]) {
      B.push(a * (w / 2 - 0.116), 0, -3.96, (-a * PI) / 2);
      B.box(1.26, 1.56, 0.092, wood, 0, 2.17, 0);
      B.box(1.18, 1.46, 0.088, panel, 0, 2.17, 0.028);
      for (const [j, label] of ["EXPRESSO    2 €", "CHOCOLAT   5 €", "CROISSANT  3 €"].entries())
        B.add(new THREE.PlaneGeometry(1.03, 0.185), nameplate(label), 0, 2.52 - j * 0.35, 0.094);
      B.pop();
    }
    for (let i = 0; i < 5; i++) {
      B.cyl(0.084, 0.057, 0.12, M.frame, i * 0.32 - 0.6, 1.215, -6, 14);
      B.cyl(0.118, 0.1, 0.022, M.trim, i * 0.32 - 0.6, 1.16, -6, 16);
    }
    for (let i = 0; i < 3; i++) {
      B.box(3.65, 0.06, 0.37, M.paints[4], 0, 1.2 + i * 0.68, -7.65);
      for (let j = 0; j < 12; j++) {
        B.cyl(0.065, 0.065, 0.28, M.paints[(i + j) % 5], -1.6 + j * 0.29, 1.37 + i * 0.68, -7.65, 10);
        B.cyl(0.066, 0.066, 0.094, ivory, -1.6 + j * 0.29, 1.375 + i * 0.68, -7.65, 10);
        B.cyl(0.026, 0.05, 0.1, M.paints[(i + j) % 5], -1.6 + j * 0.29, 1.56 + i * 0.68, -7.65, 8);
      }
    }
  } else {
    B.box(1.3, 1, 1.3, M.trim, 0, 0.5, -5.7);
    solid(0, -5.7, 1.3, 1.3, 2.4);
    B.add(new THREE.TorusKnotGeometry(0.51, 0.103, 96, 10), M.brass, 0, 1.71, -5.7);
    for (const a of [-1, 1])
      for (let i = 0; i < 3; i++) {
        B.box(0.09, 2.16, 1.52, M.iron, a * (w / 2 - 0.09), 1.85, -1.45 - 2.5 * i);
        B.box(0.06, 1.99, 1.37, M.frame, a * (w / 2 - 0.15), 1.85, -1.45 - 2.5 * i);
        B.cyl(0.54, 0.54, 0.04, M.paints[(3 * i) % 5], a * (w / 2 - 0.2), 2.08, -1.45 - 2.5 * i, 28, 0, 0, PI / 2);
        B.box(0.05, 0.46, 1.32, M.terracotta, a * (w / 2 - 0.2), 1.37, -1.45 - 2.5 * i);
      }
  }
  B.pop();
}
function buildings(town, B, M, obstacles) {
  const shops = streetWalls(town, map.buildings);
  palace(town);
  pedestals(town);
  // What the chair bumps into follows the survey; doorways step eight metres in.
  for (const [h, ring, front, chaillot] of map.buildings) {
    const elevation = chaillot ? 0 : ring.reduce((a, [x, z]) => a + groundHeight(x, z), 0) / ring.length;
    const wall = (x, z, u, v, r) =>
      obstacles.push(
        segment({ label: chaillot ? "Palais de Chaillot" : "Façade", h: elevation + h + 1 }, x, z, u, v, r)
      );
    // House fronts stand out from the survey; the chair meets the stone as built.
    edges(chaillot ? ring : outline(ring, front).map((p) => [p.x, p.z]), (x, z, u, v, L, ry, i) => {
      const X = (x + u) / 2,
        Z = (z + v) / 2;
      if (!chaillot) return wall(x, z, u, v, 0.11);
      const tx = (u - x) / L,
        tz = (v - z) / L,
        r = PIER.out / 2;
      for (const at of piers(L, front.includes(i))) {
        const px = x + tx * at - tz * r,
          pz = z + tz * at + tx * r,
          d = PIER.w / 2 - r;
        wall(px - tx * d, pz - tz * d, px + tx * d, pz + tz * d, r);
      }
      if (!doorway(X, Z, L)) return wall(x, z, u, v, 0.2);
      const a = [x + (8 * (v - z)) / L, z - (8 * (u - x)) / L],
        b = [u + (8 * (v - z)) / L, v - (8 * (u - x)) / L];
      wall(x, z, ...a, 0.12);
      wall(...a, ...b, 0.15);
      wall(...b, u, v, 0.12);
      interior(B, M, obstacles, Math.sign(X), X, Z, L, h);
    });
  }
  return shops;
}
function relief(town, B, M, obstacles, rails) {
  const ledge = (ax, az, bx, bz, base, h, w = 0.45, extra) => {
    const id = "stone-" + rails.length;
    rails.push({ id, ax, az, bx, bz, height: h });
    const ob = { railId: id, h, label: "Muret", x: (ax + bx) / 2, z: (az + bz) / 2, w: Math.hypot(bx - ax, bz - az) + 0.08, d: w, yaw: -Math.atan2(bz - az, bx - ax), line: [ax, az, bx, bz], ...extra };
    obstacles.push(ob);
    parapet(town, ax, az, bx, bz, base, h, w);
  };
  const band = (l, r, near, far, y, m = M.esplanade) => B.span(l, r, y - 0.28, y, far, near, m);
  band(-74, 74, 45, 12, 0);
  for (let i = 0; i < steps.length; i++) {
    const [edge, y] = steps[i],
      end = steps[i + 1]?.[0] ?? -50;
    const inner = edge <= -20.6 ? 36 : 0;
    // Single treads are cut from the stone of their steps; only the landings are paved.
    if (treadRun(i + 1)) continue;
    for (const s of [-1, 1]) {
      const x = (s * (72 + inner)) / 2;
      band(x - (72 - inner) / 2, x + (72 - inner) / 2, edge + 0.03, end + 0.05, y);
    }
  }
  band(-36, 36, -20.6, -35.35, -1.25);
  B.span(-36, 36, gardenY, -1.27, -34, -20.6, M.stone[1]);
  flights(town, obstacles);
  for (const s of [-1, 1]) {
    const x = s * 72,
      u = s * 246;
    B.quad(
      M.gravel,
      ...(s === 1
        ? [
            [x, 0, 12],
            [u, 0, 12],
            [u, -13, -50],
            [x, -13, -50],
          ]
        : [
            [u, 0, 12],
            [x, 0, 12],
            [x, -13, -50],
            [u, -13, -50],
          ])
    );
    // Cheek walls and seats belong to the steps, with no free-standing trick ramps.
    ledge(36 * s, -20.7, 36 * s, -35.35, -13, -0.53, 0.61);
    ledge(s * 16, -5.2, s * 16, -14.5, -1.3, -0.74, 0.56);
    ledge(18 * s, 13, 18 * s, 22.4, 0, 0.48, 0.62);
    ledge(18 * s, 47, 18 * s, 56.2, 0, 0.48, 0.62);
    ledge(39 * s, -58, 39 * s, -74, -13, -12.49, 0.55);
  }
  // Only the parapet: the wall it stands on is the front of the theatre, doors and all.
  ledge(-36.28, -35.35, 36.28, -35.35, -1.9, -0.46, 0.72, { minY: -1.9 });
  foyerFront(town, obstacles);
  for (const s of [-1, 1]) ledge(s * COURT_LEDGE.x, COURT_LEDGE.z0, s * COURT_LEDGE.x, COURT_LEDGE.z1, gardenY, gardenY + COURT_LEDGE.h, 0.56);
  plinths(town, obstacles);
  courtFloor(band, M, 246);
  band(-246, 246, COURT.end, -262, -13, M.gravel);
}
function fountain(scene, B, M, obstacles, rails) {
  const water = basinWater();
  B.add(new THREE.ShapeGeometry(footprint([map.basin])), water, 0, -12.86, 0, -PI / 2);
  edges(map.basin, (x, z, u, v, L, ry) => {
    const h = -12.58 + poolGrade,
      id = L > 9 ? "bassin-" + rails.length : null;
    if (id) rails.push({ id, ax: x, az: z, bx: u, bz: v, height: h });
    const ob = segment({ h, railId: id, label: "Fontaine de Varsovie" }, x, z, u, v, 0.24);
    obstacles.push(ob);
    B.box(L + 0.13, 0.34, 0.39, M.stone[0], ob.x, -12.83, ob.z, ry);
    B.box(L + 0.17, 0.11, 0.5, M.trim, ob.x, -12.635, ob.z, ry);
  });
  const nozzles = [];
  for (let i = 0; i < 20; i++) {
    const row = Math.floor(i / 10),
      x = ((i % 10) - 4.5) * 1.78,
      z = -119 - row * 3;
    B.cyl(0.1, 0.17, 0.85, M.brass, x, -12.52, z - 0.12, 20, -0.75);
    B.add(new THREE.SphereGeometry(0.26, 20, 12), M.iron, x, -12.8, z);
    obstacles.push({ x, z, radius: 0.4, w: 0.8, d: 0.8, h: -12.25 + poolGrade, label: "Jet de la fontaine" });
    nozzles.push({ x, y: -12.2 + poolGrade, z: z - 0.42, up: 13.1 + row * 0.9, out: 12.4, water: -12.84 + poolGrade });
  }
  return waterCannons(scene, nozzles);
}
function monuments(B, M, obstacles) {
  const bronze = age(new THREE.MeshStandardMaterial({ color: "#43564b", metalness: 0.67, roughness: 0.43 }), { touch: 0, roost: 8, loss: 0.6 });
  B.push(0.2, grade(0.2, 115.5), 115.5, PI);
  // Each step of a plinth stops the chair where its own edge is.
  const plinth = (x, z, w, d, h, label, inner) => obstacles.push({ x, z, w, d, h: h + grade(x, z), label, inner });
  plinth(0.2, 115.5, 5, 7.8, 0.18, "Monument Foch");
  plinth(0.2, 115.5, 4.5, 7.3, 0.41, "Monument Foch", true);
  plinth(0.2, 115.5, 3.8, 6.4, 0.93, "Monument Foch", true);
  plinth(0.2, 115.5, 3.35, 6.12, 10, "Monument Foch", true);
  for (const [w, d, y, h] of [
    [5, 7.8, 0, 0.18],
    [4.5, 7.3, 0.18, 0.23],
    [3.8, 6.4, 0.41, 0.52],
    [3.35, 6.12, 0.93, 3.55],
    [3.75, 6.37, 4.48, 0.21],
    [3.45, 6.15, 4.69, 0.33],
  ])
    B.box(w, h, d, M.trim, 0, y + h / 2, 0);
  B.add(new THREE.PlaneGeometry(2.8, 0.4), nameplate("F O C H", "#8d816d"), 0, 2.77, 3.07);
  const ball = new THREE.SphereGeometry(1, 18, 14);
  const oval = (x, y, z, a, b, c, r = 0) => B.add(ball, bronze, x, y, z, r, 0, 0, a, b, c);
  const link = (a, b, r, s) => {
    const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
    );
    B.cyl(s, r, dir.length(), bronze, ...a.map((v, i) => (v + b[i]) / 2), 12, e.x, e.y, e.z);
  };
  oval(0, 7.2, -0.25, 0.78, 0.9, 1.97);
  oval(0, 7.9, 1.25, 0.51, 1.33, 0.68, 0.48);
  oval(0, 8.85, 1.92, 0.38, 0.48, 0.9, 0.51);
  for (const s of [-1, 1]) {
    oval(s * 0.42, 7.05, -1.34, 0.44, 0.89, 0.69);
    oval(s * 0.2, 9.3, 1.6, 0.083, 0.32, 0.11, 0.34);
    for (const k of [-1, 1]) {
      const knee = [s * 0.45, 6.08, k * 1.35 + s * 0.32],
        hoof = [s * 0.45, 5.13, k * 1.42 + s * 0.65];
      link([s * 0.45, 7.28, k * 1.18], knee, 0.36, 0.15);
      link(knee, hoof, 0.14, 0.12);
      oval(...hoof, 0.18, 0.14, 0.24);
    }
    link([s * 0.28, 8.09, -0.34], [s * 0.75, 7.7, 0.32], 0.28, 0.21);
    link([s * 0.75, 7.7, 0.32], [s * 0.84, 6.95, 0.15], 0.22, 0.13);
    link([s * 0.38, 9.24, -0.26], [s * 0.48, 8.62, 0.02], 0.21, 0.154);
    link([s * 0.48, 8.62, 0.02], [0, 8.57, 0.79], 0.15, 0.11);
  }
  oval(0, 8.62, -0.3, 0.52, 0.94, 0.46);
  oval(0, 9.77, -0.27, 0.28, 0.37, 0.31);
  B.cyl(0.4, 0.35, 0.19, bronze, 0, 10.06, -0.27, 20);
  oval(0, 9.99, -0.01, 0.31, 0.053, 0.29);
  oval(0, 6.64, -2.16, 0.22, 1.26, 0.27, 0.25);
  B.pop();
  for (const s of [-1, 1])
    for (const z of [18.8, 29.5, 40.3, 51.1]) {
      const x = s > 0 ? 23.65 : -22.6;
      plinth(x, z, 2.35, 2.35, 0.28, "Statue");
      plinth(x, z, 2.05, 2.05, 5.68, "Statue", true);
    }
}
export function buildTrocadero(scene, B, M, obstacles, helpers) {
  const rails = [],
    town = new Town();
  const start = obstacles.length;
  B.deform = drape;
  relief(town, B, M, obstacles, rails);
  roadway(B, M, map.trees);
  B.deform = null;
  for (const ob of obstacles.slice(start)) {
    if (ob.label === "Haie" || ob.railId) ob.terrainOffset = grade(ob.x, ob.z);
    ob.h += grade(ob.x, ob.z);
  }
  for (const r of rails) {
    r.height += grade((r.ax + r.bx) * 0.5, (r.az + r.bz) * 0.5);
    r.terrainOffset = grade((r.ax + r.bx) * 0.5, (r.az + r.bz) * 0.5);
  }
  const K = new Kit(obstacles),
    shops = buildings(town, B, M, obstacles);
  town.build(scene);
  monuments(B, M, obstacles);
  B.push(0, poolGrade, 0);
  const update = fountain(scene, B, M, obstacles, rails);
  B.pop();
  plantGardens(scene, obstacles);
  const trees = map.trees.filter(([x, z]) => !cleared(x, z)).map(([x, z], i) => ({
    x,
    z,
    local: true,
    scale: 0.76 + 0.22 * Math.sin(3.21 * i) ** 2,
    y: groundHeight(x, z),
    lite: Math.hypot(x, z - 106) > 99 && (z > 0 || Math.abs(x) > 62),
    grate: z > 60 && Math.hypot(x, z - 115) < 95,
  }));
  dressStreets(scene, { K, B, M, trees, shops });
  return { rails, trees, update };
}
