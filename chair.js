import * as THREE from "./vendor/three.module.js";
import { fuse, hardware, dusty } from "./fuse.js";
import { surface, worldUV } from "./materials.js";
import { buildCockpit, panelLights } from "./cockpit.js";
import { WHEELS } from "./physics.js";

// The power chair, modelled around the simulated wheels: a pearl shell between
// two big driven tyres under the knees, two castors behind, all four sprung, a
// leather seat and a slim light bar at each end.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const pow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const { smoothstep, clamp } = THREE.MathUtils;

// Superellipsoid: `edge` squares the outline, `soft` squares the section.
// Small parts get fewer facets.
function pillow(w, h, d, { edge = 4, soft = 2.4, bend, around, rings } = {}) {
  const size = Math.max(w, h);
  around ??= size > 0.15 ? 56 : size > 0.06 ? 40 : 24;
  rings ??= size > 0.15 ? 18 : size > 0.06 ? 12 : 8;
  const pos = [],
    uv = [],
    index = [];
  for (let j = 0; j <= rings; j++) {
    const p = (j / rings) * Math.PI,
      r = pow(Math.sin(p), 2 / soft),
      z = d * pow(Math.cos(p), 2 / soft);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      pos.push(w * r * pow(Math.cos(a), 2 / edge), h * r * pow(Math.sin(a), 2 / edge), z);
      uv.push(i / around, j / rings);
      if (i < around && j < rings) {
        const k = j * (around + 1) + i,
          n = k + around + 1;
        index.push(k, n, k + 1, k + 1, n, n + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  if (bend) shape(g, bend);
  return smooth(g, around + 1);
}
function shape(g, fn) {
  const p = g.attributes.position,
    v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    fn(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
// Vertex normals, welded along the seam where the grid closes on itself.
function smooth(g, row) {
  g.computeVertexNormals();
  const n = g.attributes.normal;
  if (row)
    for (let i = 0; i < n.count; i += row) {
      const j = i + row - 1,
        v = V(n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      n.setXYZ(j, v.x, v.y, v.z);
    }
  return g;
}
const curve = (points) => new THREE.CatmullRomCurve3(points.map((p) => V(...p)));
const pipe = (points, r, seg = 28, sides = 12, closed = false) =>
  new THREE.TubeGeometry(Array.isArray(points[0]) ? curve(points) : new THREE.CatmullRomCurve3(points, closed), seg, r, sides, closed);
// A raised seam that follows a pillow's outline.
function piping(w, h, r, edge, bend, z = 0) {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2,
      v = V(w * pow(Math.cos(a), 2 / edge), h * pow(Math.sin(a), 2 / edge), z);
    bend?.(v);
    pts.push(v);
  }
  return pipe(pts, r, 112, 5, true);
}
function turned(points, seg = 64) {
  return new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
}

function treadMap() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#8a8a8a";
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = "#101010";
  g.lineCap = "round";
  g.lineWidth = 9;
  // Shallow zigzag blocks across the crown, sipes towards the shoulders.
  for (const y of [104, 152]) {
    g.beginPath();
    for (let i = -1; i < 6; i++) g.lineTo(i * 32, y + (i % 2 ? 8 : -8));
    g.stroke();
  }
  for (let x = 0; x < 128; x += 32) {
    for (const [a, b] of [
      [58, 96],
      [198, 160],
    ]) {
      g.beginPath();
      g.moveTo(x + 6, a);
      g.lineTo(x + 20, b);
      g.stroke();
    }
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x + 14, 116);
    g.lineTo(x + 20, 140);
    g.stroke();
    g.lineWidth = 9;
  }
  g.lineWidth = 3;
  g.strokeStyle = "#b8b8b8";
  for (const y of [22, 34, 222, 234]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Tyres press flat where they stand and bulge at the sides as the load grows.
// `hubs` holds each centre and its height over the ground, `axles` where each
// wheel points, both in the rig's own frame.
function rubber() {
  const hubs = Array.from({ length: WHEELS.length }, () => new THREE.Vector4(0, 0, 0, 1)),
    axles = Array.from({ length: WHEELS.length }, () => new THREE.Vector2(1, 0)),
    wet = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ color: "#1c1c1d", roughness: 0.82, bumpMap: treadMap(), bumpScale: 2.4 });
  m.name = "tyre";
  Object.assign(m.userData, { hubs, axles, wet });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { hubs: { value: hubs }, axles: { value: axles }, wet });
    s.vertexShader =
      `attribute vec4 finish;uniform vec4 hubs[${WHEELS.length}];uniform vec2 axles[${WHEELS.length}];varying float vEdge;\n` +
      s.vertexShader.replace(
        "#include <skinning_vertex>",
        `#include <skinning_vertex>
        int lane=int(finish.w);float edge=(fract(finish.w)-.5)/.4;vEdge=edge;
        vec4 hub=hubs[lane];float below=hub.y-transformed.y,squash=(lane<2?${WHEELS[0].r}:${WHEELS[2].r})-hub.w;
        transformed.y+=max(0.,below-hub.w);
        transformed.xz+=axles[lane]*edge*smoothstep(hub.w*.5,hub.w,below)*squash*1.5;`
      );
    s.fragmentShader =
      "uniform float wet;varying float vEdge;\n" +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\nfloat crown=1.-smoothstep(.55,1.,abs(vEdge));diffuseColor.rgb*=mix(1.,.6,wet);diffuseColor.rgb+=vec3(.022,.0205,.018)*crown*(1.-wet);"
        )
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.24,wet*(.4+.6*crown));");
  };
  m.customProgramCacheKey = () => "rubber";
  return m;
}

