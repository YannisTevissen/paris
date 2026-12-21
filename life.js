import * as THREE from "./vendor/three.module.js";
import { clone as cloneSkinned } from "./vendor/jsm/utils/SkeletonUtils.js";
import { groundHeight } from "./terrain.js";
import { actor } from "./actors.js";
import { map } from "./geodata.js";
import { makeDog } from "./play.js";
// Ambient life, all instanced so the whole crowd costs a handful of draw calls:
// pigeons that peck and take off when the chair comes close, plane leaves drifting down from
// nearby trees, and pedestrians walking the outer pavements or stopping to look at the tower.
let seed = 31337;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const M4 = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler(),
  V = new THREE.Vector3(),
  S = new THREE.Vector3(1, 1, 1);
// userData.static keeps batchStatic from flattening these into the city mesh.
function instanced(geo, mat, count) {
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  m.userData.static = true;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}
// Geometry hanging down from a joint at the origin, length L, tapered radii.
function hang(L, r0, r1, seg = 10) {
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.translate(0, -L / 2, 0);
  return g;
}

function pigeons(scene) {
  const N = 34,
    body = new THREE.SphereGeometry(0.11, 12, 8);
  body.scale(1, 0.85, 1.6);
  const headG = new THREE.SphereGeometry(0.055, 10, 8),
    wingG = new THREE.BufferGeometry();
  wingG.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [0, 0, 0.1, 0.32, 0, 0.02, 0.26, 0, -0.14, 0, 0, -0.12, 0, 0, 0.1, 0.26, 0, -0.14],
      3
    )
  );
  wingG.setIndex([0, 1, 2, 0, 2, 3]);
  wingG.computeVertexNormals();
  const grey = new THREE.MeshStandardMaterial({ color: "#7f8690", roughness: 0.85 }),
    dark = new THREE.MeshStandardMaterial({ color: "#4c5560", roughness: 0.6, metalness: 0.2 }),
    wingM = new THREE.MeshStandardMaterial({ color: "#717983", roughness: 0.85, side: THREE.DoubleSide });
  const B = instanced(body, grey, N),
    H = instanced(headG, dark, N),
    WL = instanced(wingG, wingM, N),
    WR = instanced(wingG, wingM, N);
  scene.add(B, H, WL, WR);
  const flocks = [
    [-12, 12],
    [40, -6],
    [-8, 46],
    [10, -62],
    [-6, -89],
    [18, 135],
  ];
  const birds = Array.from({ length: N }, (_, i) => {
    const f = flocks[i % flocks.length];
    return {
      x: f[0] + (rand() - 0.5) * 6,
      y: 0,
      z: f[1] + (rand() - 0.5) * 6,
      h: rand() * 7,
      vx: 0,
      vy: 0,
      vz: 0,
      state: "ground",
      t: rand() * 5,
      peck: rand() * 6,
      home: f,
    };
  });
  return (dt, player, speed, now) => {
    for (let i = 0; i < N; i++) {
      const b = birds[i];
      const dx = b.x - player.x,
        dz = b.z - player.z,
        d = Math.hypot(dx, dz);
      if (b.state === "ground") {
        b.t -= dt;
        if (d < 6.5 && speed > 0.8) {
          b.state = "fly";
          b.vx = (dx / (d || 1)) * 4 + (rand() - 0.5) * 2;
          b.vz = (dz / (d || 1)) * 4 + (rand() - 0.5) * 2;
          b.vy = 4 + rand() * 2;
          b.t = 2.5 + rand() * 2;
        } else if (b.t < 0) {
          b.h += (rand() - 0.5) * 2;
          b.t = 0.6 + rand() * 2.5;
        } else {
          const step = b.t % 1.2 < 0.6 ? 0.35 * dt : 0;
          b.x += Math.sin(b.h) * step;
          b.z += Math.cos(b.h) * step;
        }
      } else if (b.state === "fly") {
        b.t -= dt;
        b.vy -= (b.y > 9 ? 3 : 0) * dt;
        b.x += b.vx * dt;
        b.y = Math.max(0, b.y + b.vy * dt);
        b.z += b.vz * dt;
        b.h = Math.atan2(b.vx, b.vz);
        if (b.t < 0) {
          b.state = "glide";
          const f = flocks[Math.floor(rand() * flocks.length)];
          b.home = f;
          b.tx = f[0] + (rand() - 0.5) * 6;
          b.tz = f[1] + (rand() - 0.5) * 6;
        }
      } else {
        const tx = b.tx - b.x,
          tz = b.tz - b.z,
          td = Math.hypot(tx, tz);
        const sp = Math.min(6, td * 1.2 + 1.5);
        b.vx += ((tx / td) * sp - b.vx) * dt * 2;
        b.vz += ((tz / td) * sp - b.vz) * dt * 2;
        b.vy = (Math.min(6, td * 0.4) - b.y) * 1.2;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y = Math.max(0, b.y + b.vy * dt);
        b.h = Math.atan2(b.vx, b.vz);
        if (td < 0.4 && b.y < 0.05) {
          b.state = "ground";
          b.y = 0;
          b.t = 1;
        }
      }
      const flying = b.state !== "ground",
        flap = flying ? Math.sin(now * (b.state === "fly" ? 24 : 10) + i) * 0.9 : 0.05,
        peck = !flying && (b.peck + now) % 2.4 < 0.25 ? 0.06 : 0;
      Q.setFromEuler(E.set(flying ? -0.2 : 0, b.h, 0));
      V.set(b.x, b.y + 0.12 + groundHeight(b.x, b.z), b.z);
      M4.compose(V, Q, S);
      B.setMatrixAt(i, M4);
      const hp = new THREE.Vector3(0, 0.09 - peck, 0.15 + peck * 0.5).applyQuaternion(Q).add(V);
      M4.compose(hp, Q, S);
      H.setMatrixAt(i, M4);
      // Folded wings lie along the flanks; in flight they open and beat.
      for (const [W, s] of [
        [WL, 1],
        [WR, -1],
      ]) {
        const q = Q.clone().multiply(
          new THREE.Quaternion().setFromEuler(E.set(0, flying ? 0 : s * 0.35, s * (flying ? flap : -0.45)))
        );
        M4.compose(
          new THREE.Vector3(s * (flying ? 0.06 : 0.07), flying ? 0.04 : 0.05, flying ? 0 : -0.04)
            .applyQuaternion(Q)
            .add(V),
          q,
          new THREE.Vector3(s * (flying ? 1 : 0.42), 1, flying ? 1 : 1.1)
        );
        W.setMatrixAt(i, M4);
      }
    }
    for (const m of [B, H, WL, WR]) m.instanceMatrix.needsUpdate = true;
  };
}

