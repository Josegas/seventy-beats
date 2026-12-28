// The scene: you ride behind a golden atom, once around the body in 70 heartbeats (see lap.js).
// Nothing moves until a heartbeat arrives. Every beat pushes the blood, lights the wall and widens the lens.
// Everything is drawn in code: no models, no textures, no downloads. Needs three.js (tested with 0.188) and WebGL2.
// Illustration only: not to scale, not a picture of anyone's body.
import * as THREE from 'three';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {BEATS, STEP, lookAt} from './lap.js';
const R0=12, LEN=250, NCELL=760;
const common=`
#define PI 3.14159265
uniform float uCam,uTime,uLift,uAir; // uLift: 0 with a calm pulse, 1 with a fast one. uAir: how far the lungs are open
#define FOGC vec3(.022,.0016,.0028)
 uniform float uStart; uniform sampler2D uLook; // where the lap began, and what each point of it looks like
// x: width, y: oxygen, z: capillary, w: lungs. Only the heart is wider than 1.3
float cords(float s,float a){ float x=sin(a*5.+2.2*sin(s*.035)+1.1*sin(s*.081+a*2.)); return 1.-x*x; }
vec4 look(float s){ vec4 k=texture2D(uLook,vec2((s-uStart)/${(BEATS*STEP).toFixed(1)},.5)); k.x*=1.+uAir*k.w; return k; }
 uniform vec4 uPulse; uniform vec4 uAmp; uniform vec3 uAtom; uniform vec3 uCamPos;
vec3 path(float s){ return vec3(9.*sin(s*.0210)+5.*sin(s*.0370+1.3), 7.*sin(s*.0170+.7)+4.*sin(s*.0430), -s); }
void frame(float s,out vec3 T,out vec3 N,out vec3 B){ T=normalize(path(s+.5)-path(s-.5)); N=normalize(cross(T,vec3(0.,1.,0.))); B=cross(N,T); }
float g(float x){return exp(-x*x);}
float wave(float s,float w){ return uAmp.x*g((s-uPulse.x)/w)+uAmp.y*g((s-uPulse.y)/w)+uAmp.z*g((s-uPulse.z)/w); }
// Random numbers come from a small picture made once: much cheaper than computing them for every pixel.
// Each point of uNoise holds its own number and those of its three neighbors, so one look is enough and no seams show.
uniform sampler2D uNoise,uSpots;
float noise(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); vec4 k=texture2D(uNoise,(i+.5)/256.); return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.; a*=.5;} return s; }
`;
// Next to its color, every surface writes how far it is out of focus: negative in front of the atom, positive behind it.
// The unit is one pixel of a 720-line picture.
const focus=`uniform float uFocus; float out_of_focus(){ float d=1./gl_FragCoord.w; return clamp((d<uFocus?1.5:.55)*(1./uFocus-1./max(d,.4))*150.,-15.,15.); }
`;
// ---------- artery wall: long cells and soft folds, lit from inside by each beat
const wallV=common+`
varying vec3 vP; varying vec3 vN; varying vec2 vST; varying float vL;
float rad(float s,float a){ vec4 k=look(s); float h=smoothstep(1.25,1.45,k.x); return ${R0.toFixed(1)}*(1.+.07*sin(s*.045)+.10*(fbm(vec2(cos(a)*1.3+s*.035,sin(a)*1.3+4.))-.5)+.11*wave(s,15.)-.17*h*cords(s,a))*k.x; }
vec3 P(float s,float a){ vec3 T,N,B; frame(s,T,N,B); return path(s)+(N*cos(a)+B*sin(a))*rad(s,a); }
void main(){ float s=uCam-14.+uv.x*${LEN.toFixed(1)}, a=uv.y*2.*PI; vec3 p=P(s,a); vec3 ds=P(s+.35,a)-P(s-.35,a), da=P(s,a+.02)-P(s,a-.02); vN=normalize(cross(ds,da)); vP=p; vST=vec2(s,a); vL=wave(s,22.);
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const wallF=common+focus+`
varying vec3 vP; varying vec3 vN; varying vec2 vST; varying float vL; uniform float uBase;
vec3 cells(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; float id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y),c=i+o; c.y=mod(c.y+.5,per); vec4 k=texture2D(uSpots,vec2(c.x+.5,floor(c.y)+.5)/256.); vec2 r=o+.15+.7*k.xy-f; float d=dot(r,r); if(d<a){b=a;a=d;id=k.z;} else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
void main(){ vec3 V=normalize(uCamPos-vP); vec3 N=normalize(vN); if(dot(N,V)<0.)N=-N; float s=vST.x,a=vST.y; float D=length(uCamPos-vP);
 vec2 q=vec2(s*.15,a/(2.*PI)*26.); vec3 c=cells(q+vec2(.5*fbm(vec2(s*.2,a*3.)),.35*sin(s*.35+a*4.)),26.); float edge=smoothstep(.0,.30,c.y-c.x);
 float folds=noise(vec2(a*5.,s*.045))*.7+noise(vec2(a*11.+5.,s*.09))*.3; float fine=noise(vec2(s*.55,a*13.)); float bump=.42*smoothstep(0.,.8,c.y-c.x)+1.9*folds+.10*fine;
 vec3 dx=dFdx(vP),dy=dFdy(vP); float hx=dFdx(bump),hy=dFdy(bump); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 G=sign(det)*(hx*r1+hy*r2); vec3 Nb=normalize(abs(det)*N-(.85/(1.+D*.035))*G);
 float nv=max(dot(Nb,V),0.), fr=pow(1.-nv,2.4); float L=(uBase+1.5*vL)*(1.+.5*uLift);
 float net=1.-abs(2.*fbm(vec2(s*.07+3.,a*1.5+.8*sin(s*.05)))-1.); net=smoothstep(.84,.985,net);
 vec3 deep=vec3(.020,.0010,.0025), mid=vec3(.23,.010,.013), hot=vec3(1.,.13,.055);
 vec3 col=mix(deep,mid,(.35+.35*c.z+.5*folds)*(.55+.45*edge))*L; col+=hot*fr*L*.30; col*=mix(1.,.30,net); col+=hot*.05*(1.-edge)*L;
 vec4 k=look(s); float low=1.-k.y; col=mix(col,col*vec3(.42,.50,1.35)+vec3(.012,.001,.007)*L,low*(1.-k.w)*(1.-k.z));
 float h=smoothstep(1.25,1.45,k.x); if(h>.01){ float c1=cords(s,a); col=mix(col,(col*1.25+vec3(.20,.022,.016)*L)*(.30+1.15*c1*c1)+hot*fr*c1*L*.16,h); }
 if(k.z>.01){ float thin=.5+.5*fbm(vec2(s*.12,a*2.)); col=mix(col,vec3(.52,.16,.085)*(.30+.9*L)*thin*(.55+.6*fr)+hot*.10*(1.-edge)*L,k.z*.8); }
 if(k.w>.01){ vec3 w=cells(vec2(s*.085,a/(2.*PI)*8.),8.); float sac=smoothstep(.02,.42,w.y-w.x), glow=1.-smoothstep(0.,.75,w.x); vec3 air=mix(vec3(.50,.07,.06),mix(vec3(.20,.40,.52),vec3(.62,.86,.95),glow),sac); col=mix(col,air*(.16+.95*L)*(1.+1.6*uAir)*(.55+.45*w.z)*(.65+.5*nv),k.w*.9); }
 vec3 A=uAtom-vP; float d=length(A); A/=d; float at=1./(1.+.030*d*d); col+=vec3(1.,.50,.12)*(.20*max(dot(Nb,A),0.)*at); col+=vec3(1.,.55,.16)*pow(max(dot(reflect(-A,Nb),V),0.),20.)*at*.55;
 vec3 F=normalize(path(uCam+90.)-vP); col+=vec3(1.,.22,.11)*pow(max(dot(reflect(-F,Nb),V),0.),26.)*.20*L;
 float fog=1.-exp(-D*.0155); col=mix(col,FOGC*(.8+7.*L*L),fog); gl_FragColor=vec4(col,out_of_focus()); }`;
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
const cellF=common+focus+`
varying vec3 vP; varying vec3 vN; varying float vT; varying float vL; varying float vD; varying float vO; uniform float uBase;
void main(){ vec3 V=normalize(uCamPos-vP),N=normalize(vN); if(!gl_FrontFacing)N=-N; float nv=max(dot(N,V),0.); float L=(uBase+1.35*vL)*(1.+.4*uLift); vec3 T=normalize(path(uCam+70.)-vP);
 vec3 thin=vec3(.78,.075,.040), thick=vec3(.24,.0045,.0075); thin=mix(vec3(.18,.006,.026),thin,vO); thick=mix(vec3(.048,.0010,.007),thick,vO); vec3 base=mix(thin,thick,smoothstep(.08,.80,vT)); float wrap=max((dot(N,T)+.55)/1.55,0.); vec3 col=base*(.10+1.15*L*wrap);
 float rim=pow(1.-nv,3.); col+=mix(vec3(.46,.035,.105),vec3(1.,.16,.07),vO)*rim*(.10+.75*L);
 col+=vec3(1.,.55,.38)*pow(max(dot(reflect(-T,N),V),0.),60.)*.55*L;
 vec3 A=uAtom-vP; float d=length(A); A/=d; float at=1./(1.+.022*d*d); float wl=max((dot(N,A)+.25)/1.25,0.); col+=vec3(.95,.27,.05)*wl*at*.95; col+=vec3(1.,.66,.22)*pow(max(dot(reflect(-A,N),V),0.),34.)*at*1.7; float back=pow(max(dot(-V,A),0.),4.); col+=vec3(1.,.30,.06)*back*at*(1.-.75*smoothstep(.1,.8,vT))*1.1;
 float D=length(uCamPos-vP); float fog=1.-exp(-D*.0155); col=mix(col,FOGC*(.8+7.*L*L),fog); gl_FragColor=vec4(col,out_of_focus()); }`;
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const pathJS=s=>new THREE.Vector3(9*Math.sin(s*.021)+5*Math.sin(s*.037+1.3),7*Math.sin(s*.017+.7)+4*Math.sin(s*.043),-s);
// The whole lap as one line of pixels, so both shaders and the camera read the same thing
function lookTexture(n=1120){ const d=new Uint16Array(n*4),h=THREE.DataUtils.toHalfFloat; for(let i=0;i<n;i++){const l=lookAt((i+.5)/n*BEATS); d.set([h(l.width),h(l.oxygen),h(l.capillary),h(l.lungs)],i*4);} const x=new THREE.DataTexture(d,n,1,THREE.RGBAFormat,THREE.HalfFloatType); x.wrapS=THREE.RepeatWrapping; x.minFilter=x.magFilter=THREE.LinearFilter; x.needsUpdate=true; return x; }
function noiseTextures(n=256){ const R=rng(5),v=new Uint8Array(n*n).map(()=>R()*256),near=new Uint8Array(n*n*4),spots=new Uint8Array(n*n*4).map(()=>R()*256);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const at=(a,b)=>v[(y+b)%n*n+(x+a)%n]; near.set([at(0,0),at(1,0),at(0,1),at(1,1)],(y*n+x)*4);}
  return [near,spots].map(d=>{const x=new THREE.DataTexture(d,n,n,THREE.RGBAFormat); x.wrapS=x.wrapT=THREE.RepeatWrapping; x.minFilter=x.magFilter=THREE.NearestFilter; x.needsUpdate=true; return x;}); }
// Builds the renderer and returns {draw}. draw() takes the object made by HeartMotion.state().
// From the finest picture to the lightest. pixels: how many are drawn. light: simpler shapes and edges, for slow cards.
export const QUALITY=[{pixels:2.08e6},{pixels:1.5e6,light:true},{pixels:1.1e6,light:true},{pixels:.75e6,light:true},{pixels:.45e6,light:true}];
// However few are drawn, the picture always fills the screen's own pixels, up to this many: see grow, below
const SCREEN=4.2e6;
// fastCard: ask for the faster of two graphics cards. Only for the web page: in the app, with Vulkan, asking for it fails.
export function createScene({width=1280,height=720,parent=document.body,fastCard=false}={}){ const W=width,H=height;
  const renderer=more=>new THREE.WebGLRenderer({antialias:false,depth:false,alpha:false,...more}); let r; if(fastCard)try{r=renderer({powerPreference:'high-performance'});}catch{/* the usual card, then */} r??=renderer(); r.setSize(W,H,false); r.setPixelRatio(1); parent.appendChild(r.domElement);
  const sc=new THREE.Scene(); sc.background=new THREE.Color(.012,.001,.002); const cam=new THREE.PerspectiveCamera(66,16/9,.1,400);
  const U={uCam:{value:0},uTime:{value:0},uPulse:{value:new THREE.Vector4()},uAmp:{value:new THREE.Vector4()},uAtom:{value:new THREE.Vector3()},uCamPos:{value:new THREE.Vector3()},uFlow:{value:0},uBase:{value:.5},uStart:{value:30},uLift:{value:0},uAir:{value:0},uFocus:{value:17},uLook:{value:lookTexture()}}; [U.uNoise,U.uSpots]=noiseTextures().map(value=>({value}));
  const walls=[new THREE.PlaneGeometry(1,1,460,150),new THREE.PlaneGeometry(1,1,230,75)]; const wall=new THREE.Mesh(walls[0],new THREE.ShaderMaterial({vertexShader:wallV,fragmentShader:wallF,uniforms:U,side:THREE.DoubleSide})); wall.frustumCulled=false; sc.add(wall);
  // real red cell profile, Evans and Fung 1972
  const f=x=>2*Math.sqrt(Math.max(0,1-4*x*x))*(.0518+2.0026*x*x-4.491*x*x*x*x);
  const R=rng(11), a=new Float32Array(NCELL*4), b=new Float32Array(NCELL*4);
  for(let i=0;i<NCELL;i++){ const u=(i*.7548776662+.13)%1; const rho=.26+.71*Math.sqrt(u); a.set([(i+.8*R())/NCELL*(LEN-6),rho,i*2.399963+.5*R(),R()],i*4); b.set([R(),R(),R(),R()],i*4);} const aA=new THREE.InstancedBufferAttribute(a,4), aB=new THREE.InstancedBufferAttribute(b,4);
  const shape=(n,round)=>{ const pts=[]; for(let i=0;i<=n;i++){const x=.5*Math.sin(i/n*Math.PI/2); pts.push(new THREE.Vector2(2*x,-f(x)));} for(let i=n-1;i>=0;i--){const x=.5*Math.sin(i/n*Math.PI/2); pts.push(new THREE.Vector2(2*x,f(x)));}
    const lg=new THREE.LatheGeometry(pts,round); lg.computeVertexNormals(); const g=new THREE.InstancedBufferGeometry(); g.index=lg.index; g.attributes.position=lg.attributes.position; g.attributes.normal=lg.attributes.normal; g.instanceCount=NCELL; g.setAttribute('aA',aA); g.setAttribute('aB',aB); return g; };
  const shapes=[shape(17,32),shape(10,22)];
  const cells=new THREE.Mesh(shapes[0],new THREE.ShaderMaterial({vertexShader:cellV,fragmentShader:cellF,uniforms:U,side:THREE.DoubleSide})); cells.frustumCulled=false; cells.renderOrder=-1; sc.add(cells); // cells first: the wall behind them is then never drawn
  // the golden atom
  // willReadFrequently keeps this small drawing in normal memory, so the atom survives a graphics card reset
  const spr=(stops,size)=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d',{willReadFrequently:true}),gr=x.createRadialGradient(128,128,0,128,128,128);stops.forEach(([p,k])=>gr.addColorStop(p,k));x.fillStyle=gr;x.fillRect(0,0,256,256);const m=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,depthWrite:false,transparent:true}));m.scale.setScalar(size);sc.add(m);return m;};
  const halo=spr([[0,'rgba(255,170,40,.60)'],[.14,'rgba(255,140,20,.30)'],[.35,'rgba(255,100,10,.10)'],[.7,'rgba(255,70,0,.025)'],[1,'rgba(0,0,0,0)']],17), core=spr([[0,'rgba(255,250,225,1)'],[.12,'rgba(255,226,140,1)'],[.26,'rgba(255,176,40,.75)'],[.5,'rgba(255,130,10,.18)'],[1,'rgba(0,0,0,0)']],3.1);
  const halo2=halo.clone(), core2=core.clone(); for(const [m,from] of [[halo2,halo],[core2,core]]){m.material=from.material.clone();m.visible=false;sc.add(m);} // the second light, for the two hearts
  const rt=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,samples:4});
  // Depth of field at half size, bloom from that, and one last pass that keeps the full picture where it is sharp
  const vsq='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', half=()=>new THREE.WebGLRenderTarget(W>>1,H>>1,{type:THREE.HalfFloatType,depthBuffer:false}), small=half(), rough=half(), soft=half();
  const pass=(uniforms,fragmentShader)=>new THREE.ShaderMaterial({uniforms,vertexShader:vsq,fragmentShader,depthTest:false,depthWrite:false});
  const px={value:new THREE.Vector2()}, unit={value:1}, tC={value:rt.texture}, quad=new FullScreenQuad(), step=(material,target)=>{ quad.material=material; r.setRenderTarget(target); quad.render(r); };
  const shrink=pass({tC,px},`varying vec2 v;uniform sampler2D tC;uniform vec2 px;void main(){vec3 c=vec3(0.);float b=0.;for(int i=0;i<4;i++){vec4 k=texture2D(tC,v+px*(vec2(i&1,i>>1)-.5));c+=min(k.rgb,vec3(8.));b=abs(k.a)>abs(b)?k.a:b;}gl_FragColor=vec4(c*.25,b);}`);
  const taps={value:36}, blur=pass({tS:{value:small.texture},px,unit,taps},`varying vec2 v;uniform sampler2D tS;uniform vec2 px;uniform float unit,taps;void main(){vec4 o=texture2D(tS,v);float c0=abs(o.a),n=1.,over=0.;vec3 s=o.rgb;
   float turn=6.2832*fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); // another turn for each point, or the samples draw rings
   for(int i=1;i<36;i++){if(float(i)>=taps)break;float r=15.*sqrt((float(i)-.5)/(taps-1.)),a=float(i)*2.39996+turn;vec4 k=texture2D(tS,v+vec2(cos(a),sin(a))*r*unit*px);float c=abs(k.a);bool front=k.a<o.a-.5;if(!front)c=min(c,c0*2.);float m=smoothstep(r-1.6,r+1.6,c);s+=mix(s/n,k.rgb,m);n+=1.;if(front)over+=m;}gl_FragColor=vec4(s/n,over/(taps-1.));}`);
  const smooth=pass({tS:{value:rough.texture},px},`varying vec2 v;uniform sampler2D tS;uniform vec2 px;void main(){vec4 s=vec4(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=texture2D(tS,v+vec2(x,y)*2.*px);gl_FragColor=s/9.;}`);
  const bloom=new UnrealBloomPass(new THREE.Vector2(W,H),.42,.7,.80);
  // Every beat doubles the light of this picture, and that light moves the colors of a face much more than its blood does.
  // So while the web page reads a face, the picture is dimmed as much as it brightens, like an eye that adapts: the beat still
  // travels through it, but the light that the whole screen gives stays almost the same.
  const total=new THREE.WebGLRenderTarget(32,16,{type:THREE.HalfFloatType,depthBuffer:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}), dot=()=>new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}); let usual=dot(), next=dot(), steadyAt=null;
  const add=pass({tB:{value:soft.texture},tG:{value:bloom.renderTargetsHorizontal[0].texture},toneMappingExposure:{value:1.35}},`
  #define saturate(a) clamp(a,0.,1.)
  #include <tonemapping_pars_fragment>
  varying vec2 v;uniform sampler2D tB,tG;void main(){float s=0.;for(int y=0;y<4;y++)for(int x=0;x<4;x++){vec2 u=v+(vec2(x,y)-1.5)/vec2(128.,64.),c=u-.5;vec3 q=ACESFilmicToneMapping(texture2D(tB,u).rgb+.5*texture2D(tG,u).rgb);s+=dot(q,vec3(1.))*pow(1.-1.05*smoothstep(.10,.62,dot(c,c)),2.2);}gl_FragColor=vec4(vec3(s/16.),1.);}`);
  const adapt=pass({tL:{value:total.texture},tU:{value:null},rate:{value:1}},`varying vec2 v;uniform sampler2D tL,tU;uniform float rate;void main(){gl_FragColor=vec4(vec3(mix(texture2D(tU,vec2(.5)).r,textureLod(tL,vec2(.5),5.).r,rate)),1.);}`);
  // last: blur or sharp, bloom, lens edges, film colors, vignette, grain and the golden arrival
  const fin=pass({tC,tB:{value:soft.texture},tG:{value:bloom.renderTargetsHorizontal[0].texture},t:{value:0},k:{value:0},f:{value:1},home:{value:0},grain:{value:.028},even:{value:0},tL:{value:total.texture},tU:{value:null},toneMappingExposure:{value:1.35}},`
  #define saturate(a) clamp(a,0.,1.)
  #include <tonemapping_pars_fragment>
  varying vec2 v;uniform sampler2D tC,tB,tG,tL,tU;uniform float t,k,f,home,even,grain;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  vec3 at(vec2 u,vec3 glow){vec4 a=texture2D(tC,u),b=texture2D(tB,u);return mix(a.rgb+glow,b.rgb,max(smoothstep(.5,2.2,abs(a.a)),min(1.,b.a*5.)));}
  void main(){vec2 c=v-.5;float r=dot(c,c);vec2 o=c*r*(.010+.02*k);vec3 g=texture2D(tG,v).rgb,q=vec3(at(v+o,g).r,at(v,g).g,at(v-o,g).b);q=ACESFilmicToneMapping(q);if(even>0.){float dim=clamp(pow((texture2D(tU,vec2(.5)).r+.003)/(textureLod(tL,vec2(.5),5.).r+.003),1.12*even),.25,3.);q*=mix(dim,max(1.,dim),smoothstep(.45,.95,max(q.r,max(q.g,q.b))));q=min(q,1.);}q=sRGBTransferOETF(vec4(q,1.)).rgb;q*=1.-1.05*smoothstep(.10,.62,r);q+=(h(v*vec2(1920.,1080.)+t)-.5)*grain;q=mix(q,vec3(1.,.80,.42)*(1.15-.9*r),home);gl_FragColor=vec4(q*f,1.);}`);
  // On a slow card the scene is drawn smaller. Stretched by the browser it looks soft, so this last step makes it bigger:
  // a curve through the nearest pixels (Catmull-Rom) instead of a straight line, then sharper edges that never go beyond
  // the colors around them, and the grain in the screen's own pixels.
  const flat=new THREE.WebGLRenderTarget(2,2,{depthBuffer:false}), from={value:new THREE.Vector2(2,2)}; let bigger=false;
  const grow=pass({tF:{value:flat.texture},from,t:fin.uniforms.t},`varying vec2 v;uniform sampler2D tF;uniform vec2 from;uniform float t;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 p=v*from,c=floor(p-.5)+.5,f=p-c,a=f*(-.5+f*(1.-.5*f)),b=1.+f*f*(-2.5+1.5*f),d=f*(.5+f*(2.-1.5*f)),e=f*f*(-.5+.5*f),m=b+d,o=(c+d/m)/from,l=(c-1.)/from,r=(c+2.)/from;
   vec3 q=texture2D(tF,o).rgb*m.x*m.y+texture2D(tF,vec2(l.x,o.y)).rgb*a.x*m.y+texture2D(tF,vec2(r.x,o.y)).rgb*e.x*m.y+texture2D(tF,vec2(o.x,l.y)).rgb*m.x*a.y+texture2D(tF,vec2(o.x,r.y)).rgb*m.x*e.y; q/=m.x*m.y+(a.x+e.x)*m.y+m.x*(a.y+e.y);
   vec2 s=1./from; vec3 n1=texture2D(tF,v+vec2(s.x,0.)).rgb,n2=texture2D(tF,v-vec2(s.x,0.)).rgb,n3=texture2D(tF,v+vec2(0.,s.y)).rgb,n4=texture2D(tF,v-vec2(0.,s.y)).rgb,lo=min(q,min(min(n1,n2),min(n3,n4))),hi=max(q,max(max(n1,n2),max(n3,n4)));
   q=clamp(q+.5*(q-.25*(n1+n2+n3+n4)),lo,hi);
   // On a strong edge, the average along the edge instead (as FXAA does): no stairs
   vec3 l3=vec3(.299,.587,.114); float nw=dot(texture2D(tF,v+vec2(-s.x,s.y)).rgb,l3),ne=dot(texture2D(tF,v+s).rgb,l3),sw=dot(texture2D(tF,v-s).rgb,l3),se=dot(texture2D(tF,v+vec2(s.x,-s.y)).rgb,l3),here=dot(texture2D(tF,v).rgb,l3),most=max(here,max(max(nw,ne),max(sw,se))),least=min(here,min(min(nw,ne),min(sw,se)));
   vec2 way=vec2(sw+se-nw-ne,nw+sw-ne-se); way=clamp(way/(min(abs(way.x),abs(way.y))+max((nw+ne+sw+se)*.03,.008)),-6.,6.)*s;
   vec3 near=.5*(texture2D(tF,v-way/6.).rgb+texture2D(tF,v+way/6.).rgb),far=near*.5+.25*(texture2D(tF,v-way*.5).rgb+texture2D(tF,v+way*.5).rgb); float fl=dot(far,l3);
   q=mix(q,fl<least||fl>most?near:far,smoothstep(.1,.3,(most-least)/(most+.04))); q+=(h(v*vec2(1920.,1080.)+t)-.5)*.028; gl_FragColor=vec4(q,1.);}`);
  // Fills any window, with as many pixels as the quality allows and never more than the screen has
  const fit=(w,h,{pixels,light=false}=QUALITY[0])=>{ const cut=(w,h,most)=>{const k=Math.min(1,Math.sqrt(most/(w*h)));return [Math.max(2,Math.round(w*k)),Math.max(2,Math.round(h*k))];}, full=cut(w,h,SCREEN); [w,h]=cut(w,h,pixels); bigger=w<.98*full[0]; taps.value=light?24:36; wall.geometry=walls[+light]; cells.geometry=shapes[+light]; if(rt.samples!==(light?2:4)){rt.samples=light?2:4;rt.dispose();}
    r.setSize(...bigger?full:[w,h],false); flat.setSize(w,h); from.value.set(w,h); fin.uniforms.grain.value=bigger?.006:.028; rt.setSize(w,h); for(const half of [small,rough,soft])half.setSize(w>>1,h>>1); bloom.setSize(w,h); px.value.set(1/w,1/h); unit.value=h/720; cam.aspect=w/h; };
  fit(W,H);
  // Two lights, one on each side: the same size and the same beat of light, so only the rhythm tells them apart.
  // The light on the walls stands between both and leans to the brighter one.
  const right=new THREE.Vector3(), up=new THREE.Vector3(), spot=new THREE.Vector3(), CLIMB=2.7;
  // Where the two lights are on the screen, from 0 to 1 across and down, and how far one step up goes. For the lines behind them.
  const spots=[{x:0,y:0,up:0},{x:0,y:0,up:0}], see=(i,h)=>{ const s=spots[i]; spot.copy(h.position).project(cam); s.x=(spot.x+1)/2; s.y=(1-spot.y)/2; spot.copy(h.position).add(up).project(cam); s.up=s.y-(1-spot.y)/2; };
  const two=(l,at,ra)=>{ halo2.visible=core2.visible=!!l; for(const m of [halo,core,halo2,core2])m.material.depthTest=!l; if(!l)return; // both shine through the cells: a hidden light would be unfair
    right.set(1,0,0).applyQuaternion(cam.quaternion).multiplyScalar(6*Math.max(.62,ra)*l.apart*l.side); up.set(0,1,0).applyQuaternion(cam.quaternion).multiplyScalar(CLIMB*ra);
    const calm=1-l.apart, light=(h,c,sign,b,shown)=>{ h.position.copy(at).addScaledVector(right,sign); c.position.copy(h.position); h.scale.setScalar((7+13*b+7*calm*shown)*(.45+.55*ra)); h.material.opacity=(.3+1.1*b+.4*calm)*shown; c.scale.setScalar(1.9+2.3*b); c.material.opacity=(.5+.5*b)*shown; };
    light(halo,core,1,l.mine,1); light(halo2,core2,-1,l.other,l.shown); see(0,halo); see(1,halo2); if(l.up||l.otherUp)for(const [m,h] of [[halo,l.up],[core,l.up],[halo2,l.otherUp],[core2,l.otherUp]])m.position.addScaledVector(up,h); const a=.15+l.mine, b=(.15+l.other)*l.shown; U.uAtom.value.copy(at).addScaledVector(right,(a-b)/(a+b)); };
  return {r,U,fin,halo,core,cam,fit,spots,draw(o){ const {camS,flow,time,pulses,amps,base=.5,ahead=17,k=0,start=30,lift=0,air=0}=o; U.uLift.value=lift; U.uAir.value=air; bloom.strength=.42+.24*lift; const room=s=>{const l=lookAt((s-start)/STEP); return Math.min(1,l.width*(1+air*l.lungs));}, rc=room(camS), ra=room(camS+ahead); U.uStart.value=start; U.uCam.value=camS;U.uTime.value=time;U.uFlow.value=flow;U.uBase.value=base;U.uPulse.value.set(...pulses,0);U.uAmp.value.set(...amps,0);
    const p=pathJS(camS),q=pathJS(camS+34),at=pathJS(camS+ahead); const calm=1-(o.still??0); at.x+=1.5*Math.sin(time*.7)*calm*ra;at.y+=((1.0*Math.sin(time*.9+1)-1.2)*calm+.9*(1-calm))*ra; // the lights hang still while their lines are read
    cam.position.copy(p).add(new THREE.Vector3(.8*Math.sin(time*.31),1.6+.5*Math.sin(time*.23),0).multiplyScalar(rc)); cam.up.set(Math.sin(.06*Math.sin(time*.17)),1,0); cam.lookAt(q); cam.fov=Math.atan(Math.tan(Math.PI*33/180)*Math.min(1.9,Math.max(1,1.6/cam.aspect)))*360/Math.PI+5*k+9*lift; // taller windows see more, up and down
     cam.updateProjectionMatrix(); U.uCamPos.value.copy(cam.position);U.uAtom.value.copy(at);U.uFocus.value=cam.position.distanceTo(at); halo.position.copy(at);core.position.copy(at); halo.material.opacity=.75+.6*k; halo.scale.setScalar(17*(.45+.55*ra)); core.scale.setScalar(3.1); core.material.opacity=1; two(o.two,at,ra); fin.uniforms.t.value=time%10; fin.uniforms.k.value=k; fin.uniforms.f.value=o.f??1; fin.uniforms.home.value=o.home??0; r.setRenderTarget(rt); r.render(sc,cam); step(shrink,small); step(blur,rough); step(smooth,soft); bloom.render(r,null,soft);
    fin.uniforms.even.value=o.even??0; if(o.even){ adapt.uniforms.tU.value=usual.texture; adapt.uniforms.rate.value=steadyAt===null?1:1-Math.exp(-Math.min(.1,Math.max(0,time-steadyAt))/3); steadyAt=time; step(add,total); step(adapt,next); [usual,next]=[next,usual]; fin.uniforms.tU.value=usual.texture; } else steadyAt=null;
    step(fin,bigger?flat:null); if(bigger)step(grow,null); }, get size(){ return [rt.width,rt.height]; }};
}

// ---------- what one heartbeat does: push, light, lens kick
const kick=(t,a)=>t<=0?0:(t/a)*Math.exp(1-t/a);
const PUSH=86, SHARP=.105, REACH=PUSH*SHARP*Math.E; // REACH: how far a push of size 1 goes
const rest=u=>(1+u/SHARP)*Math.exp(-u/SHARP); // the part of a push still to come after u seconds
// Call beat() every time the heart beats. The light is always the same; the size of the push is corrected a little,
// so that each heartbeat takes you exactly one step of the lap, fast or slow.
export class HeartMotion{ constructor(){this.b=[];this.dt=1/240;this.t=0;this.s=0;this.S=[0];this.restart();}
  restart(){this.gentle=false;this.n=0;this.lift=0;this.zero=0;this.held=null;this.jumpTo=null;this.jumpAt=-9;this.homeAt=-9;this.glides=[{t:-9,on:0,pace:.86}];} // the lap starts where you are
  // While two hearts beat, the blood moves at your average speed without a push: the ride must not tell which light is you.
  glide(on,t,pace=.86){this.hold(on,t);this.glides.push({t,on:+on,pace});if(this.glides.length>4)this.glides.shift();}
  // The lap waits: the place where you are comes along with you until you let it go.
  hold(on,t){const here=this.advance(t);if(on)this.held??=here;else if(this.held!==null){this.zero+=here-this.held;this.held=null;}}
  gliding(t){const i=this.glides.findLastIndex(g=>g.t<=t),g=this.glides[Math.max(0,i)],x=Math.min(1,Math.max(0,(t-g.t)/(g.on?1.1:.12)));return {k:g.on?x*x*(3-2*x):1-x,pace:g.on?g.pace:this.glides[Math.max(0,i-1)].pace};}
  beat(t){const here=this.advance(t),last=this.b.at(-1),gap=last?Math.min(1.5,t-last.t):.86; if(this.held!==null){this.b.push({t,d:1}); while(this.b.length>8)this.b.shift(); return;} if(!this.n)this.zero=here; this.n++;
    const coming=last?REACH*last.d*rest(t-last.t):0; const d=(this.zero+STEP*this.n-here-coming-1.6*gap)/REACH; this.b.push({t,d:Math.min(1.25,Math.max(.75,d))}); while(this.b.length>8)this.b.shift(); if(this.n%BEATS===0)this.homeAt=t;}
  quiet(t){const l=this.b.length?this.b.at(-1).t:-9;return Math.exp(-Math.max(0,t-l-1.5)/1.2);} // 1 while the heart is heard, fades to 0 without beats
  // A gentle ride: the same way at the same average speed, without the jolt of every beat
  gently(t){const [a,b]=this.b.slice(-2),pace=b?Math.min(1.5,Math.max(.4,b.t-a.t)):.86;return .3+(STEP/pace-.3)*this.quiet(t);}
  v(t){if(this.gentle&&!this.gliding(t).k)return this.gently(t)*(this.held===null?Math.min(1.5,Math.max(.5,1+(this.zero+STEP*this.n-this.s)/(4*STEP))):1); let v=.3+1.3*this.quiet(t);for(const b of this.b){const u=t-b.t;if(u>0&&u<1.6)v+=PUSH*b.d*kick(u,SHARP);} const g=this.gliding(t); return g.k?v+(STEP/g.pace-v)*g.k:v;}
  advance(t){while(this.t<t){this.s+=this.v(this.t)*this.dt;this.t+=this.dt;this.S.push(this.s);}return this.S[Math.min(this.S.length-1,Math.round(t/this.dt))];}
  lapAt(t){const here=this.advance(t); return this.n?((this.held??here)-this.zero)/STEP:0;} // heartbeats of the lap already travelled, moving smoothly
  // To another place of the lap. The picture goes dark for a moment, so the change is not seen.
  jump(beat,t){this.jumpTo=beat;this.jumpAt=t;}
  land(t){if(this.jumpTo===null||t<this.jumpAt+.6)return;const here=this.advance(t);this.n=this.jumpTo;this.zero=here-STEP*this.n;if(this.held!==null)this.held=here;this.jumpTo=null;}
  state(t){this.land(t);const camS=30+this.advance(t),dark=Math.min(1,Math.max(0,Math.abs(t-this.jumpAt-.6)-.1)/.5); let base=this.b.length&&t>this.b[0].t?.045+.105*this.quiet(t):.045,k=0,ah=17;const pul=[],am=[];for(const b of this.b){const u=t-b.t;if(u<=0||u>2.2)continue;base+=.30*Math.exp(-u/.34)*Math.min(1,u/.05);k+=.95*kick(u,.085);ah+=4.2*kick(u,.17);pul.push(30+this.advance(b.t)-42+235*u);am.push(Math.max(0,1-u/1.1));}
    if(this.gentle){k*=.12;ah=17+(ah-17)*.3;} const g=this.gliding(t).k; if(g){base+=(.27-base)*g;k*=1-g;ah+=(17.8-ah)*g;am.forEach((a,i)=>am[i]=a*(1-g));}
    while(pul.length>3){pul.shift();am.shift();}while(pul.length<3){pul.push(-999);am.push(0);} const h=t-this.homeAt;
    return {camS,lift:this.lift,start:this.n?30+this.zero+(this.held===null?0:camS-30-this.held):camS,flow:camS,time:t+3,pulses:pul,amps:am,base,k:Math.min(1.2,k)*(1+.6*this.lift),ahead:ah,home:h>0&&!g?.9*Math.min(1,h/.12)*Math.exp(-Math.max(0,h-.12)/.55):0,f:Math.min(1,Math.max(0,(t-.15)/1.2))*dark};}}
