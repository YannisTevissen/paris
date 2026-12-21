import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { groundHeight } from "./terrain.js";
import { farFacadeTexture } from "./materials.js";

// A lightweight capture scene, independent of the PBR materials which read
// the capture. Use the actual outlines so the reflections open up at the
// parvis and close in between the buildings on Kléber.
export function cityProbe(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const pos = [],
    uv = [],
    colors = [];
  for (const [h, ring, , palace] of map.buildings) {
    const base = palace ? 0 : ring.reduce((y, [x, z]) => y + groundHeight(x, z), 0) / ring.length;
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i],
        [u, v] = ring[(i + 1) % ring.length];
      const width = Math.hypot(u - x, v - z);
      if (width < 0.2) continue;
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        pos.push(x + a * (u - x), base + (b ? h : -3), z + a * (v - z));
        uv.push((a * width) / 13, (b * (h + 3)) / 15);
        const lum = (0.42 + 0.58 * b) * (0.7 + (0.24 * (u - x)) / width);
        colors.push(lum, lum, lum);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const mapTex = farFacadeTexture();
  const wall = new THREE.MeshBasicMaterial({ map: mapTex, vertexColors: true, side: THREE.DoubleSide });
  const night = { value: 0 };
  wall.onBeforeCompile = (shader) => {
    shader.uniforms.streetNight = night;
    shader.fragmentShader =
      "uniform float streetNight;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
      vec2 cell=floor(vMapUv*4.);
      float intensity=step(.68,fract(sin(dot(cell,vec2(12.33,79.8)))*425.7));
      vec2 p=abs(fract(vMapUv*4.)-.5);
      diffuseColor.rgb+=vec3(1.,.52,.23)*streetNight*intensity*step(p.x,.17)*step(p.y,.3);`
      );
  };
  root.add(new THREE.Mesh(geo, wall));
  const road = new THREE.MeshBasicMaterial();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(750, 750), road);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const leaf = new THREE.MeshBasicMaterial();
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3.8, 0), leaf, map.trees.length);
  const m = new THREE.Matrix4();
  map.trees.forEach(([x, z], i) => trees.setMatrixAt(i, m.makeTranslation(x, groundHeight(x, z) + 8, z)));
  root.add(trees);
  const anchor = new THREE.Vector3(0, 1.9, 26);
  return {
    anchor,
    set(at, day, afterDark) {
      anchor.copy(at);
      root.position.copy(anchor).negate();
      floor.position.y = groundHeight(anchor.x, anchor.z) - anchor.y - 0.12;
      night.value = afterDark;
      wall.color.setRGB(0.16 + day * 1.04, 0.18 + day, 0.24 + day * 0.92);
      road.color.setRGB(0.018 + 0.21 * day, 0.023 + 0.197 * day, 0.036 + 0.181 * day);
      leaf.color.setRGB(0.009 + 0.062 * day, 0.018 + 0.095 * day, 0.022 + 0.043 * day);
    },
  };
}

// Precompute broad sky occlusion from building footprints and tree crowns.
// Fine creases at feet and wheels are resolved separately in screen space.
export function bakeOcclusion(uniform, obstacles) {
  const n = 1536,
    k = n / 672;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, n, n);
  ctx.translate(n / 2, n / 2);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  const walls = new Path2D();
  for (const [, ring] of map.buildings) {
    walls.moveTo(...ring[0]);
    for (const pt of ring) walls.lineTo(...pt);
    walls.closePath();
  }
  for (const [width, alpha] of [
    [20, 0.045],
    [13, 0.05],
    [8, 0.075],
    [5, 0.09],
    [3, 0.12],
    [1.5, 0.23],
  ]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = "rgba(0,0,0," + alpha + ")";
    ctx.stroke(walls);
  }
  function shade(x, z, r, a) {
    const grad = ctx.createRadialGradient(x, z, 0, x, z, r);
    grad.addColorStop(0, "rgba(0,0,0," + a + ")");
    grad.addColorStop(0.5, "rgba(0,0,0," + a * 0.36 + ")");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
  }
  for (const [x, z] of map.trees) {
    shade(x, z, 6, 0.29);
    shade(x, z, 1.2, 0.53);
  }
  for (const o of obstacles) {
    if (o.actor || o.loose || o.label === "Platane" || o.label === "Car impact") continue;
    if (o.ax !== undefined) {
      if (o.label === "Façade" || o.label === "Palais de Chaillot") continue;
      for (const w of [2.4, 1.4, 0.75]) {
        ctx.lineWidth = w;
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(0,0,0,.135)";
        ctx.beginPath();
        ctx.moveTo(o.ax, o.az);
        ctx.lineTo(o.bx, o.bz);
        ctx.stroke();
      }
    } else if (o.w < 8 && o.d < 8) shade(o.x, o.z, Math.max(o.w, o.d) * 0.87 + 1, 0.53);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  uniform.value = tex;
}
