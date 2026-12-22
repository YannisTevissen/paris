import * as THREE from "./vendor/three.module.js";
import { sunUniform } from "./materials.js";
import { pavement } from "./pavement.js";

// How light behaves on a person. One material covers skin, eyes, hair, woven
// and coated cloth, chosen per vertex by a `region` attribute:
//   x part (see PART), y palette slot (scalp amount on a head),
//   z kind of cloth, or mean brightness of a scanned garment, or skin oil,
//   w thinness of skin, or openness to the sky for cloth.
export const PART = { body: 0, head: 1, card: 2, cloth: 3, eye: 4, mouth: 5 };
export const SLOT = { skin: 0, hair: 1, top: 2, bottom: 3, shoes: 4, coat: 5, trim: 6, scarf: 7, hat: 8, bag: 9, hard: 10, glow: 11 };
export const KIND = { wool: 0, nylon: 1, knit: 2, leather: 3, hard: 4, fur: 5, canvas: 6, screen: 7 };
export const PALETTE = 12;

function tile(size, height, extra) {
  const h = new Float32Array(size * size),
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      data[o] = 128 + 127 * THREE.MathUtils.clamp(at(x - 1, y) - at(x + 1, y), -1, 1);
      data[o + 1] = 128 + 127 * THREE.MathUtils.clamp(at(x, y - 1) - at(x, y + 1), -1, 1);
      data[o + 2] = 255 * THREE.MathUtils.clamp(at(x, y), 0, 1);
      data[o + 3] = 255 * extra(x / size, y / size);
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
// Tiling value noise, so the maps repeat without a seam.
function lattice(seed) {
  const r = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  return (u, v, n) => {
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
    const f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g);
    const p = (m, k) => r(((m % n) + n) % n, ((k % n) + n) % n);
    return (p(i, j) * (1 - a) + p(i + 1, j) * a) * (1 - b) + (p(i, j + 1) * (1 - a) + p(i + 1, j + 1) * a) * b;
  };
}
let maps;
function detail() {
  if (maps) return maps;
  const n = lattice(1), m = lattice(9);
  // Two-over-two twill: floats of yarn stepping along a diagonal.
  const twill = (u, v) => {
    const x = u * 16, y = v * 16, over = (Math.floor(x) + Math.floor(y)) % 4 < 2;
    const a = Math.sin(Math.PI * (x % 1)), b = Math.sin(Math.PI * (y % 1));
    return 0.18 + 0.62 * (over ? a : b * 0.86) + 0.2 * n(u, v, 64);
  };
  // Skin: a mesh of fine creases round shallow pores.
  const pores = (u, v) => {
    let near = 9, next = 9;
    const x = u * 22, y = v * 22;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const a = Math.floor(x) + i, b = Math.floor(y) + j, c = ((a % 22) + 22) % 22, d = ((b % 22) + 22) % 22;
        const l = Math.hypot(a + n(c / 22, d / 22, 22) - x, b + m(c / 22, d / 22, 22) - y);
        if (l < near) (next = near), (near = l);
        else if (l < next) next = l;
      }
    return 0.75 * Math.min(1, (next - near) * 2.6) + 0.25 * n(u, v, 96);
  };
  // Slack cloth: long soft creases that cross at shallow angles.
  const crease = (u, v) => {
    const w = 0.12 * n(u, v, 3) + 0.05 * m(u, v, 7);
    const a = Math.sin((u * 3 + v * 2 + w * 6) * Math.PI * 2), b = Math.sin((v * 5 - u + w * 7) * Math.PI * 2);
    return 0.5 + 0.22 * a * Math.abs(a) + 0.16 * b * n(u, v, 5) + 0.12 * (m(u, v, 13) - 0.5);
  };
  maps = {
    crumple: tile(256, (u, v) => 6 * crease(u, v), (u, v) => crease(u, v)),
    weave: tile(256, twill, (u, v) => 0.5 * m(u, v, 90) + 0.3 * m(u, v, 31) + 0.2 * m(u, v, 9)),
    pores: tile(256, pores, (u, v) => 0.5 * n(u, v, 5) + 0.3 * n(u, v, 11) + 0.2 * n(u, v, 23)),
  };
  return maps;
}

