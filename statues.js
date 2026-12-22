import * as THREE from "./vendor/three.module.js";
import { clone } from "./vendor/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "./vendor/jsm/utils/BufferGeometryUtils.js";
import { grade } from "./terrain.js";
import { bones, reach, curl } from "./limbs.js";
import { age } from "./grime.js";

// The eight gilded figures of the parvis: scanned heads and arms, posed, with
// pleated drapery sculpted around them. Baked once, no skeletons at run time.
const { smoothstep, lerp, clamp } = THREE.MathUtils;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ridge = (u, k = 0.62) => Math.pow(Math.abs(Math.sin(u)), k);
function along(keys, t) {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < t) i++;
  const [a, ...p] = keys[i - 1],
    [b, ...q] = keys[i],
    k = smoothstep(t, a, b);
  return p.map((v, n) => lerp(v, q[n], k));
}
const POSES = [
  { l: [0.27, 0.86, 0.1], r: [-0.08, 1.2, 0.27], knee: 1, sash: 1 },
  { l: [0.44, 1.66, 0.2], r: [-0.31, 0.84, 0.03], knee: -1, sash: -1 },
  { l: [0.06, 1.12, 0.29], r: [-0.05, 1.19, 0.3], knee: 1, sash: 0 },
  { l: [0.33, 0.84, 0.02], r: [-0.42, 1.7, 0.16], knee: -1, sash: 1 },
];

