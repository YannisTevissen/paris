import * as THREE from "./vendor/three.module.js";
import { Faces } from "./faces.js";
import { grain, grainMap } from "./masonry.js";
import { pavement } from "./pavement.js";
import { shopRooms } from "./shops.js";
import { FOYER } from "./foyer-room.js";

// A window is one quad. The shader draws the joinery with its own thickness, old
// glass that leans and ripples a little in every pane, and ray-traces a small
// furnished room behind it, so nothing on a façade is a flat dark rectangle.
export const ROOM = { flat: 0, shop: 1, attic: 2, hall: 3, closed: 4 };

const GLSL = `
uniform float nightLight;uniform sampler2D grainMap,shopMap;
varying vec2 vPane;varying vec3 vGlassAt,vGlassFace;flat varying vec4 vRoom,vWin,vSash,vLit;flat varying vec3 vPaint;
vec2 gTilt=vec2(0.);float gGlass=1.,gRough=.05,gAo=1.;vec3 gGlow=vec3(0.);
float gHash(float n){return fract(sin(n*12.9898)*43758.5453);}
vec3 gPick(float s,vec3 a,vec3 b,vec3 c,vec3 d){float k=floor(s*4.);return k<1.?a:k<2.?b:k<3.?c:d;}
// One bar: distance d from its centre line, half-width k. Keeps its weight when thinner than a pixel.
void gBar(float d,float k,float fw,vec2 axis,inout float cover,inout vec2 tilt){
 float a=clamp((k-abs(d))/fw+.5,0.,1.)*min(1.,2.*k/fw);
 if(a>cover){cover=a;tilt=axis*sign(d)*smoothstep(k-.014,k-.002,abs(d));}
}
// Frame, meeting stiles, transom and glazing bars of the sash at q metres from its lower corner.
float gSash(vec2 q,float fw,out vec2 tilt){
 vec2 s=vWin.zw;float c=0.;tilt=vec2(0.);
 float fat=vRoom.w==3.?.075:vRoom.w==1.?.045:.058,top=s.y*vSash.z,cols=vSash.x,rows=vSash.y;
 float bar=vRoom.w==3.?.03:.0125;
 gBar(q.x,fat,fw,vec2(1,0),c,tilt);gBar(q.x-s.x,fat,fw,vec2(1,0),c,tilt);
 gBar(q.y,fat*1.7,fw,vec2(0,1),c,tilt);gBar(q.y-s.y,fat,fw,vec2(0,1),c,tilt);
 if(vSash.z<.99)gBar(q.y-top,.04,fw,vec2(0,1),c,tilt);
 float at=q.x/s.x*cols,i=clamp(floor(at+.5),1.,max(1.,cols-1.));
 if(cols>1.5)gBar(q.x-i*s.x/cols,q.y<top?(vRoom.w==0.?.05:vRoom.w==3.?.034:.03):.02,fw,vec2(1,0),c,tilt);
 if(rows>1.5&&q.y<top){float j=clamp(floor(q.y/top*rows+.5),1.,rows-1.);gBar(q.y-j*top/rows,bar,fw,vec2(0,1),c,tilt);}
 return c;
}
bool gBox(vec3 ro,vec3 rd,vec3 lo,vec3 hi,out float t,out vec3 n){vec3 inv=1./rd;vec3 t0=(lo-ro)*inv,t1=(hi-ro)*inv;vec3 a3=min(t0,t1),b3=max(t0,t1);float a=max(max(a3.x,a3.y),a3.z),b=min(min(b3.x,b3.y),b3.z);if(b<max(a,0.))return false;t=a;n=-sign(rd)*step(a3.yzx,a3.xyz)*step(a3.zxy,a3.xyz);return true;}
// What the eye meets inside: colour already lit. ro and rd are in room metres, z going in.
vec3 gInside(vec3 ro,vec3 rd,float lit,vec3 lamp){
 float seed=vRoom.x;vec3 size=vec3(vRoom.y,vRoom.z,4.4);
 vec3 tq=(mix(vec3(0.),size,step(0.,rd))-ro)/rd;float t=min(min(tq.x,tq.y),tq.z);vec3 p=ro+rd*t,col;float sh;
 vec3 wall=gPick(gHash(seed*7.1),vec3(.62,.58,.50),vec3(.42,.47,.45),vec3(.52,.36,.28),vec3(.66,.64,.60));
 if(t==tq.z){
  float panel=step(.05,abs(fract(p.x/1.1)-.5));col=wall*(p.y<.95?.82+.1*panel:1.);sh=.8;
  // Chimney breast with its gilt mirror, or a picture, or an open door to a lit hall.
  float w=gHash(seed*3.3),mx=size.x*(.35+.3*gHash(seed*4.3));vec2 f=vec2(p.x-mx,p.y);
  if(w<.42){float mant=step(abs(f.x),.72)*step(f.y,1.06);col=mix(col,vec3(.55,.53,.5),mant);col=mix(col,vec3(.02),step(abs(f.x),.42)*step(f.y,.78));
   float g=step(abs(f.x),.62)*step(abs(f.y-1.85),.72);col=mix(col,vec3(.55,.38,.14),g);col=mix(col,vec3(.20,.22,.23)+.1*f.y,step(abs(f.x),.54)*step(abs(f.y-1.85),.64));}
  else if(w<.7){float g=step(abs(f.x),.46)*step(abs(f.y-1.6),.36);col=mix(col,vec3(.35,.25,.12),g);col=mix(col,gPick(gHash(seed*5.7),vec3(.12,.2,.26),vec3(.38,.18,.1),vec3(.1,.2,.13),vec3(.5,.45,.33))*(.6+.8*texture2D(grainMap,f*.6+seed).g),step(abs(f.x),.41)*step(abs(f.y-1.6),.31));}
  else{float g=step(abs(f.x),.5)*step(f.y,2.15);col=mix(col,vec3(.7),g);col=mix(col,vec3(.9,.62,.32)*(.3+1.2*lit),step(abs(f.x),.42)*step(f.y,2.08));}
 }else if(t==tq.x){col=wall*(p.y<.95?.82:1.);sh=.62;
  float books=step(1.2,p.z)*step(p.z,3.2)*step(.5,gHash(seed*9.9))*step(p.y,2.3);
  float b=floor(p.z*24.),r=fract(p.y*2.9);col=mix(col,gPick(gHash(b+floor(p.y*2.9)*31.),vec3(.3,.1,.06),vec3(.08,.13,.2),vec3(.4,.34,.22),vec3(.1,.16,.1))*step(.12,r)*step(r,.74+.2*gHash(b*1.7)),books);}
 else if(rd.y<0.){vec2 q=p.xz*mat2(.707,.707,-.707,.707);col=vec3(.33,.19,.10)*(.75+.4*gHash(floor(q.x*9.)+floor(q.y*2.2)*13.));
  float rug=step(abs(p.x-size.x*.5),1.05)*step(abs(p.z-2.1),.85);col=mix(col,gPick(gHash(seed*2.3),vec3(.28,.06,.05),vec3(.08,.12,.2),vec3(.4,.35,.26),vec3(.2,.2,.19)),rug);sh=.62;}
 else{col=vec3(.72,.70,.66);float r=length(p.xz-size.xz*.5);col*=1.-.16*step(abs(r-.42),.03);sh=.86;}
 // One low piece of furniture.
 float u;vec3 n;vec3 lo=vec3(size.x*(.1+.4*gHash(seed*1.7)),0.,1.5+gHash(seed*2.9)),hi=lo+vec3(.9+gHash(seed*4.1),.42+gHash(seed*6.2)*.45,.75);
 if(gBox(ro,rd,lo,hi,u,n)&&u<t){t=u;p=ro+rd*t;col=gPick(gHash(seed*8.3),vec3(.25,.15,.08),vec3(.10,.16,.20),vec3(.45,.40,.32),vec3(.22,.08,.06));sh=.45+.4*max(n.y,0.);}
 vec3 e=min(p,size-p);sh*=.5+.5*smoothstep(0.,.8,min(min(e.x,e.y),e.z));
 // Daylight reaches the floor by the window and dies away; a lamp makes its own pool.
 float day=.5*exp(-p.z*.55)+.05;vec3 bulb=vec3(size.x*(.3+.4*gHash(seed*11.)),mix(1.45,size.y-.75,step(.5,gHash(seed*12.))),2.4);
 float d=length(p-bulb);vec3 c=col*sh*(vec3(.80,.88,1.)*day*(1.-nightLight*.985)*.34+lamp*lit*(.10+.75/(.55+d*d))*mix(.45,1.6,nightLight));
 // The shade itself, glowing.
 float k=(bulb.z-ro.z)/rd.z;vec2 q=ro.xy+rd.xy*k-bulb.xy;
 float shade=smoothstep(.02,-.02,max(abs(q.y)-.13,abs(q.x)-.2-q.y*.45));
 if(k<t+.6)c=mix(c,lamp*(.05+lit*mix(1.3,3.6,nightLight)),shade);
 return c;
}
// Shops: a painted back wall and a dressed window, with real depth between them.
vec3 gShop(vec3 ro,vec3 rd,float lit,vec3 lamp){
 vec3 size=vec3(vRoom.y,vRoom.z,3.4);float type=vLit.z,seed=vRoom.x;vec2 cell=vec2(mod(type,4.),3.-2.*floor(type/4.));
 vec3 tq=(mix(vec3(0.),size,step(0.,rd))-ro)/rd;float t=min(min(tq.x,tq.y),tq.z);vec3 p=ro+rd*t,col;
 if(t==tq.z){vec2 uv=vec2(fract(p.x/3.6+seed),clamp(p.y/2.9,.01,.99));col=textureGrad(shopMap,(cell+clamp(uv,.004,.996))/4.,vec2(.0006,0.),vec2(0.,.0006)).rgb;col*=.9;}
 else if(t==tq.x){vec2 uv=vec2(fract(p.z/3.6+.3),clamp(p.y/2.9,.01,.99));col=textureGrad(shopMap,(cell+clamp(uv,.004,.996))/4.,vec2(.0006,0.),vec2(0.,.0006)).rgb*.6;}
 else if(rd.y<0.){vec2 q=floor(p.xz*2.6);col=mix(vec3(.34,.31,.27),vec3(.10,.10,.10),mod(q.x+q.y,2.)*step(.4,gHash(type*3.7+1.)))*.6;}
 else{vec2 q=abs(fract(p.xz*vec2(.9,1.1))-.5);col=vec3(.42,.39,.35)+vec3(4.,3.2,2.2)*smoothstep(.1,.05,length(q));}
 col*=.62+.38*exp(-p.z*.2);
 float k=(.42-ro.z)/rd.z;vec3 g=ro+rd*k;vec2 uv=vec2(fract(g.x/2.7+seed*3.),g.y/2.9);
 if(uv.y>0.&&uv.y<1.){vec4 show=textureGrad(shopMap,(cell+vec2(clamp(uv.x,.004,.996),uv.y-1.))/4.,dFdx(vPane)/10.8,dFdy(vPane)/11.6);col=mix(col,show.rgb*1.15,show.a);}
 return col*(lamp*lit*mix(.62,2.1,nightLight)+vec3(.1,.11,.12)*(1.-nightLight)+.012);
}
${FOYER}
void gWindow(inout vec3 c){
 // An opal lantern: nothing but its own light.
 if(vLit.w>.3&&vLit.w<.7){c=vec3(.62,.57,.48);gGlow=vec3(1.,.66,.34)*mix(.03,1.9,nightLight)*(.75+.25*smoothstep(0.,.05,min(vPane.x,vWin.z-vPane.x)));gGlass=0.;gRough=.35;return;}
 vec2 s=vWin.zw,q=vPane;float fw=max(.0008,max(fwidth(q.x),fwidth(q.y)));
 vec3 N=normalize(vGlassFace),U=vec3(0.,1.,0.),T=normalize(cross(U,N)),V=normalize(vGlassAt-cameraPosition);
 vec3 rd=vec3(dot(V,T),dot(V,U),max(.04,-dot(V,N)));float far=distance(cameraPosition,vGlassAt),seed=vRoom.x;
 vec2 bevel;float frame=gSash(q,fw,bevel);
 // Louvred shutters pulled to.
 if(vRoom.w==4.){float l=fract(q.y/.052),v=1.-smoothstep(.006,.03,fw);vec2 e=min(q,s-q);float half_=abs(q.x-s.x*.5);
  float rail=max(step(min(min(e.x,e.y),half_),.05),step(abs(q.y-s.y*.45),.045));
  c=vPaint*(.82+.3*texture2D(grainMap,q*.4+seed).r)*mix(1.,mix(.66,1.1-.8*l,v),1.-rail)*mix(.55,1.,smoothstep(.0,.012,half_));gTilt=vec2(0.,.5)*(1.-rail)*v;gAo=mix(1.,.35+.65*(1.-l),v*(1.-rail))*smoothstep(-.01,.05,min(e.x,min(e.y,half_+.045)));
  gGlass=0.;gRough=.55;return;}
 // The glass sits behind the face of the sash, so bars show their inner edge.
 vec2 in_=q+rd.xy/rd.z*.042,skip;float rebate=far<60.?gSash(in_,fw,skip):0.;
 float leaf=floor(q.x/s.x*vSash.x)+7.*floor(q.y/max(.2,s.y*vSash.z/max(1.,vSash.y)));
 vec2 lean=vec2(gHash(seed+leaf*3.1),gHash(seed*1.3+leaf*5.7))-.5;
 bool open=vSash.w>0.&&q.y<s.y*vSash.z&&(gHash(seed*31.)>.5?q.x<s.x*.5:q.x>s.x*.5)&&vRoom.w!=1.&&vRoom.w!=3.;
 // Big panes are plate glass. Those of the foyer were each set by hand, never quite alike.
 float old=vRoom.w==1.?.12:vLit.w>.7?.6:vRoom.w==3.?.2:1.;
 if(!open)gTilt=lean*.034*old+(texture2D(grainMap,in_*.33+seed).rg-.5)*.05*(vLit.w>.7?.25:old)*(1.-smoothstep(.01,.08,fw));
 float lit=vLit.x,warm=vLit.y;vec3 lamp=mix(vec3(1.,.55,.22),vec3(1.,.80,.55),smoothstep(.55,.95,warm));
 vec3 ro=vec3(vWin.xy+in_,0.),inside,cloth=vec3(0.);float veil=0.;
 if(vLit.w>.7)inside=gFoyer(ro,rd,fwidth(q));
 else if(vRoom.w==1.)inside=gShop(ro,rd,lit,lamp);
 else{
  inside=mix(vec3(.009,.011,.013)*(1.-.9*nightLight)+lamp*lit*mix(.035,.42+.4*warm,nightLight),far<64.?gInside(ro,rd,lit,lamp):vec3(0.),1.-smoothstep(38.,62.,far));
  // Curtains and blinds are cloth in daylight: they take the sun and the shade of the street.
  vec2 w=in_+rd.xy/rd.z*.09;float h=gHash(seed*17.1),x=min(w.x,s.x-w.x),y=w.y/s.y;
  float tied=mix(1.15,.7+.5*smoothstep(.0,.55,abs(y-.33)),step(.5,gHash(seed*37.))),fold=.5+.5*sin(w.x*(46.+20.*h)+sin(y*3.+seed)*1.6);
  float drape=h>.34&&vRoom.w==0.?smoothstep(.02,-.02,x-s.x*(.13+.15*gHash(seed*5.))*tied):0.;
  float net=vRoom.w!=3.&&gHash(seed*21.3)>.52?(gHash(seed*23.)>.45?1.:step(y,.46))*(.62+.22*fold):0.;
  vec3 stuff=gPick(gHash(seed*19.1),vec3(.62,.57,.47),vec3(.50,.44,.34),vec3(.30,.07,.055),vec3(.12,.16,.22));
  cloth=mix(vec3(.66,.65,.61)*(.62+.38*fold),stuff*(.35+.65*fold),drape);veil=max(net,drape*.97);
  float blind=gHash(seed*29.7);if(blind>.86){float low=1.-(blind-.86)*5.5;float b=smoothstep(low-.01,low+.01,y);cloth=mix(cloth,vec3(.63,.60,.53),b);veil=max(veil,b*.95);}
  if(vRoom.w==3.)veil=0.;
  inside*=1.-veil;inside+=cloth*veil*lamp*lit*mix(.05,.62+.4*warm,nightLight);
 }
 vec2 dirt=texture2D(grainMap,q*.21+seed*2.).rg;
 float grub=.035+.10*smoothstep(.5,.8,dirt.r)+.18*smoothstep(.12,.0,min(q.x,min(s.x-q.x,q.y)));
 c=mix(vec3(.004),cloth*.5,veil)+vec3(.30,.28,.25)*grub*(open?0.:.35);
 gGlow=inside*.88;gRough=.035+.3*grub+(vLit.w>.7?.03:.12)*smoothstep(30.,110.,far);gGlass=open?0.:1.;if(open)gRough=1.;
 // The reveal darkens the edges; bars drop a thin shadow on what is behind them.
 vec2 e=min(q,s-q);float deep=.55+.45*smoothstep(0.,.22,min(e.x,min(e.y+.1,s.y-q.y)));c*=deep;gGlow*=mix(1.,deep,.7);
 if(open){float sw=smoothstep(.34,.02,min(q.x,s.x-q.x));vec3 door=vPaint*.4;gGlow=mix(gGlow,vec3(0.),sw*.8);c=mix(c,door,sw*.75);}
 rebate=open?0.:clamp(rebate-frame,0.,1.);
 float wood=clamp(frame+rebate,0.,1.);
 if(open&&frame<1.){vec2 z=min(q,s-q);wood=max(clamp((.058-min(z.x,z.y))/fw+.5,0.,1.),step(abs(q.y-s.y*vSash.z),.04));}
 vec3 paint=vPaint*(.9+.2*dirt.g)*mix(1.,.62,smoothstep(.1,.0,q.y)*dirt.r);
 c=mix(c,paint*(frame>=rebate?1.:.5),wood);gGlow*=1.-wood;gTilt=mix(gTilt,bevel*.55,wood);gGlass*=1.-wood;
 gRough=mix(gRough,vRoom.w==3.?.42:.5,wood);gAo=mix(1.,.62+.38*deep,1.);
 // Espagnolette: a thin iron rod and its handle on the meeting stile.
 if(vRoom.w==0.&&far<22.&&!open){float rod=step(abs(q.x-s.x*.5-.02),.006)*step(q.y,s.y*vSash.z-.05),knob=step(length((q-vec2(s.x*.5+.02,1.02))*vec2(1.,.6)),.022);c=mix(c,vec3(.05,.045,.04),max(rod*.75,knob)*frame);}
}`;
let shared = null;
export function glassMaterial() {
  if (shared) return shared;
  grain.value ??= grainMap();
  const m = new THREE.MeshStandardMaterial({ color: "#1c2226", roughness: 0.05, metalness: 0 });
  m.name = "windows";
  const shopMap = { value: shopRooms() };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { nightLight: pavement.nightLight, grainMap: grain, shopMap });
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 room,pane,sash,paint,lit;
varying vec2 vPane;varying vec3 vGlassAt,vGlassFace;flat varying vec4 vRoom,vWin,vSash,vLit;flat varying vec3 vPaint;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vPane=uv;vRoom=room;vWin=pane;vSash=sash;vPaint=paint.rgb*paint.rgb;vLit=vec4(lit.xy,floor(lit.z*255.+.5),lit.w);
vGlassAt=(modelMatrix*vec4(transformed,1.)).xyz;vGlassFace=normalize(mat3(modelMatrix)*objectNormal);`
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + GLSL)
      .replace("#include <map_fragment>", "gWindow(diffuseColor.rgb);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=0.;")
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 N=normalize(vGlassFace),T=normalize(vec3(N.z,0.,-N.x));
normal=normalize((viewMatrix*vec4(N+T*gTilt.x+cross(N,T)*gTilt.y,0.)).xyz);}`
      )
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=gGlow;")
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
if(vLit.w>.7){vec4 g=gGarden(vGlassAt,reflect(normalize(vGlassAt-cameraPosition),inverseTransformDirection(normal,viewMatrix)));radiance=min(radiance,vec3(1.1))*g.rgb+vec3(1.,.5,.14)*g.a*nightLight*.55;
// The low sun flashes in a pane here and there, and never drowns the bronze around it.
reflectedLight.directSpecular=min(reflectedLight.directSpecular*(.25+.75*g.g),vec3(1.5,1.3,1.05));}`
      )
      // Two faces of glass, not one.
      .replace(
        "#include <lights_physical_fragment>",
        "#include <lights_physical_fragment>\nmaterial.specularColor=mix(material.specularColor,vec3(.1),gGlass);"
      )
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse*=gAo;");
  };
  m.customProgramCacheKey = () => "windows-1";
  return (shared = m);
}

const linear = new THREE.Color();
const hash = (n) => {
  const h = Math.sin(n) * 43758.5453;
  return h - Math.floor(h);
};
// The glazier: one call, one window.
export class Glazier extends Faces {
  constructor() {
    super(
      {
        room: [4, Float32Array],
        pane: [4, Float32Array],
        sash: [4, Float32Array],
        paint: [4, Uint8Array, true],
        lit: [4, Uint8Array, true],
      },
      512
    );
  }
  // room: seed, room width and height, kind of room; off: the window's corner in it;
  // cols, rows, transom: the joinery; open: a leaf folded back; type: which shop.
  window(x0, x1, y0, y1, z, o) {
    const w = x1 - x0,
      h = y1 - y0,
      s = this.state,
      kind = o.kind ?? 0,
      W = o.w ?? w + 1,
      H = o.h ?? h + 0.6;
    s.room = [o.seed, W, H, kind];
    s.pane = [o.x ?? (W - w) / 2, o.y ?? 0.1, w, h];
    s.sash = [o.cols ?? 2, o.rows ?? 3, o.transom ?? 1, o.open ? 1 : 0];
    linear.set(o.paint ?? "#e9e4d8");
    s.paint = [linear.r, linear.g, linear.b, 1].map((c) => Math.round(255 * Math.sqrt(c)));
    const on = hash(o.seed * 13.7) < (kind === 1 ? 0.94 : kind === 3 ? 0.6 : 0.3);
    s.lit = [on ? 255 : 0, Math.floor(255 * hash(o.seed * 17.53)), o.type ?? 0, o.foyer ?? 0];
    this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], [0, 0], [w, 0], [w, h], [0, h]);
  }
}
