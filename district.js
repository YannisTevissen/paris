import * as THREE from "./vendor/three.module.js";
import { Builder } from "./builder.js";
import { surface } from "./materials.js";

const signs = new Map();
function enamel(text, color, ink = "#fff2cb") {
  const key = text + color;
  if (signs.has(key)) return signs.get(key);
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 192;
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, 1024, 192);
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = 4;
  g.strokeRect(12, 12, 1000, 168);
  g.font = "bold 91px Georgia, serif";
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillText(text, 512, 100, 942);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 0.72,
    roughness: 0.36,
  });
  signs.set(key, m);
  return m;
}

export const stations = [
  { x: -10, z: 58.4, name: "Trocadéro", exit: [-7, 58.4, Math.PI / 2] },
  { x: -120, z: -28, name: "Passage des Arts", exit: [-114, -28, Math.PI / 2] },
  { x: 120, z: -28, name: "Cour des Lilas", exit: [114, -28, -Math.PI / 2] },
];
export function shelter(x, z) {
  return Math.abs(x) > 115.9 && Math.abs(x) < 125.65 && (Math.abs(z - 27) < 6.65 || Math.abs(z + 28) < 6.65);
}
export function activity(x, z) {
  const i = stations.findIndex((s, index) =>
    index === 0
      ? Math.abs(s.z - z) < 1.07 && Math.abs(s.x - x) < 2.78
      : Math.abs(s.z - z) < 4.4 && Math.abs(s.x - x) < 3.75
  );
  if (i >= 0) {
    const to = stations[(i + 1) % stations.length];
    return { text: "Métro → " + to.name, to };
  }
  if (Math.abs(x) > 116 && Math.abs(z - 27) < 5.9)
    return x > 0
      ? { text: "Café · santé et nitro", cafe: true }
      : { text: "Galerie · lancer le chrono", tour: true };
  if (Math.hypot(x + 30, z - 53.6) < 2.8) return { text: "Crêperie · santé et nitro", cafe: true };
  return null;
}

