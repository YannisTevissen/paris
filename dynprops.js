import {chairContact,contactAt,projectBody} from "./contacts.js";
import * as THREE from './vendor/three.module.js';
import {Builder} from './builder.js';
import {groundHeight} from './street.js';
// Loose street objects you can knock about: Vélib' bikes, e-scooters, café tables and chairs, green
// wheelie bins and roadworks cones. Each has a mass; the chair shoves it with its momentum (and loses
// a little speed), it slides with friction, spins, and tall things tip over and lie where they fall.
// They bump into each other and into walls, kerb furniture and buildings.
const CHAIR_MASS=150;
function template(build){const g=new THREE.Group(),B=new Builder();build(B);B.build(g).forEach(m=>{m.castShadow=m.receiveShadow=true;});return g;}
function makeTemplates(){
 const mat=(c,r=.5,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
 const M={velib:mat('#8d9b94',.45,.3),tyre:mat('#18191a',.85),steel:mat('#2b2f31',.45,.7),binBody:mat('#2c5a3c',.55),binLid:mat('#2c5a3c',.5),lidY:mat('#e2b51f',.5),cone:mat('#e8561c',.6),white:mat('#f2f0ea',.4),
  rattan:mat('#8a6440',.8),weave:mat('#c9b38a',.7),top:mat('#2b2b2b',.3,.6),scootDeck:mat('#2fbf6a',.4),scoot:mat('#1d1f20',.4,.4)};
 const tube=(B,a,b,r,m)=>{const A=new THREE.Vector3(...a),E=new THREE.Vector3(...b),d=E.clone().sub(A);const e=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize()));B.add(new THREE.CylinderGeometry(r,r,d.length(),6),m,(A.x+E.x)/2,(A.y+E.y)/2,(A.z+E.z)/2,e.x,e.y,e.z);};
 const T={};
 const reflector=mat('#d73419',.26,.25),alloy=mat('#b4b1a6',.3,.8);
 const hub=new THREE.CylinderGeometry(.036,.036,.13,12).rotateZ(Math.PI/2);
 T.bike=template(B=>{const w=new THREE.TorusGeometry(.33,.03,8,24).rotateY(Math.PI/2);for(const z of [-.52,.52]){
   B.add(w,M.tyre,0,.36,z);B.add(hub,alloy,0,.36,z);
   B.add(new THREE.TorusGeometry(.309,.012,6,36).rotateY(Math.PI/2),alloy,0,.36,z);
   for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    tube(B,[i%2?.035:-.035,.36,z],[0,.36+.31*Math.cos(a),z+.31*Math.sin(a)],.0035,alloy);
   }
  }
  for(const s of [-1,1]){
   tube(B,[s*.05,.36,.52],[s*.012,.82,.21],.014,M.velib);
   tube(B,[s*.065,.4,.1],[s*.065,.4+.14*s,.1],.012,alloy);
   B.box(.09,.022,.062,M.tyre,s*.105,.4+.14*s,.1);
   B.cyl(.013,.013,.28,M.steel,s*.15,.96,-.65,8);
  }
  B.box(.065,.033,.02,reflector,0,.71,.55);
  tube(B,[0,.34,-.52],[0,.95,-.42],.03,M.velib);tube(B,[0,.4,.1],[0,.92,-.42],.035,M.velib);tube(B,[0,.4,.1],[0,.34,.52],.025,M.velib);tube(B,[0,.4,.1],[0,.85,.2],.03,M.velib);
  B.box(.08,.05,.24,M.tyre,0,.88,.2);B.box(.5,.03,.03,M.steel,0,1,-.44);B.box(.32,.02,.3,M.velib,0,.83,-.65);
  for(const y of [.84,1.04]){
   for(const s of [-1,1]){
    B.box(.32,.012,.012,M.steel,0,y,-.65+s*.15);
    B.box(.012,.012,.31,M.steel,s*.16,y,-.65);
   }
  }
  for(let i=-3;i<=3;i++)for(const s of [-1,1]){
    B.box(.006,.2,.006,M.steel,i*.05,.94,-.65+s*.15);
    B.box(.006,.2,.006,M.steel,s*.16,.94,-.65+i*.05);
  }});
 T.scooter=template(B=>{B.box(.16,.05,.75,M.scootDeck,0,.1,0);tube(B,[0,.12,.36],[0,1.12,.42],.02,M.scoot);B.box(.45,.025,.025,M.scoot,0,1.12,.42);
  for(const side of [-1,1])B.cyl(.022,.022,.11,M.tyre,side*.18,1.12,.42,10,0,0,Math.PI/2);
  B.box(.062,.04,.025,reflector,0,.18,-.43);
  B.box(.065,.038,.045,M.white,0,1.085,.45);for(const z of [-.35,.38])B.add(new THREE.TorusGeometry(.1,.03,6,14).rotateY(Math.PI/2),M.tyre,0,.1,z);});
 T.bin=template(B=>{B.add(new THREE.CylinderGeometry(.33,.27,.92,4,1).rotateY(Math.PI/4).scale(1.05,1,1.3),M.binBody,0,.55,0);B.box(.62,.06,.8,M.lidY,0,1.03,0);B.box(.6,.05,.06,M.steel,0,.98,-.4);
  B.box(.19,.21,.014,M.white,0,.74,.29);B.box(.145,.064,.016,M.binBody,0,.765,.298);
  for(const side of [-1,1]){
   B.box(.023,.66,.028,M.binBody,.176*side,.55,.278);
   B.box(.034,.045,.165,M.steel,.21*side,.984,-.43);
  }
  for(const s of [-1,1])B.add(new THREE.CylinderGeometry(.09,.09,.06,14).rotateZ(Math.PI/2),M.tyre,s*.27,.09,-.33);});
 T.binG=T.bin.clone(true);T.binG.traverse(o=>{if(o.isMesh&&o.material===M.lidY)o.material=M.binLid;});
 T.cone=template(B=>{B.cyl(.026,.158,.6,M.cone,0,.35,0,24);
  for(const y of [.28,.49])B.cyl(.16-(y-.005)*.22,.16-(y-.095)*.22,.09,M.white,0,y,0,24);
  B.box(.38,.042,.38,M.tyre,0,.021,0);B.box(.36,.015,.36,M.cone,0,.049,0);});
 T.chair=template(B=>{B.box(.42,.04,.42,M.weave,0,.46,0);for(const [x,z] of [[-.18,-.18],[.18,-.18],[-.18,.18],[.18,.18]])B.cyl(.015,.015,.46,M.rattan,x,.23,z,6);for(let i=0;i<7;i++)B.box(.39,.038,.019,i%2?M.rattan:M.weave,0,.636+i*.043,-.208);
  B.cyl(.021,.021,.44,M.rattan,0,.928,-.21,12,0,0,Math.PI/2);
  for(const s of [-1,1])tube(B,[s*.18,.18,-.18],[s*.18,.18,.18],.011,M.rattan);for(const x of [-.2,.2])B.cyl(.018,.018,.48,M.rattan,x,.7,-.21,6);});
 T.table=template(B=>{B.cyl(.32,.32,.032,M.top,0,.74,0,36);
  B.cyl(.302,.302,.008,M.white,0,.759,0,36);
  B.add(new THREE.TorusGeometry(.313,.009,6,36).rotateX(Math.PI/2),alloy,0,.76,0);B.cyl(.03,.03,.72,M.steel,0,.37,0,8);B.cyl(.22,.22,.03,M.steel,0,.015,0,14);});
 return T;}
