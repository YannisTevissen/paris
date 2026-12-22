// The place itself: ground heights, streets, stairs, stations, weather and puddles.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./three.mjs";
const THREE = await load("vendor/three.module.js");
const { Weather, parisConditions } = await load("weather.js");
const { surfaceAt, pavement, wetness, bakeLights } = await load("pavement.js");
const { segment, nearbyObstacles } = await load("contacts.js");
const { stations, activity, shelter } = await load("district.js");
const { COLUMNS } = await load("ads.js");
const { trips } = await load("carlanes.js");
const { drape } = await load("contours.js");
const { groundHeight, baseHeight, carriageway, inPool, grade, poolGrade, wells, wellDepth, stair } = await load("terrain.js");
const { strolls, turfAt, AREA } = await load("park-plan.js");

test("Paris weather codes tell cloud, fog, rain and snow apart", () => {
  const data = { temperature_2m: 9.2, wind_speed_10m: 18, wind_direction_10m: 133, cloud_cover: 94, precipitation: 0 };
  for (const [code, kind] of [[3, "clouds"], [45, "fog"], [61, "rain"], [71, "snow"], [81, "rain"], [86, "snow"], [95, "rain"]]) {
    const sample = parisConditions({ current: { ...data, weather_code: code } });
    assert.equal(sample.kind, kind);
    assert.equal(sample.wind, 5);
    assert(!(sample.rain && sample.snow));
  }
  assert.throws(() => parisConditions({ current: { ...data, weather_code: null } }));
});
test("rain makes the street slippery and it dries slowly", () => {
  const sky = Object.create(Weather.prototype);
  Object.assign(sky, { controls: [], ground: 0, mode: "live" });
  sky.choose("clear");
  sky.state = { ...sky.target, clock: 0 };
  sky.update(1);
  const road = () => surfaceAt(0, 26, false, 0, 0);
  const dry = road();
  sky.choose("rain");
  for (let i = 0; i < 80; i++) sky.update(0.1);
  const soaked = road();
  assert(soaked.grip < dry.grip && soaked.wet > dry.wet);
  sky.choose("clear");
  for (let i = 0; i < 30; i++) sky.update(0.1);
  assert(sky.state.rain < 0.01 && road().wet > dry.wet, "still damp after three seconds");
  pavement.weatherFilm.value.set(1, 0, 0);
});
test("tyres, spray and shaders read the same puddles, and most of the esplanade is dry", () => {
  const sky = Object.create(Weather.prototype);
  Object.assign(sky, { controls: [], ground: 0, mode: "clear" });
  sky.choose("after");
  sky.state = { ...sky.target, clock: 0 };
  for (let i = 0; i < 600; i++) sky.update(0.1);
  let wet = 0,
    all = 0;
  for (let x = -20; x <= 20; x += 0.5)
    for (let z = -25; z <= 60; z += 0.5) {
      const s = surfaceAt(x, z, false, 0, 0);
      assert.equal(s.wet, wetness(x, z));
      wet += s.wet > 0.6;
      all++;
    }
  assert(wet > 0, "some puddles are left");
  assert(wet / all < 0.12, `${((100 * wet) / all).toFixed(1)}% of the esplanade is under water`);
  const before = wetness(0, 26);
  bakeLights([{ x: 0, z: 26 }]);
  assert.equal(wetness(0, 26), before, "lamp light never wets the ground");
});
test("every kind of ground has a name and sane numbers", () => {
  const seen = new Set();
  for (let x = -200; x <= 200; x += 7)
    for (let z = -225; z <= 270; z += 5) {
      const y = groundHeight(x, z),
        s = surfaceAt(x, z, inPool(x, z), y, y);
      seen.add(s.kind);
      assert(Number.isFinite(y) && s.grip > 0.3 && s.grip <= 1 && s.wet >= 0 && s.wet <= 1 && s.rough >= 0, `${x}, ${z}`);
    }
  for (const kind of ["water", "grass", "gravel", "road", "stone"]) assert(seen.has(kind), kind);
});
test("the métro line is a loop and every exit is on dry pavement", () => {
  const visited = new Set();
  let station = stations[0];
  for (let i = 0; i < stations.length; i++) {
    visited.add(station.name);
    station = activity(station.x, station.z).to;
    const [x, z] = station.exit;
    assert(!shelter(x, z));
    assert(!activity(x, z)?.to, "you do not leave by the stairs you arrive at");
    assert(Math.abs(baseHeight(x, z)) < 0.02);
    assert(!carriageway(x, z));
  }
  assert.equal(visited.size, 6);
  assert.equal(station, stations[0]);
});
test("the métro stairs go down step by step and stop at a landing", () => {
  for (const { x, z, a, b } of wells) {
    let last = 0;
    for (let d = 0; d < stair.length; d += 0.02) {
      const depth = wellDepth(x - d * a, z - d * b);
      assert(depth > last - 0.05 && depth < last + stair.rise * 1.5);
      last = depth;
    }
    assert(Math.abs(last - stair.count * stair.rise) < 0.25);
    assert.equal(wellDepth(x + 0.5 * a, z + 0.5 * b), 0);
  }
});
test("the poster columns can be read from near and not from afar", () => {
  for (const { x, z } of COLUMNS) assert.equal(activity(x + 2.5, z).posters, true);
  assert(!activity(0, 68));
});
test("the terrace, kerbs, garden slopes and fountain keep their surveyed heights", () => {
  assert.equal(groundHeight(0, 26), 0);
  assert(grade(-150, 90) < grade(150, 90) - 3);
  for (const z of [-209, -173, -140, -117, -97]) for (const x of [-10, 0, 10]) assert(Math.abs(groundHeight(x, z) + 13 - poolGrade) < 1e-5);
  for (let z = 50; z < 282; z += 0.75) assert(Math.abs(grade(43, z) - grade(43, z + 0.75)) < 0.2);
  assert(inPool(0, -158) && !inPool(0, -80));
});
test("what you see and what the wheels feel are the same slope", () => {
  const g = drape(new THREE.PlaneGeometry(43, 54).rotateX(-Math.PI / 2).translate(-104, 0, 95)),
    p = g.attributes.position;
  assert(g.index.count > 300);
  for (let i = 0; i < g.index.count; i += 3) {
    const c = new THREE.Vector3();
    for (let j = 0; j < 3; j++) c.add(new THREE.Vector3().fromBufferAttribute(p, g.index.getX(i + j)));
    c.divideScalar(3);
    assert(Math.abs(grade(c.x, c.z) - c.y) < 0.00001);
  }
});
test("the lookup keeps moving actors and both sides of long walls", () => {
  const dynamic = { x: 22, z: 150, w: 0.6, d: 0.6, actor: true },
    wall = segment({ h: 2 }, -46, -34, 46, -34, 0.32),
    far = { x: 40, z: 190, w: 26, d: 18 },
    lookup = nearbyObstacles([dynamic, wall, far]);
  for (const x of [-47, 0, 47]) {
    dynamic.x = x;
    dynamic.z = -36;
    const list = lookup(x, -35);
    assert(list.includes(wall) && list.includes(dynamic) && !list.includes(far));
  }
  assert(lookup(26, 186).includes(far));
});
test("the park's walks are gravel, inside the park, and never through a wall of turf", () => {
  let on = 0,
    all = 0;
  for (const { points } of strolls)
    for (const [x, z] of points) {
      assert(x > AREA.x0 - 4 && x < AREA.x1 + 4 && z > AREA.z0 - 4 && z < AREA.z1 + 8, `${x}, ${z}`);
      on += turfAt(x, z) < 0.3;
      all++;
    }
  assert(on / all > 0.9, `${((100 * on) / all).toFixed(0)}% of the walks are on paths`);
});
test("both flanks of every car stay on the asphalt", () => {
  let off = 0,
    all = 0;
  for (const { at } of trips())
    for (let i = 1; i < at.length; i++) {
      const [x, z] = at[i],
        dx = x - at[i - 1][0],
        dz = z - at[i - 1][1],
        n = Math.hypot(dx, dz) || 1;
      if (Math.hypot(x, z - 120) > 130) continue; // Beyond the last houses.
      for (const s of [-0.9, 0.9]) {
        off += !carriageway(x + (s * dz) / n, z - (s * dx) / n);
        all++;
      }
    }
  assert(all > 500 && off / all < 0.01, `${off} of ${all} points are off the road`);
});

test("no tree stands on the great stairs", async () => {
  const { onStairs } = await import("../avenues.js");
  const { map } = await import("../geodata.js");
  assert.equal(map.trees.filter(([x, z]) => onStairs(x, z)).length, 0);
});
