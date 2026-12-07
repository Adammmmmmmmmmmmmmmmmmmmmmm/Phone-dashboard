// Buddy map and walkie-talkie. Messages pass through a free public relay,
// so everything is encrypted on the phone with a key made from the group code.
const LOCAL=location.hostname==='localhost';
const BROKER=LOCAL?'ws://localhost:9001':'wss://broker.emqx.io:8084/mqtt';
const myId=(()=>{let i=load('id',null);if(!i){i=[...crypto.getRandomValues(new Uint8Array(6))].map(x=>x.toString(16).padStart(2,'0')).join('');store('id',i)}return i})();
const buddies=new Map();
let client=null,key=null,topic=null,map=null,meMarker=null,rideLine=null,followed=false;
const enc=new TextEncoder(),dec=new TextDecoder();

// ---- crypto ----
async function derive(code){
 const base=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits']);
 const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode('ridedash-v1'),iterations:200000,hash:'SHA-256'},base,384));
 key=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
 topic='ridedash/'+[...bits.slice(32)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function send(kind,obj){
 const c=client; // may be cleared while we encrypt
 if(!c?.connected)return false;
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify({...obj,kind,id:myId,name:$('name').value.trim()||'Rider',t:Date.now()}))));
 const out=new Uint8Array(12+body.length);out.set(iv);out.set(body,12);
 c.publish(topic,out);return true;
}
async function receive(_,payload){
 let m;
 try{m=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.slice(0,12)},key,payload.slice(12))))}catch(e){return}
 if(m.id===myId||Math.abs(Date.now()-m.t)>120000)return;
 if(m.kind==='bye'){removeBuddy(m.id);return}
 let b=buddies.get(m.id);
 if(!b){b={};buddies.set(m.id,b);say(`${m.name} is online`,2000)}
 Object.assign(b,{name:String(m.name).slice(0,16),seen:Date.now()});
 if(m.kind==='pos'){Object.assign(b,{lat:+m.lat||null,lon:+m.lon||null,speed:+m.speed||0,trip:+m.trip||0,top:+m.top||0});if(m.lat==null)b.lat=b.lon=null}
 if(m.kind==='voice'&&typeof m.audio==='string')incoming(b.name,m.audio);
 drawBuddies();
}
function removeBuddy(id){const b=buddies.get(id);if(b){b.marker?.remove();buddies.delete(id);drawBuddies()}}
const sendPos=()=>send('pos',{lat:me.lat,lon:me.lon,speed:Math.round(me.speed),trip:+d.trip.toFixed(1),top:Math.round(d.max)});

// ---- join / leave ----
const cleanCode=c=>c.toUpperCase().replace(/[^A-Z0-9]/g,'');
function makeCode(){const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return [...crypto.getRandomValues(new Uint8Array(12))].map(x=>a[x%32]).join('').replace(/(.{4})(?=.)/g,'$1-')}
$('name').value=load('name','');$('code').value=load('code','');
$('name').onchange=e=>store('name',e.target.value);$('code').onchange=e=>store('code',e.target.value);
$('newcode').onclick=()=>{if(client)return say('Go offline first');$('code').value=makeCode();store('code',$('code').value)};
$('invite').onclick=()=>{
 if(!$('code').value)$('newcode').onclick();
 shareText(`Join my Ride Dash group. Open ${location.origin+location.pathname} → BUDDY → group code: ${$('code').value}`);
};
function state(t){$('netstate').textContent=t}
function leave(){
 if(!client)return;
 const c=client;
 send('bye',{}).finally(()=>setTimeout(()=>c.end(true),200));
 client=null;[...buddies.keys()].forEach(removeBuddy);
 $('join').textContent='GO LIVE';state('Offline. Your location is not shared.');
}
let joining=false;
$('join').onclick=async()=>{
 unlockAudio();
 if(client)return leave();
 if(joining)return;
 const code=cleanCode($('code').value);
 if(!$('name').value.trim())return say('Enter your name');
 if(code.length<10)return say('Use NEW CODE, or type the code your buddy sent');
 joining=true;startSensors();state('Connecting…');
 await derive(code);
 client=mqtt.connect(BROKER,{clientId:'rd_'+myId+Date.now().toString(36),reconnectPeriod:3000,connectTimeout:10000});
 client.on('connect',()=>{client.subscribe(topic,()=>sendPos());state('LIVE. Your buddies can see you while this app is open.')});
 client.on('message',receive);
 client.on('offline',()=>client&&state('No connection, retrying…'));
 client.on('error',()=>{});
 $('join').textContent='GO OFFLINE';joining=false;
};
setInterval(()=>{if(client)sendPos();drawBuddies();drawMe()},3000);
window.addEventListener('pagehide',leave);

