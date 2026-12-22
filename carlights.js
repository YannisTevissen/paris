import * as THREE from "./vendor/three.module.js";
import { BANK } from "./fogbank.js";
import { hazeUniforms } from "./haze.js";
import { pavement } from "./pavement.js";
import { grade } from "./terrain.js";

// What car lamps do to the evening around them: a glare that swells when they
// look at you, and a pool of light that lies on the road and follows it.
const REACH = [1.2, 2.4, 4, 6.2, 9, 12.5],
  ACROSS = [-1, -0.5, 0, 0.5, 1];
const COLS = ACROSS.length,
  ROWS = REACH.length;

export class CarLights {
  constructor(scene, cars) {
    this.cars = cars;
    this.points = glare(cars.length * 4);
    this.pools = pools(cars.length);
    scene.add(this.points, this.pools);
    // One frame's delay is nothing; one update a frame is enough.
    this.points.onBeforeRender = (renderer) => {
      this.points.material.uniforms.viewport.value = renderer.getRenderTarget()?.height || renderer.domElement.height;
      this.follow();
    };
  }
  follow() {
    const night = pavement.nightLight.value,
      at = this.points.geometry.attributes,
      ground = this.pools.geometry.attributes.position;
    this.pools.visible = night > 0.02;
    this.cars.forEach(({ shape, type, x, z, dx, dz }, n) => {
      const { L, W } = type,
        out = W / 2 - 0.27;
      for (let k = 0; k < 4; k++) {
        const ahead = k < 2 ? 1 : -1,
          side = k % 2 ? out : -out,
          e = ahead * (L / 2 - 0.12),
          i = n * 4 + k;
        at.position.setXYZ(i, x + dx * e - dz * side, shape.y + (L > 8 ? (ahead > 0 ? 0.63 : 1.25) : type.belt(e) - (ahead > 0 ? 0.07 : 0.13)), z + dz * e + dx * side);
        at.aim.setXYZ(i, dx * ahead, dz * ahead, k < 2 ? 1 : 0);
      }
      if (!this.pools.visible) return;
      for (let j = 0; j < ROWS; j++)
        for (let i = 0; i < COLS; i++) {
          const f = L / 2 + REACH[j] - 1,
            s = ACROSS[i] * (0.9 + REACH[j] * 0.27),
            px = x + dx * f - dz * s,
            pz = z + dz * f + dx * s;
          ground.setXYZ((n * ROWS + j) * COLS + i, px, grade(px, pz) - 0.1, pz);
        }
    });
    at.position.needsUpdate = at.aim.needsUpdate = true;
    if (this.pools.visible) ground.needsUpdate = true;
  }
}

function glare(count) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("aim", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { nightLight: pavement.nightLight, viewport: { value: 720 }, ...hazeUniforms },
      vertexShader: `
        ${BANK}
        attribute vec3 aim;
        uniform float viewport,nightLight;
        varying vec3 vTone;
        void main(){
          vec3 to=cameraPosition-position;
          float d=length(to),face=max(dot(to.xz/d,aim.xy),0.);
          // Low beams are hooded: full strength only near their own axis.
          float power=aim.z>.5?mix(.18,1.,pow(face,7.))*step(.02,face):.42*face;
          vTone=(aim.z>.5?vec3(1.,.93,.8):vec3(1.,.07,.04))*power*nightLight*exp(-d*.006-bankDepth(-to));
          vec4 mv=modelViewMatrix*vec4(position+to/d*.28,1.);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(viewport*(aim.z>.5?1.5:.75)*projectionMatrix[1][1]*.5/d,2.,190.)*step(.004,power*nightLight);
        }`,
      fragmentShader: `
        varying vec3 vTone;
        void main(){
          vec2 p=gl_PointCoord-.5;float r=length(p)*2.;
          if(r>1.)discard;
          float core=exp(-r*r*46.)*.9,halo=pow(1.-r,3.)*.2;
          gl_FragColor=vec4(vTone*(core+halo),1.);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  points.name = "cars-glare";
  points.frustumCulled = false;
  points.userData.static = true;
  points.renderOrder = 4;
  return points;
}

function pools(count) {
  const g = new THREE.BufferGeometry(),
    uv = [],
    index = [];
  for (let n = 0; n < count; n++)
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        uv.push(ACROSS[i], REACH[j]);
        if (!i || !j) continue;
        const a = (n * ROWS + j) * COLS + i;
        index.push(a, a - 1, a - COLS, a - COLS, a - 1, a - COLS - 1);
      }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * ROWS * COLS * 3), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const material = new THREE.ShaderMaterial({
    uniforms: { nightLight: pavement.nightLight },
    vertexShader: "varying vec2 vUv,vRoad;varying float far;void main(){vUv=uv;vRoad=position.xz;vec4 p=modelViewMatrix*vec4(position,1.);far=-p.z;gl_Position=projectionMatrix*p;}",
    fragmentShader: `
      uniform float nightLight;varying vec2 vUv,vRoad;varying float far;
      float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      float grit(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float d=vUv.y,x=vUv.x*(.9+d*.27);
        // Two beams that melt into one, with the kink of a dipped lamp.
        float wide=.42+d*.17;
        float beams=exp(-pow((x-.55)/wide,2.))+exp(-pow((x+.55)/wide,2.));
        float along=smoothstep(1.2,3.2,d)*(1.-smoothstep(5.5,12.3,d-x*.5))/(1.+d*.16);
        // Low light picks out every stone of the asphalt, and its worn patches.
        float stone=mix(1.,.35+1.3*grit(vRoad*85.),exp(-far*.16))*(.72+.56*grit(vRoad*1.7));
        gl_FragColor=vec4(vec3(1.,.9,.72)*beams*along*stone*(1.-smoothstep(.55,1.,abs(vUv.x)))*nightLight*.17*exp(-far*.006),1.);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  material.userData.ground = true;
  const mesh = new THREE.Mesh(g, material);
  mesh.name = "cars-pools";
  mesh.frustumCulled = false;
  mesh.userData.static = true;
  mesh.renderOrder = 1;
  return mesh;
}
