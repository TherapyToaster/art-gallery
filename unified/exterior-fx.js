// Toaster Art Gallery 3D - exterior graphics pass: PBR-ish materials, sky dome with sun/moon/stars/clouds,
// day/night cycle, weather (clear, cloudy, rain, storm, fog, snow), lamps, shadows, quality fallback.
// Self-contained: index.html calls initExterior(ctx) once after buildOutside(), then EXT.tick(dt) each exterior frame.
// Test params: ?tod=dawn|day|golden|dusk|night|HH:MM  ?weather=clear|cloudy|rain|storm|fog|snow  ?cycle=<minutes>  ?fx=hi|lo
export function initExterior(ctx){
const {THREE,scene,renderer,camera,qs,SND,nyHour,MAXANI}=ctx;
const isTouch=!!ctx.isTouch;
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches||qs.get('rm')==='1';
let HI=qs.get('fx')==='hi'?true:qs.get('fx')==='lo'?false:(!isTouch&&ctx.QHI!==false);
const SHOT=!!ctx.SHOT;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646};
const C=h=>new THREE.Color(h);

// ------------------------------------------------------------ clock (one shared day for outside + inside)
const CYCLE_MIN=clamp(+(qs.get('cycle')||16)||16,1,240);
const RATE=24/(CYCLE_MIN*60000);           // game hours per real ms
const TODQ=qs.get('tod');
const clock={h0:TODQ?nyHour():18.6,t0:performance.now(),pinned:!!TODQ&&!qs.get('cycle')};
const hourNow=()=>{let h=clock.pinned?clock.h0:clock.h0+(performance.now()-clock.t0)*RATE;h%=24;return h<0?h+24:h};
const setHour=(h,pin)=>{clock.h0=h;clock.t0=performance.now();clock.pinned=pin};
window.__ttClock=hourNow;

// ------------------------------------------------------------ weather model
const WX={
  clear:{cloud:.14,rain:0,snow:0,fog:0,dark:0,wind:.25,storm:0,label:'CLEAR',ic:'☀'},
  cloudy:{cloud:.78,rain:0,snow:0,fog:.12,dark:.38,wind:.55,storm:0,label:'CLOUDY',ic:'☁'},
  rain:{cloud:.92,rain:.7,snow:0,fog:.25,dark:.55,wind:.6,storm:0,label:'RAIN',ic:'☂'},
  storm:{cloud:1,rain:1,snow:0,fog:.3,dark:.78,wind:1.25,storm:1,label:'THUNDERSTORM',ic:'⚡'},
  fog:{cloud:.55,rain:0,snow:0,fog:1,dark:.28,wind:.08,storm:0,label:'FOG',ic:'≋'},
  snow:{cloud:.86,rain:0,snow:1,fog:.32,dark:.32,wind:.35,storm:0,label:'SNOW',ic:'❄'}};
const WKEYS=['cloud','rain','snow','fog','dark','wind','storm'];
const POOL=RM?[['clear',4],['cloudy',3],['rain',2],['fog',2],['snow',3]]:[['clear',4],['cloudy',3],['rain',2],['storm',1.2],['fog',1.5],['snow',2.5]];
const wq=qs.get('weather');
const W={name:WX[wq]?wq:'clear',pinned:!!WX[wq],next:150+rnd()*120,cur:{},wet:0,snowAcc:0,v:0};
for(const k of WKEYS)W.cur[k]=WX[W.name][k];
if(W.name==='rain'||W.name==='storm')W.wet=1;if(W.name==='snow')W.snowAcc=1;
const pickWx=()=>{const opts=POOL.filter(p=>p[0]!==W.name);let t=opts.reduce((s,p)=>s+p[1],0)*rnd();for(const p of opts){if((t-=p[1])<=0)return p[0]}return 'clear'};
const setWx=(n,pin)=>{if(!WX[n])return;W.name=n;W.pinned=pin;W.next=170+rnd()*170;W.v++};

// ------------------------------------------------------------ procedural textures (small canvases, generated once)
const cv=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return c};
function heightField(n,fn){const a=new Float32Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++)a[y*n+x]=fn(x,y);return a}
function vnoise(n,cells,s0){const g=[];let s=s0||1;const r=()=>{s=(s*16807)%2147483647;return s/2147483647};for(let i=0;i<cells*cells;i++)g.push(r());
  return (x,y)=>{const fx=x/n*cells,fy=y/n*cells,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy,q=(i,j)=>g[((j%cells+cells)%cells)*cells+((i%cells+cells)%cells)],u=tx*tx*(3-2*tx),v=ty*ty*(3-2*ty);
    return mix(mix(q(ix,iy),q(ix+1,iy),u),mix(q(ix,iy+1),q(ix+1,iy+1),u),v)}}
function fbmF(n,s){const o=[vnoise(n,4,s),vnoise(n,8,s+3),vnoise(n,16,s+7),vnoise(n,32,s+11),vnoise(n,64,s+13)];return (x,y)=>o[0](x,y)*.4+o[1](x,y)*.25+o[2](x,y)*.17+o[3](x,y)*.11+o[4](x,y)*.07}
function toNormal(hf,n,str){return cv(n,n,(g)=>{const im=g.createImageData(n,n),d=im.data,H=(x,y)=>hf[((y+n)%n)*n+((x+n)%n)];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const dx=(H(x+1,y)-H(x-1,y))*str,dy=(H(x,y+1)-H(x,y-1))*str,l=Math.hypot(dx,dy,1),i=(y*n+x)*4;d[i]=(-dx/l*.5+.5)*255;d[i+1]=(dy/l*.5+.5)*255;d[i+2]=(1/l*.5+.5)*255;d[i+3]=255}g.putImageData(im,0,0)})}
function toGray(hf,n,lo,hi){return cv(n,n,(g)=>{const im=g.createImageData(n,n),d=im.data;for(let i=0;i<n*n;i++){const v=clamp(mix(lo,hi,hf[i]),0,1)*255;d[i*4]=d[i*4+1]=d[i*4+2]=v;d[i*4+3]=255}g.putImageData(im,0,0)})}
const tex=(c,rep,srgb)=>{const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;if(rep)t.repeat.set(rep[0],rep[1]);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,MAXANI);return t};
const N=HI?256:128;
// concrete / painted metal micro detail
const fConc=fbmF(N,5),hConc=heightField(N,(x,y)=>fConc(x,y)+(rnd()<.012?-.25:0));
const concN=toNormal(hConc,N,2.2),concR=toGray(hConc,N,.62,.95);
// asphalt: fine grain + a few patches
const fAs=fbmF(N,21),hAs=heightField(N,(x,y)=>fAs(x,y)*.6+rnd()*.4);
const asphaltC=cv(N,N,(g,w,h)=>{const im=g.createImageData(w,h),d=im.data;for(let i=0;i<w*h;i++){const v=12+hAs[i]*20;d[i*4]=v;d[i*4+1]=v;d[i*4+2]=v+2;d[i*4+3]=255}g.putImageData(im,0,0)});
const asphaltN=toNormal(hAs,N,3.0),asphaltR=toGray(hAs,N,.82,1);
// pavers: 4 m tiles with a bevelled joint, matches the plaza tile grid
const hPav=heightField(N,(x,y)=>{const e=Math.min(x,y,N-1-x,N-1-y)/N;const bev=sstep(0,.03,e);return bev*.7+fConc(x,y)*.3});
const pavN=toNormal(hPav,N,4.0),pavR=toGray(hPav,N,.85,.5);
// grass bed
const fGr=fbmF(N,33);
const grassC=cv(N,N,(g,w,h)=>{const im=g.createImageData(w,h),d=im.data;for(let i=0;i<w*h;i++){const v=fGr(i%w,(i/w)|0),r2=rnd();d[i*4]=14+v*22+r2*8;d[i*4+1]=30+v*40+r2*14;d[i*4+2]=12+v*12;d[i*4+3]=255}g.putImageData(im,0,0)});
// puddles (alpha)
const fPd=fbmF(N,41);
const puddleA=cv(N,N,(g,w,h)=>{const im=g.createImageData(w,h),d=im.data;for(let i=0;i<w*h;i++){const v=sstep(.5,.6,fPd(i%w,(i/w)|0))*255;d[i*4]=d[i*4+1]=d[i*4+2]=v;d[i*4+3]=255}g.putImageData(im,0,0)});
const T={concN:tex(concN),concR:tex(concR),asC:tex(asphaltC,[60,60],true),asN:tex(asphaltN,[60,60]),asR:tex(asphaltR,[60,60]),pavN:tex(pavN,[16,5]),pavR:tex(pavR,[16,5]),grass:tex(grassC,[6,3],true),pud:tex(puddleA,[2,1])};

