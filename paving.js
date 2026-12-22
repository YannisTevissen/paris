import * as THREE from "./vendor/three.module.js";
import { FIELD, SLAB, WATER_GLSL, pavement } from "./pavement.js";
import { FLOOR, SLABS, TAR } from "./grime.js";

// Everything the chair rolls on: stone slabs, road and footway asphalt, grit.
// One shader lays the stones, ages them, wets them and mirrors the city in the
// puddles. All variation is read in world space, so no texture tile shows.

// Shared by every wet ground material; filled each frame by reflections.js.
export const reflectionUniforms = {
  tReflect: { value: null },
  reflectMatrix: { value: new THREE.Matrix4() },
  reflectStrength: { value: 0 },
  reflectPlane: { value: new THREE.Vector4() },
};
// Open sky seen from the ground, 0 to 1. Baked by bakeOcclusion().
export const shadeMap = { value: null };

const f = (v) => v.toFixed(3);
const COMMON = `
varying vec3 vGround,vGroundUp;
uniform sampler2D streetMap,groundNoise,slabDice,ntShade,tReflect;
uniform vec3 weatherFilm;uniform float nightLight,waterClock,rainfall,breeze,reflectStrength;
uniform mat4 reflectMatrix;uniform vec4 reflectPlane;
const vec2 slab=vec2(${f(SLAB[0])},${f(SLAB[1])});
// Worked out with the colour, read again for roughness, slope and reflection.
vec2 gSlope=vec2(0.),gOffA=vec2(0.),gOffB=vec2(0.),gDx,gDy,gBend=vec2(0.);
float gBlend=0.,gDepth=-9.,gPool=0.,gDamp=0.,gPolish=0.,gMatt=0.,gLamp=0.,gFlat=1.;
${WATER_GLSL}
vec4 gTile(sampler2D s,vec2 uv){
 vec4 a=textureGrad(s,uv+gOffA,gDx,gDy);
#ifndef PAVE_STONE
 if(gBlend>.004)a=mix(a,textureGrad(s,uv+gOffB,gDx,gDy),gBlend);
#endif
 return a;
}
// Share of a pixel covered by a line of half width w, d metres away.
float gLine(float d,float w,float px){return clamp((max(w,px*.5)-d)/px+.5,0.,1.)*min(1.,2.*w/px);}
// Trodden chewing gum: flat dark spots, no two the same size.
float gGum(vec2 p,float px,float busy){
 vec2 c=floor(p/.71);vec4 h=texelFetch(slabDice,(ivec2(c)+ivec2(9,31))&63,0);
 float r=.007+.013*h.b*h.b,d=length((p/.71-c-.12-.76*h.rg)*vec2(.71,.71+.2*(h.b-.5)));
 return step(h.a,busy)*(1.-smoothstep(r-px*.6,r+px*.6+.002,d))*min(1.,r/px);
}
// Wind shivers and, while it rains, rings.
vec2 gRipples(vec2 p,float px){
 vec2 a=texture2D(groundNoise,p*.83+waterClock*vec2(.023,.014)).rg,b=texture2D(groundNoise,p.yx*2.3-waterClock*vec2(.041,.029)).rg;
 vec2 s=(a*1.2+b*.8-1.)*(.004+.011*breeze);
 if(rainfall>.01)for(int i=0;i<2;i++){
  vec2 q=(p+float(i)*vec2(.13,.17))/.24,c=floor(q);vec4 h=texelFetch(slabDice,(ivec2(c)+i*29)&63,0);
  float t=fract(waterClock*(1.1+.7*h.r)+h.g);vec2 v=(q-c-.35-.3*h.ba)*.24;float d=length(v)+1e-4,w=d-t*.085;
  s+=v/d*sin(w*210.)*exp(-abs(w)*95.)*(1.-t)*.3*step(h.a,rainfall*1.3)*(1.-smoothstep(.006,.03,px));
 }
 return s;
}
${FLOOR}
`;