function robe(at, pose, seed) {
  const N = 128,
    R = 92,
    pos = [],
    col = [],
    index = [];
  const neck = at.neck,
    hip = at.hip,
    top = neck.y + 0.012,
    k = pose.knee;
  // height, half width, half depth, pleat depth
  const keys = [
    [0, 0.212, 0.2, 0.04],
    [0.05, 0.196, 0.18, 0.037],
    [0.3, 0.176, 0.146, 0.029],
    [0.56, 0.182, 0.138, 0.018],
    [0.66, 0.158, 0.118, 0.012],
    [0.725, 0.142, 0.108, 0.012],
    [0.83, 0.168, 0.135, 0.008],
    [0.915, 0.196, 0.106, 0.007],
    [0.96, 0.15, 0.086, 0.006],
    [1, 0.062, 0.062, 0.002],
  ];
  for (let j = 0; j <= R; j++) {
    const t = j / R,
      y = t * top;
    const [w, d, fold] = along(keys, t);
    const lean = smoothstep(t, 0, 0.56),
      rise = smoothstep(t, 0.56, 1);
    const cx = lerp(0, hip.x, lean) + (neck.x - hip.x) * rise,
      cz = lerp(0.01, hip.z, lean) + (neck.z - hip.z) * rise;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      // Free leg pushes the cloth forward and smooths the pleats over the knee.
      const kneeA = Math.PI / 2 - k * 0.5,
        da = Math.atan2(Math.sin(a - kneeA), Math.cos(a - kneeA));
      const leg = Math.exp(-((da / 0.42) ** 2)) * Math.exp(-(((t - 0.33) / 0.17) ** 2));
      const u = a + 0.16 * Math.sin(a * 2 + seed) + 0.05 * Math.sin(y * 5 + a * 3 + seed);
      let r1 = ridge(u * 9 + seed + 0.5 * Math.sin(y * 2.2 + seed)),
        r2 = ridge(u * 17 + seed * 2.3 + y * 0.6);
      const over = smoothstep(y, hip.y - 0.13 + 0.028 * ridge(u * 5 + seed), hip.y - 0.1 + 0.028 * ridge(u * 5 + seed)) * (1 - smoothstep(t, 0.7, 0.9));
      if (over > 0) r1 = lerp(r1, ridge(u * 11 + seed + 1.7), over);
      let relief = fold * (0.72 * r1 + 0.28 * r2 - 0.5) * (1 - 0.78 * leg),
        shade = lerp(1, 0.62 * r1 + 0.38 * r2, clamp(fold * 34, 0, 1) * (1 - 0.7 * leg));
      relief += leg * 0.052 + over * 0.019;
      // Girdle, and a mantle thrown over one shoulder.
      relief -= 0.014 * Math.exp(-(((t - 0.725) / 0.012) ** 2));
      shade *= 1 - 0.45 * Math.exp(-(((t - 0.722) / 0.012) ** 2));
      if (pose.sash) {
        const line = hip.y + 0.02 + (c * pose.sash * 0.5 + 0.5) * (top - hip.y - 0.07) + 0.03 * s,
          off = y - line,
          band = smoothstep(off, -0.15, -0.125) * (1 - smoothstep(off, 0.05, 0.075));
        const f = ridge(off * 46 + 0.8 * Math.sin(a * 2.4 + seed));
        relief = lerp(relief, 0.03 + 0.014 * f, band);
        shade = lerp(shade * (1 - 0.5 * (smoothstep(off, -0.19, -0.14) * (1 - band))), 0.25 + 0.75 * f, band);
      }
      const sq = 2 / 2.3;
      pos.push(
        cx + (w + relief) * Math.sign(c) * Math.pow(Math.abs(c), sq),
        y + (t > 0.9 ? -0.05 * smoothstep(Math.abs(c), 0.35, 1) * smoothstep(t, 0.9, 0.95) * (1 - smoothstep(t, 0.96, 1)) : 0),
        cz + (d + relief) * Math.sign(s) * Math.pow(Math.abs(s), sq)
      );
      const v = 0.3 + 0.7 * smoothstep(shade, 0.12, 0.8);
      col.push(v, v * lerp(0.8, 1, v), v * lerp(0.62, 1, v));
      if (i < N && j < R) {
        const o = j * (N + 1) + i,
          n = o + N + 1;
        index.push(o, n, o + 1, o + 1, n, n + 1);
      }
    }
  }
  return finish(pos, col, index, N + 1);
}
function finish(pos, col, index, row) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal,
    v = V(0, 0, 0);
  for (let i = 0; i < n.count; i += row) {
    const j = i + row - 1;
    v.fromBufferAttribute(n, i).add(from.fromBufferAttribute(n, j)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    n.setXYZ(j, v.x, v.y, v.z);
  }
  return g;
}
const from = V(0, 0, 0);
// A loose sleeve falling from the shoulder towards the elbow.
function sleeve(a, b, seed) {
  const N = 40,
    R = 18,
    pos = [],
    col = [],
    index = [];
  const axis = b.clone().sub(a),
    length = axis.length() * 0.78,
    q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis.normalize()),
    p = V(0, 0, 0);
  for (let j = 0; j <= R; j++) {
    const t = j / R,
      r = 0.06 + 0.012 * t - 0.03 * (1 - smoothstep(t, -0.3, 0.35));
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * Math.PI * 2,
        f = ridge(u * 5 + seed + t * 0.7),
        rr = r + 0.013 * (f - 0.5) * smoothstep(t, 0.05, 0.6);
      p.set(Math.cos(u) * rr, (t * 1.12 - 0.12) * length, Math.sin(u) * rr).applyQuaternion(q);
      p.y -= 0.035 * t * t;
      p.add(a);
      pos.push(p.x, p.y, p.z);
      const v = 0.34 + 0.66 * f;
      col.push(v, v * lerp(0.8, 1, v), v * lerp(0.62, 1, v));
      if (i < N && j < R) {
        const o = j * (N + 1) + i,
          n = o + N + 1;
        index.push(o, n, o + 1, o + 1, n, n + 1);
      }
    }
  }
  return finish(pos, col, index, N + 1);
}
// Bake a posed skinned mesh, keeping only triangles the test accepts.
function bake(mesh, keep) {
  const g = mesh.geometry,
    { position, skinIndex, skinWeight } = g.attributes,
    v = V(0, 0, 0),
    pos = [],
    ok = [];
  const names = mesh.skeleton.bones.map((b) => b.name);
  for (let k = 0; k < position.count; k++) {
    mesh.applyBoneTransform(k, v.fromBufferAttribute(position, k)).applyMatrix4(mesh.matrixWorld);
    pos.push(v.x, v.y, v.z);
    let best = 0;
    for (let i = 1; i < 4; i++) if (skinWeight.getComponent(k, i) > skinWeight.getComponent(k, best)) best = i;
    ok.push(!keep || keep.test(names[skinIndex.getComponent(k, best)]));
  }
  const index = [];
  for (let i = 0; i < g.index.count; i += 3) {
    const t = [0, 1, 2].map((n) => g.index.getX(i + n));
    if (t.every((n) => ok[n])) index.push(...t);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(index);
  out.computeVertexNormals();
  return tint(out);
}
function tint(g, v = 0.94) {
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(v), 3));
  g.deleteAttribute("uv");
  return g;
}

