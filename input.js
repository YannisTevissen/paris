import * as THREE from "./vendor/three.module.js";
const { clamp } = THREE.MathUtils;

// One stick and three actions. The keyboard, a finger or mouse drag anywhere
// on the picture, and a gamepad all feed the same throttle and steering.
const RADIUS = 74;
const EDGE = 76; // Room the drawn ring needs to the side of the screen.
const TAP = 230; // A touch shorter than this, in ms, that stays put is a hop.
const dead = (v, d = 0.1) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
export class Controls {
  constructor(view, act) {
    this.keys = new Set();
    this.act = act;
    this.view = view;
    this.stick = { id: null, x: 0, y: 0, ox: 0, oy: 0, tap: 0 };
    this.look = { x: 0, y: 0 };
    this.surge = 0;
    this.throttle = this.steer = 0;
    this.pad = [];
    this.el = document.getElementById("stick");
    this.knob = document.getElementById("stick-knob");
    const { stick } = this;
    view.addEventListener("contextmenu", (e) => e.preventDefault());
    view.addEventListener("pointerdown", (e) => {
      if (act.blocked()) return;
      e.preventDefault();
      const opening = act.start();
      // Right click, wheel click or a second finger hops.
      if (e.button > 0 || (stick.id !== null && e.pointerId !== stick.id)) return act.jump();
      Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0, tap: opening ? 0 : e.timeStamp });
      try {
        view.setPointerCapture(e.pointerId);
      } catch {}
      // The ring is bolted down where the hand came to rest, whole on the screen.
      const w = innerWidth,
        h = innerHeight;
      this.el.style.left = clamp(e.clientX, EDGE, w - EDGE) + "px";
      this.el.style.top = clamp(e.clientY, EDGE, h - EDGE) + "px";
    });
    view.addEventListener("pointermove", (e) => {
      if (e.pointerId !== stick.id) return;
      if (e.pointerType === "mouse" && !e.buttons) return this.release();
      const dx = (e.clientX - stick.ox) / RADIUS,
        dy = (e.clientY - stick.oy) / RADIUS,
        l = Math.max(1, Math.hypot(dx, dy));
      if (Math.hypot(dx, dy) > 0.16) stick.tap = 0;
      stick.x = dx / l;
      stick.y = dy / l;
      // Past the rim the knob stops, like a real joystick, and the ring stays put.
      // Only the unseen centre follows the hand, so turning back answers at once
      // however far it has wandered.
      stick.ox = e.clientX - stick.x * RADIUS;
      stick.oy = e.clientY - stick.y * RADIUS;
      this.el.classList.add("on");
      view.classList.add("held");
      this.knob.style.transform = `translate(${stick.x * RADIUS * 0.72}px,${stick.y * RADIUS * 0.72}px)`;
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      view.addEventListener(type, (e) => {
        if (e.pointerId !== stick.id) return;
        const tapped = type === "pointerup" && stick.tap && e.timeStamp - stick.tap < TAP;
        this.release();
        if (tapped && !act.blocked()) act.jump();
      });
    view.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (e.deltaY < 0) this.surge = Math.min(2.5, this.surge + 0.5);
      },
      { passive: false }
    );
    for (const b of document.querySelectorAll("[data-key]")) {
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        if (act.blocked()) return;
        act.start();
        this.keys.add(b.dataset.key);
        if (b.dataset.key === "Space") act.jump();
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
        b.addEventListener(type, () => this.keys.delete(b.dataset.key));
    }
    addEventListener("keyup", (e) => this.keys.delete(e.code));
  }
  // Felt through the gamepad, or the phone in the hand. Power is 0 to 1.
  rumble(power, ms) {
    const strong = clamp(power, 0, 1);
    this.gp?.vibrationActuator
      ?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: Math.min(1, strong * 1.4) })
      ?.catch?.(() => {});
    if (matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(Math.round(ms * 0.35 * strong) + 4);
  }
  release() {
    this.stick.id = null;
    this.stick.tap = 0;
    this.stick.x = this.stick.y = 0;
    this.el.classList.remove("on");
    this.view.classList.remove("held");
    this.knob.style.transform = "";
  }
  clear() {
    this.keys.clear();
    this.release();
    this.surge = this.throttle = this.steer = 0;
  }
  gamepad() {
    const gp = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    this.gp = gp;
    this.look.x = this.look.y = 0;
    if (!gp) return null;
    const on = (i) => (gp.buttons[i]?.value ?? 0) > 0.3;
    const pressed = (i) => {
      const was = this.pad[i];
      return (this.pad[i] = on(i)) && !was;
    };
    if (pressed(9)) this.act.pause();
    if (this.act.blocked()) return null;
    const [x = 0, y = 0, lookX = 0, lookY = 0] = gp.axes;
    Object.assign(this.look, { x: dead(lookX, 0.16), y: dead(lookY, 0.16) });
    if (Math.hypot(x, y) > 0.3 || on(0) || on(7)) this.act.start();
    if (pressed(0)) this.act.jump();
    if (pressed(3)) this.act.camera();
    if (pressed(1)) this.act.reset();
    if (pressed(12)) this.act.interact();
    return { x, y, gas: (gp.buttons[7]?.value ?? 0) - (gp.buttons[6]?.value ?? 0), boost: on(5) || on(2) };
  }
  read(dt) {
    const has = (...k) => k.some((c) => this.keys.has(c));
    const pad = this.gamepad();
    let throttle = +has("KeyW", "KeyZ", "ArrowUp") - +has("KeyS", "ArrowDown"),
      steer = +has("KeyA", "KeyQ", "ArrowLeft") - +has("KeyD", "ArrowRight");
    let { x, y } = this.stick;
    if (pad && Math.hypot(pad.x, pad.y) > Math.hypot(x, y)) ({ x, y } = pad);
    // Push distance sets the pace, the angle mixes in the turn. A full diagonal
    // is full speed plus a hard turn, straight sideways spins on the spot.
    const reach = Math.min(1, Math.hypot(x, y));
    let analog = false;
    if (!throttle && reach > 0.1) {
      throttle = dead(reach) * clamp((-y / reach) * 1.6, -1, 1);
      analog = true;
    }
    if (!steer && reach > 0.1) {
      steer = -Math.sign(x) * Math.pow(Math.abs(dead(x)), 1.35);
      analog = true;
    }
    if (pad && Math.abs(pad.gas) > 0.05) throttle = pad.gas;
    // Keys ramp like a thumb on a joystick; analogue input passes straight through.
    const rate = 1 - Math.exp(-dt * (analog ? 24 : steer ? 7.5 : 13));
    this.steer += (steer - this.steer) * rate;
    if (Math.abs(this.steer) < 0.004) this.steer = 0;
    this.throttle = throttle;
    this.surge = Math.max(0, this.surge - dt);
    return { throttle, steer: this.steer, boost: has("ShiftLeft", "ShiftRight") || this.surge > 0 || !!pad?.boost };
  }
}