const STONE = `
 vec2 lay=p/slab;lay.x+=mod(floor(lay.y),2.)*.5;
 vec2 cell=floor(lay),fc=lay-cell;ivec2 at=ivec2(cell);
 vec4 stone=texelFetch(slabDice,at&63,0),bed=texelFetch(slabDice,(at+ivec2(23,41))&63,0);
 gOffA=gOffB=floor(stone.ba*97.)*.137;
 vec2 side=vec2(fc.x<.5?-1.:1.,fc.y<.5?-1.:1.),edge=min(fc,1.-fc)*slab;
 float close=1.-smoothstep(.006,.05,px),near=min(edge.x,edge.y);
 // Arrises are worn and chipped, never ruled.
 vec4 grit=texture2D(groundNoise,p/.61);
 float chip=.004*grit.r+.009*smoothstep(.58,.9,fine.g)*grit.g+.045*smoothstep(.9,.99,fine.a)*smoothstep(.3,.7,grit.b);
 vec2 worn=edge-chip*close;
 // The joint is a little trench: its far wall slides into view with the eye.
 vec2 deep=abs(worn+side*eye.xz/max(eye.y,.25)*.006*close);
 float joint=max(gLine(worn.x,.0045,fp.x),gLine(worn.y,.0045,fp.y))*gFlat;
 float well=max(gLine(deep.x,.0045,fp.x),gLine(deep.y,.0045,fp.y));
 // Neighbours have settled a few millimetres apart.
 vec2 next=(p+(edge.x<edge.y?vec2(side.x,0.):vec2(0.,side.y))*(near+.02))/slab;next.x+=mod(floor(next.y),2.)*.5;
 float lip=stone.g-texelFetch(slabDice,ivec2(floor(next))&63,0).g;
 vec2 bevel=side*(1.-smoothstep(0.,.02,worn));
 gSlope=(bevel*(.3+1.1*max(0.,-lip))+(bed.rg-.5)*.05+(fine.rb-.5)*.035)*close*gFlat;
 float walk=field.b*gFlat;
 vec3 c=mix(diffuse*.314,diffuse*gTile(map,vMapUv).rgb,.46-.16*walk);
 // Each block has its own bed in the quarry; a few were replaced not long ago.
 c*=1.+.26*(stone.r-.5)+.13*step(.95,stone.b);
 c*=mix(vec3(1.05,1.,.92),vec3(.96,1.,1.05),bed.b);
 c*=(1.+.22*(broad.r-.5)+.16*(mid.g-.5))*mix(.92,1.05,walk);
 // Shoe dirt creeps in from the joints and stays out of the walked lines.
 c*=1.-(.30-.18*walk)*exp(-near/.07)*(.35+.65*fine.r)*close;
 c*=1.-.45*max(0.,lip)*(1.-smoothstep(0.,.022,worn.x<worn.y?worn.x:worn.y))*close;
 c*=1.-.2*smoothstep(.70,.80,mid.a)*smoothstep(.5,.72,broad.b);
 c*=1.-.62*gGum(p,px,.16+.3*walk)*gFlat;
 float green=smoothstep(.48,.72,mid.b+.45*(1.-sky)-.3*walk);
 vec3 mortar=mix(vec3(.15,.128,.095),vec3(.058,.076,.03),green)*(.55+.9*grit.a);
 c=mix(c,mix(c*.5,mortar,well),joint);
 gPolish=.24*walk;gMatt=joint;
 c*=mix(.72,1.,gFlat);
 ${SLABS}
`;

const BLEND = `
 float layer=mid.b*7.,first=floor(layer);
 gOffA=sin(vec2(3.,7.)*first)*vec2(.71,.53)+first*.37;gOffB=sin(vec2(3.,7.)*(first+1.))*vec2(.71,.53)+first*.37+.37;
 gBlend=smoothstep(.2,.8,layer-first);
 vec4 grains=gTile(map,vMapUv);vec3 c=diffuse*grains.rgb;
`;
const ASPHALT = `${BLEND}
 float kerb=field.b,mend=smoothstep(-.01-px,.01+px,field.a)*gFlat;
 c*=1.+(.2*(smoothstep(.3,.7,broad.r)-.5)+.34*(broad.b-.5))*(1.-.6*mend)+.26*(mid.g-.5)+.14*(fine.r-.5);
 // A repair is newer or older than the street, with a poured seam round it.
 c=mix(c,c*mix(.6,1.3,smoothstep(.36,.64,broad.a)),mend);
 float seam=gLine(abs(field.a+.016*(mid.r-.5)),.011+.012*fine.g,px)*smoothstep(.25,.5,fine.b)*gFlat;
 c=mix(c,vec3(.021,.021,.022),seam*.8);gPolish+=.35*seam;
 // The odd hairline crack, broken up and never the same twice.
 float crack=gLine(abs(mid.r-.5)*2.9,.0022+.004*grains.a,px)*smoothstep(.60,.72,broad.b)*smoothstep(.35,.6,fine.g)*(1.-mend)*gFlat;
 c*=1.-.72*crack;gMatt=crack;
 gSlope=((fine.rb-.5)*.05+(mid.ra-.5)*.02)*gFlat;
`;
const ROAD = `${ASPHALT}
 // Two polished tracks to a lane, engine drips between them.
 float lane=abs(fract((kerb-2.1)/3.1)*3.1-1.55),open=smoothstep(2.1,2.9,kerb)*(1.-smoothstep(5.,8.2,kerb))*smoothstep(.25,.7,broad.g);
 float track=open*(1.-smoothstep(.1,.52,abs(lane-.8)))*(.45+.9*mid.r);
 c*=1.+.17*track;gPolish+=.22*track;
 c*=1.-.2*open*(1.-smoothstep(.04,.45,lane))*smoothstep(.2,.75,mid.a);
 // Cars drip where they stand.
 float bay=smoothstep(.45,.9,kerb)*(1.-smoothstep(1.5,2.,kerb))*smoothstep(.42,.6,broad.g);
 float oil=bay*smoothstep(.6,.98,.72*texture2D(groundNoise,p/3.7+.5).a+.28*fine.r)*smoothstep(.3,.7,mid.g);
 c*=1.-.42*oil;gPolish+=.3*oil;
 // Silt, grit and shadow in the gutter.
 float gutter=exp(-max(kerb,0.)/.2);
 c=mix(c,vec3(.115,.098,.074)*(.7+.6*fine.r),gutter*(.25+.5*mid.r));gMatt=max(gMatt,gutter*.7);
 c*=1.-.55*exp(-max(kerb,0.)/.07);
 ${TAR(0)}
`;
const WALK = `${ASPHALT}
 c*=1.-.6*gGum(p,px,.42)*gFlat;
 c*=1.-.26*smoothstep(.68,.80,mid.a)*smoothstep(.4,.7,broad.b);
 // Rubbed paler where most feet pass, a stride in from the kerb.
 float walk=exp(-pow((kerb+2.6)/1.5,2.));
 c*=1.+.1*walk;gPolish+=.12*walk;
 ${TAR(0.2)}
`;
// A sheet of separate drawings (road paint, iron covers, kerbstones): it must be
// read exactly where it was drawn, so nothing is shifted to hide a repeat.
const SHEET = `
 vec4 drawn=gTile(map,vMapUv);vec3 c=diffuse*drawn.rgb;diffuseColor.a*=drawn.a;
 c*=1.+.2*(broad.r-.5)+.24*(mid.g-.5)+.16*(fine.r-.5);
 // Rubber and dust dull the drawing where the sheet meets the road's own tracks.
 c*=1.-.22*smoothstep(.55,.85,mid.a);
`;

