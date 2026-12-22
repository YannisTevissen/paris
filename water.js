import * as THREE from "./vendor/three.module.js";
import { BANK } from "./fogbank.js";
import { hazeUniforms } from "./haze.js";
import { reflectionUniforms, sunUniform } from "./materials.js";

// The Varsovie basin: rippled water that mirrors the tower and the sky, and
// twenty water cannons drawn as ballistic spray. One clock, two draw calls.
const clock = { value: 0 };
export const mirror = { value: 0 };
export const waterLight = { sun: new THREE.Color(1, 0.8, 0.6), sky: new THREE.Color(0.5, 0.6, 0.8) };
const NOISE = `
 float wHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 // Value noise with its analytic slope.
 vec3 wNoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.),d=30.*f*f*(f*(f-2.)+1.);
  float a=wHash(i),b=wHash(i+vec2(1,0)),c=wHash(i+vec2(0,1)),e=wHash(i+vec2(1,1));
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+e)*u.x*u.y,d*(vec2(b-a,c-a)+(a-b-c+e)*u.yx));}
`;

export function basinWater() {
  const m = new THREE.MeshPhysicalMaterial({ color: "#1c4a4c", roughness: 0.07, metalness: 0 });
  m.name = "water";
  m.userData.ground = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, reflectionUniforms, { seconds: clock, poolMirror: mirror });
    s.vertexShader =
      "varying vec3 basin;\n" +
      s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n basin=(modelMatrix*vec4(position,1.)).xyz;");
    s.fragmentShader =
      "varying vec3 basin;uniform float seconds,poolMirror;uniform sampler2D tReflect;uniform mat4 reflectMatrix;\n" +
      NOISE +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          // Spray lands across the middle of the basin and churns it.
          vec2 b=basin.xz;
          float churn=exp(-pow((b.y+156.)/8.5,2.))*smoothstep(13.5,6.,abs(b.x))+.55*exp(-pow((b.y+120.5)/3.,2.))*smoothstep(12.,8.,abs(b.x));
          vec2 slope=vec2(0.);float amp=.030+.16*churn,freq=.62;vec2 q=b;
          float px=length(fwidth(b));
          for(int i=0;i<6;i++){float t=seconds*(.55+.23*float(i));vec2 drift=vec2(cos(float(i)*2.4),sin(float(i)*2.4))*t;
            slope+=wNoise(q*freq+drift).yz*amp*(1.-smoothstep(.25,1.1,px*freq));q=mat2(.8,.6,-.6,.8)*q;freq*=1.93;amp*=.78;}
          float froth=wNoise(b*2.3+slope*3.+vec2(0.,seconds*.8)).x*.6+wNoise(b*6.1-vec2(seconds*.9,0.)).x*.4;
          float foam=smoothstep(1.02,1.42,froth+churn*.95);
          diffuseColor.rgb=mix(diffuseColor.rgb*(.8+.3*wNoise(b*.13).x),vec3(.86,.9,.9),foam);`
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.75,foam);")
        .replace(
          "#include <normal_fragment_maps>",
          "#include <normal_fragment_maps>\n vec3 ripple=normalize(vec3(-slope.x,1.,-slope.y));normal=normalize((viewMatrix*vec4(ripple,0.)).xyz);"
        )
        .replace(
          "#include <opaque_fragment>",
          `if(poolMirror>.5){
            vec4 rc=reflectMatrix*vec4(basin,1.);
            vec3 toEye=normalize(cameraPosition-basin);
            float reach=length(cameraPosition-basin);
            vec2 ruv=rc.xy/rc.w-ripple.xz*vec2(.55,1.)*clamp(9./reach,.12,.7)*.42;
            float facing=clamp(dot(ripple,toEye),0.,1.);
            float fresnel=.02+.98*pow(1.-facing,5.);
            vec3 seen=textureLod(tReflect,clamp(ruv,.002,.998),.6+churn*2.).rgb;
            vec3 body=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
            outgoingLight=body*(1.-fresnel*(1.-foam))+seen*min(1.,fresnel*1.25+.05)*(1.-foam)+min(reflectedLight.directSpecular,vec3(5.))*(1.-foam*.8);
          }
          #include <opaque_fragment>`
        );
  };
  return m;
}

