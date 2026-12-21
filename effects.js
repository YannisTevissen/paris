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
