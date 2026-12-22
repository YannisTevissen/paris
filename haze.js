import * as THREE from "./vendor/three.module.js";
import { bank, BANK, lampGlow } from "./fogbank.js";
// Aerial perspective for every fogged material. The air is denser near the
// ground, takes the colour of the horizon behind it and glows towards the sun.
// The arrays are shared by reference: three clones uniform values per material,
// but leaves typed arrays alone.
export const haze = {
  sun: new Float32Array([0, 1, 0]),
  // What the horizon adds to the fog colour: opposite the sun, towards it, and right beside it.
  glow: new Float32Array(9),
  // How fast it thins with height, where the ground lies, how much more it takes from blue than from red.
  shape: new Float32Array([1 / 90, 13, 1]),
};
// Bearings from the sun, in radians, at which `paintHaze` wants the light of the horizon.
export const HAZE_BEARINGS = [1.55, Math.PI, 0.6, 0];
// Whatever is far enough away must melt into the sky behind it, so the haze goes through the
// same steps as the sky dome does on its way to the screen: exposure, soft glare, blush.
export function paintHaze(fogColor, horizon, { gain, blush, overcast, direct, night, mist, falling, layer = 0 }) {
  // Drops and flakes scatter every colour alike. Rain and snow fall from dark clouds, but fog is as
  // bright as anything that stands in it.
  const drops = Math.max(mist, falling),
    level = gain * (1 - (0.28 * overcast + 0.16 * falling) * (1 - mist) + 0.12 * mist),
    // Low fog under an open sky keeps some of the colour of the morning, and glows towards the sun.
    dull = Math.max(0.5 * overcast, 0.92 * drops - 0.34 * layer),
    clear = 1 - drops,
    lit = Math.max(clear, 0.75 * layer);
  haze.shape[2] = clear;
  const [side, away, slant, sun] = horizon.map((c) => {
    const seen = c.map((v) => v * level),
      light = seen[0] * 0.2126 + seen[1] * 0.7152 + seen[2] * 0.0722,
      soft = 1 + Math.max(0, light - 0.62) * 0.62;
    return seen.map((v, k) => ((v * (1 - dull) + light * dull * [0.96, 1, 1.07][k]) / soft) * (1 + blush * clear * [0.07, -0.055, 0][k]));
  });
  fogColor.setRGB(...side.map((v, k) => v * 0.97 + night * ([0.05, 0.06, 0.1][k] * (1 - layer) + [0.034, 0.034, 0.044][k] * layer)));
  for (let k = 0; k < 3; k++) {
    const back = away[k] - side[k],
      near = sun[k] - side[k] - back,
      middle = slant[k] - side[k] - 0.68 * back,
      beside = (near * 0.56 - middle) / 0.46;
    haze.glow[k] = back * (1 - overcast) * lit;
    haze.glow[k + 3] = (near - beside) * direct * lit;
    haze.glow[k + 6] = beside * direct * lit;
  }
}
const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
 varying vec3 vHazeRay;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
 vHazeRay=transpose(mat3(viewMatrix))*mvPosition.xyz;
#endif`;
export const HAZE = `uniform vec3 fogColor;uniform float fogDensity;uniform vec3 hazeSun,hazeShape,hazeGlow[3];${BANK}
 // full: how much of the way to the horizon the ray has gone. The glare round the sun builds up last.
 vec3 hazeLight(vec3 ray,float full){float c=dot(ray,hazeSun),t=max(0.,c);return max(vec3(0.),fogColor+hazeGlow[0]*c*c+(hazeGlow[1]*t*t*t+hazeGlow[2]*pow(t,12.))*(.35+.65*full))+bankGlow(ray,full);}
 float hazeDepth(vec3 ray){float rise=ray.y*hazeShape.x,fall=abs(rise)>.001?(1.-exp(-rise))/rise:1.;
  return fogDensity*length(ray)*exp(-max(0.,cameraPosition.y+hazeShape.y)*hazeShape.x)*fall+bankDepth(ray);}
 float hazeAmount(vec3 ray){return 1.-exp(-hazeDepth(ray));}`;
C.fog_pars_fragment = `#ifdef USE_FOG
 varying vec3 vHazeRay;
 ${HAZE}
#endif`;
// Air scatters blue light first. Dark things turn blue-grey with distance and bright
// ones warm, before both melt into the horizon.
C.fog_fragment = `#ifdef USE_FOG
{
 vec3 clear=exp(-hazeDepth(vHazeRay)*(1.+hazeShape.z*vec3(-.2,0.,.26)));
 gl_FragColor.rgb=gl_FragColor.rgb*clear+hazeLight(normalize(vHazeRay),1.-clear.g)*(1.-clear);
}
#endif`;
export const hazeUniforms = {
  hazeSun: { value: haze.sun },
  hazeGlow: { value: haze.glow },
  hazeShape: { value: haze.shape },
  hazeBank: { value: bank },
  hazeLamp: { value: lampGlow },
};
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms.fogColor) Object.assign(lib.uniforms, hazeUniforms);
