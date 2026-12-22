import { Passenger } from "./passenger.js";
import { Balloon } from "./balloon.js";
import { Cousin } from "./cousin.js";
import { Constellation } from "./constellation.js";
import { TOWER } from "./tower.js";

// Small things that happen to whoever takes the time. Nothing announces them, nothing
// counts them, and none of them is ever in the way.
//   passenger      stand still for half a minute by day: a pigeon takes the satchel for a perch
//   balloon        pass the balloon seller at walking pace: a red one slips loose and comes along
//   cousin         a little four-wheeler at the edge of the square recognises family
//   constellation  on a clear night a rider rolls among the stars, left of the Tower
//   tower          land a flip after dark and the Tower answers
export class Eggs {
  constructor(scene, obstacles, flock) {
    this.passenger = new Passenger(flock);
    this.balloon = new Balloon(scene, obstacles);
    this.cousin = new Cousin(scene, obstacles);
    this.constellation = new Constellation(scene);
    this.proud = 0;
    this.wink = 0;
  }
  // world: { vehicle, speed, now, night, weather, satchel, camera, sound, shelter }, after the chair has moved.
  update(dt, world) {
    this.world = world;
    this.passenger.update(dt, world);
    this.balloon.update(dt, world);
    this.cousin.update(dt, world);
    this.constellation.update(dt, world);
    this.answer(dt, world);
  }
  answer(dt, { vehicle: s, night }) {
    if (s.proud !== this.proud) {
      this.proud = s.proud;
      if (night > 0.5 && this.wink <= 0) this.tower();
    }
    if (this.wink <= 0) return;
    this.wink -= dt;
    // A moment to notice, then a few seconds of flashbulbs.
    TOWER.wink = this.wink > 0 && this.wink < 8.5;
  }

  // Make one happen now, for tests: __game.eggs.pigeon()
  pigeon() {
    this.passenger.call(this.world);
  }
  red() {
    this.balloon.loose(this.world);
  }
  robot() {
    this.cousin.wake(this.world);
  }
  stars() {
    this.constellation.look = 1e3;
  }
  tower() {
    this.wink = 9;
  }
}
