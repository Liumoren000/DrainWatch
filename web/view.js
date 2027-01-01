const $=id=>document.getElementById(id);
const demo=!usb&&(location.protocol==='file:'||new URLSearchParams(location.search).has('demo'));
const source=usb?'usb':demo?'simulation':'api';
const gapMs=usb?12000:45000;
const myt=t=>new Date(t+28800000).toISOString().slice(0,19).replace('T',' ');
const fmt=t=>myt(t).slice(-8);
const decimal=x=>x==null?'—':x.toFixed(1);
const buzzer=s=>s.muted?'MUTED':s.alarm?'ON':'OFF';
const describe={
 USB:['Connect your NodeMCU','Close other serial monitors. Use desktop Chrome or Edge with a USB data cable.','#115867','#dfeef3'],
 WAIT:['USB connected','Waiting for a full DrainWatch JSON reading at 115200 baud.','#115867','#dfeef3'],
 LOST:['USB disconnected','The values below are historical. Reconnect for new samples.','#924801','#fff0d5'],
 NORMAL:['Normal','No warning threshold has been reached.','#006655','#daf3ec'],
 WATCH:['Watch','Check the inlet or wet plate and follow the next reading.','#795607','#fff2d1'],
 WARNING:['Warning','Depth has reached the inspection threshold. Check for rising water from a safe position.','#994600','#ffe9d1'],
 CUE:['Warning · Inspect inlet','Wet plate and blocked beam below the depth warning. Confirm debris visually from a safe position.','#924300','#ffe9d1'],
 FLOOD_CRITICAL:['Critical water level','Keep clear of the drain and notify the site supervisor.','#a51f39','#ffe3e8'],
 SENSOR_FAULT:['Echo unavailable','Depth is unknown. Check alignment and wiring. The last alarm decision is retained.','#713687','#f4e7fa'],
 EMPTY:['Waiting for the first reading','No data has been received from the station.','#304e5a','#e0eaef'],
 STALE:['Readings are stale','Last known values only. Check the station and network before use.','#69441a','#fff1d9'],
 ERROR:['Cloud service unavailable','Refresh failed. Values shown may be out of date.','#9a2340','#ffe3e8']
};
let rows=[], samples=[], selected=null, viewState='EMPTY';
const interrupted=(p,s)=>!p||s.ts-p.ts>gapMs||s.ts<p.ts||s.seq<=p.seq||s.height_cm!==p.height_cm;
function draw(){
 const w=Math.max(200,$('plot').clientWidth),h=207,L=42,R=w-15,B=h-29,T=13,last=rows.at(-1);
 const ceil=Math.max(1,...rows.map(x=>x.height_cm)),start=rows[0]?.ts,end=last?.ts;
 const X=t=>L+(R-L)*(end===start?0.5:(t-start)/(end-start)),Y=v=>B-(B-T)*v/ceil;
 let svg='';
 const line=(x,y,x2,y2,c,d='')=>svg+='<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+c+'" stroke-dasharray="'+d+'"/>';
 const label=(x,y,v,a='end')=>svg+='<text x="'+x+'" y="'+y+'" fill="#506977" font-size="12" text-anchor="'+a+'">'+v+'</text>';
 $('inspectBox').hidden=!last;
 $('plot').setAttribute('viewBox','0 0 '+w+' '+(last?h:92));
 $('threshold').textContent=last?'Critical at '+Number((last.height_cm*.7).toFixed(2))+' cm (latest mount)':'Critical';
 if(!last){label(w/2,50,'No samples available','middle');$('plot').innerHTML=svg;return}
 for(let i=0;i<=5;i++){const v=i*ceil/5;line(L,Y(v),R,Y(v),'#dce7ea');label(L-6,Y(v)+4,+v.toFixed(1))}
 const n=end===start?0:w>670?5:w>420?3:1;
 for(let i=0;i<=n;i++){
   const t=start+(end-start)*i/(n||1);
   label(X(t),h-6,end-start>=86400000?myt(t).slice(5,16):fmt(t),!n?'middle':i===0?'start':i===n?'end':'middle');
 }
 const th=last.height_cm*.7;
 line(L,Y(th),R,Y(th),'#cf4259','6 4');
 let pts=[],prior,cues='';
 function flush(){
   if(!pts.length)return;
   const path='M'+pts.map(p=>p.join(' ')).join('L');
   svg+='<path d="'+path+'V'+B+'H'+pts[0][0]+'Z" fill="#079488" opacity=".1"/><path d="'+path+'" fill="none" stroke="#007e79" stroke-linejoin="round" stroke-width="2.5"/>';
   const [x,y]=pts.at(-1);
   svg+='<circle cx="'+x+'" cy="'+y+'" r="3" fill="#006d69"/>';pts=[];
 }
 for(const s of rows){
   if(s.water_level_cm==null||interrupted(prior,s))flush();
   if(s.water_level_cm!=null){
     const x=+X(s.ts).toFixed(2), y=+Y(s.water_level_cm).toFixed(2);
     pts.push([x,y]);
     if(early(s))cues+='M'+x+' '+(y-5)+'l5 5 -5 5 -5 -5Z';
   }
   prior=s;
 }
 flush();
 if(cues)svg+='<path d="'+cues+'" fill="#c36500"/>';
 const i=selected==null?-1:rows.findIndex(x=>x.ts===selected);
 if(i<0)selected=null;
 const s=rows[i]||last;
 $('inspect').max=rows.length-1;$('inspect').value=i<0?rows.length-1:i;
 $('latest').disabled=i<0;
 $('sample').textContent='#'+s.seq+' · '+myt(s.ts).slice(5)+' MYT · '+decimal(s.water_level_cm)+' cm · '+s.rain_intensity+'% wet · '+(s.drain_blocked?'Blocked':'Clear')+' · '+s.status;
 if(i>=0)line(X(s.ts),T,X(s.ts),B,'#465e77','3 2');
 $('plot').innerHTML=svg;
}
$('inspect').oninput=()=>{selected=rows[Number($('inspect').value)]?.ts;draw()};
$('latest').onclick=()=>{selected=null;draw()};
$('plot').onclick=e=>{
 if(!rows.length)return;
 const box=$('plot').getBoundingClientRect(),t0=rows[0].ts,t1=rows.at(-1).ts;
 const t=t0+(t1-t0)*(e.clientX-box.left-42)/(box.width-57);
 selected=rows.reduce((a,b)=>Math.abs(b.ts-t)<Math.abs(a-t)?b:a).ts;draw();
};
window.addEventListener('resize',draw);
function render(state,stats=summarise(rows)){
 viewState=state;
 const s=rows.at(-1);
 const [title,note,tone,wash]=describe[state==='WARNING'&&early(s)?'CUE':state];
 $('alert').style.cssText='--tone:'+tone+';--wash:'+wash;
 $('state').textContent=title;$('advice').textContent=note;
 $('alarm').textContent=s?(['STALE','LOST','ERROR'].includes(state)?'Last command · ':'Buzzer command · ')+buzzer(s):'';
 $('time').textContent=s?(demo?'Scenario':'Received')+' #'+s.seq+' · '+myt(s.ts)+' MYT':'No readings yet';
 const metric=(id,v,u)=>$(id).innerHTML=v==null?'—':v+' <i>'+u+'</i>';
 metric('level',s?.water_level_cm==null?null:decimal(s.water_level_cm),'cm');
 metric('gap',s?.distance_cm==null?null:decimal(s.distance_cm),'cm');
 metric('wet',s?.rain_intensity,'%');
 $('height').textContent=s?'Mount '+s.height_cm+' cm · '+(s.water_level_cm==null?'Unknown':Math.round(100*s.water_level_cm/s.height_cm)+'% of H'):'Depth above bottom';
 $('echo').textContent=s?.status==='SENSOR_FAULT'?'Invalid or absent return':'Ultrasonic echo';
 $('adc').textContent=s?(s.is_raining?'Wet':'Dry')+' · ADC '+s.rain_adc:'A0 · Relative wetness';
 $('ir').textContent=s?s.drain_blocked?'Blocked':'Clear':'—';
 $('beam').textContent=s?'IR output · '+(s.drain_blocked?'0 (low)':'1 (high)'):'D1 · Infrared sensor';
 $('log').replaceChildren();
 for(const x of rows.slice(-8).reverse()){
   const tr=$('log').insertRow();
   tr.className=x.status==='FLOOD_CRITICAL'?'critical':early(x)?'cue':'';
   for(const v of [fmt(x.ts),'#'+x.seq,decimal(x.water_level_cm),decimal(x.distance_cm),x.rain_intensity+'%',x.drain_blocked?'Blocked':'Clear',buzzer(x),x.status])tr.insertCell().textContent=v;
 }
 $('facts').textContent=s?rows.length+' samples · Peak '+(stats.peak_cm==null?'—':decimal(stats.peak_cm)+' cm')+' · Early cues '+stats.early_samples+' · Critical '+stats.critical_samples+' · Echo faults '+stats.faults:'Waiting for samples';
 $('save').disabled=!s;draw();
}
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('save').onclick=()=>{
 const fields=[...keys,'muted'];
 const lines=['source,received_utc,'+fields.join(',')+',early_cue',...rows.map(x=>[source,new Date(x.ts).toISOString(),...fields.map(k=>x[k]),early(x)].join(','))];
 download(new Blob([lines.join('\r\n')],{type:'text/csv'}),'DrainWatch-'+source+'.csv');
};
