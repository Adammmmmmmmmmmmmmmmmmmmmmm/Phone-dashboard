// Ride Dash: dashboard, service, rides, lessons, trains. All data stays on this phone.
const $=id=>document.getElementById(id);
const load=(k,def)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??def}catch(e){return def}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){say('Phone storage is full')}};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
function say(t,ms=3000){const m=$('msg');m.textContent=t;m.style.display='block';clearTimeout(say.t);if(ms)say.t=setTimeout(()=>m.style.display='none',ms)}

// keeps totals from the first version of the app
const d=Object.assign({trip:0,max:0,ride:0,odo:0,engine:0,thr:0.8},load('rr50dash',{}));
const save=()=>store('rr50dash',d);
const me={lat:null,lon:null,speed:0};
let shown=0,last=null,lastFix=0,started=false;
let buf=[],grav=null,vib=0,gforce=0,on=false,since=0,lastMotion=0,calib=null,calibrating=false;

for(let i=0;i<24;i++)$('bar').appendChild(el('i'));

function dist(a,b){const r=Math.PI/180,x=(b.lon-a.lon)*r*Math.cos((a.lat+b.lat)*r/2),y=(b.lat-a.lat)*r;return Math.hypot(x,y)*6371}

function onPos(p){
 const c=p.coords;lastFix=Date.now();
 $('gps').textContent='GPS ±'+Math.round(c.accuracy)+'m';
 const here={lat:c.latitude,lon:c.longitude};
 if(c.accuracy>35){me.speed=0;if(me.lat==null)Object.assign(me,here);return}
 let v=c.speed;
 const dt=last?(p.timestamp-last.t)/1000:0,km=last?dist(last,here):0;
 if(v==null||v<0)v=dt>0&&dt<5?km*1000/dt:0;
 v*=3.6;if(v<2.5)v=0;
 if(!last)last={...here,t:p.timestamp};
 else if(v>0){if(dt<10){d.trip+=km;d.odo+=km;d.ride+=dt}last={...here,t:p.timestamp}}
 else last.t=p.timestamp;
 Object.assign(me,here,{speed:v});d.max=Math.max(d.max,v);
 $('alt').textContent=c.altitude==null?'–':Math.round(c.altitude);
 if(v>5&&c.heading!=null&&!isNaN(c.heading))$('head').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(c.heading/45)%8];
 if(rec&&v>0)addPoint(here,v);
}

function onMotion(e){
 const a=e.accelerationIncludingGravity;if(!a||a.x==null)return;
 lastMotion=Date.now();
 if(!grav)grav={x:a.x,y:a.y,z:a.z};
 for(const k of 'xyz')grav[k]+=(a[k]-grav[k])*0.1;
 const m=Math.hypot(a.x-grav.x,a.y-grav.y,a.z-grav.z);
 buf.push(m);if(buf.length>60)buf.shift();
 const l=e.acceleration;if(l&&l.x!=null)gforce=gforce*.8+Math.hypot(l.x,l.y,l.z)/9.81*.2;
 if(calib)calib.push(m);
}
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]||0};

function engineLogic(now){
 if(now-lastMotion>1500){$('etext').textContent='ENGINE ?';$('engine').className='';on=false;vib=0;return}
 vib=median(buf);
 const want=on?vib>d.thr*0.75:vib>d.thr;
 if(want===on)since=0;else if(!since)since=now;else if(now-since>(on?1500:800)){on=want;since=0}
 $('engine').className=on?'on':'';$('etext').textContent=on?'ENGINE ON':'ENGINE OFF';
}

const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const hmm=s=>{const m=Math.floor(s/60);return Math.floor(m/60)+':'+String(m%60).padStart(2,'0')};
let prev=Date.now(),n=0;
setInterval(()=>{
 const now=Date.now(),dt=Math.min((now-prev)/1000,1);prev=now;
 if(started&&now-lastFix>5000){me.speed=0;$('gps').textContent='GPS …'}
 engineLogic(now);if(on)d.engine+=dt;
 shown+=(me.speed-shown)*.35;
 $('speed').textContent=Math.round(shown);
 [...$('bar').children].forEach((e,i)=>e.className=shown>i*80/24+.5?(i>=18?'lit hot':'lit'):'');
 const scale=Math.max(d.thr*3,.5);
 $('vibfill').style.width=Math.min(100,vib/scale*100)+'%';$('vibmark').style.left=Math.min(99,d.thr/scale*100)+'%';
 $('trip').textContent=d.trip.toFixed(2);$('odo').textContent=d.odo.toFixed(1);$('max').textContent=Math.round(d.max);
 $('avg').textContent=d.ride>5?Math.round(d.trip/(d.ride/3600)):0;
 $('g').textContent=gforce.toFixed(1);$('hours').textContent=hmm(d.engine);$('ride').textContent=mmss(d.ride);
 $('clock').textContent=new Date().toTimeString().slice(0,5);
 if(++n%10===0){school();trains()}
 if(n%50===0){save();if($('p-garage').classList.contains('active')&&!$('p-garage').contains(document.activeElement))garage()}
},100);

