import * as THREE from "./vendor/three.module.js";

// What each camera has to draw.
// The scene graph holds thousands of nodes, most of them bones and things
// behind the camera, and the city, its mirror image and its shadows are three
// views of it. Walk the graph once a frame, then hand every view a short flat
// list: only what it can see, and nothing too small to notice.
const point = new THREE.Vector3(),
  toBox = new THREE.Matrix4(),
  frustum = new THREE.Frustum(),
  planes = new Float32Array(24),
  boundless = Float32Array.from({ length: 24 }, (_, i) => +(i % 4 === 3)); // planes that leave nothing out
export class Stage {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.frame = 0;
    this.lights = [];
    this.items = [];
    this.levels = []; // things that choose how to look for each camera
    this.everything = false; // draw it all once, to have it ready
    this.spheres = new Float32Array(4 * 4096);
    // Where a shadow that was thought to stand still has just changed.
    this.disturbed = [];
    this.shade = { x: 0, z: 0, length: 0 };
    const stage = this;
    // Everything but the children is read through to the real scene.
    this.flat = Object.create(scene, {
      children: { value: [], writable: true },
      matrixWorldAutoUpdate: { value: false },
      onBeforeRender: {
        value(renderer, _, view) {
          if (stage.everything) return void (stage.flat.children = [...stage.lights, ...stage.items]);
          for (const node of stage.levels) node.update(view);
          const height = renderer.getRenderTarget()?.height || renderer.domElement.height;
          stage.flat.children = stage.seen(view, height, view === stage.camera ? 0.8 : 2);
        },
      },
    });
  }

  // For one drawing out of sight: list all there is, wherever it stands, even what is
  // hidden, empty or too far to be shown in detail now. Returns what puts it all back.
  unveil() {
    const undo = [],
      set = (o, key, value) => {
        undo.push([o, key, o[key]]);
        o[key] = value;
      };
    this.walk();
    const lit = new Set(this.lights);
    this.scene.traverse((o) => {
      // One light more would mean another set of shaders.
      if (o.isLight) set(o, "visible", lit.has(o));
      else if (!o.visible) set(o, "visible", true);
    });
    this.walk();
    const known = new Set(this.items);
    for (const node of this.levels)
      node.traverse((part) => {
        if (part.isMesh && !known.has(part)) this.items.push(part);
        set(part, "visible", true);
      });
    for (const o of this.items) {
      set(o, "frustumCulled", false);
      if (o.isInstancedMesh && !o.count) set(o, "count", 1);
      o.cells?.cut(boundless, o.cells.view);
      o.cells?.cut(boundless, o.cells.shade);
    }
    this.everything = true;
    return () => {
      this.everything = false;
      while (undo.length) {
        const [o, key, value] = undo.pop();
        o[key] = value;
      }
    };
  }

  // Refresh every matrix, once, and list what could be drawn.
  walk() {
    const { camera } = this;
    now = ++this.frame;
    this.items.length = this.lights.length = this.levels.length = 0;
    if (camera.parent === null) camera.updateMatrixWorld();
    planesOf(camera);
    this.eye = camera.matrixWorld.elements;
    this.visit(this.scene, false, true, false);
    this.flat.children = this.items;
    this.measure();
  }

  visit(node, moved, visible, nested) {
    if (node.matrixAutoUpdate) node.updateMatrix();
    if (node.matrixWorldNeedsUpdate || moved) {
      if (node.parent) node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
      else node.matrixWorld.copy(node.matrix);
      node.matrixWorldNeedsUpdate = false;
      moved = true;
      if (node.isSkinnedMesh && node.bindMode === THREE.AttachedBindMode) node.bindMatrixInverse.copy(node.matrixWorld).invert();
    }
    visible &&= node.visible;
    const body = node.stageBody;
    if (body && !this.wake(node, body, visible)) return;
    const from = this.items.length;
    let drawable = false;
    if (visible) {
      if (node.isLight) this.lights.push(node);
      else if (node.isLOD && node.autoUpdate) {
        node.update(this.camera);
        this.levels.push(node);
      }
      drawable = node.isMesh || node.isLine || node.isPoints || node.isSprite;
      if (drawable) {
        if (node.isSkinnedMesh && !node.stageOwner) enrol(node);
        // Three draws the children of a mesh along with it.
        if (!nested) this.items.push(node);
      }
    }
    const { children } = node;
    for (let i = 0; i < children.length; i++) this.visit(children[i], moved, visible, nested || drawable);
    if (!body) return;
    body.items = this.items.slice(from);
    // What people wear and carry comes and goes with them.
    for (const item of body.items) item.liveShadow = true;
  }

  // A skeleton is seventy nodes and an upload. Move the people in the picture,
  // or whose shadow may be in it; the far ones move every other frame.
  wake(node, body, visible) {
    if (!visible) return false;
    if (!body.reach || !body.items) return true;
    point.copy(body.middle).applyMatrix4(node.matrixWorld);
    const { x, y, z } = point,
      reach = body.reach * node.matrixWorld.getMaxScaleOnAxis(),
      d = Math.hypot(x - this.eye[12], y - this.eye[13], z - this.eye[14]);
    Object.assign(body, { x, y, z, r: reach });
    if (d < 16) return true;
    // Sweep the body along its shadow.
    const half = d < 80 ? this.shade.length * 0.5 : 0;
    if (!inside(planes, x + this.shade.x * half, y, z + this.shade.z * half, reach + half)) return false;
    const rest = d > 90 ? 3 : d > 45 ? 2 : 1;
    if ((this.frame + body.id) % rest === 0) return true;
    for (const item of body.items) this.items.push(item);
    return false;
  }

  // World sphere of every item, and which of them stand still.
  measure() {
    const { items } = this;
    if (items.length * 4 > this.spheres.length) this.spheres = new Float32Array(items.length * 8);
    const s = this.spheres;
    let still = 0;
    for (let i = 0, k = 0; i < items.length; i++, k += 4) {
      const o = items[i],
        e = o.matrixWorld.elements;
      s[k + 3] = Infinity;
      if (o.stageOwner) {
        const b = o.stageOwner.stageBody;
        if (!b.reach) size(o.stageOwner, b);
        s[k] = b.x;
        s[k + 1] = b.y;
        s[k + 2] = b.z;
        s[k + 3] = b.r;
      } else if (o.frustumCulled && !o.isSprite) {
        if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere();
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const b = o.boundingSphere || o.geometry.boundingSphere,
          { x, y, z } = b.center;
        s[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
        s[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        s[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        s[k + 3] = b.radius * o.matrixWorld.getMaxScaleOnAxis();
      }
      if (o.liveShadow || !(o.castShadow || o.children.length)) continue;
      this.settle(o, e, s, k);
      still += o.id;
    }
    // Something that stood still has been put away, and must take its shadow with it.
    if (still !== this.still && !this.disturbed.length) this.disturbed.push([0, 0, 0, Infinity]);
    this.still = still;
  }

  // A thing seen to move, or to change shape, has its shadow drawn live from then on.
  settle(o, e, s, k) {
    if (o.stageOwner) return void (o.liveShadow = true);
    let mark = e[12] * 1.7 + e[13] * 3.1 + e[14] * 5.3 + e[0] * 7.7 + e[2] * 11.3 + e[5] * 0.9 + e[6] * 2.3;
    if (!o.userData.still) mark += (o.instanceMatrix?.version ?? 0) + (o.geometry.attributes.position?.version ?? 0);
    if (o.shadowMark !== undefined && Math.abs(o.shadowMark - mark) < 1e-4) return;
    o.liveShadow = o.shadowMark !== undefined;
    o.shadowMark = mark;
    this.disturbed.push([s[k], s[k + 1], s[k + 2], s[k + 3]]);
  }

  // The items a camera sees. pixels: the smallest radius worth drawing.
  seen(view, height, pixels) {
    const { items, spheres: s } = this,
      out = this.lights.slice(),
      p = planesOf(view),
      e = view.matrixWorld.elements,
      focal = view.projectionMatrix.elements[5] * height * 0.5;
    for (let i = 0, k = 0; i < items.length; i++, k += 4) {
      const o = items[i],
        r = s[k + 3];
      if (!o.visible || o.userData.shadowOnly) continue;
      if (r !== Infinity) {
        if (!inside(p, s[k], s[k + 1], s[k + 2], r)) continue;
        const d = Math.hypot(s[k] - e[12], s[k + 1] - e[13], s[k + 2] - e[14]);
        // Of a block of many small things, judge one.
        const [one, near] = o.isInstancedMesh ? [o.geometry.boundingSphere.radius, d - r] : [r, d];
        if (near > 0 && one * focal < pixels * near) continue;
      }
      if (o.cells && !o.cells.cut(p, o.cells.view)) continue;
      out.push(o);
    }
    return out;
  }

  // The items that throw a shadow into a box of light.
  casters(view, smallest, live) {
    const { items, spheres: s } = this,
      p = planesOf(view),
      out = [];
    if (this.everything) return items.filter((o) => !!o.liveShadow === live && (o.castShadow || o.children.length));
    for (let i = 0, k = 0; i < items.length; i++, k += 4) {
      const o = items[i],
        r = s[k + 3];
      if (!!o.liveShadow !== live || !o.visible || !(o.castShadow || o.children.length)) continue;
      if (r !== Infinity) {
        if (!inside(p, s[k], s[k + 1], s[k + 2], r)) continue;
        if ((o.isInstancedMesh ? o.geometry.boundingSphere.radius : r) < smallest) continue;
      }
      if (o.cells && !o.cells.cut(p, o.cells.shade)) continue;
      out.push(o);
    }
    return out;
  }
}

function planesOf(view) {
  frustum.setFromProjectionMatrix(toBox.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  frustum.planes.forEach((plane, i) => {
    plane.normal.toArray(planes, i * 4);
    planes[i * 4 + 3] = plane.constant;
  });
  return planes;
}
function inside(p, x, y, z, r) {
  for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
  return true;
}

// People are cloned with a skeleton per garment. Find the node that carries
// the whole body, and let garments that hang on the same bones share one.
let bodies = 0;
function enrol(mesh) {
  const { skeleton } = mesh,
    line = new Set();
  for (let n = mesh; n; n = n.parent) line.add(n);
  let root = skeleton.bones[0];
  while (root && !line.has(root)) root = root.parent;
  if (!root?.parent) root = mesh.parent;
  const body = (root.stageBody ??= { id: bodies++, items: null, skeletons: [], reach: 0, r: Infinity });
  mesh.stageOwner = root;
  const same = (a) =>
    a.bones.length === skeleton.bones.length &&
    a.bones.every((bone, i) => bone === skeleton.bones[i]) &&
    a.boneInverses.every((m, i) => m.equals(skeleton.boneInverses[i]));
  const known = body.skeletons.find((a) => a === skeleton || same(a));
  if (known) mesh.skeleton = known;
  else body.skeletons.push(skeleton);
}

// A sphere round a body, in its own units, with room for a stride or a wave.
function size(root, body) {
  const box = new THREE.Box3();
  for (const { bones } of body.skeletons) for (const bone of bones) box.expandByPoint(point.setFromMatrixPosition(bone.matrixWorld));
  const ball = box.getBoundingSphere(new THREE.Sphere()),
    scale = root.matrixWorld.getMaxScaleOnAxis();
  body.middle = root.worldToLocal(ball.center);
  body.reach = (ball.radius * 1.25 + 0.25) / scale;
}

// Bone matrices are the same for every view of a frame.
let now = 0;
const refresh = THREE.Skeleton.prototype.update;
THREE.Skeleton.prototype.update = function () {
  if (this.stageFrame === now) return;
  this.stageFrame = now;
  refresh.call(this);
};
