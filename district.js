import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { groundHeight } from "./terrain.js";
const names = ["Wilson", "Kléber", "Poincaré", "Georges Mandel", "Cimetière de Passy", "Paul Doumer"];
export const stations = map.metro.map(([ref, x, z]) => ({
  x,
  z,
  name: ref + " · " + names[ref - 1],
  exit: [x + 2.35, z, Math.PI / 2],
}));
export function shelter(x, z) {
  return Math.abs(x) > 27.7 && Math.abs(x) < 35.5 && Math.abs(z - (x > 0 ? 35.6 : 35.05)) < 1.9;
}
export function activity(x, z) {
  if ((Math.abs(x) - 26) ** 2 + (z - 68) ** 2 < 25) return { concerts: true, text: "Voir les affiches" };
  const i = stations.findIndex((s) => Math.abs(s.z - z) < 1.25 && Math.abs(s.x - x - 0.88) < 2.78);
  if (i >= 0) {
    const to = stations[(i + 1) % stations.length];
    return { text: "Métro · sortie " + to.name, to };
  }
  if (shelter(x, z))
    return x > 0
      ? { text: "Café · santé et nitro", cafe: true }
      : { text: "Galerie · lancer le chrono", tour: true };
  return null;
}
export const gates = [
  [-11, 35],
  [-9, 60],
  [-27, 75],
  [-32, 112],
  [-20, 146],
  [0, 155],
  [22, 143],
  [29, 114],
  [28, 74],
  [10, 56],
  [8, 24],
  [4, 2],
  [28, -11],
  [46, -19],
  [46, -36],
  [46, -58],
  [24, -79],
  [0, -87],
];
export function timeTrial(scene) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3, 0.065, 10, 64),
    new THREE.MeshBasicMaterial({ color: 0xdcff4b })
  );
  ring.userData.static = true;
  ring.visible = false;
  scene.add(ring);
  let index = 0,
    elapsed = 0;
  return {
    get current() {
      return ring.visible ? gates[index] : null;
    },
    start() {
      index = 0;
      elapsed = 0;
      ring.visible = true;
    },
    cancel() {
      ring.visible = false;
    },
    step(dt, player) {
      if (!ring.visible) return;
      elapsed += dt;
      let [x, z] = gates[index];
      if (Math.hypot(x - player.x, z - player.z) < 3.15) {
        index++;
        if (index === gates.length) {
          ring.visible = false;
          return { time: elapsed, points: Math.max(500, Math.round(6000 - elapsed * 48)) };
        }
        [x, z] = gates[index];
      }
      ring.position.set(x, groundHeight(x, z) + 0.4, z);
      ring.rotation.y = Math.atan2(player.x - x, player.z - z);
      return {
        gate: index + 1,
        total: gates.length,
        time: elapsed,
        distance: Math.round(Math.hypot(player.x - x, player.z - z)),
      };
    },
  };
}