async function wake(){try{await navigator.wakeLock.request('screen')}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.hidden){save();saveRec()}else if(started){last=null;wake()}});

async function startSensors(){
 // iOS only shows the motion prompt straight from a tap
 try{if(window.DeviceMotionEvent?.requestPermission&&await DeviceMotionEvent.requestPermission()!=='granted')say('Motion access denied: engine detection is off',5000)}catch(e){}
 if(!started){
  started=true;lastFix=Date.now();
  window.addEventListener('devicemotion',onMotion);
  navigator.geolocation?.watchPosition(onPos,err=>say(err.code===1?'Allow Location for this page':'Waiting for GPS signal',5000),{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 }
 wake();$('start').textContent='RUNNING';
}
$('start').onclick=startSensors;

const wait=ms=>new Promise(r=>setTimeout(r,ms));
$('cal').onclick=async()=>{
 if(calibrating)return;
 if(Date.now()-lastMotion>1500)return say('Tap START first, with the phone on the bike');
 calibrating=true;
 say('1/2: Engine OFF. Do not touch the bike.',0);await wait(3000);calib=[];await wait(4000);const off=median(calib);
 say('2/2: Start the engine and let it idle…',0);await wait(10000);calib=[];await wait(4000);const idle=median(calib);
 calib=null;calibrating=false;
 if(idle<off*1.8||idle-off<.1)return say('Could not tell on from off. Use a firmer mount and try again.',6000);
 d.thr=off+(idle-off)*.4;save();say('Calibrated ✓');
};
let hold;
$('reset').onpointerdown=()=>hold=setTimeout(()=>{d.trip=d.max=d.ride=0;save();say('Trip reset',1500)},1000);
$('reset').onpointerup=$('reset').onpointerleave=$('reset').onpointercancel=()=>clearTimeout(hold);

async function shareText(text){
 try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);say('Copied. Paste it to your buddy.')}}catch(e){}
}
$('sharestats').onclick=()=>shareText(`${$('bike').value||'My ride'}: ${d.trip.toFixed(1)} km, top ${Math.round(d.max)} km/h, avg ${$('avg').textContent} km/h, ride time ${mmss(d.ride)}, total ${d.odo.toFixed(0)} km`);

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
let jobs=load('jobs',[{n:'Air filter',h:10,at:0},{n:'Gear oil',h:25,at:0},{n:'Spark plug',h:30,at:0}]);
function item(title,sub,buttons,due){
 const row=el('div','item'+(due?' due':'')),t=el('div');t.append(el('b',null,title),el('div','dim',sub));row.append(t);
 for(const [label,fn] of buttons){const b=el('button',null,label);b.onclick=fn;row.append(b)}
 return row;
}
// destructive buttons need a second tap
function sure(fn){return e=>{const b=e.currentTarget;if(b.dataset.sure)return fn();b.dataset.sure=1;const old=b.textContent;b.textContent='SURE?';setTimeout(()=>{delete b.dataset.sure;b.textContent=old},2500)}}
function garage(){
 const hours=d.engine/3600;
 $('service').replaceChildren(...jobs.map((j,i)=>{
  const left=j.h-(hours-j.at);
  return item(j.n,(left>0?`in ${left.toFixed(1)} h`:`DUE, ${(-left).toFixed(1)} h over`)+` · every ${j.h} h`,
   [['DONE',sure(()=>{j.at=d.engine/3600;store('jobs',jobs);garage()})],['✕',sure(()=>{jobs.splice(i,1);store('jobs',jobs);garage()})]],left<=0);
 }));
 if(document.activeElement!==$('setHours'))$('setHours').value=hours.toFixed(1);
 $('rides').replaceChildren(...(rides.length?rides.map((r,i)=>item(new Date(r.t).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),
  `${r.km.toFixed(1)} km · top ${Math.round(r.top)} km/h`,
  [['MAP',()=>showRide(r)],['GPX',()=>exportRide(r)],['✕',sure(()=>{rides.splice(i,1);store('rides',rides);garage()})]])):[el('p','dim','No rides yet. Press RECORD on the dashboard.')]));
}
$('setHours').onchange=e=>{
 const h=parseFloat(e.target.value);if(!(h>=0))return;
 const diff=h-d.engine/3600;d.engine=h*3600;jobs.forEach(j=>j.at+=diff);save();store('jobs',jobs);garage();
};
$('sadd').onclick=()=>{const name=$('sname').value.trim(),h=parseFloat($('sint').value);if(!name||!(h>0))return say('Enter a name and hours');jobs.push({n:name,h,at:d.engine/3600});store('jobs',jobs);$('sname').value=$('sint').value='';garage()};
$('bike').value=load('bike','');$('bike').onchange=e=>store('bike',e.target.value);

