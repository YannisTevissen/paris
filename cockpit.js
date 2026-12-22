import * as THREE from "./vendor/three.module.js";
import { pavement } from "./pavement.js";
const { damp, lerp } = THREE.MathUtils;

// What the rider touches: two arm pads, and on the right one the control box
// with its keys, its green lights and the joystick.
export const STICK = 0.064; // From the pivot to the top of the knob, metres.
const PADS = 0.3; // Arm pads to either side of the middle.
const REAR = 6; // The lamp that faces backwards, after the five of the gauge.
const GREEN = new THREE.Vector3(0.1, 1, 0.34);

// Every light on the box is drawn at once; each knows its number, 0 for the
// dim marks on the keys, 1 to 5 for the speed bars.
export function panelLights() {
  const m = new THREE.MeshStandardMaterial({ color: "#07120b", emissive: new THREE.Color(...GREEN), roughness: 0.25 });
  m.name = "screen";
  const gauge = (m.userData.gauge = { value: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.gauge = gauge;
    s.vertexShader =
      "attribute vec4 finish;varying float vLamp;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLamp=finish.w;");
    s.fragmentShader =
      "uniform float gauge;varying float vLamp;\n" +
      s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `totalEmissiveRadiance*=vLamp<.5?.3:vLamp>5.5?1.:mix(.05,1.,clamp(gauge-vLamp+1.,0.,1.));`
      );
  };
  m.customProgramCacheKey = () => "panel lights";
  return m;
}

