// Ride Dash: dashboard, service, rides, screen settings. All data stays on this phone.
const $=id=>document.getElementById(id);
const load=(k,def)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??def}catch(e){return def}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){say('Phone storage is full')}};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
function say(t,ms=3000){const m=$('msg');m.textContent=t;m.style.display='block';clearTimeout(say.t);if(ms)say.t=setTimeout(()=>m.style.display='none',ms)}

// keeps totals from earlier versions
const d=Object.assign({trip:0,max:0,ride:0,odo:0,moving:0},load('rr50dash',{}));
const save=()=>store('rr50dash',d);
const cfg=Object.assign({top:'speed',bottom:'map',split:50,color:'#ff2d20',units:'kmh',barmax:80,stats:['trip','max','avg','odo','ride','clockride'],gate:3,volume:150,follow:'1',vq:6000,range:0,theme:'sun'},load('cfg',{}));
const saveCfg=()=>store('cfg',cfg);
const me={lat:null,lon:null,speed:0};
let shown=0,last=null,lastFix=0,started=false,gforce=0,altitude=null,heading='–';

const k=()=>cfg.units==='mph'?0.621371:1;
const spd=v=>Math.round(v*k());
const spdUnit=()=>cfg.units==='mph'?'mph':'km/h';
const km=(v,n=1)=>(v*k()).toFixed(n)+' '+(cfg.units==='mph'?'mi':'km');
const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

// ---- speed gauge: a ring of ticks ----
const NS='http://www.w3.org/2000/svg',NT=61;let ticks=[];
function buildGauge(){
 const svg=$('ticks');svg.replaceChildren();ticks=[];
 for(let i=0;i<NT;i++){
  const a=(135+270*i/(NT-1))*Math.PI/180,major=i%6===0,r1=major?80:86,l=document.createElementNS(NS,'line');
  l.setAttribute('x1',100+r1*Math.cos(a));l.setAttribute('y1',100+r1*Math.sin(a));l.setAttribute('x2',100+96*Math.cos(a));l.setAttribute('y2',100+96*Math.sin(a));
  svg.append(l);ticks.push({l,major});
  if(i%12===0){const t=document.createElementNS(NS,'text');t.setAttribute('x',100+68*Math.cos(a));t.setAttribute('y',100+68*Math.sin(a));t.textContent=Math.round(cfg.barmax*i/(NT-1));svg.append(t)}
 }
}
// ---- theme: black at night, white in daylight ----
function sunElevation(lat,lon,date=new Date()){
 const rad=Math.PI/180,day=(date-Date.UTC(date.getUTCFullYear(),0,0))/864e5,g=2*Math.PI/365*(day-1.5);
 const eqt=229.18*(0.000075+0.001868*Math.cos(g)-0.032077*Math.sin(g)-0.014615*Math.cos(2*g)-0.040849*Math.sin(2*g));
 const dec=0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g);
 const min=date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60;
 const ha=(((min+eqt+4*lon)%1440)+1440)%1440/4-180;
 return Math.asin(Math.sin(lat*rad)*Math.sin(dec)+Math.cos(lat*rad)*Math.cos(dec)*Math.cos(ha*rad))/rad;
}
let theme=document.documentElement.dataset.theme||'dark';
const phoneDark=()=>!matchMedia('(prefers-color-scheme: light)').matches;
function themeNow(){
 if(cfg.theme==='dark'||cfg.theme==='light')return cfg.theme;
 if(cfg.theme==='sun'){
  const pos=me.lat!=null?me:load('lastpos',null);
  if(pos){const e=sunElevation(pos.lat,pos.lon);return e<(theme==='dark'?0:-2)?'dark':'light'} // small gap so it does not flicker at dusk
 }
 return phoneDark()?'dark':'light';
}
function applyTheme(){
 const t=themeNow();if(t===theme&&document.documentElement.dataset.theme===t)return;
 theme=t;document.documentElement.dataset.theme=t;
 document.querySelector('meta[name=theme-color]').content=t==='dark'?'#000000':'#ffffff';
}
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',applyTheme);
setInterval(applyTheme,5000);

function dist(a,b){const r=Math.PI/180,x=(b.lon-a.lon)*r*Math.cos((a.lat+b.lat)*r/2),y=(b.lat-a.lat)*r;return Math.hypot(x,y)*6371}