const towerC=cv(128,256,(g,w,h)=>{g.fillStyle='#8d9096';g.fillRect(0,0,w,h);for(let y=10;y<h-8;y+=20){g.fillStyle='#2b3440';g.fillRect(4,y-2,w-8,13);g.fillStyle='rgba(160,190,220,.25)';g.fillRect(4,y-2,w-8,3)}
  g.fillStyle='rgba(0,0,0,.25)';for(let x=8;x<w;x+=18)g.fillRect(x-4,0,2,h)});
// ------------------------------------------------------------ sky dome (shader): gradient, sun, moon, stars, clouds, lightning
const skyU={uTop:{value:C(0x2f6fd6)},uHor:{value:C(0xbcd8f2)},uGlow:{value:C(0)},uSun:{value:new THREE.Vector3(0,1,0)},uSunCol:{value:C(0xffffff)},uSunK:{value:1},
  uMoon:{value:new THREE.Vector3(0,.3,-1).normalize()},uMoonK:{value:0},uStars:{value:0},uCloud:{value:.2},uCloudCol:{value:C(0xffffff)},uCloudDark:{value:C(0x777777)},
  uTime:{value:0},uWind:{value:new THREE.Vector2(.004,.0015)},uFlash:{value:0},uFog:{value:0},uFogCol:{value:C(0x888888)}};
