import * as THREE from "./vendor/three.module.js";
import { sunUniform } from "./materials.js";

// How a fallen plane-tree leaf looks: eight painted leaves on one sheet, and a
// mesh that curls, cups and twists in the vertex shader so no two are alike.
let seed = 911;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const between = (a, b) => a + (b - a) * rand();
const CELL = 256;

// Lobes from left to right: direction from the stalk, length.
const FIVE = [
  [-1.6, 0.52],
  [-0.82, 0.88],
  [0, 1],
  [0.82, 0.88],
  [1.6, 0.52],
];
const THREE_LOBES = [
  [-1.02, 0.8],
  [0, 1],
  [1.02, 0.8],
];
// Ground colour, vein colour, colour of the dead margin.
const PAINT = [
  ["#bd924a", "#dcc48c", "#6e4a28"],
  ["#a07a4e", "#c7a67c", "#5c4029"],
  ["#aa9a4e", "#d6cb8e", "#75572e"],
  ["#8a6542", "#b39270", "#4b3422"],
  ["#c9ab64", "#ead9ac", "#87602f"],
  ["#86803f", "#c0b980", "#654c26"],
  ["#a06d42", "#c99f74", "#553722"],
  ["#755439", "#9e7d5e", "#3d2b1d"],
];
function outline(lobes) {
  const pts = [];
  lobes.forEach(([a0, l0], i) => {
    const a = a0 + between(-0.05, 0.05),
      l = l0 * between(0.92, 1.05),
      at = (along, across) => [Math.sin(a) * along * l + Math.cos(a) * across * l, Math.cos(a) * along * l - Math.sin(a) * across * l];
    const wide = lobes.length === 3 ? 1.25 : 1;
    // Coarse teeth climb to a drawn-out point on either side.
    const teeth = [
      [0.55, 0.24],
      [0.62, 0.17],
      [0.74, 0.17],
      [0.8, 0.095],
      [0.88, 0.075],
    ];
    for (const [u, v] of teeth) pts.push(at(u * between(0.97, 1.03), -v * wide * between(0.88, 1.12)));
    pts.push(at(1, 0));
    for (const [u, v] of teeth.reverse()) pts.push(at(u * between(0.97, 1.03), v * wide * between(0.88, 1.12)));
    const next = lobes[i + 1];
    if (next) {
      const m = (a0 + next[0]) / 2,
        r = 0.43 * (l0 + next[1]) * 0.5 * between(0.9, 1.12);
      pts.push([Math.sin(m) * r, Math.cos(m) * r]);
    }
  });
  return pts;
}
function leafSheet() {
  const sheet = () => {
    const c = document.createElement("canvas");
    c.width = CELL * 4;
    c.height = CELL * 2;
    return c.getContext("2d", { willReadFrequently: true });
  };
  const paint = sheet(),
    mask = sheet();
  mask.fillStyle = "#000";
  mask.fillRect(0, 0, CELL * 4, CELL * 2);
  PAINT.forEach(([ground, vein, dead], i) => {
    const lobes = i % 3 === 2 ? THREE_LOBES : FIVE,
      points = outline(lobes),
      X = (i % 4) * CELL,
      Y = Math.floor(i / 4) * CELL,
      scale = CELL * 0.66,
      ox = X + CELL / 2,
      oy = Y + CELL * 0.75;
    const trace = (g) => {
      g.beginPath();
      points.forEach(([x, y], k) => {
        const px = ox + x * scale * 0.86,
          py = oy - y * scale;
        if (!k) {
          g.moveTo(ox, oy + 3);
          g.quadraticCurveTo(ox + x * scale * 0.3, oy - y * scale * 0.2 + 8, px, py);
        } else {
          // Margins sag inwards between the teeth.
          const [u, v] = points[k - 1],
            mx = ((x + u) / 2) * 0.965,
            my = ((y + v) / 2) * 0.965;
          g.quadraticCurveTo(ox + mx * scale * 0.86, oy - my * scale, px, py);
        }
      });
      g.closePath();
    };
    const stalk = (g, colour, width) => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(ox, oy);
      g.quadraticCurveTo(ox + bend * 0.3, oy + CELL * 0.1, ox + bend, oy + CELL * 0.22);
      g.stroke();
    };
    const bend = between(-26, 26);
    paint.save();
    paint.beginPath();
    paint.rect(X, Y, CELL, CELL);
    paint.clip();
    paint.fillStyle = ground;
    paint.fillRect(X, Y, CELL, CELL);
    trace(paint);
    paint.save();
    paint.clip();
    // Blotches first, then the margin dying back from the edge.
    for (let k = 0; k < 70; k++) {
      const x = X + rand() * CELL,
        y = Y + rand() * CELL,
        r = between(8, 34),
        glow = paint.createRadialGradient(x, y, 0, x, y, r);
      const c = rand() < 0.4 ? vein : dead;
      glow.addColorStop(0, c + (rand() < 0.5 ? "30" : "1c"));
      glow.addColorStop(1, c + "00");
      paint.fillStyle = glow;
      paint.fillRect(X, Y, CELL, CELL);
    }
    for (const [w, a] of [
      [34, "1c"],
      [22, "26"],
      [12, "38"],
      [6, "60"],
      [2.5, "90"],
    ]) {
      trace(paint);
      paint.strokeStyle = dead + a;
      paint.lineWidth = w;
      paint.stroke();
    }
    const rib = (x0, y0, a, l, w, side) => {
      const x1 = x0 + Math.sin(a) * l * 0.86,
        y1 = y0 - Math.cos(a) * l;
      for (const [dx, colour, width] of [
        [1.3, dead + "88", w * 1.5],
        [0, vein, w],
      ]) {
        paint.strokeStyle = colour;
        paint.lineWidth = width;
        paint.beginPath();
        paint.moveTo(x0 + dx, y0 + dx);
        paint.quadraticCurveTo((x0 + x1) / 2 + dx + side * l * 0.05, (y0 + y1) / 2 + dx, x1 + dx, y1 + dx);
        paint.stroke();
      }
      return [x1, y1];
    };
    for (const [a, l] of lobes) {
      const length = l * scale * 0.95,
        [x1, y1] = rib(ox, oy, a * 0.88, length, 2.6, 0);
      for (let k = 1; k < 7; k++)
        for (const s of [-1, 1]) {
          const t = 0.14 + k * 0.12 + s * 0.02;
          rib(ox + (x1 - ox) * t, oy + (y1 - oy) * t, a * 0.88 + s * between(0.68, 0.9), length * 0.34 * (1.1 - t), 1.1, s);
        }
    }
    // Rust spots and a few nibbles.
    for (let k = 0; k < 40; k++) {
      paint.fillStyle = dead + (rand() < 0.3 ? "b0" : "50");
      paint.beginPath();
      paint.arc(X + rand() * CELL, Y + rand() * CELL, between(0.6, 3), 0, 7);
      paint.fill();
    }
    paint.restore();
    stalk(paint, dead, 7);
    stalk(paint, vein, 3.4);
    paint.restore();
    mask.fillStyle = mask.strokeStyle = "#fff";
    trace(mask);
    mask.fill();
    mask.lineWidth = 1.5;
    mask.stroke();
    stalk(mask, "#fff", 5.5);
    mask.fillStyle = "#000";
    for (let k = 0; k < 3; k++) {
      const [x, y] = points[(rand() * points.length) | 0];
      mask.beginPath();
      mask.arc(ox + x * scale * 0.84, oy - y * scale * 0.97, between(3, 10), 0, 7);
      mask.fill();
    }
  });
  const colour = paint.getImageData(0, 0, CELL * 4, CELL * 2),
    shape = mask.getImageData(0, 0, CELL * 4, CELL * 2).data;
  for (let i = 0; i < shape.length; i += 4) colour.data[i + 3] = shape[i];
  const t = new THREE.DataTexture(new Uint8Array(colour.data.buffer), CELL * 4, CELL * 2);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Twelve numbers per leaf: place and size, turn, then (sheet cell + wetness,
// curl, luck, height over the ground).
export const STRIDE = 12;
const LEAF = `
attribute vec4 iAt,iTurn,iLeaf;uniform vec4 rider;uniform vec3 breeze;
vec3 spin(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
float gust(vec2 p){return smoothstep(.35,1.,sin(dot(p,breeze.xy)*.21-breeze.z*1.15)*.7+sin(dot(p,vec2(-breeze.y,breeze.x))*.33+breeze.z*.4)*.45);}`;
const SHAPE = `
// A dry leaf cups or domes, folds a little along its rib and ripples.
vec3 bend(vec2 p){
 float c=iLeaf.y,k=iLeaf.z,x=abs(p.x),r=dot(p,p);
 float y=c*(r*.95+.55*r*r)+(.16*sin(k*41.))*x+.075*sin(p.y*8.+k*60.)*p.x+.05*sin(p.x*9.+k*23.)*p.y;
 return vec3(p.x*(1.-.55*abs(c)*x),y,p.y*(1.-.3*abs(c)*abs(p.y)));
}`;
export function leafMesh(scene, room, columns, rows, uniforms) {
  const g = new THREE.InstancedBufferGeometry(),
    plane = new THREE.PlaneGeometry(1, 1, columns, rows).rotateX(-Math.PI / 2);
  for (const name of ["position", "normal", "uv"]) g.setAttribute(name, plane.attributes[name]);
  g.setIndex(plane.index);
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(room * STRIDE), STRIDE).setUsage(THREE.DynamicDrawUsage);
  ["iAt", "iTurn", "iLeaf"].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true });
  material.userData.ground = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vLeafUv;varying vec4 vLeaf;" + LEAF + SHAPE)
      .replace(
        "#include <beginnormal_vertex>",
        `vec2 leafP=position.xz;
 vec3 leafA=bend(leafP),leafU=bend(leafP+vec2(.02,0.))-leafA,leafV=bend(leafP+vec2(0.,.02))-leafA;
 vec3 objectNormal=spin(iTurn,normalize(cross(leafV,leafU)));`
      )
      .replace(
        "#include <begin_vertex>",
        `float leafFar=distance(iAt.xz,rider.xy),leafSize=iAt.w*(1.-smoothstep(rider.z-5.,rider.z,leafFar));
 vec3 transformed=spin(iTurn,leafA)*leafSize;
 // Loose edges tremble when a gust runs over the ground.
 float stir=gust(iAt.xz)*rider.w*step(iLeaf.w,.2)*step(.4,fract(iLeaf.z*7.))*(1.-fract(iLeaf.x));
 transformed.y+=stir*max(0.,leafP.x*sign(fract(iLeaf.z*13.)-.5)+.1)*leafSize*(.5+.4*sin(breeze.z*11.+iLeaf.z*80.));
 transformed+=iAt.xyz;
 float leafCell=floor(iLeaf.x);
 vLeafUv=(vec2(mod(leafCell,4.),floor(leafCell*.25))+uv*vec2(1.,-1.)+vec2(0.,1.))*vec2(.25,.5);
 vLeaf=vec4(iLeaf.z,fract(iLeaf.x),leafA.y,iLeaf.w);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D sheet;varying vec2 vLeafUv;varying vec4 vLeaf;")
      .replace(
        "#include <map_fragment>",
        `vec4 leafC=texture2D(sheet,vLeafUv);
 // Keep far leaves as large as near ones: mips thin out a cut-out.
 vec2 leafT=vLeafUv*vec2(1024.,512.),leafX=dFdx(leafT),leafY=dFdy(leafT);
 leafC.a*=1.+.3*max(0.,.5*log2(max(dot(leafX,leafX),dot(leafY,leafY))));
 float luck=fract(vLeaf.x*17.3),wet=vLeaf.y;
 leafC.rgb*=mix(vec3(.86,.8,.72),vec3(1.16,1.1,.98),luck);
 // The back is felted and dull; a soaked leaf goes dark on both sides.
 if(!gl_FrontFacing)leafC.rgb=mix(leafC.rgb,vec3(dot(leafC.rgb,vec3(.4,.45,.15)))*vec3(1.16,1.,.78),.6);
 leafC.rgb*=mix(1.,.36,wet)*(.82+.6*clamp(vLeaf.z+.1,0.,.4));
 diffuseColor*=leafC;`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.82,.66,wet);")
      .replace(
        "#include <lights_fragment_end>",
        `// Thin enough to glow when the sun is behind it. The sun is the last light
 // evaluated, so its colour already holds the shadow at this point.
 #if NUM_DIR_LIGHTS > 0
 reflectedLight.directDiffuse+=directLight.color*saturate(-dot(normal,directLight.direction))*.5*(1.-wet)*BRDF_Lambert(diffuseColor.rgb*vec3(1.2,.92,.5));
 #endif
 #include <lights_fragment_end>`
      );
  };
  material.customProgramCacheKey = () => "plane-leaf";
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  // Posed in the shader: nothing for the static batcher or the path tracer.
  mesh.userData.static = mesh.userData.far = true;
  scene.add(mesh);
  return { mesh, geometry: g, buffer, data: buffer.array };
}
// The dark that gathers under each leaf, drawn from the same buffer.
export function leafShade(scene, leaves, uniforms) {
  const g = new THREE.InstancedBufferGeometry(),
    plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  g.setAttribute("position", plane.attributes.position);
  g.setIndex(plane.index);
  for (const name of ["iAt", "iTurn", "iLeaf"]) g.setAttribute(name, leaves.geometry.attributes[name]);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
    uniforms: { ...uniforms, sunDir: sunUniform },
    vertexShader: `varying vec3 vShade;uniform vec3 sunDir;${LEAF}
 void main(){
  float far=distance(iAt.xz,rider.xy),lift=iLeaf.w,s=iAt.w*(1.+lift*2.);
  vec3 p=position*s*1.3;p.xz-=sunDir.xz*(.1*iAt.w+min(lift,.6));
  p+=vec3(iAt.x,iAt.y-lift+.004,iAt.z);
  vShade=vec3(position.xz*2.,(1.-smoothstep(3.6,6.4,far))*(1.-smoothstep(.02,.9,lift))*(1.-.6*fract(iLeaf.x))*.62);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`,
    fragmentShader: `varying vec3 vShade;void main(){float r=length(vShade.xy);if(r>1.)discard;gl_FragColor=vec4(.018,.014,.012,vShade.z*pow(1.-r,1.4));}`,
  });
  material.userData.ground = true;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.userData.static = true;
  scene.add(mesh);
  return g;
}
export const leafUniforms = () => ({
  sheet: { value: leafSheet() },
  rider: { value: new THREE.Vector4(0, 0, 40, 0) }, // x, z, range, strength of the gusts
  breeze: { value: new THREE.Vector3(0.8, 0.6, 0) }, // direction, clock
});