const GRAVEL = `${BLEND}
 c*=1.+.34*(broad.r-.5)+.22*(mid.g-.5)+.16*(fine.r-.5);
 // Leaf mould under the trees, paler where the grit is packed hard.
 c=mix(c,c*vec3(.62,.55,.45),smoothstep(.75,.3,sky)*(.25+.6*mid.r));
 // Scuffed by feet into shallow dents.
 gSlope=((fine.rb-.5)*.3*smoothstep(.3,.7,mid.a)*(1.-smoothstep(.01,.09,px))+(mid.rg-.5)*.1)*gFlat;
`;

const WHERE = (p) => `(${p}-vec2(${f(FIELD.x)},${f(FIELD.z)}))/vec2(${f(FIELD.w * FIELD.cell)},${f(FIELD.h * FIELD.cell)})`;
const LAY = (body, kind) => `
 vec2 p=vGround.xz,fp=max(fwidth(p),vec2(1e-4));float px=max(fp.x,fp.y);
 vec3 eye=cameraPosition-vGround;
 gFlat=smoothstep(.65,.97,vGroundUp.y);gDx=dFdx(vMapUv);gDy=dFdy(vMapUv);
 vec2 where=${WHERE("p")};
 vec4 field=texture2D(streetMap,where);vec2 trod=texture2D(ntShade,where).rg;float sky=trod.r;
 vec4 broad=texture2D(groundNoise,p/61.),mid=texture2D(groundNoise,p.yx/11.3+.31);
 // Bent and turned, so the finest layer never lines up into rows.
 vec4 fine=texture2D(groundNoise,mat2(.79,.61,-.61,.79)*(p+1.1*(mid.rg-.5))/1.7);
 ${body}
 // Dust the wind leaves at the foot of walls.
 c=mix(c,vec3(.27,.235,.18),smoothstep(.6,.2,sky)*(.12+.38*mid.r)*gFlat*(1.-.7*weatherFilm.y));
 c*=mix(vec3(.94,.965,1.)*sky,vec3(1.),sky*.27);
 gLamp=field.g*nightLight;
 // Water: a pool, a damp rim, and shaded stone that is slow to dry.
 ${kind === "STONE" ? "gDepth=waterDepth(field.r,field.b,p,fc,stone);" : "gDepth=waterDepth(field.r,field.b,p,vec2(0.),vec4(0.));"}
 float slow=weatherFilm.x*smoothstep(.52,.86,.55*mid.r+.32*broad.g+.5*(1.-sky)${kind === "STONE" ? "+.18*joint-.14*walk" : ""});
 gDamp=max(max(smoothstep(-5.5,-.4,gDepth+1.6*(fine.g-.5)),slow*.62),smoothstep(0.,.36,weatherFilm.y))*gFlat;
 c*=mix(vec3(1.),vec3(.60,.578,.545),gDamp);
 ${
   kind === "GRAVEL"
     ? ""
     : `gPool=smoothstep(-.3,1.3,gDepth)*gFlat;
 // Evaporation leaves a faint tide mark of lime.
 c*=1.+.09*exp(-pow((gDepth+8.5)/1.1,2.))*gFlat;
 // Murk deepens with the water; silt and leaf crumbs lie on the bottom.
 float murk=1.-exp(-max(gDepth,0.)/13.);
 c=mix(c,vec3(.036,.033,.025),gPool*murk*.72);
 c=mix(c,vec3(.075,.052,.026),gPool*smoothstep(.66,.8,fine.b)*.45);`
 }
 c=mix(c,vec3(.74,.795,.865),weatherFilm.z*smoothstep(.72,.98,vGroundUp.y)*(.62+.42*smoothstep(.27,.56,.5*mid.r+.32*broad.g+.18*fine.r)));
 diffuseColor.rgb=c;`;

