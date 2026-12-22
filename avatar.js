import * as THREE from './vendor/three.module.js';
import {buildChair,chairMaterials} from './chair.js';
import {seatRider} from './rider.js';
import {catchGlow} from './cockpit.js';
import {dress} from './cloth.js';
import {dressScan} from './scan.js';
import {RoundedBoxGeometry} from './vendor/render-addons.js';
import {surface,worldUV} from './materials.js';
import {mergeGeometries} from './vendor/jsm/utils/BufferGeometryUtils.js';
// The seated, articulated rider. The chair itself is in chair.js.
const up=new THREE.Vector3(0,1,0);
function mesh(geo,mat,parent,x=0,y=0,z=0,rx=0,ry=0,rz=0){if(mat.userData.scanned)worldUV(geo,mat.userData.tileSize);const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=m.receiveShadow=true;parent.add(m);return m;}
const rbox=(w,h,d,r,mat,parent,x,y,z,rx=0,ry=0,rz=0)=>mesh(new RoundedBoxGeometry(w,h,d,3,Math.min(r,w/2,h/2,d/2)),mat,parent,x,y,z,rx,ry,rz);
function orient(m,a,b){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b);m.position.copy(A);m.quaternion.setFromUnitVectors(up,B.sub(A).normalize());return m;}
function tube(a,b,r,mat,parent,seg=12){const len=new THREE.Vector3(...a).distanceTo(new THREE.Vector3(...b));const g=new THREE.CylinderGeometry(r,r,len,seg);g.translate(0,len/2,0);return orient(mesh(g,mat,parent),a,b);}
// Tapered body segment: a lathe profile [t along the bone, radius] laid between two joints.
function limb(a,b,radii,mat,parent,sx=1,sz=1){const len=new THREE.Vector3(...a).distanceTo(new THREE.Vector3(...b));const pts=[new THREE.Vector2(0,-radii[0][1]*.6),...radii.map(([t,r])=>new THREE.Vector2(r,t*len)),new THREE.Vector2(0,len+radii[radii.length-1][1]*.6)];const m=orient(mesh(new THREE.LatheGeometry(pts,18),mat,parent),a,b);m.scale.set(sx,1,sz);return m;}
// Merge a group's direct mesh children by material; moving parts stay as their own groups.
function mergeChildren(group){const by=new Map();for(const c of [...group.children]){if(!c.isMesh||c.children.length||c.material.isMeshBasicMaterial)continue;c.updateMatrix();const g=c.geometry.index?c.geometry.toNonIndexed():c.geometry.clone();g.applyMatrix4(c.matrix);for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);if(!g.attributes.uv)g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));if(!by.has(c.material))by.set(c.material,[]);by.get(c.material).push(g);group.remove(c);}
 for(const [mat,list] of by){const merged=mergeGeometries(list,false);if(!merged)continue;const m=new THREE.Mesh(merged,mat);m.castShadow=m.receiveShadow=true;group.add(m);}}
function canvasTexture(w,h,draw,color=true){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);if(color)t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;return t;}

function textures(){
 const knit=canvasTexture(256,256,(g,w,h)=>{g.fillStyle='#777';g.fillRect(0,0,w,h);for(let y=0;y<h;y+=8)for(let x=0;x<w;x+=8){g.fillStyle=(x/8)%2?'#999':'#555';g.beginPath();g.ellipse(x+4,y+4,2.6,4.4,((x/8)%2?.5:-.5),0,7);g.fill();}},false);knit.repeat.set(10,4);
 // Face on the sphere UVs (u = 0.25 faces +z): skin grain, brows, stubble, lips and nose shading.
 const face=canvasTexture(1024,512,(g,w,h)=>{g.fillStyle='#b98063';g.fillRect(0,0,w,h);for(let i=0;i<9000;i++){g.fillStyle=Math.random()<.5?'rgba(120,60,45,.05)':'rgba(255,215,190,.05)';g.fillRect(Math.random()*w,Math.random()*h,2,2);}
  const cx=256;g.fillStyle='rgba(150,80,70,.3)';g.beginPath();g.ellipse(cx,300,56,30,0,0,7);g.fill();
  g.fillStyle='rgba(55,36,28,.5)';for(let i=0;i<2600;i++){const a=Math.random()*Math.PI,r=55+Math.random()*32;g.fillRect(cx+Math.cos(a)*r*1.05,296+Math.sin(a)*r*.78,1.5,1.5);}
  g.strokeStyle='#3b2318';g.lineWidth=7;g.lineCap='round';for(const s of [-1,1]){g.beginPath();g.moveTo(cx+s*14,228);g.quadraticCurveTo(cx+s*34,218,cx+s*56,226);g.stroke();}
  g.fillStyle='#7a3f35';g.beginPath();g.ellipse(cx,318,24,6,0,0,7);g.fill();g.fillStyle='rgba(60,25,20,.6)';g.fillRect(cx-22,317,44,2);
  g.fillStyle='rgba(110,60,45,.3)';g.beginPath();g.ellipse(cx,282,9,16,0,0,7);g.fill();});
 return {knit,face};}

