// What the tall windows under the terrace show: one long hall, the same behind every
// pane, so columns and lamps slide past each other as one rides along the wall. And what
// their glass mirrors: the trees of the gardens, and the tower above them.
// An interpretation of a 1937 foyer, not a survey of one. Read by the shader in glass.js.
export const FOYER = `
const vec3 fHall=vec3(72.,9.9,12.6);const float fFirst=5.125,fPitch=4.75;
float fRow(vec2 p,float px){
 // Three stacked opal dishes on a thin bronze stem.
 float x=(p.x-fFirst)/fPitch-.5;x=(x-clamp(floor(x+.5),0.,12.))*fPitch;float d=1e3;
 for(int i=0;i<3;i++){float k=float(i);vec2 q=vec2(x,p.y-6.-.34*k);d=min(d,length(vec2(max(0.,abs(q.x)-.56+.17*k),q.y*1.7))-.1);}
 return smoothstep(px,-px,d);
}
float fStem(vec2 p,float px){float x=(p.x-fFirst)/fPitch-.5;x=(x-clamp(floor(x+.5),0.,12.))*fPitch;return clamp((.02-abs(x))/px+.5,0.,1.)*min(1.,.04/px)*step(6.1,p.y);}
// Light that reaches a point from both rows of lamps.
float fLight(vec3 p){
 float x=(p.x-fFirst)/fPitch-.5;x=(x-clamp(floor(x+.5),0.,12.))*fPitch;float a=0.;
 for(int i=0;i<2;i++){vec3 d=vec3(x,p.y-6.3,p.z-(i==0?2.9:8.8));a+=1./(1.6+.42*dot(d,d));}
 return .16+1.15*a;
}
vec3 fWall(vec2 p){
 float k=(p.x-fFirst)/fPitch,c=floor(k),f=abs(fract(k)-.5)*fPitch;vec3 col=vec3(.72,.57,.43);
 col*=1.-.25*step(abs(f-1.95),.02)*step(p.y,8.1);
 bool way=mod(c+30.,3.)==0.;
 if(way){
  // Doors to the auditorium, left ajar behind velvet.
  float in_=step(f,1.05)*step(p.y,3.5),fold=.55+.45*sin(p.x*34.+2.*sin(p.y*1.3));
  col=mix(col,vec3(.30,.22,.11),step(f,1.2)*step(p.y,3.66));col=mix(col,vec3(.36,.035,.03)*fold,in_);col=mix(col,vec3(.03,.012,.01),step(f,.3+.05*p.y)*step(p.y,3.4));
  col=mix(col,vec3(.62,.42,.16),step(f,1.2)*step(abs(p.y-4.3),.32)*(.55+.45*step(.5,fract(p.x*2.4))));
 }else{
  // Painted panels: broad overlapping discs in rust, slate and ivory on old gold.
  float g=step(f,1.72)*step(abs(p.y-4.5),3.15);vec2 q=vec2((fract(k)-.5)*fPitch,p.y-4.5);
  vec3 grit=texture2D(grainMap,p*.23+c*.37).rgb,art=vec3(.50,.36,.17)*(.75+.5*grit.g);
  for(int i=0;i<5;i++){
   // Each disc is shaded from one edge to the other, as with an airbrush.
   float n=float(i),r=.8+.6*fract(c*.618+n*.37);vec2 o=q-vec2(1.15*sin(c*2.3+n*2.4),(n-2.)*1.25+.4*cos(c*1.7+n));
   vec3 tone=i==0?vec3(.34,.17,.09):i==1?vec3(.20,.23,.22):i==2?vec3(.62,.50,.32):i==3?vec3(.27,.13,.09):vec3(.44,.33,.18);
   art=mix(art,tone*(.8+.4*grit.r)*(1.+.45*dot(o,vec2(sin(c+n),cos(c+n)))/r),.8*smoothstep(.03,-.03,length(o*vec2(1.,.62))-r));
  }
  col=mix(col,vec3(.42,.28,.10),step(f,1.82)*step(abs(p.y-4.5),3.25));col=mix(col,art,g);
 }
 return mix(col,vec3(.11,.085,.065),step(p.y,1.05)*(way?step(1.2,f):1.));
}
vec3 gFoyer(vec3 ro,vec3 rd,vec2 fw){
 vec3 tq=(mix(vec3(0.),fHall,step(0.,rd))-ro)/rd;float t=min(min(tq.x,tq.y),tq.z);vec3 p=ro+rd*t,col,gleam=vec3(0.);
 vec3 bulb=vec3(1.25,.92,.58);
 if(t==tq.z)col=fWall(p.xy);
 else if(t==tq.x)col=vec3(.62,.52,.38)*(p.y<1.05?.2:1.);
 else if(rd.y<0.){
  // Marble, polished every night: it carries the lamps and the painted wall upside down.
  vec2 c=floor(p.xz/1.19);float v=texture2D(grainMap,p.xz*.11+c*.31).g;
  col=mix(vec3(.50,.44,.36),vec3(.085,.075,.07),mod(c.x+c.y,2.))*(.75+.5*v);
  float u=(fHall.z-p.z)/rd.z;vec2 w=vec2(p.x+rd.x*u,-rd.y*u);if(w.y<fHall.y)gleam=.11*fWall(w)*fLight(vec3(w,fHall.z))*bulb;
  for(int i=0;i<2;i++){float k=((i==0?2.9:8.8)-p.z)/rd.z;if(k>0.)gleam+=.32*fRow(vec2(p.x+rd.x*k,-rd.y*k),.22)*bulb*2.;}
 }else{
  // Coffers with a lit cove round each.
  vec2 q=vec2(abs(fract((p.x-fFirst)/fPitch)-.5)*fPitch,abs(fract(p.z/6.3)-.5)*6.3);float d=max(q.x-1.75,q.y-2.45);
  col=vec3(.62,.54,.42)*(d<0.?.85:.62);gleam=bulb*.75*smoothstep(.5,.0,abs(d+.14));
 }
 // A row of round columns in dark stucco, one behind every pier of the front.
 float s=(5.7-ro.z)/rd.z,at=floor((ro.x+rd.x*s-fFirst)/fPitch+.5);
 for(int i=-1;i<2;i++){
  vec2 o=vec2(ro.x-fFirst-(at+float(i))*fPitch,ro.z-5.7),d=rd.xz;float a=dot(d,d),b=dot(o,d),h=b*b-a*(dot(o,o)-.16);
  if(h<=0.||abs(at+float(i)-6.5)>7.)continue;
  float k=(-b-sqrt(h))/a;if(k>t||k<0.)continue;
  t=k;p=ro+rd*t;vec2 n=(o+d*t)/.4;col=mix(vec3(.30,.15,.09),vec3(.50,.36,.17),step(p.y,.5)+step(8.9,p.y))*(.35+.65*abs(n.y))*(.8+.4*texture2D(grainMap,vec2(atan(n.x,n.y)*.3,p.y*.12)).g);
  gleam=bulb*.35*pow(max(0.,1.-abs(n.x+.35)*2.4),3.);
 }
 float edge=min(p.z+.6,min(p.y,fHall.y-p.y)+.25);
 vec3 c=col*fLight(p)*bulb*(.45+.55*smoothstep(0.,.9,edge))+gleam*.5;
 for(int i=0;i<2;i++){
  float k=((i==0?2.9:8.8)-ro.z)/rd.z;if(k>t)continue;vec2 q=ro.xy+rd.xy*k;float px=.012+(fw.x+fw.y)*(1.+k*.15);
  c=mix(c,vec3(.02),fStem(q,px)*.8);float l=fRow(q,px);c=mix(c,bulb*vec3(1.,1.12,1.3)*(2.1-.3*float(i)),l);
 }
 // By day the hall is dim beside the garden, and daylight lies on the floor by the glass.
 return c*mix(.17,.92,nightLight)+col*vec3(.80,.88,1.)*exp(-p.z*.42)*.075*(1.-nightLight);
}
// rgb: share of the sky that is left; a: the tower, which is lit at night.
vec4 gGarden(vec3 at,vec3 r){
 if(r.z>-.03)return vec4(1.,1.,1.,0.);
 float k=(-620.-at.z)/r.z;vec2 q=at.xy+r.xy*k;q.y+=22.;
 float h=clamp(q.y/330.,0.,1.),w=2.6+60.*pow(1.-h,2.7),arch=step(q.y,46.)*step(length(vec2(q.x,q.y)*vec2(1.,.92)),38.);
 float iron=smoothstep(1.5,-1.5,abs(q.x)-w)*step(q.y,330.)*step(0.,q.y)*(1.-arch);
 // Legs stand apart below the second floor.
 iron*=mix(1.,.35,smoothstep(2.,-2.,abs(q.x)-w*.45)*step(q.y,108.)*(1.-step(abs(q.y-60.),4.)));
 iron*=.72;
 float az=r.x/-r.z,crown=texture2D(grainMap,vec2(az*.55,.31)).g*.6+texture2D(grainMap,vec2(az*2.3,.77)).g*.4;
 float up=r.y/length(r.xz),wood=smoothstep(.012,-.012,up-.03-.17*crown*smoothstep(.02,.5,abs(az)+.12));
 return vec4(mix(mix(vec3(1.),vec3(.42,.34,.28),iron),vec3(.13,.16,.07),wood),iron*(1.-wood));
}
`;