export function buildDistrict(scene, obstacles, treeSpots) {
  const B = new Builder();
  const paint = (color, roughness = 0.65, metalness = 0.1) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const stone = surface("limestone", [1, 1], { tileSize: 2.4 }),
    zinc = surface("slate"),
    oak = surface("wood"),
    dark = paint("#183833"),
    brass = paint("#b88a44", 0.34, 0.68),
    red = paint("#7d2329"),
    marble = paint("#e3decc"),
    iron = paint("#18212a"),
    blue = paint("#153458"),
    tile = paint("#ccdad6", 0.24),
    copper = paint("#6b9989", 0.5, 0.55);
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff0d7, emissive: 0xffce88, emissiveIntensity: 2 });
  const colors = [red, brass, blue, copper, marble];
  const sign = (text, bg, x, y, z, width, ry = 0) =>
    B.add(new THREE.PlaneGeometry(width, width * 0.1875), enamel(text, bg), x, y, z, 0, ry, 0, 1, 1, 1, true);
  for (const s of [-1, 1]) {
    // A pair of tree-lined crescents. The dark inlaid bands join the two
    // side streets, with a circular court and a rideable line on either side.
    const path = new THREE.CatmullRomCurve3(
      [
        [82, -28],
        [99, -28],
        [108, -25],
        [110, -14],
        [107, 0],
        [110, 15],
        [107, 24],
        [99, 27],
        [82, 27],
      ].map(([x, z]) => new THREE.Vector3(s * x, 0.003, z))
    );
    for (const offset of [-2.32, 2.32]) {
      const curve = [];
      for (let i = 0; i <= 72; i++) {
        const point = path.getPoint(i / 72),
          dir = path.getTangent(i / 72);
        curve.push(point.add(new THREE.Vector3(-dir.z * offset, 0, dir.x * offset)));
      }
      B.add(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve), 90, 0.048, 6).scale(1, 0.17, 1),
        brass,
        0,
        0.003,
        0
      );
    }
    for (const [x, z, r] of [
      [114, 0, 3.8],
      [119, 46, 2.35],
      [119, -46, 2.35],
    ]) {
      treeSpots.push({ x: s * x, z, scale: 0.82 });
      B.cyl(r, r - 0.16, 0.48, stone, s * x, 0.24, z, 48);
      B.cyl(r + 0.06, r + 0.06, 0.09, oak, s * x, 0.51, z, 48);
      B.cyl(r - 0.52, r - 0.54, 0.08, dark, s * x, 0.595, z, 48);
      for (const dr of [1, 1.32, 2.42])
        B.add(
          new THREE.RingGeometry(r + dr, r + dr + 0.12, 80),
          dr === 1 ? brass : zinc,
          s * x,
          0.007,
          z,
          -Math.PI / 2
        );
      obstacles.push({ x: s * x, z, radius: r + 0.05, w: 2 * r + 0.1, d: 2 * r + 0.1, h: 0.63, label: "Planter" });
    }
    for (const z of [-28, 27]) {
      // Local +z faces the square. No portal or loading transition on entry.
      const station = z < 0,
        cafe = !station && s > 0;
      const title = station ? "MÉTRO" : cafe ? "CAFÉ  LILAS" : "GALERIE  16";
      const tint = station ? dark : cafe ? red : blue,
        bg = station ? "#124239" : cafe ? "#74151c" : "#173758";
      const solid = (x, v, w, d, h, minY = 0, label = title) => {
        obstacles.push({ x: s * (120.75 - v), z: z + s * x, w: d, d: w, h, minY, label });
      };
      B.push(s * 120.75, 0, z, (-s * Math.PI) / 2);
      B.box(13.45, 4.35, 0.27, stone, 0, 2.175, -4.65);
      solid(0, -4.65, 13.45, 0.27, 4.35);
      B.box(13.4, 0.025, 9.52, station ? tile : oak, 0, 0.0125, 0);
      for (const a of [-1, 1]) {
        B.box(0.32, 4.35, 9.5, stone, a * 6.58, 2.175, 0);
        solid(a * 6.58, 0, 0.32, 9.5, 4.35);
        B.box(4.5, 4.2, 0.36, tint, a * 4.4, 2.1, 4.53);
        solid(a * 4.4, 4.53, 4.5, 0.36, 4.2);
        // Framed shop fronts, waist-height dado and an inset curved display.
        B.box(3.88, 2.25, 0.04, station ? marble : iron, a * 4.4, 1.8, 4.73);
        for (const y of [0.64, 2.96]) B.box(4.02, 0.08, 0.14, brass, a * 4.4, y, 4.74);
        for (const k of [-1, 1]) B.box(0.08, 2.35, 0.14, brass, a * 4.4 + k * 1.97, 1.8, 4.74);
        sign(
          station ? stations[s < 0 ? 1 : 2].name : cafe ? "Café  ·  Crèmes" : "Affiches  ·  Paris",
          bg,
          a * 4.4,
          2.19,
          4.76,
          3.53
        );
        for (let i = -3; i <= 3; i++)
          B.box(0.32, 0.44 + 0.1 * Math.cos(i), 0.08, colors[(i + 4) % 5], a * 4.4 + i * 0.44, 1.11, 4.78);
        B.cyl(0.16, 0.18, 3.32, brass, a * 2.15, 1.66, 4.69, 18);
        // Pendant lamps and ceiling joists.
        for (const v of [-2, 1.55]) {
          B.cyl(0.015, 0.015, 1.05, iron, a * 3.35, 3.67, v, 8);
          B.cyl(0.085, 0.35, 0.32, tint, a * 3.35, 3.18, v, 20);
          B.cyl(0.245, 0.25, 0.053, lamp, a * 3.35, 3.01, v, 20);
        }
      }
      B.box(13.95, 0.36, 10.06, zinc, 0, 4.32, 0);
      solid(0, 0, 13.95, 10.06, 4.5, 4.14);
      B.box(14.1, 0.1, 10.16, brass, 0, 4.51, 0);
      for (let i = -6; i <= 6; i += 2) B.box(0.1, 0.18, 9.54, tint, i, 4.05, 0);
      B.box(4.6, 0.86, 0.35, tint, 0, 3.75, 4.54);
      solid(0, 4.54, 4.6, 0.35, 4.19, 3.32);
      sign(title, bg, 0, 3.74, 4.75, 4.4);
      // A seamed barrel-vault roof and a deep scalloped street canopy.
      const barrel = new THREE.CylinderGeometry(4.94, 4.94, 13.84, 36, 1, true, 0, Math.PI);
      barrel.scale(0.34, 1, 1);
      B.add(barrel, station ? copper : zinc, 0, 4.55, 0, 0, 0, Math.PI / 2);
      for (const end of [-1, 1]) {
        const cap = new THREE.CircleGeometry(4.94, 36, 0, Math.PI).scale(1, 0.34, 1);
        B.add(cap, tint, end * 6.92, 4.55, 0, 0, (end * Math.PI) / 2, 0, 1, 1, 1, true);
      }
      for (let i = -6; i <= 6; i++) {
        B.box(0.98, 0.068, 1.24, i % 2 ? tint : marble, i, 3.23, 5.25, 0, 0.22);
        B.box(0.98, 0.18, 0.062, i % 2 ? tint : marble, i, 3.02, 5.84);
      }
      B.box(12.74, 0.22, 0.11, tint, 0, 0.22, -4.46);
      sign(station ? "LIGNE  06" : cafe ? "Maison Lilas" : "Roue Libre", bg, 0, 3.31, -4.46, 5.6);
      if (station) {
        for (let i = -3; i <= 3; i++) {
          B.box(0.29, 1.05, 1.32, iron, i * 1.65, 0.53, -2.24);
          B.box(0.275, 0.055, 1.28, brass, i * 1.65, 1.073, -2.24);
          B.box(0.15, 0.024, 0.15, lamp, i * 1.65, 1.12, -1.85);
          solid(i * 1.65, -2.24, 0.29, 1.32, 1.14);
        }
        B.box(12.62, 0.24, 0.055, blue, 0, 1.86, -4.45);
        for (let i = -5; i <= 5; i++) B.cyl(0.09, 0.09, 0.078, marble, i, 1.86, -4.395, 12, Math.PI / 2);
      } else if (cafe) {
        B.box(10.3, 1, 0.9, oak, 0, 0.52, -2.56);
        B.box(10.6, 0.09, 1, marble, 0, 1.05, -2.56);
        solid(0, -2.56, 10.6, 1, 1.1);
        for (const y of [1.32, 1.98, 2.64]) {
          B.box(10, 0.064, 0.43, oak, 0, y, -4.23);
          for (let i = -13; i <= 13; i++) {
            const h = 0.19 + 0.12 * Math.abs(Math.sin(i * 1.67 + y)),
              x = i * 0.359;
            if ((i + Math.round(y * 3)) % 5 === 0) continue;
            const glass = i % 3 ? dark : red;
            B.cyl(0.071, 0.077, h, glass, x, y + 0.035 + h * 0.5, -4.19);
            B.cyl(0.024, 0.071, 0.06, glass, x, y + 0.065 + h, -4.19);
            B.cyl(0.022, 0.024, 0.076, glass, x, y + 0.133 + h, -4.19);
            B.cyl(0.024, 0.024, 0.033, brass, x, y + 0.169 + h, -4.19);
            B.cyl(0.078, 0.079, 0.102, i % 2 ? marble : brass, x, y + 0.032 + h * 0.5, -4.19);
          }
        }
        // Espresso machine, ceramic cups and saucers on the bar.
        B.box(1.02, 0.52, 0.52, iron, 2.73, 1.35, -2.62);
        B.box(1.11, 0.07, 0.63, brass, 2.73, 1.58, -2.59);
        for (const x of [-3.6, -3.22, 0.55, 2.49, 2.96]) {
          B.cyl(0.125, 0.121, 0.015, marble, x, 1.113, -2.29, 24);
          B.cyl(0.068, 0.045, 0.099, marble, x, 1.165, -2.29, 20);
          B.cyl(0.056, 0.05, 0.003, oak, x, 1.215, -2.29, 20);
          B.add(new THREE.TorusGeometry(0.032, 0.009, 6, 16), marble, x + 0.068, 1.173, -2.29);
        }
        for (const a of [-1, 1])
          for (const v of [-0.47, 2.24]) {
            const x = a * 4.46;
            B.cyl(0.66, 0.65, 0.063, marble, x, 0.76, v, 32);
            B.cyl(0.045, 0.13, 0.73, brass, x, 0.38, v);
            for (const t of [-1, 1]) {
              B.cyl(0.295, 0.29, 0.12, red, x + t, 0.47, v, 24);
              B.cyl(0.056, 0.2, 0.44, iron, x + t, 0.22, v);
            }
            solid(x, v, 2.66, 1.34, 0.81);
          }
      } else {
        // Original geometric print series, hung on the back and return walls.
        for (const x of [-4.6, -2.3, 0, 2.3, 4.6]) {
          B.box(1.96, 2.28, 0.09, iron, x, 1.68, -4.43);
          B.box(1.8, 2.12, 0.06, marble, x, 1.68, -4.35);
          B.cyl(0.65, 0.65, 0.042, x < 0 ? red : brass, x, 1.87, -4.28, 40, Math.PI / 2);
          for (let j = 0; j < 6; j++) B.box(1.36, 0.069, 0.023, blue, x, 1 + j * 0.152, -4.23, 0, 0, x * 0.061);
        }
        for (const a of [-1, 1]) {
          B.box(1.6, 0.85, 1.6, stone, a * 4, 0.44, 0.28);
          solid(a * 4, 0.28, 1.6, 1.6, 2.6);
          B.add(new THREE.TorusKnotGeometry(0.58, 0.12, 96, 12, 2, 3), a > 0 ? brass : copper, a * 4, 1.8, 0.28);
        }
      }
      B.pop();
      // Enamel wayfinding over the entrance to each side street.
      B.push(s * 84, 0, z, (-s * Math.PI) / 2);
      for (const a of [-1, 1]) {
        B.cyl(0.068, 0.102, 4.2, dark, 5.68 * a, 2.1, 0, 16);
        obstacles.push({ x: s * 84, z: z + 5.68 * a, w: 0.19, d: 0.19, radius: 0.1, h: 4.2, label: "Signpost" });
      }
      B.box(11.45, 0.103, 0.155, dark, 0, 4.1, 0);
      B.box(5.1, 1, 0.188, tint, 0, 4.1, 0);
      sign(title, bg, 0, 4.1, 0.105, 5);
      sign(title, bg, 0, 4.1, -0.105, 5, Math.PI);
      B.pop();
    }
  }
  B.build(scene);
}