export const CHAIR={seat:[0,.6,-.04]};

export function buildAvatar(scene,riderModel=null){const T=textures();
 const player=new THREE.Group();scene.add(player);const rig=new THREE.Group();player.add(rig);
 const chair=buildChair(rig,chairMaterials()),{body:seat,control}=chair;
 // Rider: pelvis -> spine -> neck -> head; arms hang from the spine so they sway with the torso.
 const skin=new THREE.MeshPhysicalMaterial({color:'#b98063',roughness:.52,sheen:.45,sheenColor:new THREE.Color('#ff9f80'),sheenRoughness:.55});
 const faceMat=skin.clone();faceMat.map=T.face;faceMat.color.set('#ffffff');
 // Cotton fleece: the denim scan's weave and roughness without its blue colour.
 const hoodie=surface('fabric',[1,1],{tileSize:.25});hoodie.map=null;hoodie.color.set('#c3c9ad');hoodie.roughness=1;hoodie.normalScale.set(.35,.35);const pants=surface('fabric',[1,1],{tileSize:.4});pants.color.set('#3f5266');
 const shoe=new THREE.MeshStandardMaterial({color:'#ecebe4',roughness:.55}),sole=new THREE.MeshStandardMaterial({color:'#c9b48a',roughness:.85}),beanie=new THREE.MeshStandardMaterial({color:'#2a2d33',roughness:.95,bumpMap:T.knit,bumpScale:2.5}),
  lens=new THREE.MeshPhysicalMaterial({color:'#07090b',roughness:.04,metalness:.7,clearcoat:1}),string=new THREE.MeshStandardMaterial({color:'#f2f2ea',roughness:.7});
 const rider=new THREE.Group();seat.add(rider);const root=new THREE.Group();root.position.set(0,.97,-.03);rider.add(root);
 const pelvis=mesh(new THREE.SphereGeometry(.15,24,16),pants,root,0,0,0);pelvis.scale.set(1.25,.75,1);
 for(const s of [-1,1]){limb([s*.1,-.02,.02],[s*.12,-.04,.43],[[0,.088],[.35,.083],[.75,.068],[1,.058]],pants,root);limb([s*.12,-.04,.43],[s*.125,-.5,.6],[[0,.058],[.25,.06],[.75,.047],[1,.042]],pants,root);
  rbox(.105,.085,.27,.04,shoe,root,s*.125,-.585,.72,-.06);rbox(.11,.028,.285,.012,sole,root,s*.125,-.635,.72,-.06);rbox(.09,.02,.08,.008,string,root,s*.125,-.54,.66,-.4);}
 const spine=new THREE.Group();spine.position.set(0,.06,-.02);root.add(spine);
 const torso=mesh(new THREE.LatheGeometry([[0,0],[.15,0],[.155,.08],[.16,.2],[.172,.32],[.178,.4],[.15,.47],[.09,.5],[0,.51]].map(([r,y])=>new THREE.Vector2(r,y)),24),hoodie,spine,0,0,0);torso.scale.set(1.18,1,.78);torso.rotation.x=-.05;
 rbox(.24,.1,.04,.02,hoodie,spine,0,.14,.12,-.05);const hood=mesh(new THREE.SphereGeometry(.13,20,12,0,Math.PI*2,0,Math.PI*.55),hoodie,spine,0,.46,-.1,-1.9,0,0);hood.scale.set(1.15,.75,1);
 for(const s of [-1,1])limb([s*.05,.44,.155],[s*.06,.26,.165],[[0,.008],[1,.008]],string,spine);
 const neck=new THREE.Group();neck.position.set(0,.5,-.01);spine.add(neck);limb([0,0,0],[0,.09,.01],[[0,.052],[1,.048]],skin,neck);
 const head=new THREE.Group();head.position.set(0,.18,.005);neck.add(head);
 const skull=mesh(new THREE.SphereGeometry(.105,40,28),faceMat,head,0,0,0);skull.scale.set(.86,1.08,1);
 mesh(new THREE.SphereGeometry(.024,12,10),skin,head,0,-.015,.1).scale.set(.8,1.1,1.1);for(const s of [-1,1])mesh(new THREE.SphereGeometry(.026,12,10),skin,head,s*.09,0,-.005).scale.set(.45,1,.75);
 // Wraparound sunglasses: a flattened arc across the front of the face.
 const glasses=mesh(new THREE.TorusGeometry(.108,.016,8,32,Math.PI*.8),lens,head,0,.012,.006,Math.PI/2,0,Math.PI*.1);glasses.scale.set(1,1,1.45);
 const cap=mesh(new THREE.SphereGeometry(.113,32,16,0,Math.PI*2,0,Math.PI*.56),beanie,head,0,.02,-.008);cap.scale.set(.9,1.06,1.05);cap.rotation.x=-.18;const cuff=mesh(new THREE.TorusGeometry(.1,.018,10,32),beanie,head,0,.035,-.02,Math.PI/2-.18,0,0);cuff.scale.set(.92,1.07,1);
 for(const s of [-1,1]){const sh=[s*.2,.42,-.05],el=[s*.27,.14,0],wr=[s*.3,s<0?.15:.075,.29];limb(sh,el,[[0,.062],[.5,.056],[1,.05]],hoodie,spine);limb(el,wr,[[0,.05],[.6,.045],[.9,.042],[1,.036]],hoodie,spine);limb([s*.3,wr[1],.28],[s*.3,wr[1]+.008,.31],[[0,.032],[1,.03]],skin,spine);
  const hand=new THREE.Group();hand.position.set(s*.305,s<0?.165:.075,.35);spine.add(hand);rbox(.075,.028,.085,.012,skin,hand,0,0,0);for(let f=0;f<4;f++){const fx=-.026+f*.017;limb([fx,0,.04],[fx,-.022,.075],[[0,.009],[1,.008]],skin,hand);}limb([-s*.038,0,0],[-s*.045,-.01,.04],[[0,.011],[1,.009]],skin,hand);}
 const groups=[];rider.traverse(o=>{if(o.isGroup)groups.push(o);});for(const g of groups)mergeChildren(g);
 // Scanned Rocketbox rider (seated rest pose): replaces the capsule figure, whose joints stay as
 // invisible proxies that rider.js lays on the real skeleton.
 const joints={root,spine,neck,head};let act=()=>{},drape=()=>{};
 if(riderModel){root.visible=false;const body=riderModel.scene;dressScan(riderModel);rider.add(body);drape=dress(body);catchGlow(body,control.glow);body.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;}});
  let pelvis;body.traverse(o=>{if(o.isBone&&/Pelvis$/.test(o.name))pelvis=o;});rig.updateMatrixWorld(true);
  const at=rig.worldToLocal(pelvis.getWorldPosition(new THREE.Vector3()));body.position.add(new THREE.Vector3(...CHAIR.seat).sub(at));
  act=seatRider(seat,body,control,joints);}
 return {...chair,player,rig,rider,skinModel:riderModel?.scene,joints,animate:act,drape,riderMaterials:{skin,cloth:hoodie,pants,beanie,lens}};}