const VERTEX = `
attribute vec4 region;
varying vec4 vRegion, vDye, vHair;
varying vec3 vTone, vAt;
varying vec2 vAtlas;
uniform vec3 sunward;
uniform vec4 skull;
uniform vec3 skullSize;
#ifdef CROWD
attribute vec4 joint, grip;
#define swatch(i) texelFetch(batchingTexture, ivec2(int(i), who), 0)
#else
uniform vec4 palette[${PALETTE + 2}];
#define swatch(i) palette[int(i)]
#endif
`;
// Blend three-row bone matrices, already in world space.
export const SKINNED = `
int who = int(getIndirectIndex(gl_DrawID));
vec4 row0 = vec4(0.), row1 = vec4(0.), row2 = vec4(0.);
for (int i = 0; i < 4; i++) {
  if (grip[i] <= 0.) continue;
  int x = ${PALETTE + 2} + int(joint[i]) * 3;
  row0 += grip[i] * texelFetch(batchingTexture, ivec2(x, who), 0);
  row1 += grip[i] * texelFetch(batchingTexture, ivec2(x + 1, who), 0);
  row2 += grip[i] * texelFetch(batchingTexture, ivec2(x + 2, who), 0);
}
mat4 batchingMatrix = transpose(mat4(row0, row1, row2, vec4(0., 0., 0., 1.)));
`;
// Loose hair cards take most of their shading from the round of the head, so
// a hundred crossing strips read as one head of hair.
const ROUND = `
#include <beginnormal_vertex>
if (region.x == ${PART.card}.) objectNormal = normalize(mix(objectNormal, normalize((position - skull.xyz) / skullSize), .75));
`;
// Hair lies flat under a hat.
const SHAPE = `
#include <begin_vertex>
vec4 state = swatch(${PALETTE});
if (state.x > .5 && (region.x == 2. || (region.x == 1. && region.y > 40.))) {
  vec3 d = (transformed - skull.xyz) / skullSize;
  float l = length(d);
  // Pressed flat inside, easing back to its own volume below the rim.
  float under = smoothstep(skull.w - .42, skull.w + .04, d.y - d.z * .34);
  if (l > .97) transformed = skull.xyz + d * (mix(l, .97, under) / l) * skullSize;
}
`;