const G = 9.81;
export function waterCannons(scene, nozzles) {
  // Each nozzle: position, launch speeds. Particles recycle along the arc.
  const EACH = 380,
    SPLASH = 46,
    total = nozzles.length * (EACH + SPLASH);
  const start = new Float32Array(total * 3),
    launch = new Float32Array(total * 4),
    dice = new Float32Array(total * 4);
  let n = 0;
  for (const j of nozzles) {
    const flight = (j.up + Math.sqrt(j.up * j.up + 2 * G * (j.y - j.water))) / G;
    for (let i = 0; i < EACH + SPLASH; i++, n++) {
      const splash = i >= EACH;
      start.set(splash ? [j.x, j.water, j.z - j.out * flight] : [j.x, j.y, j.z], n * 3);
      launch.set([j.up, j.out, splash ? -1 : 1, flight], n * 4);
      dice.set([Math.random(), Math.random(), Math.random(), splash ? Math.random() : (i + Math.random()) / EACH], n * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(start, 3));
  g.setAttribute("launch", new THREE.BufferAttribute(launch, 4));
  g.setAttribute("dice", new THREE.BufferAttribute(dice, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      seconds: clock,
      toSun: sunUniform,
      sun: { value: waterLight.sun },
      sky: { value: waterLight.sky },
      viewport: { value: 720 },
      ...hazeUniforms,
    },
    vertexShader: `
    ${BANK}
    attribute vec4 launch,dice;uniform float seconds,viewport;uniform vec3 toSun;varying float alpha,seed,back,grain;
    void main(){
      vec3 p=position;float size;seed=dice.x*37.+dice.y*11.;
      if(launch.z>0.){
        float cycle=seconds/launch.w+dice.w,k=fract(cycle),t=k*launch.w,born=seconds-t;
        // The pumps breathe, so the stream never looks like a wire.
        float pulse=1.+.018*sin(born*5.3+position.x*2.1)+.012*sin(born*11.7+position.z);
        p+=vec3(0.,launch.x*t*pulse-.5*${G}*t*t,-launch.y*t*pulse);
        float wide=.03+.62*pow(k,1.35);vec3 r=(dice.xyz*2.-1.);r*=length(r)*.75+.25;
        p+=r*wide*vec3(1.,1.15,1.7);p.x+=.25*k*k*sin(seconds*.7);
        size=mix(.16,.92,pow(k,.8))*(.7+.6*dice.y);
        alpha=mix(.62,.12,smoothstep(0.,.75,k))*smoothstep(1.,.96,k);grain=mix(.25,1.,smoothstep(0.,.35,k));
      }else{
        float k=fract(seconds*(.7+.5*dice.x)+dice.w);
        float a=dice.y*6.2832,d=sqrt(dice.z)*1.7;
        p+=vec3(cos(a)*d*(.6+k*.7),k*(1.-k)*4.*(.3+1.1*dice.x)+.05,sin(a)*d*(.9+k));
        size=mix(.5,1.7,k);alpha=.17*(1.-k)*smoothstep(0.,.12,k);grain=1.;
      }
      vec4 mv=viewMatrix*vec4(p,1.);
      back=.3+3.2*pow(max(0.,dot(normalize(p-cameraPosition),toSun)),7.);
      gl_Position=projectionMatrix*mv;
      float px=size*.5*viewport*projectionMatrix[1][1]/max(.4,-mv.z);
      alpha*=min(1.,px/1.6)*exp(-bankDepth(p-cameraPosition));gl_PointSize=clamp(px,1.6,240.);
    }`,
    fragmentShader: `
    uniform vec3 sun,sky;varying float alpha,seed,back,grain;
    ${NOISE}
    void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);if(r>1.)discard;
      float n=wNoise(p*2.3+seed).x*.6+wNoise(p*5.9-seed).x*.4;
      float a=alpha*smoothstep(1.,.1,r+grain*.75*(n-.42));if(a<.004)discard;
      gl_FragColor=vec4(vec3(.9,.95,1.)*(sky*.95+mix(sun,vec3(dot(sun,vec3(.3,.6,.1))),.42)*back*.3),a);}`,
  });
  m.userData.ground = true;
  const points = new THREE.Points(g, m);
  points.renderOrder = 3;
  points.frustumCulled = false;
  points.onBeforeRender = (renderer) => {
    m.uniforms.viewport.value = renderer.getRenderTarget()?.height || renderer.domElement.height;
  };
  points.userData.static = true;
  scene.add(points);
  return (t) => (clock.value = t);
}
