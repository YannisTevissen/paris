import * as THREE from "./vendor/three.module.js";

// Writes façades quad by quad straight into typed arrays, in the wall's own
// metres: x along the pavement, y up from the threshold, z out into the street.
// Whatever a shader needs to know about a quad (which stone, how far below a
// ledge, whose flat is behind the pane) is held in `state` until it changes.
const BASE = {
  position: [3, Float32Array],
  normal: [4, Int8Array, true],
  uv: [2, Float32Array],
};
export class Faces {
  constructor(extra = {}, room = 2048) {
    this.layout = { ...BASE, ...extra };
    this.count = 0;
    this.room = room;
    this.data = {};
    this.state = {};
    this.names = Object.keys(extra);
    for (const [name, [size, Type]] of Object.entries(this.layout)) {
      this.data[name] = new Type(size * room);
      if (extra[name]) this.state[name] = new Array(size).fill(0);
    }
    this.at(0, 0, 0, 1, 0);
  }
  // Origin of the wall and its direction along the pavement. `lift`, if any, is the
  // slope of the ground it follows.
  at(x, y, z, tx, tz, lift = null) {
    this.lift = lift;
    this.frame = [x, y, z, tx, tz];
    return this;
  }
  grow() {
    this.room *= 2;
    for (const name in this.data) {
      const old = this.data[name];
      this.data[name] = new old.constructor(old.length * 2);
      this.data[name].set(old);
    }
  }
  vertex(x, y, z, nx, ny, nz, u, v) {
    if (this.count === this.room) this.grow();
    const { data, count: i, frame: f } = this;
    const X = f[0] + x * f[3] - z * f[4],
      Z = f[2] + x * f[4] + z * f[3];
    data.position[i * 3] = X;
    data.position[i * 3 + 1] = f[1] + y + (this.lift ? this.lift(X, Z) : 0);
    data.position[i * 3 + 2] = Z;
    data.normal[i * 4] = Math.round(127 * (nx * f[3] - nz * f[4]));
    data.normal[i * 4 + 1] = Math.round(127 * ny);
    data.normal[i * 4 + 2] = Math.round(127 * (nx * f[4] + nz * f[3]));
    data.uv[i * 2] = u;
    data.uv[i * 2 + 1] = v;
    for (const name of this.names) {
      const s = this.state[name],
        a = data[name],
        n = s.length;
      for (let k = 0; k < n; k++) a[i * n + k] = s[k];
    }
    this.count++;
    return i;
  }
  // Four corners, counter-clockwise from the front: lower left first.
  quad(a, b, c, d, n, ua, ub, uc, ud) {
    const i = this.vertex(a[0], a[1], a[2], n[0], n[1], n[2], ua[0], ua[1]);
    this.vertex(b[0], b[1], b[2], n[0], n[1], n[2], ub[0], ub[1]);
    this.vertex(c[0], c[1], c[2], n[0], n[1], n[2], uc[0], uc[1]);
    this.vertex(d[0], d[1], d[2], n[0], n[1], n[2], ud[0], ud[1]);
    return i;
  }
  geometry() {
    const g = new THREE.BufferGeometry(),
      n = this.count,
      index = new (n > 65535 ? Uint32Array : Uint16Array)((n / 4) * 6);
    for (const [name, [size, , normalized = false]] of Object.entries(this.layout))
      g.setAttribute(name, new THREE.BufferAttribute(this.data[name].slice(0, n * size), size, normalized));
    for (let i = 0, k = 0; i < n; i += 4) for (const j of [0, 1, 2, 0, 2, 3]) index[k++] = i + j;
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.data = null;
    return g;
  }
}
