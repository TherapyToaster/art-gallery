// Toaster Tag Wall (lobby): a shared, live graffiti wall. Visitors spray a tag, it is saved by the tt-tagwall API
// (Vercel function + Vercel Blob) and shows up for everyone within a few seconds. Newest 200 stay up; older ones fade and rotate off.
// Self-contained: adds a card to the lobby door bar (#doors), a full-screen wall view and a spray-paint editor. No personal data.
(function(){
'use strict';
var qs=new URLSearchParams(location.search);
var API=(qs.get('tagapi')||'https://tt-tagwall.vercel.app').replace(/\/$/,'');
var POLL_MS=4000,IDLE_MS=10*60*1000,KEEP=200;
var Y='#FFD400';
var COLORS=['#FFD400','#ff2bd6','#19f2f2','#ffffff','#ff3b30','#39ff14','#7b5cff','#111111'];
var S={tags:[],ids:{},open:false,draw:false,lastAct:Date.now(),timer:0,fresh:{},n:0,err:0};
function $(s,r){return (r||document).querySelector(s)}
function el(t,c,h){var e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e}
var css='\
#lobby .tagw{position:relative;border:2px solid #FFD400;background:#000c;color:#fff;text-align:left;padding:8px 10px 9px;cursor:pointer;font-family:inherit;min-height:60px;display:flex;flex-direction:column;gap:3px;overflow:hidden;min-width:0;pointer-events:auto;transition:transform .12s,box-shadow .12s;--dc:#FFD400}\
#lobby .tagw:hover,#lobby .tagw:focus{transform:translateY(-3px);box-shadow:0 0 0 1px #000,0 0 22px #FFD400;outline:none}\
#lobby .tagw .chain{font-size:10px;letter-spacing:.22em;color:#FFD400;text-transform:uppercase;display:flex;align-items:center;gap:6px}\
#lobby .tagw .live{display:inline-block;width:7px;height:7px;border-radius:50%;background:#ff2a4d;box-shadow:0 0 8px #ff2a4d;animation:twBlink 1.4s infinite}\
#lobby .tagw h2{font-family:Anton,Impact,sans-serif;font-size:clamp(14px,1.8vw,19px);margin:0;color:#FFD400;text-transform:uppercase;line-height:1.02;font-weight:400}\
#lobby .tagw .go{position:absolute;right:8px;top:8px;background:#FFD400;color:#000;font-weight:700;padding:2px 7px;font-size:10px;letter-spacing:.12em}\
#lobby .tagw .strip{display:flex;gap:2px;height:30px;margin-top:2px;background:#1b1716 repeating-linear-gradient(0deg,#0000 0 9px,#000a 9px 10px);border:1px solid #333;overflow:hidden}\
#lobby .tagw .strip img{height:100%;width:auto;flex:0 0 auto}\
#lobby .tagw .strip .em{font-size:10px;color:#aaa;align-self:center;padding:0 6px;white-space:nowrap}\
#lobby .tagw.pulse{animation:twPulse 1.2s 2}\
@keyframes twBlink{50%{opacity:.25}}@keyframes twPulse{40%{box-shadow:0 0 0 2px #ff2bd6,0 0 28px #ff2bd6}}\
@media(max-width:600px){#lobby .tagw{grid-column:1/-1;flex-direction:row;align-items:center;min-height:0;padding:6px 8px;gap:8px}#lobby .tagw .tx{flex:0 0 auto;display:flex;flex-direction:column;gap:1px}#lobby .tagw .chain{font-size:8px;letter-spacing:.1em}#lobby .tagw h2{font-size:14px}#lobby .tagw .strip{flex:1 1 auto;height:30px;margin:0;min-width:0}#lobby .tagw .go{position:static;flex:0 0 auto;font-size:10px;padding:4px 6px;order:3}}\
#twv{position:fixed;inset:0;z-index:90;background:#000;display:none;flex-direction:column;color:#fff;font-family:"Space Mono",ui-monospace,monospace;touch-action:pan-y;padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0)}\
#twv.on{display:flex}\
#twv .bar{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:3px solid #FFD400;background:#000;flex:0 0 auto;flex-wrap:wrap}\
#twv .bar h3{margin:0;font-family:Anton,Impact,sans-serif;font-weight:400;font-size:clamp(22px,3.2vw,34px);color:#FFD400;text-transform:uppercase;letter-spacing:.01em;text-shadow:2px 0 #ff2bd6,-2px 0 #19f2f2;line-height:1}\
#twv .meta{font-size:11px;color:#bbb;letter-spacing:.05em;display:flex;align-items:center;gap:6px}\
#twv .meta .live{width:8px;height:8px;border-radius:50%;background:#ff2a4d;box-shadow:0 0 8px #ff2a4d;animation:twBlink 1.4s infinite}\
#twv .sp{flex:1}\
#twv button{font:700 12px "Space Mono",monospace;letter-spacing:.06em;text-transform:uppercase;border:2px solid #FFD400;background:#000;color:#FFD400;padding:8px 12px;cursor:pointer}\
#twv button.pri{background:#FFD400;color:#000}\
#twv button:disabled{opacity:.45;cursor:default}\
#twv .wall{flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background-color:#2b2321;background-image:linear-gradient(#0000 0 93%,#0009 93%),linear-gradient(90deg,#0000 0 96%,#0008 96%),radial-gradient(circle at 30% 20%,#ffffff08,#0000 60%);background-size:100% 34px,68px 34px,100% 100%;position:relative}\
#twv .wall .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:4px 0;padding:22px 26px 60px}\
#twv .wall .t{position:relative;aspect-ratio:2/1;transition:opacity 1.2s,filter 1.2s}\
#twv .wall .t img{width:100%;height:100%;margin:0;object-fit:contain;display:block;filter:drop-shadow(1px 2px 0 #0008)}\
#twv .wall .t.new img{animation:twSpray 1.3s ease-out}\
#twv .wall .t.new::after{content:"NEW";position:absolute;right:4px;top:2px;font-size:9px;font-weight:700;background:#ff2bd6;color:#000;padding:1px 4px;letter-spacing:.1em}\
@keyframes twSpray{0%{opacity:0;transform:scale(1.25);filter:blur(6px)}60%{opacity:1;filter:blur(0)}100%{transform:scale(1)}}\
#twv .empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:#FFD400;font:400 clamp(22px,4vw,40px) Anton,Impact,sans-serif;text-transform:uppercase;opacity:.75;padding:20px;pointer-events:none}\
#twv .fine{font-size:10px;color:#999;padding:6px 14px;border-top:1px solid #222;background:#000;flex:0 0 auto}\
@media(max-width:600px){#twv .bar{padding:8px 10px;gap:6px}#twv .wall .grid{grid-template-columns:repeat(2,minmax(0,1fr));padding:14px 6px 50px}#twv button{padding:7px 9px;font-size:11px}}\
#twd{position:fixed;inset:0;z-index:95;background:#000e;display:none;align-items:center;justify-content:center;font-family:"Space Mono",ui-monospace,monospace;color:#fff}\
#twd.on{display:flex}\
#twd .box{width:min(860px,100vw);max-height:100dvh;overflow:auto;background:#000;border:3px solid #FFD400;box-shadow:0 0 0 2px #000,0 0 40px #ffd40055;padding:12px;display:flex;flex-direction:column;gap:9px}\
#twd h4{margin:0;font:400 24px Anton,Impact,sans-serif;color:#FFD400;text-transform:uppercase;display:flex;justify-content:space-between;align-items:center}\
#twd .cw{position:relative;width:100%;aspect-ratio:2/1;background-color:#2b2321;background-image:linear-gradient(#0000 0 90%,#0009 90%),linear-gradient(90deg,#0000 0 95%,#0008 95%);background-size:100% 40px,80px 40px;border:1px solid #444;touch-action:none}\
#twd canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}\
#twd .hint{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#ffd40088;font:400 clamp(20px,5vw,38px) Anton,Impact,sans-serif;text-transform:uppercase;pointer-events:none;text-align:center}\
#twd .row{display:flex;flex-wrap:wrap;gap:7px;align-items:center}\
#twd button{font:700 12px "Space Mono",monospace;letter-spacing:.05em;text-transform:uppercase;border:2px solid #FFD400;background:#000;color:#FFD400;padding:8px 11px;cursor:pointer;min-height:38px}\
#twd button.on{background:#FFD400;color:#000}\
#twd button.pri{background:#FFD400;color:#000;font-size:13px;padding:9px 16px}\
#twd button:disabled{opacity:.45}\
#twd .sw{width:34px;height:34px;min-height:34px;padding:0;border:2px solid #555;border-radius:50%}\
#twd .sw.on{border:3px solid #fff;box-shadow:0 0 0 2px #FFD400}\
#twd label{font-size:11px;color:#ccc;display:flex;align-items:center;gap:6px}\
#twd input[type=range]{accent-color:#FFD400;width:120px}\
#twd .msg{font-size:12px;color:#FFD400;min-height:16px}\
#twd .msg.bad{color:#ff5a6e}\
#twd .fine{font-size:10px;color:#999}\
@media(max-width:600px){#twd .box{border-width:2px;padding:10px 8px;gap:8px}#twd .sw{width:30px;height:30px;min-height:30px}#twd button{padding:7px 9px;font-size:11px;min-height:36px}#twd input[type=range]{width:96px}}\
';
function stopAll(root){['pointerdown','pointermove','pointerup','mousedown','mouseup','touchstart','touchmove','touchend','wheel','click','contextmenu'].forEach(function(t){root.addEventListener(t,function(e){e.stopPropagation()},{passive:true})})}
// ------------------------------------------------------------------ data
function fetchTags(){return fetch(API+'/api/tags',{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(j){S.err=0;merge(j.tags||[],false)}).catch(function(){S.err++;setLive()})}
function merge(list,mine){var added=[];list.forEach(function(t){if(!S.ids[t.id]){S.ids[t.id]=t;added.push(t)}});
  var keep={};list.forEach(function(t){keep[t.id]=1});
  // tags removed by moderation or rotated off disappear on the next poll
  if(!mine){S.tags=S.tags.filter(function(t){if(keep[t.id]||S.fresh[t.id]>Date.now()-20000)return true;delete S.ids[t.id];return false})}
  if(added.length){var first=!S.loaded;S.tags=added.concat(S.tags).sort(function(a,b){return b.t-a.t}).slice(0,KEEP);if(!first){added.forEach(function(t){S.fresh[t.id]=Date.now()});pulse()}}
  S.loaded=true;render()}
function pulse(){var c=$('#lobby .tagw');if(c){c.classList.remove('pulse');void c.offsetWidth;c.classList.add('pulse')}}
function lobbyVisible(){var L=document.getElementById('lobby');if(!L||L.classList.contains('hide'))return false;var cs=getComputedStyle(L);return cs.display!=='none'&&cs.visibility!=='hidden'&&+cs.opacity>0.05}
function tick(){if(document.hidden)return;var idle=Date.now()-S.lastAct>IDLE_MS;var in3d=!!(window.__ttTagWall3D&&window.__ttTagWall3D.active());if(!S.open&&!lobbyVisible()&&!in3d)return;S.k=(S.k||0)+1;if(idle&&S.k%8)return;if(!S.open&&S.k%2)return;fetchTags()}
['pointerdown','keydown','touchstart','wheel'].forEach(function(t){addEventListener(t,function(){S.lastAct=Date.now()},{passive:true,capture:true})});
document.addEventListener('visibilitychange',function(){if(!document.hidden&&(S.open||lobbyVisible()))fetchTags()});
// ------------------------------------------------------------------ lobby card
function card(){var d=document.getElementById('doors');if(!d||!d.querySelector('.door'))return false;if($('#lobby .tagw'))return true; // wait until the gallery has built its doors
  var b=el('button','tagw','<span class="go">SPRAY ▶</span><span class="tx"><span class="chain"><i class="live"></i>Live · hangs in the atrium</span><h2>The Tag Wall</h2></span><span class="strip"><span class="em">Loading tags…</span></span>');
  b.setAttribute('aria-label','Open the live tag wall and spray your own tag');
  b.addEventListener('click',function(e){e.stopPropagation();openWall(false)});
  b.addEventListener('pointerdown',function(e){e.stopPropagation()});
  d.appendChild(b);return true}
function renderStrip(){var s=$('#lobby .tagw .strip');if(!s)return;var n=innerWidth<=600?5:6;var top=S.tags.slice(0,n);
  if(!top.length){s.innerHTML='<span class="em">'+(S.loaded?(innerWidth<=600?'Blank wall · tag it first':'Blank wall · be the first to tag it'):S.err?'Wall offline · try again soon':'Loading tags…')+'</span>';return}
  s.innerHTML=top.map(function(t){return '<img alt="" loading="lazy" decoding="async" src="'+t.url+'">'}).join('')}
function setLive(){var m=$('#twv .meta span');if(m)m.textContent=S.err>1?'reconnecting…':'LIVE · '+S.tags.length+' tag'+(S.tags.length===1?'':'s')+' · newest '+KEEP+' stay up'}
// ------------------------------------------------------------------ wall view
var V=null;
function buildWall(){if(V)return V;V=el('div','',null);V.id='twv';V.setAttribute('role','dialog');V.setAttribute('aria-label','The Tag Wall');
  V.innerHTML='<div class="bar"><h3>The Tag Wall</h3><div class="meta"><i class="live"></i><span>LIVE</span></div><div class="sp"></div><button class="pri" data-a="spray">🎨 Spray a tag</button><button data-a="close" aria-label="Close the tag wall">✕ Close</button></div><div class="wall"><div class="grid"></div></div><div class="fine">Tags are public and anonymous. New tags from anyone show up live. Keep it clean: Mr. Toasty buffs anything nasty. Older tags fade and get painted over. The wall also hangs live inside the gallery: Lobby Atrium, north wall, right of the Glitch Chamber arch.</div>';
  document.body.appendChild(V);stopAll(V);
  V.addEventListener('click',function(e){var a=e.target.closest('button');if(!a)return;if(a.dataset.a==='close')closeWall();else if(a.dataset.a==='spray')openDraw()});
  return V}
function renderWall(){if(!V)return;var g=$('.grid',V),w=$('.wall',V);var have={};Array.prototype.forEach.call(g.children,function(c){have[c.dataset.id]=c});
  var now=Date.now();var frag=[];
  S.tags.forEach(function(t,i){var c=have[t.id];if(!c){c=el('div','t');c.dataset.id=t.id;var im=new Image();im.alt='';im.decoding='async';im.src=t.url;c.appendChild(im)}delete have[t.id];
    var op=Math.max(.32,1-i*.0034);c.style.opacity=op.toFixed(2);c.style.filter=i>40?'saturate('+Math.max(.35,1-(i-40)*.004).toFixed(2)+')':'';
    c.style.transform='rotate('+(t.r||0)+'deg)';c.classList.toggle('new',!!(S.fresh[t.id]&&now-S.fresh[t.id]<15000));frag.push(c)});
  Object.keys(have).forEach(function(k){have[k].remove()});
  frag.forEach(function(c,i){if(g.children[i]!==c)g.insertBefore(c,g.children[i]||null)});
  var em=$('.empty',V);if(!S.tags.length){if(!em){em=el('div','empty',S.loaded?'Blank wall.<br>Be the first to tag it.':'Loading…');w.appendChild(em)}else em.innerHTML=S.loaded?'Blank wall.<br>Be the first to tag it.':'Loading…'}else if(em)em.remove();setLive()}
function render(){renderStrip();renderWall();try{window.dispatchEvent(new CustomEvent('tt:tags',{detail:S.tags}))}catch(_){}}
function onKey(e){if(!S.open)return;if(e.target&&/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;if(e.code==='Escape'){if(S.draw)closeDraw();else closeWall()}
  if(S.draw&&(e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){undo();e.preventDefault()}e.stopImmediatePropagation()}
function openWall(draw){buildWall();V.classList.add('on');S.open=true;S.lastAct=Date.now();renderWall();fetchTags();if(draw)openDraw()}
function closeWall(){closeDraw();if(V)V.classList.remove('on');S.open=false}
addEventListener('keydown',onKey,true);addEventListener('keyup',function(e){if(S.open)e.stopImmediatePropagation()},true);
// ------------------------------------------------------------------ spray editor
var D=null,cv,cx,tool='spray',color=Y,size=14,hist=[],drawing=false,lx=0,ly=0,dirty=false,busy=false;
var CW=640,CH=320;
function buildDraw(){if(D)return D;D=el('div','',null);D.id='twd';D.setAttribute('role','dialog');D.setAttribute('aria-label','Spray a tag');
  D.innerHTML='<div class="box"><h4><span>Spray your tag</span><button data-a="x" aria-label="Close">✕</button></h4>'+
  '<div class="cw"><canvas width="'+CW+'" height="'+CH+'"></canvas><div class="hint">Draw your tag here</div></div>'+
  '<div class="row" data-r="col">'+COLORS.map(function(c,i){return '<button class="sw'+(i?'':' on')+'" data-c="'+c+'" style="background:'+c+'" aria-label="Color '+c+'"></button>'}).join('')+'</div>'+
  '<div class="row"><button data-t="spray" class="on">Spray</button><button data-t="marker">Marker</button><button data-t="drip">Drippy</button><label>Size <input type="range" min="4" max="40" value="14" aria-label="Brush size"></label></div>'+
  '<div class="row"><button data-a="undo">↶ Undo</button><button data-a="clear">Wipe</button><span style="flex:1"></span><button class="pri" data-a="post" disabled>Post tag ▶</button></div>'+
  '<div class="msg"></div><div class="fine">Anonymous: only the picture is saved. 1 tag every 30 seconds. Newest '+KEEP+' tags stay on the wall.</div></div>';
  document.body.appendChild(D);stopAll(D);
  cv=$('canvas',D);cx=cv.getContext('2d');
  D.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
    if(b.dataset.c){color=b.dataset.c;D.querySelectorAll('.sw').forEach(function(x){x.classList.toggle('on',x===b)})}
    else if(b.dataset.t){tool=b.dataset.t;D.querySelectorAll('[data-t]').forEach(function(x){x.classList.toggle('on',x===b)})}
    else if(b.dataset.a==='undo')undo();else if(b.dataset.a==='clear'){snap();cx.clearRect(0,0,CW,CH);upd()}
    else if(b.dataset.a==='post')post();else if(b.dataset.a==='x')closeDraw()});
  D.addEventListener('pointerdown',function(e){if(e.target===D)closeDraw()});
  $('input[type=range]',D).addEventListener('input',function(e){size=+e.target.value});
  cv.addEventListener('pointerdown',function(e){e.preventDefault();try{cv.setPointerCapture(e.pointerId)}catch(_){}snap();drawing=true;var p=pt(e);lx=p.x;ly=p.y;stroke(p.x,p.y,p.x,p.y);$('.hint',D).style.display='none'});
  cv.addEventListener('pointermove',function(e){if(!drawing)return;e.preventDefault();var evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];if(!evs.length)evs=[e];evs.forEach(function(q){var p=pt(q);stroke(lx,ly,p.x,p.y);lx=p.x;ly=p.y})});
  var end=function(){if(drawing){drawing=false;upd()}};cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('lostpointercapture',end);
  return D}
function pt(e){var r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*CW/r.width,y:(e.clientY-r.top)*CH/r.height}}
function snap(){try{hist.push(cx.getImageData(0,0,CW,CH));if(hist.length>20)hist.shift()}catch(_){}}
function undo(){if(!hist.length)return;cx.putImageData(hist.pop(),0,0);upd()}
function upd(){var d=cx.getImageData(0,0,CW,CH).data,n=0;for(var i=3;i<d.length;i+=64)if(d[i]>20){n++;if(n>25)break}dirty=n>25;var b=$('[data-a=post]',D);if(b)b.disabled=!dirty||busy;var h=$('.hint',D);if(h)h.style.display=n?'none':''}
function stroke(ax,ay,bx,by){var dx=bx-ax,dy=by-ay,dist=Math.hypot(dx,dy);
  if(tool==='marker'||tool==='drip'){cx.globalAlpha=1;cx.strokeStyle=color;cx.lineWidth=size*(tool==='drip'?.8:1);cx.lineCap='round';cx.lineJoin='round';cx.beginPath();cx.moveTo(ax,ay);cx.lineTo(bx+.01,by);cx.stroke();
    if(tool==='drip'&&Math.random()<Math.min(.5,.04+dist*.01)){var L=8+Math.random()*48,w=Math.max(1.5,size*.18);cx.fillStyle=color;cx.fillRect(bx-w/2,by,w,L);cx.beginPath();cx.arc(bx,by+L,w*.9,0,6.283);cx.fill()}return}
  // spray: soft speckle along the segment
  var steps=Math.max(1,Math.ceil(dist/(size*.35)));cx.fillStyle=color;
  for(var s=0;s<=steps;s++){var px=ax+dx*s/steps,py=ay+dy*s/steps,N=Math.round(size*1.6);
    for(var i=0;i<N;i++){var a=Math.random()*6.283,r=Math.pow(Math.random(),1.7)*size;cx.globalAlpha=.25+Math.random()*.55;cx.fillRect(px+Math.cos(a)*r,py+Math.sin(a)*r,1.3+Math.random()*1.4,1.3+Math.random()*1.4)}
    cx.globalAlpha=.08;cx.beginPath();cx.arc(px,py,size*.55,0,6.283);cx.fill()}
  cx.globalAlpha=1}
function exportImg(){var dims=[[480,240],[400,200],[320,160]];for(var k=0;k<dims.length;k++){var o=document.createElement('canvas');o.width=dims[k][0];o.height=dims[k][1];var oc=o.getContext('2d');oc.imageSmoothingQuality='high';oc.drawImage(cv,0,0,o.width,o.height);
    var u=o.toDataURL('image/webp',.8);if(u.indexOf('data:image/webp')!==0)u=o.toDataURL('image/png');if(u.length*.75<130*1024)return u}return null}
function msg(t,bad){var m=$('.msg',D);if(m){m.textContent=t||'';m.classList.toggle('bad',!!bad)}}
function post(){if(busy||!dirty)return;var img=exportImg();if(!img){msg('That tag is too detailed to upload. Try fewer layers.',true);return}
  busy=true;upd();msg('Spraying it on the wall…');
  fetch(API+'/api/tags',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({img:img})}).then(function(r){return r.json().catch(function(){return {}}).then(function(j){return {s:r.status,j:j}})}).then(function(x){
    busy=false;
    if(x.s===201&&x.j.tag){S.fresh[x.j.tag.id]=Date.now();merge([x.j.tag],true);S.fresh[x.j.tag.id]=Date.now();renderWall();hist=[];cx.clearRect(0,0,CW,CH);upd();msg('');closeDraw();var w=$('.wall',V);if(w)w.scrollTop=0;return}
    if(x.s===429)msg(x.j.error==='busy'?'Somebody else is spraying right now. Try again in a few seconds.':'Easy, tagger. You can post again in '+(x.j.wait||30)+'s.',true);
    else msg('Could not post that tag ('+(x.j.error||x.s)+'). Try again.',true);upd()}).catch(function(){busy=false;upd();msg('Could not reach the wall. Check your connection and try again.',true)})}
function openDraw(){buildDraw();D.classList.add('on');S.draw=true;upd();msg('')}
function closeDraw(){if(D)D.classList.remove('on');S.draw=false}
// ------------------------------------------------------------------ boot
var st=document.createElement('style');st.id='tagwall-css';st.textContent=css;document.head.appendChild(st);
var tries=0;(function boot(){if(card()){render();fetchTags();S.timer=setInterval(tick,POLL_MS);if(qs.get('tagwall')==='open')openWall(false);if(qs.get('tagwall')==='draw')openWall(true);return}if(++tries<600)setTimeout(boot,100)})();
setInterval(function(){if(S.timer&&!$('#lobby .tagw')&&card())renderStrip()},1500);
window.__ttTagWall={open:openWall,close:closeWall,draw:openDraw,state:S,api:API};
})();
