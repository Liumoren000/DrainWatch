// Local camera and microphone capture. Never capture the desktop, token input or raw serial feed.
(()=>{
 const video=$('camera'),canvas=$('stage'),ctx=canvas.getContext('2d');
 const say=text=>$('recInfo').textContent=text;
 const text=(v,x,y,size=24,c='#123645',weight=500,max=1100)=>{
   ctx.fillStyle=c;ctx.font=weight+' '+size+'px Arial';ctx.fillText(v,x,y,max);
 };
 const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
 let media,recorder,composite,chunks=[],loop,start,url;
 function drawCamera(){
   const s=rows.at(-1),live=!!(port&&s&&Date.now()-s.ts<=gapMs);
   box(0,0,1280,720,'#eff6f6');box(0,0,1280,83,'#0a2d40');
   text('DrainWatch',32,55,38,'#fff',700);
   text('Drain 01   /   Urban flood warning',279,53,25,'#a9e8e3');
   const secs=recorder?.state==='recording'?Math.floor((performance.now()-start)/1000):null;
   text(secs==null?'PREVIEW':'REC   '+String(Math.floor(secs/60)).padStart(2,'0')+':'+String(secs%60).padStart(2,'0'),1068,53,26,'#fff',700);
   box(26,104,782,440,'#112c38');
   if($('diagram').checked){
     text('How one inlet reports a hazard',49,155,34,'#fff',700);
     const steps=[['01   SENSE','Gap, rain plate and infrared beam'],['02   DECIDE','ESP8266 checks depth and drives D2'],['03   RELAY','USB → browser → HTTPS POST'],['04   STORE','Cloudflare Worker → SQLite'],['05   REVIEW','Dashboard polls every 5 seconds']];
     steps.forEach(([a,b],i)=>{text(a,49,218+i*65,23,'#7ee6d4',700);text(b,244,218+i*65,26,'#fff')});
   }else if(video.readyState>=2){
     const scale=Math.min(782/video.videoWidth,440/video.videoHeight);
     const w=scale*video.videoWidth,h=scale*video.videoHeight;
     ctx.drawImage(video,26+(782-w)/2,104+(440-h)/2,w,h);
   }
   box(829,104,424,440,'#ffffff');
   text(live?'USB   #'+s.seq+'   /   '+fmt(s.ts)+' MYT':'NO FRESH USB READING',851,143,21,'#38606f',600);
   if(live){
     text(s.status,851,189,30,describe[s.status][2],700);
     text('Depth   '+decimal(s.water_level_cm)+' cm',851,244,36,'#006660',700);
     text('Gap '+decimal(s.distance_cm)+' cm    /    H '+s.height_cm+' cm',851,283,21);
     text('Wetness '+s.rain_intensity+'%   /   '+(s.drain_blocked?'Blocked':'Clear'),851,321,23);
     text('Buzzer command   '+buzzer(s),851,360,22);
     const H=s.height_cm,y=v=>490-v*100/H;
     box(852,390,372,100,'#f1f7f7');box(852,y(H*.7),372,2,'#c54452');
     ctx.strokeStyle='#007a70';ctx.lineWidth=4;ctx.beginPath();
     let prev;
     for(const r of rows.slice(-60)){
       const x=1222-370*(s.ts-r.ts)/60000;
       if(x<852||r.water_level_cm==null||r.height_cm!==H){prev=null;continue}
       if(interrupted(prev,r))ctx.moveTo(x,y(r.water_level_cm));else ctx.lineTo(x,y(r.water_level_cm));
       prev=r;
     }
     ctx.stroke();
     if(s.water_level_cm!==null)box(1218,y(s.water_level_cm)-4,8,8,'#007a70');
     text('Last minute    /    Red line at 70% of H',851,522,19);
   }
   box(26,563,1227,67,'#d3ece9');
   const match=lastMatch;
   text(match?'Cloud read-back   #'+match.seq+'   '+fmt(match.ts)+' MYT   /   '+decimal(match.water_level_cm)+' cm    '+match.status+'    D2 '+buzzer(match):'Cloud read-back   /   No matched record in this session',47,606,24,'#12414d',700,1170);
   text('SDG 11.5    /    Earlier inspection of blocked drains and rising water near pedestrian routes',32,682,25,'#22445a',600);
   loop=requestAnimationFrame(drawCamera);
 }
 function stopPreview(){
   if(recorder?.state==='recording')recorder.stop();
   cancelAnimationFrame(loop);
   if(media)for(const track of media.getTracks())track.stop();
   media=null;video.srcObject=null;canvas.hidden=true;
   $('preview').disabled=false;$('off').disabled=$('record').disabled=$('end').disabled=true;
 }
 $('preview').onclick=async()=>{
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder||!canvas.captureStream){
     say('Camera recording requires a supported desktop browser on HTTPS.');return;
   }
   $('preview').disabled=true;
   try{
     media=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:true});
     for(const track of media.getTracks())track.onended=()=>{stopPreview();say('Media input stopped. Check the saved file.')};
     video.srcObject=media;await video.play();
     canvas.hidden=false;$('off').disabled=$('record').disabled=false;
     drawCamera();say('Camera and microphone active. Keep this tab visible. Untick Show architecture for a live camera view.');
   }catch{stopPreview();say('Cannot access camera and microphone. Check permissions or record with a second device.')}
 };
 $('off').onclick=()=>{stopPreview();say('Camera and microphone closed.')};
 $('record').onclick=()=>{
   if(!port||!rows.length||Date.now()-rows.at(-1).ts>gapMs){say('Connect USB and confirm fresh measurements before recording.');return}
   try{
     chunks=[];
     composite=canvas.captureStream(24);
     composite.addTrack(media.getAudioTracks()[0].clone());
     const mimeType=['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
     recorder=new MediaRecorder(composite,{...(mimeType?{mimeType}:{}),videoBitsPerSecond:3500000});
     recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
     recorder.onerror=()=>say('Encoder error. Stop and review the file before continuing.');
     recorder.onstop=()=>{
       for(const t of composite.getTracks())t.stop();
       const type=chunks[0]?.type||recorder.mimeType,blob=new Blob(chunks,{type});
       chunks=[];recorder=null;
       $('end').disabled=true;$('record').disabled=!media;$('off').disabled=!media;
       if(!blob.size){say('No video was captured. Use a second device.');return}
       if(url)URL.revokeObjectURL(url);
       const link=$('videoSave');url=URL.createObjectURL(blob);
       link.download='DrainWatch-'+Date.now()+(type.includes('mp4')?'.mp4':'.webm');
       link.href=url;link.hidden=false;link.click();
       say('Recording stopped. Review audio, framing and read-back before publishing.'+(media?' Close camera when finished.':''));
     };
     start=performance.now();recorder.start(1000);
     $('record').disabled=$('off').disabled=true;$('end').disabled=false;
     say('Recording locally. Keep the tab visible and switch from the diagram to the live model.');
   }catch{
     composite?.getTracks().forEach(t=>t.stop());stopPreview();say('Recording failed. Use a second device.');
   }
 };
 $('end').onclick=()=>{if(recorder?.state==='recording')recorder.stop()};
 window.addEventListener('beforeunload',e=>{if(recorder?.state==='recording'){e.preventDefault();e.returnValue=''}});
 window.addEventListener('pagehide',stopPreview);
})();