export { pillow, turned, pipe, put, soil, wheel };
export function chairMaterials() {
  const std = (name, o) => Object.assign(new THREE.MeshStandardMaterial(o), { name });
  const leather = surface("leather");
  leather.color.set("#5c7084"); // Takes the brown out of the scan: a dark grey.
  leather.roughness = 0.82;
  const tan = leather.clone();
  tan.color.set("#9a5a30");
  const stitch = std("stitch", { color: "#5a3018", roughness: 0.6 });
  return {
    pearl: Object.assign(
      dusty(new THREE.MeshPhysicalMaterial({ color: "#ded5c4", roughness: 0.36, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 })),
      { name: "paint" }
    ),
    graphite: std("dark_metal", { color: "#2a2e32", roughness: 0.42, metalness: 0.72 }),
    trim: std("plastic", { color: "#17191b", roughness: 0.58 }),
    alloy: std("alloy", { color: "#c6c9cb", roughness: 0.27, metalness: 1 }),
    chrome: std("chrome", { color: "#e4e6e8", roughness: 0.1, metalness: 1 }),
    coil: std("coil", { color: "#b0522a", roughness: 0.4, metalness: 0.35 }),
    leather,
    tan,
    stitch,
    shell: std("shell", { color: "#34383c", roughness: 0.42, metalness: 0.1 }),
    tyre: rubber(),
    led: std("led", { color: "#fff", emissive: "#fff0d8", emissiveIntensity: 0.3, roughness: 0.2 }),
    tail: std("tail", { color: "#5a0a06", emissive: "#ff2616", emissiveIntensity: 0.3, roughness: 0.2 }),
    screen: panelLights(),
  };
}

function put(group, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  if (mat.userData.scanned) worldUV(geo, mat.userData.tileSize);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  return m;
}
// Road dust on a part, by height or by how far down a hollow it sits.
function soil(mesh, amount) {
  const p = mesh.geometry.attributes.position,
    dust = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) dust[i] = clamp(amount(p.getX(i), p.getY(i), p.getZ(i)), 0, 1);
  mesh.geometry.setAttribute("dust", new THREE.BufferAttribute(dust, 1));
  return mesh;
}