function leaves(scene, trees) {
  const N = 170,
    c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2,
      r = k % 2 ? 13 : 30;
    g.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r);
  }
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshStandardMaterial({
    alphaMap: tex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  mat.userData.ground = false;
  const mesh = instanced(new THREE.PlaneGeometry(0.16, 0.16), mat, N);
  mesh.castShadow = false;
  scene.add(mesh);
  const palette = ["#c98a2f", "#a8662a", "#d6a743", "#8a5a2b", "#b5823a", "#9a8a3a"].map((h) => new THREE.Color(h));
  const leaf = Array.from({ length: N }, (_, i) => ({
    x: 0,
    y: -1,
    z: 0,
    vy: 0,
    phase: rand() * 7,
    spin: rand() * 3,
    rest: rand() * 8,
    rx: 0,
    rz: 0,
  }));
  leaf.forEach((l, i) => mesh.setColorAt(i, palette[i % palette.length]));
  const spawn = (l, player) => {
    let best = null;
    for (let k = 0; k < 6; k++) {
      const t = trees[Math.floor(rand() * trees.length)];
      if (!best || Math.hypot(t.x - player.x, t.z - player.z) < Math.hypot(best.x - player.x, best.z - player.z))
        best = t;
    }
    l.x = best.x + (rand() - 0.5) * 5;
    l.z = best.z + (rand() - 0.5) * 5;
    l.y = 5.5 + rand() * 4.5;
    l.vy = 0.7 + rand() * 0.6;
    l.rest = 4 + rand() * 8;
  };
  return (dt, player, now) => {
    for (let i = 0; i < N; i++) {
      const l = leaf[i];
      if (l.y > 0) {
        l.y -= l.vy * dt;
        l.x += Math.sin(now * 1.3 + l.phase) * 0.55 * dt + 0.15 * dt;
        l.z += Math.cos(now * 0.9 + l.phase) * 0.35 * dt;
        l.rx = Math.sin(now * 2.2 + l.phase) * 1.2;
        l.rz = now * l.spin;
        if (l.y <= 0) {
          l.y = 0;
          l.rx = -Math.PI / 2;
        }
      } else {
        l.rest -= dt;
        if (l.rest < 0) spawn(l, player);
      }
      M4.compose(
        V.set(l.x, l.y + 0.01 + groundHeight(l.x, l.z), l.z),
        Q.setFromEuler(E.set(l.y > 0 ? l.rx : -Math.PI / 2, l.phase, l.y > 0 ? l.rz : 0)),
        S
      );
      mesh.setMatrixAt(i, M4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}

const BENCHES = map.benches
  .filter(([x, z]) => Math.abs(x) < 20 && z < 150)
  .map(([x, z]) => ({ x, z, yaw: Math.atan2(-x, 116 - z) }));
const GROUPS = [
  [-14, 18, 3],
  [14, 12, 2],
  [-7, 6, 1],
  [9, -14, 2],
  [-8, 40, 1],
  [12, -53, 3],
  [9, 31, 2],
  [-15, -27, 2],
  [40, -12, 3],
  [13, 56, 2],
  [-54, 73, 1],
  [17, 115, 2],
  [-8, -14, 1],
].map(([x, z, n]) => ({ x, z, n, clip: n === 1 ? "phone" : "talk" }));
function crowd(scene, obstacles, models, clips) {
  const routes = [];
  for (const z of [70.5, 74]) routes.push({ axis: "x", c: z, a0: -65, a1: 65 });
  for (const z of [-8, -17]) routes.push({ axis: "x", c: z, a0: -56, a1: 56 });
  for (const z of [-64, -82]) routes.push({ axis: "x", c: z, a0: -38, a1: 38 });
  for (const x of [-14, 14, -10, 11]) routes.push({ axis: "z", c: x, a0: 3, a1: 73 });
  for (const x of [-21, 21]) routes.push({ axis: "z", c: x, a0: 113, a1: 150 });
  for (const x of [-44, 44]) routes.push({ axis: "z", c: x, a0: -94, a1: -7 });
  routes.push({ axis: "x", c: 44, a0: -15, a1: 16 }, { axis: "x", c: 151, a0: -20, a1: 20 });
  const Y = new THREE.Vector3(0, 1, 0),
    qw = new THREE.Quaternion(),
    qp = new THREE.Quaternion(),
    tmp = new THREE.Vector3(),
    qwTmp = new THREE.Vector3();
  let mi = 0;
  const people = [];
  const spawn = (kind, opts) => {
    const g = models[mi++ % models.length],
      sex = g.userData.sex || "m",
      C = clips[sex] || {};
    const body = cloneSkinned(g.scene);
    // Keep the head textures intact. Tint only the fabric in the body atlas,
    // preserving warm skin tones (hands and bare arms) and deep shoe leather.
    const dye = new THREE.Color(
      ["#95abc2", "#b7a18d", "#718486", "#d4b8ab", "#889b80", "#8c7990", "#bb837b", "#868c9d", "#c3c4c6"][mi % 9]
    );
    body.traverse((o) => {
      o.userData.static = true;
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
        if (/_body$/.test(o.material.name)) {
          const mat = (o.material = o.material.clone());
          mat.roughness = 0.91;
          mat.metalness = 0;
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.fabricDye = { value: dye };
            shader.fragmentShader =
              "uniform vec3 fabricDye;\n" +
              shader.fragmentShader.replace(
                "#include <map_fragment>",
                `#include <map_fragment>
              vec3 src=diffuseColor.rgb;
              float skin=smoothstep(.04,.14,src.r-src.b)*step(src.b,src.g)*step(src.g,src.r);
              float lum=dot(src,vec3(.2126,.7152,.0722));
              float weight=(1.-skin)*smoothstep(.012,.065,lum);
              diffuseColor.rgb=mix(src,(src*.58+lum*fabricDye*1.01),weight);
            `
              );
          };
        }
      }
    });
    scene.add(body);
    const k = 0.94 + rand() * 0.12;
    body.scale.setScalar(k);
    const mixer = new THREE.AnimationMixer(body),
      acts = {};
    if (g.animations[0]) {
      acts.walk = mixer.clipAction(g.animations[0]);
    }
    for (const [n, c] of Object.entries(C)) acts[n] = mixer.clipAction(c);
    let head = null,
      hand = null;
    body.traverse((o) => {
      if (!head && o.isBone && /Head$/.test(o.name)) head = o;
      if (!hand && o.isBone && /R_Hand$|R Hand$/.test(o.name)) hand = o;
    });
    const p = {
      kind,
      body,
      mixer,
      acts,
      head,
      hand,
      cur: null,
      yaw: 0,
      x: 0,
      z: 0,
      v: 0,
      state: "walk",
      t: 0,
      tilt: 0,
      spin: 0,
      fx: 0,
      fz: 0,
      slide: 0,
      look: 0,
      pace: (g.userData.pace || 1.2) * k,
      ...opts,
    };
    people.push(p);
    return p;
  };
  const play = (p, name, fade = 0.5) => {
    const a = p.acts[name] || p.acts.walk;
    if (!a || p.cur === a) return;
    a.reset();
    a.time = rand() * a.getClip().duration;
    a.timeScale = name === "walk" ? 1 : 0.87 + rand() * 0.24;
    a.play();
    if (p.cur) p.cur.crossFadeTo(a, fade, false);
    p.cur = a;
  };
  for (let i = 0; i < 52; i++) {
    const r = routes[i % routes.length],
      u = r.a0 + rand() * (r.a1 - r.a0),
      off = (rand() - 0.5) * 0.3,
      dir = rand() < 0.5 ? -1 : 1;
    const p = spawn("walker", {
      r,
      u,
      off,
      dir,
      speed: (r.c < -85 ? 0.8 : 1.15) + rand() * 0.3,
      nextPause: 6 + rand() * 30,
    });
    p.x = r.axis === "x" ? u : r.c + off;
    p.z = r.axis === "x" ? r.c + off : u;
    p.yaw = r.axis === "x" ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
    play(p, "walk", 0);
    // Some walkers have a dog on a leash.
    if ([3, 11, 19, 27, 40].includes(i)) {
      p.dog = makeDog(i + 1);
      scene.add(p.dog.root);
      p.dg = { x: p.x, z: p.z, yaw: p.yaw, v: 0 };
      p.leash = new THREE.Line(
        new THREE.BufferGeometry().setAttribute(
          "position",
          new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3)
        ),
        new THREE.LineBasicMaterial({ color: "#1b1b1b" })
      );
      p.leash.frustumCulled = false;
      p.leash.userData.static = true;
      scene.add(p.leash);
    }
  }
  for (const G of GROUPS)
    for (let i = 0; i < G.n; i++) {
      const a = (i / G.n) * Math.PI * 2 + rand() * 0.4,
        rad = G.n > 1 ? 0.75 : 0;
      const p = spawn("stand", { state: "idle", idle: G.clip });
      p.x = G.x + Math.cos(a) * rad;
      p.z = G.z + Math.sin(a) * rad;
      p.yaw = G.n > 1 ? Math.atan2(G.x - p.x, G.z - p.z) : rand() * 6.28;
      play(p, G.clip, 0);
    }
  for (const [i, b] of BENCHES.entries()) {
    if (i % 3 === 1) continue;
    const p = spawn("sit", { state: "idle", idle: "sit" });
    p.yaw = b.yaw;
    p.x = b.x + Math.sin(b.yaw) * -0.12 + (i % 2 ? 0.4 : -0.4) * Math.cos(b.yaw);
    p.z = b.z + Math.cos(b.yaw) * -0.12 - (i % 2 ? 0.4 : -0.4) * Math.sin(b.yaw);
    play(p, "sit", 0);
  }
  for (const p of people) {
    p.contact = actor(p, obstacles, "adult", p.body.scale.x);
    if (p.dog) {
      p.dg.body = p.dog.root;
      p.dg.x += 0.72;
      p.dg.contact = actor(p.dg, obstacles, "dog", p.dog.k);
    }
  }
  return (dt, player) => {
    for (const p of people) {
      const dx = p.x - player.x,
        dz = p.z - player.z,
        d = Math.hypot(dx, dz);
      p.d = d;
      const dogDown = p.dg?.contact.update(dt);
      if (p.leash) p.leash.visible = !dogDown && p.contact.phase === "up";
      if (p.contact.update(dt)) continue;
      if (p.state === "walk") {
        const near = d < 2.2;
        // Step aside for someone coming the other way on the same line.
        let side = 0;
        for (const o of people)
          if (o !== p && o.state === "walk" && o.r === p.r && o.dir !== p.dir && Math.abs(o.u - p.u) < 3)
            side = p.dir * 0.45;
        p.v += ((near || dogDown ? 0 : p.speed) - p.v) * (1 - Math.exp(-dt * 4));
        p.u += p.dir * p.v * dt;
        p.nextPause -= dt;
        if (p.u > p.r.a1 || p.u < p.r.a0) {
          p.u = Math.max(p.r.a0, Math.min(p.r.a1, p.u));
          p.dir *= -1;
          p.state = "turn";
          p.t = 0;
        } else if (p.nextPause < 0 && !near) {
          p.state = "pause";
          p.t = 4 + rand() * 6;
          play(p, rand() < 0.5 ? "look" : "phone");
        }
        const off = p.off + side,
          tx = p.r.axis === "x" ? p.u : p.r.c + off,
          tz = p.r.axis === "x" ? p.r.c + off : p.u;
        p.x += (tx - p.x) * (1 - Math.exp(-dt * 3));
        p.z += (tz - p.z) * (1 - Math.exp(-dt * 3));
        const want = p.r.axis === "x" ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : p.dir > 0 ? 0 : Math.PI;
        p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * (1 - Math.exp(-dt * 6));
        if (p.cur) p.cur.timeScale = p.v / p.pace;
      } else if (p.state === "turn") {
        p.v *= Math.exp(-dt * 6);
        const want = p.r.axis === "x" ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : p.dir > 0 ? 0 : Math.PI,
          dy = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
        p.yaw += dy * (1 - Math.exp(-dt * 3.5));
        if (p.cur) p.cur.timeScale = 0.6;
        if (Math.abs(dy) < 0.05) {
          p.state = "walk";
        }
      } else if (p.state === "pause") {
        p.v = 0;
        p.t -= dt;
        if (p.t < 0) {
          p.state = "walk";
          p.nextPause = 15 + rand() * 35;
          play(p, "walk");
          p.cur.timeScale = 0;
        }
      }
      if (p.state === "walk" || p.state === "pause" || p.state === "idle" || p.state === "turn") {
        p.contact.sync(d < 44 && p.kind !== "sit");
        p.body.position.set(p.x, groundHeight(p.x, p.z), p.z);
        p.body.quaternion.setFromAxisAngle(Y, p.yaw);
        if (p.dog && !dogDown) {
          // The dog trots at heel on the right, sniffs when its owner stops, and shies away from the chair.
          const rx = Math.cos(p.yaw),
            rz = -Math.sin(p.yaw),
            fx = Math.sin(p.yaw),
            fz = Math.cos(p.yaw);
          let tx = p.x - rx * 0.75 + fx * 0.45,
            tz = p.z - rz * 0.75 + fz * 0.45;
          const cd = Math.hypot(p.dg.x - player.x, p.dg.z - player.z);
          if (cd > 0.001 && cd < 2.2) {
            tx = p.dg.x + (p.dg.x - player.x) / cd;
            tz = p.dg.z + (p.dg.z - player.z) / cd;
          }
          const dx = tx - p.dg.x,
            dz = tz - p.dg.z,
            dd = Math.hypot(dx, dz);
          const want = dd > 0.15 ? Math.min(4, dd * 3) : 0;
          p.dg.v += (want - p.dg.v) * (1 - Math.exp(-dt * 6));
          const yaw = dd > 0.15 ? Math.atan2(dx, dz) : p.yaw;
          p.dg.yaw += Math.atan2(Math.sin(yaw - p.dg.yaw), Math.cos(yaw - p.dg.yaw)) * (1 - Math.exp(-dt * 6));
          p.dg.x += Math.sin(p.dg.yaw) * p.dg.v * dt;
          p.dg.z += Math.cos(p.dg.yaw) * p.dg.v * dt;
          p.dg.contact.sync(d < 45);
          p.dog.root.position.set(p.dg.x, groundHeight(p.dg.x, p.dg.z), p.dg.z);
          p.dog.root.rotation.y = p.dg.yaw;
          p.dog.update(dt, p.dg.v, p.state === "pause" ? "sniff" : p.dg.v < 0.15 ? "sit" : "walk");
          if (p.hand && d < 90) {
            p.body.updateMatrixWorld(true);
            const h = p.hand.getWorldPosition(tmp);
            p.dog.neck.getWorldPosition(qwTmp);
            const a = p.leash.geometry.attributes.position;
            a.setXYZ(0, h.x, h.y, h.z);
            a.setXYZ(1, qwTmp.x, qwTmp.y, qwTmp.z);
            a.needsUpdate = true;
          }
        }
        p.elapsed = (p.elapsed ?? 0) + dt;
        if (d < 46 || !p.sampled || p.elapsed > (d < 100 ? 0.06 : 0.18)) {
          p.mixer.update(p.elapsed);
          p.elapsed = 0;
          p.sampled = true;
          // Glance at the chair when it is close: head turns toward it within a natural range.
          const target =
            d < 7
              ? Math.max(
                  -1,
                  Math.min(
                    1,
                    Math.atan2(
                      Math.sin(Math.atan2(player.x - p.x, player.z - p.z) - p.yaw),
                      Math.cos(Math.atan2(player.x - p.x, player.z - p.z) - p.yaw)
                    )
                  )
                )
              : 0;
          p.look += (target - p.look) * (1 - Math.exp(-dt * 4));
          if (p.head && Math.abs(p.look) > 0.01) {
            qw.setFromAxisAngle(Y, p.look * 0.85);
            p.head.parent.getWorldQuaternion(qp);
            const qd = qp.clone().invert().multiply(qw).multiply(qp);
            p.head.quaternion.premultiply(qd);
          }
        }
        continue;
      }
    }
  };
}

export function createLife(scene, obstacles, trees, water, walkers = [], clips = {}) {
  const updPigeons = pigeons(scene),
    updLeaves = leaves(scene, trees),
    updPeople = walkers.length ? crowd(scene, obstacles, walkers, clips) : () => [];
  const update = (dt, player, speed) => {
    const now = performance.now() * 0.001;
    updPigeons(dt, player, speed, now);
    updLeaves(dt, player, now);
    const events = updPeople(dt, player, speed) || [];
    if (water && water.normalMap) {
      water.normalMap.offset.x = now * 0.012;
      water.normalMap.offset.y = now * 0.007;
    }
    return events;
  };
  update.setWater = (w) => {
    water = w;
  };
  return update;
}
