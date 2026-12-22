import * as THREE from "./vendor/three.module.js";
import { readScan } from "./scan.js";
import { simplify } from "./simplify.js";
import { Store } from "./crowd.js";
import { BONES } from "./puppet.js";
import { PALETTE, SLOT } from "./skin.js";
import * as W from "./wardrobe.js";

// Dresses the scans for late December: which garments exist for each of them,
// and a different combination of build, face, colours and clothes per person.
const LOD = [0.3, 0.1, 0.045];
// Far off, legs make the walk; fingers and a chest under a coat do not show.
const worth = (bone) => (/Finger/.test(bone) ? 0.01 : /Thigh|Calf/.test(bone) ? 8 : /Foot|Toe|Pelvis/.test(bone) ? 2 : 0.4);

const value = BONES.map(worth);
export function buildCast(gltfs) {
  const store = new Store();
  const scans = gltfs.map((g) => {
    const info = readScan(g);
    info.sex = g.userData.sex ?? info.name[1];
    info.child = !info.parts.opacity;
    info.wear = tailor(info, store);
    return info;
  });
  const things = Object.fromEntries(["phone", "camera", "cup", "umbrella", "shopping", "cane", "suitcase", "stroller"].map((k) => [k, addCloth(store, W[k]())]));
  return { scans, store, things };
}
const addCloth = (store, c) => store.add(c, c.levels);

function tailor(info, store) {
  const M = W.measure(info),
    { body, head, opacity } = info.parts;
  const reduce = (m, floor, matters) => [m.index, ...simplify(m.position, m.index, LOD.map((k) => Math.max(floor, Math.round((k * m.index.length) / 3))), matters)];
  const bodyLevels = reduce(body, 260, (i) => value[body.main[i]]),
    base = store.count;
  store.add(body, []);
  const p = new THREE.Vector3();
  // The body without what a garment hides. Large triangles, far off, go as
  // soon as most of them is covered.
  const under = (...covers) => {
    const hidden = Uint8Array.from({ length: body.count }, (_, i) => {
      p.fromArray(body.position, i * 3);
      return covers.some((c) => c(p, body.main[i])) ? 1 : 0;
    });
    return bodyLevels.map((list, level) => {
      const keep = [], most = level > 1 ? 2 : 3;
      for (let i = 0; i < list.length; i += 3) if (hidden[list[i]] + hidden[list[i + 1]] + hidden[list[i + 2]] < most) keep.push(list[i], list[i + 1], list[i + 2]);
      return store.range(keep, base);
    });
  };
  // The polo shirt comes with shorts: too cold for that.
  const legs = info.name === "m002" ? W.trousers(M) : null,
    legCloth = legs && addCloth(store, legs.cloth);
  const looks = { none: [under(...(legs ? [legs.covers] : []))] };
  for (const style of Object.keys(W.COATS)) {
    const { cloth, covers } = W.coat(M, style);
    looks[style] = [under(covers, ...(legs ? [legs.covers] : [])), addCloth(store, cloth)];
  }
  if (legCloth) for (const list of Object.values(looks)) list.push(legCloth);
  const cards = opacity && store.add(opacity, [opacity.index, opacity.index, opacity.index, []]);
  return {
    looks,
    head: [store.add(head, reduce(head, 90)), ...(cards ? [cards] : [])],
    beanie: addCloth(store, W.beanie(info, false)),
    pompom: addCloth(store, W.beanie(info, true)),
    beret: addCloth(store, W.beret(info)),
    scarf: addCloth(store, W.scarf(M, false)),
    longscarf: addCloth(store, W.scarf(M, true)),
    glasses: addCloth(store, W.glasses(info, false)),
    backpack: addCloth(store, W.backpack(M)),
    crossbody: addCloth(store, W.crossbody(M)),
  };
}

