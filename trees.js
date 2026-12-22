import * as THREE from "./vendor/three.module.js";
import { seeThrough } from "./seethrough.js";
import { groundHeight } from "./terrain.js";
import { pavement } from "./pavement.js";
import { dice, foliageMaps, growTree, SPECIES } from "./foliage.js";
import { bakeCards, FRAMES } from "./impostors.js";
import { aired, cutOut, layerOf, sitsAs, sitsOut } from "./portrait.js";
// Every tree in the scene, near and far. Within a few dozen metres a tree is a full mesh, then a
// lighter one, then a card painted from the full mesh at load, turned to the viewer and lit by the
// same sun. Each step fades into the next through a fine grain, so nothing pops.
const NEAR = [34, 42],
  FAR = [84, 100],
  CASTS = 92;
const wind = { time: { value: 0 }, strength: { value: 1 } };
const eye = { value: new THREE.Vector3() };
let forest = null;
// Every crown the camera may meet: foot, size and outline.
export const crowns = [];

// Autumn, tree by tree: mostly tired green, many turning, a few already gold or rust.
const TINTS = {
  plane: [[0.5, 0.62, 0.38], [0.56, 0.66, 0.4], [0.7, 0.74, 0.42], [0.6, 0.66, 0.42], [0.92, 0.8, 0.44]],
  chestnut: [[0.5, 0.56, 0.38], [0.58, 0.6, 0.4], [0.82, 0.66, 0.42], [0.88, 0.58, 0.38]],
  lime: [[0.56, 0.68, 0.4], [0.72, 0.78, 0.42], [1, 0.9, 0.46]],
  cypress: [[0.42, 0.43, 0.26], [0.48, 0.48, 0.3]],
};

