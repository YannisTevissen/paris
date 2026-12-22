import * as THREE from "./vendor/three.module.js";

// Shirt, trousers and hair in the wind, worked out on the graphics card. Ripples
// run back along the cloth where it hangs loose, and the shading follows them.
// Heights are the model's own, seated, before the skeleton moves it.
const FLUTTER = `
uniform vec4 air;uniform vec4 load;
float clothLoose(vec3 p){
  float arm=smoothstep(.17,.25,abs(p.x));
  float shirt=smoothstep(.98,1.07,p.y)*(1.-smoothstep(1.42,1.5,p.y))*(1.-smoothstep(.02,.07,p.z)*arm);
  float leg=smoothstep(.36,.46,p.z)*smoothstep(.52,.62,p.y)*(1.-smoothstep(.8,.9,p.y))*.75;
  return shirt*(.62+.6*arm)+leg;
}
vec3 clothWave(vec3 p,vec3 k,float speed,float size,inout float height){
  float a=dot(p,k)-air.x*speed;height+=size*sin(a);return k*size*cos(a);
}
void flutter(inout vec3 p,inout vec3 n){
  float loose=clothLoose(p);if(loose<.004)return;
  float gust=air.y*loose,h=0.;
  vec3 slope=clothWave(p,vec3(17.,31.,46.),21.,gust*.0021,h)
    +clothWave(p,vec3(-39.,52.,28.),33.,gust*.0012,h)
    +clothWave(p,vec3(61.,-37.,83.),49.,gust*.00055,h);
  float chest=smoothstep(1.14,1.26,p.y)*smoothstep(0.,.09,p.z)*(1.-smoothstep(.14,.2,abs(p.x)));
  h+=chest*air.z*.0035;
  p+=n*(h+loose*clamp(load.y*n.z*.0016+load.x*n.x*.005,-.004,.009));
  n=normalize(n-(slope-n*dot(slope,n))*1.5);
}`;
const HAIR = `
uniform vec4 air;uniform vec4 load;
void flutter(inout vec3 p,inout vec3 n){
  float tip=smoothstep(1.752,1.822,p.y);if(tip<.01)return;
  float lock=sin(p.x*95.+p.z*61.);
  float push=air.y*tip*tip;
  p.z-=push*(.0042+.0021*sin(air.x*27.+lock*2.4+p.x*40.));
  p.x+=push*.0019*sin(air.x*22.+lock*3.)-load.x*tip*tip*.0022;
  p.y-=push*.0016;
}`;

export function dress(body) {
  // Clock, wind, breath; then sideways and up-and-down load.
  const air = new THREE.Vector4(),
    load = new THREE.Vector4();
  body.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { material: m } = o,
      code = /_body$/.test(m.name) ? FLUTTER : /_opacity$/.test(m.name) ? HAIR : null;
    if (!code) return;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { air: { value: air }, load: { value: load } });
      s.vertexShader =
        code +
        "\n" +
        s.vertexShader
          .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvec3 worn=position;flutter(worn,objectNormal);")
          .replace("#include <begin_vertex>", "vec3 transformed=worn;");
    };
    m.customProgramCacheKey = () => "cloth" + m.name;
  });
  let gust = 0;
  return (dt, now, wind, breath, side, front) => {
    gust += (THREE.MathUtils.clamp(wind * 0.21, 0.12, 3.4) - gust) * (1 - Math.exp(-dt * 3));
    air.set(now % 1000, gust * (0.8 + 0.2 * Math.sin(now * 2.3) * Math.sin(now * 1.1)), breath, 0);
    load.set(THREE.MathUtils.clamp(side, -2, 2), THREE.MathUtils.clamp(front, -6, 6), 0, 0);
  };
}
