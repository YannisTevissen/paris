import * as THREE from "./vendor/three.module.js";

// Between the Tower and the rooftops on its left, on clear nights, a rider among the stars.
// The stars are simply there. Stop and look up for a while and the lines draw themselves.
const AZIMUTH = -0.36,
  HEIGHT = 0.27,
  SIZE = 0.041,
  FAR = 1500;
// x towards the Tower, y up, brightness. The first seven are the wheel.
const STARS = [
  [0.05, 1, 0.7], [0.83, 0.55, 0.55], [0.95, -0.35, 0.8], [0.3, -0.98, 0.6], [-0.55, -0.86, 0.9], [-1, -0.08, 0.5], [-0.72, 0.7, 0.75],
  [0, 0, 0.5], [-0.62, 1.25, 0.7], [-0.86, 2.35, 1], [-0.5, 3.2, 1.25], [0.1, 1.75, 0.5], [0.85, 1.95, 0.6], [1.05, 1.3, 0.85], [1.62, 0.02, 0.6], [2.05, 0.06, 0.8], [1.45, -0.86, 0.45],
];
const LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [6, 8], [8, 9], [9, 10], [9, 11], [11, 12], [8, 13], [13, 14], [14, 15], [14, 16]];

export class Constellation {
  constructor(scene) {
    this.look = 0;
    this.shown = 0;
    this.uniforms = { light: { value: 0 }, drawn: { value: 0 }, clock: { value: 0 } };
    // On the dome, then turned to face its centre.
    const place = ([x, y]) => {
      const a = AZIMUTH + (x * SIZE) / Math.cos(HEIGHT),
        e = HEIGHT + (y - 1) * SIZE;
      return [Math.sin(a) * Math.cos(e) * FAR, Math.sin(e) * FAR, -Math.cos(a) * Math.cos(e) * FAR];
    };
    const points = new THREE.BufferGeometry(),
      lines = new THREE.BufferGeometry(),
      put = (g, name, list, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    put(points, "position", STARS.flatMap(place), 3);
    put(points, "look", STARS.flatMap(([, , b], i) => [b, i * 1.7, (i * 0.37) % 1]), 3);
    put(lines, "position", LINES.flatMap(([a, b]) => [...place(STARS[a]), ...place(STARS[b])]), 3);
    put(lines, "along", LINES.flatMap((_, i) => [i / LINES.length, (i + 1) / LINES.length]), 1);
    put(lines, "end", LINES.flatMap(() => [0, 1]), 1);
    const paint = (vertexShader, fragmentShader) =>
      new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.uniforms, vertexShader, fragmentShader });
    this.group = new THREE.Group();
    this.group.add(
      new THREE.Points(
        points,
        paint(
          `attribute vec3 look;uniform float clock;varying vec4 vStar;
 void main(){float shiver=1.+.22*sin(clock*(2.3+look.z*3.)+look.y*4.)*sin(clock*1.1+look.y);
  vStar=vec4(mix(vec3(.72,.84,1.),vec3(1.,.86,.68),step(.72,look.z)),look.x*shiver);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=4.+4.5*look.x;}`,
          "uniform float light;varying vec4 vStar;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vStar.rgb*vStar.w*light*(2.6*exp(-d*d*14.)+.16*exp(-d*d*3.)),1.);}"
        )
      ),
      new THREE.LineSegments(
        lines,
        paint(
          `attribute float along,end;varying vec2 vLine;void main(){vLine=vec2(along,end);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          // Short of the stars at either end, one line after the other.
          "uniform float light,drawn;varying vec2 vLine;void main(){float seen=smoothstep(vLine.x,vLine.x+.06,drawn*1.06);gl_FragColor=vec4(vec3(.5,.64,.95)*light*.26*seen*smoothstep(0.,.14,vLine.y)*smoothstep(0.,.14,1.-vLine.y),1.);}"
        )
      )
    );
    for (const m of this.group.children) {
      m.frustumCulled = false;
      m.userData.static = m.userData.far = true;
    }
    scene.add(this.group);
  }
  update(dt, { vehicle: s, night, weather, speed, camera, now }) {
    const u = this.uniforms,
      { smoothstep } = THREE.MathUtils,
      open = smoothstep(night, 0.7, 1) * (1 - smoothstep(weather.cloud, 0.42, 0.66)) * (1 - Math.min(1, weather.fog * 3));
    this.group.visible = open > 0.01;
    if (!this.group.visible) return;
    // Facing it, at rest: about seven seconds and the figure is there.
    const facing = Math.sin(s.yaw) * Math.sin(AZIMUTH) - Math.cos(s.yaw) * Math.cos(AZIMUTH) > 0.55;
    this.look = speed < 0.3 && facing ? this.look + dt : Math.min(this.look, 4) * Math.exp(-dt * 0.5);
    this.shown += (smoothstep(this.look, 3, 9) - this.shown) * (1 - Math.exp(-dt * (this.look > 3 ? 1.6 : 0.7)));
    u.light.value = open;
    u.drawn.value = this.shown;
    u.clock.value = now % 3600;
    this.group.position.copy(camera.position);
  }
}