const NOISE = `float leafGrain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
const SWAY = `uniform float leafTime,leafWind;
 // Gusts cross the garden as waves: the stem leans, limbs follow later, leaves flutter on their own.
 vec3 sway(vec3 p,vec2 at,float flex,float phase,float tip){
  float gust=.55+.45*sin(leafTime*.31-dot(at,vec2(.021,.034)))*sin(leafTime*.127+at.x*.013);
  float high=clamp(p.y/13.,0.,1.2);
  vec2 lean=vec2(.8,.55)*(sin(leafTime*.83+at.x*.11+at.y*.07)*.6+.5)*high*high*.13*gust;
  vec3 limb=vec3(sin(leafTime*1.7+phase),sin(leafTime*1.31+phase*1.9)*.6,cos(leafTime*1.53+phase*1.3))*.055*flex*gust*high;
  vec3 leaf=vec3(sin(leafTime*6.1+phase*7.+p.y*3.),sin(leafTime*7.3+phase*5.+p.x*3.),cos(leafTime*6.7+phase*3.+p.z*3.))*.02*tip*gust;
  return (vec3(lean.x,0.,lean.y)+limb+leaf)*leafWind;}`;
// By moonlight leaves lose their colour before stone does.
const MOON = `
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*vec3(.8,.95,1.15),.5*leafNight)*(1.-.4*leafNight);`;
// Leaves let part of the light through: facing the sun, a crown glows from inside.
const GLOW = `
 {float open=pow(saturate(dot(-geometryViewDir,directLight.direction)),3.);
 float behind=saturate(-dot(geometryNormal,directLight.direction));
 reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*diffuseColor.rgb*vec3(1.1,1.04,.52)*leafy*(.56*open+.13*behind)*(.2+.8*skyward);}`;

function treeMaterial(maps, near) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.68, alphaToCoverage: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { leafMap: { value: maps.colour }, leafSlope: { value: maps.slope }, leafTime: wind.time, leafWind: wind.strength, leafEye: eye, leafNight: pavement.nightLight });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 tree;attribute vec4 leafTint;varying vec2 vLeaf;varying vec4 vTree,vLeafTint;varying float vReach;uniform vec3 leafEye;${SWAY}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
 vec3 rootAt=instanceMatrix[3].xyz;vLeaf=uv;vTree=tree;vLeafTint=leafTint;vReach=distance(rootAt.xz,leafEye.xz);
 transformed+=sway(position,rootAt.xz,tree.z,tree.w+rootAt.x,step(tree.x,4.5)*uv.y);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2DArray leafMap,leafSlope;uniform float leafNight;varying vec2 vLeaf;varying vec4 vTree,vLeafTint;varying float vReach;${NOISE}`)
      .replace(
        "#include <map_fragment>",
        `float layer=floor(vTree.x+.5),leafy=step(layer,4.5),skyward=vTree.y;
 vec4 blade=texture(leafMap,vec3(vLeaf,layer));
 float grain=leafGrain(gl_FragCoord.xy);
 ${near ? `if(smoothstep(${NEAR[0]}.,${NEAR[1]}.,vReach)>grain)discard;` : `if(smoothstep(${NEAR[0]}.,${NEAR[1]}.,vReach)<=grain||smoothstep(${FAR[0]}.,${FAR[1]}.,vReach)>grain)discard;`}
 // Small mip levels thin the leaves out. Hold their coverage.
 vec2 texel=vLeaf*512.;float level=max(0.,.5*log2(max(dot(dFdx(texel),dFdx(texel)),dot(dFdy(texel),dFdy(texel)))));
 float cover=blade.a*(1.+level*.24);
 cover=mix(1.,clamp((cover-.46)/max(fwidth(cover),.02)+.5,0.,1.),leafy);
 // A twig seen edge-on would be a streak: let it go.
 cover*=mix(1.,smoothstep(.14,.42,abs(dot(normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),normalize(vViewPosition)))),leafy);
 if(cover<.06)discard;
 float turn=fract(vTree.w*3.7);
 vec3 tint=mix(vLeafTint.rgb,vLeafTint.rgb*vec3(1.2,.95,.72),smoothstep(.45,1.,turn)*vLeafTint.a);
 diffuseColor.rgb*=blade.rgb*mix(vec3(1.),tint*(.8+.3*fract(turn*7.1)),leafy);${MOON}`
      )
      .replace("#include <alphatest_fragment>", "diffuseColor.a=cover;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.94,roughness,leafy);")
      .replace(
        "#include <normal_fragment_begin>",
        `float faceDirection=1.;vec3 normal=normalize(vNormal);
 {vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);vec2 ux=dFdx(vLeaf),uy=dFdy(vLeaf);
 vec3 T=normalize(cross(dy,normal)*ux.x+cross(normal,dx)*uy.x+1e-6),B=normalize(cross(dy,normal)*ux.y+cross(normal,dx)*uy.y+1e-6);
 vec2 lean=texture(leafSlope,vec3(vLeaf,layer)).xy*2.-1.;normal=normalize(normal+(T*-lean.x+B*lean.y)*mix(.9,.62,leafy));}
 vec3 nonPerturbedNormal=normal;`
      )
      .replace("#include <normal_fragment_maps>", "")
      .replace("#include <lights_fragment_begin>", "#include <lights_fragment_begin>" + GLOW)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse*=skyward;reflectedLight.indirectSpecular*=skyward*mix(1.,.5,leafy);reflectedLight.directSpecular*=skyward*mix(1.,.55,leafy);")
      .replace("#include <opaque_fragment>", "gl_FragColor=vec4(outgoingLight,diffuseColor.a);");
  };
  m.customProgramCacheKey = () => "tree-mesh-" + near;
  return m;
}
// Shadows use the light mesh with the same leaves and the same wind.
function treeShadow(maps) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { leafMap: { value: maps.colour }, leafTime: wind.time, leafWind: wind.strength });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 tree;varying vec3 vLeaf;${SWAY}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLeaf=vec3(uv,tree.x);transformed+=sway(position,instanceMatrix[3].xz,tree.z,tree.w+instanceMatrix[3].x,0.);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform highp sampler2DArray leafMap;varying vec3 vLeaf;")
      .replace("#include <map_fragment>", "if(vLeaf.z<4.5&&texture(leafMap,vec3(vLeaf.xy,floor(vLeaf.z+.5))).a<.4)discard;");
  };
  return m;
}

// Which portrait to show for a viewer at angle `a`, and where it lies in the atlas.
const ATLAS = (cards) => `uniform sampler2D cardMap,cardFacing;
 vec2 cardUv(float frame,float row,vec2 at){return (vec2(mod(frame,${FRAMES}.),row)+clamp(at,.004,.996))/vec2(${FRAMES}.,${cards.rows}.);}`;
const cardSize = (cards) => `vec3 cardSize(float row){${cards.sizes.map((s, i) => `if(row<${i}.5)return vec3(${s.map((v) => v.toFixed(3)).join()});`).join("")}return vec3(1.);}`;
const CARD_GEOMETRY = () => new THREE.PlaneGeometry(2, 2);

