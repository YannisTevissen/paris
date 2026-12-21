import * as THREE from "./vendor/three.module.js";
import { bakeLights, pavement } from "./pavement.js";
import { groundHeight } from "./terrain.js";

// Additive glare sits at each glass enclosure, depth-tested against intervening
// architecture. The core, scattering halo and outer glow share a single draw.
function halos(sources) {
  const vertices = [];
  for (const { x, y, z } of sources) vertices.push(x, y, z);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { nightLight: pavement.nightLight, viewport: { value: 720 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
    uniform float viewport;
    varying float density;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      float dist=max(.01,-mv.z);
      density=1.-smoothstep(65.,185.,dist);
      mv.xyz*=max(.05,1.-.24/dist);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(2.4*viewport*projectionMatrix[1][1]/dist,5.,440.);
    }`,
    fragmentShader: `
    uniform float nightLight;
    varying float density;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float r2=dot(p,p);
      float halo=.074*exp(-5.*r2)+.32*exp(-58.*r2)+2.4*exp(-390.*r2);
      gl_FragColor=vec4(vec3(1.,.51,.185)*halo*nightLight*density,1.);
    }`,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 3;
  points.onBeforeRender = (renderer, scene, camera, geometry, m) => {
    if (m === material)
      m.uniforms.viewport.value = renderer.getRenderTarget()?.height || renderer.domElement.height;
  };
  return points;
}
export function streetLights(scene, lamps) {
  const sources = lamps.map(({ x, z }) => ({ x, z, y: 3.78 + groundHeight(x, z) }));
  const glow = halos(sources);
  scene.add(glow);
  for (const s of [-1, 1]) {
    // Light spilling from the kiosks and the low architectural luminaires.
    sources.push({ x: s * 25.55, z: 68, y: groundHeight(s * 26, 68) + 1.87, r: 4.6, power: 0.19, color: 0xffae95 });
    sources.push({
      x: s * 3.1,
      z: 112.7,
      y: groundHeight(s * 3.1, 112.7) + 2.2,
      r: 6,
      power: 0.6,
      color: 0xffcf90,
    });
    sources.push({ x: s * 31, y: 3.26, z: 35, r: 7, power: 0.88, color: s < 0 ? 0xe4f6ff : 0xffc383 });
    for (const z of [18.8, 29.5, 40.3, 51.1])
      sources.push({ x: s * 22, y: groundHeight(s * 22, z) + 2.28, z, r: 5, power: 0.42 });
  }
  bakeLights(sources);
  const slots = Array.from({ length: 6 }, () => {
    const light = new THREE.PointLight(0xffbf79, 0, 19, 2);
    scene.add(light);
    return { light, source: null, gain: 0 };
  });
  let last = -1,
    near = [];
  return (camera, time, night) => {
    glow.visible = night > 0.001;
    if (night > 0 && time - last > 0.15) {
      last = time;
      for (const s of sources) s.d = (s.x - camera.position.x) ** 2 + (s.z - camera.position.z) ** 2;
      sources.sort((a, b) => a.d - b.d);
      near = sources.slice(0, slots.length);
    }
    for (const slot of slots) {
      const { light, source } = slot;
      if (!source || (!near.includes(source) && slot.gain < 0.03)) {
        slot.source = near.find((s) => !slots.some((o) => o.source === s));
        const s = slot.source;
        if (s) {
          light.position.set(s.x, s.y - 0.12, s.z);
          light.color.setHex(s.color ?? 0xffbd76);
        }
      }
      const s = slot.source;
      const target = s && near.includes(s) ? 1 - THREE.MathUtils.smoothstep(s.d, 12 ** 2, 26 ** 2) : 0;
      slot.gain = THREE.MathUtils.lerp(slot.gain, target, 0.23);
      light.intensity = night * slot.gain * 43 * (s?.power ?? 1);
    }
  };
}

export function ridingLights(rig) {
  const brake = [],
    front = [];
  // Lift the dark upholstery and paint at grazing angles under the blue
  // sky without adding another scene-wide light to every material.
  const rim = (shader) => {
    shader.uniforms.skyFill = pavement.nightLight;
    shader.fragmentShader =
      "uniform float skyFill;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float edgeLight = 1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.);
       outgoingLight += vec3(.034,.058,.094) * skyFill * (.085 + edgeLight * edgeLight);
       #include <opaque_fragment>
      `
      );
  };
  rig.traverse((o) => {
    if (
      o.material?.isMeshStandardMaterial &&
      /^(leather|plastic|paint|dark_metal|fabric|m014_body|m014_head)$/.test(o.material.name)
    )
      o.material.onBeforeCompile = rim;
    if (o.material?.name === "tail") brake.push(o.material);
    if (o.material?.name === "led") front.push(o.material);
  });
  const light = new THREE.SpotLight(0xfff2d8, 0, 17, 0.47, 0.72, 1.65);
  light.position.set(0, 0.43, 0.55);
  light.target.position.set(0, -0.52, 6.4);
  rig.add(light, light.target);
  return (vehicle) => {
    const night = pavement.nightLight.value;
    light.intensity = vehicle.state === "riding" ? 26 * night : 0;
    for (const m of front) m.emissiveIntensity = 0.3 + 3 * night;
    for (const m of brake) m.emissiveIntensity = vehicle.braking ? 5 : 0.28 + 1.6 * night;
  };
}
