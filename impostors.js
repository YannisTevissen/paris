import * as THREE from "./vendor/three.module.js";
// Portraits of the near trees from eight sides, taken once at load: colour and coverage in one
// atlas, the direction each leaf faces, how much sky it sees and leaf-or-bark in the other.
// Both are averaged down from double size, weighted by coverage, so edges stay clean.
export const FRAMES = 8;
const TILT = 0.1;

function portraitMaterial(maps) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: { leafMap: { value: maps.colour }, leafSlope: { value: maps.slope } },
    vertexShader: `in vec4 tree;out vec2 vLeaf;out vec4 vTree;out vec3 vN;out vec3 vP;
 void main(){vLeaf=uv;vTree=tree;vN=normalMatrix*normal;vec4 p=modelViewMatrix*vec4(position,1.);vP=p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `precision highp float;uniform highp sampler2DArray leafMap,leafSlope;in vec2 vLeaf;in vec4 vTree;in vec3 vN,vP;
 layout(location=0) out vec4 colour;layout(location=1) out vec4 facing;
 void main(){float layer=floor(vTree.x+.5),leafy=step(layer,4.5);vec4 blade=texture(leafMap,vec3(vLeaf,layer));vec3 n=normalize(vN),dx=dFdx(vP),dy=dFdy(vP);if(leafy>.5&&(blade.a<.4||abs(normalize(cross(dx,dy)).z)<.2))discard;
 vec2 ux=dFdx(vLeaf),uy=dFdy(vLeaf);
 vec3 T=normalize(cross(dy,n)*ux.x+cross(n,dx)*uy.x+1e-6),B=normalize(cross(dy,n)*ux.y+cross(n,dx)*uy.y+1e-6);
 vec2 lean=texture(leafSlope,vec3(vLeaf,layer)).xy*2.-1.;n=normalize(n+(T*lean.x-B*lean.y)*.45);
 float turn=fract(vTree.w*3.7);
 vec3 c=blade.rgb*mix(vec3(1.),mix(vec3(1.),vec3(1.2,.95,.72),smoothstep(.45,1.,turn)*.8)*(.8+.3*fract(turn*7.1)),leafy);
 colour=vec4(sqrt(c),1.);facing=vec4(n.xy*.5+.5,vTree.y,leafy);}`,
  });
}
const shrink = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  depthTest: false,
  depthWrite: false,
  uniforms: { a: { value: null }, b: { value: null } },
  vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
  fragmentShader: `precision highp float;uniform sampler2D a,b;layout(location=0) out vec4 colour;layout(location=1) out vec4 facing;
 void main(){ivec2 p=ivec2(gl_FragCoord.xy)*2;colour=facing=vec4(0.);for(int i=0;i<4;i++){ivec2 q=p+ivec2(i&1,i>>1);colour+=texelFetch(a,q,0);facing+=texelFetch(b,q,0);}colour*=.25;facing*=.25;}`,
});

export function bakeCards(renderer, trees, maps) {
  const tile = Math.min(innerWidth, innerHeight) < 620 ? 192 : 320,
    w = tile * FRAMES,
    h = tile * trees.length;
  const target = (scale, options) => new THREE.WebGLRenderTarget(w * scale, h * scale, { count: 2, type: THREE.UnsignedByteType, ...options });
  const large = target(2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
    small = target(1, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  const stage = new THREE.Scene(),
    material = portraitMaterial(maps),
    lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80),
    old = { target: renderer.getRenderTarget(), auto: renderer.autoClear, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(large);
  renderer.clear();
  renderer.autoClear = false;
  large.scissorTest = true;
  const sizes = trees.map((t, row) => {
    const middle = t.height / 2,
      wide = t.reach * 1.02,
      high = middle * Math.cos(TILT) + t.reach * Math.sin(TILT) + 0.1,
      mesh = new THREE.Mesh(t.near, material);
    mesh.frustumCulled = false;
    stage.add(mesh);
    Object.assign(lens, { left: -wide, right: wide, top: high, bottom: -high });
    lens.updateProjectionMatrix();
    for (let i = 0; i < FRAMES; i++) {
      const a = (i / FRAMES) * Math.PI * 2;
      lens.position.set(Math.sin(a) * Math.cos(TILT) * 40, middle + Math.sin(TILT) * 40, Math.cos(a) * Math.cos(TILT) * 40);
      lens.lookAt(0, middle, 0);
      large.viewport.set(i * tile * 2, row * tile * 2, tile * 2, tile * 2);
      large.scissor.copy(large.viewport);
      renderer.setRenderTarget(large);
      renderer.render(stage, lens);
    }
    stage.remove(mesh);
    return [wide, high, middle];
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shrink);
  quad.frustumCulled = false;
  stage.add(quad);
  shrink.uniforms.a.value = large.textures[0];
  shrink.uniforms.b.value = large.textures[1];
  renderer.setRenderTarget(small);
  renderer.render(stage, lens);
  renderer.setRenderTarget(old.target);
  renderer.autoClear = old.auto;
  renderer.setClearColor(old.colour, old.alpha);
  large.dispose();
  material.dispose();
  return { colour: small.textures[0], facing: small.textures[1], sizes, tile, rows: trees.length };
}