const BODY = { STONE, ROAD, WALK, GRAVEL, SHEET };
// Paint and covers lie on the ground, so standing water runs over them too.
export function drown(m) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, pavement);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vOver;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vOver=(modelMatrix*vec4(transformed,1.)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vOver;uniform sampler2D streetMap,groundNoise;uniform vec3 weatherFilm;" + WATER_GLSL)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
 diffuseColor.a*=1.-.8*smoothstep(-.3,2.4,waterDepth(texture2D(streetMap,${WHERE("vOver")}).r,1.,vOver,vec2(0.),vec4(0.)));`
      );
  };
  m.customProgramCacheKey = () => "drown";
  return m;
}

export function pave(m, { pave: kind = "ROAD" } = {}) {
  m.defines = { ...m.defines, ["PAVE_" + kind]: "" };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, reflectionUniforms, pavement, { ntShade: shadeMap });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGround,vGroundUp;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
 vec4 groundAt=vec4(transformed,1.);
#ifdef USE_INSTANCING
 groundAt=instanceMatrix*groundAt;
#endif
 vGround=(modelMatrix*groundAt).xyz;vGroundUp=normalize(mat3(modelMatrix)*objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + COMMON)
      .replace("#include <map_fragment>", "\n{" + LAY(BODY[kind], kind) + "\n}")
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor=roughness*gTile(roughnessMap,vRoughnessMapUv).g;
 roughnessFactor=mix(roughnessFactor*(1.-gPolish),1.,gMatt*.6);
 roughnessFactor=mix(mix(roughnessFactor,.36-.3*min(weatherFilm.y,.5),gDamp*(.75+.3*min(weatherFilm.y,.5))),.07,gPool);`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `vec3 mapN=gTile(normalMap,vNormalMapUv).xyz*2.-1.;
 mapN.xy=(mapN.xy*normalScale+gSlope)*(1.-smoothstep(-1.,2.6,gDepth)*gFlat*step(.001,gPool));
 if(gPool>.001)mapN.xy+=gRipples(vGround.xz,length(fwidth(vGround.xz)))*gPool;
 vec3 level=normal;normal=normalize(tbn*mapN);gBend=(normal-level).xy;`
      )
      .replace(
        "#include <opaque_fragment>",
        `outgoingLight+=diffuseColor.rgb*vec3(1.,.51,.19)*gLamp*.7;
 if(gPool>.001){
  // Water reflects little looking down and nearly everything at a glance.
  float fresnel=.025+.975*pow(1.-saturate(dot(normal,normalize(vViewPosition))),4.4);
  vec4 rc=reflectMatrix*vec4(vGround,1.);
  vec2 ruv=rc.xy/max(rc.w,.001)+gBend*vec2(1.1,2.2);
  vec2 inside=smoothstep(vec2(0.),vec2(.04),min(ruv,1.-ruv));
  float level=1.-smoothstep(.065,.42,abs(dot(reflectPlane,vec4(vGround,1.))));
  vec3 seen=textureLod(tReflect,clamp(ruv,.001,.999),mix(2.4,0.,smoothstep(0.,2.5,gDepth))).rgb;
  // A film over the ground swallows light on the way down and on the way back.
  vec3 bottom=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*(1.-fresnel)*mix(.85,.5,smoothstep(0.,4.,gDepth));
  vec3 water=bottom+seen*fresnel+min(reflectedLight.directSpecular,vec3(5.));
  outgoingLight=mix(outgoingLight,water,gPool*reflectStrength*level*inside.x*inside.y);
 }
 #include <opaque_fragment>`
      );
  };
  m.customProgramCacheKey = () => "pave|" + kind;
  m.userData.enhanced = m.userData.ground = true;
  return m;
}
