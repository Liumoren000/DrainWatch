let port,reader,stop=false,waiting=false,hadSession=false,muteTimer;
const local=['localhost','127.0.0.1'].includes(location.hostname);
const hosted=location.protocol==='https:'&&location.hostname.endsWith('.workers.dev');
let key='',lastKey='',lastUpload=-Infinity,relayController,proof=[],lastMatch=null;
const info=msg=>$('msg').textContent=msg;
const syncInfo=msg=>$('syncInfo').textContent=msg;
$('bridge').hidden=!(local||hosted);
$('cloudLink').hidden=$('bridge').hidden;
function stopSync(){
 key='';relayController?.abort();relayController=null;lastKey='';lastUpload=-Infinity;
 $('token').value='';$('token').hidden=false;
 $('sync').textContent='Enable cloud sync';syncInfo('Sync off');
}
$('sync').onclick=()=>{
 if(key){stopSync();return}
 if(!port){info('Connect USB before enabling sync.');return}
 if($('token').value.trim().length<32){info('Enter your Worker write token (at least 32 characters).');return}
 key=$('token').value.trim();$('token').value='';$('token').hidden=true;
 $('sync').textContent='Stop cloud sync';syncInfo('Waiting for the next USB reading');info('');
};
$('proof').onclick=()=>{
 if(!proof.length)return;
 const out={format:'DrainWatch-readback-v1',origin:location.origin,records:proof};
 download(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}),'DrainWatch-readback.json');
};
async function relay(body){
 if(!key||relayController)return;
 const change=[body.status,!!body.muted,body.is_raining,body.drain_blocked,early(body),body.alarm].join(':');
 if(performance.now()-lastUpload<(change===lastKey?15000:4000))return;
 lastUpload=performance.now();
 const c=relayController=new AbortController(),timer=setTimeout(()=>c.abort(),9000);
 let committed=false;
 try{
  const response=await fetch('/api/readings',{method:'POST',redirect:'error',signal:c.signal,
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(relayController!==c)return;
  if(response.status!==201){
    lastKey='';
    if([401,403,503].includes(response.status))stopSync();
    syncInfo('POST '+response.status+' · '+(response.status===422?'Check firmware fields and calibration':'Check token and Worker configuration'));
    return;
  }
  committed=true;
  const {ts}=await response.json();
  if(relayController!==c)return;
  syncInfo('POST 201 · #'+body.seq+' · Checking cloud history…');
  // A receipt alone is insufficient. Compare the actual stored row with the transmitted fields.
  const history=await fetch('/api/readings?limit=8',{cache:'no-store',redirect:'error',signal:c.signal});
  if(!history.ok)throw Error();
  const data=await history.json();
  if(relayController!==c)return;
  if(!Number.isSafeInteger(ts)||!data.rows.some(row=>row.ts===ts&&Object.keys(row).length===Object.keys(body).length+1&&
       Object.keys(body).every(field=>row[field]===body[field])))throw Error();
  lastKey=change;
  const roundtrip_ms=Math.round(performance.now()-lastUpload);
  lastMatch={...body,ts,roundtrip_ms};
  proof.push(lastMatch);if(proof.length>5760)proof.shift();
  $('proof').disabled=false;
  syncInfo('POST 201 · #'+body.seq+' verified · '+fmt(ts)+' MYT · '+proof.length+' matched');
 }catch{
  if(relayController===c){
   lastKey='';
   syncInfo(committed?'POST 201 · Read-back not verified. Check history.':'Upload failed · retrying with a fresh reading');
  }
 }finally{clearTimeout(timer);if(relayController===c)relayController=null}
}
function show(){
 rows=samples.slice(-Number($('limit').value));const s=rows.at(-1);
 const stale=s&&Date.now()-s.ts>gapMs;
 $('mode').textContent=port?stale?'USB · stale':s?'USB · receiving':'USB · connected':'USB · disconnected';
 $('mode').classList.toggle('live',!!(port&&s&&!stale));
 render(!port?hadSession?'LOST':'USB':!s?'WAIT':stale?'STALE':s.status);
 $('silence').disabled=!port||!s?.alarm||s.muted!==false||waiting||stale;
 $('studioMute').disabled=$('silence').disabled;
 $('silence').textContent=s?.muted?'Silenced':waiting?'Waiting…':'Silence alarm';
 $('sync').disabled=!port;
}
$('limit').onchange=()=>{selected=null;show()};
function accept(line){
 if(line==='DW:IDLE'||line==='DW:MUTED'){
  waiting=false;clearTimeout(muteTimer);
  info(line==='DW:IDLE'?'Alarm already clear.':'Device confirmed silence. The risk state is unchanged.');
  show();return;
 }
 if(!line.startsWith('{')){
  if(/^(raw|row)\s*[:=]?\s*\d+/i.test(line))info('Single raw value only. Open Device settings to inspect the firmware.');
  return;
 }
 let s;try{s=JSON.parse(line)}catch{return}
 if(!s||typeof s!=='object')return;
 const body={};
 for(const k of [...keys,'muted'])if(Object.hasOwn(s,k))body[k]=s[k];
 // USB v3.1 keeps a plausible echo outside the calibrated mount for diagnostics.
 // Public history uses null for both distance and depth on a fault.
 if(body.status==='SENSOR_FAULT'&&body.water_level_cm===null&&cm(body.distance_cm,20,4000)&&cm(body.height_cm,100,3500)&&body.distance_cm*10>body.height_cm*10+20){
   body.distance_cm=null;
 }
 if(!valid(body)){info('Incomplete or inconsistent measurement. Check Device settings. No upload.');return}
 const prev=samples.at(-1);
 if(!prev||(!body.alarm&&prev.muted)||$('msg').textContent.startsWith('Incomplete'))info('');
 if(body.muted){waiting=false;clearTimeout(muteTimer)}
 samples.push({...body,ts:Date.now()});if(samples.length>5760)samples.shift();
 relay(body);show();
}
$('refresh').onclick=async()=>{
 if(port){stop=true;await reader?.cancel().catch(()=>{});return}
 if(!navigator.serial||document.featurePolicy?.allowsFeature('serial')===false){
  info('Open this URL in desktop Chrome or Edge on the computer connected to the board.');return;
 }
 if(proof.length&&!confirm('A new connection clears the last session. Save evidence before reconnecting. Continue?'))return;
 $('refresh').disabled=true;info('');
 try{
  const chosen=await navigator.serial.requestPort();await chosen.open({baudRate:115200});
  port=chosen;stop=false;hadSession=true;samples=[];selected=null;
  proof=[];lastMatch=null;$('proof').disabled=true;reader=port.readable.getReader();
  $('refresh').textContent='Disconnect';$('refresh').disabled=false;syncInfo('Sync off');show();
  let buf='';const decoder=new TextDecoder();
  while(!stop){
   const {value,done}=await reader.read();if(done)break;
   const lines=(buf+decoder.decode(value,{stream:true})).split(/[\r\n]+/);
   buf=lines.pop().slice(-4096);for(const l of lines)if(!stop)accept(l.trim());
  }
 }catch(e){info(e.name==='NotFoundError'?'No device selected.':'Could not read the device. Close other serial monitors and use desktop Chrome or Edge.')}
 finally{
  stopSync();clearTimeout(muteTimer);
  try{reader?.releaseLock()}catch{}reader=null;
  try{await port?.close()}catch{}port=null;waiting=false;
  $('refresh').textContent='Connect USB';$('refresh').disabled=false;show();
 }
};
$('studioMute').onclick=()=>$('silence').click();
$('silence').onclick=async()=>{
 if($('silence').disabled)return;
 waiting=true;show();let writer;
 try{
  writer=port.writable.getWriter();
  await writer.write(new TextEncoder().encode('DW:MUTE\n'));
  clearTimeout(muteTimer);
  muteTimer=setTimeout(()=>{if(waiting){waiting=false;info('No confirmation from the board. Check the connection.');show()}},3000);
 }catch{waiting=false;info('Could not send the command.');show()}
 finally{writer?.releaseLock()}
};
show();setInterval(()=>{if(port&&rows.length&&viewState!=='STALE'&&Date.now()-rows.at(-1).ts>gapMs)show()},1000);
