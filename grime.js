import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { flights, ramps } from "./terrain.js";
import { FIELD, pavement } from "./pavement.js";

// What weather, traffic and people leave behind. Every mark has a cause: water runs
// down from a ledge and washes what it touches, soot stays where the rain cannot
// reach, mud splashes up from the pavement, gum falls where people stand and wait.
// The chunks below are shared by the walls (masonry.js, materials.js), the floor
// (paving.js) and the bronzes (statues.js), so one stretch of town ages as a whole.

// ---- Where people linger ----
// Radius and strength round the things that hold people up, by the label they carry
// among the obstacles.
const HAUNTS = [
  [/^(Abribus|Metro railing|Kiosk|Fountain)/, 3.4, 0.9],
  [/^(Banc|Bench)/, 2.1, 0.95],
  [/^(Corbeille|Litter bin|bin)/, 1.5, 1],
  [/^(Table|Café table|Cart|Étal|Terminal|Map)/, 1.7, 0.55],
  [/^(Muret|Statue|Feu|Colonne Morris|Letter box|Bike rack)/, 1.5, 0.6],
  [/^(Lamp post|Bollard|Potelet)/, 0.6, 0.7],
];
// Falls off with distance to a point or to the line a wall follows.
export function haunts(obstacles) {
  const spots = [];
  for (const o of obstacles) {
    const [, r, a] = HAUNTS.find(([name]) => name.test(o.label)) ?? [];
    if (!r) continue;
    const [ax, az, bx, bz] = o.line ?? [o.x, o.z, o.x, o.z];
    spots.push([ax, az, bx, bz, r + (o.line ? 0.3 : Math.min(1.5, Math.max(o.w ?? 0, o.d ?? 0) / 2)), a]);
  }
  for (const [x, z] of map.trees) spots.push([x, z, x, z, 1.7, 0.55]);
  for (const { x, z, nx, nz } of ramps) spots.push([x + nx, z + nz, x + nx, z + nz, 2.6, 0.8]);
  // The view point: everybody stops along the edge of the terrace and before the steps.
  spots.push([-34, -33.4, 34, -33.4, 3, 1], [-15, -15, 15, -15, 3.4, 0.6]);
  for (const [start, end] of flights)
    for (const s of start < -20 ? [-1, 1] : [0]) for (const z of [start + 1, end - 1.2]) spots.push([s * 54 - 17, z, s * 54 + 17, z, 1.6, 0.7]);
  return spots;
}
// One byte for each texel of a map over the ground field, `k` texels to the metre.
export function footfall(w, h, k, obstacles) {
  const out = new Uint8Array(w * h);
  for (const [ax, az, bx, bz, r, a] of haunts(obstacles)) {
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - FIELD.x) * k)),
      i1 = Math.min(w, Math.ceil((Math.max(ax, bx) + r - FIELD.x) * k)),
      j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - FIELD.z) * k)),
      j1 = Math.min(h, Math.ceil((Math.max(az, bz) + r - FIELD.z) * k)),
      dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz || 1;
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const x = FIELD.x + (i + 0.5) / k - ax,
          z = FIELD.z + (j + 0.5) / k - az,
          t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)),
          d = 1 - ((x - t * dx) ** 2 + (z - t * dz) ** 2) / (r * r);
        if (d > 0) out[j * w + i] = Math.max(out[j * w + i], 255 * a * d * Math.sqrt(d));
      }
  }
  return out;
}