function wheel(M, r, w, lane, spokes, side) {
  const g = new THREE.Group();
  g.userData.r = r;
  const h = w / 2,
    s = side,
    big = r > 0.12;
  const tyre = put(
    g,
    turned(
      [
        [r * 0.66, -h * 0.84],
        [r * 0.72, -h * 1.02],
        [r * 0.82, -h * 1.1],
        [r * 0.91, -h * 1.02],
        [r * 0.962, -h * 0.82],
        [r * 0.988, -h * 0.5],
        [r, -h * 0.16],
        [r, h * 0.16],
        [r * 0.988, h * 0.5],
        [r * 0.962, h * 0.82],
        [r * 0.91, h * 1.02],
        [r * 0.82, h * 1.1],
        [r * 0.72, h * 1.02],
        [r * 0.66, h * 0.84],
      ],
      big ? 80 : 52
    ),
    M.tyre
  );
  // The tread repeats round the tyre; each vertex knows its wheel and its side.
  const { uv, position } = tyre.geometry.attributes,
    mark = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, uv.getX(i) * (big ? 16 : 9));
    mark[i] = lane + 0.5 + 0.4 * clamp(position.getX(i) / h, -1, 1);
  }
  tyre.geometry.setAttribute("lane", new THREE.BufferAttribute(mark, 1));
  // Dished rim, a polished lip and a dark motor behind the spokes.
  put(g, turned([[r * 0.7, -h * 0.9], [r * 0.655, -h * 0.8], [r * 0.6, -h * 0.5], [r * 0.6, h * 0.5], [r * 0.655, h * 0.8], [r * 0.7, h * 0.9]], big ? 48 : 32), M.alloy);
  put(g, new THREE.TorusGeometry(r * 0.685, r * 0.018, big ? 8 : 6, big ? 64 : 36).rotateY(Math.PI / 2), M.chrome, s * h * 0.92);
  put(g, new THREE.CylinderGeometry(r * 0.61, r * 0.61, w * 0.42, 40).rotateZ(Math.PI / 2), M.trim, -s * h * 0.22);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    for (const k of [-1, 1]) {
      const b = a + k * 0.17,
        spoke = pillow(r * 0.036, r * 0.265, w * 0.075, { edge: 5, soft: 3, around: big ? 16 : 10, rings: big ? 8 : 6 });
      shape(spoke, (v) => {
        v.x *= 1.25 - (v.y / (r * 0.265)) * 0.25;
        v.z += w * 0.09 * (1 - (v.y / (r * 0.265) + 1) / 2) ** 2;
      });
      spoke.computeVertexNormals();
      spoke.rotateY((s * Math.PI) / 2);
      const m = put(g, spoke, M.alloy, s * h * 0.6, Math.cos(b) * r * 0.4, Math.sin(b) * r * 0.4);
      m.rotation.x = b - k * 0.09;
    }
  }
  put(g, turned([[0, 0], [r * 0.1, 0], [r * 0.17, -w * 0.05], [r * 0.2, -w * 0.16], [r * 0.2, -w * 0.4]].map(([a, x]) => [a, x * s]), 32), M.alloy, s * h * 0.98);
  put(g, new THREE.CylinderGeometry(r * 0.085, r * 0.085, 0.004, 24).rotateZ(Math.PI / 2), M.graphite, s * h);
  // Brake dust and dirt settle in the dish of the rim.
  for (const m of g.children) if (m !== tyre) soil(m, (x, y, z) => 0.42 - (0.36 * Math.hypot(y, z)) / r);
  return g;
}

// A strut between a chassis mount and a point that rides with a wheel.
function strut(parent, axle, geo, mat, a, b, share = 1, stretch = true) {
  const m = new THREE.Group();
  put(m, geo.clone(), mat).userData.dust = 0.45;
  parent.add(m);
  const A = V(...a),
    B = V(...b),
    end = V(0, 0, 0),
    rest = A.distanceTo(B);
  const part = {
    axle,
    update(travel) {
      end.copy(B);
      end.y += travel * share;
      m.position.copy(A);
      end.sub(A);
      const l = end.length();
      m.quaternion.setFromUnitVectors(UP, end.divideScalar(l));
      m.scale.y = stretch ? l : l / rest;
    },
  };
  part.update(0);
  return part;
}
function coil(radius, turns, wire) {
  const pts = [];
  for (let i = 0; i <= turns * 14; i++) {
    const t = i / (turns * 14),
      a = t * turns * Math.PI * 2;
    pts.push(V(Math.cos(a) * radius, t, Math.sin(a) * radius));
  }
  // Build at a real length, then normalise, so the wire keeps a round section.
  const L = 0.13;
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => p.setY(p.y * L))), turns * 18, wire, 7);
  return g.scale(1, 1 / L, 1);
}
// A joint: turn the first group, fill the second in the parent's own frame.
function hinge(parent, x, y, z) {
  const pivot = new THREE.Group(),
    inside = new THREE.Group();
  pivot.position.set(x, y, z);
  inside.position.set(-x, -y, -z);
  pivot.add(inside);
  parent.add(pivot);
  return [pivot, inside];
}
// A lead fixed at both ends. Its middle follows a loose point that swings.
function lead(parent, points, r, mat) {
  const g = pipe(points, r, 30, 7),
    free = new THREE.Group(),
    { uv } = g.attributes,
    sway = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) sway[i] = Math.sin(uv.getX(i) * Math.PI) ** 2;
  g.setAttribute("sway", new THREE.BufferAttribute(sway, 1));
  parent.add(free);
  put(parent, g, mat).userData.sway = free;
  return free;
}
const beam = (w, d, r = 0.4) => {
  const g = pillow(w, 0.5, d, { edge: 7, soft: 4, around: 20, rings: 8, bend: (v) => ((v.y += 0.5), (v.x *= 1.15 - v.y * r)) });
  return g;
};

