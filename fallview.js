import * as THREE from "./vendor/three.module.js";
import { contactAt } from "./contacts.js";
const { lerp, smoothstep } = THREE.MathUtils;

// After a fall the camera goes with the rider and swings aside, or the empty
// chair would stand in front of him. In a passage too narrow for that it rises
// and looks over the backrest instead.
const REACH = 4.2;
export class FallView {
  constructor(nearby) {
    this.nearby = nearby;
    this.at = new THREE.Vector3();
    this.side = this.turn = this.room = 0;
  }
  // Metres free of walls from `pos` towards `yaw`; ceilings and low ledges do not count.
  free({ x, y, z }, yaw) {
    const wall = (o) => !o.actor && !o.soft && (o.h ?? 35) > y + 1.2 && (o.minY ?? -35) < y + 1.6;
    for (let d = 0.5; d < REACH; d += 0.35) {
      const px = x + Math.sin(yaw) * d,
        pz = z + Math.cos(yaw) * d;
      for (const o of this.nearby(px, pz)) if (wall(o) && contactAt(px, pz, 0.25, o)) return d;
    }
    return REACH;
  }
  // Picks the open side as the fall begins, for the rider to land on and the
  // camera to stand on; 1 is to the chair's left.
  begin(pos, heading) {
    const [left, right] = [1, -1].map((side) => ({
      side,
      land: this.free(pos, heading + side * 0.95),
      stand: this.free(pos, heading + Math.PI - side * 0.95),
    }));
    const { side, stand } = left.land + left.stand > right.land + right.stand ? left : right;
    this.room = smoothstep(stand, 2, REACH);
    return (this.side = side);
  }
  // The point to follow; `turn` is what to add to the heading.
  update(vehicle, pos, heading, body, terrain) {
    if (vehicle.state === "riding") return (this.turn = 0), pos;
    const share = smoothstep(vehicle.crashTimer, 0, 0.6);
    this.turn = -0.95 * share * this.side * this.room;
    this.at.copy(body);
    this.at.y = Math.max(body.y - 0.75, terrain(body.x, body.z));
    this.at.lerpVectors(pos, this.at, share * lerp(0.35, 0.8, this.room));
    this.at.y += share * lerp(0.9, 0, this.room);
    return this.at;
  }
}