function cardMaterial(cards) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.74, alphaToCoverage: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cardMap: { value: cards.colour }, cardFacing: { value: cards.facing }, leafTime: wind.time, leafWind: wind.strength, leafEye: eye, leafNight: pavement.nightLight });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nattribute vec4 spot,look,leafTint;varying vec2 vLeaf;varying vec4 vLeafTint;varying vec3 vTurn;varying float vReach;uniform vec3 leafEye;uniform float leafTime,leafWind;${cardSize(cards)}`
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 size=cardSize(look.y)*spot.w;vec2 off=leafEye.xz-spot.xz;vReach=length(off);float facing=atan(off.x,off.y);
 vLeaf=position.xy*.5+.5;vLeafTint=leafTint;vTurn=vec3((facing-look.x)/6.2831853*${FRAMES}.,look.xy);
 float high=max(0.,size.z+position.y*size.y);
 vec3 transformed=spot.xyz+vec3(cos(facing),0.,-sin(facing))*position.x*size.x+vec3(0.,size.z+position.y*size.y,0.);
 transformed.xz+=vec2(.8,.55)*(sin(leafTime*.83+spot.x*.11+spot.z*.07)*.6+.5)*pow(high/13.,2.)*.13*(.55+.45*sin(leafTime*.31-dot(spot.xz,vec2(.021,.034))))*leafWind;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vLeaf;varying vec4 vLeafTint;varying vec3 vTurn;varying float vReach;uniform float leafNight;${ATLAS(cards)}${NOISE}`)
      .replace(
        "#include <map_fragment>",
        `float grain=leafGrain(gl_FragCoord.xy);if(smoothstep(${FAR[0]}.,${FAR[1]}.,vReach)<=grain)discard;
 float frame=floor(vTurn.x)+step(leafGrain(gl_FragCoord.yx+17.),smoothstep(.25,.75,fract(vTurn.x)));
 vec2 at=cardUv(frame,vTurn.z,vLeaf);vec2 gx=dFdx(vLeaf)/vec2(${FRAMES}.,${cards.rows}.),gy=dFdy(vLeaf)/vec2(${FRAMES}.,${cards.rows}.);
 vec4 blade=textureGrad(cardMap,at,gx,gy),turned=textureGrad(cardFacing,at,gx,gy);
 float cover=smoothstep(.16,.62,blade.a);if(cover<.05)discard;
 turned/=blade.a;float leafy=turned.a,skyward=turned.b;vec3 bladeColour=blade.rgb/blade.a;bladeColour*=bladeColour;
 diffuseColor.rgb*=bladeColour*mix(vec3(1.),vLeafTint.rgb,leafy);${MOON}`
      )
      .replace("#include <alphatest_fragment>", "diffuseColor.a=cover;")
      .replace(
        "#include <normal_fragment_begin>",
        `float faceDirection=1.;vec2 lean=turned.xy*2.-1.;float around=vTurn.y+frame*${(Math.PI * 2 / FRAMES).toFixed(6)};
 vec3 worldN=vec3(cos(around),0.,-sin(around))*lean.x+vec3(0.,1.,0.)*lean.y+vec3(sin(around),0.,cos(around))*sqrt(max(.02,1.-dot(lean,lean)));
 vec3 normal=normalize((viewMatrix*vec4(worldN,0.)).xyz);vec3 nonPerturbedNormal=normal;`
      )
      .replace("#include <lights_fragment_begin>", "#include <lights_fragment_begin>" + GLOW)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse*=skyward;reflectedLight.indirectSpecular*=skyward*.5;reflectedLight.directSpecular*=skyward*.55;")
      .replace("#include <opaque_fragment>", "gl_FragColor=vec4(outgoingLight,diffuseColor.a);");
  };
  m.customProgramCacheKey = () => "tree-card";
  return m;
}