// ---- lessons ----
const DAYS=['sun','mon','tue','wed','thu','fri','sat'];
const toMin=t=>{const [h,m]=t.split(':').map(Number);return h*60+m};
const clockText=m=>Math.floor(m/60)+':'+String(m%60).padStart(2,'0');
const parseTT=text=>text.split('\n').map(l=>l.trim().match(/^([a-z]{3})\w*\s+(\d{1,2}:\d{2})[\s-]+(\d{1,2}:\d{2})\s+(.+)$/i)).filter(m=>m&&DAYS.includes(m[1].toLowerCase()))
 .map(m=>({day:DAYS.indexOf(m[1].toLowerCase()),a:toMin(m[2]),b:toMin(m[3]),what:m[4]}));
$('tt').value=load('tt','');let lessons=parseTT($('tt').value);
$('ttsave').onclick=()=>{
 lessons=parseTT($('tt').value);store('tt',$('tt').value);
 const lines=$('tt').value.split('\n').filter(l=>l.trim()).length;
 say(`${lessons.length} lessons saved`+(lines>lessons.length?`, ${lines-lessons.length} lines not understood`:''));school();
};
const soon=m=>m<60?m+' min':Math.floor(m/60)+' h '+m%60+' min';
function school(){
 const t=new Date(),day=t.getDay(),m=t.getHours()*60+t.getMinutes();
 const cur=lessons.find(l=>l.day===day&&m>=l.a&&m<l.b);
 let next=null,ahead=0;
 for(;ahead<8&&!next;ahead++)next=lessons.filter(l=>l.day===(day+ahead)%7&&(ahead>0||l.a>m)).sort((x,y)=>x.a-y.a)[0];
 ahead--;
 $('now').textContent=cur?cur.what:'No lesson';$('nowsub').textContent=cur?`${soon(cur.b-m)} left, ends ${clockText(cur.b)}`:'';
 $('next').textContent=next?next.what:'–';
 $('nextsub').textContent=next?(ahead===0?`in ${soon(next.a-m)}, ${clockText(next.a)}`:`${DAYS[next.day].toUpperCase()} ${clockText(next.a)}`):(lessons.length?'':'Add your timetable below');
}

// ---- train / bus ----
let tr=load('trains',{walk:10,times:''});
$('walk').value=tr.walk;$('trains').value=tr.times;
$('trsave').onclick=()=>{tr={walk:Math.max(0,parseInt($('walk').value)||0),times:$('trains').value};store('trains',tr);say('Saved');trains()};
function trains(){
 const times=(tr.times.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/g)||[]).map(toMin).sort((a,b)=>a-b);
 if(!times.length){$('leave').textContent='–';$('trainsub').textContent='Add your times below';return}
 const t=new Date(),m=t.getHours()*60+t.getMinutes();
 for(let ahead=0;ahead<8;ahead++){
  const day=(t.getDay()+ahead)%7;if(day===0||day===6)continue;
  const dep=times.find(x=>ahead>0||x-tr.walk>=m);if(dep==null)continue;
  $('leave').textContent=ahead===0?soon(dep-tr.walk-m):DAYS[day].toUpperCase()+' '+clockText((dep-tr.walk+1440)%1440);
  $('trainsub').textContent=`departs ${clockText(dep)}`;return;
 }
}

// ---- tabs ----
function openTab(name){
 document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id==='p-'+name));
 document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('active',b.dataset.p===name));
 if(name==='garage')garage();
 if(name==='map')showMap();
}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>openTab(b.dataset.p));
garage();school();trains();

if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