// ---- Walls ----
// Needs mHash, mLine, grainMap, streetMap and lampField from masonry.js.
// at, face: place and outward normal in the world. h: metres above the pavement.
// under, depth: how far below a ledge, and how far that ledge stands out.
export const WALL = `
float gmLod(float metres,float px){return log2(max(1.,px*512.*metres));}
void gmWall(inout vec3 c,inout float rough,vec2 p,vec3 at,vec3 face,float h,float under,float depth,float upright,vec4 soft,vec4 mid,vec4 fine,float px,float seed,float bronze){
 // Some stretches were cleaned lately, others never.
 vec4 place=texture2D(grainMap,at.xz*.0061+vec2(.13,.41));
 float old=.34+.66*smoothstep(.24,.72,.78*place.r+.3*fract(seed*5.3+.2)),near=1.-smoothstep(.004,.02,px);
 float kerb=texture2D(streetMap,(at.xz+face.xz*1.2-lampField.xy)/lampField.zw).b;
 float road=at.z>46.?exp(min(0.,kerb+1.)*.16):.3,soot=(.55+.75*road)*(.4+.75*old);
 // Rain takes the same ways down for a century. Between its broad pale tracks the dust stays.
 float broad=texture2D(grainMap,vec2(p.x*.052+seed*1.7+.012*soft.g,p.y*.0068+.3)).r;
 float run=texture2D(grainMap,vec2(p.x*.17+seed*2.3+.007*mid.r,p.y*.0105)).g;
 c=mix(c,c*vec3(1.13,1.12,1.11),smoothstep(.54,.8,broad)*upright*(.5+.5*run));
 c=mix(c,c*vec3(.64,.60,.55),smoothstep(.56,.22,broad)*(.25+.75*old)*(.5+1.1*(run-.15))*upright);
 // Thin dark threads inside the dry stretches.
 c=mix(c,c*vec3(.50,.46,.41),smoothstep(.60,.80,run)*smoothstep(.66,.4,broad)*(.2+.7*old)*upright);
 // Tears below ledges and sills: each column has its own length.
 float tail=smoothstep(.46,.74,run)*exp(-under/(.3+4.2*broad*broad))*step(.02,depth)*upright;
 c=mix(c,vec3(.085,.075,.06),clamp(tail*.72*soot,0.,.8));
 // Black crust where the ledge keeps the rain off, with a ragged lower edge.
 float lee=1.-smoothstep(.02,.16+.75*min(depth,.8)*(.35+1.1*mid.r),under);
 c=mix(c,vec3(.06,.053,.047)*(.7+.7*mid.g),clamp(lee*step(.04,depth)*(.3+.55*soft.g)*soot*upright,0.,.8));
 // Every step outside throws up mud, and the wall drinks what lies at its foot.
 float lap=.2+.42*mid.r*(.5+old)+.3*(soft.g-.5),splash=1.-smoothstep(lap*.2,lap+.1,h);
 c=mix(c,vec3(.095,.082,.062)*(.75+.6*mid.g),splash*(.52+.36*old)*upright);
 float rise=(1.-smoothstep(.25,.75+.7*soft.r,h))*smoothstep(.36,.62,soft.g*.5+place.g*.5);
 c*=mix(vec3(1.),vec3(.62,.585,.53),rise*upright*(.45+.55*old));
 // Salts bloom where the damp stops; green holds on in the last hand above the ground.
 c=mix(c,vec3(.50,.47,.41),.34*old*exp(-pow((h-.8-.6*soft.r)/.05,2.))*smoothstep(.42,.7,mid.g)*upright*near);
 c=mix(c,vec3(.062,.078,.03),.72*(1.-smoothstep(.03,.2+.25*mid.r,h))*smoothstep(.38,.62,soft.r)*old*upright);
 // Shoulders, hands and bags grease the stone at their own height.
 c*=1.-.16*exp(-pow((h-1.12)/.34,2.))*smoothstep(.4,.7,soft.r)*upright;
 // Verdigris washed out of the bronze above.
 c=mix(c,mix(vec3(.10,.17,.12),vec3(.13,.075,.035),step(.5,mid.r)),bronze*smoothstep(.40,.72,run)*exp(-under/1.1)*.62*upright);
 if(near>.01&&h<2.7&&upright>.5&&bronze<.5){
  // Old hairline cracks.
  float crack=mLine(abs(soft.g-.5)*.62,.0014,px)*smoothstep(.60,.72,soft.r);
  c*=1.-.6*crack*near;
  // What is left of posters torn down and tags scrubbed off.
  float u=p.x/3.1+seed*9.,i=floor(u),one=mHash(vec2(i,seed*131.)),two=mHash(vec2(i+7.3,seed*57.+3.));
  vec2 q=vec2((u-i-.5)*3.1+(two-.5)*.9,h-1.42-.3*(one*7.-floor(one*7.)-.5));
  if(one>.8){
   float bill=max(abs(q.x)-.3,abs(q.y)-.42)+.05*(mid.a-.4)+.016*(fine.r-.5);
   float paper=textureLod(grainMap,p*vec2(.9,.62)+two,gmLod(.9,px)).g;
   c=mix(c,c*1.2,smoothstep(.012,-.012,bill)*.7*near);
   c=mix(c,vec3(.43,.41,.36)*(.8+.35*fine.b),smoothstep(.008,-.004,bill)*smoothstep(.50,.56,paper)*.75*near);
   c*=1.-.4*smoothstep(.03,.0,abs(bill))*smoothstep(.35,.6,paper+.1)*near;
  }else if(one<.15){
   float patchy=1.-smoothstep(.55,1.,length(q/vec2(.95,.44))+.5*(mid.r-.5));
   float loop=abs(textureLod(grainMap,vec2(p.x*.62+two,h*.86),gmLod(.6,px)).r-.5);
   c=mix(c,c*vec3(1.2,1.21,1.24)+.012,patchy*.75*near);
   c=mix(c,mix(vec3(.10,.12,.2),vec3(.2,.08,.09),step(.5,two)),smoothstep(.05,.02,loop)*patchy*.24*near);
  }
 }
 rough=min(.97,rough+.05*splash);
}
// Roofs and joinery: streaks down the metal, sun-bleached paint, hands round the handle.
void gmZinc(inout vec3 c,inout float metal,vec2 p,vec4 soft,vec4 mid,float seed){
 float run=texture2D(grainMap,vec2(p.x*.24+seed*3.1+.01*mid.r,p.y*.02)).g;
 float dark=smoothstep(.5,.8,run*.8+.25*soft.g);
 c=mix(c,vec3(.075,.07,.062),dark*.5);c=mix(c,vec3(.46,.47,.46),smoothstep(.44,.2,run)*.3);metal*=1.-.6*dark;
}
void gmPaint(inout vec3 c,inout float rough,vec3 at,float h,vec4 soft,vec4 mid,float seed){
 float sun=smoothstep(.3,.9,fract(seed*7.7)*.6+.5*soft.r);
 c=mix(c,vec3(dot(c,vec3(.3,.55,.15)))*1.25+.014,sun*.34);rough+=.16*sun;
 c*=1.-.34*exp(-pow((h-1.1)/.2,2.))*smoothstep(.35,.75,mid.r);
 c=mix(c,vec3(.08,.07,.055),(1.-smoothstep(.02,.3+.3*mid.g,h))*.5);
}
`;

