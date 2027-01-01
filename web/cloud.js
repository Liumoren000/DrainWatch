let request;
async function refresh(force=false){
 if(demo){rows=samples.slice(-Number($('limit').value));render(rows.at(-1).status);return}
 if(request&&!force)return;
 request?.abort();
 const c=request=new AbortController(),timer=setTimeout(()=>c.abort(),9000);
 $('refresh').disabled=true;
 try{
   const r=await fetch('/api/readings?limit='+$('limit').value,{cache:'no-store',signal:c.signal});
   if(!r.ok)throw Error();
   const data=await r.json();
   if(request!==c)return;
   if(!Number.isFinite(data.server_ms)||!Array.isArray(data.rows)||!data.rows.every(({ts,...s})=>Number.isSafeInteger(ts)&&valid(s)))throw Error();
   rows=data.rows;
   const s=rows.at(-1),stale=s&&data.server_ms-s.ts>gapMs;
   $('mode').textContent='Cloud feed · '+(!s?'empty':stale?'stale':'receiving');
   $('mode').classList.toggle('live',!!s&&!stale);
   $('empty').hidden=!!s;
   render(!s?'EMPTY':stale?'STALE':s.status,Number.isInteger(data.early_samples)?data:summarise(rows));
 }catch{
   if(request===c){
     $('mode').textContent='Cloud feed · offline';$('mode').classList.remove('live');
     $('empty').hidden=true;render('ERROR');
   }
 }finally{clearTimeout(timer);if(request===c){request=null;$('refresh').disabled=false}}
}
$('refresh').onclick=()=>refresh(true);
$('limit').onchange=()=>{selected=null;refresh(true)};
$('mode').textContent=demo?'Simulation · synthetic data':'Cloud feed · checking';
$('mode').classList.toggle('sim',demo);
if(demo){
 $('scenarios').hidden=false;$('refresh').hidden=true;
 function add(l,r,b,ts){
   const wet=r>=15,was=samples.at(-1)?.alarm||false,alarm=l===null?was:l>=(was?32:35);
   samples.push({ts,seq:samples.length+1,height_cm:50,distance_cm:l===null?null:+(50-l).toFixed(1),water_level_cm:l,
   rain_adc:Math.round(1023-r*7.23),rain_intensity:r,is_raining:wet,drain_blocked:b,alarm,
   status:l===null?'SENSOR_FAULT':alarm?'FLOOD_CRITICAL':l>=20||(wet&&b)?'WARNING':wet||b?'WATCH':'NORMAL'});
 }
 const now=Date.now();
 for(let i=0;i<90;i++){
   const l=6+Math.sin(i/3)*.8+Math.max(0,i-20)*.52-Math.max(0,i-58)*.97;
   add(+l.toFixed(1),i<18||i>80?0:48,i>28&&i<71,now-(90-i)*15000);
 }
 for(const [name,l,r,b] of [['Dry',6.1,0,false],['Rain',9,42,false],['Blocked',11,0,true],['Rain + blockage',18,68,true],['Critical',37,81,true],['Echo loss',null,32,false],['Recovery',12,0,false]]){
  const btn=document.createElement('button');btn.textContent=name;
  btn.onclick=()=>{add(l,r,b,samples.at(-1).ts+15000);for(const el of $('scenarios').querySelectorAll('button'))el.classList.toggle('on',el===btn);refresh()};
  $('scenarios').append(btn);
 }
 $('scenarios').querySelector('button').click();
}else{refresh();setInterval(refresh,5000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh(true)})}
