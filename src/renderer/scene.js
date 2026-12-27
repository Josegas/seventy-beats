// The scene: you ride behind a golden atom, once around the body in 70 heartbeats (see lap.js).
// Nothing moves until a heartbeat arrives. Every beat pushes the blood, lights the wall and widens the lens.
// Everything is drawn in code: no models, no textures, no downloads. Needs three.js (tested with 0.188) and WebGL2.
// Illustration only: not to scale, not a picture of anyone's body.
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {BEATS, STEP, lookAt} from './lap.js';
const R0=12, LEN=250, NCELL=760;
const common=`
#define PI 3.14159265
uniform float uCam,uTime;
#define FOGC vec3(.022,.0016,.0028)
 uniform float uStart; uniform sampler2D uLook; // where the lap began, and what each point of it looks like
// x: width, y: oxygen, z: capillary, w: lungs. Only the heart is wider than 1.3
float cords(float s,float a){ float x=sin(a*5.+2.2*sin(s*.035)+1.1*sin(s*.081+a*2.)); return 1.-x*x; }
vec4 look(float s){ return texture2D(uLook,vec2((s-uStart)/${(BEATS*STEP).toFixed(1)},.5)); }
 uniform vec4 uPulse; uniform vec4 uAmp; uniform vec3 uAtom; uniform vec3 uCamPos;
vec3 path(float s){ return vec3(9.*sin(s*.0210)+5.*sin(s*.0370+1.3), 7.*sin(s*.0170+.7)+4.*sin(s*.0430), -s); }
void frame(float s,out vec3 T,out vec3 N,out vec3 B){ T=normalize(path(s+.5)-path(s-.5)); N=normalize(cross(T,vec3(0.,1.,0.))); B=cross(N,T); }
float g(float x){return exp(-x*x);}
float wave(float s,float w){ return uAmp.x*g((s-uPulse.x)/w)+uAmp.y*g((s-uPulse.y)/w)+uAmp.z*g((s-uPulse.z)/w); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
// cell() keeps grid corners as exact integers. Without it Vulkan rounds the same corner differently
// from two neighboring squares, and dotted seams show on the wall.
vec2 cell(vec2 i){ return floor(i+.5); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(cell(i+vec2(1,0))),f.x),mix(hash(cell(i+vec2(0,1))),hash(cell(i+vec2(1,1))),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.; a*=.5;} return s; }
`;
const fogc='vec3(.022,.0016,.0028)';
// ---------- artery wall: long cells and soft folds, lit from inside by each beat
const wallV=common+`
varying vec3 vP; varying vec3 vN; varying vec2 vST; varying float vL;
float rad(float s,float a){ vec4 k=look(s); float h=smoothstep(1.25,1.45,k.x); return ${R0.toFixed(1)}*(1.+.07*sin(s*.045)+.10*(fbm(vec2(cos(a)*1.3+s*.035,sin(a)*1.3+4.))-.5)+.11*wave(s,15.)-.17*h*cords(s,a))*k.x; }
vec3 P(float s,float a){ vec3 T,N,B; frame(s,T,N,B); return path(s)+(N*cos(a)+B*sin(a))*rad(s,a); }
void main(){ float s=uCam-14.+uv.x*${LEN.toFixed(1)}, a=uv.y*2.*PI; vec3 p=P(s,a); vec3 ds=P(s+.35,a)-P(s-.35,a), da=P(s,a+.02)-P(s,a-.02); vN=normalize(cross(ds,da)); vP=p; vST=vec2(s,a); vL=wave(s,22.);
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const wallF=common+`
varying vec3 vP; varying vec3 vN; varying vec2 vST; varying float vL; uniform float uBase;
vec2 h2(vec2 p){ return vec2(hash(p),hash(p+7.7)); }
vec3 cells(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; float id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 c=cell(i+o); c.y=cell(vec2(mod(c.y,per))).x; vec2 r=o+.15+.7*h2(c)-f; float d=dot(r,r); if(d<a){b=a;a=d;id=hash(c+3.1);} else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
void main(){ vec3 V=normalize(uCamPos-vP); vec3 N=normalize(vN); if(dot(N,V)<0.)N=-N; float s=vST.x,a=vST.y; float D=length(uCamPos-vP);
 vec2 q=vec2(s*.15,a/(2.*PI)*26.); vec3 c=cells(q+vec2(.5*fbm(vec2(s*.2,a*3.)),.35*sin(s*.35+a*4.)),26.); float edge=smoothstep(.0,.30,c.y-c.x);
 float folds=noise(vec2(a*5.,s*.045))*.7+noise(vec2(a*11.+5.,s*.09))*.3; float fine=noise(vec2(s*.55,a*13.)); float bump=.42*smoothstep(0.,.8,c.y-c.x)+1.9*folds+.10*fine;
 vec3 dx=dFdx(vP),dy=dFdy(vP); float hx=dFdx(bump),hy=dFdy(bump); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 G=sign(det)*(hx*r1+hy*r2); vec3 Nb=normalize(abs(det)*N-(.85/(1.+D*.035))*G);
 float nv=max(dot(Nb,V),0.), fr=pow(1.-nv,2.4); float L=uBase+1.5*vL;
 float net=1.-abs(2.*fbm(vec2(s*.07+3.,a*1.5+.8*sin(s*.05)))-1.); net=smoothstep(.84,.985,net);
 vec3 deep=vec3(.020,.0010,.0025), mid=vec3(.23,.010,.013), hot=vec3(1.,.13,.055);
 vec3 col=mix(deep,mid,(.35+.35*c.z+.5*folds)*(.55+.45*edge))*L; col+=hot*fr*L*.30; col*=mix(1.,.30,net); col+=hot*.05*(1.-edge)*L;
 vec4 k=look(s); float low=1.-k.y; col=mix(col,col*vec3(.42,.50,1.35)+vec3(.012,.001,.007)*L,low*(1.-k.w)*(1.-k.z));
 float h=smoothstep(1.25,1.45,k.x); if(h>.01){ float c1=cords(s,a); col=mix(col,(col*1.25+vec3(.20,.022,.016)*L)*(.30+1.15*c1*c1)+hot*fr*c1*L*.16,h); }
 if(k.z>.01){ float thin=.5+.5*fbm(vec2(s*.12,a*2.)); col=mix(col,vec3(.52,.16,.085)*(.30+.9*L)*thin*(.55+.6*fr)+hot*.10*(1.-edge)*L,k.z*.8); }
 if(k.w>.01){ vec3 w=cells(vec2(s*.085,a/(2.*PI)*8.),8.); float sac=smoothstep(.02,.42,w.y-w.x), glow=1.-smoothstep(0.,.75,w.x); vec3 air=mix(vec3(.50,.07,.06),mix(vec3(.20,.40,.52),vec3(.62,.86,.95),glow),sac); col=mix(col,air*(.16+.95*L)*(.55+.45*w.z)*(.65+.5*nv),k.w*.9); }
 vec3 A=uAtom-vP; float d=length(A); A/=d; float at=1./(1.+.030*d*d); col+=vec3(1.,.50,.12)*(.20*max(dot(Nb,A),0.)*at); col+=vec3(1.,.55,.16)*pow(max(dot(reflect(-A,Nb),V),0.),20.)*at*.55;
 vec3 F=normalize(path(uCam+90.)-vP); col+=vec3(1.,.22,.11)*pow(max(dot(reflect(-F,Nb),V),0.),26.)*.20*L;
 float fog=1.-exp(-D*.0155); col=mix(col,FOGC*(.8+7.*L*L),fog); gl_FragColor=vec4(col,1.); }`;
// ---------- red blood cells (instanced)
const cellV=common+`
attribute vec4 aA; attribute vec4 aB; uniform float uFlow; varying vec3 vP; varying vec3 vN; varying float vT; varying float vL; varying float vD; varying float vO;
mat3 rot(vec3 u,float a){ float c=cos(a),s=sin(a); return mat3(c+u.x*u.x*(1.-c),u.y*u.x*(1.-c)+u.z*s,u.z*u.x*(1.-c)-u.y*s, u.x*u.y*(1.-c)-u.z*s,c+u.y*u.y*(1.-c),u.z*u.y*(1.-c)+u.x*s, u.x*u.z*(1.-c)+u.y*s,u.y*u.z*(1.-c)-u.x*s,c+u.z*u.z*(1.-c)); }
void main(){ float rho=aA.y; float sp=1.12*(1.-.72*rho*rho); float s=aA.x+uFlow*sp; s=uCam-14.+mod(s-uCam+14.,${(LEN-6).toFixed(1)}); vec3 T,N,B; frame(s,T,N,B); vec4 k=look(s); rho*=mix(1.,.62,k.z); vO=k.y;
 float an=aA.z+.10*uTime*(aB.w-.5); vec3 c=path(s)+(N*cos(an)+B*sin(an))*rho*${(R0*.86).toFixed(2)}*k.x; vec3 ax=normalize(aB.xyz-.5); mat3 M=rot(ax,aA.w*6.283+uFlow*.045*(1.5-rho)+uTime*.25*(aB.x-.3));
 vec3 L0=uAtom-uCamPos; float ln=length(L0); L0/=ln; vec3 q0=c-uCamPos; float al=dot(q0,L0); vec3 pe=q0-al*L0; float pd=length(pe); float zone=smoothstep(-2.,4.,al)*(1.-smoothstep(ln,ln+9.,al)); float room=mix(1.6,3.4,clamp(al/ln,0.,1.))*min(1.,k.x); c+=normalize(pe+vec3(.001,.002,0.))*zone*max(0.,room+1.5-pd)*.9;
 float sc=1.45+.35*aB.y; vec3 p=position*sc; vec3 nn=normal; vP=c+M*p; vN=M*nn; vT=clamp(length(position.xz),0.,1.); vL=wave(s,24.); vD=length(uCamPos-c);
 // shrink the ones that would touch the lens
 float cl=smoothstep(2.6,5.5,vD)*step(aB.w,1.-.88*k.z-.45*k.w); vP=c+M*p*cl; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const cellF=common+`
varying vec3 vP; varying vec3 vN; varying float vT; varying float vL; varying float vD; varying float vO; uniform float uBase;
void main(){ vec3 V=normalize(uCamPos-vP),N=normalize(vN); if(!gl_FrontFacing)N=-N; float nv=max(dot(N,V),0.); float L=uBase+1.35*vL; vec3 T=normalize(path(uCam+70.)-vP);
 vec3 thin=vec3(.78,.075,.040), thick=vec3(.24,.0045,.0075); thin=mix(vec3(.18,.006,.026),thin,vO); thick=mix(vec3(.048,.0010,.007),thick,vO); vec3 base=mix(thin,thick,smoothstep(.08,.80,vT)); float wrap=max((dot(N,T)+.55)/1.55,0.); vec3 col=base*(.10+1.15*L*wrap);
 float rim=pow(1.-nv,3.); col+=mix(vec3(.46,.035,.105),vec3(1.,.16,.07),vO)*rim*(.10+.75*L);
 col+=vec3(1.,.55,.38)*pow(max(dot(reflect(-T,N),V),0.),60.)*.55*L;
 vec3 A=uAtom-vP; float d=length(A); A/=d; float at=1./(1.+.022*d*d); float wl=max((dot(N,A)+.25)/1.25,0.); col+=vec3(.95,.27,.05)*wl*at*.95; col+=vec3(1.,.66,.22)*pow(max(dot(reflect(-A,N),V),0.),34.)*at*1.7; float back=pow(max(dot(-V,A),0.),4.); col+=vec3(1.,.30,.06)*back*at*(1.-.75*smoothstep(.1,.8,vT))*1.1;
 float D=length(uCamPos-vP); float fog=1.-exp(-D*.0155); col=mix(col,FOGC*(.8+7.*L*L),fog); gl_FragColor=vec4(col,1.); }`;
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const pathJS=s=>new THREE.Vector3(9*Math.sin(s*.021)+5*Math.sin(s*.037+1.3),7*Math.sin(s*.017+.7)+4*Math.sin(s*.043),-s);
// The whole lap as one line of pixels, so both shaders and the camera read the same thing
function lookTexture(n=1120){ const d=new Uint16Array(n*4),h=THREE.DataUtils.toHalfFloat; for(let i=0;i<n;i++){const l=lookAt((i+.5)/n*BEATS); d.set([h(l.width),h(l.oxygen),h(l.capillary),h(l.lungs)],i*4);} const x=new THREE.DataTexture(d,n,1,THREE.RGBAFormat,THREE.HalfFloatType); x.wrapS=THREE.RepeatWrapping; x.minFilter=x.magFilter=THREE.LinearFilter; x.needsUpdate=true; return x; }
// Builds the renderer and returns {draw}. draw() takes the object made by HeartMotion.state().
export function createScene({width=1280,height=720,parent=document.body}={}){ const W=width,H=height;
  const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}); r.setSize(W,H); r.setPixelRatio(1); r.toneMapping=THREE.ACESFilmicToneMapping; r.toneMappingExposure=1.35; parent.appendChild(r.domElement);
  const sc=new THREE.Scene(); sc.background=new THREE.Color(.012,.001,.002); const cam=new THREE.PerspectiveCamera(66,16/9,.1,400);
  const U={uCam:{value:0},uTime:{value:0},uPulse:{value:new THREE.Vector4()},uAmp:{value:new THREE.Vector4()},uAtom:{value:new THREE.Vector3()},uCamPos:{value:new THREE.Vector3()},uFlow:{value:0},uBase:{value:.5},uStart:{value:30},uLook:{value:lookTexture()}};
  const wg=new THREE.PlaneGeometry(1,1,460,150); const wall=new THREE.Mesh(wg,new THREE.ShaderMaterial({vertexShader:wallV,fragmentShader:wallF,uniforms:U,side:THREE.DoubleSide})); wall.frustumCulled=false; sc.add(wall);
  // real red cell profile, Evans and Fung 1972
  const pts=[]; const n=17, f=x=>2*Math.sqrt(Math.max(0,1-4*x*x))*(.0518+2.0026*x*x-4.491*x*x*x*x); for(let i=0;i<=n;i++){const x=.5*Math.sin(i/n*Math.PI/2); pts.push(new THREE.Vector2(2*x,-f(x)));} for(let i=n-1;i>=0;i--){const x=.5*Math.sin(i/n*Math.PI/2); pts.push(new THREE.Vector2(2*x,f(x)));}
  const lg=new THREE.LatheGeometry(pts,32); lg.computeVertexNormals(); const ig=new THREE.InstancedBufferGeometry(); ig.index=lg.index; ig.attributes.position=lg.attributes.position; ig.attributes.normal=lg.attributes.normal; ig.instanceCount=NCELL; const R=rng(11), a=new Float32Array(NCELL*4), b=new Float32Array(NCELL*4);
  for(let i=0;i<NCELL;i++){ const u=(i*.7548776662+.13)%1; const rho=.26+.71*Math.sqrt(u); a.set([(i+.8*R())/NCELL*(LEN-6),rho,i*2.399963+.5*R(),R()],i*4); b.set([R(),R(),R(),R()],i*4);} ig.setAttribute('aA',new THREE.InstancedBufferAttribute(a,4)); ig.setAttribute('aB',new THREE.InstancedBufferAttribute(b,4));
  const cells=new THREE.Mesh(ig,new THREE.ShaderMaterial({vertexShader:cellV,fragmentShader:cellF,uniforms:U,side:THREE.DoubleSide})); cells.frustumCulled=false; sc.add(cells);
  // the golden atom
  // willReadFrequently keeps this small drawing in normal memory, so the atom survives a graphics card reset
  const spr=(stops,size)=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d',{willReadFrequently:true}),gr=x.createRadialGradient(128,128,0,128,128,128);stops.forEach(([p,k])=>gr.addColorStop(p,k));x.fillStyle=gr;x.fillRect(0,0,256,256);const m=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true}));m.scale.setScalar(size);sc.add(m);return m;};
  const halo=spr([[0,'rgba(255,170,40,.60)'],[.14,'rgba(255,140,20,.30)'],[.35,'rgba(255,100,10,.10)'],[.7,'rgba(255,70,0,.025)'],[1,'rgba(0,0,0,0)']],17), core=spr([[0,'rgba(255,250,225,1)'],[.12,'rgba(255,226,140,1)'],[.26,'rgba(255,176,40,.75)'],[.5,'rgba(255,130,10,.18)'],[1,'rgba(0,0,0,0)']],3.1);
  const rt=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,samples:4}); rt.depthTexture=new THREE.DepthTexture(W,H); rt.depthTexture.type=THREE.UnsignedIntType;
  const vsq='varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const dof=new ShaderPass({uniforms:{tC:{value:null},tD:{value:null},focus:{value:17},ap:{value:1},px:{value:new THREE.Vector2(1/W,1/H)}},vertexShader:vsq,fragmentShader:`varying vec2 v;uniform sampler2D tC,tD;uniform float focus,ap;uniform vec2 px;float dist(vec2 u){float z=texture2D(tD,u).x;return .1*400./(400.-z*(400.-.1));}float coc(float d){return clamp((d<focus?1.5:.55)*abs(1./focus-1./max(d,.4))*150.*ap,0.,15.);}
  void main(){float d0=dist(v),c0=coc(d0);vec3 s=texture2D(tC,v).rgb;float n=1.,r=1.1;float a=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float e=1./(1280.*px.x);for(int i=0;i<76;i++){a+=2.39996;vec2 u=v+vec2(cos(a),sin(a))*r*px*e;float d=dist(u),c=coc(d);if(d>d0)c=min(c,c0*2.);float m=smoothstep(r-.7,r+.7,c);s+=mix(s/n,texture2D(tC,u).rgb,m);n+=1.;r+=1.5/r;if(r>15.)break;}gl_FragColor=vec4(s/n,1.);}`});
  const comp=new EffectComposer(r); comp.addPass(dof); const bloom=new UnrealBloomPass(new THREE.Vector2(W,H),.42,.7,.80); comp.addPass(bloom); comp.addPass(new OutputPass());
  const fin=new ShaderPass({uniforms:{tDiffuse:{value:null},t:{value:0},k:{value:0},f:{value:1},home:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D tDiffuse;uniform float t,k,f,home;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){vec2 c=v-.5;float r=dot(c,c);vec2 o=c*r*(.010+.02*k);vec3 q=vec3(texture2D(tDiffuse,v+o).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-o).b);q*=1.-1.05*smoothstep(.10,.62,r);q+=(h(v*vec2(1920.,1080.)+t)-.5)*.028;q=mix(q,vec3(1.,.80,.42)*(1.15-.9*r),home);gl_FragColor=vec4(q*f,1.);}`}); comp.addPass(fin);
  return {r,U,fin,halo,core,cam,draw(o){ const {camS,flow,time,pulses,amps,base=.5,ahead=17,k=0,start=30}=o; const room=s=>Math.min(1,lookAt((s-start)/STEP).width), rc=room(camS), ra=room(camS+ahead); U.uStart.value=start; U.uCam.value=camS;U.uTime.value=time;U.uFlow.value=flow;U.uBase.value=base;U.uPulse.value.set(...pulses,0);U.uAmp.value.set(...amps,0);
    const p=pathJS(camS),q=pathJS(camS+34),at=pathJS(camS+ahead); at.x+=(1.5*Math.sin(time*.7)+(o.dx||0))*ra;at.y+=(1.0*Math.sin(time*.9+1)-1.2)*ra; cam.position.copy(p).add(new THREE.Vector3(.8*Math.sin(time*.31),1.6+.5*Math.sin(time*.23),0).multiplyScalar(rc)); cam.up.set(Math.sin(.06*Math.sin(time*.17)),1,0); cam.lookAt(q); cam.fov=66+5*k; cam.updateProjectionMatrix(); U.uCamPos.value.copy(cam.position);U.uAtom.value.copy(at); halo.position.copy(at);core.position.copy(at); halo.material.opacity=.75+.6*k; halo.scale.setScalar(17*(.45+.55*ra)); fin.uniforms.t.value=time%10; fin.uniforms.k.value=k; fin.uniforms.f.value=o.f??1; fin.uniforms.home.value=o.home??0; r.setRenderTarget(rt); r.render(sc,cam); r.setRenderTarget(null); dof.uniforms.tC.value=rt.texture; dof.uniforms.tD.value=rt.depthTexture; dof.uniforms.focus.value=cam.position.distanceTo(at); comp.render(); }};
}

