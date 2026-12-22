import * as THREE from "./vendor/three.module.js";

// Whoever stands right in front of the lens dissolves in a fine dot pattern
// instead of filling the picture. It costs one test per pixel, needs no
// sorting and leaves shadows alone.
THREE.ShaderChunk.alphahash_fragment += /* glsl */ `
#ifdef NEAR_FADE
  {
    float seen = smoothstep(NEAR_FADE * 0.42, NEAR_FADE, length(vViewPosition));
    if (seen < 0.999 && seen < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  }
#endif
`;

// `reach` is the distance in metres at which things start to thin out.
export function nearFade(root, reach) {
  root.traverse((node) => {
    for (const m of [node.material ?? []].flat())
      if (m.isMeshStandardMaterial) m.defines = { ...m.defines, NEAR_FADE: reach.toFixed(2) };
  });
}
