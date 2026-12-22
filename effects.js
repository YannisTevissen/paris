import { groundHeight, grade } from "./terrain.js";
import { WHEELS } from "./physics.js";
import { wetUnder } from "./pavement.js";
import * as THREE from "./vendor/three.module.js";

// Soft dark patches on the ground, all in one draw. Each keeps its own
// strength, so a foot or a tyre can let go of the ground by itself.
function blobs(scene, max, order) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: order,
    polygonOffsetUnits: -2,
    vertexShader: `attribute float dark;varying float vDark;varying vec2 vAt;
    void main(){vDark=dark;vAt=position.xz*2.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float vDark;varying vec2 vAt;
    void main(){float fall=max(0.,1.-dot(vAt,vAt));gl_FragColor=vec4(.008,.007,.006,vDark*fall*fall);}`,
  });
  material.userData.ground = true;
  const shape = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const dark = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
  shape.setAttribute("dark", dark);
  const mesh = new THREE.InstancedMesh(shape, material, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData.static = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const m = new THREE.Matrix4(),
    size = new THREE.Vector3();
  return {
    begin: () => (mesh.count = 0),
    // Lies along the slope under it, width w, length d, turned by a.
    put(x, z, w, d, a, strength, height = groundHeight) {
      if (strength < 0.01 || mesh.count >= max) return;
      m.makeRotationY(a).scale(size.set(w, 1, d));
      for (const i of [0, 8]) {
        const dx = m.elements[i] * 0.5,
          dz = m.elements[i + 2] * 0.5;
        m.elements[i + 1] = grade(x + dx, z + dz) - grade(x - dx, z - dz);
      }
      dark.array[mesh.count] = strength;
      mesh.setMatrixAt(mesh.count++, m.setPosition(x, height(x, z) + 0.013, z));
    },
    end: () => (mesh.instanceMatrix.needsUpdate = dark.needsUpdate = true),
  };
}

// Where wheel i touches, following every tilt of the chair.
function tyreAt(s, i, out) {
  const W = WHEELS[i],
    m = s.ax;
  out.x = s.x + m[0] * W.x + m[6] * W.z;
  out.y = s.y + m[1] * W.x + m[7] * W.z + s.wheels[i].travel;
  out.z = s.z + m[2] * W.x + m[8] * W.z;
  return out;
}

// The tray shades the ground broadly, every tyre pins itself down with a small
// dark patch of its own. A lifted wheel loses its patch before the others.
export function contactShadow(scene) {
  const patches = blobs(scene, 8, -2),
    at = {};
  return (v, h) => {
    const gap = Math.max(0, v.y - h),
      level = () => h;
    patches.begin();
    const body = 0.62 * Math.exp(-gap * 1.9),
      grow = 1 + gap * 0.35;
    patches.put(v.x, v.z, 1.12 * grow, 1.62 * grow, v.yaw, body, level);
    patches.put(v.x, v.z, 0.74 * grow, 1.02 * grow, v.yaw, body * 0.7, level);
    for (let i = 0; i < WHEELS.length; i++) {
      tyreAt(v, i, at);
      const ground = Math.abs(at.y - h) < 0.35 ? groundHeight(at.x, at.z) : h,
        floor = Math.abs(ground - h) < 0.3 ? ground : h,
        lift = Math.max(0, at.y - floor),
        drive = i < 2;
      patches.put(at.x, at.z, drive ? 0.25 : 0.15, drive ? 0.42 : 0.24, v.yaw, 0.92 * Math.exp(-lift * 14), () => floor);
    }
    patches.end();
  };
}

// What the tyres leave behind, in one ring buffer and one draw: wet tracks out
// of a puddle that dry from the edges in, a trace of rubber after a hard slide,
// tread prints in gravel. Sampled by distance, so equal at every frame rate.
const STEP = 0.16,
  WET = 0,
  RUBBER = 1,
  PRINT = 2;
