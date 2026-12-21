import * as THREE from "./vendor/three.module.js";

const { clamp, smoothstep } = THREE.MathUtils;
// Small normal displacements in the garment's bind pose. Pin the collar,
// cuffs and belt. Weld split UV vertices, so seams cannot come apart.
export function garment(root) {
  let shirt;
  root.traverse((o) => {
    if (o.isSkinnedMesh && /_body/i.test(o.material.name)) shirt = o;
  });
  if (!shirt) return () => {};
  const geo = (shirt.geometry = shirt.geometry.clone());
  const { position, normal } = geo.attributes;
  const rest = position.array.slice(),
    nodes = [],
    byVertex = [],
    weld = new Map();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const pin =
      smoothstep(y, 0.98, 1.08) * (1 - smoothstep(y, 1.35, 1.49)) * (1 - smoothstep(Math.abs(x), 0.22, 0.39));
    if (!pin) continue;
    const key = [x, y, z].map((c) => Math.round(c * 10000)).join();
    if (!weld.has(key)) {
      const n = {
        indices: [],
        x,
        y,
        z,
        pin,
        dx: normal.getX(i),
        dy: normal.getY(i),
        dz: normal.getZ(i),
        d: 0,
        v: 0,
        adj: new Set(),
      };
      weld.set(key, n);
      nodes.push(n);
    }
    const n = (byVertex[i] = weld.get(key));
    n.indices.push(i);
  }
  for (let i = 0; i < (geo.index?.count ?? position.count); i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = i + j,
        b = i + ((j + 1) % 3),
        u = byVertex[geo.index ? geo.index.getX(a) : a],
        v = byVertex[geo.index ? geo.index.getX(b) : b];
      if (u && v && u !== v) {
        u.adj.add(v);
        v.adj.add(u);
      }
    }
  }
  position.setUsage(THREE.DynamicDrawUsage);
  return (dt, time, wind, side, impact) => {
    const ticks = Math.ceil(dt * 120);
    if (!ticks) return;
    const h = dt / ticks;
    for (const n of nodes) {
      const fold = Math.sin(n.y * 41 + n.x * 13 + n.z * 11 - time * 9);
      n.force =
        n.pin * (fold * clamp(wind * 0.09, 0, 2.4) + clamp(side, -2, 2) * n.dx + clamp(impact, -6, 6) * n.dz);
    }
    for (let tick = 0; tick < ticks; tick++) {
      for (const n of nodes) {
        let stretch = 0;
        for (const m of n.adj) stretch += m.d - n.d;
        n.v += h * (n.force + (stretch * 95) / Math.max(1, n.adj.size) - 260 * n.d - 15 * n.v);
      }
      for (const n of nodes) n.d = clamp(n.d + n.v * h, -0.009, 0.017);
    }
    for (const n of nodes)
      for (const i of n.indices)
        position.setXYZ(i, rest[i * 3] + n.dx * n.d, rest[i * 3 + 1] + n.dy * n.d, rest[i * 3 + 2] + n.dz * n.d);
    position.needsUpdate = true;
  };
}

// A spring per joint, driven in world space along the impulse axis. Always
// restore local animation transforms before sampling the next mixer frame.
export function impactRig(root) {
  const links = [];
  const params = {
    Spine: [0.7, 100],
    Spine1: [0.6, 93],
    Neck: [-0.65, 69],
    Head: [-0.46, 62],
    UpperArm: [-1.6, 45],
    Forearm: [1.3, 55],
    Thigh: [-0.78, 61],
    Calf: [1.1, 52],
  };
  root.traverse((bone) => {
    if (!bone.isBone) return;
    const key = bone.name.split(/[ _]/).at(-1);
    if (!Object.hasOwn(params, key)) return;
    const [gain, k] = params[key];
    links.push({ bone, gain, k, base: bone.quaternion.clone(), angle: 0, v: 0 });
  });
  const dir = new THREE.Vector3(),
    q = new THREE.Quaternion();
  let active = false,
    fabric;
  return {
    restore() {
      if (active) for (const l of links) l.bone.quaternion.copy(l.base);
      active = false;
    },
    kick(speed) {
      fabric ??= garment(root);
      for (const l of links) l.v += l.gain * clamp(speed * 0.53, -5, 5);
    },
    step(dt, axis, tilt, time) {
      active = true;
      const count = Math.max(1, Math.ceil(dt * 120)),
        h = dt / count;
      root.updateMatrixWorld(true);
      for (const l of links) {
        const { bone, gain, k } = l;
        l.base.copy(bone.quaternion);
        for (let i = 0; i < count; i++) {
          l.v += h * ((gain * 0.105 * Math.sin(tilt) - l.angle) * k - l.v * 7.7);
          l.angle = clamp(l.angle + l.v * h, -0.58, 0.58);
        }
        bone.parent.getWorldQuaternion(q);
        dir.copy(axis).applyQuaternion(q.invert());
        bone.quaternion.premultiply(q.setFromAxisAngle(dir, l.angle));
      }
      fabric?.(dt, time, 0, 0, (links[0]?.v || 0) * 2);
    },
  };
}
