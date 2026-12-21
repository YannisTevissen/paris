import * as THREE from "./vendor/three.module.js";
import { Builder } from "./builder.js";
import { pavement } from "./pavement.js";
import { grade, groundHeight, carriageway } from "./terrain.js";
import { segment } from "./contacts.js";
// Parallel-parked Paris cars. Bodies are lofted shells (cross-sections along the length) so the
// panels curve and clear-coat reflections roll across them; glass cabins lean inwards.
let seed = 777;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const lerpPts = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1],
        [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  return pts[pts.length - 1][1];
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const TYPES = {
  hatch: {
    L: 4.05,
    W: 1.78,
    top: [
      [0, 0.6],
      [0.06, 0.86],
      [0.2, 0.98],
      [0.4, 1],
      [2.8, 0.96],
      [3.7, 0.83],
      [3.98, 0.68],
      [4.05, 0.5],
    ],
    cab: [0.36, 2.95],
    roof: [
      [0.36, 1],
      [0.62, 1.42],
      [1, 1.48],
      [2.1, 1.48],
      [2.35, 1.43],
      [2.95, 0.97],
    ],
  },
  saloon: {
    L: 4.55,
    W: 1.8,
    top: [
      [0, 0.66],
      [0.05, 0.86],
      [0.2, 0.97],
      [1.05, 0.99],
      [3.25, 0.96],
      [4.2, 0.82],
      [4.5, 0.66],
      [4.55, 0.5],
    ],
    cab: [1.05, 3.25],
    roof: [
      [1.05, 0.99],
      [1.45, 1.38],
      [1.75, 1.44],
      [2.65, 1.44],
      [2.85, 1.39],
      [3.25, 0.96],
    ],
  },
  van: {
    L: 4.35,
    W: 1.84,
    top: [
      [0, 0.62],
      [0.04, 1.02],
      [0.12, 1.08],
      [3.1, 1.08],
      [3.9, 0.92],
      [4.3, 0.7],
      [4.35, 0.5],
    ],
    cab: [0.12, 3.2],
    roof: [
      [0.12, 1.08],
      [0.16, 1.8],
      [0.32, 1.86],
      [2.55, 1.86],
      [2.75, 1.8],
      [3.2, 1.07],
    ],
  },
};
// Loft rings: one side outline from bottom centre to top centre, mirrored to the other side.
function loft(stations, ring) {
  const pos = [],
    idx = [];
  let m = 0;
  const rings = [];
  for (const x of stations) {
    const side = ring(x);
    const full = [
      ...side,
      ...side
        .slice(0, -1)
        .reverse()
        .map(([z, y]) => [-z, y]),
    ];
    m = full.length;
    rings.push(full);
    for (const [z, y] of full) pos.push(x, y, z);
  }
  const n = stations.length;
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j,
        b = a + m;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  // End caps get their own vertices so their flat normals do not bend the shell's shading.
  for (const [i, out] of [
    [0, -1],
    [n - 1, 1],
  ]) {
    const x = stations[i],
      ring = rings[i],
      base = pos.length / 3;
    const cy = ring.reduce((t, p) => t + p[1], 0) / ring.length;
    pos.push(x, cy, 0);
    for (const [z, y] of ring) pos.push(x, y, z);
    const tri = [];
    for (let j = 0; j < m - 1; j++) tri.push([base, base + 1 + j, base + 2 + j]);
    const [p0, p1, p2] = tri[1].map((k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]));
    const nx = p1.clone().sub(p0).cross(p2.clone().sub(p0)).x;
    for (const t of tri) idx.push(...(nx * out >= 0 ? t : [t[0], t[2], t[1]]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function body(T) {
  const L = T.L,
    hw = (x) => (T.W / 2) * (1 - 0.09 * Math.pow(1 - smooth(0, 0.55, x) * smooth(L, L - 0.7, x), 1.4)),
    wheels = [0.8, L - 0.82];
  const bottom = (x) => {
    let y = 0.24;
    for (const c of wheels) {
      const d = Math.abs(x - c);
      if (d < 0.39) y = Math.max(y, 0.31 + Math.sqrt(0.39 * 0.39 - d * d));
    }
    return y + 0.12 * (1 - smooth(0, 0.12, x)) + 0.14 * (1 - smooth(L, L - 0.14, x));
  };
  const st = [];
  for (let i = 0; i <= 72; i++) st.push((L * i) / 72);
  for (const ax of wheels) for (let k = 0; k <= 22; k++) st.push(ax - 0.39 * Math.cos((Math.PI * k) / 22));
  st.sort((a, b) => a - b);
  const shell = loft(st, (x) => {
    const yb = bottom(x),
      yt = lerpPts(T.top, x),
      w = hw(x),
      h = Math.max(0.02, yt - yb);
    const f = [
      [0, 0.9],
      [0.12, 0.985],
      [0.32, 1],
      [0.55, 0.995],
      [0.75, 0.975],
      [0.9, 0.93],
      [1, 0.82],
    ];
    return [[0, yb], ...f.map(([s, k]) => [w * k, yb + h * s]), [w * 0.5, yt + 0.025], [0, yt + 0.03]];
  });
  const [c0, c1] = T.cab,
    cs = [];
  for (let i = 0; i <= 24; i++) cs.push(c0 + ((c1 - c0) * i) / 24);
  const cabin = loft(cs, (x) => {
    const yb = lerpPts(T.top, x) - 0.02,
      yt = Math.max(yb + 0.01, lerpPts(T.roof, x)),
      w = hw(x) * 0.9;
    return [
      [0, yb],
      [w, yb],
      [w * 0.93, yb + (yt - yb) * 0.5],
      [w * 0.84, yt - 0.04],
      [w * 0.6, yt],
      [0, yt + 0.012],
    ];
  });
  const rx = T.roof.filter((p) => p[1] > Math.max(...T.roof.map((q) => q[1])) - 0.07).map((p) => p[0]),
    rs = [];
  for (let i = 0; i <= 12; i++) rs.push(rx[0] - 0.04 + ((rx[rx.length - 1] - rx[0] + 0.08) * i) / 12);
  const roof = loft(rs, (x) => {
    const yt = lerpPts(T.roof, x) + 0.012,
      w = hw(x) * 0.9;
    return [
      [0, yt - 0.03],
      [w * 0.8, yt - 0.03],
      [w * 0.82, yt - 0.012],
      [w * 0.62, yt + 0.008],
      [0, yt + 0.02],
    ];
  });
  return { shell, cabin, roof, hw, wheels };
}
function plateTexture(number) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 56;
  const g = c.getContext("2d");
  g.fillStyle = "#f4f4f0";
  g.fillRect(0, 0, 256, 56);
  g.fillStyle = "#1f3f9f";
  g.fillRect(0, 0, 26, 56);
  g.fillRect(230, 0, 26, 56);
  g.fillStyle = "#111";
  g.font = 'bold 34px "DIN Alternate","Arial Narrow",Arial,sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(number, 128, 30);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let SHARED = null;
const shared = () => SHARED || (SHARED = materials());
function materials() {
  const paints = [
    "#ecebe8",
    "#c4c7ca",
    "#80868b",
    "#1b1d20",
    "#1f2d48",
    "#87191e",
    "#d6d0c1",
    "#3a463c",
    "#2c2e31",
  ].map(
    (c) =>
      new THREE.MeshPhysicalMaterial({
        color: c,
        metalness: 0.29,
        roughness: 0.26,
        clearcoat: 1,
        clearcoatRoughness: 0.092,
        envMapIntensity: 1.42,
      })
  );
  return {
    paints,
    glass: new THREE.MeshPhysicalMaterial({
      color: "#20323b",
      roughness: 0.095,
      metalness: 0.34,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.57,
      depthWrite: false,
      forceSinglePass: true,
      clearcoat: 1,
      side: THREE.DoubleSide,
    }),
    trim: new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.55 }),
    well: new THREE.MeshStandardMaterial({ color: "#060606", roughness: 0.9, side: THREE.DoubleSide }),
    tyre: new THREE.MeshStandardMaterial({ color: "#18191a", roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: "#9aa0a5", roughness: 0.28, metalness: 1 }),
    hub: new THREE.MeshStandardMaterial({ color: "#2a2d30", roughness: 0.4, metalness: 0.8 }),
    head: new THREE.MeshPhysicalMaterial({
      color: "#cfd5d9",
      emissive: "#ffeccc",
      emissiveIntensity: 0.1,
      roughness: 0.04,
      metalness: 0.3,
      clearcoat: 1,
    }),
    tail: new THREE.MeshStandardMaterial({
      color: "#4a0b0b",
      emissive: "#f32b16",
      emissiveIntensity: 0.52,
      roughness: 0.2,
    }),
    plates: [
      "GT-075-PR",
      "FX-907-DB",
      "DK-382-NZ",
      "GJ-452-SV",
      "BH-612-GN",
      "EC-326-TA",
      "FE-977-YM",
      "GB-839-XK",
    ].map((number) => new THREE.MeshStandardMaterial({ map: plateTexture(number), roughness: 0.43 })),
  };
}
const geo = {};
const WELL = new THREE.CylinderGeometry(0.4, 0.4, 0.42, 18, 1, true, 0, Math.PI)
  .rotateX(Math.PI / 2)
  .rotateZ(Math.PI / 2);
const PI = Math.PI;
const cache = new Map();
let shadow;
function contactPatch() {
  if (shadow) return shadow;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d");
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = "rgba(9,8,7,.074)";
    ctx.fillRect(i * 1.4, i, 128 - i * 2.8, 64 - i * 2);
  }
  shadow = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c),
    depthWrite: false,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  shadow.userData.castShadow = false;
  shadow.userData.ground = true;
  return shadow;
}
function makeWheel(B, M, x, z, side) {
  const Y = 0.319;
  B.push(x, Y, z, 0);
  const disc = (r, w, m, offset) => B.cyl(r, r, w, m, 0, 0, offset * side, 28, PI / 2);
  B.add(new THREE.TorusGeometry(0.245, 0.075, 10, 32), M.tyre, 0, 0, 0, 0, 0, 0, 1, 1, 1.43);
  disc(0.217, 0.158, M.hub, 0);
  disc(0.177, 0.018, M.rim, 0.082);
  disc(0.139, 0.021, M.hub, 0.085);
  B.add(new THREE.TorusGeometry(0.213, 0.012, 6, 30), M.rim, 0, 0, 0.092 * side);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    for (const sign of [-1, 1])
      B.box(
        0.022,
        0.156,
        0.016,
        M.rim,
        Math.sin(a + sign * 0.115) * 0.126,
        Math.cos(a + sign * 0.115) * 0.126,
        0.101 * side,
        0,
        0,
        -a - sign * 0.22
      );
  }
  disc(0.057, 0.05, M.rim, 0.09);
  disc(0.029, 0.012, M.hub, 0.118);
  B.pop();
}
function parts(type) {
  if (cache.has(type)) return cache.get(type);
  const M = shared(),
    T = TYPES[type],
    G = body(T),
    B = new Builder();
  const {
      L,
      W,
      roof,
      cab: [back, front],
    } = T,
    paint = M.paints[0];
  B.push(-L / 2, 0, 0);
  B.add(new THREE.PlaneGeometry(L + 0.54, W + 0.54), contactPatch(), L / 2, 0.016, 0, -PI / 2);
  B.add(G.shell, paint);
  B.add(G.cabin, M.glass);
  B.add(G.roof, paint);
  // Visible through the tinted glass: cabin shadow, upholstery and headrests.
  B.box(front - back - 0.22, 0.058, W * 0.76, M.well, (front + back) * 0.5, lerpPts(T.top, front) - 0.02, 0);
  B.box(0.32, 0.097, W * 0.7, M.trim, front - 0.28, lerpPts(T.top, front) + 0.01, 0);
  const cushion = new THREE.SphereGeometry(1, 12, 8);
  for (const side of [-1, 1]) {
    for (const seat of [front - 0.94, back + 0.44]) {
      const head = type === "van" ? 1.46 : 1.232;
      B.add(cushion, M.trim, seat, head, side * 0.365, 0, 0, -0.1, 0.078, 0.115, 0.135);
      B.add(cushion, M.hub, seat + 0.035, head - 0.275, side * 0.365, 0, 0, 0.13, 0.11, 0.21, 0.239);
    }
  }
  const panel = (a, b, r, m) => {
    const A = new THREE.Vector3(...a),
      d = new THREE.Vector3(...b).sub(A),
      C = A.clone().addScaledVector(d, 0.5);
    const e = new THREE.Euler().setFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())
    );
    B.cyl(r, r, d.length(), m, C.x, C.y, C.z, 7, e.x, e.y, e.z);
  };
  const belt = (x) => lerpPts(T.top, x),
    top = (x) => lerpPts(roof, x);
  const splitter = (front + back) * 0.5 + (type === "van" ? 0.47 : 0.09);
  for (const s of [-1, 1]) {
    const sill = (x) => s * G.hw(x) * 0.903,
      rail = (x) => s * G.hw(x) * 0.755;
    for (const [x, u, r, m] of [
      [front, roof.at(-2)[0], 0.044, paint],
      [back, roof[1][0], type === "van" ? 0.078 : 0.09, paint],
      [splitter, splitter - 0.055, 0.053, M.trim],
    ]) {
      const mid = (x + u) / 2;
      panel([x, belt(x) - 0.02, sill(x)], [mid, (belt(x) + top(u)) * 0.5, sill(mid) * 0.94], r, m);
      panel([mid, (belt(x) + top(u)) * 0.5, sill(mid) * 0.94], [u, top(u) - 0.012, rail(u)], r, m);
    }
    for (let j = 0; j < 20; j++) {
      const a = back + ((front - back) * j) / 20,
        b = back + ((front - back) * (j + 1)) / 20;
      panel([a, belt(a), sill(a)], [b, belt(b), sill(b)], 0.016, M.rim);
      if (a > roof[1][0] && b < roof.at(-2)[0])
        panel([a, top(a) - 0.024, rail(a)], [b, top(b) - 0.024, rail(b)], 0.034, paint);
    }
    for (const ax of G.wheels) {
      B.add(WELL, M.well, ax, 0.31, s * (W / 2 - 0.23));
      for (let i = 0; i < 18; i++) {
        const pt = (a) => [ax + 0.39 * Math.cos(a), 0.31 + 0.39 * Math.sin(a), s * (W / 2 - 0.04)];
        panel(pt((i * PI) / 18), pt(((i + 1) * PI) / 18), 0.018, M.trim);
      }
    }
    B.box(L - 2.37, 0.091, 0.092, M.trim, L / 2, 0.27, s * (W / 2 - 0.064));
    B.box(L - 2.42, 0.022, 0.032, M.rim, L / 2, 0.316, s * (W / 2 - 0.013));
    for (const x of [1.32, splitter, L - 1.25]) {
      const t = (s * W) / 2;
      panel([x, belt(x) - 0.006, sill(x)], [x, 0.76, t * 0.984], 0.008, M.trim);
      panel([x, 0.76, t * 0.984], [x - 0.03, 0.46, t], 0.008, M.trim);
      panel([x - 0.03, 0.46, t], [x - 0.03, 0.302, t * 0.98], 0.008, M.trim);
    }
    for (const x of [1.52, splitter + 0.19]) {
      B.box(0.176, 0.037, 0.039, M.trim, x, 0.81, s * W * 0.486);
      B.box(0.158, 0.026, 0.057, M.rim, x, 0.82, s * W * 0.49);
    }
    panel([front - 0.2, belt(front), sill(front)], [front - 0.31, 1.052, s * (W / 2 + 0.065)], 0.027, M.trim);
    B.add(
      new THREE.SphereGeometry(1, 14, 9),
      paint,
      front - 0.32,
      1.068,
      s * (W / 2 + 0.066),
      0,
      0,
      0,
      0.096,
      0.071,
      0.129
    );
    B.add(
      new THREE.SphereGeometry(1, 14, 9),
      M.rim,
      front - 0.39,
      1.068,
      s * (W / 2 + 0.066),
      0,
      0,
      0,
      0.033,
      0.056,
      0.097
    );
    // Headlamp projector, reflector behind the light strip.
    for (const [t, r] of [
      [0.27, 0.048],
      [0.55, 0.038],
    ]) {
      const f = L - 0.005 - 0.23 * t * t;
      B.cyl(r * 1.14, r * 1.14, 0.051, M.rim, f, 0.58 + t * 0.13, s * (0.415 + t * 0.411), 14, 0, 0, Math.PI / 2);
      B.cyl(
        r * 0.82,
        r * 0.82,
        0.053,
        M.head,
        f + 0.005,
        0.58 + t * 0.13,
        s * (0.415 + t * 0.411),
        14,
        0,
        0,
        Math.PI / 2
      );
    }
    // Wrap-around lenses follow the taper of the bumpers.
    for (const end of [-1, 1]) {
      const frontEnd = end > 0,
        mat = frontEnd ? M.head : M.tail;
      const point = (t, y) => [
        frontEnd ? L - 0.019 - 0.23 * t * t : 0.012 + 0.17 * t * t,
        (frontEnd ? 0.56 : 0.69) + y + t * 0.13,
        s * (0.415 + t * 0.411),
      ];
      for (let k = 0; k < 6; k++) {
        const a = k / 6,
          b = (k + 1) / 6;
        for (const [h, r, m] of [
          [0, 0.069, M.trim],
          [0.014, 0.046, mat],
          [0.072, 0.009, mat],
        ]) {
          const start = point(a, h),
            finish = point(b, h);
          if (m !== M.trim) {
            start[0] += end * 0.05;
            finish[0] += end * 0.05;
          }
          panel(start, finish, r, m);
        }
      }
      B.box(0.037, 0.042, 0.22, mat, frontEnd ? L - 0.027 : 0.017, 0.376, s * 0.625);
    }
  }
  B.box(0.042, 0.015, 1.24, M.rim, L - 0.015, 0.545, 0);
  B.cyl(0.048, 0.048, 0.042, M.rim, L + 0.019, 0.556, 0, 16, 0, 0, PI / 2);
  B.cyl(0.038, 0.038, 0.03, M.rim, -0.009, 0.712, 0, 16, 0, 0, PI / 2);
  B.box(0.026, 0.019, 1.04, M.trim, -0.012, 0.62, 0);
  B.box(0.049, 0.207, 1.08, M.trim, L - 0.018, 0.432, 0);
  for (let i = 0; i < 5; i++) B.box(0.024, 0.012, 1.03, M.hub, L + 0.011, 0.35 + i * 0.038, 0);
  B.box(0.043, 0.092, 1.34, M.trim, 0.016, 0.323, 0);
  B.box(0.021, 0.116, 0.525, M.plates[0], -0.018, 0.519, 0);
  B.box(0.02, 0.116, 0.525, M.plates[0], L + 0.033, 0.426, 0);
  B.box(L - 1, 0.073, W - 0.45, M.trim, L / 2, 0.256, 0);
  B.pop();
  const shell = new THREE.Group(),
    wheels = new THREE.Group();
  B.build(shell);
  for (const s of [-1, 1]) makeWheel(B, M, 0, s * (W / 2 - 0.126), s);
  B.build(wheels);
  const model = { shell, wheels, axles: G.wheels.map((x) => x - L / 2) };
  cache.set(type, model);
  return model;
}
function vehicle(scene, obstacles, type, paint, x, z, angle, park) {
  const M = shared(),
    { shell, wheels, axles } = parts(type),
    T = TYPES[type];
  const group = new THREE.Group(),
    rolling = [],
    lamps = [];
  const finish = M.plates[Math.floor(rand() * M.plates.length)];
  const attitude = new THREE.Euler(0, 0, 0, "YXZ");
  function roadPose(x, z, dx, dz) {
    const lift = (a, b) => grade(x + a * dx - b * dz, z + a * dz + b * dx);
    const pitch = Math.atan((lift(1.35, 0) - lift(-1.35, 0)) / 2.7);
    const roll = Math.atan((lift(0, -0.8) - lift(0, 0.8)) / 1.6);
    attitude.set(roll, -Math.atan2(dz, dx), pitch, "YXZ");
    return groundHeight(x, z) + 0.5 * (lift(-1.35, 0) + lift(1.35, 0)) - lift(0, 0);
  }
  const base = roadPose(x, z, Math.cos(angle), -Math.sin(angle));
  const chassis = new THREE.Matrix4().makeRotationFromEuler(attitude).setPosition(x, base, z);
  for (const m of shell.children) {
    let material = m.material === M.paints[0] ? paint : m.material;
    if (material === M.plates[0]) material = finish;
    if (!park && (material === M.head || material === M.tail)) {
      const head = material === M.head;
      material = material.clone();
      lamps.push({ head, material });
    }
    if (park) park.add(m.geometry, material, chassis);
    else {
      const mesh = new THREE.Mesh(m.geometry, material);
      mesh.castShadow = mesh.receiveShadow = !material.userData.ground;
      group.add(mesh);
    }
  }
  for (const a of axles) {
    if (park)
      for (const m of wheels.children)
        park.add(m.geometry, m.material, chassis.clone().multiply(new THREE.Matrix4().makeTranslation(a, 0, 0)));
    else {
      const pivot = new THREE.Group(),
        pair = wheels.clone();
      pivot.position.set(a, 0.319, 0);
      pair.position.y = -0.319;
      pivot.add(pair);
      group.add(pivot);
      rolling.push(pivot);
    }
  }
  if (!park) {
    group.traverse((o) => (o.userData.static = true));
    scene.add(group);
  }
  const o = { label: "Car impact", h: type === "van" ? 1.76 : 1.36 };
  obstacles.push(o);
  const extent = T.L / 2 - T.W * 0.41;
  function pose(x, z, dx, dz, speed = 0, dist = 0, braking = false) {
    segment(o, x - dx * extent, z - dz * extent, x + dx * extent, z + dz * extent, T.W * 0.508);
    const y = park ? base : roadPose(x, z, dx, dz);
    o.h = y + (type === "van" ? 1.86 : 1.47);
    o.minY = y + 0.06;
    if (park) return;
    group.position.set(x, y, z);
    group.rotation.copy(attitude);
    o.vx = dx * speed;
    o.vz = dz * speed;
    for (const wheel of rolling) wheel.rotation.z -= dist / 0.319;
    for (const { head, material } of lamps)
      material.emissiveIntensity = head
        ? 0.07 + 3.1 * pavement.nightLight.value
        : braking
          ? 4.2
          : 0.17 + 1.23 * pavement.nightLight.value;
  }
  pose(x, z, Math.cos(angle), -Math.sin(angle));
  return pose;
}
const models = ["hatch", "saloon", "hatch", "van", "saloon"];
export function parkCars(scene, obstacles) {
  const M = shared(),
    batches = new Map();
  // Stationary cars share the exact same vertex buffers with moving ones.
  const B = {
    add(geometry, material, matrix) {
      const key = geometry.uuid + material.uuid;
      if (!batches.has(key)) batches.set(key, { geometry, material, instances: [] });
      batches.get(key).instances.push(matrix);
    },
  };
  // Parking follows the actual curb on Eylau, Poincaré and Kléber.
  for (const [x, z, u, v] of [
    [5, 210, 5, 280],
    [-5, 285, -5, 219],
    [-47, 204, -100, 278],
    [-164, 179, -89, 154],
    [76, 218, 122, 284],
  ]) {
    const angle = -Math.atan2(v - z, u - x);
    for (let d = 0; d < Math.hypot(u - x, v - z); d += 6.8 + rand() * 1.6) {
      const a = x + d * Math.cos(angle),
        b = z - d * Math.sin(angle);
      if (rand() < 0.21 || !carriageway(a, b)) continue;
      vehicle(scene, obstacles, models[Math.floor(rand() * 5)], M.paints[Math.floor(rand() * 9)], a, b, angle, B);
    }
  }
  for (const { geometry, material, instances } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
    instances.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.userData.static = true;
    mesh.castShadow = mesh.receiveShadow = !material.userData.ground;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}
export function ringRoad() {
  return new THREE.CatmullRomCurve3(
    [
      [-39, 97.5],
      [-49, 101],
      [-56, 119.5],
      [-53, 146.6],
      [-42, 164],
      [-25.3, 178.4],
      [0.6, 186.2],
      [25, 178.8],
      [40, 167.4],
      [54, 144],
      [55.3, 114],
      [48.4, 98.7],
      [33, 97.4],
      [0, 97.4],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true
  );
}
export function createTraffic(scene, obstacles) {
  const road = ringRoad(),
    length = road.getLength(),
    M = shared();
  const cars = Array.from({ length: 10 }, (_, i) => ({
    s: (length * i) / 10,
    cruise: 7.7 + rand() * 2.9,
    speed: 7,
    pose: vehicle(scene, obstacles, models[i % 5], M.paints[i % 9], 0, 0, 0, null),
  }));
  function tick(dt, player) {
    for (const [i, c] of cars.entries()) {
      const ahead = cars[(i + 1) % cars.length],
        gap = (ahead.s - c.s + length) % length;
      let target = Math.min(c.cruise, Math.max(0, (gap - 6.1) * 1.25));
      const u = c.s / length,
        p = road.getPointAt(u),
        t = road.getTangentAt(u);
      const x = player.x - p.x,
        z = player.z - p.z,
        forward = x * t.x + z * t.z;
      if (forward > 0 && forward < 20 && Math.abs(z * t.x - x * t.z) < 2.3)
        target = Math.min(target, Math.max(0, (forward - 4) * 1.1));
      c.speed += THREE.MathUtils.clamp(target - c.speed, -9 * dt, 2.4 * dt);
      const delta = Math.min(c.speed * dt, Math.max(0, gap - 5.45));
      c.s = (c.s + delta) % length;
      const next = road.getPointAt(c.s / length);
      c.pose(next.x, next.z, t.x, t.z, c.speed, delta, target < c.speed - 0.4);
    }
  }
  tick(0, { x: 0, z: 0 });
  return tick;
}