// ---- Walls cast or cut from one scan: terraces, stair cheeks, plinths ----
// Needs ntNoise and ntFbm from materials.js; h is taken from the nearest pavement.
export const BLOCK = `
void gmBlock(inout vec3 c,vec3 at,vec3 n,vec2 wp){
 float up=abs(n.y),wall=1.-smoothstep(.3,.7,up),old=smoothstep(.3,.62,ntFbm(at.xz*.031+3.7));
 float run=ntNoise(vec2(wp.x*2.9,at.y*.11)),wide=ntNoise(vec2(wp.x*.55+7.,at.y*.06));
 c*=1.+wall*(.16*(wide-.5)-(.12+.3*old)*smoothstep(.48,.86,run)*(.4+.8*wide));
 c=mix(c,vec3(.075,.085,.045),wall*old*.4*smoothstep(.5,.8,ntFbm(wp*vec2(.9,.35)+11.)));
 // Lichen in pale rounds on whatever faces the sky, dirt between them.
 float top=smoothstep(.6,.95,n.y);
 c*=1.-top*(.12+.24*old)*smoothstep(.35,.7,ntFbm(wp*1.9));
 c=mix(c,vec3(.42,.42,.30),top*old*.4*smoothstep(.70,.76,ntNoise(wp*7.3)*.6+.4*ntNoise(wp*19.)));
}
`;

