import * as THREE from './vendor/three.module.js';
import {Builder} from './builder.js';
import {surface,decalTexture} from './materials.js';
import {drown} from './paving.js';
import {buildTrocadero} from './trocadero.js';
import {buildVista} from './vista.js';
// Trocadéro-style square: stone esplanade, gravel promenades, avenues, Haussmann street walls
// (haussmann.js, chaillot.js), and a terrace that opens onto the river valley and the tower.
let seed=20261017;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};

function materials(){
 const stone=['#f6efe3','#e4d9c7','#ecdfcf','#dad7cf','#eee8da'].map(c=>{
   const m=surface('concrete',[1,1],{tileSize:7.8,macro:.125,grime:1.55,streaks:.19,courses:true});
   m.color.set(c).multiplyScalar(1.87);m.normalScale.set(.19,.19);return m;
 });
 const trim=surface('concrete',[1,1],{tileSize:3,macro:.05,grime:1,streaks:.08,courses:true});trim.color.setRGB(1.93,1.84,1.66);trim.normalScale.set(.16,.16);
 const slate=surface('slate',[1,1],{macro:.08});slate.color.set('#c7ccd2');
 const iron=new THREE.MeshStandardMaterial({color:'#1c1e1d',roughness:.42,metalness:.55});
 const frame=new THREE.MeshStandardMaterial({color:'#ece7dc',roughness:.48});
 const paints=['#1d3a2b','#41191f','#16263b','#1e1e1e','#4b3a1f','#2d4d4a'].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.33,metalness:.05}));
 const brass=new THREE.MeshStandardMaterial({color:'#b48a45',roughness:.3,metalness:1});
 const terracotta=new THREE.MeshStandardMaterial({color:'#a65a3c',roughness:.85});
 const esplanade=surface('concrete',[1,1],{tileSize:2.6,reflect:true,pave:'STONE'});esplanade.color.setRGB(1.92,1.76,1.53);esplanade.normalScale.set(.42,.42);
 const asphalt=surface('asphalt',[1,1],{reflect:true,pave:'ROAD'});asphalt.color.setRGB(1.78,1.73,1.65);
 const sidewalk=surface('footway',[1,1],{reflect:true,pave:'WALK'});sidewalk.color.setRGB(1.42,1.37,1.27);
 const cobble=surface('cobble');
 const granite=surface('granite');granite.color.set('#ece8df');
 // Stabilised sand: fine pale grit, as on the garden walks of the Trocadéro.
 const gravel=surface('gravel',[1,1],{tileSize:1.5,ground:true,pave:'GRAVEL'});gravel.color.setRGB(1.02,.96,.88);
 const paint=new THREE.MeshStandardMaterial({map:decalTexture('paint'),transparent:true,depthWrite:false,roughness:.6,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 const decal=k=>new THREE.MeshStandardMaterial({map:decalTexture(k),transparent:true,depthWrite:false,roughness:k==='stain'?.4:.7,metalness:k==='manhole'||k==='drain'?.5:0,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
 const stains=decal('stain'),manhole=decal('manhole'),drain=decal('drain');
 [paint,stains,manhole,drain].forEach(drown);
 [paint,stains,manhole,drain].forEach(m=>{m.userData.castShadow=false;});
 // Ground-level surfaces stay out of the mirrored render.
 [esplanade,asphalt,sidewalk,cobble,granite,gravel,paint,stains,manhole,drain].forEach(m=>m.userData.ground=true);
 return {stone,trim,slate,iron,frame,paints,brass,terracotta,esplanade,asphalt,sidewalk,cobble,granite,gravel,paint,stains,manhole,drain};
}

export function buildCity(scene,{vista:withVista=true}={}){const M=materials();const B=new Builder();const obstacles=[];
 const place=buildTrocadero(scene,B,M,obstacles,{rand});
 const meshes=B.build(scene);const valley=withVista?buildVista(scene):{trees:[]};
 return {...place,obstacles,materials:M,meshes,valleyTrees:valley.trees};}
