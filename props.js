import { avenueLamps } from './streets.js';
import {fitOut} from './fittings.js';
import * as THREE from './vendor/three.module.js';
import {Builder} from './builder.js';
import {groundHeight} from './terrain.js';
import {placeAds} from "./ads.js";
import {parkLamps} from './park-plan.js';
let MODELS={};
// Paris lamps. The poster columns are in ads.js, everything else on the pavements in fittings.js.
const lathe=(pts,seg=14)=>new THREE.LatheGeometry(pts.map(([r,y])=>new THREE.Vector2(r,y)),seg);
const LAMP=lathe([[0,0],[.24,0],[.24,.1],[.2,.16],[.2,.26],[.15,.34],[.13,.6],[.1,.72],[.105,.8],[.085,.86],[.075,1.4],[.065,3.3],[.085,3.36],[.085,3.42],[.06,3.5],[.07,3.62],[0,3.62]],16);
const FINIAL=lathe([[0,0],[.06,0],[.04,.05],[.05,.12],[.02,.2],[0,.24]],8);

function materials(){const iron=new THREE.MeshStandardMaterial({color:'#1f2622',roughness:.38,metalness:.6});
 const lantern=new THREE.MeshStandardMaterial({color:'#2a2418',emissive:'#ffcf8a',emissiveIntensity:2.6,roughness:.2,side:THREE.DoubleSide});lantern.userData.castShadow=false;
 return {iron,lantern};}
// Lamp positions, so the night lighting can put real light pools under the nearest ones.
export const LAMPS=[],LAMP_SPOTS=[];
function lamp(B,M,x,z,obstacles,ry=0,y=groundHeight(x,z)){LAMPS.push({x,z,y:y+3.78});if(MODELS.street_lamp_01){LAMP_SPOTS.push({x,y,z,ry:ry+Math.PI/4,s:1.15});obstacles.push({x,z,w:.33,d:.33,radius:.165,h:4.5+y,label:'Lamp post impact'});return;}B.add(LAMP,M.iron,x,y,z);B.push(x,y+3.62,z,ry);
 const lo=.13,hi=.26,y0=.1,y1=.72;for(let k=0;k<4;k++){const a=k*Math.PI/2+Math.PI/4;const c=(r,y)=>[Math.cos(a)*r*Math.SQRT2,y,Math.sin(a)*r*Math.SQRT2];const d=(r,y)=>[Math.cos(a+Math.PI/2)*r*Math.SQRT2,y,Math.sin(a+Math.PI/2)*r*Math.SQRT2];B.quad(M.lantern,c(lo,y0),d(lo,y0),d(hi,y1),c(hi,y1));B.box(.025,.64,.025,M.iron,Math.cos(a)*((lo+hi)/2)*Math.SQRT2,.41,Math.sin(a)*((lo+hi)/2)*Math.SQRT2,0,0,0);}
 B.add(lathe([[0,0],[.15,0],[.15,.1],[0,.1]],4),M.iron,0,0,0,0,Math.PI/4);B.add(lathe([[0,0],[.36,0],[.36,.04],[.2,.16],[.06,.3],[0,.33]],4),M.iron,0,y1,0,0,Math.PI/4);B.add(FINIAL,M.iron,0,y1+.3,0);B.pop();
 obstacles.push({x,z,w:.5,d:.5,radius:.25,h:4.5+y,label:'Lamp post impact'});}
export function furnish(scene,obstacles,models={}){
 MODELS=models;const M=materials(),B=new Builder()
 LAMPS.length=LAMP_SPOTS.length=0
 for(const [x,z] of avenueLamps)lamp(B,M,x,z,obstacles)
 for(const s of [-1,1]){
 for(const z of [14.3,24.3,45.9,55.8])lamp(B,M,s*20.8,z,obstacles)
 for(const x of [9,31,54,77])lamp(B,M,s*x,72,obstacles)
 for(const [x,z] of [[30,112],[18,148],[10,202],[11,240],[11,278],[33,-15]])lamp(B,M,s*x,z,obstacles)
 }
 // The outline of the square is not symmetrical here: these stay clear of the kerb.
 for(const [x,z] of [[66,119.9],[-66.6,122.9],[60.4,158.2],[-61.7,158.6]])lamp(B,M,x,z,obstacles)
 for(const {x,z,yaw,y} of parkLamps)lamp(B,M,x,z,obstacles,yaw,y)
 fitOut(scene,obstacles,LAMPS)
 B.build(scene)
 placeAds(scene,obstacles)
}
