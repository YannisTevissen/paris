import * as THREE from "./vendor/three.module.js";
import { reflectionUniforms } from "./materials.js";
import { grade, groundHeight, poolGrade } from "./terrain.js";
import { mirror } from "./water.js";
const POOL = -12.86 + poolGrade;
import { ponds, pondArea } from "./pavement.js";
// Puddles mirror the city about the plane of the one that matters most on screen. A mirrored camera
// renders the scene at reduced resolution with an oblique near plane, and the ground shader samples
// it. The picture is only redrawn as often as anybody could notice, and not at all on dry ground.
const REACH = 70,
  FAINT = 0.0005,
  CLEAR = 0.006,
  WIDER = 1.05;
// The four corners of the long basin.
const BASIN = [-31, 31].flatMap((x) => [-96, -219].map((z) => [x, z]));
export class GroundReflection {
  constructor(renderer, scene, camera, scale = 0.5) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.scale = scale;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 });
    this.target.texture.generateMipmaps = true;
    this.target.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.mirror = new THREE.PerspectiveCamera();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.plane = new THREE.Plane();
    this.clip = new THREE.Vector4();
    this.q = new THREE.Vector4();
    this.view = new THREE.Vector3();
    this.target3 = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.rot = new THREE.Matrix4();
    this.cam = new THREE.Vector3();
    reflectionUniforms.tReflect.value = this.target.texture;
    this.hidden = [];
    this.minor = [];
    this.enabled = true;
    this.strength = 0;
    this.sinceLook = this.sinceDraw = 1e9;
    this.drawnFrom = new THREE.Vector3(1e9, 0, 0);
    this.before = new THREE.Vector3(1e9, 0, 0);
    this.forward = new THREE.Vector3();
    this.drawnTo = new THREE.Vector3();
  }
  // Weigh every block of standing water in front of the eye by the share of
  // the picture it covers and by how much light it sends back at that angle.
  search() {
    const { x, y, z } = this.cam,
      f = this.forward;
    let total = 0,
      best = null,
      most = 0;
    for (const p of ponds) {
      const dx = p.x - x,
        dz = p.z - z,
        d2 = dx * dx + dz * dz;
      if (d2 > REACH * REACH || dx * f.x + dz * f.z < -7) continue;
      p.y ??= groundHeight(p.x, p.z);
      const area = y > p.y + 0.06 && pondArea(p);
      if (!area) continue;
      const far = Math.max(9, d2 + (y - p.y) ** 2),
        sin = (y - p.y) / Math.sqrt(far),
        seen = ((area * sin) / far) * (0.03 + (1 - Math.min(1, sin)) ** 4.4);
      total += seen;
      const claim = seen * (p === this.pond ? 1.7 : 1);
      if (claim > most) {
        most = claim;
        best = p;
      }
    }
    this.seen = total;
    return best;
  }
  // Things too small to read in a blurred, broken reflection.
  sort() {
    this.minor.length = 0;
    const { x, y, z } = this.cam,
      sphere = (this.sphere ??= new THREE.Sphere());
    this.scene.traverseVisible((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine) return;
      const g = o.geometry;
      if (o.name === "real-paris" || o.material?.userData?.ground) return this.minor.push(o);
      if (o.frustumCulled === false && !o.isSkinnedMesh) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const whole = o.isInstancedMesh ? (o.boundingSphere ?? (o.computeBoundingSphere(), o.boundingSphere)) : g.boundingSphere;
      sphere.copy(whole).applyMatrix4(o.matrixWorld);
      const size = o.isInstancedMesh ? g.boundingSphere.radius : sphere.radius,
        gap = Math.max(1, Math.hypot(sphere.center.x - x, sphere.center.y - y, sphere.center.z - z) - sphere.radius);
      if (o.isSkinnedMesh ? gap > 20 : size < 0.075 * gap) this.minor.push(o);
    });
  }
  setSize(w, h, ratio) {
    this.target.setSize(
      Math.max(1, Math.round(w * ratio * this.scale)),
      Math.max(1, Math.round(h * ratio * this.scale))
    );
  }
  // turn: whether this picture is one of those that may redraw the mirror.
  update(turn = true) {
    if (!this.enabled) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    this.cam.setFromMatrixPosition(cam.matrixWorld);
    const { x, z } = this.cam,
      moved = this.cam.distanceTo(this.drawnFrom),
      jumped = this.cam.distanceTo(this.before) > 3;
    this.before.copy(this.cam);
    cam.getWorldDirection(this.forward);
    // From the gardens the basin is the mirror; its surface is level with the
    // paths around it, so nearby puddles can share the same plane.
    const pool = z < -56 && z > -262 && Math.abs(x) < 62 && this.cam.y > POOL + 0.06;
    mirror.value = pool ? 1 : 0;
    this.sinceDraw++;
    if (++this.sinceLook > 9 || jumped) {
      this.sinceLook = 0;
      const pond = pool ? null : this.search();
      if (pond && this.pond && Math.abs(pond.y - this.pond.y) > 0.05) this.strength = 0;
      this.pond = pond;
      this.sort();
    }
    const wanted = this.pond && this.seen > FAINT ? 1 : 0;
    this.strength = jumped ? wanted : this.strength + (wanted - this.strength) * 0.12;
    reflectionUniforms.reflectStrength.value = this.strength;
    if (pool ? BASIN.every(([bx, bz]) => (bx - x) * this.forward.x + (bz - z) * this.forward.z < -2) : !wanted) return;
    // The picture is pinned to the ground and a little wider than the view, so between two
    // draws only parallax lags: every other frame is plenty, and a faint glint asks for less.
    const wait = moved > 0.12 || this.forward.dot(this.drawnTo) < 0.9994 || pool || this.seen > CLEAR ? 2 : 4;
    if (moved < 0.7 && (this.sinceDraw < wait || !turn)) return;
    this.sinceDraw = 0;
    this.drawnFrom.copy(this.cam);
    this.drawnTo.copy(this.forward);
    const at = pool ? { x, z, y: POOL } : this.pond,
      h = at.y;
    this.normal
      .set((grade(at.x - 2, at.z) - grade(at.x + 2, at.z)) * 0.25, 1, (grade(at.x, at.z - 2) - grade(at.x, at.z + 2)) * 0.25)
      .normalize();
    if (pool) this.normal.set(0, 1, 0);
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.target3.set(at.x, h, at.z));
    reflectionUniforms.reflectPlane.value.set(...this.normal, this.plane.constant);
    this.view.copy(this.cam).addScaledVector(this.normal, -2 * this.plane.distanceToPoint(this.cam));
    this.rot.extractRotation(cam.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).reflect(this.normal);
    this.target3.copy(this.view).add(this.look);
    const m = this.mirror;
    m.position.copy(this.view);
    m.up.set(0, 1, 0).applyMatrix4(this.rot).reflect(this.normal);
    m.lookAt(this.target3);
    m.near = cam.near;
    m.far = cam.far;
    m.aspect = cam.aspect;
    m.fov = cam.fov;
    m.updateMatrixWorld();
    m.projectionMatrix.copy(cam.projectionMatrix);
    m.projectionMatrix.elements[0] /= WIDER;
    m.projectionMatrix.elements[5] /= WIDER;
    const tm = reflectionUniforms.reflectMatrix.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // Oblique near plane so nothing under the ground leaks into the reflection.
    this.plane.constant -= 0.01;
    this.plane.applyMatrix4(m.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = m.projectionMatrix.elements;
    this.q.set(
      (Math.sign(this.clip.x) + p[8]) / p[0],
      (Math.sign(this.clip.y) + p[9]) / p[5],
      -1,
      (1 + p[10]) / p[14]
    );
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    p[2] = this.clip.x;
    p[6] = this.clip.y;
    p[10] = this.clip.z + 1;
    p[14] = this.clip.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    const r = this.renderer,
      hidden = this.hidden;
    hidden.length = 0;
    for (const o of this.minor) if (o.visible) hidden.push(o);
    for (const o of hidden) o.visible = false;
    const old = r.getRenderTarget(),
      oldShadow = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.target);
    r.clear();
    r.render(this.scene, m);
    r.setRenderTarget(old);
    r.shadowMap.autoUpdate = oldShadow;
    for (const o of hidden) o.visible = true;
  }
}