// ---------- what one heartbeat does: push, light, lens kick
const kick=(t,a)=>t<=0?0:(t/a)*Math.exp(1-t/a);
const PUSH=86, SHARP=.105, REACH=PUSH*SHARP*Math.E; // REACH: how far a push of size 1 goes
const rest=u=>(1+u/SHARP)*Math.exp(-u/SHARP); // the part of a push still to come after u seconds
// Call beat() every time the heart beats. The light is always the same; the size of the push is corrected a little,
// so that each heartbeat takes you exactly one step of the lap, fast or slow.
export class HeartMotion{ constructor(){this.b=[];this.dt=1/240;this.t=0;this.s=0;this.S=[0];this.restart();}
  restart(){this.n=0;this.zero=0;this.homeAt=-9;} // the lap starts where you are
  beat(t){const here=this.advance(t),last=this.b.at(-1),gap=last?Math.min(1.5,t-last.t):.86; if(!this.n)this.zero=here; this.n++;
    const coming=last?REACH*last.d*rest(t-last.t):0; const d=(this.zero+STEP*this.n-here-coming-1.6*gap)/REACH; this.b.push({t,d:Math.min(1.25,Math.max(.75,d))}); while(this.b.length>8)this.b.shift(); if(this.n%BEATS===0)this.homeAt=t;}
  quiet(t){const l=this.b.length?this.b.at(-1).t:-9;return Math.exp(-Math.max(0,t-l-1.5)/1.2);} // 1 while the heart is heard, fades to 0 without beats
  v(t){let v=.3+1.3*this.quiet(t);for(const b of this.b){const u=t-b.t;if(u>0&&u<1.6)v+=PUSH*b.d*kick(u,SHARP);}return v;}
  advance(t){while(this.t<t){this.s+=this.v(this.t)*this.dt;this.t+=this.dt;this.S.push(this.s);}return this.S[Math.min(this.S.length-1,Math.round(t/this.dt))];}
  lapAt(t){return this.n?(this.advance(t)-this.zero)/STEP:0;} // heartbeats of the lap already travelled, moving smoothly
  state(t){const camS=30+this.advance(t); let base=this.b.length&&t>this.b[0].t?.045+.105*this.quiet(t):.045,k=0,ah=17;const pul=[],am=[];for(const b of this.b){const u=t-b.t;if(u<=0||u>2.2)continue;base+=.30*Math.exp(-u/.34)*Math.min(1,u/.05);k+=.95*kick(u,.085);ah+=4.2*kick(u,.17);pul.push(30+this.advance(b.t)-42+235*u);am.push(Math.max(0,1-u/1.1));}
    while(pul.length>3){pul.shift();am.shift();}while(pul.length<3){pul.push(-999);am.push(0);} const h=t-this.homeAt;
    return {camS,start:this.n?30+this.zero:camS,flow:camS,time:t+3,pulses:pul,amps:am,base,k:Math.min(1.2,k),ahead:ah,home:h>0?.9*Math.min(1,h/.12)*Math.exp(-Math.max(0,h-.12)/.55):0,f:Math.min(1,Math.max(0,(t-.15)/1.2))};}}
