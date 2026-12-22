import * as THREE from "./vendor/three.module.js";

// A jointed machine drawn in a handful of calls. Every part keeps its own
// place in the scene graph; its triangles move into one mesh per finish and
// follow that part as a rigid bone.
const mirror = new THREE.Vector3();

// Bare metal and moulded plastic share a material: colour, roughness and
// metalness travel with the vertices, and so does the road dust.
export function hardware(name) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.name = name;
  return dusty(m, true);
}
// Dust gathers low down and in recesses, broken up by a little noise.
export function dusty(m, own = false) {
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      "attribute vec4 finish;varying vec4 vFinish;varying vec3 vPart;\n" +
      s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish=finish;vPart=position;");
    s.fragmentShader =
      `varying vec4 vFinish;varying vec3 vPart;
      float partHash(vec3 p){return fract(sin(dot(p,vec3(41.3,289.1,97.7)))*43758.5);}
      float partNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(partHash(i),partHash(i+vec3(1,0,0)),f.x),mix(partHash(i+vec3(0,1,0)),partHash(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(partHash(i+vec3(0,0,1)),partHash(i+vec3(1,0,1)),f.x),mix(partHash(i+vec3(0,1,1)),partHash(i+vec3(1)),f.x),f.y),f.z);}
      ` +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float grain=partNoise(vPart*21.)*.4+partNoise(vPart*90.)*.35+partNoise(vPart*340.)*.25;
          float dust=vFinish.z*mix(.35,.8,grain);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.21,.185),dust*.42);`
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `float roughnessFactor=mix(${own ? "vFinish.x" : "roughness"},.86,dust*.8);`
        )
        .replace("#include <metalnessmap_fragment>", `float metalnessFactor=${own ? "vFinish.y" : "metalness"}*(1.-dust*.6);`);
  };
  m.customProgramCacheKey = () => "dusty" + own;
  return m;
}

// `group(material)` names the finish a material is drawn with. The result
// lists the skinned meshes; the parts stay where they were, empty.
export function fuse(root, group) {
  root.updateMatrixWorld(true);
  const bones = [],
    index = new Map(),
    sets = new Map(),
    meshes = [];
  const bone = (o) => {
    if (!index.has(o)) index.set(o, bones.push(o) - 1);
    return index.get(o);
  };
  root.traverse((o) => o.isMesh && meshes.push(o));
  for (const mesh of meshes) {
    const into = group(mesh.material);
    if (!sets.has(into)) sets.set(into, []);
    sets.get(into).push({ mesh, a: bone(mesh.parent), b: mesh.userData.sway ? bone(mesh.userData.sway) : 0 });
  }
  const skeleton = new THREE.Skeleton(
    bones,
    bones.map(() => new THREE.Matrix4())
  );
  const out = [];
  for (const [material, list] of sets) {
    const total = list.reduce((n, { mesh }) => n + mesh.geometry.attributes.position.count, 0);
    const array = (n) => new Float32Array(total * n);
    const position = array(3),
      normal = array(3),
      uv = array(2),
      color = array(3),
      finish = array(4),
      weight = array(4),
      skin = new Uint16Array(total * 4),
      faces = [];
    let k = 0;
    for (const { mesh, a, b } of list) {
      const { attributes: g, index: tri } = mesh.geometry,
        m = mesh.material,
        // Stretched struts: keep their normals true once the bone scales them.
        tall = mesh.parent.scale.y ** 2;
      mesh.updateMatrix();
      const turn = new THREE.Matrix3().getNormalMatrix(mesh.matrix);
      for (let i = 0; i < g.position.count; i++) {
        const j = k + i;
        mirror.fromBufferAttribute(g.position, i).applyMatrix4(mesh.matrix).toArray(position, j * 3);
        mirror.fromBufferAttribute(g.normal, i).applyMatrix3(turn).normalize();
        mirror.y /= tall;
        mirror.toArray(normal, j * 3);
        if (g.uv) uv.set([g.uv.getX(i), g.uv.getY(i)], j * 2);
        color.set([m.color.r, m.color.g, m.color.b], j * 3);
        finish.set([m.roughness, m.metalness, g.dust?.getX(i) ?? mesh.userData.dust ?? 0, g.lane?.getX(i) ?? 0], j * 4);
        const free = g.sway?.getX(i) ?? 0;
        weight.set([1 - free, free], j * 4);
        skin.set([a, b], j * 4);
      }
      if (tri) for (let i = 0; i < tri.count; i++) faces.push(tri.getX(i) + k);
      else for (let i = 0; i < g.position.count; i++) faces.push(k + i);
      k += g.position.count;
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    const g = new THREE.BufferGeometry();
    for (const [name, data, n] of [
      ["position", position, 3],
      ["normal", normal, 3],
      ["uv", uv, 2],
      ["color", color, 3],
      ["finish", finish, 4],
      ["skinWeight", weight, 4],
      ["skinIndex", skin, 4],
    ])
      g.setAttribute(name, new THREE.BufferAttribute(data, n));
    g.setIndex(faces);
    const mesh = new THREE.SkinnedMesh(g, material);
    mesh.bind(skeleton, new THREE.Matrix4());
    // The rig carries the parts; the shared mesh only has to stay with it.
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    out.push(mesh);
  }
  return out;
}
