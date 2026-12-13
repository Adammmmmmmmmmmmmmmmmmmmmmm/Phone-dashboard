// Friends map and walkie-talkie. Messages pass through a free public relay,
// so everything is encrypted on the phone with a key made from the group code.
const LOCAL=location.hostname==='localhost';
const BROKER=LOCAL?'ws://localhost:9001':'wss://broker.emqx.io:8084/mqtt';
const myId=(()=>{let i=load('id',null);if(!i){i=[...crypto.getRandomValues(new Uint8Array(6))].map(x=>x.toString(16).padStart(2,'0')).join('');store('id',i)}return i})();
const buddies=new Map();
let client=null,key=null,topic=null,map=null,meMarker=null,rideLine=null,followed=false,viewingRide=false;
const enc=new TextEncoder(),dec=new TextDecoder();

// ---- crypto ----
async function derive(code){
 const base=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits']);
 const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode('ridedash-v1'),iterations:200000,hash:'SHA-256'},base,384));
 key=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
 topic='ridedash/'+[...bits.slice(32)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function publish(plain){
 const c=client; // may be cleared while we encrypt
 if(!c?.connected)return false;
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain));
 const out=new Uint8Array(12+body.length);out.set(iv);out.set(body,12);
 c.publish(topic,out);bytesOut+=out.length+70;return true;
}
const send=(kind,obj)=>publish(enc.encode(JSON.stringify({...obj,kind,id:myId,name:$('name').value.trim()||'Rider',t:Date.now()})));
// voice frame: [1][6 byte id][8 byte time][audio]
function sendVoice(audio){
 const f=new Uint8Array(15+audio.length);f[0]=2;
 for(let i=0;i<6;i++)f[1+i]=parseInt(myId.substr(i*2,2),16);
 new DataView(f.buffer).setFloat64(7,Date.now());f.set(audio,15);
 return publish(f);
}
async function receive(_,payload){
 let plain,m;bytesIn+=payload.length+70;
 try{plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.slice(0,12)},key,payload.slice(12)))}catch(e){return}
 if(plain[0]===1||plain[0]===2){
  const id=[...plain.slice(1,7)].map(x=>x.toString(16).padStart(2,'0')).join('');
  const t=new DataView(plain.buffer,plain.byteOffset+7,8).getFloat64(0);
  if(id!==myId&&Math.abs(Date.now()-t)<120000&&plain.length<8000)hear(id,plain.subarray(15),plain[0]===2);
  return;
 }
 try{m=JSON.parse(dec.decode(plain))}catch(e){return}
 if(m.id===myId||Math.abs(Date.now()-m.t)>120000)return;
 if(m.kind==='bye'){removeBuddy(m.id);return}
 if(m.kind!=='pos')return;
 let who=buddies.get(m.id);
 if(!who){who={};buddies.set(m.id,who);say(`${m.name} is online`,2000);sendPos()}
 Object.assign(who,{name:String(m.name).slice(0,16),seen:Date.now(),lat:m.lat==null?null:+m.lat,lon:m.lon==null?null:+m.lon,speed:+m.speed||0,trip:+m.trip||0,top:+m.top||0});
 drawBuddies();
}
let bytesOut=0,bytesIn=0;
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
 shareText(`Join my Ride Dash group. Open ${location.origin+location.pathname} → FRIEND → group code: ${$('code').value}`);
};
function state(t){$('netstate').textContent=t}
function leave(){
 if(!client)return;
 stopMic();
 const c=client;
 send('bye',{}).finally(()=>setTimeout(()=>c.end(true),200));
 client=null;[...buddies.keys()].forEach(removeBuddy);
 $('join').textContent='GO LIVE';state('Offline. Nothing is shared.');voiceUI();
}
let joining=false;
$('join').onclick=async()=>{
 unlockAudio();
 if(client)return leave();
 if(joining)return;
 const code=cleanCode($('code').value);
 if(!$('name').value.trim())return say('Enter your name');
 if(code.length<10)return say('Use NEW CODE, or type the code your friend sent');
 joining=true;startSensors();state('Connecting…');
 muted=false;await startMic();
 await derive(code);
 client=mqtt.connect(BROKER,{clientId:'rd_'+myId+Date.now().toString(36),reconnectPeriod:3000,connectTimeout:10000});
 client.on('connect',()=>{client.subscribe(topic,()=>sendPos());state('LIVE. Friends see you and hear you while this app is open.')});
 client.on('message',receive);
 client.on('offline',()=>client&&state('No connection, retrying…'));
 client.on('error',()=>{});
 $('join').textContent='GO OFFLINE';joining=false;voiceUI();
};
setInterval(()=>{if(client)sendPos();drawBuddies();drawMe()},3000);
window.addEventListener('pagehide',leave);