export function tyreMarks(scene) {
  const size = 1800,
    place = new Float32Array(size * 12),
    data = new Float32Array(size * 16),
    index = new Uint16Array(size * 6);
  for (let i = 0; i < size; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
  const g = new THREE.BufferGeometry(),
    position = new THREE.BufferAttribute(place, 3).setUsage(THREE.DynamicDrawUsage),
    mark = new THREE.BufferAttribute(data, 4).setUsage(THREE.DynamicDrawUsage);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.setAttribute("position", position);
  g.setAttribute("mark", mark);
  const m = new THREE.ShaderMaterial({
    uniforms: { now: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    // mark: time laid, kind + strength, side of the tyre, metres rolled
    vertexShader: `attribute vec4 mark;uniform float now;varying vec4 vMark;varying float vKind;
    void main(){float kind=floor(mark.y);vKind=kind;vMark=vec4(now-mark.x,mark.y-kind,mark.zw);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec4 vMark;varying float vKind;
    float grain(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
     vec4 h=fract(sin(vec4(0.,1.,57.,58.)+dot(i,vec2(1.,57.)))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
    void main(){
     float age=vMark.x,side=abs(vMark.z),a=vMark.y,n=grain(vec2(vMark.w*23.,vMark.z*2.5+vMark.w*3.));
     // Two ribs with a groove between them, and lugs across.
     float ribs=1.-.55*smoothstep(.16,.02,abs(side-.38)),lug=smoothstep(-.35,.35,sin(vMark.w*150.+sign(vMark.z)*side*3.));
     float tone=.012;
     if(vKind<.5){float dry=age/(9.+20.*a);a*=.42*smoothstep(1.,.72,side+dry*.55+(n-.5)*.7*(.4+dry))*(1.-smoothstep(.55,1.,dry));}
     else if(vKind<1.5)a*=.2*ribs*(.45+.75*n)*smoothstep(1.,.7,side)*(1.-smoothstep(12.,40.,age));
     else{tone=mix(.02,.34,step(.82,side)*.6);a*=.52*mix(.4,1.,lug)*ribs*(.6+.6*n)*smoothstep(1.,.86,side)*(1.-smoothstep(25.,60.,age));}
     if(a<.004)discard;
     gl_FragColor=vec4(vec3(1.,.93,.82)*tone,a);}`,
  });
  m.userData.ground = true;
  const strip = new THREE.Mesh(g, m);
  strip.frustumCulled = false;
  scene.add(strip);
  g.setDrawRange(0, 0);
  const tracks = WHEELS.map((w) => ({ half: w.r > 0.12 ? 0.031 : 0.019, soak: 0, rolled: 0, last: null })),
    at = {};
  let next = 0,
    filled = 0,
    first = -1,
    laid = 0;
  const lay = (t, a, b, kind) => {
    if (first < 0) first = next;
    const now = m.uniforms.now.value;
    place.set([...a.edge, ...b.edge], next * 12);
    let k = next * 16;
    for (const [end, rolled] of [
      [a, t.rolled],
      [b, t.rolled + STEP],
    ])
      for (const side of [-1, 1]) {
        data[k++] = now;
        data[k++] = kind + Math.min(0.98, end.strength);
        data[k++] = side;
        data[k++] = rolled % 40;
      }
    next = (next + 1) % size;
    filled = Math.max(filled, next || size);
    laid++;
  };
  return (s, terrain, dt, surface) => {
    m.uniforms.now.value += dt;
    const speed = Math.hypot(s.vx, s.vz);
    first = -1;
    laid = 0;
    for (let i = 0; i < WHEELS.length; i++) {
      const t = tracks[i];
      if (!s.wheels[i].load || s.state !== "riding" || speed < 0.05) {
        if (!s.wheels[i].load || s.state !== "riding") t.last = null;
        continue;
      }
      const w = s.wheels[i];
      if (w.px === undefined) tyreAt(s, i, at);
      else [at.x, at.z] = [w.px, w.pz];
      const { last } = t,
        dx = last ? at.x - last.x : 0,
        dz = last ? at.z - last.z : 0,
        dist = Math.hypot(dx, dz);
      if (last && dist < STEP) continue;
      const wet = wetUnder(surface, at.x, at.z);
      t.soak = wet > 0.55 ? 1 : t.soak * Math.exp(-dist / 7);
      // How fast this tyre's own rubber is dragged; else the whole chair's drift.
      const drag = w.slipLat !== undefined ? Math.hypot(w.slipLong, w.slipLat) : i < 2 ? s.slip - 0.6 : 0,
        slide = wet < 0.3 && !surface.loose ? Math.min(1, Math.max(0, (drag - 1.8) / 2.8)) : 0;
      const kind = surface.loose > 0.3 ? PRINT : slide > 0.05 ? RUBBER : WET;
      const strength = kind === PRINT ? 0.9 : kind === RUBBER ? slide : wet > 0.55 ? 0 : t.soak * (1 - wet);
      // Across the way the tyre moves, not the way the chair points.
      const sx = dist ? (dz / dist) * t.half : Math.cos(s.yaw) * t.half,
        sz = dist ? (-dx / dist) * t.half : -Math.sin(s.yaw) * t.half,
        spot = (k) => {
          const x = at.x + k * sx,
            z = at.z + k * sz;
          return [x, terrain(x, z) + 0.011, z];
        };
      const here = { x: at.x, z: at.z, kind, strength, edge: [...spot(-1), ...spot(1)] };
      if (last && dist < 1.8 && last.kind === kind && Math.max(strength, last.strength) > 0.04 && Math.abs(here.edge[1] - last.edge[1]) < 0.14) lay(t, last, here, kind);
      t.rolled += dist;
      t.last = here;
    }
    if (!laid) return;
    g.setDrawRange(0, filled * 6);
    for (const attribute of [position, mark]) {
      // Uploading clears the list; after many unseen frames send everything.
      if (attribute.updateRanges.length > 60) attribute.clearUpdateRanges();
      const n = 4 * attribute.itemSize;
      attribute.addUpdateRange(first * n, Math.min(laid, size - first) * n);
      if (first + laid > size) attribute.addUpdateRange(0, (first + laid - size) * n);
      attribute.needsUpdate = true;
    }
  };
}

// The soft shadow under each pedestrian or dog. Near the camera two tighter
// ones follow the animated ankles, fading on the upswing.
export function crowdShadows(scene, obstacles) {
  const actors = obstacles.filter((o) => o.actor),
    patches = blobs(scene, actors.length * 3, -1),
    v = new THREE.Vector3();
  return (p) => {
    patches.begin();
    for (const o of actors) {
      const dist = (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
      if (dist > 10000) continue;
      const len = Math.hypot(o.bx - o.ax, o.bz - o.az),
        near = dist < 490 && len < 0.24 && o.feet.length > 1;
      patches.put(o.x, o.z, o.radius * 3.4, o.radius * 3.7 + len * 1.35, Math.atan2(o.bx - o.ax, o.bz - o.az), near ? 0.4 : 0.58);
      if (!near) continue;
      for (const foot of o.feet) {
        foot.getWorldPosition(v);
        const weight = 1 - Math.min(1, Math.max(0, (v.y - groundHeight(v.x, v.z) - 0.1) * 5));
        // The ankle sits over the heel; the shoe reaches forward of it.
        patches.put(v.x + Math.sin(o.heading) * 0.07, v.z + Math.cos(o.heading) * 0.07, 0.19, 0.38, o.heading, 0.85 * weight);
      }
    }
    patches.end();
  };
}
