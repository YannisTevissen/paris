// The browser finds "three" through the import map in index.html. Node needs the same hint.
import { register } from "node:module";
const vendor = new URL("../vendor/three.module.js", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`export const resolve = (name, ctx, next) => next(name === "three" ? "${vendor}" : name, ctx);`));
export const load = (file) => import(new URL("../" + file, import.meta.url));
// Printed things are painted on canvases when their module loads. Nobody looks at them here.
const nothing = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === "data" ? new Uint8ClampedArray(4) : nothing),
  set: () => true,
  apply: () => nothing,
});
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => nothing }) };
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, matchMedia: () => ({ matches: true }), screen: { width: 1280, height: 720 } });
globalThis.Path2D ??= class { addPath() {} moveTo() {} lineTo() {} arc() {} ellipse() {} rect() {} bezierCurveTo() {} quadraticCurveTo() {} closePath() {} };
globalThis.ImageData ??= class { constructor(w, h) { Object.assign(this, { width: w, height: h, data: new Uint8ClampedArray(4 * w * h) }); } };
globalThis.DOMMatrix ??= class DOMMatrix {
  translate() {
    return this;
  }
  rotate() {
    return this;
  }
  scale() {
    return this;
  }
  multiply() {
    return this;
  }
};
