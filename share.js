// Share card: a photo with the route on a map and the ride numbers.
const TILE=256;
function loadImg(src){return new Promise(res=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src})}
async function drawMapTiles(g,pts,x,y,w,h){
 // pick the zoom that fits the route, then stitch OpenStreetMap tiles under it
 const lat=pts.map(p=>p[0]),lon=pts.map(p=>p[1]);
 const [la0,la1,lo0,lo1]=[Math.min(...lat),Math.max(...lat),Math.min(...lon),Math.max(...lon)];
 const px=(la,lo,z)=>{const n=TILE*2**z,s=Math.sin(la*Math.PI/180);return [(lo+180)/360*n,(0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n]};
 let z=17;
 for(;z>3;z--){const a=px(la1,lo0,z),b=px(la0,lo1,z);if(b[0]-a[0]<w*0.72&&b[1]-a[1]<h*0.72)break}
 const a=px(la1,lo0,z),b=px(la0,lo1,z),cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2;
 const ox=cx-w/2,oy=cy-h/2,project=(la,lo)=>{const q=px(la,lo,z);return [x+q[0]-ox,y+q[1]-oy]};
 g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.fillStyle='#15181b';g.fillRect(x,y,w,h);
 const jobs=[];
 for(let tx=Math.floor(ox/TILE);tx<=Math.floor((ox+w)/TILE);tx++)for(let ty=Math.floor(oy/TILE);ty<=Math.floor((oy+h)/TILE);ty++){
  if(ty<0||ty>=2**z)continue;
  jobs.push(loadImg(`https://tile.openstreetmap.org/${z}/${((tx%2**z)+2**z)%2**z}/${ty}.png`).then(i=>({i,tx,ty})));
 }
 const tiles=await Promise.all(jobs);let got=0;
 for(const t of tiles)if(t.i){got++;g.drawImage(t.i,x+t.tx*TILE-ox,y+t.ty*TILE-oy)}
 if(got){g.fillStyle='rgba(0,0,0,.35)';g.fillRect(x,y,w,h)} // darken so the route stands out
 g.restore();return {project,tiles:got};
}
async function makeCard(r){
 const W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
 g.fillStyle='#000';g.fillRect(0,0,W,H);
 const accent=cfg.color,font='-apple-system,system-ui,Helvetica,Arial,sans-serif';
 const mx=40,my=150,mw=W-80,mh=640;
 const pts=r?.pts?.length>1?r.pts:null;
 g.save();g.beginPath();g.roundRect(mx,my,mw,mh,28);g.clip();
 if(pts){
  const m=await drawMapTiles(g,pts,mx,my,mw,mh);
  g.lineJoin=g.lineCap='round';g.beginPath();pts.forEach((p,i)=>{const q=m.project(p[0],p[1]);i?g.lineTo(...q):g.moveTo(...q)});
  g.strokeStyle='#000';g.lineWidth=16;g.stroke();g.strokeStyle=accent;g.lineWidth=9;g.stroke();
  const dot=(p,col)=>{const q=m.project(p[0],p[1]);g.beginPath();g.arc(q[0],q[1],14,0,7);g.fillStyle=col;g.fill();g.lineWidth=5;g.strokeStyle='#fff';g.stroke()};
  dot(pts[0],'#2ee66b');dot(pts.at(-1),'#fff');
  const top=pts.reduce((a,b)=>b[2]>a[2]?b:a);dot(top,accent);
  if(!m.tiles){g.fillStyle='#7d858c';g.font=`500 24px ${font}`;g.textAlign='right';g.fillText('map background not available',mx+mw-20,my+mh-20)}
  else{g.fillStyle='rgba(0,0,0,.6)';g.fillRect(mx+mw-330,my+mh-34,330,34);g.fillStyle='#ddd';g.font=`400 20px ${font}`;g.textAlign='right';g.fillText('© OpenStreetMap contributors',mx+mw-12,my+mh-11)}
 }else{g.fillStyle='#15181b';g.fillRect(mx,my,mw,mh);g.fillStyle='#7d858c';g.font=`600 36px ${font}`;g.textAlign='center';g.fillText('No route recorded',W/2,my+mh/2)}
 g.restore();
 g.textAlign='left';g.fillStyle='#fff';g.font=`italic 800 64px ${font}`;
 g.fillText(($('bike').value||'My ride').toUpperCase(),mx,95);
 g.fillStyle='#7d858c';g.font=`500 30px ${font}`;
 g.fillText(new Date(r?.t||Date.now()).toLocaleDateString([],{weekday:'long',day:'numeric',month:'long'}),mx,132);
 g.fillStyle=accent;g.fillRect(W-mx-90,60,90,12);
 // numbers
 const dur=r?.pts?.length>1?Math.max(0,Math.round((r.pts.at(-1)[3]-r.pts[0][3])/1000)):d.ride;
 const dkm=r?r.km:d.trip,top=r?r.top:d.max,avg=dur>5?dkm/(dur/3600):0;
 const cells=[['DISTANCE',km(dkm,1)],['TOP SPEED',spd(top)+' '+spdUnit()],['AVG SPEED',spd(avg)+' '+spdUnit()],['TIME',mmss(dur)]];
 const cw=(W-2*mx)/2,ch=210;
 cells.forEach((cell,i)=>{
  const x=mx+(i%2)*cw,y=830+Math.floor(i/2)*ch;
  g.fillStyle='#7d858c';g.font=`600 28px ${font}`;g.letterSpacing='4px';g.fillText(cell[0],x,y+30);g.letterSpacing='0px';
  const [num,unit]=[cell[1].split(' ')[0],cell[1].split(' ').slice(1).join(' ')];
  g.fillStyle='#fff';g.font=`italic 800 110px ${font}`;g.fillText(num,x,y+135);
  const nw=g.measureText(num).width;g.fillStyle='#7d858c';g.font=`600 36px ${font}`;g.fillText(unit,x+nw+14,y+135);
 });
 g.fillStyle='#3a4045';g.font=`600 26px ${font}`;g.textAlign='center';g.fillText('RIDE DASH',W/2,H-40);
 return new Promise(res=>c.toBlob(res,'image/png'));
}
async function shareCard(r){
 say('Making your photo…',0);
 try{
  const blob=await makeCard(r);
  const file=new File([blob],'ride-'+new Date(r?.t||Date.now()).toISOString().slice(0,10)+'.png',{type:'image/png'});
  $('msg').style.display='none';
  if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}
  const a=el('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();say('Photo saved. Check your downloads.');
 }catch(e){$('msg').style.display='none';if(e?.name!=='AbortError')say('Could not make the photo')}
}
