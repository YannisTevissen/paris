// What a knock sounds like, and that a browser without sound still rides.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./three.mjs";
const { Sound, matterOf } = await load("sound.js");

test("things sound like what they are made of", () => {
  for (const [label, matter] of [["Banc", "wood"], ["Barrière de chantier", "metal"], ["Car impact", "metal"], ["Vitre d'abribus", "glass"], ["Haie d'ifs", "leaves"], ["Muret", "stone"], ["cone", "plastic"], ["bin", "metal"], ["Chaise de jardin", "wood"], [undefined, "stone"]])
    assert.equal(matterOf(label), matter, label);
});
test("no sound card, no trouble", () => {
  const sound = new Sound({ trees: [[1, 2]] });
  sound.wake();
  sound.knock(5, "Banc");
  sound.land(3, "stone");
  sound.hop();
  sound.update(1 / 60, {});
  sound.toggle();
  assert.equal(sound.on, false);
  assert.deepEqual(sound.world.trees, [{ x: 1, z: 2 }]);
});
