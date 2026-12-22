import * as THREE from "./vendor/three.module.js";
import { mergeGeometries } from "./vendor/jsm/utils/BufferGeometryUtils.js";
import { adPanel, adNames, paperMaterial } from "./ads.js";
// The lit posters at the ends of the bus shelters: the same printed sheets as on
// the Morris columns, behind glass, all in one mesh.
const sheets = [];
let turn = 3;
export const poster = {
  // Fits a w by h metre case, facing +z at distance z in the frame of K.
  draw(K, w, h, z) {
    const { geometry, width, height } = adPanel(adNames[turn % adNames.length], w);
    turn += 5;
    const fit = Math.min(1, w / width, h / height);
    sheets.push(geometry.scale(fit, fit, 1).translate(0, 0, z + 0.002).applyMatrix4(K.m));
  },
};
export function hangSheets(scene) {
  if (!sheets.length) return;
  const mesh = new THREE.Mesh(mergeGeometries(sheets), paperMaterial());
  mesh.receiveShadow = true;
  mesh.userData.static = true;
  scene.add(mesh);
  sheets.length = 0;
}