// ---- map ----
const pin=(label,cls)=>{const w=el('div','pin '+cls);w.append(el('i'),el('span',null,label));return L.divIcon({html:w,className:'',iconSize:[16,34],iconAnchor:[8,8]})};
function showMap(){
 if(!map){
  map=L.map('map',{zoomControl:false}).setView(me.lat!=null?[me.lat,me.lon]:[48.7,19.5],me.lat!=null?15:7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
 }
 startSensors();
 setTimeout(()=>{map.invalidateSize();drawMe();drawBuddies()},50);
}
function drawMe(){
 if(!map||me.lat==null)return;
 if(!meMarker)meMarker=L.marker([me.lat,me.lon],{icon:pin('You','me')}).addTo(map);
 else meMarker.setLatLng([me.lat,me.lon]);
 if(!followed){map.setView([me.lat,me.lon],15);followed=true}
}
const away=km=>km<1?Math.round(km*1000)+' m':km.toFixed(1)+' km';
function drawBuddies(){
 const rows=[];let near=null;
 for(const [id,b] of buddies){
  const age=Math.round((Date.now()-b.seen)/1000);
  if(age>600){removeBuddy(id);continue}
  const km=me.lat!=null&&b.lat!=null?dist(me,b):null;
  if(km!=null&&(!near||km<near.km))near={km,name:b.name};
  const eta=km!=null&&km>0.1&&me.speed>8?` · ~${Math.max(1,Math.round(km/me.speed*60))} min`:'';
  rows.push(item(`${b.name}  ${km!=null?away(km):'no GPS yet'}`,
   `${Math.round(b.speed||0)} km/h · trip ${(b.trip||0).toFixed(1)} km · top ${b.top||0}${eta}`+(age>15?` · seen ${age}s ago`:''),
   b.lat!=null?[['SHOW',()=>map?.setView([b.lat,b.lon],16)]]:[]));
  if(map&&b.lat!=null){
   if(!b.marker)b.marker=L.marker([b.lat,b.lon],{icon:pin(b.name,'')}).addTo(map);else b.marker.setLatLng([b.lat,b.lon]);
  }
 }
 $('buddylist').replaceChildren(...(rows.length?rows:[el('p','dim',client?'Waiting for buddies…':'Go live in the BUDDY tab to see friends.')]));
 $('nearest').textContent=near?`${near.name} is ${away(near.km)} away`:'';
}
$('center').onclick=()=>me.lat!=null?map.setView([me.lat,me.lon],16):say('Waiting for GPS');
$('fit').onclick=()=>{
 const pts=[...buddies.values()].filter(b=>b.lat!=null).map(b=>[b.lat,b.lon]);
 if(me.lat!=null)pts.push([me.lat,me.lon]);
 if(pts.length)map.fitBounds(pts,{padding:[40,40],maxZoom:16});
};
function showRide(r){
 openTab('map');followed=true;
 setTimeout(()=>{
  rideLine?.remove();
  const top=r.pts.reduce((a,b)=>b[2]>a[2]?b:a);
  rideLine=L.layerGroup([L.polyline(r.pts.map(p=>[p[0],p[1]]),{color:'#ff2d20',weight:5}),L.marker([top[0],top[1]],{icon:pin(`Top ${top[2]} km/h`,'')})]).addTo(map);
  map.fitBounds(r.pts.map(p=>[p[0],p[1]]),{padding:[30,30]});
 },100);
}

// ---- walkie-talkie ----
// 8 kHz mu-law audio: small, and plays on both iPhone and Android.
let ctx=null,recording=null,lastClip=null,queueEnd=0;
const radio=t=>$('radiostate').textContent=t;
function session(type){try{if(navigator.audioSession)navigator.audioSession.type=type}catch(e){}}
function unlockAudio(){ctx??=new (window.AudioContext||window.webkitAudioContext)();if(ctx.state!=='running')ctx.resume()}
document.addEventListener('pointerdown',()=>{if(ctx&&ctx.state!=='running')ctx.resume()});
const muEncode=x=>{const s=Math.sign(x),v=Math.log1p(255*Math.min(1,Math.abs(x)))/Math.log(256);return Math.round((s*v+1)*127.5)};
const muDecode=b=>{const v=b/127.5-1;return Math.sign(v)*(Math.pow(256,Math.abs(v))-1)/255};
function beep(f=880){if(!ctx)return;const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;g.gain.value=.15;o.connect(g).connect(ctx.destination);o.start();o.stop(ctx.currentTime+.1)}
function play(b64){
 unlockAudio();
 const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));if(!bytes.length||bytes.length>130000)return;
 const buf=ctx.createBuffer(1,bytes.length,8000),ch=buf.getChannelData(0);
 for(let i=0;i<bytes.length;i++)ch[i]=muDecode(bytes[i]);
 const src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);
 const at=Math.max(ctx.currentTime+.15,queueEnd);queueEnd=at+buf.duration;src.start(at);
}
function incoming(name,audio){
 lastClip=audio;session('playback');unlockAudio();beep();play(audio);
 say('🔊 '+name,2000);radio('Last message from '+name);
}
$('replay').onclick=()=>{if(!lastClip)return say('No messages yet');session('playback');play(lastClip)};
function talkButtons(live){document.querySelectorAll('.talk').forEach(b=>{b.classList.toggle('live',live);b.textContent=live?'■ SEND':b.classList.contains('big')?'🎙 TAP TO TALK':'🎙 TALK'})}
let opening=false;
async function talk(){
 if(recording)return stopTalk();
 if(opening)return;
 if(!client?.connected)return say('Go live in the BUDDY tab first');
 opening=true;unlockAudio();session('play-and-record');
 let stream;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
 catch(e){opening=false;return say('Allow the microphone for this app',5000)}
 const src=ctx.createMediaStreamSource(stream),node=ctx.createScriptProcessor(4096,1,1),out=[];
 const step=ctx.sampleRate/8000;let pos=0;
 node.onaudioprocess=e=>{
  const x=e.inputBuffer.getChannelData(0);
  for(;pos<x.length;pos+=step){ // average each window to avoid hiss from downsampling
   let sum=0,c=0;for(let i=Math.floor(pos);i<Math.min(x.length,pos+step);i++){sum+=x[i];c++}
   out.push(muEncode(c?sum/c:0));
  }
  pos-=x.length;
 };
 src.connect(node);node.connect(ctx.destination);
 recording={stream,src,node,out,timer:setTimeout(stopTalk,15000)};
 opening=false;talkButtons(true);beep(1200);radio('Talking… tap again to send');
}
function stopTalk(){
 const r=recording;if(!r)return;recording=null;clearTimeout(r.timer);
 r.node.disconnect();r.src.disconnect();r.stream.getTracks().forEach(t=>t.stop());
 session('playback');talkButtons(false);
 if(r.out.length<2400)return radio('Too short, not sent');
 let s='';for(let i=0;i<r.out.length;i+=8192)s+=String.fromCharCode(...r.out.slice(i,i+8192));
 send('voice',{audio:btoa(s)}).then(ok=>{radio(ok?'Sent':'Not sent: no connection');beep(ok?660:220)});
}
document.querySelectorAll('.talk').forEach(b=>b.onclick=talk);
drawBuddies();