// --- Colours ----------------------------------------------------------------
const hex = (list) => list.split(" ").map((h) => new THREE.Color("#" + h));
const SKIN = hex("d6a285 cf9775 c98f6c c0825d cf9a7c b87a55 a16945 8a5739 754731 5f3a28 b0744f d9ab8e");
const HAIR = hex("1c1512 2a1c14 3b2719 50361f 6b4a2d 8a6741 a3875c 14110f 7f7a74 a5a099 5f3620");
// What Paris wears in winter: mostly dark, with a few notes of colour.
const COAT = hex("1b1d22 22252c 2b2a2a 1f2a3a 3a3029 5c4a38 957a5a a18c74 4b4f52 6a6d6e 2f3b33 5a2328 6e3230 85898d b3a792 2b3d50 5f5333 84452f");
const DOWN = hex("16181c 1d2430 2f3a30 53262a 2d4460 8f7142 3b3d40 686c6f a9a59c 5f4656 2f504e 8a4635 1a1b1d 26282c");
const KID = hex("963434 b8873a 3a5c5c 3a5280 6b4262 46523a a55c3c 2b3550 8f5a66 3a3a3d");
const CLOTH = hex("e9e6df 2a2f3a 5b6470 7d6a55 8c2f33 3e5a49 b08a4a c9c3b5 38302b 4a5d7a 9a6e74 1e1f22");
const LEGS = hex("1c1f26 2a3547 3a4a63 25211f 4b4a48 6b5c48 16171a 4c5b70 857a66");
// Skirts and the tights under them share a dye.
const TIGHTS = hex("1a1a1d 25211f 16171a 33272a 3a3532 2a2320");
const SHOE = hex("17120f 2b1b12 4a2f1d 1b1b1d 6e5a45 d8d4cc 3a3a3c");
const KNIT = hex("6e2c2f b3a182 36435a 5c6450 8d9193 c4bdae 453a45 9a6240 212124 7d6873 47646a a88a52 3a3a3d 2c3038");
const BAG = hex("1d1e20 4c2f1f 7b5a3a 2d3b2f 5c1f22 8a8073 20304a 8f7147");