export function buildChair(rig, M) {
  const body = new THREE.Group(),
    wheels = [],
    casters = [],
    arms = [],
    low = (from, to, most) => (x, y) => most * smoothstep(-y, -from, -to);
  rig.add(body);

  // Shell. Low and full between the big tyres, where the batteries sit; its tail
  // is tucked up and in so the castors can swing right round below it.
  const waist = (z) => 1 - (z > 0 ? 0.24 * smoothstep(z, 0.24, 0.47) : 0.2 * smoothstep(-z, 0.1, 0.42));
  const hull = (low, high, girth, length) => (v) => {
    const k = clamp(Math.abs(v.z) / length, 0, 1),
      top = high - 0.055 * k ** 2.4 - 0.012 * (v.x / girth) ** 2,
      tail = 0.242 - 0.026 * smoothstep(v.z, -0.1, 0.1),
      bottom = low + (tail - low) * (v.z > 0 ? smoothstep(v.z, 0.24, 0.43) : smoothstep(-v.z, -0.06, 0.13));
    v.y = bottom + ((top - bottom) * (v.y + 1)) / 2;
    v.x *= waist(v.z);
  };
  put(body, pillow(0.286, 1, 0.475, { edge: 3.2, soft: 3.1, around: 72, rings: 40, bend: hull(0.19, 0.352, 0.286, 0.475) }), M.pearl);
  soil(body.children[0], low(0.31, 0.2, 0.7));
  soil(put(body, pillow(0.272, 1, 0.452, { edge: 5, soft: 3.4, around: 48, rings: 24, bend: hull(0.082, 0.25, 0.272, 0.452) }), M.trim), low(0.26, 0.12, 0.8));
  // Light bars follow the plan of the shell.
  const bar = (back, y, r, from, to) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const a = from + ((to - from) * i) / 24;
      const v = V(0.288 * pow(Math.sin(a), 2 / 3.1), y, (back ? -1 : 1) * 0.478 * pow(Math.cos(a), 2 / 3.1));
      v.x *= waist(v.z);
      pts.push(v);
    }
    return pipe(pts, r, 48, 8);
  };
  put(body, bar(true, 0.28, 0.0075, -0.62, 0.62), M.tail);
  put(body, bar(false, 0.262, 0.0075, -0.62, 0.62), M.led);
  // Bumpers with rubber ends.
  for (const back of [true, false]) put(body, bar(back, back ? 0.252 : 0.226, 0.013, -0.7, 0.7), M.trim).userData.dust = 0.55;

  // Seat lift: a bellows over the column, then the pan.
  const folds = [[0.001, 0.335], [0.1, 0.335]];
  for (let i = 0; i <= 7; i++) folds.push([i % 2 ? 0.078 : 0.095, 0.345 + i * 0.011]);
  folds.push([0.001, 0.425]);
  put(body, new THREE.LatheGeometry(folds.map(([r, y]) => new THREE.Vector2(r, y)), 40), M.trim, 0, 0, -0.03);
  const flat = (g) => g.rotateX(-Math.PI / 2);
  put(body, flat(pillow(0.245, 0.235, 0.014, { edge: 6 })), M.graphite, 0, 0.437, -0.005);
  for (const s of [-1, 1]) put(body, pipe([[s * 0.2, 0.43, -0.23], [s * 0.205, 0.424, 0], [s * 0.2, 0.43, 0.23]], 0.011), M.alloy);

  // Leather. The front rolls over, the sides hold the hips.
  const seat = (v) => {
    const u = v.x / 0.245,
      t = v.y / 0.25;
    v.z += 0.024 * u ** 4 - 0.055 * smoothstep(-t, 0.45, 1) ** 1.6 + (v.z > 0 ? -0.012 * Math.exp(-(((Math.abs(u) - 0.42) / 0.24) ** 2)) : 0);
  };
  put(body, flat(pillow(0.245, 0.25, 0.046, { edge: 5, soft: 3, bend: seat, around: 72, rings: 24 })), M.leather, 0, 0.492, 0.0);
  put(body, flat(piping(0.246, 0.251, 0.0042, 5, seat, 0.018)), M.stitch, 0, 0.492, 0.0);

  // The backrest gives a little at its foot and carries the headrest along. It
  // is tall and dark, with round shoulders.
  const [recline, upper] = hinge(body, 0, 0.47, -0.2);
  const back = new THREE.Group();
  back.position.set(0, 0.832, -0.23);
  back.rotation.x = -0.1;
  upper.add(back);
  const wrap = (v) => {
    const t = v.y / 0.335;
    v.x *= 1 - 0.17 * smoothstep(t, 0.25, 1) - 0.07 * Math.exp(-(((t + 0.35) / 0.3) ** 2));
    v.z += 0.062 * (v.x / 0.2) ** 2 + 0.014 * Math.cos(t * 2.6 + 0.8);
  };
  put(back, pillow(0.207, 0.328, 0.036, { edge: 3.1, soft: 2.6, bend: wrap, around: 72, rings: 24 }), M.leather);
  put(back, piping(0.208, 0.329, 0.0042, 3.1, wrap, 0.004), M.trim);
  // The back of the seat is what the rider's companions, and the camera, see.
  const spine = (v) => {
    const x = v.x;
    wrap(v);
    if (v.z < 0.1) v.z -= 0.017 * Math.exp(-((x / 0.034) ** 2)) * smoothstep(0.335 - Math.abs(v.y), 0, 0.12) + 0.004;
  };
  put(back, pillow(0.22, 0.342, 0.02, { edge: 3.2, soft: 3, bend: spine, around: 88, rings: 26 }), M.shell, 0, 0, -0.03);
  put(back, piping(0.2205, 0.3425, 0.0045, 3.2, wrap, 0), M.graphite, 0, 0, -0.029);
  const inset = (v) => {
    v.z += 0.062 * ((v.x) / 0.2) ** 2;
  };
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++)
      put(back, pillow(0.03 - i * 0.0022, 0.0042, 0.004, { edge: 2.2, soft: 2, around: 20, rings: 8, bend: (v) => ((v.x += s * (0.092 - i * 0.003)), inset(v)) }), M.trim, 0, 0.24 - i * 0.017, -0.041);
  // A small satchel, hung from the shell by its straps.
  const bag = (v) => {
    v.z -= 0.012 * Math.cos((v.x / 0.13) * 1.4) * (v.z < 0 ? 1 : 0);
    v.x *= 1 + 0.06 * (-v.y / 0.085);
  };
  const [satchel, pouch] = hinge(back, 0, -0.03, -0.062);
  put(pouch, pillow(0.122, 0.083, 0.036, { edge: 5, soft: 3.2, bend: bag }), M.tan, 0, -0.105, -0.081);
  put(pouch, pillow(0.124, 0.05, 0.007, { edge: 4, soft: 2.4, bend: (v) => (v.z -= 0.013 * Math.cos((v.x / 0.13) * 1.4)) }), M.tan, 0, -0.067, -0.114);
  put(pouch, piping(0.1235, 0.0495, 0.0022, 4, (v) => (v.z -= 0.013 * Math.cos((v.x / 0.13) * 1.4)), -0.004), M.stitch, 0, -0.067, -0.114);
  put(pouch, pillow(0.0105, 0.058, 0.0034, { edge: 6, around: 20, rings: 8 }), M.stitch, 0, -0.092, -0.1385);
  put(pouch, pillow(0.0165, 0.0125, 0.0032, { edge: 5, around: 24, rings: 8 }), M.chrome, 0, -0.122, -0.1425);
  for (const s of [-1, 1]) {
    put(back, pipe([[s * 0.142, 0.304, -0.018], [s * 0.138, 0.24, -0.05], [s * 0.116, 0.09, -0.068], [s * 0.095, -0.03, -0.092]], 0.0052, 36), M.stitch);
    put(back, new THREE.TorusGeometry(0.0085, 0.0018, 8, 18), M.chrome, s * 0.113, 0.07, -0.073);
  }

  // Headrest: one wide cushion of two soft lobes that reach round the head,
  // held by a hoop on a post.
  const lobes = (v) => {
    const u = Math.abs(v.x) / 0.138;
    v.y = v.y * (0.66 + 0.34 * smoothstep(u, 0.06, 0.55)) + 0.014 * smoothstep(u, 0.1, 0.9);
    v.z = v.z * (0.8 + 0.2 * smoothstep(u, 0.05, 0.5)) + 0.062 * u ** 2.2;
  };
  put(upper, pillow(0.138, 0.06, 0.028, { edge: 2.9, bend: lobes, rings: 16 }), M.leather, 0, 1.326, -0.163);
  put(upper, piping(0.1385, 0.0605, 0.0026, 2.9, lobes), M.trim, 0, 1.326, -0.163);
  put(upper, pipe([[-0.112, 1.318, -0.143], [-0.108, 1.334, -0.195], [-0.066, 1.35, -0.24], [0, 1.356, -0.254], [0.066, 1.35, -0.24], [0.108, 1.334, -0.195], [0.112, 1.318, -0.143]], 0.0068, 44), M.alloy);
  put(upper, pipe([[0, 1.05, -0.312], [0, 1.15, -0.326], [0, 1.26, -0.3], [0, 1.355, -0.253]], 0.0085), M.alloy);
  put(upper, pillow(0.026, 0.05, 0.012, { edge: 4 }), M.graphite, 0, 1.1, -0.318, -0.1);

  const control = buildCockpit(body, M, { pillow, pipe, piping, put });
  const leads = [
    lead(body, [[-0.382, 0.757, 0.215], [-0.384, 0.7, 0.16], [-0.356, 0.592, 0.07], [-0.282, 0.468, -0.02], [-0.232, 0.428, -0.07]], 0.0036, M.trim),
    lead(body, [[-0.1, 0.438, -0.17], [-0.128, 0.428, -0.262], [-0.136, 0.388, -0.302], [-0.12, 0.33, -0.27]], 0.0042, M.trim),
  ];

  // Leg support and a single foot plate with rubber ribs.
  for (const s of [-1, 1]) put(body, pipe([[s * 0.045, 0.43, 0.2], [s * 0.045, 0.4, 0.31], [s * 0.05, 0.27, 0.385], [s * 0.055, 0.125, 0.47]], 0.0115), M.alloy);
  put(body, pillow(0.155, 0.045, 0.02, { edge: 3.6, bend: (v) => (v.z -= 0.028 * Math.cos((v.x / 0.155) * Math.PI * 2) + 0.02) }), M.leather, 0, 0.375, 0.348, -0.28);
  put(body, flat(pillow(0.172, 0.118, 0.0085, { edge: 4.4, bend: (v) => (v.z += 0.02 * smoothstep(-v.y, 0.06, 0.118)) })), M.graphite, 0, 0.112, 0.558).userData.dust = 0.6;
  for (let i = 0; i < 7; i++) put(body, new THREE.CapsuleGeometry(0.0028, 0.27, 2, 6).rotateZ(Math.PI / 2), M.trim, 0, 0.1215, 0.485 + i * 0.022).userData.dust = 0.4;

  const arch = () => {
    // A guard that hugs the tyre: rolled edges, open towards the ground.
    const pos = [],
      uv = [],
      index = [],
      A = 40,
      P = 24;
    for (let i = 0; i <= A; i++) {
      const a = -1.32 + (2.64 * i) / A,
        end = 1 - Math.pow(Math.abs((i / A) * 2 - 1), 7) * 0.45;
      for (let j = 0; j <= P; j++) {
        const t = (j / P) * Math.PI * 2,
          x = 0.052 * end * pow(Math.cos(t), 0.55),
          r = 0.2 + 0.0085 * pow(Math.sin(t), 0.8) - 0.026 * Math.abs(x / 0.052) ** 5;
        pos.push(x, Math.cos(a) * r, Math.sin(a) * r);
        uv.push(i / A, j / P);
        if (i < A && j < P) {
          const k = i * (P + 1) + j,
            n = k + P + 1;
          index.push(k, k + 1, n, k + 1, n + 1, n);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return smooth(g, P + 1);
  };
  const spring = coil(0.021, 6, 0.0036),
    rod = new THREE.CylinderGeometry(0.0085, 0.0085, 1, 14).translate(0, 0.5, 0),
    sleeve = new THREE.CylinderGeometry(0.0135, 0.0135, 0.07, 16).translate(0, 0.035, 0);
  for (const s of [-1, 1]) {
    const d = s < 0 ? 0 : 1,
      D = WHEELS[d],
      ahead = (x, y, z) => [s * x, y, D.z - z];
    const w = wheel(M, D.r, 0.078, d, 5, s);
    w.position.set(D.x, D.r, D.z);
    rig.add(w);
    wheels.push(w);
    const guard = new THREE.Group();
    soil(put(guard, arch(), M.pearl), low(0.09, -0.03, 0.7));
    guard.position.set(D.x, D.r, D.z);
    rig.add(guard);
    arms.push({ axle: d, update: (t) => (guard.position.y = D.r + t) });
    // An arm reaches forward to each hub, with a coil-over standing on it.
    const top = ahead(0.292, 0.335, 0.135),
      foot = ahead(0.29, 0.196, 0.062);
    arms.push(strut(rig, d, beam(0.017, 0.026), M.graphite, ahead(0.262, 0.215, 0.19), [s * 0.3, D.r, D.z]));
    arms.push(strut(rig, d, beam(0.013, 0.013, 0.1), M.graphite, ahead(0.3, D.r + 0.06, 0.03), [s * 0.315, D.r + 0.185, D.z], 1));
    arms.push(strut(rig, d, spring, M.coil, top, foot, 0.62));
    arms.push(strut(rig, d, rod, M.chrome, top, foot, 0.62));
    arms.push(strut(rig, d, sleeve, M.graphite, top, foot, 0.62, false));

    const i = d + 2,
      C = WHEELS[i],
      drop = C.r + 0.024,
      pivot = new THREE.Group(),
      fork = new THREE.Group();
    pivot.position.set(C.x, C.r + drop, C.z);
    rig.add(pivot);
    put(pivot, new THREE.CylinderGeometry(0.021, 0.024, 0.042, 24), M.graphite, 0, 0.02, 0);
    put(pivot, pillow(0.021, 0.021, 0.008, { edge: 2, around: 24, rings: 8 }).rotateX(-Math.PI / 2), M.alloy, 0, 0.043, 0);
    pivot.add(fork);
    // One-sided fork, like an aircraft's nose gear.
    put(fork, pillow(0.036, 0.024, 0.011, { edge: 3 }).rotateX(-Math.PI / 2), M.graphite, s * 0.016, -0.004, -0.008);
    put(fork, pipe([[s * 0.04, -0.002, -0.008], [s * 0.047, -0.03, -0.014], [s * 0.047, -drop * 0.66, -0.031], [s * 0.044, -drop, -0.04]], 0.0112, 20), M.graphite);
    put(fork, new THREE.CylinderGeometry(0.0135, 0.0135, 0.054, 18).rotateZ(Math.PI / 2), M.alloy, s * 0.026, -drop, -0.04);
    for (const m of [...pivot.children, ...fork.children]) m.userData.dust = 0.5;
    const c = wheel(M, C.r, 0.05, i, 5, s);
    c.position.set(0, -drop, -0.04);
    fork.add(c);
    wheels.push(c);
    casters.push({ pivot, fork, wheel: c, x: C.x, z: C.z, angle: 0 });
    arms.push(strut(rig, i, beam(0.017, 0.022, 0.3), M.graphite, [s * 0.19, 0.25, -0.05], [C.x, C.r + drop + 0.018, C.z]));
    arms.push(strut(rig, i, rod, M.alloy, [s * 0.18, 0.31, -0.13], [C.x - s * 0.015, C.r + drop + 0.03, C.z + 0.05], 0.8));
  }
  // Everything above moves, yet it all draws as one mesh per finish.
  const metal = hardware("dark_metal"),
    plain = new Set([M.graphite, M.trim, M.shell, M.alloy, M.chrome, M.coil, M.stitch]);
  // Both leathers are one hide, dyed by its vertices.
  const hide = Object.assign(M.leather.clone(), { name: "leather", vertexColors: true });
  hide.color.set("#fff");
  for (const m of fuse(rig, (mat) => (plain.has(mat) ? metal : mat === M.leather || mat === M.tan ? hide : mat))) if (/led|tail|screen/.test(m.material.name)) m.castShadow = false;
  return { wheels, casters, arms, control, body, recline, satchel, leads, tyres: M.tyre.userData };
}