function sculpt(source, clip, i) {
  const pose = POSES[i],
    body = clone(source.scene);
  if (clip) {
    const mixer = new THREE.AnimationMixer(body);
    mixer.clipAction(clip).play();
    mixer.update(0.31);
  }
  body.updateMatrixWorld(true);
  const map = bones(body),
    at = (k) => map.get(k).getWorldPosition(V(0, 0, 0));
  for (const [s, sign, goal] of [
    ["L", 1, pose.l],
    ["R", -1, pose.r],
  ]) {
    reach(map.get(s + " UpperArm"), map.get(s + " Forearm"), map.get(s + " Hand"), V(...goal), V(sign * 0.7, -0.6, -0.4));
    curl(map, s, 0.38);
  }
  const parts = [];
  body.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    m.skeleton.update();
    if (/head/.test(m.material.name)) parts.push(bake(m));
    else if (/body/.test(m.material.name)) parts.push(bake(m, /UpperArm|Forearm|Hand|Finger/));
  });
  parts.push(robe({ neck: at("Neck"), hip: at("Pelvis") }, pose, i * 2.4 + 0.7));
  for (const s of ["L", "R"]) parts.push(sleeve(at(s + " UpperArm"), at(s + " Forearm"), i + 1.3));
  // Hair gathered in a knot, under a laurel band.
  const head = at("Head");
  const knot = tint(new THREE.SphereGeometry(0.052, 20, 14).scale(1, 0.92, 0.8), 0.7);
  knot.translate(head.x, head.y + 0.1, head.z - 0.115);
  parts.push(knot);
  for (let n = 0; n < 26; n++) {
    const a = (n / 26) * Math.PI * 2,
      leaf = tint(new THREE.SphereGeometry(0.022, 8, 6).scale(0.42, 0.24, 1), 0.85);
    leaf.rotateX(-0.35 * (n % 2 ? 1 : -1));
    leaf.rotateY(-a + (Math.cos(a) > 0 ? 0.35 : -0.35));
    leaf.translate(head.x + Math.cos(a) * 0.082, head.y + 0.135 + Math.sin(a) * 0.022, head.z + 0.012 + Math.sin(a) * 0.104);
    parts.push(leaf);
  }
  // Bare toes under the hem, on a thin cast base.
  for (const s of [-1, 1]) {
    const toe = tint(new THREE.SphereGeometry(0.05, 16, 10).scale(0.8, 0.5, 1.5), 0.8);
    toe.translate(s * 0.085, 0.02, 0.2 + (s === pose.knee ? 0.03 : 0));
    parts.push(toe);
  }
  parts.push(tint(new THREE.CylinderGeometry(0.33, 0.35, 0.05, 40).translate(0, -0.015, 0.02), 0.62));
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  parts.forEach((p) => p.dispose());
  return g;
}

export function gildedFigures(scene, models, clips) {
  const women = models.filter((m) => m.userData.sex === "f");
  const pool = women.length ? women : models;
  if (!pool.length) return;
  const gold = new THREE.MeshPhysicalMaterial({
    color: "#ffc65c",
    roughness: 0.31,
    metalness: 1,
    vertexColors: true,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });
  gold.name = "gilt";
  age(gold);
  const spots = [];
  for (const s of [-1, 1]) for (const [i, z] of [18.8, 29.5, 40.3, 51.1].entries()) spots.push({ s, z, v: s < 0 ? i : (i + 2) % 4 });
  const o = new THREE.Object3D();
  for (let v = 0; v < 4; v++) {
    const g = sculpt(pool[v % pool.length], clips.f?.look ?? null, v);
    const mine = spots.filter((p) => p.v === v),
      mesh = new THREE.InstancedMesh(g, gold, mine.length);
    mine.forEach(({ s, z }, i) => {
      o.position.set(s > 0 ? 23.65 : -22.6, 1.95 + grade(23 * s, z), z);
      o.rotation.y = -s * (Math.PI / 2 + (i ? 0.18 : -0.14));
      o.scale.setScalar(1.92);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.static = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}
