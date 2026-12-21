import { groundHeight, grade } from "./terrain.js";
import * as THREE from "./vendor/three.module.js";

// A soft contact patch and two darker tyre contacts. Fade as the chair leaves
// the ground, even where the terrain itself is elevated.
export function contactShadow(scene) {
  const image = document.createElement("canvas");
  image.width = image.height = 128;
  const ctx = image.getContext("2d");
  for (const [x, y, w, h, opacity] of [
    [64, 64, 63, 61, 0.58],
    [33, 64, 11, 21, 0.78],
    [95, 64, 11, 21, 0.78],
  ]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(0,0,0," + opacity + ")");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const m = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(image),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  m.userData.ground = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 1.8).rotateX(-Math.PI / 2), m);
  scene.add(mesh);
  return (v, h) => {
    const gap = Math.max(0, v.y - h);
    mesh.position.set(v.x, h + 0.021, v.z);
    mesh.rotation.set(v.grounded ? v.pitch : 0, v.yaw, v.grounded ? v.roll : 0, "YXZ");
    mesh.scale.setScalar(1 + gap * 0.28);
    m.opacity = 0.8 * Math.exp(-gap * 1.7);
  };
}

// Signed wheel velocities include rotation around the chair's centre. Caster
// forks trail local travel and gradually swivel when changing direction.
export function rotateWheels(wheels, casters, s, dt) {
  const sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw);
  const lat = s.vx * cos - s.vz * sin,
    lon = s.vx * sin + s.vz * cos;
  for (const c of casters) {
    const vx = lat + s.yawRate * c.z,
      vz = lon - s.yawRate * c.x;
    if (s.grounded && Math.hypot(vx, vz) > 0.08) {
      const delta = Math.atan2(vx, vz) - c.angle;
      c.angle += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 13));
      c.fork.rotation.y = c.angle;
    }
    c.wheel.userData.rollingSpeed = vx * Math.sin(c.angle) + vz * Math.cos(c.angle);
  }
  for (const w of wheels) {
    const data = w.userData;
    if (s.grounded) data.rpmSpeed = data.rollingSpeed ?? lon - s.yawRate * w.position.x;
    else data.rpmSpeed = (data.rpmSpeed || 0) * Math.exp(-dt * 1.15);
    w.rotation.x += ((data.rpmSpeed || 0) * dt) / data.r;
  }
}

// Continuous, ground-following strips in a bounded buffer. Distance sampling
// keeps the same width and spacing at all rendering rates.
export function tyreMarks(scene) {
  const size = 320,
    positions = new Float32Array(size * 18),
    times = new Float32Array(size * 6);
  const g = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const born = new THREE.BufferAttribute(times, 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", position);
  g.setAttribute("born", born);
  const m = new THREE.ShaderMaterial({
    uniforms: { now: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `attribute float born;uniform float now;varying float alpha;
    void main(){alpha=1.-smoothstep(3.,11.,now-born);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float alpha;void main(){gl_FragColor=vec4(.012,.014,.016,alpha*.3);}`,
  });
  m.userData.ground = true;
  const strip = new THREE.Mesh(g, m);
  strip.frustumCulled = false;
  scene.add(strip);
  let prev = null,
    index = 0;
  return (s, terrain, dt, wet) => {
    m.uniforms.now.value += dt;
    if (!s.grounded || s.state !== "riding" || s.slip < 1.6 || wet > 0.5) {
      prev = null;
      return;
    }
    const dist = prev ? Math.hypot(s.x - prev.x, s.z - prev.z) : 0;
    if (prev && dist < 0.17) return;
    const point = (offset) => {
      const x = s.x + offset * Math.cos(s.yaw),
        z = s.z - offset * Math.sin(s.yaw);
      return [x, terrain(x, z) + 0.015, z];
    };
    const next = { x: s.x, z: s.z };
    for (const sign of [-1, 1]) {
      if (s.tiltRoll * sign > 0.07) continue;
      const a = point(sign * 0.318),
        b = point(sign * 0.392);
      next[sign] = [a, b];
      if (!prev?.[sign] || dist > 1.8) continue;
      const [c, d] = prev[sign];
      if (Math.abs(a[1] - c[1]) > 0.18) continue;
      positions.set([...c, ...d, ...a, ...a, ...d, ...b], index * 18);
      times.fill(m.uniforms.now.value, index * 6, index * 6 + 6);
      index = (index + 1) % size;
      position.needsUpdate = born.needsUpdate = true;
    }
    prev = next;
  };
}

// One draw for the soft shadow under each pedestrian or dog. Near the camera
// a pair of tighter shadows follows the animated ankles, fading on the upswing.
export function crowdShadows(scene, obstacles) {
  const actors = obstacles.filter((o) => o.actor);
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d"),
    grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, "rgba(9,8,7,.54)");
  grad.addColorStop(0.38, "rgba(8,7,7,.32)");
  grad.addColorStop(1, "rgba(6,5,4,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(c),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  mat.userData.ground = true;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, actors.length * 3);
  mesh.userData.static = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const m = new THREE.Matrix4(),
    v = new THREE.Vector3(),
    scale = new THREE.Vector3();
  function patch(x, z, w, d, a) {
    const y = groundHeight(x, z);
    m.makeRotationY(a).scale(scale.set(w, 1, d));
    for (const i of [0, 8]) {
      const dx = m.elements[i] * 0.5,
        dz = m.elements[i + 2] * 0.5;
      m.elements[i + 1] = grade(x + dx, z + dz) - grade(x - dx, z - dz);
    }
    mesh.setMatrixAt(mesh.count++, m.setPosition(x, y + 0.012, z));
  }
  return (p) => {
    mesh.count = 0;
    for (const o of actors) {
      const dist = (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
      if (dist > 10000) continue;
      const len = Math.hypot(o.bx - o.ax, o.bz - o.az);
      patch(o.x, o.z, o.radius * 3.6, o.radius * 3.9 + len * 1.35, Math.atan2(o.bx - o.ax, o.bz - o.az));
      if (dist > 490 || len > 0.24) continue;
      for (const foot of o.feet) {
        foot.getWorldPosition(v);
        const weight = 1 - Math.min(1, Math.max(0, (v.y - groundHeight(v.x, v.z) - 0.13) * 4));
        if (weight > 0) patch(v.x, v.z, weight * 0.31, weight * 0.46, o.heading);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