// ---- map ----
const pin=(label,cls)=>{const w=el('div','pin '+cls);w.append(el('i'),el('span',null,label));return L.divIcon({html:w,className:'',iconSize:[16,34],iconAnchor:[8,8]})};
function showMap(){
 if(!$('w-map').closest('.half')||!$('p-ride').classList.contains('active'))return;
 if(!map){
  map=L.map('map',{zoomControl:false}).setView(me.lat!=null?[me.lat,me.lon]:[48.7,19.5],me.lat!=null?15:7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
  map.on('dragstart',()=>viewingRide=true); // stop following while you look around
 }
 setTimeout(()=>{map.invalidateSize();drawMe();drawBuddies()},50);
}
function drawMe(){
 if(!map||me.lat==null||!map.getSize().x)return;
 if(!meMarker)meMarker=L.marker([me.lat,me.lon],{icon:pin('You','me')}).addTo(map);
 else meMarker.setLatLng([me.lat,me.lon]);
 if(!followed){map.setView([me.lat,me.lon],15);followed=true}
 else if(cfg.follow==='1'&&!viewingRide)map.panTo([me.lat,me.lon],{animate:false});
}
const away=v=>v<1&&cfg.units==='kmh'?Math.round(v*1000)+' m':km(v);
function drawBuddies(){
 const rows=[];let near=null;
 for(const [id,b] of buddies){
  const age=Math.round((Date.now()-b.seen)/1000);
  if(age>600){removeBuddy(id);continue}
  const gap=me.lat!=null&&b.lat!=null?dist(me,b):null;
  if(gap!=null&&(!near||gap<near.gap))near={gap,name:b.name};
  const eta=gap!=null&&gap>0.1&&me.speed>8?` · ~${Math.max(1,Math.round(gap/me.speed*60))} min`:'';
  rows.push(item(`${b.name}  ${gap!=null?away(gap):'no GPS yet'}`,
   `${spd(b.speed||0)} ${spdUnit()} · trip ${km(b.trip||0)} · top ${spd(b.top||0)}${eta}`+(age>15?` · seen ${age}s ago`:''),
   b.lat!=null?[['SHOW',()=>showBuddy(b)]]:[]));
  if(map&&b.lat!=null){
   if(!b.marker)b.marker=L.marker([b.lat,b.lon],{icon:pin(b.name,'')}).addTo(map);else b.marker.setLatLng([b.lat,b.lon]);
  }
 }
 $('buddylist').replaceChildren(...(rows.length?rows:[el('p','dim',client?'Waiting for friends…':'Go live in the FRIEND tab to see friends.')]));
 $('nearest').textContent=near?`${near.name} is ${away(near.gap)} away`:'';
}
// make sure the map is on screen before moving it
function withMap(fn){
 openTab('ride');
 if(!$('w-map').closest('.half'))pickHalf(cfg.bottom==='none'?'top':'bottom','map');
 showMap();setTimeout(fn,100);
}
function showBuddy(who){withMap(()=>{viewingRide=true;map.setView([who.lat,who.lon],16)})}
$('center').onclick=()=>{viewingRide=false;me.lat!=null?map.setView([me.lat,me.lon],16):say('Waiting for GPS')};
$('fit').onclick=()=>{
 const pts=[...buddies.values()].filter(b=>b.lat!=null).map(b=>[b.lat,b.lon]);
 if(me.lat!=null)pts.push([me.lat,me.lon]);
 if(pts.length){viewingRide=true;map.fitBounds(pts,{padding:[40,40],maxZoom:16})}
};
function showRide(r){
 withMap(()=>{
  viewingRide=true;followed=true;rideLine?.remove();
  const top=r.pts.reduce((a,b)=>b[2]>a[2]?b:a);
  rideLine=L.layerGroup([L.polyline(r.pts.map(p=>[p[0],p[1]]),{color:cfg.color,weight:5}),L.marker([top[0],top[1]],{icon:pin(`Top ${spd(top[2])} ${spdUnit()}`,'')})]).addTo(map);
  map.fitBounds(r.pts.map(p=>[p[0],p[1]]),{padding:[30,30]});
 });
}

// ---- always-on voice chat ----
// 8 kHz mu-law in quarter-second pieces. A noise gate sends only when someone speaks.
let ctx=null,mic=null,muted=false,gain=null,micStarting=false;
const voices=new Map(); // id -> time the next piece should play
const radio=t=>$('radiostate').textContent=t;
function session(type){try{if(navigator.audioSession)navigator.audioSession.type=type}catch(e){}}
function unlockAudio(){ctx??=new (window.AudioContext||window.webkitAudioContext)();if(ctx.state!=='running')ctx.resume()}
document.addEventListener('pointerdown',()=>{if(ctx&&ctx.state!=='running')ctx.resume()});
const muEncode=x=>{const s=Math.sign(x),v=Math.log1p(255*Math.min(1,Math.abs(x)))/Math.log(256);return Math.round((s*v+1)*127.5)};
const muDecode=b=>{const v=b/127.5-1;return Math.sign(v)*(Math.pow(256,Math.abs(v))-1)/255};
// IMA ADPCM: 4 bits per sample. Every piece carries its own start state, so a lost piece does not break the next.
const IDX=[-1,-1,-1,-1,2,4,6,8];
const STEP=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const clamp16=v=>v>32767?32767:v<-32768?-32768:v;
function adpcmEncode(f,rate){
 const n=f.length,out=new Uint8Array(4+((n+1)>>1));
 let pv=clamp16(Math.round(f[0]*32767)),idx=0;
 out[0]=rate/100;out[1]=pv&255;out[2]=(pv>>8)&255;out[3]=0;
 for(let i=0;i<n;i++){
  const s=clamp16(Math.round(f[i]*32767));let step=STEP[idx],diff=s-pv,code=0;
  if(diff<0){code=8;diff=-diff}
  let vd=step>>3;
  if(diff>=step){code|=4;diff-=step;vd+=step}
  step>>=1;if(diff>=step){code|=2;diff-=step;vd+=step}
  step>>=1;if(diff>=step){code|=1;vd+=step}
  pv=clamp16(pv+(code&8?-vd:vd));idx=Math.max(0,Math.min(88,idx+IDX[code&7]));
  out[4+(i>>1)]|=i&1?code<<4:code;
 }
 return out;
}
function adpcmDecode(b){
 const rate=b[0]*100;if(b.length<6||b.length>20000||rate<3000||rate>16000)return null;
 let pv=(b[1]|b[2]<<8)<<16>>16,idx=Math.min(88,b[3]);const n=(b.length-4)*2,out=new Float32Array(n);
 for(let i=0;i<n;i++){
  const byte=b[4+(i>>1)],code=i&1?byte>>4:byte&15,step=STEP[idx];
  let vd=step>>3;if(code&4)vd+=step;if(code&2)vd+=step>>1;if(code&1)vd+=step>>2;
  pv=clamp16(pv+(code&8?-vd:vd));idx=Math.max(0,Math.min(88,idx+IDX[code&7]));out[i]=pv/32768;
 }
 return {rate,out};
}
// send voice only when a friend who could hear it is online (and inside your range)
function someoneListening(){
 for(const w of buddies.values()){
  if(Date.now()-w.seen>20000)continue;
  if(!cfg.range||me.lat==null||w.lat==null||dist(me,w)*1000<=cfg.range)return true;
 }
 return false;
}
const mb=x=>(x/1048576).toFixed(x<1048576*10?2:1);
function dataText(){$('datause').textContent=`Data this session: sent ${mb(bytesOut)} MB, received ${mb(bytesIn)} MB (map pictures not counted)`}
setInterval(()=>{if(client)dataText()},2000);
const threshold=()=>cfg.gate*cfg.gate*0.0012;

function hear(id,bytes,adpcm){
 if(!ctx||!bytes.length)return;
 const w=buddies.get(id);
 if(cfg.range&&me.lat!=null&&w?.lat!=null&&dist(me,w)*1000>cfg.range)return; // out of range
 let samples,rate=8000;
 if(adpcm){const r=adpcmDecode(bytes);if(!r)return;samples=r.out;rate=r.rate}
 else{samples=Float32Array.from(bytes,muDecode)}
 const buf=ctx.createBuffer(1,samples.length,rate);buf.getChannelData(0).set(samples);
 if(!gain){gain=ctx.createGain();gain.connect(ctx.destination)}
 gain.gain.value=cfg.volume/100;
 let at=voices.get(id)||0;
 if(at<ctx.currentTime||at>ctx.currentTime+1.5)at=ctx.currentTime+0.2; // restart after a pause or a pile-up
 const src=ctx.createBufferSource();src.buffer=buf;src.connect(gain);src.start(at);
 voices.set(id,at+buf.duration);
 const who=buddies.get(id);if(who)radio('🔊 '+who.name);
}

function voiceUI(talking){
 const p=$('micpill');
 p.className=!mic?'':muted?'muted':talking?'talking':'live';
 p.textContent=!mic?'VOICE OFF':muted?'MUTED':'MIC LIVE';
 document.querySelectorAll('.mute').forEach(b=>{b.classList.toggle('muted',muted);b.textContent=muted?'🔇 UNMUTE':'🎙 MUTE'});
}
async function startMic(){
 if(mic||micStarting)return;
 micStarting=true;unlockAudio();session('play-and-record');
 let stream;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
 catch(e){micStarting=false;radio('Microphone blocked: you can hear friends but not talk');session('playback');return}
 const src=ctx.createMediaStreamSource(stream),node=ctx.createScriptProcessor(2048,1,1);
  let pos=0,out=[],energy=0,count=0,openUntil=0,before=null;
 node.onaudioprocess=e=>{
  const x=e.inputBuffer.getChannelData(0);
  for(let i=0;i<x.length;i++)energy+=x[i]*x[i];
  count+=x.length;
  const step=ctx.sampleRate/cfg.vq;
  for(;pos<x.length;pos+=step){ // average each window to avoid hiss from downsampling
   let sum=0,c=0;for(let i=Math.floor(pos);i<Math.min(x.length,pos+step);i++){sum+=x[i];c++}
   out.push(c?sum/c:0);
  }
  pos-=x.length;
  if(out.length<2000)return;
  const piece=adpcmEncode(out,cfg.vq),level=Math.sqrt(energy/count),now=Date.now();
  out=[];energy=0;count=0;
  $('level').style.width=Math.min(100,level/0.12*100)+'%';$('gatemark').style.left=Math.min(99,threshold()/0.12*100)+'%';
  if(muted){before=null;voiceUI(false);return}
  if(cfg.gate==0||level>threshold())openUntil=now+900;
  const talking=now<openUntil;
  if(talking&&someoneListening()){if(before)sendVoice(before);sendVoice(piece);before=null}
  else before=piece; // kept so the first syllable is not cut off
  voiceUI(talking);
 };
 src.connect(node);node.connect(ctx.destination);
 mic={stream,src,node};micStarting=false;
 stream.getAudioTracks()[0].onended=()=>{stopMic();voiceUI()};
 radio('Voice chat is on. Just talk.');voiceUI();
}
function stopMic(){
 if(!mic)return;
 mic.node.onaudioprocess=null;mic.node.disconnect();mic.src.disconnect();mic.stream.getTracks().forEach(t=>t.stop());
 mic=null;session('playback');radio('Voice chat starts when you go live.');
}
function toggleMute(){
 if(!client)return say('Go live in the FRIEND tab first');
 if(!mic){muted=false;return startMic()}
 muted=!muted;voiceUI();
}
document.querySelectorAll('.mute').forEach(b=>b.onclick=toggleMute);
$('micpill').onclick=toggleMute;
// a phone call or app switch can stop the mic: bring it back
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&client){unlockAudio();if(!mic)startMic()}});
layout();drawBuddies();