const skyMat=new THREE.ShaderMaterial({uniforms:skyU,side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:`varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
  fragmentShader:`uniform vec3 uTop,uHor,uGlow,uSun,uSunCol,uMoon,uCloudCol,uCloudDark,uFogCol;uniform float uSunK,uMoonK,uStars,uCloud,uTime,uFlash,uFog;uniform vec2 uWind;varying vec3 vDir;
  float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.07+vec2(1.7,9.2);a*=.5;}return s;}
  void main(){vec3 d=normalize(vDir);float y=d.y,yy=max(y,0.);
    vec3 col=mix(uHor,uTop,pow(yy,.5));
    float az=max(dot(normalize(d.xz+1e-4),normalize(uSun.xz+1e-4)),0.);
    col+=uGlow*pow(1.-yy,5.)*(.35+.65*az*az);
    float sd=max(dot(d,uSun),0.);
    col+=uSunCol*uSunK*(pow(sd,6.)*.22+pow(sd,90.)*.6);
    col+=uSunCol*uSunK*smoothstep(.9994,.9997,sd)*14.;
    // stars
    vec3 q=d*320.;float hs=h3(floor(q));float st=smoothstep(.9975,1.,hs)*(.55+.45*sin(uTime*1.7+hs*400.));
    col+=vec3(1.,.97,.88)*st*uStars*smoothstep(.02,.2,y)*3.;
    // moon (crescent-ish)
    float md=dot(d,uMoon);float disk=smoothstep(.99935,.99955,md);vec3 mo=normalize(uMoon+vec3(.012,.006,0.));float cut=smoothstep(.99935,.99955,dot(d,mo));
    col+=vec3(1.,.92,.62)*uMoonK*(disk*(1.-cut*.82)*2.2+pow(max(md,0.),300.)*.25+pow(max(md,0.),25.)*.05);
    // clouds
    vec2 cuv=d.xz/(yy+.08)*.55+uWind*uTime;float n=fbm(cuv*1.3);float n2b=fbm(cuv*2.6+3.1);
    float cov=smoothstep(1.-uCloud*1.02,1.15-uCloud*.85,n*.8+n2b*.35)*smoothstep(-.02,.1,y);
    vec3 cc=mix(uCloudDark,uCloudCol,clamp(n2b*1.4-.2+pow(sd,3.)*.4,0.,1.));
    col=mix(col,cc,cov*.96);
    col+=uFlash*vec3(.7,.75,1.)*(.25+.9*cov);
    col=mix(col,uFogCol,clamp(uFog*(1.-yy*.55),0.,1.));
    if(y<0.)col=mix(col,uFogCol,clamp(-y*6.,0.,1.));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`});
const domeGeo=new THREE.SphereGeometry(190,48,24);
const dome=new THREE.Mesh(domeGeo,skyMat);dome.frustumCulled=false;dome.renderOrder=-10;scene.add(dome);
scene.background=null;
const envMat=skyMat.clone();const envScene=new THREE.Scene();envScene.add(new THREE.Mesh(new THREE.SphereGeometry(90,32,16),envMat));
const pmrem=new THREE.PMREMGenerator(renderer);let envRT=null,envT=0;
function updateEnv(){try{for(const k in skyU){const v=skyU[k].value;envMat.uniforms[k].value=v&&v.clone?v.clone():v}const eu=envMat.uniforms;eu.uMoonK.value*=.12;eu.uStars.value=0;eu.uFlash.value=0;eu.uSunK.value*=.25;const rt=pmrem.fromScene(envScene,0,.1,300,{size:HI?128:64});if(envRT)envRT.dispose();envRT=rt;scene.environment=rt.texture}catch(e){}}

// ------------------------------------------------------------ hide the old painted sky
const old={stars:[],moon:null};
scene.traverse(o=>{if(o.isPoints){o.visible=false;old.stars.push(o)}
  else if(o.isMesh&&o.geometry&&o.geometry.type==='PlaneGeometry'&&o.geometry.parameters.width===46&&o.geometry.parameters.height===46){o.visible=false;old.moon=o}});

// ------------------------------------------------------------ convert the painted (unlit) street into lit PBR materials
const glows=[],nightEmit=[],wetMats=[],snowMats=[],cityMats=[];
const cache=new Map();
const isGeo=(o,type,w,h)=>o.geometry&&o.geometry.type===type&&Math.abs((o.geometry.parameters.width||0)-w)<.01&&Math.abs((o.geometry.parameters.height||0)-h)<.01;
function lum(c){return c.r*.2126+c.g*.7152+c.b*.0722}
function convert(m,o){
  if(!m||!m.isMeshBasicMaterial)return m;
  if(m.blending===THREE.AdditiveBlending){m.toneMapped=false;if(!m.userData.fxBase){m.userData.fxBase=m.color.clone();m.userData.beam=o.geometry&&o.geometry.type==='ConeGeometry';glows.push(m)}return m}
  if(m.fog===false||m.wireframe){m.toneMapped=false;return m}        // signs, door leaves, portals, plaques: stay self-lit
  if(o.isInstancedMesh&&o.instanceColor){m.toneMapped=false;return m} // marquee bulbs
  const key=m.uuid;if(cache.has(key))return cache.get(key);
  const c=m.color.clone(),l=lum(c),yel=c.r>.5&&c.g>.25&&c.b<.12;
  const sz=o.geometry&&o.geometry.boundingSphere?o.geometry.boundingSphere.radius:(o.geometry&&(o.geometry.computeBoundingSphere(),o.geometry.boundingSphere.radius))||1;
  const s=new THREE.MeshStandardMaterial({color:c,map:m.map||null,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,side:m.side,depthWrite:m.depthWrite,
    roughness:yel?.38:(l>.5?.55:.72),metalness:yel?.55:(l<.03?.15:.05),envMapIntensity:.9});
  if(!m.map&&sz<5){s.normalMap=T.concN;s.normalScale=new THREE.Vector2(.25,.25);s.roughnessMap=T.concR}
  s.emissive=new THREE.Color(1,1,1);s.emissiveMap=m.map||null;if(!m.map)s.emissive.copy(c);
  s.userData.emitBase=m.map?.5:.32;s.emissiveIntensity=0;nightEmit.push(s);
  cache.set(key,s);return s}
const ownHint=[];
scene.traverse(o=>{if(!(o.isMesh||o.isInstancedMesh))return;if(o===dome)return;
  // special surfaces first
  if(isGeo(o,'PlaneGeometry',280,280)){o.material=new THREE.MeshStandardMaterial({map:T.asC,normalMap:T.asN,normalScale:new THREE.Vector2(.6,.6),roughnessMap:T.asR,roughness:1,metalness:0,color:0xffffff});
    o.receiveShadow=true;wetMats.push({m:o.material,r:1,c:C(0xffffff)});snowMats.push({m:o.material,c:C(0xffffff),k:.85});return}
  if(isGeo(o,'PlaneGeometry',64,20)){const mp=o.material.map;o.material=new THREE.MeshStandardMaterial({map:mp,normalMap:T.pavN,normalScale:new THREE.Vector2(.8,.8),roughnessMap:T.pavR,roughness:.75,metalness:0,color:C(0xc8c8cc),emissive:C(0xffffff),emissiveMap:mp,emissiveIntensity:0});
    o.material.userData.emitBase=.35;nightEmit.push(o.material);o.receiveShadow=true;wetMats.push({m:o.material,r:.75,c:C(0xc8c8cc)});snowMats.push({m:o.material,c:C(0xc8c8cc),k:.7});return}
  if(isGeo(o,'PlaneGeometry',42,9.0)){const mp=o.material.map;o.material=new THREE.MeshStandardMaterial({color:C(0x0c0e12),roughness:.06,metalness:.2,emissive:C(0xffffff),emissiveMap:mp,emissiveIntensity:1,envMapIntensity:1.6});
    o.material.userData.win=1;ownHint.push(o.material);return}
  if(isGeo(o,'PlaneGeometry',26,4.4)){o.material.toneMapped=false;o.material.fog=false;o.material.needsUpdate=true;return}
  if(isGeo(o,'PlaneGeometry',3.6,8.6)){const mp=o.material.map;o.material=new THREE.MeshStandardMaterial({color:C(0x0b1520),roughness:.04,metalness:.1,emissive:C(0xffffff),emissiveMap:mp,emissiveIntensity:.5,envMapIntensity:1.8});o.material.userData.pool=1;ownHint.push(o.material);return}
  if(o.material&&o.material.isMeshMatcapMaterial){o.material=new THREE.MeshStandardMaterial({color:C(0xe0a838),metalness:1,roughness:.22});o.castShadow=true;return}
  // skyline towers: windows become emissive, walls lit
  if(o.geometry&&o.geometry.type==='BoxGeometry'&&o.material&&o.material.isMeshBasicMaterial&&o.material.map&&o.material.map.image&&o.material.map.image.width===128&&o.material.map.image.height===256){
    const mp=o.material.map,tone=[0xc9ccd2,0xb5bcc6,0xd6d2ca,0xa9b0b8][cityMats.length%4];const dm=tex(towerC,[mp.repeat.x,mp.repeat.y],true);
    const s=new THREE.MeshStandardMaterial({color:C(tone),map:dm,roughness:.55,metalness:.35,emissive:C(0xffffff),emissiveMap:mp,emissiveIntensity:1,envMapIntensity:1.2});
    o.material=s;cityMats.push(s);o.castShadow=false;o.receiveShadow=true;snowMats.push({m:s,c:C(tone),k:.18});return}
  if(Array.isArray(o.material))o.material=o.material.map(m=>convert(m,o));else o.material=convert(o.material,o);
  const isStd=Array.isArray(o.material)?o.material.some(m=>m.isMeshStandardMaterial):o.material.isMeshStandardMaterial;
  if(isStd){o.receiveShadow=true;const g=o.geometry&&o.geometry.type;o.castShadow=g!=='PlaneGeometry'}
});

// ------------------------------------------------------------ new geometry: facade trim, landscaping, lamp posts, puddles
const std=(o)=>new THREE.MeshStandardMaterial(Object.assign({roughness:.7,metalness:.05},o));
const add=(geo,mat,x,y,z,cast=true)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;scene.add(m);return m};
const BW=42,BH=18.2,CZ=3.2;
// bronze drip-edge cornice over the main parapet + continuous dark granite base course along left & right glass wings
const bronze=std({color:0x2a2216,metalness:.85,roughness:.35,normalMap:T.concN,normalScale:new THREE.Vector2(.15,.15)});
add(new THREE.BoxGeometry(BW+1.0,.24,1.0),bronze,0,BH+.16,CZ-.05);
add(new THREE.BoxGeometry(BW+1.2,.08,1.15),std({color:0xFFD400,metalness:.5,roughness:.35}),0,BH+.32,CZ-.05);
const granite=std({color:0x1d1d20,roughness:.42,metalness:.05,normalMap:T.concN,normalScale:new THREE.Vector2(.35,.35),roughnessMap:T.concR});
for(const [cx,w] of [[-14.2,13.6],[14.2,13.6]]){add(new THREE.BoxGeometry(w,.40,.52),granite,cx,.20,.26)}
wetMats.push({m:granite,r:.42,c:C(0x1d1d20)});
// sidewalk + curb + street with brand-yellow road markings in front of the plaza
const kerb=std({color:0x6d6d70,roughness:.8,normalMap:T.concN,roughnessMap:T.concR});
const walk=add(new THREE.BoxGeometry(120,.12,3.2),std({color:0x5a5a5e,roughness:.85,normalMap:T.pavN,normalScale:new THREE.Vector2(.5,.5),roughnessMap:T.pavR}),0,.06,21.9,false);
walk.material.normalMap=T.pavN.clone();walk.material.normalMap.repeat.set(30,1);walk.material.normalMap.needsUpdate=true;
wetMats.push({m:walk.material,r:.85,c:C(0x5a5a5e)});snowMats.push({m:walk.material,c:C(0x5a5a5e),k:.85});
add(new THREE.BoxGeometry(120,.16,.25),kerb,0,.08,23.6,false);
const dash=new THREE.InstancedMesh(new THREE.PlaneGeometry(3,.18),new THREE.MeshStandardMaterial({color:0xFFD400,roughness:.6,emissive:0xFFD400,emissiveIntensity:0}),24);
{const mx=new THREE.Matrix4(),q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,0));for(let i=0;i<24;i++){mx.compose(new THREE.Vector3(-69+i*6,.02,30),q,new THREE.Vector3(1,1,1));dash.setMatrixAt(i,mx)}}
dash.receiveShadow=true;scene.add(dash);dash.material.userData.emitBase=.25;nightEmit.push(dash.material);
// planting beds with evergreens either side of the plaza
const bedMat=std({map:T.grass,roughness:.95,color:0xffffff});snowMats.push({m:bedMat,c:C(0xffffff),k:.92});
const kerbBed=std({color:0x2a2a2d,roughness:.6});
for(const s of [-1,1]){const cx=s*27.5;
  const b=add(new THREE.BoxGeometry(14,.3,16),bedMat,cx,.15,11.5,false);
  add(new THREE.BoxGeometry(14.3,.36,.3),kerbBed,cx,.18,19.6,false);add(new THREE.BoxGeometry(.3,.36,16),kerbBed,cx-s*7,.18,11.5,false)}
const treePos=[];for(const s of [-1,1])for(const [x,z,k] of [[21.8,6.2,1.0],[24.6,10.6,1.25],[22.2,13.4,.8],[28.5,7.5,1.4],[31,15.5,1.2],[34.5,4,1.5],[27.6,17.8,.9]])treePos.push([s*x,z,k*(0.9+rnd()*.2),rnd()*6]);
const needles=std({color:0x13301c,roughness:.85,flatShading:true});snowMats.push({m:needles,c:C(0x13301c),k:.55});
const trunkM=std({color:0x3a2a1c,roughness:.9});
{const cone=new THREE.ConeGeometry(1,1.6,9,1),parts=[[1.25,1.7,.0],[1.0,2.6,.0],[.72,3.4,.0],[.45,4.1,.0]];
  const tI=new THREE.InstancedMesh(cone,needles,treePos.length*parts.length),trI=new THREE.InstancedMesh(new THREE.CylinderGeometry(.13,.18,1.4,7),trunkM,treePos.length);
  const mx=new THREE.Matrix4(),q=new THREE.Quaternion();let n=0;
  treePos.forEach((t,i)=>{q.setFromAxisAngle(new THREE.Vector3(0,1,0),t[3]);mx.compose(new THREE.Vector3(t[0],.3+.7*t[2],t[1]),q,new THREE.Vector3(t[2],t[2],t[2]));trI.setMatrixAt(i,mx);
    for(const p of parts){mx.compose(new THREE.Vector3(t[0],.3+p[1]*t[2],t[1]),q,new THREE.Vector3(p[0]*t[2],t[2],p[0]*t[2]));tI.setMatrixAt(n++,mx)}});
  tI.castShadow=trI.castShadow=true;tI.receiveShadow=true;scene.add(tI,trI)}
// lamp posts along the sidewalk (heads glow at dusk) - instanced
const lampXs=[-34,-28,-12.5,12.5,28,34];
const postM=std({color:0x121214,metalness:.7,roughness:.4}),headM=new THREE.MeshStandardMaterial({color:0x222222,emissive:0xffd9a0,emissiveIntensity:0,roughness:.3});
const posts=new THREE.InstancedMesh(new THREE.CylinderGeometry(.07,.11,4.6,8),postM,lampXs.length),heads=new THREE.InstancedMesh(new THREE.SphereGeometry(.26,14,10),headM,lampXs.length),arms=new THREE.InstancedMesh(new THREE.BoxGeometry(.06,.06,.7),postM,lampXs.length);
{const mx=new THREE.Matrix4();lampXs.forEach((x,i)=>{mx.makeTranslation(x,2.3,21.2);posts.setMatrixAt(i,mx);mx.makeTranslation(x,4.62,21.2);heads.setMatrixAt(i,mx);mx.makeTranslation(x,4.55,21.0);arms.setMatrixAt(i,mx)})}
posts.castShadow=true;scene.add(posts,heads,arms);
const glowTexC=cv(64,64,(g)=>{const r=g.createRadialGradient(32,32,1,32,32,32);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.3,'rgba(255,255,255,.35)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64)});
const glowT=new THREE.CanvasTexture(glowTexC);
const haloM=new THREE.SpriteMaterial({map:glowT,color:0xffc878,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,opacity:0});
const halos=lampXs.map(x=>{const s=new THREE.Sprite(haloM);s.position.set(x,4.62,21.25);s.scale.set(3.2,3.2,1);scene.add(s);return s});
// puddle layer over plaza + sidewalk (only visible when wet)
const pudM=new THREE.MeshStandardMaterial({color:0x07090c,roughness:.02,metalness:.0,transparent:true,opacity:0,alphaMap:T.pud,depthWrite:false,envMapIntensity:2.2,polygonOffset:true,polygonOffsetFactor:-2});
{const p=new THREE.Mesh(new THREE.PlaneGeometry(64,20),pudM);p.rotation.x=-Math.PI/2;p.position.set(0,.045,10);p.receiveShadow=false;scene.add(p);
 const t2=T.pud.clone();t2.repeat.set(12,1);t2.needsUpdate=true;const pm2=pudM.clone();pm2.alphaMap=t2;const p2=new THREE.Mesh(new THREE.PlaneGeometry(120,3.2),pm2);p2.rotation.x=-Math.PI/2;p2.position.set(0,.125,21.9);scene.add(p2);pudM.userData.twin=pm2}

// snow cover (alpha-noise layer, fades in as snow settles)
const snowCov=cv(N,N,(g,w,h)=>{const im=g.createImageData(w,h),d=im.data;for(let i=0;i<w*h;i++){const v=clamp(.55+fPd(i%w,(i/w)|0)*.9-.35+rnd()*.12,0,1)*255;d[i*4]=d[i*4+1]=d[i*4+2]=v;d[i*4+3]=255}g.putImageData(im,0,0)});
const scT=tex(snowCov,[6,2]);
const scM=new THREE.MeshStandardMaterial({color:0xf4f7ff,roughness:.9,transparent:true,opacity:0,alphaMap:scT,depthWrite:false,emissive:0x9fb4e0,emissiveIntensity:0,polygonOffset:true,polygonOffsetFactor:-3});
const snowLayers=[];for(const [w,d,x,y,z] of [[64,20,0,.05,10],[120,3.2,0,.13,21.9],[14,16,-27.5,.31,11.5],[14,16,27.5,.31,11.5],[200,60,0,.02,-30]]){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),scM);m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);snowLayers.push(m)}
// ------------------------------------------------------------ lights
const hemi=new THREE.HemisphereLight(0xbcd8f2,0x2a2622,1);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xfff3e0,3);sun.target.position.set(0,0,4);scene.add(sun,sun.target);
const moonL=new THREE.DirectionalLight(0x9db8ff,.3);moonL.target.position.set(0,0,4);scene.add(moonL,moonL.target);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
function shadowsOn(on){sun.castShadow=on;if(on){sun.shadow.mapSize.set(isTouch?1024:2048,isTouch?1024:2048);const c=sun.shadow.camera;c.left=-48;c.right=48;c.top=38;c.bottom=-26;c.near=5;c.far=190;c.updateProjectionMatrix();sun.shadow.bias=-.0004;sun.shadow.normalBias=.03}renderer.shadowMap.needsUpdate=true}
shadowsOn(HI);
const lamps=[];
if(HI)for(const [x,y,z,d] of [[-14,5.0,7.5,18],[0,5.6,8.0,22],[14,5.0,7.5,18],[0,6.0,19,24]]){const L=new THREE.PointLight(0xffc27a,0,d,1.6);L.position.set(x,y,z);scene.add(L);lamps.push(L)}
// lightning bolt (thin additive line strip in the sky behind the building)
const boltM=new THREE.LineBasicMaterial({color:0xe8ecff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false});
const boltG=new THREE.BufferGeometry();boltG.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(60*3),3));const bolt=new THREE.LineSegments(boltG,boltM);bolt.frustumCulled=false;scene.add(bolt);
function makeBolt(){const p=boltG.attributes.position.array;let x=(rnd()-.5)*70,y=70,z=-60-rnd()*20,i=0;const pts=[[x,y,z]];
  while(y>8&&pts.length<22){x+=(rnd()-.5)*8;y-=3+rnd()*5;pts.push([x,y,z])}
  for(let k=0;k<pts.length-1&&i<57;k++){p.set(pts[k],i*3);p.set(pts[k+1],i*3+3);i+=2}
  // one fork
  {let [fx,fy,fz]=pts[Math.floor(pts.length*.4)];for(let k=0;k<5&&i<58;k++){const a=[fx,fy,fz];fx+=(rnd()-.3)*7;fy-=3+rnd()*3;p.set(a,i*3);p.set([fx,fy,fz],i*3+3);i+=2}}
  boltG.setDrawRange(0,i);boltG.attributes.position.needsUpdate=true}

// ------------------------------------------------------------ precipitation (GPU-animated, zero per-frame CPU)
const RAIN_N=HI?(RM?2000:4200):(RM?600:1300),SNOW_N=HI?(RM?1400:3000):(RM?450:900);
const BOX={x:38,z0:-6,z1:46,h:28};
const rainU={uTime:{value:0},uOp:{value:0},uWind:{value:new THREE.Vector2(0,0)},uCam:{value:new THREE.Vector3()},uSpeed:{value:21},uH:{value:BOX.h},uCol:{value:C(0xb8c4d6)}};
{const pos=new Float32Array(RAIN_N*6),end=new Float32Array(RAIN_N*2),sd=new Float32Array(RAIN_N*2);
  for(let i=0;i<RAIN_N;i++){const x=(rnd()*2-1)*BOX.x,y=rnd()*BOX.h,z=mix(BOX.z0,BOX.z1,rnd()),s=rnd();for(let k=0;k<2;k++){pos.set([x,y,z],(i*2+k)*3);end[i*2+k]=k;sd[i*2+k]=s}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('aEnd',new THREE.BufferAttribute(end,1));g.setAttribute('aSeed',new THREE.BufferAttribute(sd,1));
  var rainG=g;}
const rainM=new THREE.ShaderMaterial({uniforms:rainU,transparent:true,depthWrite:false,fog:false,
  vertexShader:`attribute float aEnd,aSeed;uniform float uTime,uSpeed,uH;uniform vec2 uWind;uniform vec3 uCam;varying float vA;
  void main(){float sp=uSpeed*(.85+.3*aSeed);float y=mod(position.y-uTime*sp,uH);vec3 p=vec3(position.x+uWind.x*y*.06,y,position.z+uWind.y*y*.06);
    vec3 v=normalize(vec3(-uWind.x*.06,1.,-uWind.y*.06));p+=v*aEnd*(.8+.6*aSeed);
    float dist=distance(p,uCam);vA=(1.-smoothstep(14.,52.,dist))*(.35+.65*aEnd)*smoothstep(0.,1.5,y);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader:`uniform float uOp;uniform vec3 uCol;varying float vA;void main(){gl_FragColor=vec4(uCol,uOp*vA);
    #include <colorspace_fragment>
  }`});