// A circuit through both alleys, with a choice of lines across the central plaza.
export const gates = [
  [-91, 27],
  [-110, 18],
  [-107, -13],
  [-91, -28],
  [-48, -28],
  [0, -30],
  [46, -28],
  [91, -28],
  [110, -19],
  [107, 12],
  [91, 27],
  [45, 26],
  [0, 26],
  [-46, 27],
  [-91, 27],
  [-111, 27],
];
export function timeTrial(scene) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3, 0.065, 10, 64),
    new THREE.MeshBasicMaterial({ color: 0xdcff4b })
  );
  ring.userData.static = true;
  ring.visible = false;
  scene.add(ring);
  let index = 0,
    elapsed = 0;
  return {
    get current() {
      return ring.visible ? gates[index] : null;
    },
    start() {
      index = 0;
      elapsed = 0;
      ring.visible = true;
    },
    cancel() {
      ring.visible = false;
    },
    step(dt, player) {
      if (!ring.visible) return;
      elapsed += dt;
      let [x, z] = gates[index];
      if (Math.hypot(x - player.x, z - player.z) < 3.15) {
        index++;
        if (index === gates.length) {
          ring.visible = false;
          return { time: elapsed, points: Math.max(500, Math.round(6000 - elapsed * 48)) };
        }
        [x, z] = gates[index];
      }
      ring.position.set(x, 0.12, z);
      ring.rotation.y = Math.atan2(player.x - x, player.z - z);
      return {
        gate: index + 1,
        total: gates.length,
        time: elapsed,
        distance: Math.round(Math.hypot(player.x - x, player.z - z)),
      };
    },
  };
}
