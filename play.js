import { actor } from "./actors.js";
import { projectBody } from "./contacts.js";
import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";
import { makeDog } from "./dogs.js";
export { makeDog };
// Children playing football in the square with a dog chasing the ball (see dogs.js). Kids and dog dodge the chair.

// --- Kids playing football ---------------------------------------------------------------------
const AREA = { x: 6, z: 141, r: 6.5 };
export function buildPlay(scene, crew, obstacles = []) {
  const scenery = obstacles.filter((o) => !o.actor),
    kids = [],
    ball = { x: AREA.x, z: AREA.z, vx: 2, vz: 1 };
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 20, 14),
    new THREE.MeshStandardMaterial({
      map: (() => {
        const c = document.createElement("canvas");
        c.width = 128;
        c.height = 64;
        const g = c.getContext("2d");
        g.fillStyle = "#f4f4f0";
        g.fillRect(0, 0, 128, 64);
        g.fillStyle = "#1c1c1c";
        for (let i = 0; i < 9; i++) {
          g.beginPath();
          g.arc((i * 37) % 128, (i * 23) % 64, 7, 0, Math.PI * 2);
          g.fill();
        }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })(),
      roughness: 0.5,
    })
  );
  ballMesh.castShadow = true;
  ballMesh.userData.static = true;
  scene.add(ballMesh);
  for (let i = 0; crew && i < 4; i++) {
    const a = (i / 4) * Math.PI * 2,
      k = crew.recruit({ child: true, neck: i ? "none" : "scarf", coat: i % 2 ? "puffer" : "parka" });
    Object.assign(k, { x: AREA.x + Math.cos(a) * 3, z: AREA.z + Math.sin(a) * 3, lazy: Math.random(), cool: 0, pocket: false });
    k.look.target = ballMesh.position;
    kids.push(k);
  }
  const dog = makeDog(0);
  scene.add(dog.root);
  const dg = { x: AREA.x + 2, z: AREA.z, yaw: 0, v: 0 };
  for (const k of kids) k.contact = actor(k, obstacles, "child", k.size / 0.79);
  dg.body = dog.root;
  dg.contact = actor(dg, obstacles, "dog", dog.k);
  return (dt, player) => {
    if (!dt) return;
    const pd = Math.hypot(ball.x - player.x, ball.z - player.z);
    // The chair can boot the ball too.
    if (pd < 0.7) {
      const nx = (ball.x - player.x) / (pd || 1),
        nz = (ball.z - player.z) / (pd || 1);
      ball.vx += nx * 6;
      ball.vz += nz * 6;
    }
    ball.x += ball.vx * dt;
    ball.z += ball.vz * dt;
    ball.vx *= Math.exp(-dt * 0.9);
    ball.vz *= Math.exp(-dt * 0.9);
    projectBody(ball, 0.11, 0, 0, scenery);
    const bd = Math.hypot(ball.x - AREA.x, ball.z - AREA.z);
    if (bd > AREA.r + 3) {
      const nx = (ball.x - AREA.x) / bd,
        nz = (ball.z - AREA.z) / bd,
        vn = ball.vx * nx + ball.vz * nz;
      if (vn > 0) {
        ball.vx -= 2 * vn * nx;
        ball.vz -= 2 * vn * nz;
      }
    }
    const sp = Math.hypot(ball.vx, ball.vz);
    ballMesh.position.set(ball.x, groundHeight(ball.x, ball.z) + 0.11, ball.z);
    ballMesh.rotation.x += (ball.vz * dt) / 0.11;
    ballMesh.rotation.z -= (ball.vx * dt) / 0.11;
    // Nearest kid chases the ball, the others drift into space; a kick sends it to a team-mate.
    let chaser = null,
      best = 1e9;
    for (const k of kids) {
      if (k.contact.phase !== "up") continue;
      const d = Math.hypot(k.x - ball.x, k.z - ball.z) + k.lazy;
      if (d < best) {
        best = d;
        chaser = k;
      }
    }
    for (const k of kids) {
      if (k.contact.update(dt)) continue;
      let tx, tz;
      if (k === chaser) {
        tx = ball.x;
        tz = ball.z;
      } else {
        const a = Math.atan2(k.z - AREA.z, k.x - AREA.x) + 0.3 * dt;
        tx = AREA.x + Math.cos(a) * 4;
        tz = AREA.z + Math.sin(a) * 4;
      }
      const cd = Math.hypot(k.x - player.x, k.z - player.z);
      if (cd > 0.001 && cd < 3) {
        tx = k.x + ((k.x - player.x) / cd) * 3;
        tz = k.z + ((k.z - player.z) / cd) * 3;
      } // dodge the chair
      const dx = tx - k.x,
        dz = tz - k.z,
        d = Math.hypot(dx, dz),
        want = d > 0.4 ? Math.min(k === chaser || cd < 3 ? 3.4 : 1.6, d * 1.5) : 0;
      k.v += (want - k.v) * (1 - Math.exp(-dt * 4));
      if (d > 0.05) {
        const yaw = Math.atan2(dx, dz);
        k.yaw += Math.atan2(Math.sin(yaw - k.yaw), Math.cos(yaw - k.yaw)) * (1 - Math.exp(-dt * 8));
      }
      k.x += Math.sin(k.yaw) * k.v * dt;
      k.z += Math.cos(k.yaw) * k.v * dt;
      k.cool -= dt;
      if (k === chaser && Math.hypot(k.x - ball.x, k.z - ball.z) < 0.45 && k.cool < 0) {
        const mate = kids[(kids.indexOf(k) + 1 + Math.floor(Math.random() * 3)) % kids.length];
        const ex = mate.x - ball.x,
          ez = mate.z - ball.z,
          e = Math.hypot(ex, ez) || 1;
        const pow = 3 + Math.random() * 3.5;
        ball.vx = (ex / e) * pow + (Math.random() - 0.5);
        ball.vz = (ez / e) * pow + (Math.random() - 0.5);
        k.cool = 0.8;
      }
      k.contact.sync();
      // A swing of the foot through the ball; crew.js does the running.
      k.lean = k.cool > 0.55 ? -0.12 : 0;
      k.body.position.set(k.x, groundHeight(k.x, k.z), k.z);
      k.body.quaternion.set(0, Math.sin(k.yaw / 2), 0, Math.cos(k.yaw / 2));
    }
    // The dog bounds after the ball too.
    if (dg.contact.update(dt)) dog.update(dt, 0, "down");
    else {
      const dx = ball.x - dg.x,
        dz = ball.z - dg.z,
        d = Math.hypot(dx, dz);
      const cd = Math.hypot(dg.x - player.x, dg.z - player.z);
      let want = d > 0.8 ? Math.min(5, d * 2) : 0,
        yaw = Math.atan2(dx, dz);
      if (cd < 2.5) {
        yaw = Math.atan2(dg.x - player.x, dg.z - player.z);
        want = 5;
      }
      dg.v += (want - dg.v) * (1 - Math.exp(-dt * 5));
      dg.yaw += Math.atan2(Math.sin(yaw - dg.yaw), Math.cos(yaw - dg.yaw)) * (1 - Math.exp(-dt * 7));
      dg.x += Math.sin(dg.yaw) * dg.v * dt;
      dg.z += Math.cos(dg.yaw) * dg.v * dt;
      dg.contact.sync();
      dog.root.position.set(dg.x, groundHeight(dg.x, dg.z), dg.z);
      dog.root.rotation.y = dg.yaw;
      dog.update(dt, dg.v, dg.v < 0.3 ? "sit" : "play", player);
    }
  };
}