// Past the reach of the shadow map, each tree lays its own portrait on the ground away from the
// sun, softer towards the tip, over a dim patch round the foot that is there in any weather.
const shade = { sun: { value: new THREE.Vector3(0, 1, 0) }, depth: { value: 0 } };
function shadeMaterial(cards) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cardMap: { value: cards.colour }, shadeSun: shade.sun, shadeDepth: shade.depth, leafEye: eye });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 spot,look,lie;varying vec3 vLay;varying vec3 vTurn;varying float vReach;uniform vec3 shadeSun,leafEye;${cardSize(cards)}`)
      .replace(
        "#include <begin_vertex>",
        `vec3 size=cardSize(look.y)*spot.w;vec2 along=normalize(-shadeSun.xz+1e-5);float reach=min(3.4,length(shadeSun.xz)/max(.02,shadeSun.y));
 float high=size.z*2.,t=position.y*.5+.5,run=mix(-size.x,high*reach,t);vec2 flat2=along*run+vec2(-along.y,along.x)*position.x*size.x;
 vLay=vec3(position.x,run/max(.1,high*reach),run/size.x);vTurn=vec3((atan(shadeSun.x,shadeSun.z)-look.x)/6.2831853*${FRAMES}.,look.y,size.x);vReach=distance(spot.xz,leafEye.xz);
 vec3 transformed=vec3(spot.x+flat2.x,spot.y+dot(lie.xy,flat2)+.05+vReach*.0012,spot.z+flat2.y);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vLay;varying vec3 vTurn;varying float vReach;uniform float shadeDepth;${ATLAS(cards).replace(",cardFacing", "")}`)
      .replace(
        "#include <map_fragment>",
        `float thrown=0.;if(vLay.y>0.){thrown=textureLod(cardMap,cardUv(floor(vTurn.x+.5),vTurn.y,vec2(.5-vLay.x*.5,vLay.y)),1.5+3.*vLay.y).a*(1.-.5*vLay.y)*smoothstep(0.,.02,vLay.y);}
 float foot=exp(-3.2*(vLay.x*vLay.x+vLay.z*vLay.z));
 diffuseColor=vec4(.012,.014,.022,(1.-(1.-thrown*shadeDepth)*(1.-foot*.34))*smoothstep(52.,66.,vReach));`
      )
      // Haze lies in front of the shadow too, so it thins the shadow instead of tinting it.
      .replace("#include <fog_fragment>", "#ifdef USE_FOG\n gl_FragColor.a*=1.-hazeAmount(vHazeRay);\n#endif");
  };
  m.customProgramCacheKey = () => "tree-shade";
  return m;
}

function instanced(geometry, material, count, attributes) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (const [name, size] of attributes) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage));
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.userData.static = true;
  return mesh;
}
function refresh(mesh, count, names) {
  mesh.count = count;
  mesh.visible = count > 0;
  for (const name of names) {
    const a = name ? mesh.geometry.attributes[name] : mesh.instanceMatrix;
    a.clearUpdateRanges();
    a.addUpdateRange(0, count * a.itemSize);
    a.needsUpdate = true;
  }
}

class Forest {
  constructor(scene, renderer, spots) {
    const maps = foliageMaps(),
      grown = SPECIES.map(growTree),
      cards = bakeCards(renderer, grown, maps);
    const near = seeThrough(treeMaterial(maps, true), { leaves: "vTree.x<4.5" }),
      far = seeThrough(treeMaterial(maps, false), { leaves: "vTree.x<4.5" }),
      shadow = treeShadow(maps),
      rnd = dice(99);
    this.trees = spots.map((s) => {
      const kind = pickSpecies(s, rnd),
        species = SPECIES[kind],
        tints = TINTS[species.name],
        tone = tints[Math.floor(rnd() * tints.length)],
        light = 0.86 + rnd() * 0.26,
        scale = (s.scale ?? 1) * (0.96 + rnd() * 0.22),
        yaw = rnd() * Math.PI * 2,
        y = s.y ?? 0,
        slope = s.local ? [groundHeight(s.x + 4, s.z) - groundHeight(s.x - 4, s.z), groundHeight(s.x, s.z + 4) - groundHeight(s.x, s.z - 4)].map((v) => v / 8) : [0, 0];
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(s.x, y, s.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.05, yaw, (rnd() - 0.5) * 0.05)),
        new THREE.Vector3(scale, scale * (0.94 + rnd() * 0.12), scale)
      );
      return { x: s.x, z: s.z, y, kind, scale, yaw, slope, matrix, tint: [...tone.map((c) => c * light * (0.94 + rnd() * 0.12)), 0.35 + rnd() * 0.65], size: grown[kind].reach * scale };
    });
    for (const { x, y, z, kind, scale } of this.trees) if (Math.abs(x) < 250 && z > -260 && z < 330) crowns.push({ x, y, z, scale, shape: grown[kind].shape });
    const tallies = SPECIES.map((_, i) => this.trees.filter((t) => t.kind === i).length || 1);
    this.near = grown.map((g, i) => instanced(g.near, near, tallies[i], [["leafTint", 4]]));
    this.far = grown.map((g, i) => instanced(g.far, far, tallies[i], [["leafTint", 4]]));
    this.casts = grown.map((g, i) => {
      const mesh = instanced(g.far.clone(), near, tallies[i], []);
      mesh.castShadow = true;
      mesh.customDepthMaterial = shadow;
      mesh.userData.shadowOnly = true;
      // Only the shadow map draws this one.
      mesh.onBeforeRender = () => (mesh.count = 0);
      mesh.onBeforeShadow = () => (mesh.count = mesh.userData.count);
      mesh.onAfterShadow = () => (mesh.count = 0);
      return mesh;
    });
    for (const m of [...this.near, ...this.far]) m.receiveShadow = true;
    this.cards = instanced(CARD_GEOMETRY(), cardMaterial(cards), this.trees.length, [["spot", 4], ["look", 4], ["leafTint", 4]]);
    this.shades = instanced(CARD_GEOMETRY(), shadeMaterial(cards), this.trees.length, [["spot", 4], ["look", 4], ["lie", 4]]);
    // Ground marks stay out of the mirrored view.
    this.shades.material.userData.ground = true;
    this.shades.renderOrder = -1;
    const all = [...this.near, ...this.far, ...this.casts, this.shades, this.cards];
    const wood = new THREE.Object3D();
    wood.add(...all);
    all.forEach(sitsOut);
    scene.add(wood);
    sitsAs(wood, (sheets) => pose(this, sheets, grown, maps, cards));
    this.forward = new THREE.Vector3();
    this.across = new THREE.Vector3();
    this.over = new THREE.Vector3();
  }
  // Sort every tree into the step its distance asks for, leaving out what is behind the viewer.
  follow(camera, sun, shadowCentre) {
    const { near, far, casts, cards, shades, forward, across, over } = this,
      n = near.map(() => 0),
      f = far.map(() => 0),
      c = casts.map(() => 0);
    let k = 0,
      q = 0;
    const { x: ex, z: ez } = camera.position;
    camera.getWorldDirection(forward);
    const flat = Math.hypot(forward.x, forward.z),
      fx = forward.x / (flat || 1),
      fz = forward.z / (flat || 1),
      half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + (1 - flat) * 1.3,
      cos = Math.cos(half),
      sin = Math.sin(half),
      all = half > 1.45 || flat < 0.6;
    across.set(0, 1, 0).cross(sun).normalize();
    over.copy(sun).cross(across).normalize();
    const put = (mesh, i, t) => {
      t.matrix.toArray(mesh.instanceMatrix.array, i * 16);
      const a = mesh.geometry.attributes.leafTint;
      if (a) a.array.set(t.tint, i * 4);
    };
    for (const t of this.trees) {
      const dx = t.x - ex,
        dz = t.z - ez,
        d = Math.hypot(dx, dz);
      const sx = t.x - shadowCentre.x,
        sy = t.y + 6 - shadowCentre.y,
        sz = t.z - shadowCentre.z;
      if (d < CASTS + 40 && Math.abs(sx * across.x + sy * across.y + sz * across.z) < 62 + t.size && Math.abs(sx * over.x + sy * over.y + sz * over.z) < 62 + t.size * 1.6) put(casts[t.kind], c[t.kind]++, t);
      const ahead = dx * fx + dz * fz,
        aside = Math.abs(dx * fz - dz * fx),
        reach = d > 50 ? 48 : 0;
      if (!all && ahead * sin - aside * cos < -(t.size + 1) - reach) continue;
      const seen = all || ahead * sin - aside * cos > -(t.size + 1);
      if (seen && d < NEAR[1]) put(near[t.kind], n[t.kind]++, t);
      if (seen && d > NEAR[0] && d < FAR[1]) put(far[t.kind], f[t.kind]++, t);
      if (seen && d > FAR[0]) {
        const a = cards.geometry.attributes;
        a.spot.array.set([t.x, t.y, t.z, t.scale], k * 4);
        a.look.array.set([t.yaw, t.kind, 0, 0], k * 4);
        a.leafTint.array.set(t.tint, k * 4);
        k++;
      }
      if (d > 52) {
        const a = shades.geometry.attributes;
        a.spot.array.set([t.x, t.y, t.z, t.scale], q * 4);
        a.look.array.set([t.yaw, t.kind, 0, 0], q * 4);
        a.lie.array.set([...t.slope, 0, 0], q * 4);
        q++;
      }
    }
    near.forEach((m, i) => refresh(m, n[i], [null, "leafTint"]));
    far.forEach((m, i) => refresh(m, f[i], [null, "leafTint"]));
    casts.forEach((m, i) => {
      refresh(m, c[i], [null]);
      m.userData.count = c[i];
      m.count = 0;
    });
    refresh(cards, k, ["spot", "look", "leafTint"]);
    refresh(shades, q, ["spot", "look", "lie"]);
  }
}

// For the ray-traced photo: whole trees close by, light ones behind them, then cards.
const plain = {};
function pose({ trees, forward }, sheets, grown, maps, cards) {
  const at = new THREE.Vector3(),
    up = new THREE.Vector3();
  for (const t of trees) {
    const dx = t.x - eye.value.x,
      dz = t.z - eye.value.z,
      d = Math.hypot(dx, dz);
    if (d > 40 && (dx * forward.x + dz * forward.z) / d < 0.3) continue;
    if (d > FAR[0]) {
      const [wide, high, middle] = cards.sizes[t.kind].map((v) => v * t.scale),
        side = [dz / d, -dx / d],
        frame = Math.round(((Math.atan2(-dx, -dz) - t.yaw) / (Math.PI * 2)) * FRAMES + FRAMES * 4) % FRAMES,
        colour = aired(t.tint.slice(0, 3).map((v) => v * 0.55), d);
      plain.card ??= cutOut(cards.colour, 0.8);
      sheets.triangle(plain.card, [0, 1, 2, 0, 2, 3], (i) => {
        const [u, v] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i];
        return [[t.x - side[0] * u * wide, t.y + middle + v * high, t.z - side[1] * u * wide], [-dx / d, 0.4, -dz / d], [(frame + 0.5 + u * 0.49) / FRAMES, (t.kind + 0.5 + v * 0.49) / cards.rows], colour];
      });
      continue;
    }
    const g = d < 26 ? grown[t.kind].near : grown[t.kind].far,
      { position, normal, uv, tree } = g.attributes;
    sheets.geometry(
      g,
      (i) => (plain[tree.getX(i)] ??= cutOut(layerOf(maps.colour, tree.getX(i)), 0.75)),
      (i) => {
        at.fromBufferAttribute(position, i).applyMatrix4(t.matrix);
        up.fromBufferAttribute(normal, i).transformDirection(t.matrix);
        return [at.toArray(), up.toArray(), [uv.getX(i), uv.getY(i)], tree.getX(i) < 4.5 ? t.tint.slice(0, 3) : [1, 1, 1]];
      }
    );
  }
}

// Planes line the streets, as they do in Paris. The gardens mix them with chestnuts, limes and
// a few dark evergreen columns, in groups.
function pickSpecies(s, rnd) {
  const of = (name) => {
    const list = SPECIES.map((q, i) => (q.name === name ? i : -1)).filter((i) => i >= 0);
    return list[Math.floor(rnd() * list.length)];
  };
  if (s.species) return of(s.species);
  const patch = Math.sin(s.x * 0.043 + 1.7) * Math.cos(s.z * 0.051 - 0.6) + Math.sin(s.x * 0.017 - s.z * 0.023) * 0.6;
  if (s.z > -45) return of(patch > 0.75 ? "lime" : "plane");
  if (rnd() < 0.06 && Math.abs(s.x) > 45) return of("cypress");
  return of(rnd() < 0.2 ? "plane" : patch > 0.35 ? "chestnut" : patch < -0.45 ? "lime" : "plane");
}

export function updateTrees(clock, breeze = 3) {
  wind.time.value = clock;
  wind.strength.value = 0.55 + Math.min(1.6, breeze * 0.14);
}
export function followTrees(camera, { lightDir, sun, hemi, bounce }) {
  if (!forest) return;
  eye.value.copy(camera.position);
  shade.sun.value.copy(lightDir);
  const direct = (sun.intensity / Math.PI) * Math.max(0.03, lightDir.y),
    ambient = 0.3 + (hemi.intensity + bounce.intensity) / Math.PI;
  shade.depth.value = (0.92 * direct) / (direct + ambient);
  forest.follow(camera, lightDir, sun.target.position);
}

export function plantTrees(scene, spots, obstacles, renderer) {
  forest = new Forest(scene, renderer, spots);
  // The chair stops at the bark: at its height a stem is a little wider than its nominal radius.
  for (const { x, z, y, kind, scale } of forest.trees.filter((_, i) => spots[i].local)) {
    const radius = 1.15 * SPECIES[kind].trunk * scale;
    obstacles.push({ x, z, w: 2 * radius, d: 2 * radius, h: y + 5, radius, label: "Platane" });
  }
}