const rain=new THREE.LineSegments(rainG,rainM);rain.frustumCulled=false;rain.visible=false;scene.add(rain);
const snowU={uTime:{value:0},uOp:{value:0},uWind:{value:new THREE.Vector2(0,0)},uCam:{value:new THREE.Vector3()},uH:{value:BOX.h},uPx:{value:1},uCol:{value:C(0xf2f5ff)}};
{const pos=new Float32Array(SNOW_N*3),sd=new Float32Array(SNOW_N);for(let i=0;i<SNOW_N;i++){pos.set([(rnd()*2-1)*BOX.x,rnd()*BOX.h,mix(BOX.z0,BOX.z1,rnd())],i*3);sd[i]=rnd()}
  var snowG=new THREE.BufferGeometry();snowG.setAttribute('position',new THREE.BufferAttribute(pos,3));snowG.setAttribute('aSeed',new THREE.BufferAttribute(sd,1))}
const snowM=new THREE.ShaderMaterial({uniforms:snowU,transparent:true,depthWrite:false,fog:false,
  vertexShader:`attribute float aSeed;uniform float uTime,uH,uPx;uniform vec2 uWind;uniform vec3 uCam;varying float vA;
  void main(){float y=mod(position.y-uTime*(.9+.8*aSeed),uH);vec3 p=position;p.y=y;p.x+=sin(uTime*.6+aSeed*31.)*.7+uWind.x*y*.25;p.z+=cos(uTime*.5+aSeed*17.)*.5+uWind.y*y*.25;
    vec4 mv=viewMatrix*vec4(p,1.);float dist=-mv.z;vA=(1.-smoothstep(18.,55.,dist))*smoothstep(0.,1.,y);
    gl_PointSize=clamp((.16+.14*aSeed)*uPx*600./max(dist,1.),1.5,18.);gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`uniform float uOp;uniform vec3 uCol;varying float vA;void main(){vec2 c=gl_PointCoord-.5;float a=smoothstep(.5,.15,length(c));gl_FragColor=vec4(uCol,a*uOp*vA);
    #include <colorspace_fragment>
  }`});
const snow=new THREE.Points(snowG,snowM);snow.frustumCulled=false;snow.visible=false;scene.add(snow);

// ------------------------------------------------------------ sound: rain bed + thunder (only after a gesture created SND.ac; respects mute)
const AU={g:null,rainG:null,src:null};
function auEnsure(){const ac=SND&&SND.ac;if(!ac||AU.g||!SND.noise)return !!AU.g;
  AU.g=ac.createGain();AU.g.gain.value=0;AU.g.connect(ac.destination);
  const s=ac.createBufferSource();s.buffer=SND.noise;s.loop=true;const bp=ac.createBiquadFilter();bp.type='bandpass';bp.frequency.value=1500;bp.Q.value=.35;
  const hs=ac.createBiquadFilter();hs.type='highshelf';hs.frequency.value=4000;hs.gain.value=4;AU.rainG=ac.createGain();AU.rainG.gain.value=0;
  s.connect(bp);bp.connect(hs);hs.connect(AU.rainG);AU.rainG.connect(AU.g);s.start();AU.src=s;return true}
function thunder(delay,loud){const ac=SND&&SND.ac;if(!auEnsure()||!SND.on||document.hidden||ac.state!=='running')return;const t=ac.currentTime+delay;
  const s=ac.createBufferSource();s.buffer=SND.noise;s.loop=true;const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.setValueAtTime(380*loud+90,t);lp.frequency.exponentialRampToValueAtTime(70,t+3.5);
  const g=ac.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.55*loud,t+.08);g.gain.setValueAtTime(.4*loud,t+.5);g.gain.exponentialRampToValueAtTime(.0008,t+4.2);
  s.connect(lp);lp.connect(g);g.connect(AU.g);s.start(t);s.stop(t+4.4)}

// ------------------------------------------------------------ small control (top-right chip on the street)
const css=document.createElement('style');css.textContent=`#wxc{position:fixed;right:14px;top:12px;z-index:22;pointer-events:auto;font:11px/1.2 "Space Mono",monospace;color:#FFD400;text-align:right}
#wxc>button{background:#000b;border:1px solid #FFD40088;color:#FFD400;font:inherit;padding:5px 9px;cursor:pointer;letter-spacing:.06em;text-transform:uppercase}
#wxc>button:hover,#wxc>button:focus-visible{border-color:#FFD400;outline:none;box-shadow:0 0 10px #FFD40055}
#wxc .pan{display:none;margin-top:6px;background:#000e;border:1px solid #FFD400;padding:8px;text-align:left;max-width:260px}#wxc.open .pan{display:block}
#wxc .row{display:flex;flex-wrap:wrap;gap:4px;margin:3px 0 7px}#wxc .lab{color:#d9c77a;font-size:10px;letter-spacing:.18em}
#wxc .pan button{background:#000;border:1px solid #444;color:#ddd;font:inherit;font-size:10px;padding:3px 6px;cursor:pointer;text-transform:uppercase}
#wxc .pan button.on{border-color:#FFD400;color:#000;background:#FFD400}
#lobby.hide #wxc{display:none}`;document.head.appendChild(css);
const ui=document.createElement('div');ui.id='wxc';
ui.innerHTML=`<button type="button" aria-expanded="false" title="Time of day and weather outside the gallery"><span id="wxcT"></span></button><div class="pan" role="group" aria-label="Sky controls">
<div class="lab">TIME</div><div class="row" data-r="t">${['auto','dawn','day','dusk','night'].map(x=>`<button type="button" data-v="${x}">${x}</button>`).join('')}</div>
<div class="lab">WEATHER</div><div class="row" data-r="w">${['auto','clear','cloudy','rain','storm','fog','snow'].map(x=>`<button type="button" data-v="${x}">${x}</button>`).join('')}</div></div>`;
const lobbyEl=document.getElementById('lobby');(lobbyEl||document.body).appendChild(ui);
const TFIX={dawn:6.9,day:12.5,dusk:19.15,night:23};
const uiBtn=ui.querySelector('button');uiBtn.onclick=e=>{e.stopPropagation();const o=!ui.classList.contains('open');ui.classList.toggle('open',o);uiBtn.setAttribute('aria-expanded',String(o));uiSync()};
ui.addEventListener('pointerdown',e=>e.stopPropagation());
ui.querySelectorAll('.pan button').forEach(b=>b.onclick=e=>{e.stopPropagation();const r=b.parentNode.dataset.r,v=b.dataset.v;
  if(r==='t'){if(v==='auto')setHour(hourNow(),false);else setHour(TFIX[v],true);envT=0;renderer.shadowMap.needsUpdate=true}
  else{if(v==='auto'){W.pinned=false;W.next=60+rnd()*60}else{setWx(v,true);if(v==='rain'||v==='storm')W.wet=Math.max(W.wet,.6);if(v==='snow')W.snowAcc=Math.max(W.snowAcc,.6)}}
  uiSync()});
const fmtH=h=>{const hh=Math.floor(h),mm=Math.floor((h-hh)*60),ap=hh>=12?'PM':'AM';return `${((hh+11)%12)+1}:${String(mm).padStart(2,'0')} ${ap}`};
let uiT=0;
function uiSync(){const h=hourNow(),st=phaseName(h);document.getElementById('wxcT').textContent=`${st.ic} ${fmtH(h)} · ${WX[W.name].ic} ${WX[W.name].label}`;
  ui.querySelectorAll('[data-r="t"] button').forEach(b=>b.classList.toggle('on',b.dataset.v==='auto'?!clock.pinned:clock.pinned&&Math.abs(TFIX[b.dataset.v]-clock.h0)<.01));
  ui.querySelectorAll('[data-r="w"] button').forEach(b=>b.classList.toggle('on',b.dataset.v==='auto'?!W.pinned:W.pinned&&b.dataset.v===W.name))}
function uiPlace(){const t=document.querySelector('#lobby .mtitle');const portrait=t&&getComputedStyle(t).display!=='none';ui.style.top=portrait?(t.getBoundingClientRect().bottom+8)+'px':'12px';ui.style.right=portrait?'8px':'14px'}
addEventListener('resize',uiPlace);uiPlace();

// ------------------------------------------------------------ sun / moon / sky state
const SR=6.6,SS=19.0;
function sunDir(h,out){let a;if(h>=SR&&h<=SS)a=Math.PI*(h-SR)/(SS-SR);else{const n=(h<SR?h+24:h)-SS;a=Math.PI+Math.PI*n/(24-(SS-SR))}
  return out.set(-Math.cos(a)*.78,Math.sin(a)*.82,.62).normalize()}
function moonDir(h,out){const n=((h-SS+24)%24)/(24-(SS-SR)+2.5);const a=Math.PI*clamp(n,0,1);return out.set(-Math.cos(a)*.62-.12,Math.sin(a)*.55-.02,-1).normalize()}
function phaseName(h){const el=Math.asin(sunDir(h,new THREE.Vector3()).y)*57.3;const am=h<12;
  if(el<-7)return {n:'night',ic:'☾'};if(el<3)return am?{n:'dawn',ic:'◒'}:{n:'dusk',ic:'◑'};if(el<12&&!am)return {n:'golden',ic:'◓'};return {n:'day',ic:'☀'}}
// key colours by sun elevation (deg)
const SKYK=[[-90,0x02040b,0x070b1c,0x000000],[-12,0x03060f,0x0b1230,0x000000],[-6,0x0c1534,0x33284e,0x2a1020],[-1,0x1d2b5e,0xe0704a,0xa03a10],[3,0x33509a,0xffa060,0x8a4410],[10,0x3b6ec4,0xf3cfa4,0x30200a],[25,0x2e68cc,0xc5dcf2,0x000000],[90,0x2459c2,0xb4d2f0,0x000000]].map(r=>[r[0],C(r[1]),C(r[2]),C(r[3])]);
const tmpA=new THREE.Color(),tmpB=new THREE.Color(),tmpC=new THREE.Color();
function skyKey(el){let i=0;while(i<SKYK.length-2&&SKYK[i+1][0]<=el)i++;const a=SKYK[i],b=SKYK[i+1],u=clamp((el-a[0])/(b[0]-a[0]),0,1);
  return [tmpA.copy(a[1]).lerp(b[1],u),tmpB.copy(a[2]).lerp(b[2],u),tmpC.copy(a[3]).lerp(b[3],u)]}

// ------------------------------------------------------------ per-frame
const sDir=new THREE.Vector3(),mDir=new THREE.Vector3(),camP=new THREE.Vector3();
const greyDay=C(0x8c939c),greyNight=C(0x0b0d12),stormDay=C(0x4a5058),fogDay=C(0xb9bec4),fogNight=C(0x161a22),white=C(0xffffff),wetDark=C(0x000000);
const FL={on:0,t:0,next:6,seq:[]};let time=0,shT=0,perfA=0,perfN=0,lowSince=0,lastWet=-1,lastSnow=-1;
const stats={frames:0,quality:HI?'hi':'lo',rain:RAIN_N,snow:SNOW_N};
function setLow(){if(!HI)return;HI=false;stats.quality='lo';shadowsOn(false);for(const L of lamps){L.visible=false}rainG.setDrawRange(0,0);}
let lastTick=0;
function wxStep(dt){if(!W.pinned&&(W.next-=dt)<=0){setWx(pickWx(),false)}
  const tgt=WX[W.name],k=1-Math.exp(-dt/(RM?14:9));let ch=0;for(const q of WKEYS){const d=(tgt[q]-W.cur[q])*k;W.cur[q]+=d;ch+=Math.abs(d)}
  const cw=W.cur;W.wet=clamp(W.wet+(cw.rain>.15?dt/25:-dt/120),0,1);W.snowAcc=clamp(W.snowAcc+(cw.snow>.3?dt/80:-dt/200),0,1);
  if(ch>.004)W.v++;return ch}
// keep the weather moving (and the street audio quiet) while the visitor is inside a hall
setInterval(()=>{if(performance.now()-lastTick>900){wxStep(1);silence()}},1000);
function tick(dt){dt=Math.min(dt,.25);time+=dt;stats.frames++;
  // quality governor (outside only)
  if(!SHOT){perfA+=dt;perfN++;if(perfA>3){const avg=perfA/perfN;perfA=0;perfN=0;if(avg>1/40&&HI)setLow();stats.avg=+(1/avg).toFixed(1)}}
  const h=hourNow();sunDir(h,sDir);moonDir(h,mDir);const el=Math.asin(sDir.y)*57.2958,mel=Math.asin(mDir.y)*57.2958;
  lastTick=performance.now();const ch=wxStep(dt);const cw=W.cur;
  const dayK=sstep(-8,6,el),sunUp=sstep(-1.5,4,el),nightK=1-sstep(-9,2,el),dark=cw.dark;
  const lampK=clamp(sstep(6,-3,el)+dark*.55+cw.fog*.4,0,1);
  // sky
  const [top,hor,glow]=skyKey(el);
  const g1=dayK*(1-.25*dark);
  skyU.uTop.value.copy(top).lerp(tmpA.copy(greyDay).multiplyScalar(dayK*.55+.02).lerp(greyNight,1-dayK),dark*.9);
  skyU.uHor.value.copy(hor).lerp(tmpA.copy(greyDay).multiplyScalar(dayK*.9+.02).lerp(greyNight,1-dayK),dark*.85);
  skyU.uGlow.value.copy(glow).multiplyScalar(1-dark*.85);
  skyU.uSun.value.copy(sDir);skyU.uSunK.value=sunUp*(1-cw.cloud*.85);
  skyU.uSunCol.value.setRGB(1,mix(.55,.95,sstep(0,20,el)),mix(.3,.85,sstep(0,25,el)));
  skyU.uMoon.value.copy(mDir);skyU.uMoonK.value=sstep(-2,4,mel)*(1-dayK*.9)*(1-cw.cloud*.75);
  skyU.uStars.value=nightK*(1-cw.cloud*.9)*(1-cw.fog);
  skyU.uCloud.value=cw.cloud;skyU.uTime.value=time;skyU.uWind.value.set(.006+.012*cw.wind,.002+.004*cw.wind);
  skyU.uCloudCol.value.setRGB(mix(.03,1,dayK),mix(.035,.97,dayK),mix(.05,.95,dayK)).multiplyScalar(1-dark*.6).lerp(glow,.25*(1-dark));
  skyU.uCloudDark.value.copy(skyU.uCloudCol.value).multiplyScalar(.45-.15*dark);
  const fogC=tmpB.copy(fogNight).lerp(fogDay,dayK).multiplyScalar(1-dark*.35);
  skyU.uFog.value=cw.fog*.85;skyU.uFogCol.value.copy(fogC);
  // lightning
  let flash=0;
  if(cw.storm>.6&&!RM){if((FL.next-=dt)<=0){FL.next=4+rnd()*9;FL.t=0;FL.seq=[[0,.06,1],[.11,.05,.6],[.22,.09,.9]].slice(0,1+Math.floor(rnd()*3));makeBolt();thunder(.5+rnd()*2.2,.6+rnd()*.4);FL.on=1}
    if(FL.on){FL.t+=dt;for(const s of FL.seq){if(FL.t>=s[0]&&FL.t<s[0]+s[1])flash=Math.max(flash,s[2])}if(FL.t>.5)FL.on=0}}
  skyU.uFlash.value=flash*1.4;boltM.opacity=flash>0?.9*flash:0;bolt.visible=flash>0;
  dome.position.copy(camera.position);
  // fog / atmospheric perspective
  if(!scene.fog||!scene.fog.isFog)scene.fog=new THREE.Fog(0,60,190);
  scene.fog.color.copy(skyU.uHor.value).lerp(fogC,.5+cw.fog*.5);
  scene.fog.near=mix(mix(45,26,dayK),3,cw.fog);scene.fog.far=mix(mix(210,170,dayK),62,cw.fog)*(1-cw.rain*.25);
  // lights
  sun.position.copy(sun.target.position).addScaledVector(sDir,80);sun.intensity=3.1*sunUp*(1-.78*Math.max(dark,cw.cloud*.6))*(1-cw.fog*.5);
  sun.color.setRGB(1,mix(.62,.96,sstep(0,25,el)),mix(.38,.88,sstep(0,30,el)));
  moonL.position.copy(moonL.target.position).addScaledVector(mDir,80);moonL.intensity=.12*sstep(-2,6,mel)*(1-dayK)*(1-dark*.7)+flash*2.5;
  moonL.color.setRGB(.62+flash*.4,.72+flash*.3,1);
  hemi.color.copy(skyU.uTop.value).lerp(skyU.uHor.value,.5);hemi.groundColor.setRGB(.06,.055,.05).multiplyScalar(.4+dayK);
  hemi.intensity=mix(.22,1.05,dayK)*(1-dark*.35)+flash*1.2;
  scene.environmentIntensity=mix(.35,1,dayK)*(1-dark*.4);
  for(const L of lamps)L.intensity=lampK*(L.position.z>15?14:24);
  scM.emissiveIntensity=mix(.12,0,dayK)+lampK*.06;
  headM.emissiveIntensity=.15+lampK*3.2;haloM.opacity=lampK*.85*(1+cw.fog*.6);for(const s of halos){const z=3.2*(1+cw.fog*.8);s.scale.set(z,z,1)}
  // painted materials: self-light only at night (keeps the neon look after dark)
  for(const m of nightEmit)m.emissiveIntensity=m.userData.emitBase*mix(.05,1,lampK*.85+nightK*.15);
  for(const m of ownHint){if(m.userData.win)m.emissiveIntensity=mix(.55,1.15,lampK);if(m.userData.pool)m.emissiveIntensity=mix(.2,.75,lampK)}
  for(const m of cityMats)m.emissiveIntensity=mix(.04,1.05,clamp(lampK*1.1,0,1));
  for(const m of glows)m.color.copy(m.userData.fxBase).multiplyScalar(m.userData.beam?lampK*(1+cw.fog*.8):mix(.14,1,lampK));
  // wet + snow surfaces (quantised so we touch materials rarely)
  const wq2=Math.round(W.wet*40)/40,sq=Math.round(W.snowAcc*40)/40;
  if(wq2!==lastWet||sq!==lastSnow){lastWet=wq2;lastSnow=sq;
    for(const o of wetMats){o.m.roughness=o.r*(1-.72*wq2);}
    for(const o of snowMats){o.m.color.copy(o.c).lerp(white,sq*o.k)}
    for(const o of wetMats){if(sq<.01)o.m.color.copy(o.c).multiplyScalar(1-.3*wq2)}
    scM.opacity=sq*.95;scM.visible=sq>.01;pudM.opacity=wq2*.92*(1-sq);pudM.userData.twin.opacity=wq2*.85;W.v++}
  // particles
  camP.copy(camera.position);const rainK=cw.rain,snowK=cw.snow;
  rain.visible=rainK>.02;if(rain.visible){rainU.uTime.value=time;rainU.uOp.value=(.42+.4*rainK)*(.75+.25*dayK)+flash*.4;rainU.uCam.value.copy(camP);rainU.uWind.value.set(-2*cw.wind,1.2*cw.wind);
    const n=RAIN_N;rainG.setDrawRange(0,2*Math.floor(n*clamp(rainK,0,1)));rainU.uCol.value.setRGB(.7+.15*dayK,.74+.15*dayK,.82+.12*dayK)}
  snow.visible=snowK>.02;if(snow.visible){snowU.uTime.value=time*(RM?.6:1);snowU.uOp.value=.9*snowK;snowU.uCam.value.copy(camP);snowU.uWind.value.set(-.6*cw.wind,.3*cw.wind);snowU.uPx.value=renderer.getPixelRatio()*(innerHeight/800);
    snowG.setDrawRange(0,Math.floor(SNOW_N*clamp(snowK,0,1)))}
  // audio bed
  if(auEnsure()){const ac=SND.ac,on=SND.on&&!document.hidden&&ac.state==='running';AU.g.gain.setTargetAtTime(on?1:0,ac.currentTime,.3);AU.rainG.gain.setTargetAtTime(on?(rainK*.045+cw.storm*.02):0,ac.currentTime,.6)}
  // env map + shadow refresh (cheap cadence)
  if((envT-=dt)<=0||ch>.08){envT=HI?5:12;updateEnv()}
  if(sun.castShadow&&(shT-=dt)<=0){shT=.35;renderer.shadowMap.needsUpdate=true}
  // tone mapping for the street
  truck.update(dt);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=mix(1.28,.92,dayK)*(1+dark*.12);
  if((uiT-=dt)<=0){uiT=1;uiSync()}
}
function silence(){if(AU.g&&SND.ac)AU.g.gain.setTargetAtTime(0,SND.ac.currentTime,.2)}
// a hint for the inside skylights: clouds / rain / snow drawn over the painted sky, plus a dimmer
window.__ttWx={get v(){return W.v+(W.name.length*1000)},get dark(){return W.cur.dark},draw(g,w,h){const c=W.cur;
  if(c.cloud>.3){g.fillStyle=`rgba(${c.dark>.5?'70,76,86':'200,205,212'},${clamp((c.cloud-.3)*.9,0,.7)})`;g.fillRect(0,0,w,h)}
  if(c.fog>.3){g.fillStyle=`rgba(190,196,204,${(c.fog-.3)*.6})`;g.fillRect(0,0,w,h)}
  let s=3;const r=()=>{s=(s*16807)%2147483647;return s/2147483647};
  if(c.rain>.1){g.strokeStyle=`rgba(200,215,235,${.25+.35*c.rain})`;g.lineWidth=1;g.beginPath();for(let i=0;i<120*c.rain;i++){const x=r()*w,y=r()*h;g.moveTo(x,y);g.lineTo(x-2,y+9)}g.stroke();
    g.fillStyle='rgba(220,230,255,.35)';for(let i=0;i<60*c.rain;i++){g.beginPath();g.arc(r()*w,r()*h,1+r()*1.6,0,7);g.fill()}}
  if(c.snow>.1){g.fillStyle=`rgba(255,255,255,${.5+.4*c.snow})`;for(let i=0;i<110*c.snow;i++){g.beginPath();g.arc(r()*w,r()*h,.8+r()*1.6,0,7);g.fill()}}}};
// ------------------------------------------------------------ AG-26: Tesla Cybertruck drive-by on the street in front of the plaza (Coty, Dec 22)
// AG-41: Cybertruck silhouette corrected (long flat windshield from the nose up to a peak behind the cabin, sail/tonneau sloping down to the tail),
// wheels read inside the trapezoid arches (charcoal tires + tread blocks, so rotation is visible), wheels roll the right way on both passes and keep
// rolling through slow frames, gentle ease in/out while off-screen, small suspension bob that never dips below the road.
// Low-poly faceted stainless wedge (~5.7 m long, hero-scaled 1.3x), near lane (gallery side of the yellow centre dashes), alternating directions.
const truck=(()=>{const S=1.3,LANE_Z=26.7,ROAD_Y=.012,SPEED=11,X0=64,PASS=2*X0/SPEED,GAP=5.5,FIRST_AT=0.6;
const grp=new THREE.Group();grp.name='cybertruck';grp.scale.setScalar(S);scene.add(grp);
const steel=new THREE.MeshStandardMaterial({color:0xc3cbd3,metalness:.86,roughness:.28,flatShading:true,envMapIntensity:1.35,emissive:0x9aa4ae,emissiveIntensity:.42});
const steelDk=new THREE.MeshStandardMaterial({color:0x8d969f,metalness:.85,roughness:.34,flatShading:true,emissive:0x6d767f,emissiveIntensity:.4});
const clad=new THREE.MeshStandardMaterial({color:0x141518,metalness:.25,roughness:.78,flatShading:true});
const glass=new THREE.MeshStandardMaterial({color:0x070a0f,metalness:.6,roughness:.08,envMapIntensity:1.6});
const tireM=new THREE.MeshStandardMaterial({color:0x3e4248,roughness:.88,metalness:.0,emissive:0x2e3237,emissiveIntensity:.6});
const treadM=new THREE.MeshStandardMaterial({color:0x6a7078,roughness:.9,metalness:.0,emissive:0x4c5158,emissiveIntensity:.55});
const rimM=new THREE.MeshStandardMaterial({color:0x23262a,metalness:.8,roughness:.38,flatShading:true,emissive:0x30343a,emissiveIntensity:.5});
const hubM=new THREE.MeshStandardMaterial({color:0xa9b1b9,metalness:.9,roughness:.3,flatShading:true,emissive:0x8a939b,emissiveIntensity:.45});
const white=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,fog:false});
const red=new THREE.MeshBasicMaterial({color:0xff2a2a,toneMapped:false,fog:false});
const plateM=new THREE.MeshBasicMaterial({color:0xFFD400,fog:false});
const addG=(w,h,c,op)=>{const m=new THREE.SpriteMaterial({map:glowT,color:c,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});return m};
// body: side profile extruded across the width, front = +x.
// Cybertruck: short blunt nose, one long flat windshield rising back to the peak (behind the cabin centre), then the sail panels / tonneau slope down to the tail.
const W=.5*2.03, prof=[[-2.84,.40],[-2.84,1.14],[-.55,1.80],[2.50,.98],[2.84,.86],[2.84,.42]];
const shp=new THREE.Shape();prof.forEach((p,i)=>i?shp.lineTo(p[0],p[1]):shp.moveTo(p[0],p[1]));shp.closePath();
const bodyG=new THREE.ExtrudeGeometry(shp,{depth:2*W,bevelEnabled:false,steps:1});bodyG.translate(0,0,-W);
const body=new THREE.Mesh(bodyG,steel);body.castShadow=HI;grp.add(body);
const box=(w,h,d,m,x,y,z,ry=0)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.rotation.y=ry;grp.add(o);return o};
// dark lower cladding: rocker band along the bottom + front & rear bumpers
box(5.66,.24,2.06,clad,-.0,.45,0);
box(.16,.40,2.06,clad,2.80,.56,0);box(.16,.36,2.06,clad,-2.80,.55,0);
// trapezoidal wheel-arch frames (dark) on both flanks, wheels set inside; front axle ahead of centre, rear axle a bit further back (Cybertruck overhangs)
const AX=[1.86,-1.74],WR=.43,WW=.36,WZ=W-.02;
const archS=new THREE.Shape();archS.moveTo(-.72,.40);archS.lineTo(-.50,.86);archS.lineTo(.50,.86);archS.lineTo(.72,.40);archS.closePath();
const archH=new THREE.Path();archH.moveTo(-.60,.40);archH.lineTo(-.42,.76);archH.lineTo(.42,.76);archH.lineTo(.60,.40);archH.closePath();archS.holes.push(archH);
const archG=new THREE.ExtrudeGeometry(archS,{depth:.035,bevelEnabled:false});
for(const ax of AX)for(const s of [-1,1]){const a=new THREE.Mesh(archG,clad);a.position.set(ax,0,s>0?W-.005:-W-.03);grp.add(a)}
// roof line helper: height of the top edge at x
const PK=-.55,roofY=x=>x<PK?1.14+(1.80-1.14)*(x+2.84)/(PK+2.84):1.80-(1.80-.98)*(x-PK)/(2.50-PK);
// dark belt-line trim under the glass
for(const s of [-1,1])box(4.3,.035,.012,clad,-.25,1.20,s*(W+.006));
// glass: side windows are the long triangle under the windshield slope + sail slope; door shut line splits them
const sideS=new THREE.Shape();sideS.moveTo(-2.05,1.25);sideS.lineTo(-2.05,roofY(-2.05)-.07);sideS.lineTo(PK,roofY(PK)-.07);sideS.lineTo(2.02,roofY(2.02)-.07);sideS.lineTo(2.02,1.25);sideS.closePath();
const sideG=new THREE.ShapeGeometry(sideS);
for(const s of [-1,1]){const g=new THREE.Mesh(sideG,glass);g.position.set(0,0,s*(W+.004));if(s<0)g.rotation.y=Math.PI;grp.add(g);
  const bp=new THREE.Mesh(new THREE.BoxGeometry(.06,.46,.012),steelDk);bp.position.set(-.35,1.46,s*(W+.01));grp.add(bp)}
// flat panel laid on a roof slope from (xa,ya) to (xb,yb), pushed out by e along the slope normal
const slopePanel=(xa,ya,xb,yb,wid,m,e)=>{const L=Math.hypot(xb-xa,yb-ya),ang=Math.atan2(yb-ya,xb-xa);
  const o=new THREE.Mesh(new THREE.BoxGeometry(L,.016,wid),m);o.rotation.z=ang; // thin slab lying along the slope, spanning the width
  o.position.set((xa+xb)/2-Math.sin(ang)*e,(ya+yb)/2+Math.cos(ang)*e,0);grp.add(o);return o};
// windshield: one flat dark plane covering most of the long front slope
slopePanel(-.30,roofY(-.30),2.36,roofY(2.36),2*W-.10,glass,.012);
// rear cabin glass at the top of the sail slope, just behind the peak
slopePanel(-1.35,roofY(-1.35),-.72,roofY(-.72),2*W-.30,glass,.012);
// signature full-width light bars: crisp white front LED bar at the top of the nose, glowing red rear bar across the tail
box(.035,.075,1.94,white,2.852,.80,0);box(.035,.07,1.94,red,-2.852,1.02,0);
// light bars wrap onto the front/rear corners of both flanks so they read from the side-on gallery camera
for(const s of [-1,1]){box(.50,.06,.014,white,2.58,.80,s*(W+.008));box(.46,.055,.014,red,-2.60,1.02,s*(W+.008))}
const fGlow=new THREE.Sprite(addG(0xdfefff,.55));fGlow.position.set(2.95,.80,0);fGlow.scale.set(2.6,.7,1);grp.add(fGlow);
const rGlow=new THREE.Sprite(addG(0xff2020,.6));rGlow.position.set(-2.95,1.02,0);rGlow.scale.set(2.6,.6,1);grp.add(rGlow);
// headlight pool on the road ahead (additive, flat) + faint red spill behind
const poolT=glowT;
const pool=(c,op,x,w,d)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({map:poolT,color:c,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));m.rotation.x=-Math.PI/2;m.position.set(x,.03,0);grp.add(m);return m};
pool(0xdfe8ff,.34,6.2,7.5,3.2);pool(0xff2020,.22,-4.2,3.2,2.6);
// tasteful Therapy Toaster touch: faint yellow underglow + small yellow plates
const under=new THREE.Mesh(new THREE.PlaneGeometry(6.2,3.0),new THREE.MeshBasicMaterial({map:poolT,color:0xFFD400,transparent:true,opacity:.20,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));under.rotation.x=-Math.PI/2;under.position.set(0,.022,0);grp.add(under);
box(.02,.16,.40,plateM,2.895,.60,0);box(.02,.16,.40,plateM,-2.895,.66,0);
// wheels: chunky off-road tires with tread blocks (so the rolling is visible) + angular aero hubcaps, spin with signed distance
const wheels=[],spin=[];
const tireG=new THREE.CylinderGeometry(WR*.96,WR*.96,WW,20);tireG.rotateX(Math.PI/2);
const rimG=new THREE.CylinderGeometry(WR*.66,WR*.66,WW+.02,7);rimG.rotateX(Math.PI/2);
const capG=new THREE.CylinderGeometry(WR*.30,WR*.30,WW+.05,7);capG.rotateX(Math.PI/2);
const lugG=new THREE.BoxGeometry(.11,.035,WW+.012);
for(const ax of AX)for(const s of [-1,1]){const piv=new THREE.Group();piv.position.set(ax,WR,s*WZ);grp.add(piv);
  const sp=new THREE.Group();piv.add(sp);spin.push(sp);
  sp.add(new THREE.Mesh(tireG,tireM));sp.add(new THREE.Mesh(rimG,rimM));sp.add(new THREE.Mesh(capG,hubM));
  for(let k=0;k<10;k++){const a=k*Math.PI*2/10;const t=new THREE.Mesh(lugG,treadM);t.position.set(Math.cos(a)*WR*.80,Math.sin(a)*WR*.80,0);t.rotation.z=a+Math.PI/2;sp.add(t)} // shallow tread marks on the sidewall, inside the tire edge, so rolling is visible
  for(let k=0;k<6;k++){const t=new THREE.Mesh(new THREE.BoxGeometry(WR*.62,.035,.012),rimM);const a=k*Math.PI/3;t.position.set(Math.cos(a)*WR*.36,Math.sin(a)*WR*.36,s*(WW/2+.012));t.rotation.z=a;sp.add(t)} // subtle angular aero-cap grooves on the outer face
  wheels.push(piv)}
// ground contact shadow blob
const shM=new THREE.Mesh(new THREE.PlaneGeometry(6.4,2.9),new THREE.MeshBasicMaterial({map:poolT,color:0x000000,transparent:true,opacity:.55,depthWrite:false}));shM.rotation.x=-Math.PI/2;shM.position.set(0,.016,0);grp.add(shM);
grp.position.set(-X0,ROAD_Y,LANE_Z);
let T0=null,T=0; // first pass: truck reaches the left screen edge ~FIRST_AT seconds after load (then crosses the front)
const CYC=PASS+GAP;let dir=1,dist=0,lastX=-X0;
// distance along the pass at time tc: ease in from rest over the first TE s and ease out over the last TE s (both happen off-screen), cruise at SPEED between
const TE=1.0,D=2*X0,VE=D/(PASS-TE);
function travel(tc){if(tc<=0)return 0;if(tc>=PASS)return D;
  if(tc<TE){const u=tc/TE;return .5*VE*TE*u*u}
  if(tc<=PASS-TE)return .5*VE*TE+VE*(tc-TE);
  const u=(PASS-tc)/TE;return D-.5*VE*TE*u*u}
window.__truck=()=>({x:+grp.position.x.toFixed(2),y:+grp.position.y.toFixed(3),z:grp.position.z,dir,visible:grp.visible,T:+T.toFixed(2),spin:+spin[0].rotation.z.toFixed(2)});
return {update(dt){const now=performance.now()/1000;if(T0===null)T0=now+(X0-34)/SPEED+FIRST_AT;T=now-T0;const cyc=Math.floor(T/CYC),tc=T-cyc*CYC;dir=(((cyc%2)+2)%2===0)?1:-1;
  if(tc>PASS){grp.visible=false;lastX=dir>0?X0:-X0;return}
  grp.visible=true;const x=-X0+travel(tc);grp.position.x=dir>0?x:-x;grp.position.z=LANE_Z;
  grp.position.y=ROAD_Y+(RM?0:.011*(1+Math.sin(now*8.2))+.004*(1+Math.sin(now*13.1)));
  grp.rotation.y=dir>0?0:Math.PI;
  const dx=grp.position.x-lastX;lastX=grp.position.x;if(Math.abs(dx)<30){const da=dx/(WR*S);for(const s of spin)s.rotation.z-=da}
}}})();
updateEnv();uiSync();
window.__extfx={dbg:{sun,moonL,hemi,lamps,scene,renderer},strike:()=>{FL.next=0},stats:()=>Object.assign({},stats,{hour:+hourNow().toFixed(2),weather:W.name,cur:Object.fromEntries(Object.entries(W.cur).map(([k,v])=>[k,+v.toFixed(2)])),wet:+W.wet.toFixed(2),snowAcc:+W.snowAcc.toFixed(2),calls:renderer.info.render.calls,tris:renderer.info.render.triangles}),setHour,setWx,W,clock};
return {tick,silence,hourNow};
}
