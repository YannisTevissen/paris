import * as THREE from "./vendor/three.module.js";
import { Company, HABITS } from "./birds.js";
import { P, restingPose } from "./bird.js";
import { groundHeight } from "./terrain.js";

// Stand still for half a minute and a pigeon settles on the satchel. It rides along as long
// as you go gently, throws out its wings when the chair jolts, and leaves when you hurry.
const PATIENCE = 28,
  AGAIN = 150,
  HURRY = 6.5,
  STAY = 100;
// The top of the bag, in the frame of its hinge (see chair.js).
const PERCH = new THREE.Vector3(0, 0.004, -0.036);

export class Passenger {
  constructor(flock) {
    this.flock = flock;
    this.still = 0;
    this.rest = 0;
    this.state = "away";
    this.seat = new THREE.Vector3();
    // It flies and fidgets the way the birds of the square do.
    this.craft = Object.assign(Object.create(Company.prototype), { kind: "pigeon", habit: HABITS.pigeon, passing: [], turn: 0, way: 1 });
  }
  update(dt, w) {
    const { vehicle: s, speed } = w,
      calm = s.state === "riding" && s.grounded && !s.trick;
    if (this.state === "away") {
      this.rest -= dt;
      this.still = calm && speed < 0.15 ? this.still + dt : 0;
      if (this.still > PATIENCE && this.rest < 0 && w.night < 0.4 && w.weather.rain < 0.2 && !w.shelter(s.x, s.z)) this.call(w);
      return;
    }
    const b = this.bird;
    this.age += dt;
    this.locate(w);
    if (this.state === "coming") {
      [b.tx, b.ty, b.tz] = b.seat = [this.seat.x, this.seat.y, this.seat.z, this.facing];
      this.craft.land(b, dt, w.now, s);
      if (b.mode === "ground") {
        this.state = "riding";
        this.age = 0;
        b.yaw = this.facing;
        w.sound?.coo(b.x, b.y, b.z);
      } else if (!calm || speed > 2.5 || this.age > 12) this.leave(w);
    } else if (this.state === "riding") {
      this.perch(b, dt, w);
      if (!calm || speed > HURRY || this.age > STAY) this.leave(w);
    } else {
      this.craft.fly(b, dt, w.now);
      if (this.age > 6 && Math.hypot(b.x - s.x, b.z - s.z) > 75) return this.vanish();
    }
    const p = b.pose;
    p[P.x] = b.x;
    p[P.y] = b.y;
    p[P.z] = b.z;
    p[P.yaw] = b.yaw + (this.state === "riding" ? this.shuffle : 0);
  }
  // Where the top of the bag is now, and which way a bird would face on it.
  locate({ vehicle: s, satchel }) {
    satchel.updateWorldMatrix(true, false);
    satchel.localToWorld(this.seat.copy(PERCH));
    this.facing = s.yaw + (this.side * Math.PI) / 2;
  }
  call(w) {
    if (this.state !== "away") this.vanish();
    const { vehicle: s } = w,
      side = (this.side = Math.sin(w.now * 7) > 0 ? 1 : -1),
      from = s.yaw + Math.PI + side * 0.8;
    const b = (this.bird = {
      pose: restingPose(1, 0.37, 0.98), mode: "land", act: "look", t: 1, hold: 0, age: 0, beat: 0, shy: 0.4, puff: 0.001, tick: 0, clock: 0, bow: 0, crane: 0, tip: 0, gaze: 0, off: [0, 0, 0],
      x: s.x + Math.sin(from) * 17, y: s.y + 7.5, z: s.z + Math.cos(from) * 17, yaw: from + Math.PI, vx: -Math.sin(from) * 6, vy: -1, vz: -Math.cos(from) * 6,
    });
    this.craft.birds = [b];
    this.state = "coming";
    this.age = this.still = this.shuffle = this.jolt = 0;
    this.flock.guests.push(b);
  }
  // It looks about, preens and dozes like one on a ledge, on a ledge that moves.
  perch(b, dt, { vehicle: s, now, speed }) {
    this.craft.potter(b, dt, now, s, 0);
    [b.x, b.y, b.z] = this.seat.toArray();
    b.yaw = this.facing;
    if (b.act === "doze" && speed > 0.3) b.t = 0;
    const p = b.pose,
      m = s.ax,
      u = Math.sin(b.yaw),
      v = Math.cos(b.yaw);
    // Keep the body level, half a beat late, and grip.
    p[P.pitch] -= 0.6 * (m[3] * u + m[5] * v);
    p[P.roll] = 0.5 * (m[3] * v - m[5] * u);
    const shove = Math.abs(s.accel ?? 0) * 0.09 + Math.abs(s.yawRate ?? 0) * 0.16 + (s.strikeId !== this.struck ? 0.9 : 0);
    this.struck = s.strikeId;
    this.jolt = Math.min(1, Math.max(this.jolt - dt * 1.6, shove - 0.25));
    const flap = Math.max(0, this.jolt);
    b.beat = (b.beat + dt * 7) % 1;
    p[P.open] = Math.max(p[P.open], flap * 0.75);
    p[P.flap] = flap * (0.35 + 0.4 * Math.sin(b.beat * 2 * Math.PI));
    p[P.hand] = p[P.flap] * 0.8;
    p[P.fan] = Math.max(p[P.fan], flap * 0.7);
    this.shuffle = 0.1 * Math.sin(now * 0.37) + 0.22 * flap * Math.sin(now * 3);
  }
  leave({ vehicle: s, sound }) {
    const b = this.bird,
      away = s.yaw + Math.PI + this.side * 1.9;
    this.state = "leaving";
    this.age = b.age = 0;
    Object.assign(b, { mode: "fly", seat: undefined, beat: 0.25, yaw: this.facing });
    b.vx = s.vx * 0.5 + Math.sin(away) * 2.2;
    b.vz = s.vz * 0.5 + Math.cos(away) * 2.2;
    b.vy = 3.4;
    // Off to a loop of its own, far from here.
    const x = b.x + Math.sin(away) * 95,
      z = b.z + Math.cos(away) * 95;
    this.craft.loop = [x, z, 16, 15 + Math.max(0, b.y - groundHeight(x, z))];
    this.craft.turn = Math.atan2(b.z - z, b.x - x);
    sound?.flap(b.x, b.y, b.z);
  }
  vanish() {
    const { guests } = this.flock;
    guests.splice(guests.indexOf(this.bird), 1);
    this.bird = null;
    this.state = "away";
    this.still = 0;
    this.rest = AGAIN;
  }
}
