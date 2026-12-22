import * as THREE from "./vendor/three.module.js";

// The coat: combed strands in a tiling map, markings with ragged hairy borders,
// a soft rim where the light passes through the tips, and wet or metal trims
// (eyes, nose, collar) in the same draw.
let seed = 4021;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const canvas = (w, h = w) => Object.assign(document.createElement("canvas"), { width: w, height: h });

let maps;
function strands() {
  if (maps) return maps;
  const n = 512,
    c = canvas(n),
    g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#6c6c6c";
  g.fillRect(0, 0, n, n);
  g.lineCap = "round";
  // Long strokes first, short bright ones on top; each wraps around the tile.
  for (let i = 0; i < 5200; i++) {
    const late = i / 5200,
      l = 26 + rand() * 60 * (1.2 - late),
      x = rand() * n,
      y = rand() * n,
      lean = (rand() - 0.5) * 10 + 6 * Math.sin((x / n) * Math.PI * 4) * Math.cos((y / n) * Math.PI * 2),
      v = Math.round(58 + 140 * Math.pow(rand(), 1.2) * (0.45 + 0.55 * late));
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.globalAlpha = 0.3 + 0.5 * rand();
    g.lineWidth = 0.8 + rand() * 1.5;
    for (const dx of x < 14 ? [0, n] : x > n - 14 ? [0, -n] : [0])
      for (const dy of y + l > n ? [0, -n] : [0]) {
        g.beginPath();
        g.moveTo(x + dx, y + dy);
        g.quadraticCurveTo(x + dx + lean * 0.2, y + dy + l * 0.5, x + dx + lean, y + dy + l);
        g.stroke();
      }
  }
  const src = g.getImageData(0, 0, n, n).data,
    bump = new Uint8Array(n * n * 4),
    at = (x, y) => src[(((y + n) % n) * n + ((x + n) % n)) * 4];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) / 90,
        dy = (at(x, y + 1) - at(x, y - 1)) / 90,
        l = 1 / Math.hypot(dx, dy, 1),
        i = (y * n + x) * 4;
      bump[i] = 127.5 + 127.5 * dx * l;
      bump[i + 1] = 127.5 + 127.5 * dy * l;
      bump[i + 2] = 127.5 + 127.5 * l;
      bump[i + 3] = src[i];
    }
  // One map: the slope of the strands in rgb, their brightness in alpha.
  const fur = new THREE.DataTexture(bump, n, n);
  fur.wrapS = fur.wrapT = THREE.RepeatWrapping;
  fur.magFilter = THREE.LinearFilter;
  fur.minFilter = THREE.LinearMipmapLinearFilter;
  fur.generateMipmaps = true;
  fur.anisotropy = 8;
  fur.needsUpdate = true;
  return (maps = { fur, tuft: tufts() });
}
// Four tufts side by side, roots at the top; each parts into locks that end in points.
function tufts() {
  const w = 512,
    h = 256,
    c = canvas(w, h),
    g = c.getContext("2d");
  for (let k = 0; k < 4; k++) {
    const locks = Array.from({ length: 5 }, (_, i) => ({
      x: (i - 2) * 23 + (rand() - 0.5) * 14,
      l: h * (0.66 + 0.33 * rand()) * (1 - 0.07 * Math.abs(i - 2)),
    }));
    for (let i = 0; i < 190; i++) {
      const lock = locks[i % 5],
        cx = k * 128 + 64,
        x0 = cx + lock.x * 0.9 + (rand() - 0.5) * 34,
        stray = rand() < 0.16 ? 22 : 7,
        tip = cx + lock.x + (rand() - 0.5) * stray,
        l = lock.l * (0.7 + 0.3 * rand()),
        v = Math.round(130 + 115 * rand()),
        b = 0.9 + rand() * 1.5;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.moveTo(x0 - b, 0);
      g.bezierCurveTo(x0 - b, l * 0.45, tip - b * 0.7, l * 0.6, tip, l);
      g.bezierCurveTo(tip + b * 0.7, l * 0.6, x0 + b, l * 0.45, x0 + b, 0);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

const HEAD = `varying vec3 vRest;varying vec4 vCoat;varying vec2 vLie;`;
const COAT = `
uniform sampler2D furMap,tuftMap;uniform vec3 coatA,coatB,coatC;uniform vec4 coatLook;uniform vec4 snout,mouth,frame;
${HEAD}
#ifndef TUFT
varying vec4 vTrim;
#endif
float furry=1.,strand=.5,wetNose=0.;
float coatHash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float coatNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(coatHash(i),coatHash(i+vec3(1,0,0)),f.x),mix(coatHash(i+vec3(0,1,0)),coatHash(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(coatHash(i+vec3(0,0,1)),coatHash(i+vec3(1,0,1)),f.x),mix(coatHash(i+vec3(0,1,1)),coatHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 coatColour(){
 float cloud=coatNoise(vRest*19.),fine=coatNoise(vRest*61.);
 float e=coatLook.x,ragged=(strand-.5)*.024+(fine-.5)*.018+(cloud-.5)*.03;
 vec3 main=coatA*(.84+.32*cloud);
 // Brindle: dark stripes that follow the ribs, broken and forked.
 float stripe=sin(vRest.z*300.+vRest.y*(60.-vRest.z*150.)+13.*coatNoise(vRest*vec3(14.,12.,30.)));
 float broken=smoothstep(.3,.66,coatNoise(vRest*vec3(23.,17.,44.)+4.));
 main=mix(main,coatC,coatLook.w*smoothstep(-.5,1.,stripe+ragged*26.)*broken);
 vec3 c=mix(main,coatC,smoothstep(-e,e,vCoat.y+ragged));
 c=mix(c,coatB*(.92+.12*cloud),smoothstep(-e,e,vCoat.x+ragged));
 return c;
}`;
// The nose, nostrils and the line of the lips are drawn at pixel scale in the head's own frame.
const FACE = `
 float headV=dot(vRest.yz-frame.xy,vec2(frame.w,frame.z)),headT=dot(vRest.yz-frame.xy,vec2(-frame.z,frame.w)),ax=abs(vRest.x);
 vec3 np=vec3(ax,headV-snout.x,headT-snout.y);float nr=snout.z;
 float leather=(1.-smoothstep(.96,1.12,length(np/vec3(nr*1.02,nr*.84,nr*1.25))))*step(-nr*.75,np.z);
 float nostril=1.-smoothstep(.5,1.,length((np.xy-vec2(nr*.5,-nr*.02+.25*(np.x-nr*.5)))/vec2(nr*.3,nr*.2)));
 float slit=(1.-smoothstep(0.,nr*.09,ax))*step(np.y,nr*.1);
 float along=clamp((headT-mouth.y)/(snout.y-mouth.y),0.,1.);
 float lipV=mouth.x+mouth.z*sin(along*2.6)-mouth.w*(1.-along)*(1.-along);
 float inMuzzle=smoothstep(mouth.y-.004,mouth.y+.004,headT);
 float lip=inMuzzle*(1.-smoothstep(.0006,.0032,abs(headV-lipV+(strand-.5)*.002)));
 float seam=inMuzzle*step(headV,snout.x)*step(lipV,headV)*(1.-smoothstep(.0004,.0018,ax))*step(snout.y-.012,headT);
`;

export function coatMaterial(shape, [a, b, c, brindle = 0], tuft = false) {
  const { fur, tuft: locks } = strands(),
    size = shape.height / 0.58,
    H = shape.head;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  if (tuft) {
    m.side = THREE.DoubleSide;
    m.alphaTest = 0.42;
    m.alphaToCoverage = true;
    m.defines = { TUFT: "" };
  }
  const uniforms = {
    furMap: { value: fur },
    tuftMap: { value: locks },
    coatA: { value: new THREE.Color(a) },
    coatB: { value: new THREE.Color(b) },
    coatC: { value: new THREE.Color(c) },
    // Border softness, strand contrast, tile density, brindle.
    coatLook: { value: new THREE.Vector4(shape.coat.edge, shape.coat.strand, 7.4 / Math.sqrt(size), brindle) },
    snout: { value: new THREE.Vector4(H.nose[0], H.nose[1], H.nose[2], 0) },
    mouth: { value: new THREE.Vector4(H.mouth[0], H.mouth[1], 0.005 * size, 0.012 * size) },
    frame: { value: new THREE.Vector4(H.at[0], H.at[1], Math.sin(H.pitch), Math.cos(H.pitch)) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nattribute vec4 coat;${HEAD}\n#ifdef TUFT\nattribute vec3 root;\n#else\nattribute vec4 trim;varying vec4 vTrim;\n#endif`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
 vCoat=coat;vLie=uv;
 #ifdef TUFT
 // Tufts draw back into the coat with distance, before the simpler dog takes over.
 vec3 there=(modelMatrix*vec4(0.,.4,0.,1.)).xyz;
 transformed=mix(position,root,smoothstep(13.,23.,distance(there,cameraPosition)));
 vRest=position;
 #else
 vTrim=trim;vRest=position;
 #endif`
      );
    // Loose hair would sit in the shadow of its own dog: look the shadow up a little further out.
    if (tuft)
      shader.vertexShader = shader.vertexShader.replace(
        "#include <shadowmap_vertex>",
        "#ifdef USE_SHADOWMAP\nworldPosition.xyz+=inverseTransformDirection(transformedNormal,viewMatrix)*.045;\n#endif\n#include <shadowmap_vertex>"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + COAT)
      .replace(
        "#include <map_fragment>",
        tuft
          ? `vec4 lock=texture2D(tuftMap,vLie*vec2(1.,-1.)+vec2(0.,1.));
 // The gaps are black: undo what they add to the smaller mips, or far tufts look like dark spots.
 lock.r=min(1.,lock.r/max(lock.a,.04));strand=lock.r;
 diffuseColor.rgb=coatColour()*(1.+coatLook.y*(lock.r-.74)*1.6)*mix(.9,1.1,vCoat.z);diffuseColor.a=lock.a*smoothstep(0.,.34,vCoat.z+(lock.r-.62)*.6);`
          : `vec4 comb=texture2D(furMap,vLie*coatLook.z);strand=comb.a;
 ${FACE}
 diffuseColor.rgb=coatColour()*(1.+coatLook.y*(strand-.44)*1.5);
 vec3 skinTone=mix(vec3(.022,.018,.017),coatB*.3,.06);
 float skin=max(leather,max(lip,seam)*.86);
 diffuseColor.rgb=mix(diffuseColor.rgb,skinTone*(1.-.85*max(nostril,slit*.7)*leather),skin);
 wetNose=leather;
 // Ears are thinly haired inside; eyes, collar and claws have no hair at all.
 float bare=clamp(vTrim.a/.3,0.,1.);
 diffuseColor.rgb=mix(diffuseColor.rgb,vTrim.rgb,bare*step(.001,vTrim.a));
 furry=(1.-skin)*(1.-bare);`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        tuft ? "float roughnessFactor=.74;" : "float roughnessFactor=mix(mix(.84-.16*strand,.36,wetNose),1.-fract(min(vTrim.a,1.999)),step(.31,vTrim.a));"
      )
      .replace("#include <metalnessmap_fragment>", tuft ? "float metalnessFactor=0.;" : "float metalnessFactor=step(1.5,vTrim.a);")
      .replace(
        "#include <normal_fragment_maps>",
        tuft
          ? ""
          : `{vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec2 s0=dFdx(vLie),s1=dFdy(vLie);
 vec3 q1p=cross(q1,normal),q0p=cross(normal,q0),T=q1p*s0.x+q0p*s1.x,B=q1p*s0.y+q0p*s1.y;
 float det=max(dot(T,T),dot(B,B)),k=det==0.?0.:inversesqrt(det);
 vec2 slope=(comb.xy*2.-1.)*coatLook.y*furry*.95;
 normal=normalize(normal+(T*slope.x+B*slope.y)*k);}`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
 {float edge=pow(1.-saturate(dot(normal,geometryViewDir)),2.6)*furry;
 reflectedLight.directDiffuse*=(1.+edge*1.1)*mix(1.,vCoat.w,.35);
 reflectedLight.indirectDiffuse*=(1.+edge*.7)*vCoat.w;
 reflectedLight.indirectSpecular*=vCoat.w*mix(1.,.45,furry);
 reflectedLight.directSpecular*=mix(1.,.55,furry);}`
      );
    // A tuft is lit like the skin it grows from, whichever side of it is seen.
    if (tuft)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        "vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;"
      );
  };
  const key = "coat" + (tuft ? "-tuft" : "");
  m.customProgramCacheKey = () => key;
  return m;
}
