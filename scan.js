import * as THREE from "./vendor/three.module.js";
import { B, BONES, keepBone, skeleton } from "./puppet.js";
import { PALETTE, PART, SLOT, tissueMaterial } from "./skin.js";

// Reads a scanned person: which vertices are skin, scalp, eyes, shirt,
// trousers or shoes, and the average tones the dyes are relative to.
const { smoothstep, clamp } = THREE.MathUtils;
const SIZE = 256;
const linear = (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
function pixels(map) {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(map.image, 0, 0, SIZE, SIZE);
  const { data } = g.getImageData(0, 0, SIZE, SIZE);
  return (u, v) => {
    const x = Math.floor(clamp(u - Math.floor(u), 0, 0.999) * SIZE),
      y = Math.floor(clamp(v - Math.floor(v), 0, 0.999) * SIZE),
      o = (y * SIZE + x) * 4;
    return [linear(data[o]), linear(data[o + 1]), linear(data[o + 2]), data[o + 3] / 255];
  };
}
const light = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const mean = (list) => list.reduce((s, v) => s + v, 0) / (list.length || 1);

// Position, normal and bone weights of one mesh in metres, facing +z.
function flatten(mesh) {
  const g = mesh.geometry,
    { position, normal, uv, skinIndex, skinWeight } = g.attributes,
    n = position.count;
  const out = {
    count: n,
    position: new Float32Array(n * 3),
    normal: new Float32Array(n * 3),
    uv: new Float32Array(n * 2),
    joint: new Uint8Array(n * 4),
    grip: new Uint8Array(n * 4),
    region: new Uint8Array(n * 4),
    main: new Uint8Array(n),
    index: Array.from(g.index.array),
  };
  const lend = mesh.skeleton.bones.map(keepBone),
    p = new THREE.Vector3(),
    q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(position, i);
    q.fromBufferAttribute(normal, i).add(p);
    mesh.applyBoneTransform(i, p).applyMatrix4(mesh.matrixWorld);
    mesh.applyBoneTransform(i, q).applyMatrix4(mesh.matrixWorld);
    p.toArray(out.position, i * 3);
    q.sub(p).normalize().toArray(out.normal, i * 3);
    out.uv[i * 2] = uv.getX(i);
    out.uv[i * 2 + 1] = uv.getY(i);
    const sum = new Map();
    for (let c = 0; c < 4; c++) {
      const b = lend[skinIndex.getComponent(i, c)];
      sum.set(b, (sum.get(b) ?? 0) + skinWeight.getComponent(i, c));
    }
    grip(out, i, [...sum]);
  }
  return out;
}
export function grip(out, i, weights) {
  const top = weights.filter((w) => w[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4),
    total = top.reduce((s, w) => s + w[1], 0) || 1;
  let left = 255;
  top.forEach(([b, w], c) => {
    out.joint[i * 4 + c] = b;
    left -= out.grip[i * 4 + c] = Math.round((w / total) * 255);
  });
  out.grip[i * 4] += left;
  if (out.main) out.main[i] = top[0]?.[0] ?? 0;
}
function islands(m) {
  const to = Int32Array.from({ length: m.count }, (_, i) => i);
  const find = (i) => {
    while (to[i] !== i) i = to[i] = to[to[i]];
    return i;
  };
  for (let i = 0; i < m.index.length; i += 3) {
    const a = find(m.index[i]);
    to[find(m.index[i + 1])] = a;
    to[find(m.index[i + 2])] = a;
  }
  const groups = new Map();
  for (let i = 0; i < m.count; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  }
  return [...groups.values()];
}
const fleshy = ([r, g, b]) => r > g && g > b * 0.95 && r - b > 0.09 && r / (g + 0.001) > 1.25;
const set = (m, i, ...v) => v.forEach((x, c) => (m.region[i * 4 + c] = Math.round(clamp(x, 0, 255))));

function readBody(m, look, rig) {
  for (const isle of islands(m)) {
    const votes = {};
    for (const i of isle) {
      const b = BONES[m.main[i]];
      const kind = /Hand|Finger/.test(b) ? "hand" : /Foot|Toe/.test(b) ? "foot" : /Thigh|Calf|Pelvis/.test(b) ? "leg" : "trunk";
      votes[kind] = (votes[kind] ?? 0) + 1;
    }
    let kind = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0];
    const slot = { hand: SLOT.skin, foot: SLOT.shoes, leg: SLOT.bottom, trunk: SLOT.top }[kind];
    const tone = isle.map((i) => look(m.uv[i * 2], m.uv[i * 2 + 1])),
      bright = Math.sqrt(clamp(mean(tone.filter((c) => kind === "hand" || !fleshy(c)).map(light)), 0.001, 1)) * 255;
    isle.forEach((i, k) => {
      const b = BONES[m.main[i]],
        bare = fleshy(tone[k]);
      let s = slot;
      if (kind !== "hand" && bare && /Hand|Finger/.test(b)) s = SLOT.skin;
      // Bare calves wear tights in December; a boot shaft is part of the shoe.
      if (kind !== "hand" && /Calf|Foot/.test(b)) s = bare ? SLOT.bottom : /Calf/.test(b) && kind === "foot" ? SLOT.shoes : s;
      const thin = s === SLOT.skin ? (/Finger/.test(b) ? 170 : 60) : 255;
      set(m, i, PART.body, s, bare ? Math.sqrt(0.24) * 255 : bright, thin);
    });
  }
}
function readHead(m, look, rig, info) {
  const { Head, LEye, REye, Neck } = rig.at,
    p = new THREE.Vector3();
  const eyes = LEye.clone().add(REye).multiplyScalar(0.5);
  // Cheeks give the skin tone the scan was shot at.
  const cheek = [];
  for (let i = 0; i < m.count; i++) {
    p.fromArray(m.position, i * 3);
    if (p.z > eyes.z && p.y < eyes.y - 0.02 && p.y > eyes.y - 0.06 && Math.abs(p.x) > 0.025 && Math.abs(p.x) < 0.055) cheek.push(look(m.uv[i * 2], m.uv[i * 2 + 1]));
  }
  info.faceTone = new THREE.Color(...[0, 1, 2].map((c) => mean(cheek.map((t) => t[c]))));
  const crown = [];
  for (let i = 0; i < m.count; i++) {
    p.fromArray(m.position, i * 3);
    const u = m.uv[i * 2], v = m.uv[i * 2 + 1];
    if (v > 0.83 && u > 0.17 && u < 0.37) {
      set(m, i, PART.eye, 0, 0, 0);
      continue;
    }
    if (v > 0.68 && u < 0.2) {
      set(m, i, PART.mouth, 0, 0, 0);
      continue;
    }
    const up = p.y - eyes.y, back = eyes.z - p.z, side = Math.abs(p.x);
    const scalp = clamp(Math.max(smoothstep(up, 0.035, 0.075), smoothstep(back, 0.07, 0.105) * smoothstep(up, -0.1, -0.05)), 0, 1),
      brow = smoothstep(up, 0.004, 0.012) * (1 - smoothstep(up, 0.024, 0.034)) * smoothstep(p.z, eyes.z, eyes.z + 0.02) * 0.45;
    // Certain only well above the hairline, or behind the ears.
    const sure = Math.max(smoothstep(up, 0.078, 0.098), smoothstep(back, 0.05, 0.085) * smoothstep(up, -0.02, 0.02));
    const oil = smoothstep(p.z, eyes.z + 0.005, eyes.z + 0.03) * Math.max(Math.exp(-((side / 0.03) ** 2)) * smoothstep(up, 0.02, 0.045), Math.exp(-((side / 0.013) ** 2)) * smoothstep(up, -0.05, -0.03) * (1 - smoothstep(up, 0, 0.02)), 0.75 * Math.exp(-((side / 0.022) ** 2) - ((up + 0.073) / 0.01) ** 2));
    const ear = smoothstep(side, 0.066, 0.078) * smoothstep(up, -0.055, -0.035) * (1 - smoothstep(up, 0.02, 0.04)) * smoothstep(back, 0.03, 0.06) * (1 - smoothstep(back, 0.12, 0.14)),
      nose = Math.exp(-((side / 0.017) ** 2)) * smoothstep(p.z, eyes.z + 0.03, eyes.z + 0.05) * smoothstep(up, -0.055, -0.035) * (1 - smoothstep(up, -0.02, 0)),
      flush = 0.35 * Math.exp(-(((side - 0.045) / 0.02) ** 2) - ((up + 0.035) / 0.022) ** 2) * smoothstep(p.z, eyes.z - 0.01, eyes.z + 0.01);
    set(m, i, PART.head, 255 * Math.max(scalp * (0.7 + 0.3 * sure), brow), 255 * oil, 255 * Math.max(ear, nose, flush));
    if (scalp > 0.9 && sure > 0.9) crown.push(look(u, v));
  }
  // Dark or grey texels on the scalp are hair. Highlights and fair hair are
  // close to skin in colour, so a full head of hair counts whole.
  const dark = crown.filter((t) => t[0] < info.faceTone.r * 0.6);
  info.fair = !/m004|m012/.test(info.name);
  info.hairMean = clamp(mean((dark.length > crown.length * 0.2 ? dark : crown).map(light)), 0.008, 0.3);
  fitSkull(m, eyes, info);
}
// An ellipsoid round the cranium, for hats and headbands.
function fitSkull(m, eyes, info) {
  const lo = new THREE.Vector3(9, 9, 9), hi = lo.clone().negate(), p = new THREE.Vector3();
  for (let i = 0; i < m.count; i++) {
    if (m.region[i * 4] !== PART.head) continue;
    p.fromArray(m.position, i * 3);
    if (p.y < eyes.y + 0.03) continue;
    lo.min(p);
    hi.max(p);
  }
  const c = lo.clone().add(hi).multiplyScalar(0.5),
    y = eyes.y + 0.012;
  info.eyes = eyes;
  // Volume of hair is squashed by the hat, so measure tighter than the scan.
  info.skullSize = new THREE.Vector3(Math.min(0.084, (hi.x - lo.x) / 2), Math.min(0.125, hi.y - y - 0.004), Math.min(0.104, (hi.z - lo.z) / 2));
  info.skull = new THREE.Vector4(0, y, clamp(c.z, eyes.z - 0.085, eyes.z - 0.07), 0.2);
}