let still=0,pending=0,lastSaved=0;
function onPos(p){
 const c=p.coords;lastFix=Date.now();
 $('gps').textContent='GPS ±'+Math.round(c.accuracy)+'m';
 const here={lat:c.latitude,lon:c.longitude};
 if(c.accuracy>25){me.speed=0;if(me.lat==null)Object.assign(me,here);return} // weak fix: ignore
 const dt=last?(p.timestamp-last.t)/1000:0,step=last?dist(last,here):0;
 const derived=dt>0.3&&dt<8?step*1000/dt*3.6:null; // speed from how far we really moved
 let v=c.speed!=null&&c.speed>=0?c.speed*3.6:(derived??0);
 // GPS jumps while standing still: the reported speed must roughly match the distance moved
 if(derived!=null&&v>12&&derived<v*0.4&&step*1000<c.accuracy*1.5)v=0;
 if(v<3.5)v=0;
 // going from standstill to fast needs two good fixes in a row
 if(v>25&&me.speed<5){if(++pending<2){return}}else pending=0;
 // a real bike cannot gain 60 km/h in one second
 if(dt>0&&dt<3&&v-me.speed>60){v=me.speed}
 if(!last)last={...here,t:p.timestamp};
 else if(v>0){if(dt<10&&step*1000>c.accuracy*0.5){d.trip+=step;d.odo+=step;d.ride+=dt;d.moving+=dt}last={...here,t:p.timestamp}}
 else last.t=p.timestamp;
 if(Date.now()-lastSaved>300000){lastSaved=Date.now();store('lastpos',{lat:+here.lat.toFixed(2),lon:+here.lon.toFixed(2)})}
 Object.assign(me,here,{speed:v});if(v>d.max&&v<150)d.max=v;
 altitude=c.altitude;
 if(v>5&&c.heading!=null&&!isNaN(c.heading))heading=['N','NE','E','SE','S','SW','W','NW'][Math.round(c.heading/45)%8];
 if(rec&&v>0)addPoint(here,v);
 if(typeof drawMe==='function')drawMe();
}
function onMotion(e){const l=e.acceleration;if(l&&l.x!=null)gforce=gforce*.8+Math.hypot(l.x,l.y,l.z)/9.81*.2}

// ---- stats widget ----
const STATS={
 trip:['TRIP',()=>km(d.trip,2)],
 max:['MAX',()=>spd(d.max)+' '+spdUnit()],
 avg:['AVG',()=>(d.ride>5?spd(d.trip/(d.ride/3600)):0)+' '+spdUnit()],
 odo:['TOTAL',()=>km(d.odo)],
 ride:['RIDE TIME',()=>mmss(d.ride)],
 clockride:['TIME',()=>new Date().toTimeString().slice(0,5)],
 alt:['ALTITUDE',()=>altitude==null?'–':Math.round(altitude)+' m'],
 head:['HEADING',()=>heading],
 g:['G-FORCE',()=>gforce.toFixed(1)+' g'],
};
let statCells=[];
function buildStats(){
 statCells=cfg.stats.filter(x=>STATS[x]).map(x=>{const c=el('div','s'),v=el('b');const u=el('em');c.append(el('small',null,STATS[x][0]),v,u);return {c,v,u,f:STATS[x][1]}});
 $('w-stats').replaceChildren(...statCells.map(x=>x.c));
}

let n=0;
setInterval(()=>{
 if(started&&Date.now()-lastFix>5000){me.speed=0;$('gps').textContent='GPS …'}
 shown+=(me.speed-shown)*.35;
 $('speed').textContent=spd(shown);
 const lit=shown*k()>0.5?Math.round(Math.min(1,shown*k()/cfg.barmax)*(NT-1)):-1;
 ticks.forEach((t,i)=>t.l.setAttribute('class',(t.major?'maj':'')+(i<=lit?(i>=NT*0.75?' lit hot':' lit'):'')));
 statCells.forEach(x=>{const [num,unit='']=x.f().split(' ');x.v.textContent=num;x.u.textContent=unit});
 $('clock').textContent=new Date().toTimeString().slice(0,5);
 if(++n%50===0){save();if($('p-garage').classList.contains('active')&&!$('p-garage').contains(document.activeElement))garage()}
},100);