const FRAGMENT = `
varying vec4 vRegion, vDye, vHair;
varying vec3 vTone, vAt;
varying vec2 vAtlas;
uniform sampler2D bodyMap, bodyBump, headMap, headBump, cardMap, weaveMap, poreMap, crumpleMap, streetMap;
uniform vec3 faceTone, weatherFilm;
uniform float hairMean, cardMean, fair, nightLight;
struct Tissue { float skin, hair, fuzz, thin, shine, glow; vec3 strand; };
Tissue tissue;
vec3 relief = vec3(0., 0., 1.);
float gloss = .9;
float light3(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec3 fleshTone(vec3 texel) {
  // Keep the scan's freckles and shading, move its overall tone.
  vec3 k = clamp(texel / faceTone, .12, 1.7);
  vec3 c = vTone * pow(k, vec3(.92));
  // Cold air brings blood to thin skin.
  return mix(c, c * vec3(1.13, .82, .8), tissue.thin * .62);
}
float line(float d, float w) { return 1. - smoothstep(w * .4, w, abs(d)); }
void dressCloth(int kind, vec2 uv, vec2 gx, vec2 gy, inout vec3 c) {
  // uv in metres: x round the body from the front, y up from the ground.
  if (kind == ${KIND.nylon}) {
    vec4 w = textureGrad(crumpleMap, uv * 4.3, gx * 4.3, gy * 4.3);
    relief.xy += (w.xy - .5) * .95;
    c *= .88 + .22 * w.a;
    gloss = .42 + .1 * w.a;
    tissue.shine = .75;
  } else if (kind == ${KIND.knit}) {
    vec2 k = uv * vec2(110., 85.);
    float rib = fract(k.x) * 2. - 1., v = fract(k.y + abs(rib) * .9);
    float keep = 1. - smoothstep(.25, .9, length(fwidth(k)));
    relief.xy += vec2(rib * .85, (v - .5) * .8) * keep;
    c *= mix(.9, .74 + .3 * (1. - rib * rib) * (.7 + .3 * v), keep);
    gloss = .96; tissue.fuzz = 1.; tissue.shine = .25;
  } else if (kind == ${KIND.leather}) {
    vec4 w = textureGrad(poreMap, uv * 9., gx * 9., gy * 9.);
    relief.xy += (w.xy - .5) * .9;
    gloss = .4 + .2 * w.a; tissue.shine = 1.;
    c *= .8 + .4 * w.a;
  } else if (kind == ${KIND.hard} || kind == ${KIND.screen}) {
    gloss = .28; tissue.shine = 1.2;
    if (kind == ${KIND.screen}) tissue.glow = 1.;
  } else if (kind == ${KIND.fur}) {
    vec4 w = textureGrad(weaveMap, uv * 5., gx * 5., gy * 5.);
    relief.xy += (w.xy - .5) * 2.4;
    c *= .45 + .9 * w.a;
    gloss = 1.; tissue.fuzz = 1.4; tissue.shine = .1;
  } else {
    float s = kind == ${KIND.canvas} ? 30. : 21.;
    vec4 w = textureGrad(weaveMap, uv * s, gx * s, gy * s), felt = textureGrad(weaveMap, uv * 3.3, gx * 3.3, gy * 3.3);
    relief.xy += (w.xy - .5) * (kind == ${KIND.canvas} ? 1.2 : 1.) + (felt.xy - .5) * .16 + (textureGrad(crumpleMap, uv * 1.3, gx * 1.3, gy * 1.3).xy - .5) * .5;
    c *= (.8 + .34 * w.b) * (.93 + .14 * felt.a);
    gloss = .93; tissue.fuzz = kind == ${KIND.canvas} ? .35 : 1.; tissue.shine = .4;
  }
}
void pattern(float code, vec2 uv, inout vec3 c, vec3 other) {
  float px = length(fwidth(uv));
  if (code < .5) return;
  if (code < 1.5) {
    // Herringbone.
    float k = 1. - smoothstep(.003, .012, px);
    float col = abs(fract(uv.x * 22.) - .5) * 2.;
    c = mix(c, other, (.1 + .34 * step(.5, fract(uv.y * 85. + col * 1.1))) * k + .24 * (1. - k));
  } else if (code < 2.5) {
    // A quiet overcheck.
    vec2 g = abs(fract(uv * vec2(9., 9.)) - .5);
    float w = max(.02, px * 9.);
    c = mix(c, other, .42 * max(1. - smoothstep(.02, .02 + w, g.x), 1. - smoothstep(.02, .02 + w, g.y)));
    c *= 1. - .16 * (step(.25, g.x) + step(.25, g.y)) * (1. - smoothstep(.02, .06, px));
  } else {
    // Broad stripes, for knits.
    float s = fract(uv.y * 9.);
    c = mix(c, other, smoothstep(.48, .5, s) * (1. - smoothstep(.98, 1., s)));
  }
}
`;
// Fills diffuse colour, relief and gloss for the pixel.
const SURFACE = `
vec2 gx = dFdx(vAtlas), gy = dFdy(vAtlas);
int part = int(vRegion.x + .5);
tissue = Tissue(0., 0., 0., 0., .5, 0., vec3(0.));
{
  vec3 c = vec3(1.);
  if (part == ${PART.body}) {
    vec3 texel = textureGrad(bodyMap, vAtlas, gx, gy).rgb;
    relief = textureGrad(bodyBump, vAtlas, gx, gy).xyz * 2. - 1.;
    if (vRegion.y < .5) {
      tissue.thin = vRegion.w / 255.;
      tissue.skin = 1.;
      c = fleshTone(texel);
      if (vDye.a > .5) { c = vDye.rgb * (.55 + .5 * light3(texel) / light3(faceTone)); tissue.skin = 0.; dressCloth(${KIND.wool}, vAtlas, gx, gy, c); }
      else { gloss = .52; vec4 w = textureGrad(poreMap, vAtlas * 11., gx * 11., gy * 11.); relief.xy += (w.xy - .5) * .5; tissue.shine = .7; }
    } else {
      float mean = vRegion.z / 255.;
      vec3 dyed = vDye.rgb * clamp(light3(texel) / max(mean * mean, .0016), .3, 2.1);
      c = mix(texel, dyed, vDye.a);
      int kind = vRegion.y > ${SLOT.shoes - 0.5} && vRegion.y < ${SLOT.shoes + 0.5} ? ${KIND.leather} : ${KIND.canvas};
      vec3 bump = relief;
      dressCloth(kind, vAtlas, gx, gy, c);
    }
  } else if (part == ${PART.head}) {
    vec3 texel = textureGrad(headMap, vAtlas, gx, gy).rgb;
    relief = textureGrad(headBump, vAtlas, gx, gy).xyz * 2. - 1.;
    tissue.thin = vRegion.w / 255.;
    float drop = 1. - texel.r / faceTone.r, scalp = vRegion.y / 255.;
    float grey = 1. - ((texel.r - texel.b) / texel.r) / ((faceTone.r - faceTone.b) / faceTone.r);
    float hair = scalp * max(max(smoothstep(.25, .55, drop), smoothstep(.3, .6, grey)), fair * smoothstep(.72, .98, scalp));
    tissue.hair = hair; tissue.skin = 1. - hair;
    vec4 w = textureGrad(poreMap, vAtlas * 15., gx * 15., gy * 15.);
    vec3 flesh = fleshTone(texel) * (.95 + .1 * w.b) * mix(vec3(1.05, .97, .96), vec3(.98, 1.01, 1.), w.a);
    c = mix(flesh, vHair.rgb * clamp(pow(light3(texel) / hairMean, .6), .5, 1.2), hair);
    relief.xy += (w.xy - .5) * .55 * (1. - hair);
    float oil = vRegion.z / 255.;
    gloss = mix(mix(.56, .33, oil) + .1 * (w.a - .5) - .08 * w.b, .5, hair);
    tissue.shine = mix(mix(.75, 1.15, oil), .5, hair);
  } else if (part == ${PART.card}) {
    vec4 texel = textureGrad(cardMap, vAtlas, gx, gy);
    diffuseColor.a = texel.a;
    c = vHair.rgb * clamp(pow(light3(texel.rgb) / cardMean, .6), .55, 1.7);
    tissue.hair = 1.; gloss = .5; tissue.shine = .5;
  } else if (part == ${PART.cloth}) {
    c = vDye.rgb;
    int kind = int(vRegion.z + .5), slot = int(vRegion.y + .5);
    if (slot == ${SLOT.coat} || slot == ${SLOT.scarf} || slot == ${SLOT.hat}) pattern(vDye.a, vAtlas, c, vHair.rgb);
    c *= mix(.35, 1., vRegion.w / 255.);
    dressCloth(kind, vAtlas, gx, gy, c);
  } else if (part == ${PART.eye}) {
    c = textureGrad(headMap, vAtlas, gx, gy).rgb * .8;
    gloss = .06; tissue.shine = 1.3; relief = vec3(0., 0., 1.);
  } else {
    c = textureGrad(headMap, vAtlas, gx, gy).rgb;
    gloss = .3; tissue.skin = 1.;
  }
  // Rain soaks shoulders and crowns first, snow settles on them.
  float open = smoothstep(.25, .85, normalize(vAt).y) * (part == ${PART.eye} ? 0. : 1.);
  float soak = weatherFilm.y * 1.6 * open * (1. - tissue.skin * .8);
  c *= 1. - .45 * clamp(soak, 0., 1.);
  gloss = mix(gloss, .35, clamp(soak, 0., 1.) * .5);
  diffuseColor.rgb = c;
}
`;
const NORMAL = `
{
  // Hair cards are lit like the head beneath, whichever side is seen.
  if (part == ${PART.card} && !gl_FrontFacing) normal = -normal;
  vec2 dU = dFdx(vAtlas), dV = dFdy(vAtlas);
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), N = normal;
  vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 t = a * dU.x + b * dV.x, s = a * dU.y + b * dV.y;
  float d = max(dot(t, t), dot(s, s)), k = d == 0. ? 0. : inversesqrt(d);
  float facing = gl_FrontFacing ? 1. : -1.;
  relief = normalize(vec3(relief.xy, max(relief.z, .2)));
  normal = normalize(t * k * relief.x * facing + s * k * relief.y * facing + N * relief.z);
  // Strands hang from the crown.
  vec3 down = normalize((viewMatrix * vec4(0., -1., 0., 0.)).xyz + .001);
  tissue.strand = normalize(down - N * dot(down, N) + relief.x * t * k * .25);
}
`;
// Skin lets red light through its shadow edge; cloth has a nap; hair shines
// along bands across the strands instead of in spots.
const LIGHT = `
void lightTissue(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 L = directLight.direction, V = geometryViewDir, N = geometryNormal, light = directLight.color;
  float nl = dot(N, L), lit = saturate(nl), nv = saturate(dot(N, V));
  vec3 diffuse = vec3(lit);
  if (tissue.skin > 0.) {
    vec3 w = vec3(.44, .17, .085);
    diffuse = mix(diffuse, saturate((nl + w) / ((1. + w) * (1. + w))), tissue.skin);
    #if NUM_DIR_LIGHTS > 0
    float s = saturate(light.g / max(directionalLights[0].color.g, .0001));
    light *= mix(vec3(1.), vec3(1.3, .93, .82), 3. * s * (1. - s) * tissue.skin);
    #endif
    diffuse += tissue.skin * tissue.thin * vec3(.85, .16, .07) * saturate(-nl * .8 + .25) * (.35 + .65 * pow(saturate(dot(-L, V)), 2.));
  }
  if (tissue.fuzz > 0.) diffuse = mix(diffuse, vec3(saturate((nl + .2) / 1.44)), .7 * min(1., tissue.fuzz));
  if (tissue.hair > 0.) diffuse = mix(diffuse, vec3(saturate((nl + .3) / 1.69)), tissue.hair);
  reflectedLight.directDiffuse += diffuse * light * BRDF_Lambert(material.diffuseColor);
  if (tissue.hair < .99) {
    vec3 spec = BRDF_GGX(L, V, N, material);
    if (tissue.skin > 0.) {
      PhysicalMaterial broad = material;
      broad.roughness = min(1., material.roughness * 1.7);
      spec = mix(spec, .62 * spec + .55 * BRDF_GGX(L, V, N, broad), tissue.skin);
    }
    reflectedLight.directSpecular += lit * light * spec * tissue.shine * (1. - tissue.hair);
  }
  if (tissue.hair > 0.) {
    vec3 H = normalize(L + V);
    float a = dot(normalize(tissue.strand + N * .12), H), b = dot(normalize(tissue.strand - N * .2), H);
    float wide = saturate(nl * .75 + .25);
    vec3 bands = vec3(.014) * pow(max(0., 1. - a * a), 60.) + material.diffuseColor * .3 * pow(max(0., 1. - b * b), 12.);
    reflectedLight.directSpecular += tissue.hair * wide * light * bands * (.4 + .6 * nv);
  }
  if (tissue.fuzz > 0.) {
    float rim = pow(1. - nv, 3.2);
    reflectedLight.directDiffuse += tissue.fuzz * rim * saturate(nl * .6 + .4) * light * (material.diffuseColor * .5 + .012);
  }
}
#undef RE_Direct
#define RE_Direct lightTissue
`;
const FINISH = `
#if NUM_DIR_LIGHTS > 0 || NUM_HEMI_LIGHTS > 0
{
  float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
  outgoingLight += diffuseColor.rgb * tissue.fuzz * edge * edge * edge * .22;
  // Pools of lamplight, and a cool lift off the night sky.
  vec3 at = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
  float pool = texture2D(streetMap, at.xz / 672. + .5).g, up = vAt.y;
  outgoingLight += nightLight * (diffuseColor.rgb * vec3(1., .56, .24) * pool * (.5 + .35 * up) + vec3(.034, .058, .094) * (.03 + .35 * edge * edge) * (.3 + diffuseColor.rgb));
  outgoingLight += tissue.glow * vec3(.55, .72, 1.) * (.12 + .75 * nightLight);
}
#endif
#include <opaque_fragment>
`;

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
blank.needsUpdate = true;