const KINDS={bike:{m:22,r:.55,w:.25,tall:true,tip:1},scooter:{m:13,r:.42,w:.2,tall:true,tip:.6},bin:{m:16,r:.42,w:.4,tall:true,tip:1.4},binG:{m:16,r:.42,w:.4,tall:true,tip:1.4},
 cone:{m:3,r:.2,w:.18,tall:true,tip:.4},chair:{m:4,r:.28,w:.22,tall:true,tip:.6},table:{m:11,r:.36,w:.35,tall:true,tip:1.6}};

export function buildDynamicProps(scene,obstacles){const T=makeTemplates(),props=[];
 const add=(kind,x,z,yaw=0,lying=false)=>{const k=KINDS[kind],obj=T[kind].clone(true);obj.traverse(o=>{o.userData.static=true;});scene.add(obj);
  const p={kind,obj,x,z,yaw,vx:0,vz:0,wy:0,tilt:lying?Math.PI/2:0,tv:0,nx:Math.sin(yaw+1.57),nz:Math.cos(yaw+1.57),...k};props.push(p);return p;};
 // Vélib' bikes in their docks, e-scooters, café furniture, wheelie bins, roadworks cones.
 for(let i=0;i<10;i++){if(i%4===3)continue;add('bike',-6+i*1.1,58.5,0);}
 for(const [x,z,y,l] of [[-14,54,.4,false],[6,52.5,2.2,true],[22,46,-.8,false],[-4,30,1.4,true],[58,-20,.3,false],[-58,35,2,true]])add('scooter',x,z,y,l);
 for(const [tx,tz] of [[-34,47],[-30,46.5],[-26,47.5],[-33,43],[-27.5,43.2]]){add('table',tx,tz);for(const a of [0,Math.PI])add('chair',tx+Math.sin(a)*.62,tz+Math.cos(a)*.62,a+Math.PI);}
 for(const s of [-1,1])for(let x=-110;x<=110;x+=22){if(s<0&&Math.abs(x)<30)continue;add((x/22)%2?'bin':'binG',x+(Math.random()-.5)*2,s*84.55,s>0?Math.PI:0);add("binG",x+.75+(Math.random()-.5)*.5,s*84.55,s>0?Math.PI:0);}
 for(let i=0;i<7;i++){const a=i/7*Math.PI*2;add('cone',-48+Math.cos(a)*1.6,26+Math.sin(a)*1.6,a);}
 // Keep live references to moving traffic. Sample the full length of long
 // objects and rotate their contact geometry with the visible mesh.
 const statics=obstacles.filter(o=>!o.soft && o.h>.16 && !(o.minY>1.3));
 const axis=new THREE.Vector3(),yawQ=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),v=new THREE.Vector3();
 const shapes={
   bike:[[0,.32,-.54,.34],[0,.35,0,.32],[0,.32,.54,.34],[0,.88,-.54,.29],[0,.84,.17,.22]],
   scooter:[[0,.14,-.33,.18],[0,.16,.03,.19],[0,.16,.36,.19],[0,.67,.4,.14],[0,1.08,.42,.23]],
   cone:[[0,.15,0,.23],[0,.47,0,.14]],
   table:[[0,.2,0,.23],[0,.69,0,.34]],
   chair:[[0,.25,0,.29],[0,.75,-.19,.25]],
   bin:[[0,.32,0,.43],[0,.84,0,.44]]
 };
 function pose(p){
   axis.set(p.nz,0,-p.nx).normalize();
   p.obj.quaternion.setFromAxisAngle(axis,p.tilt).multiply(yawQ.setFromAxisAngle(up,p.yaw));
   const base=groundHeight(p.x,p.z)+p.w*Math.sin(p.tilt);
   for(const c of p.parts) {
     v.copy(c.local).applyQuaternion(p.obj.quaternion);
     c.dx=v.x;c.dz=v.z;c.h=base+v.y+c.radius;
   }
   sync(p);
 }
 function sync(p){
   p.obj.position.set(p.x,groundHeight(p.x,p.z)+p.w*Math.sin(p.tilt),p.z);
   for(const c of p.parts){c.x=p.x+c.dx;c.z=p.z+c.dz;}
 }
 for(const p of props){
   p.parts=(shapes[p.kind]||shapes.bin).map(([x,y,z,radius])=>({
     local:new THREE.Vector3(x,y,z),radius,w:2*radius,d:2*radius,loose:true,label:p.kind
   }));
   obstacles.push(...p.parts);
   pose(p);
 }
 function react(p,nx,nz,dv){
   p.vx+=nx*dv;p.vz+=nz*dv;
   if(dv>p.tip && p.tilt<.2) {
     p.nx=nx;p.nz=nz;p.tv=Math.max(p.tv,Math.min(11,dv*1.3));
   }
 }
 function advance(p,dt){
   p.x+=p.vx*dt;p.z+=p.vz*dt;
   const lying=p.tilt>1.2,f=lying?5.5:2.6;
   p.vx*=Math.exp(-dt*f);p.vz*=Math.exp(-dt*f);
   p.yaw+=p.wy*dt;p.wy*=Math.exp(-dt*(lying?5:3));
   if(p.tv!==0||p.tilt>0&&p.tilt<Math.PI/2){
     p.tv+=(p.tilt>.35?9*Math.sin(p.tilt):-12*p.tilt)*dt;
     p.tv*=Math.exp(-dt*1.2);p.tilt+=p.tv*dt;
     if(p.tilt>=Math.PI/2){p.tilt=Math.PI/2;p.tv=-p.tv*.22;if(Math.abs(p.tv)<.3)p.tv=0;}
     if(p.tilt<=0){p.tilt=0;p.tv=0;}
   }
   pose(p);
 }
 function playerHit(player,p,events,fx,fz){
   let best;
   for (const c of p.parts){
     if(player.y>=c.h-.02 || player.y+1.54<c.h-2*c.radius)continue;
     const hit=chairContact(player,c,fx,fz);
     if(hit && (!best||hit.depth>best.depth))best=hit;
   }
   if(!best)return;
   const nx=-best.nx,nz=-best.nz;
   const vrel=(player.vx-p.vx)*nx+(player.vz-p.vz)*nz;
   if(vrel>0){
     const dv=vrel*1.12*CHAIR_MASS/(CHAIR_MASS+p.m);
     p.wy+=THREE.MathUtils.clamp((player.vx*nz-player.vz*nx)*.42,-dv,dv);
     react(p,nx,nz,dv);
     player.vx-=nx*dv*p.m/CHAIR_MASS;player.vz-=nz*dv*p.m/CHAIR_MASS;
     events.push({type:'shove',mass:p.m,dv,nx,nz,vrel,kind:p.kind});
   }
   p.x+=nx*best.depth;p.z+=nz*best.depth;
   sync(p);
 }
 function separate(a,b){
   let best;
   for(const c of a.parts)for(const d of b.parts) {
     if(c.h<d.h-d.radius*2||d.h<c.h-c.radius*2)continue;
     const hit=contactAt(c.x,c.z,c.radius,d);
     if(hit && (!best||hit.depth>best.depth))best=hit;
   }
   if(!best)return;
   const {nx,nz,depth}=best,ka=b.m/(a.m+b.m),kb=1-ka;
   a.x+=nx*depth*ka;a.z+=nz*depth*ka;b.x-=nx*depth*kb;b.z-=nz*depth*kb;
   const dv=(b.vx-a.vx)*nx+(b.vz-a.vz)*nz;
   if(dv>0){react(a,nx,nz,dv*ka);react(b,-nx,-nz,dv*kb);}
   sync(a);sync(b);
 }
 function walls(p){
   for(const c of p.parts){
     // The collision point is the centre of each part, not the hinge.
     c.vx=p.vx;c.vz=p.vz;
     if(!projectBody(c,c.radius,0,0,statics))continue;
     p.x=c.x-c.dx;p.z=c.z-c.dz;p.vx=c.vx;p.vz=c.vz;
     sync(p);
   }
 }
 // Resolve resting overlaps (including against the metro railing) once.
 for(let i=0;i<5;i++)for(let j=0;j<props.length;j++){
   const p=props[j];for(let k=j+1;k<props.length;k++) {
     const q=props[k];if(Math.abs(p.x-q.x)<3&&Math.abs(p.z-q.z)<3)separate(p,q);
   }
   walls(p);
 }
 const cars=statics.filter(o=>o.label==='Car impact');
 return (dt,player)=>{
   const events=[];
   if(!dt)return events;
   const fx=Math.sin(player.yaw+player.spin),fz=Math.cos(player.yaw+player.spin);
   for(const p of props){
     p.near=Math.abs(p.x-player.x)<2.6&&Math.abs(p.z-player.z)<2.6;
     p.active=p.near||Math.abs(p.vx)+Math.abs(p.vz)+Math.abs(p.wy)+Math.abs(p.tv)>.012||
       (p.tilt>.01&&p.tilt<1.565)||cars.some(o=>o.vx&&Math.abs(p.z-o.z)<2.7&&Math.abs(p.x-o.x)<4.5);
     if(p.active)advance(p,dt);
   }
   for(let pass=0;pass<3;pass++)for(let j=0;j<props.length;j++){
     const p=props[j];if(!p.active)continue;
     if(p.near)playerHit(player,p,events,fx,fz);
     for(let k=0;k<props.length;k++){
       const q=props[k];
       if(k===j||(k<j&&q.active)||Math.abs(q.x-p.x)>3||Math.abs(q.z-p.z)>3)continue;
       separate(p,q);
     }
     walls(p);
   }
   // If a wall pinned an object, the final correction belongs to the chair.
   // Otherwise a sustained throttle can push the rider right through it.
   for(const p of props)if(p.near)for(const c of p.parts){
     if(player.y>=c.h-.02 || player.y+1.54<c.h-2*c.radius)continue;
     const hit=chairContact(player,c,fx,fz);
     if(!hit || hit.depth<.002)continue;
     const {nx,nz,depth}=hit;
     player.x+=nx*depth;player.z+=nz*depth;
     const into=(player.vx-p.vx)*nx+(player.vz-p.vz)*nz;
     if(into<0){player.vx-=nx*into;player.vz-=nz*into;}
   }
   return events;
 };
}