async function wake(){try{await navigator.wakeLock.request('screen')}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.hidden){save();saveRec()}else if(started){last=null;wake()}});

async function startSensors(){
 // iOS only shows the motion prompt straight from a tap; only G-force needs it
 if(cfg.stats.includes('g')){
  try{if(!window.DeviceMotionEvent?.requestPermission||await DeviceMotionEvent.requestPermission()==='granted')window.addEventListener('devicemotion',onMotion)}catch(e){}
 }
 if(!started){
  started=true;lastFix=Date.now();
  navigator.geolocation?.watchPosition(onPos,err=>say(err.code===1?'Allow Location for this page':'Waiting for GPS signal',5000),{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 }
 wake();$('start').style.display='none';
}
$('start').onclick=startSensors;
let hold;
$('reset').onpointerdown=()=>hold=setTimeout(()=>{d.trip=d.max=d.ride=0;save();say('Trip reset',1500)},1000);
$('reset').onpointerup=$('reset').onpointerleave=$('reset').onpointercancel=()=>clearTimeout(hold);

async function shareText(text){
 try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);say('Copied. Paste it to your buddy.')}}catch(e){}
}
$('sharestats').onclick=()=>shareCard(rides[0]||null);

// ---- ride recorder ----
let rec=load('rec',null),rides=load('rides',[]);
const saveRec=()=>store('rec',rec);
function addPoint(p,v){
 const prevP=rec.pts.at(-1),km=prevP?dist({lat:prevP[0],lon:prevP[1]},p):0;
 if(prevP&&km<0.008&&v<=rec.top)return;
 rec.km+=km;rec.pts.push([+p.lat.toFixed(6),+p.lon.toFixed(6),Math.round(v),Date.now()]);
 if(v>rec.top)rec.top=v;
 if(rec.pts.length%20===0)saveRec();
}
function recButton(){$('rec').textContent=rec?'■ STOP':'● RECORD';$('rec').classList.toggle('live',!!rec)}
$('rec').onclick=()=>{
 if(!rec){rec={t:Date.now(),km:0,top:0,pts:[]};startSensors();say('Recording. Keep this app open.')}
 else{
  if(rec.pts.length>1){rides.unshift(rec);rides=rides.slice(0,15);store('rides',rides);say('Ride saved in Garage')}else say('Nothing recorded (no movement)');
  rec=null;
 }
 saveRec();recButton();garage();
};
recButton();
const gpx=r=>`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Ride Dash" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${r.pts.map(p=>`<trkpt lat="${p[0]}" lon="${p[1]}"><time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('')}</trkseg></trk></gpx>`;
async function exportRide(r){
 const file=new File([gpx(r)],'ride-'+new Date(r.t).toISOString().slice(0,10)+'.gpx',{type:'application/gpx+xml'});
 if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file]}).catch(()=>{});
 const a=el('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();
}

// ---- service ----
let jobs=load('jobs2',[{n:'Chain: clean and oil',h:5,at:0},{n:'Check bolts',h:10,at:0},{n:'Brake pads',h:20,at:0}]);
function item(title,sub,buttons,due){
 const row=el('div','item'+(due?' due':'')),t=el('div');t.append(el('b',null,title),el('div','dim',sub));row.append(t);
 for(const [label,fn] of buttons){const b=el('button',null,label);b.onclick=fn;row.append(b)}
 return row;
}
// destructive buttons need a second tap
function sure(fn){return e=>{const b=e.currentTarget;if(b.dataset.sure)return fn();b.dataset.sure=1;const old=b.textContent;b.textContent='SURE?';setTimeout(()=>{delete b.dataset.sure;b.textContent=old},2500)}}
function garage(){
 const hours=d.moving/3600;
 $('service').replaceChildren(...jobs.map((j,i)=>{
  const left=j.h-(hours-j.at);
  return item(j.n,(left>0?`in ${left.toFixed(1)} h`:`DUE, ${(-left).toFixed(1)} h over`)+` · every ${j.h} h`,
   [['DONE',sure(()=>{j.at=d.moving/3600;store('jobs2',jobs);garage()})],['✕',sure(()=>{jobs.splice(i,1);store('jobs2',jobs);garage()})]],left<=0);
 }));
 if(document.activeElement!==$('setHours'))$('setHours').value=hours.toFixed(1);
 $('rides').replaceChildren(...(rides.length?rides.map((r,i)=>item(new Date(r.t).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),
  `${km(r.km)} · top ${spd(r.top)} ${spdUnit()}`,
  [['MAP',()=>showRide(r)],['SHARE',()=>shareCard(r)],['GPX',()=>exportRide(r)],['✕',sure(()=>{rides.splice(i,1);store('rides',rides);garage()})]])):[el('p','dim','No rides yet. Press RECORD on the dashboard.')]));
}
$('setHours').onchange=e=>{
 const h=parseFloat(e.target.value);if(!(h>=0))return;
 const diff=h-d.moving/3600;d.moving=h*3600;jobs.forEach(j=>j.at+=diff);save();store('jobs2',jobs);garage();
};
$('sadd').onclick=()=>{const name=$('sname').value.trim(),h=parseFloat($('sint').value);if(!name||!(h>0))return say('Enter a name and hours');jobs.push({n:name,h,at:d.moving/3600});store('jobs2',jobs);$('sname').value=$('sint').value='';garage()};
$('bike').value=load('bike','');$('bike').onchange=e=>store('bike',e.target.value);

// ---- ride screen layout ----
const WIDGETS={speed:'Speed',map:'Map',stats:'Stats',buddies:'Friends',none:'Nothing (one big screen)'};
function layout(){
 Object.keys(WIDGETS).forEach(w=>w!=='none'&&$('stash').append($('w-'+w)));
 const two=cfg.bottom!=='none';
 $('h1').append($('w-'+cfg.top));$('h1').style.flexGrow=two?cfg.split:1;
 $('h2').style.display=two?'':'none';
 if(two){$('h2').append($('w-'+cfg.bottom));$('h2').style.flexGrow=100-cfg.split}
 if(typeof showMap==='function')showMap();
}

// ---- settings ----
for(const [v,label] of Object.entries(WIDGETS)){
 if(v!=='none')$('s-top').add(new Option(label,v));
 $('s-bottom').add(new Option(label,v));
}
function pickHalf(which,v){
 const other=which==='top'?'bottom':'top';
 if(v===cfg[other])cfg[other]=cfg[which]==='none'?(v==='speed'?'map':'speed'):cfg[which]; // swap
 cfg[which]=v;saveCfg();$('s-top').value=cfg.top;$('s-bottom').value=cfg.bottom;layout();
}
$('s-top').value=cfg.top;$('s-bottom').value=cfg.bottom;
$('s-top').onchange=e=>pickHalf('top',e.target.value);
$('s-bottom').onchange=e=>pickHalf('bottom',e.target.value);
function look(){
 document.documentElement.style.setProperty('--accent',cfg.color);
 $('unit').textContent=spdUnit().toUpperCase();buildGauge();applyTheme();
 [...$('colors').children].forEach(b=>b.classList.toggle('sel',b.dataset.c===cfg.color));
 $('gatetext').textContent=cfg.gate==0?'open mic':cfg.gate;
}
for(const c of ['#ff2d20','#ff8a00','#0a84ff','#16a34a','#c026d3']){
 const b=el('button');b.dataset.c=c;b.style.background=c;b.setAttribute('aria-label','colour '+c);
 b.onclick=()=>{cfg.color=c;saveCfg();look()};$('colors').append(b);
}
for(const name of ['split','units','barmax','gate','volume','follow','vq','range','theme']){
 const input=$('s-'+name);input.value=cfg[name];
 input.oninput=()=>{cfg[name]=['units','follow','theme'].includes(name)?input.value:+input.value;saveCfg();look();if(name==='split')layout()};
}
for(const [id,[label]] of Object.entries(STATS)){
 const b=el('button',cfg.stats.includes(id)?'sel':'',label);
 b.onclick=()=>{
  const i=cfg.stats.indexOf(id);if(i<0)cfg.stats.push(id);else cfg.stats.splice(i,1);
  b.classList.toggle('sel',i<0);saveCfg();buildStats();
  if(id==='g'&&i<0&&started)startSensors();
 };
 $('s-stats').append(b);
}

// ---- tabs ----
function openTab(name){
 document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='p-'+name));
 document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('active',b.dataset.p===name));
 if(name==='garage')garage();
 if(name==='ride'&&typeof showMap==='function')showMap();
}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>openTab(b.dataset.p));
buildStats();look();garage();

if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