const rgba = (c, a = 0) => new THREE.Vector4(c.r, c.g, c.b, a);
export function wardrobe(cast, seed) {
  // Small repeatable random source, so the crowd is the same at every visit.
  let s = seed * 7919 + 17;
  const rnd = () => ((s = (s * 48271) % 2147483647), (s & 0xffff) / 0x10000);
  for (let i = 0; i < 5; i++) rnd();
  const pick = (list) => list[Math.floor(rnd() * list.length)],
    last = {};
  // Neighbours in the list never share a colour.
  const other = (key, list) => {
    let c = pick(list);
    for (let i = 0; i < 4 && c === last[key]; i++) c = pick(list);
    return (last[key] = c);
  };
  const vary = (c, k = 0.12) => c.clone().multiplyScalar(1 + (rnd() - 0.5) * 2 * k);
  let turn = 0;
  return function dress({ child = false, scan, coat, hat, neck, bag } = {}) {
    const pool = cast.scans.map((_, i) => i).filter((i) => cast.scans[i].child === child);
    const n = scan ?? pool[turn++ % pool.length],
      info = cast.scans[n],
      { wear } = info,
      woman = info.sex === "f";
    // Only a blazer, a tweed jacket or a thick cardigan will do without a coat.
    const warm = /f005|m004|f017/.test(info.name) ? ["none"] : [];
    const styles = child ? ["puffer", "puffer", "parka", "overcoat"] : [...(woman ? ["overcoat", "puffer", "overcoat", "parka", "peacoat"] : ["overcoat", "peacoat", "puffer", "parka", "puffer"]), ...warm];
    const style = coat ?? other("style" + n, styles),
      down = style === "puffer";
    const topper = hat ?? (rnd() < (child ? 0.75 : 0.36) ? (woman && rnd() < 0.3 ? "beret" : rnd() < (child ? 0.7 : 0.35) ? "pompom" : "beanie") : null),
      wrap = neck ?? (style === "parka" ? null : rnd() < 0.55 ? (rnd() < 0.5 ? "longscarf" : "scarf") : null),
      carry = bag ?? (child ? null : rnd() < 0.2 ? "backpack" : rnd() < (woman ? 0.4 : 0.16) ? "crossbody" : null);
    const wears = [...wear.looks[style], ...wear.head];
    for (const k of [topper, wrap, carry]) if (wear[k]) wears.push(wear[k]);
    if (!child && rnd() < 0.24) wears.push(wear.glasses);
    // Skin keeps close to the scan's own features; hair follows skin.
    const skin = vary(rnd() < 0.45 ? info.faceTone : other("skin", SKIN), 0.06),
      deep = skin.r + skin.g < 0.62;
    const old = info.name === "m004" || info.name === "m012";
    const hair = deep ? pick([HAIR[0], HAIR[7]]) : old && rnd() < 0.7 ? pick([HAIR[8], HAIR[9]]) : other("hair", HAIR.slice(0, 11));
    // Most of the street wears black, navy or charcoal.
    const cloth = child ? other("kid", KID) : other("coat" + n, rnd() < 0.45 ? COAT.slice(0, 5) : down ? DOWN : COAT),
      knit = other("knit", KNIT);
    const code = down || style === "parka" ? 0 : rnd() < 0.3 ? 1 : rnd() < 0.3 ? 2 : 0;
    const palette = Array.from({ length: PALETTE + 2 }, () => new THREE.Vector4(0.2, 0.2, 0.2, 0));
    palette[SLOT.skin] = rgba(skin);
    palette[SLOT.hair] = rgba(vary(hair));
    // Keep some garments exactly as photographed.
    palette[SLOT.top] = rgba(vary(other("top", CLOTH)), !child && rnd() < 0.3 ? 0 : 0.92);
    palette[SLOT.bottom] = rgba(vary(/f002|f011/.test(info.name) ? other("tights", TIGHTS) : other("legs", LEGS)), rnd() < 0.2 && !/f002|f005|f011/.test(info.name) ? 0 : 0.94);
    palette[SLOT.shoes] = rgba(vary(pick(woman ? SHOE.slice(0, 4) : SHOE)), 0.9);
    palette[SLOT.coat] = rgba(vary(cloth), code);
    palette[SLOT.trim] = rgba(style === "parka" ? new THREE.Color(0x8a7458) : cloth.clone().multiplyScalar(cloth.r > 0.2 ? 0.35 : 2.4));
    palette[SLOT.scarf] = rgba(vary(knit), rnd() < 0.3 ? 3 : 0);
    palette[SLOT.hat] = rgba(vary(rnd() < 0.4 ? knit : other("hat", KNIT)), topper !== "beret" && rnd() < 0.2 ? 3 : 0);
    palette[SLOT.bag] = rgba(vary(other("bag", BAG)));
    palette[SLOT.hard] = rgba(new THREE.Color(0x141416));
    // Gloves, on the slot the hands look at.
    palette[SLOT.glow] = rgba(vary(pick(KNIT), 0.1), rnd() < 0.4 ? 1 : 0);
    palette[PALETTE] = new THREE.Vector4(wear[topper] ? 1 : 0, 0, 0, 0);
    const build = {
      height: child ? 0.88 + rnd() * 0.2 : (woman ? 0.965 : 0.955) + rnd() * 0.095,
      girth: 0.94 + rnd() * 0.16,
      belly: 0.95 + Math.pow(rnd(), 2) * 0.22,
      head: 0.975 + rnd() * 0.05,
      face: [0.965 + rnd() * 0.07, 0.97 + rnd() * 0.06, 0.95 + rnd() * 0.1],
    };
    return { scan: n, info, wears, palette, build, size: build.height * (info.rig.at.Head.y / 1.587), style, sex: info.sex, child };
  };
}

