import * as THREE from './vendor/three.module.js';
import { quality } from './quality.js';
import { takesSnow, snowUniforms } from './snowcover.js';
// Drifting cloud shadows: the sun's direct light is dimmed by a slowly moving noise field in world
// space, inside three's shared lighting chunk, so every lit surface darkens consistently while the
// sky's ambient light is untouched.
export const cloudUniform={value:0};
export const CLOUD=`uniform float cloudTime;
float cloudHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cloudNoise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(cloudHash(i),cloudHash(i+vec2(1,0)),u.x),mix(cloudHash(i+vec2(0,1)),cloudHash(i+vec2(1,1)),u.x),u.y);}
float cloudShade(vec3 viewPos){vec3 world=cameraPosition+transpose(mat3(viewMatrix))*viewPos;vec2 p=world.xz/70.+vec2(cloudTime*.03,cloudTime*.012);
 float n=cloudNoise(p)*.55+cloudNoise(p*2.13+5.2)*.3+cloudNoise(p*4.37+1.7)*.15;return mix(.62,1.,smoothstep(.44,.58,n));}
`;
const C=THREE.ShaderChunk;
C.lights_pars_begin=C.lights_pars_begin.replace('#if NUM_DIR_LIGHTS > 0',CLOUD+'#if NUM_DIR_LIGHTS > 0');
// Keep apart what the sun gives, for the passes that shade one kind of light and
// not the other, and add what sunny stone throws back on the sides in shade.
C.lights_fragment_begin=C.lights_fragment_begin
 .replace('getDirectionalLightInfo( directionalLight, directLight );','getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= cloudShade( geometryPosition );')
 .replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',`#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
 #define SUN_PART
 vec3 sunPart = reflectedLight.directDiffuse + reflectedLight.directSpecular;`)
 .replace('#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )',`#ifdef SUN_PART
 sunPart = reflectedLight.directDiffuse + reflectedLight.directSpecular - sunPart;
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )`)
 .replace('vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );',`vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
 #if defined( SUN_PART ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  if ( receiveShadow ) irradiance += sunBounce() * directionalLights[ 0 ].color;
 #endif`);
C.opaque_fragment+=`
#if defined( OPAQUE ) && defined( SUN_PART )
 gl_FragColor.a = 1. - clamp( dot( sunPart, vec3( .3, .6, .1 ) ) / max( dot( outgoingLight, vec3( .3, .6, .1 ) ), 1e-4 ), 0., 1. );
#endif`;
// Three uses onBeforeCompile's source as the default shader cache key. Preserve
// it before wrapping, or the renderer can reuse the wrong material's program.
export function applyClouds(scene) {
  scene.traverse((o) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      // Multisampling turns the ragged edge of a cut-out into partial coverage.
      if (m.alphaTest > 0 && !m.transparent && quality.samples) m.alphaToCoverage = true;
      if (m.userData.clouds || m.isMeshBasicMaterial || m.isPointsMaterial || m.isSpriteMaterial) continue;
      m.userData.clouds = true;
      takesSnow(o, m);
      const prev = m.onBeforeCompile;
      if (m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey) {
        const key = m.customProgramCacheKey();
        m.customProgramCacheKey = () => key;
      }
      m.onBeforeCompile = function (shader, renderer) {
        prev.call(this, shader, renderer);
        shader.uniforms.cloudTime = cloudUniform;
        snowUniforms(shader);
      };
    }
  });
}
