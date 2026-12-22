import * as THREE from "./vendor/three.module.js";
import { sunUniforms, SUN_LOOKUP } from "./shadows.js";
import { quality } from "./quality.js";

// Dust in the air, caught by the sun. A box of specks follows the camera and
// wraps round it; a speck in shadow goes out, so shafts of light sparkle a little.
const BOX = 13;

export function dustMotes(scene) {
  const count = quality.dust,
    spots = new Float32Array(count * 3);
  let seed = 11;
  for (let i = 0; i < spots.length; i++) spots[i] = (seed = (seed * 16807) % 2147483647) / 2147483647;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  const uniforms = {
    ...sunUniforms,
    toSun: { value: new THREE.Matrix4() },
    sunWay: { value: new THREE.Vector3() },
    light: { value: new THREE.Vector3() },
    time: { value: 0 },
    tall: { value: 720 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `${SUN_LOOKUP}
    uniform mat4 toSun;uniform vec3 sunWay,light;uniform float time,tall;varying vec3 tint;
    void main(){
      float id=position.x*61.+position.y*17.;
      vec3 drift=vec3(sin(time*.21+id),sin(time*.33+id*1.7)*.5-time*.02,cos(time*.17+id*2.3))*.35+vec3(time*.11,0.,time*.05);
      vec3 p=cameraPosition+(fract(position+(drift-cameraPosition)/${BOX.toFixed(1)})-.5)*${BOX.toFixed(1)};
      vec4 mv=viewMatrix*vec4(p,1.);float z=-mv.z;vec3 ray=normalize(p-cameraPosition);
      gl_Position=projectionMatrix*mv;
      float size=(.0022+.0026*fract(id*3.7))*projectionMatrix[1][1]*tall*.5/max(z,.3);
      gl_PointSize=clamp(size,1.4,5.);
      // Seen against the light, near but not in the eye, and turning over as it falls.
      float mu=max(0.,dot(ray,sunWay)),glint=.35+.65*pow(.5+.5*sin(time*(1.1+fract(id)*1.9)+id*9.),3.);
      float shown=smoothstep(1.2,2.4,z)*(1.-smoothstep(4.,${(BOX / 2).toFixed(1)},z))*min(1.,size*size*.5);
      tint=shown>0.&&mu>.3?light*sunOpen((toSun*vec4(p,1.)).xyz)*shown*glint*pow(mu,6.):vec3(0.);
    }`,
    fragmentShader: `varying vec3 tint;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;gl_FragColor=vec4(tint*(1.-r),1.);}`,
  });
  const dust = new THREE.Points(geometry, material);
  dust.frustumCulled = false;
  dust.renderOrder = 4;
  scene.add(dust);
  return (sun, way, time, height) => {
    // Rain and mist wash the air or hide what is in it.
    dust.visible = sun.intensity > 0.9 && way.y < 0.55;
    uniforms.toSun.value.copy(sun.shadow.matrix);
    uniforms.sunWay.value.copy(way);
    uniforms.light.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity * 0.09);
    uniforms.time.value = time;
    uniforms.tall.value = height;
  };
}