// Everything the crowd needs from one loaded person.
export function readScan(gltf) {
  const rig = skeleton(gltf.scene),
    info = { rig, name: "", parts: {}, maps: {} };
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const kind = /_(body|head|opacity)/.exec(o.material.name)[1];
    o.skeleton.update();
    info.name = o.material.name.replace(/_.*/, "");
    info.parts[kind] = flatten(o);
    info.maps[kind] = o.material.map;
    info.maps[kind + "Bump"] = o.material.normalMap;
  });
  const head = pixels(info.maps.head);
  readHead(info.parts.head, head, rig, info);
  readBody(info.parts.body, pixels(info.maps.body), rig);
  const cards = info.parts.opacity;
  info.cardMean = info.hairMean;
  if (!cards) return info;
  const strand = pixels(info.maps.opacity),
    tones = [];
  for (let i = 0; i < cards.count; i++) {
    set(cards, i, PART.card, 0, 0, 0);
    // Average over the cards themselves, a little way in from each corner.
    for (const [u, v] of [[0.02, 0], [0, 0.02], [-0.02, 0], [0, -0.02]]) {
      const t = strand(cards.uv[i * 2] + u, cards.uv[i * 2 + 1] + v);
      if (t[3] > 0.5) tones.push(light(t));
    }
  }
  if (tones.length) info.cardMean = clamp(mean(tones), 0.006, 0.4);
  return info;
}
export const lookOf = (info) => ({
  bodyMap: info.maps.body,
  bodyBump: info.maps.bodyBump,
  headMap: info.maps.head,
  headBump: info.maps.headBump,
  cardMap: info.maps.opacity,
  faceTone: info.faceTone,
  hairMean: info.hairMean,
  cardMean: info.cardMean,
  fair: info.fair,
  skull: info.skull,
  skullSize: info.skullSize,
});

// Gives a single scan, like the rider, the same skin, hair and cloth as the
// crowd while keeping its own clothes. Call it before the model is parented.
export function dressScan(gltf) {
  const info = readScan(gltf),
    tone = info.faceTone,
    h = info.cardMean;
  const palette = Array.from({ length: PALETTE + 2 }, () => new THREE.Vector4(0, 0, 0, 0));
  palette[SLOT.skin].set(tone.r, tone.g, tone.b, 0);
  palette[SLOT.hair].set(h * 1.25, h * 0.92, h * 0.66, 0);
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const kind = /_(body|head|opacity)/.exec(o.material.name)[1];
    o.geometry.setAttribute("region", new THREE.BufferAttribute(info.parts[kind].region, 4));
    const { map } = o.material;
    // The path tracer of the photo mode knows nothing of our shader: it goes
    // by the plain map and roughness.
    o.material = Object.assign(tissueMaterial({ ...lookOf(info), palette }), { map, roughness: 0.75, name: "rider_" + kind });
  });
}
