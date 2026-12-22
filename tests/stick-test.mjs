// The joystick under the mouse: its ring must never move while it is held.
import "./three.mjs";
import test from "node:test";
import assert from "node:assert/strict";

function rig() {
  const heard = {};
  const part = () => ({ style: {}, classList: { list: new Set(), add(c) { this.list.add(c); }, remove(c) { this.list.delete(c); } } });
  const view = { ...part(), addEventListener: (t, f) => ((heard[t] ??= []).push(f)), setPointerCapture() {} };
  const ring = part(), knob = part();
  const was = globalThis.document;
  globalThis.document = { ...was, getElementById: (id) => (id === "stick" ? ring : knob), querySelectorAll: () => [] };
  Object.assign(globalThis, { innerWidth: 1400, innerHeight: 900, addEventListener() {}, matchMedia: () => ({ matches: false }) });
  let hops = 0;
  const send = (type, x, y, at = 0) =>
    heard[type].forEach((f) => f({ type, pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: y, timeStamp: at, preventDefault() {} }));
  return { view, ring, knob, send, act: { blocked: () => false, start: () => false, jump: () => hops++ }, hops: () => hops };
}
const { Controls } = await import("../input.js");
const settle = (c) => { let r; for (let i = 0; i < 60; i++) r = c.read(1 / 60); return r; };

test("pushing far up leaves the ring where the hand pressed", () => {
  const r = rig(), c = new Controls(r.view, r.act);
  r.send("pointerdown", 700, 600);
  const place = [r.ring.style.left, r.ring.style.top];
  for (let y = 590; y > 20; y -= 10) {
    r.send("pointermove", 700, y);
    assert.deepEqual([r.ring.style.left, r.ring.style.top], place);
  }
  assert.ok(settle(c).throttle > 0.99);
  assert.ok(r.view.classList.list.has("held"));
});
test("turning back answers at once, however far the hand went", () => {
  const r = rig(), c = new Controls(r.view, r.act);
  r.send("pointerdown", 700, 700);
  r.send("pointermove", 700, 60);
  r.send("pointermove", 700, 60 + 74 * 2);
  assert.ok(settle(c).throttle < -0.9);
  r.send("pointermove", 700 + 200, 208);
  assert.ok(settle(c).steer < -0.9);
});
test("the ring is drawn whole when pressed in a corner", () => {
  const r = rig();
  new Controls(r.view, r.act);
  r.send("pointerdown", 4, 896);
  assert.deepEqual([r.ring.style.left, r.ring.style.top], ["76px", "824px"]);
});
test("a short click still hops, and letting go frees the pointer", () => {
  const r = rig(), c = new Controls(r.view, r.act);
  r.send("pointerdown", 700, 600, 1000);
  r.send("pointerup", 700, 600, 1100);
  assert.equal(r.hops(), 1);
  r.send("pointerdown", 700, 600, 2000);
  r.send("pointermove", 700, 400, 2050);
  r.send("pointerup", 700, 400, 2100);
  assert.equal(r.hops(), 1);
  assert.ok(!r.view.classList.list.has("held"));
  assert.ok(Math.abs(settle(c).throttle) < 1e-9);
});