// ---- Floor ----
const f = (v) => v.toFixed(3);
// The tread under a point: how far from the riser behind (0) to the worn nose (1).
const TREAD = flights
  .map(([start, end, n]) => ` if(p.y<${f(start)}&&p.y>${f(end)}${start < -20 ? "&&abs(p.x)>36." : ""}){t=(${f(start)}-p.y)*${f(n / (start - end))};deep=${f((start - end) / n)};}`)
  .join("\n");
// Needs the helpers of paving.js. `use` is how much people stand about here.
export const FLOOR = `
float gmTread(vec2 p){float t=-1.,deep=1.;
${TREAD}
 return t<0.?-1.:fract(t);
}
// Trodden gum, most of it years old: grey-black, a few still pale.
void gmGum(inout vec3 c,vec2 p,float size,float share,float px,float seen,ivec2 salt){
 vec2 g=p/size,cell=floor(g);vec4 h=texelFetch(slabDice,(ivec2(cell)+salt)&63,0);
 if(h.a>share)return;
 float r=.012+.02*h.b*h.b;vec2 v=(g-cell-.15-.7*h.rg)*size;
 float a=atan(v.y,v.x),d=length(v*vec2(1.,1.+.35*(h.r-.5)))*(1.+.12*sin(a*3.+h.b*40.)+.07*sin(a*5.+h.g*50.));
 float spot=(1.-smoothstep(r-px*.6,r+px*.6+.002,d))*min(1.,(r*r)/(px*px));
 c=mix(c,h.b>.93?c*1.35+.03:c*.3+.004,spot*.82*seen);
}
// Something spilled: a pool with a darker rim and a few drops beside it.
float gmSpill(vec2 p,float share,vec4 fine){
 vec2 g=p/2.9,cell=floor(g);vec4 h=texelFetch(slabDice,(ivec2(cell)+ivec2(37,5))&63,0);
 vec2 v=(g-cell-.3-.4*h.rg)*2.9;
 float r=.16+.42*h.b*h.b,d=length(v*vec2(1.,1.+.8*h.r))+.42*(fine.r-.5)+.2*(fine.b-.5)*fine.g;
 float pool=1.-smoothstep(r-.03,r+.02,d),rim=exp(-pow((d-r)/.022,2.));
 float drops=step(.86,fine.a)*(1.-smoothstep(r,r+.35,d));
 return step(h.a,share)*max(pool*.55,max(rim*.8,drops*.5));
}
// The line where a layer of noise crosses one half, at an even width even where it is flat.
float gmTrace(float n,float steep,float w,float px){
 float grade=length(vec2(dFdx(n),dFdy(n)))/max(px,1e-4);
 return gLine(abs(n)/clamp(grade,steep*.25,steep*3.),w,px)*smoothstep(steep*.12,steep*.4,grade);
}
void gmFloor(inout vec3 c,inout float polish,vec2 p,float px,float use,float sky,vec4 broad,vec4 mid,vec4 fine,float busy){
 // Seen at a slant a spot is squeezed one way only, so it lasts further than a line.
 float dot2=1.2*sqrt(length(dFdx(p))*length(dFdy(p)));
 if(dot2<.06){
  float seen=1.-smoothstep(.035,.06,dot2);
  gmGum(c,p,.29,.05+use*.62,dot2,seen,ivec2(5,49));gmGum(c,p+.13,.47,use*.4+busy*.4,dot2,seen,ivec2(44,18));
 }
 if(dot2<.2){
  float spill=gmSpill(p,.15+.5*use,fine)*(1.-smoothstep(.1,.2,dot2));
  c*=1.-.52*spill;polish+=.12*spill;
 }
 // Ground-in dirt where feet turn and wait.
 c*=1.-.26*use*smoothstep(.25,.7,mid.g+.3*(fine.r-.5));
 // Tyres of bikes and trolleys, in long faint curves.
 float swing=texture2D(groundNoise,p/47.+.21).b-.5;
 c*=1.-.3*(gmTrace(swing-.024,.077,.014,px)+gmTrace(swing,.077,.011,px))*smoothstep(.42,.62,mid.b)*smoothstep(.3,.55,fine.b);
 // Brooms and shoes never reach the foot of a wall.
 float foot=smoothstep(.55,.22,sky);
 c=mix(c,vec3(.052,.047,.036)*(.7+.7*fine.r),foot*(.25+.5*mid.r));
 c=mix(c,vec3(.05,.066,.024),smoothstep(.36,.12,sky)*smoothstep(.45,.7,mid.b)*.6);
}
`;
// Slabs: walked lines rubbed pale, the rest grey; a few cracked, stained or changed.
export const SLABS = `
 float use=trod.g*gFlat,tread=gmTread(p);
 float worn2=smoothstep(.12,.75,walk+.35*(broad.r-.5));
 c*=mix(vec3(.72,.70,.675),vec3(1.12,1.105,1.08),worn2);
 c*=1.+.34*(bed.r-.5);
 // Changed not long ago, or an old one from another quarry.
 c=mix(c,vec3(.52,.475,.40)*(.9+.2*mid.g),.42*step(.92,bed.a)*gFlat);
 c*=mix(vec3(1.),vec3(.66,.67,.69),step(bed.a,.07)*gFlat);
 // Whole courses drink oil and wine and never give it back.
 c*=1.-.46*smoothstep(.50,.74,mid.a*.6+broad.b*.5)*(.4+.6*fine.g)*gFlat;
 if(stone.r>.9){
  // Cracked right across under some lorry, and the crack has filled.
  vec2 k=fc-vec2(.35+.3*stone.g,.5);float turn=(bed.g-.5)*1.7;
  float d=abs(k.x*slab.x*cos(turn)+k.y*slab.y*sin(turn)+.09*(mid.r-.5)+.05*(fine.g-.5)+.016*(grit.r-.5));
  c*=1.-.72*gLine(d,.0032,px)*gFlat;c*=1.-.16*exp(-d/.035)*close*gFlat;
 }
 // Sunk at one edge, where the dirty water dries.
 float low=step(.8,bed.b)*exp(-(bed.r>.5?edge.y:edge.x)/.16);
 c*=1.-.34*low*(.5+fine.r)*gFlat;
 c*=1.-.3*(1.-worn2)*exp(-near/.12)*(.3+.9*mid.r)*gFlat;
 gmFloor(c,gPolish,p,px,use,sky,broad,mid,fine,.38+.3*walk);
 if(tread>=0.&&gFlat>.5){
  // Shoes rub the nose of a step pale and push the dirt into the corner behind.
  c*=1.-.5*exp(-tread/.12)*(.5+.7*mid.r);
  c=mix(c,vec3(.05,.062,.026),exp(-tread/.06)*smoothstep(.5,.75,mid.b)*.6);
  c*=1.+.16*smoothstep(.72,.98,tread)*(.5+walk);
 }
 // Risers catch every toe cap.
 c*=mix(vec3(.80,.79,.77)+.3*(fine.r-.5),vec3(1.),gFlat);
`;
// Asphalt: snakes of poured tar along old cracks, and whatever cars and cafés leave.
export const TAR = (busy) => `
 float use=trod.g*gFlat;
 float tar=gmTrace(texture2D(groundNoise,p.yx/27.+.63).g-.5,.125,.016+.012*fine.r,px)*smoothstep(.56,.66,broad.r+.2*(mid.g-.5))*gFlat;
 c=mix(c,vec3(.019,.019,.02),tar*.86);gPolish+=.4*tar;
 c*=1.-.24*smoothstep(.5,.85,mid.a*.6+broad.b*.5)*(.4+.6*fine.g);
 gmFloor(c,gPolish,p,px,use,sky,broad,mid,fine,${busy.toFixed(2)});
`;

