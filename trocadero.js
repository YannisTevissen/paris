import * as THREE from "./vendor/three.module.js";
import { clone } from "./vendor/jsm/utils/SkeletonUtils.js";
import { Builder } from "./builder.js";
import { map } from "./geodata.js";
import { segment } from "./contacts.js";
import { drape } from "./contours.js";
import { grade, baseHeight, poolGrade, groundHeight, steps, gardenY, carriageway } from "./terrain.js";
import { parkTexture, surface } from "./materials.js";
const { PI } = Math;
function footprint([outline, ...holes]) {
  const path = (p) => p.map(([x, z]) => new THREE.Vector2(x, -z));
  const s = new THREE.Shape(path(outline));
  s.holes = holes.map((p) => new THREE.Path(path(p)));
  return s;
}
function extrude(B, m, poly, base, top) {
  const g = new THREE.ExtrudeGeometry(footprint(poly), { depth: top - base, bevelEnabled: false });
  B.add(g, m, 0, base, 0, -PI / 2, 0, 0, 1, 1, 1, true);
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
  B.box(w, h - 4.1, 8.2, M.stone[1], 0, 4.1 + (h - 4.1) / 2, -4);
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
function buildings(B, M, obstacles, { spec, pane, pick, facade, rand }) {
  const travertine = surface("concrete", [1, 1], {
    tileSize: 4.8,
    macro: 0.08,
    grime: 0.85,
    streaks: 0.126,
    courses: true,
  });
  travertine.color.setRGB(1.68, 1.53, 1.31);
  travertine.normalScale.set(0.115, 0.115);
  const bronze = new THREE.MeshStandardMaterial({ color: "#514637", metalness: 0.63, roughness: 0.36 });
  for (const [h, ring, front, palace] of map.buildings) {
    const outline = [],
      stone = palace ? travertine : pick(M.stone);
    const foot = ring.map(([x, z]) => groundHeight(x, z));
    const elevation = palace ? 0 : foot.reduce((a, b) => a + b) / foot.length;
    const base = Math.min(-0.3, Math.min(...foot) - elevation - 0.55);
    B.push(0, elevation, 0);
    const floors = Math.max(2, Math.min(6, Math.round((h - 5) / 3.12)));
    const S = spec(12, { floors, stone, paint: pick(M.paints), door: pick(M.doors) });
    const top = palace ? h : Math.min(S.cornice, Math.max(h - 1.6, 4));
    const wall = (x, z, u, v, r = 0.09) =>
      obstacles.push(
        segment({ label: palace ? "Palais de Chaillot" : "Façade", h: elevation + h + 1 }, x, z, u, v, r)
      );
    edges(ring, (x, z, u, v, L, ry, i) => {
      const X = (x + u) / 2,
        Z = (z + v) / 2,
        nx = -(v - z) / L,
        nz = (u - x) / L;
      outline.push([x, z]);
      const door = palace && Math.abs(Math.abs(X) - 27.6) < 0.5 && Math.abs(Z - 35) < 0.84 && L > 3.5;
      if (door) {
        const a = [x - 8 * nx, z - 8 * nz],
          b = [u - 8 * nx, v - 8 * nz];
        outline.push(a, b);
        wall(x, z, ...a);
        wall(...a, ...b);
        wall(...b, u, v);
        interior(B, M, obstacles, Math.sign(X), X, Z, L, h);
      } else wall(x, z, u, v, !palace && front.includes(i) ? 0.48 : 0.09);
      if (palace) {
        B.push(X, 0, Z, ry);
        B.box(L + 0.02, 0.64, 0.65, M.trim, 0, h - 0.3, 0);
        B.box(L + 0.02, 0.14, 0.83, M.trim, 0, h - 0.72, 0);
        if (!door) B.box(L, 1.05, 0.38, M.granite, 0, groundHeight(X, Z) + 0.46, 0);
        if (L > 1 && Math.abs(X) < 35 && Z > 11 && Z < 59) {
          for (let y = door ? 5.4 : 1.35; y < h - 2; y += 1.35) B.box(L, 0.023, 0.024, M.granite, 0, y, 0.009);
        }
        const opening = front.includes(i) && L > 2.65;
        if (opening) {
          const n = Math.max(1, Math.round(L / 4.55)),
            pitch = L / n;
          const y0 = door ? 5 : 1.28 + Math.min(0, groundHeight(X, Z) * 0.42),
            y1 = h - 3.5;
          for (let j = 0; j < n; j++) {
            const mid = -L / 2 + (j + 0.5) * pitch,
              width = pitch * 0.68;
            B.box(width + 0.28, y1 - y0 + 0.31, 0.22, bronze, mid, (y0 + y1) / 2, 0.05);
            for (let k = 0; k < 4; k++) {
              const height = (y1 - y0) / 4,
                a = y0 + k * height;
              pane(B, M, mid - width / 2, mid + width / 2, a + 0.08, a + height - 0.08, 0.184, [
                rand() * 900,
                width,
                height,
                1,
                0,
                0,
                width,
                height,
              ]);
              B.box(width + 0.25, 0.13, 0.24, bronze, mid, a, 0.14);
              for (const s of [-1, 1])
                B.box(0.058, height, 0.12, bronze, mid + (width * s) / 6, a + height / 2, 0.2);
            }
            B.box(width + 0.38, 0.21, 0.47, M.trim, mid, y1 + 0.15, 0.1);
            if (j > 0) {
              B.box(0.95, h - 2, 0.66, M.trim, mid - pitch / 2, (h - 2) / 2, 0.19);
            }
          }
        }
        B.box(L, 0.15, 0.41, M.trim, 0, h - 2.1, 0);
        B.pop();
        return;
      }
      if (!front.includes(i) || L < 3.6) return;
      if (L > 6.2 && L < 48 && Math.hypot(X, Z - 128) < 131 && h > 10) {
        B.push(X + nx * 0.46, 0, Z + nz * 0.46, ry);
        facade(B, M, L, S, "front");
        B.pop();
      } else {
        B.push(X, 0, Z, ry);
        const n = Math.round(L / 3.2),
          f = Math.max(1, Math.floor(top / 3.1)),
          dy = top / f;
        for (let k = 0; k < f; k++)
          for (let j = 0; j < n; j++) {
            const a = -L / 2 + ((j + 0.5) * L) / n,
              b = k * dy + 0.48;
            pane(B, M, a - 0.67, a + 0.67, b, b + 2.25, 0.04, [rand() * 900, 1.34, 2.25, 0, 0, 0, 1.34, 2.25]);
            B.box(0.067, 2.25, 0.12, M.frame, a, b + 1.12, 0.08);
            B.box(1.64, 0.12, 0.32, M.trim, a, b, 0.1);
          }
        for (const level of [top, top - dy, dy]) B.box(L, 0.27, 0.54, M.trim, 0, level, 0.1);
        B.pop();
      }
      // Street-facing zinc mansards and dormers break up the surveyed roof line.
      if (h - top > 1.3) {
        B.push(X, 0, Z, ry);
        const H = h - top,
          depth = Math.min(1.54, H * 0.44);
        B.box(L, 0.18, depth + 0.26, M.zinc, 0, top, depth / 2);
        B.quad(M.slate, [-L / 2, top, depth], [L / 2, top, depth], [L / 2, h, 0.015], [-L / 2, h, 0.015], 3);
        const n = Math.max(1, Math.floor(L / 4.15));
        for (let i = 0; i < n; i++) {
          const a = -L / 2 + ((i + 0.5) * L) / n;
          B.box(1.34, 1.32, depth * 0.77, M.zinc, a, top + 0.71, 0.59 * depth);
          B.box(1.45, 0.12, depth, M.zinc, a, top + 1.41, 0.56 * depth);
          pane(B, M, a - 0.49, a + 0.49, top + 0.26, top + 1.22, depth + 0.014, [
            rand() * 900,
            0.98,
            0.96,
            0,
            0,
            0,
            0.98,
            0.96,
          ]);
          B.box(0.06, 1, 0.13, M.frame, a, top + 0.71, depth + 0.06);
        }
        B.pop();
      }
      if (L > 7) B.box(1.32, 3.6, 0.89, M.chimney, X - nx * 2, h - 0.04, Z - nz * 2, ry);
    });
    extrude(B, stone, [outline], base, top);
    if (!palace) extrude(B, M.slate, [outline], top, Math.max(h, top + 0.48));
    B.pop();
  }
}
function roads(B, M) {
  B.span(-246, 246, -0.34, -0.13, 45, 326, M.asphalt);
  for (const p of map.paving) {
    B.add(new THREE.ShapeGeometry(footprint(p)), M.sidewalk, 0, 0, 0, -PI / 2, 0, 0, 1, 1, 1, true);
    for (const ring of p)
      edges(ring, (x, z, u, v, L, ry) =>
        B.box(L + 0.03, 0.15, 0.22, M.granite, (x + u) / 2, -0.073, (z + v) / 2, ry)
      );
  }
  // Gully grates follow the actual carriageway edge, with the longer
  // side parallel to the kerb. Sample both sides to reject median slivers.
  let distance = 0;
  for (const polygon of map.roads)
    for (const ring of polygon)
      edges(ring, (x, z, u, v, L, ry) => {
        distance += L;
        if (distance < 24 || L < 1.4) return;
        const dx = (v - z) / L,
          dz = (x - u) / L;
        for (const dir of [-1, 1]) {
          const X = (x + u) / 2 + dir * 0.39 * dx,
            Z = (z + v) / 2 + dir * 0.39 * dz;
          if (!carriageway(X, Z) || carriageway(X - dir * 0.85 * dx, Z - dir * 0.85 * dz)) continue;
          B.add(new THREE.PlaneGeometry(0.72, 0.41), M.drain, X, -0.112, Z, -PI / 2, 0, -ry);
          if (distance > 29 && carriageway(X + dir * 2.35 * dx, Z + dir * 2.35 * dz)) {
            B.add(
              new THREE.PlaneGeometry(0.79, 0.79),
              M.manhole,
              X + dir * 2.35 * dx,
              -0.108,
              Z + dir * 2.35 * dz,
              -PI / 2,
              0,
              -ry
            );
          }
          distance = 0;
          break;
        }
      });
  // Perpendicular stripes at the pedestrian refuges and radial avenues.
  for (const [x, z, a] of [
    [-30, 95, 0],
    [29, 95, 0],
    [0, 185, 0],
    [-54, 133, PI / 2],
    [54, 135, PI / 2],
    [-68, 159, 0.28],
    [-50, 191, 0.93],
    [44, 192, -0.93],
  ]) {
    for (let d = -17; d <= 17; d++) {
      const u = x - d * Math.sin(a),
        v = z + d * Math.cos(a);
      if (carriageway(u, v) && [-1.9, 1.9].every((t) => carriageway(u + t * Math.cos(a), v + t * Math.sin(a))))
        B.add(new THREE.PlaneGeometry(3.9, 0.51), M.paint, u, -0.122, v, -PI / 2, 0, -a);
    }
  }
  for (let i = 0; i < 400; i++) {
    const a = (i / 400) * 2 * PI,
      x = 56 * Math.sin(a),
      z = 130 + 56 * Math.cos(a);
    if (z > 108 && i % 5 === 0 && carriageway(x, z)) B.box(1.63, 0.008, 0.115, M.frame, x, -0.126, z, a);
  }
  for (let x = -42; x < 44; x += 5) B.box(1.7, 0.008, 0.115, M.frame, x, -0.126, 94);
}
function relief(B, M, obstacles, rails) {
  const ledge = (ax, az, bx, bz, base, h, w = 0.45) => {
    const length = Math.hypot(bx - ax, bz - az),
      ry = -Math.atan2(bz - az, bx - ax);
    const id = "stone-" + rails.length;
    rails.push({ id, ax, az, bx, bz, height: h });
    const ob = segment({ railId: id, h, label: "Muret" }, ax, az, bx, bz, w / 2);
    obstacles.push(ob);
    B.box(length, h - base - 0.12, w - 0.11, M.stone[2], ob.x, (base + h - 0.12) / 2, ob.z, ry);
    B.box(length + 0.08, 0.12, w, M.granite, ob.x, h - 0.06, ob.z, ry);
  };
  const band = (l, r, near, far, y, m = M.esplanade) => B.span(l, r, y - 0.28, y, far, near, m);
  band(-246, 246, 45, 12, 0);
  for (let i = 0; i < steps.length; i++) {
    const [edge, y] = steps[i],
      end = steps[i + 1]?.[0] ?? -50;
    const inner = edge <= -20.6 ? 36 : 0;
    for (const s of [-1, 1]) {
      const x = (s * (72 + inner)) / 2;
      band(x - (72 - inner) / 2, x + (72 - inner) / 2, edge, end, y);
      B.box(72 - inner, 0.045, 0.089, M.granite, x, y - 0.02, end + 0.044);
    }
  }
  band(-36, 36, -20.6, -35.35, -1.25);
  B.span(-36, 36, gardenY, -1.27, -35.35, -20.6, M.stone[1]);
  for (const s of [-1, 1]) {
    B.span(s * 36 - 0.08, s * 36 + 0.08, gardenY, -1.25, -35.35, -20.6, M.trim);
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
    B.box(0.26, 13, 0.1, M.trim, x, -6.5, -50);
    // Retaining face under the outer path. Keep the top beneath the higher side.
    for (let z = -49.5; z < 12; z++) {
      const h = Math.max(baseHeight(73, z), baseHeight(71, z)) - 0.07;
      B.span(x - 0.1, x + 0.1, -13, h, z - 0.5, z + 0.5, M.stone[1]);
    }
    // Cheek walls and seats belong to the steps, with no free-standing trick ramps.
    ledge(36 * s, -20.7, 36 * s, -35.35, -13, -0.53, 0.61);
    ledge(s * 16, -5.2, s * 16, -14.5, -1.3, -0.74, 0.56);
    ledge(18 * s, 13, 18 * s, 22.4, 0, 0.48, 0.62);
    ledge(18 * s, 47, 18 * s, 56.2, 0, 0.48, 0.62);
    ledge(39 * s, -58, 39 * s, -74, -13, -12.49, 0.55);
  }
  ledge(-36, -35.35, 36, -35.35, -13, -0.46, 0.72);
  band(-36, 36, -35.35, -50, -13, M.gravel);
  band(-246, 246, -50, -347, -13, M.gravel);
  const turf = new THREE.MeshStandardMaterial({ map: parkTexture(), roughness: 0.98, color: "#a7aa8a" });
  const hedge = new THREE.MeshStandardMaterial({ map: parkTexture(), roughness: 0.96, color: "#718058" });
  for (const s of [-1, 1])
    for (const [x, z, d] of [
      [17, -165, 94],
      [48, -162, 87],
      [56, -93, 54],
      [41, -83, 18],
    ]) {
      B.box(0.83, 0.64, d, hedge, s * x, -12.69, z);
      obstacles.push({ x: s * x, z, w: 0.84, d, h: -12.37, label: "Haie" });
    }

  for (const s of [-1, 1])
    for (const [x, w, z, d] of [
      [136, 168, -139, 172],
      [32, 26, -170, 102],
      [30, 22, -85, 30],
      [130, 194, -277, 90],
    ]) {
      const g = new THREE.PlaneGeometry(w, d);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 37, (uv.getY(i) * d) / 37);
      B.add(g, turf, x * s, -12.985, z, -PI / 2);
    }
  for (const [ax, az, bx, bz] of [
    [-220, -230, 220, -230],
    [-220, 300, 220, 300],
    [-220, -230, -220, 300],
    [220, -230, 220, 300],
  ]) {
    const o = segment({ h: 40, label: "Limite du quartier" }, ax, az, bx, bz, 0.33);
    obstacles.push(o);
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3.4);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        x = ax + (bx - ax) * t,
        z = az + (bz - az) * t;
      B.box(ax === bx ? 0.53 : 3.34, 1.08, az === bz ? 0.53 : 3.34, M.stone[1], x, baseHeight(x, z) + 0.48, z);
    }
  }
}
function fountain(scene, B, M, obstacles, rails) {
  const water = new THREE.MeshPhysicalMaterial({
    color: "#235a60",
    roughness: 0.14,
    metalness: 0.31,
    clearcoat: 0.65,
  });
  const clock = { value: 0 };
  water.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = clock;
    shader.vertexShader =
      "varying vec2 basin;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n basin=position.xz;");
    shader.fragmentShader =
      "varying vec2 basin;uniform float seconds;\n" +
      shader.fragmentShader.replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
      vec2 uv=basin+vec2(seconds*.46,seconds*.27);
      float chop=sin(uv.x*4.2+uv.y*3.)+.69*sin(uv.x*7.4-uv.y*2.6);
      float fade=1.-smoothstep(.06,.32,length(fwidth(basin)));
      vec2 ripple=vec2(chop+.47*cos(uv.y*22.+chop)*fade,cos(uv.y*9.+chop*1.52)+.62*sin(uv.x*14.+uv.y*17.)*fade);
      normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x*.029,0.,ripple.y*.037));`
      );
  };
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
  const spray = new THREE.MeshStandardMaterial({
    color: "#d2f3f6",
    transparent: true,
    opacity: 0.58,
    roughness: 0.32,
    depthWrite: false,
  });
  const points = [];
  for (let i = 0; i < 20; i++) {
    const x = ((i % 10) - 4.5) * 1.78,
      z = -119 - Math.floor(i / 10) * 3;
    const path = [];
    B.cyl(0.31, 0.41, 0.76, M.iron, x, -12.64, z, 12, -0.41);
    obstacles.push({ x, z, radius: 0.4, w: 0.8, d: 0.8, h: -12.25 + poolGrade, label: "Jet de la fontaine" });
    for (let j = 0; j <= 32; j++) {
      const t = j / 32,
        y = -12.33 + 4 * t * (1 - t) * (9 + Math.floor(i / 10) * 1.6) - 0.54 * t;
      path.push(new THREE.Vector3(x, y, z - t * 34));
      for (let a = 0; a < 3; a++)
        points.push(
          x + Math.cos(i + j * a) * t * 0.55,
          y + Math.sin(j * 23 + i * a) * t * 0.73,
          z - t * 34 - a * 0.18
        );
    }
    B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 24, 0.084, 6), spray);
  }
  const mist = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)),
    new THREE.PointsMaterial({ color: "#deeeee", size: 0.19, transparent: true, opacity: 0.5, depthWrite: false })
  );
  mist.userData.static = true;
  scene.add(mist);
  return (t) => {
    clock.value = t;
    mist.position.y = poolGrade + 0.09 * Math.sin(t * 7);
    mist.position.x = 0.17 * Math.sin(t * 5);
    mist.material.opacity = 0.46 + 0.09 * Math.sin(t * 4.5);
  };
}
function monuments(B, M, obstacles) {
  const bronze = new THREE.MeshStandardMaterial({ color: "#43564b", metalness: 0.67, roughness: 0.43 });
  B.push(0.2, grade(0.2, 115.5), 115.5, PI);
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
  obstacles.push({ x: 0.2, z: 115.5, w: 4.15, d: 6.86, h: 10 + grade(0.2, 115.5), label: "Monument Foch" });
  for (const s of [-1, 1])
    for (const z of [18.8, 29.5, 40.3, 51.1]) {
      const x = s > 0 ? 23.65 : -22.6;
      B.push(0, grade(x, z), 0);
      B.box(2.39, 0.24, 2.45, M.granite, x, 0.12, z);
      B.box(2.09, 1.57, 2.11, M.plaster, x, 1.02, z);
      B.box(2.19, 0.12, 2.21, M.stone[1], x, 1.86, z);
      obstacles.push({ x, z, w: 2.26, d: 2.27, h: 5.68 + grade(x, z), label: "Statue" });
      B.pop();
    }
}
// Bake a single pose per figure. No additional animated skeletons in the frame loop.
export function gildedFigures(scene, models, clips) {
  if (!models.length) return;
  const B = new Builder(),
    gold = new THREE.MeshStandardMaterial({ color: "#f9c254", roughness: 0.36, metalness: 0.84 });
  for (const s of [-1, 1])
    for (const [i, z] of [18.8, 29.5, 40.3, 51.1].entries()) {
      const g = models[(i * 2 + (s > 0 ? 1 : 0)) % models.length],
        body = clone(g.scene);
      const clip = clips[g.userData.sex]?.[i % 2 ? "look" : "talk"] ?? g.animations[0];
      if (clip) {
        const mixer = new THREE.AnimationMixer(body);
        mixer.clipAction(clip).play();
        mixer.update(0.31 + i * 0.66);
      }
      body.updateMatrixWorld(true);
      body.traverse((m) => {
        if (!m.isSkinnedMesh) return;
        m.skeleton.update();
        const geo = m.geometry.clone(),
          v = new THREE.Vector3(),
          a = geo.attributes.position;
        for (let k = 0; k < a.count; k++) {
          m.applyBoneTransform(k, v.fromBufferAttribute(a, k)).applyMatrix4(m.matrixWorld);
          a.setXYZ(k, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        B.add(
          geo,
          gold,
          s > 0 ? 23.65 : -22.6,
          1.92 + grade(23 * s, z),
          z,
          0,
          -s * 1.29,
          0,
          1.89,
          1.89,
          1.89,
          true
        );
      });
    }
  B.build(scene);
}
export function buildTrocadero(scene, B, M, obstacles, helpers) {
  const rails = [];
  const start = obstacles.length;
  B.deform = drape;
  relief(B, M, obstacles, rails);
  roads(B, M);
  B.deform = null;
  for (const ob of obstacles.slice(start)) {
    if (ob.label === "Haie" || ob.railId) ob.terrainOffset = grade(ob.x, ob.z);
    ob.h += grade(ob.x, ob.z);
  }
  for (const r of rails) {
    r.height += grade((r.ax + r.bx) * 0.5, (r.az + r.bz) * 0.5);
    r.terrainOffset = grade((r.ax + r.bx) * 0.5, (r.az + r.bz) * 0.5);
  }
  buildings(B, M, obstacles, helpers);
  monuments(B, M, obstacles);
  B.push(0, poolGrade, 0);
  const update = fountain(scene, B, M, obstacles, rails);
  B.pop();
  const trees = map.trees.map(([x, z], i) => ({
    x,
    z,
    local: true,
    scale: 0.76 + 0.22 * Math.sin(3.21 * i) ** 2,
    y: groundHeight(x, z),
    lite: Math.hypot(x, z - 106) > 99 && (z > 0 || Math.abs(x) > 62),
    grate: z > 60 && Math.hypot(x, z - 115) < 95,
  }));
  // Continue the allées beyond the playable area to soften the riverbank.
  for (let i = 0; i < 94; i++) {
    const x = (i % 2 ? 1 : -1) * (26 + helpers.rand() * 206);
    const z = -245 - helpers.rand() * 85;
    trees.push({ x, z, scale: 1.14 + helpers.rand() * 0.48, y: groundHeight(x, z), lite: true });
  }
  return { rails, trees, update };
}