export function buildCockpit(body, M, { pillow, pipe, piping, put }) {
  const flat = (g) => g.rotateX(-Math.PI / 2);
  const lamp = (parent, w, h, n, ...at) => {
    const g = pillow(w, h, 0.0022, { edge: 3.4, around: 16, rings: 6 });
    g.setAttribute("lane", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(n), 1));
    return put(parent, g, M.screen, ...at);
  };

  // Broad flat pads on bent posts, with a skirt between pad and seat.
  for (const s of [-1, 1]) {
    const long = s < 0 ? 0.138 : 0.176,
      z = s < 0 ? 0.034 : 0.066,
      x = s * PADS;
    put(body, flat(pillow(0.046, long, 0.021, { edge: 3.6, soft: 2.7, around: 48, rings: 16 })), M.leather, x, 0.8, z);
    put(body, flat(piping(0.0462, long, 0.002, 3.6, undefined, -0.006)), M.trim, x, 0.8, z);
    put(body, pipe([[s * 0.222, 0.437, -0.13], [s * 0.284, 0.47, -0.15], [s * 0.314, 0.62, -0.14], [s * 0.312, 0.745, -0.07], [x, 0.779, z]], 0.0115), M.graphite);
    put(body, pillow(0.125, 0.07, 0.006, { edge: 3.2, bend: (v) => (v.y -= 0.022 * (v.x / 0.125)) }), M.pearl, s * 0.276, 0.592, -0.01, 0, Math.PI / 2);
  }
  // A small pouch hangs under the free pad.
  put(body, pillow(0.082, 0.046, 0.02, { edge: 4.4, soft: 3, bend: (v) => (v.x *= 1 - (0.08 * v.y) / 0.046) }), M.leather, 0.316, 0.716, 0.066, 0, Math.PI / 2);
  put(body, pillow(0.083, 0.021, 0.0045, { edge: 3.4 }), M.trim, 0.338, 0.744, 0.066, 0, Math.PI / 2, 0);
  for (const z of [0.01, 0.122]) put(body, pillow(0.007, 0.03, 0.0025, { edge: 5, around: 16, rings: 6 }), M.trim, 0.334, 0.771, z, 0, Math.PI / 2);

  // The control box carries on where the right pad ends, a little further out
  // so that hand and lights show past the rider's elbow.
  const box = new THREE.Group();
  box.position.set(-0.382, 0.776, 0.262);
  box.rotation.x = -0.14;
  body.add(box);
  put(box, flat(pillow(0.041, 0.104, 0.021, { edge: 4.6, soft: 3.4, around: 56, rings: 18, bend: (v) => (v.x *= 1 - 0.12 * Math.max(0, v.y / 0.104) ** 2) })), M.trim);
  put(box, flat(piping(0.0405, 0.1035, 0.0014, 4.6, undefined, 0)), M.graphite);
  put(body, pipe([[-0.3, 0.776, 0.05], [-0.33, 0.75, 0.12], [-0.374, 0.748, 0.19], [-0.382, 0.76, 0.24]], 0.0095), M.graphite);
  for (let i = 0; i < 4; i++) {
    const x = -0.021 + i * 0.0152;
    put(box, flat(pillow(0.0058, 0.0075, 0.0032, { edge: 4, around: 20, rings: 8 })), M.graphite, x, 0.0205, -0.074);
    lamp(box, 0.0022, 0.0022, 0, x, 0.0225, -0.074, -Math.PI / 2);
  }
  // The gauge runs along the outer edge, leaning outwards and to the rear.
  for (let i = 0; i < 5; i++) lamp(box, 0.0042, 0.0068, i + 1, -0.0325, 0.0198, -0.05 + i * 0.0185, -Math.PI / 2, -0.42);
  lamp(box, 0.013, 0.0042, REAR, -0.019, 0.004, -0.1025, 0, Math.PI);

  const stick = new THREE.Group();
  stick.position.set(0, 0.016, 0.052);
  box.add(stick);
  const boot = [[0.024, 0], [0.0235, 0.004], [0.0185, 0.0075], [0.019, 0.0105], [0.0135, 0.014], [0.0138, 0.0165], [0.0085, 0.021], [0.006, 0.024]];
  put(stick, new THREE.LatheGeometry(boot.map(([r, y]) => new THREE.Vector2(r, y)), 28), M.trim);
  put(stick, new THREE.CylinderGeometry(0.0052, 0.0052, 0.03, 12), M.alloy, 0, 0.034, 0);
  const knob = [[0.001, 0.041], [0.0075, 0.042], [0.0115, 0.047], [0.0165, 0.0545], [0.017, 0.0595], [0.0135, 0.063], [0.001, STICK]];
  put(stick, new THREE.LatheGeometry(knob.map(([r, y]) => new THREE.Vector2(r, y)), 28), M.graphite);

  // Where the light of the box falls from, in the world, and how strongly.
  const glow = { value: new THREE.Vector4() },
    from = new THREE.Vector3();
  return {
    stick,
    glow,
    show(act, dt) {
      const night = pavement.nightLight.value,
        { gauge } = M.screen.userData;
      gauge.value = damp(gauge.value, act.pace, 7, dt);
      M.screen.emissiveIntensity = lerp(0.75, 2.6, night);
      box.localToWorld(from.set(-0.012, 0.05, -0.03));
      glow.value.set(from.x, from.y, from.z, night * (0.7 + gauge.value * 0.14));
    },
  };
}

// Sleeve, wrist and thigh catch the green of the box once it is dark. It costs
// a few sums on the rider's own pixels instead of one more lamp for the city.
export function catchGlow(root, glow) {
  root.traverse(({ material: m }) => {
    if (!/_body$/.test(m?.name)) return;
    const own = m.onBeforeCompile,
      key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, renderer) => {
      own(s, renderer);
      s.uniforms.panelGlow = glow;
      s.fragmentShader =
        "uniform vec4 panelGlow;\n" +
        s.fragmentShader.replace(
          "#include <opaque_fragment>",
          `vec3 toPanel=(viewMatrix*vec4(panelGlow.xyz,1.)).xyz+vViewPosition;
          outgoingLight+=diffuseColor.rgb*vec3(${GREEN.toArray().map((n) => n.toFixed(2))})*panelGlow.w*max(0.,.25+.75*dot(normal,normalize(toPanel)))/(1.+420.*dot(toPanel,toPanel));
          #include <opaque_fragment>`
        );
    };
    m.customProgramCacheKey = () => key + "glow";
  });
}