// ---- Bronze and gilding ----
// The gold survives on what stands proud and is touched. In the folds it is gone, and
// tops carry dust and pigeons. `fold` is the light that reaches a point, 0 to 1.
const METAL = `
varying vec3 vGmAt,vGmUp,vGmOwn;uniform sampler2D groundNoise;uniform vec3 weatherFilm;
float gmRough=0.,gmMetal=1.;
void gmBronze(inout vec3 c,float fold){
 vec3 n=normalize(vGmUp);vec2 round=vec2(atan(vGmOwn.z,vGmOwn.x)*.32,vGmOwn.y);
 vec4 a=texture2D(groundNoise,round*vec2(1.3,.55)+vGmAt.xz*.07),b=texture2D(groundNoise,round*vec2(5.1,.32)+vGmAt.xz*.13),g=texture2D(groundNoise,(vGmAt.xz+vGmAt.y)*vec2(1.9,2.3));
 float hollow=smoothstep(.86,.44,fold+.3*(g.g-.5)),top=smoothstep(.45,.9,n.y),belly=smoothstep(-.2,-.75,n.y);
 float streak=smoothstep(.52,.74,b.g*.75+.3*a.r)*(1.-top)*smoothstep(-.7,.1,n.y);
 // Feet and knees within reach of a hand for luck.
 float touched=smoothstep(GM_TOUCH,GM_TOUCH-.22,vGmOwn.y)*smoothstep(.0,.6,n.z)*smoothstep(.35,.6,a.b+.3*fold);
 float lost=clamp(hollow*.92+belly*.6+smoothstep(.50,.68,a.g+.2*(g.r-.5))*.7,0.,1.)*(1.-touched);
 vec3 green=mix(vec3(.045,.05,.035),vec3(.115,.235,.18),smoothstep(.38,.66,a.b+.25*(g.b-.5)));
 c=mix(c*(.82+.3*a.r),green,lost*GM_LOSS);
 c=mix(c,vec3(.065,.055,.038),streak*.62*(1.-touched));
 float dust=top*(.45+.5*a.g);c=mix(c,vec3(.24,.21,.165),dust*.55);
 // Droppings, thickest on head and shoulders, dripping a little way down.
 float bird=smoothstep(GM_ROOST,GM_ROOST+.35,vGmOwn.y)*max(smoothstep(.50,.58,g.a)*top,smoothstep(.60,.70,b.a)*smoothstep(-.35,.35,n.y)*.9);
 c=mix(c,vec3(.62,.61,.56),bird*.85);
 c*=1.+.25*touched;
 gmMetal=clamp(1.-.88*lost*GM_LOSS-.6*streak-.55*dust-bird,0.,1.);
 gmRough=clamp(.5*lost+.34*streak+.4*dust+.55*bird+.18*(g.r-.4)-.14*touched,-.2,.6);
}`;
export function age(m, { touch = 0.7, roost = 1.15, loss = 0.9 } = {}) {
  m.defines = { ...m.defines, GM_TOUCH: touch.toFixed(2), GM_ROOST: roost.toFixed(2), GM_LOSS: loss.toFixed(2) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { groundNoise: pavement.groundNoise, weatherFilm: pavement.weatherFilm });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGmAt,vGmUp,vGmOwn;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
 vec4 gmAt=vec4(transformed,1.);vec3 gmUp=objectNormal;vGmOwn=transformed;
#ifdef USE_INSTANCING
 gmAt=instanceMatrix*gmAt;gmUp=mat3(instanceMatrix)*gmUp;
#endif
 vGmAt=(modelMatrix*gmAt).xyz;vGmUp=mat3(modelMatrix)*gmUp;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + METAL)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#ifdef USE_COLOR
 gmBronze(diffuseColor.rgb,vColor.r);
#else
 gmBronze(diffuseColor.rgb,.8);
#endif`
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor+gmRough,.12,1.);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n metalnessFactor*=gmMetal;");
  };
  m.customProgramCacheKey = () => "aged-metal";
  return m;
}