// `look`: the scan's maps, its average tones, and either `crowd` (palettes in
// the bone texture) or a `palette` of its own.
export function tissueMaterial(look) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.42 });
  m.alphaToCoverage = true;
  // Light reaches a little under the skin: look the shadow up just above it.
  m.shadowSide = THREE.FrontSide;
  const { weave, pores, crumple } = detail();
  const own = {
    bodyMap: { value: look.bodyMap ?? blank },
    bodyBump: { value: look.bodyBump ?? blank },
    headMap: { value: look.headMap ?? blank },
    headBump: { value: look.headBump ?? blank },
    cardMap: { value: look.cardMap ?? blank },
    weaveMap: { value: weave },
    poreMap: { value: pores },
    crumpleMap: { value: crumple },
    faceTone: { value: look.faceTone ?? new THREE.Color(0.45, 0.24, 0.16) },
    hairMean: { value: look.hairMean ?? 0.03 },
    cardMean: { value: look.cardMean ?? 0.03 },
    fair: { value: look.fair ? 1 : 0 },
    skull: { value: look.skull ?? new THREE.Vector4(0, -9, 0, 2) },
    skullSize: { value: look.skullSize ?? new THREE.Vector3(1, 1, 1) },
    sunward: sunUniform,
    weatherFilm: pavement.weatherFilm,
    nightLight: pavement.nightLight,
    streetMap: pavement.streetMap,
  };
  if (look.palette) own.palette = { value: look.palette };
  if (look.crowd) m.defines = { ...m.defines, CROWD: "" };
  m.userData.own = own;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>" + VERTEX)
      .replace("#include <batching_vertex>", look.crowd ? SKINNED : "")
      .replace("#include <beginnormal_vertex>", ROUND)
      .replace("#include <begin_vertex>", SHAPE)
      .replace(
        "#include <shadowmap_vertex>",
        `
        float soft = region.x == 0. && region.y > .5 ? .0 : region.x == 3. ? .0 : 1.;
        worldPosition.xyz += sunward * .028 * soft;
        #include <shadowmap_vertex>
        vRegion = region; vAtlas = uv;
        vTone = swatch(${SLOT.skin}).rgb;
        vHair = region.x == 3. ? swatch(${SLOT.trim}) : swatch(${SLOT.hair});
        vDye = region.x == 1. ? vec4(0.) : swatch(region.x == 0. && region.y < .5 ? ${SLOT.glow}. : region.y);
        vAt = inverseTransformDirection(transformedNormal, viewMatrix);`
      );
    shader.fragmentShader = shader.fragmentShader
      // Snow melts on faces and hands and falls off legs. It stays on hats, hair and shoulders.
      .replace("#include <common>", `#define SNOW_KEEP (vRegion.x > ${PART.eye - 0.5} || abs(vRegion.x - 1.5) > 1. && (abs(vRegion.y - ${SLOT.bottom + 0.5}) < .9 || vRegion.y > ${SLOT.hard - 0.5}) ? 0. : .8 - .8 * tissue.skin)\n#include <common>${FRAGMENT}`)
      .replace("#include <map_fragment>", SURFACE)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(gloss, .05, 1.);")
      .replace("#include <normal_fragment_maps>", NORMAL)
      .replace("#include <lights_physical_pars_fragment>", "#include <lights_physical_pars_fragment>" + LIGHT)
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        material.specularColor = vec3(mix(.036, .028, tissue.skin)) * min(1., tissue.shine * 1.4);
        material.specularF90 = mix(.35 + .5 * tissue.shine, .8, tissue.skin) * (1. - .6 * min(1., tissue.fuzz));`
      )
      .replace("#include <opaque_fragment>", FINISH);
  };
  m.customProgramCacheKey = () => "tissue" + (look.crowd ? "-crowd" : "");
  return m;
}
