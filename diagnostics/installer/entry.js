import {ESPLoader,Transport} from 'esptool-js';
const button=$('flash'),result=$('result'),bar=$('progress'),details=$('details');
let active=false;
const log=msg=>{details.textContent=(details.textContent+msg).slice(-4800);details.scrollTop=details.scrollHeight};
const terminal={clean:()=>{details.textContent=''},write:log,writeLine:s=>log(s+'\n')};
const report=msg=>{result.textContent=msg};
window.addEventListener('beforeunload',e=>{if(active){e.preventDefault();e.returnValue=''}});
if($('connect').disabled){button.disabled=true;report('请用电脑桌面版 Chrome 或 Edge 独立窗口打开此页，以便浏览器允许本机串口。')}
button.onclick=async()=>{
 if(active)return;
 if(port||connecting){report('请先点击上方“断开连接”，等待串口释放后重试。');return}
 if(!confirm('即将覆盖所选 NodeMCU 的原程序，写入 USB 全参数测试固件。已保存需要保留的原程序，并确认 ECHO 已降压到安全电平？'))return;
 let device,transport,loader,verified=false,writing=false;
 active=true;button.disabled=true;$('connect').disabled=true;$('baud').disabled=true;
 terminal.clean();bar.value=0;
 try{
  device=await navigator.serial.requestPort();
  report('正在识别开发板，请保持连接…');
  const image=Uint8Array.from(atob(document.getElementById('image').textContent.trim()),c=>c.charCodeAt(0));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',image)),x=>x.toString(16).padStart(2,'0')).join('');
  if(digest!==document.getElementById('image').dataset.digest||image[0]!==233)throw Error('固件文件损坏，已停止。');
  transport=new Transport(device,false);
  loader=new ESPLoader({transport,baudrate:115200,romBaudrate:115200,terminal});
  await loader.main();
  if(loader.chip.CHIP_NAME!=='ESP8266')throw Error('检测到 '+loader.chip.CHIP_NAME+'，此固件仅适合 ESP8266。');
  const size=await loader.detectFlashSize();
  if(size!=='4MB')throw Error('闪存容量为 '+(size||'未知')+'，本版本要求 4 MB。');
  if(!loader.IS_STUB||!loader.canVerifyWrittenFlashMd5())throw Error('无法启用写入校验，请重试。');
  report('已识别 ESP8266 · 4 MB，正在写入，请勿拔线或刷新页面。');
  writing=true;
  await loader.writeFlash({fileArray:[{address:0,data:image}],flashMode:'keep',flashSize:'keep',flashFreq:'keep',eraseAll:false,compress:true,
    reportProgress:(i,n,total)=>{bar.value=Math.min(99,Math.round(n*100/total));report('正在写入并校验 '+bar.value+'% · 请勿拔线或刷新页面。')}});
  verified=true;bar.value=100;
  await loader.after('hard_reset');
  report('固件已写入并校验通过。正在重新连接串口，等待下方真实读数…');
 }catch(e){
  if(verified)report('已写入并校验通过。请按一下 RST 后查看下方读数。');
  else if(e.name==='NotFoundError')report('未选择设备，未写入。');
  else report((writing?'烧录未确认成功，请重新烧录。':'未写入。')+' '+e.message+' 请关闭占用串口的软件。若无法进入下载模式，按住 FLASH、短按 RST，再松开 FLASH 后重试。');
 }finally{
  try{await transport?.disconnect()}catch{try{await device?.close()}catch{}}
  active=false;button.disabled=false;$('connect').disabled=false;$('baud').disabled=false;
 }
 if(verified){
  $('baud').value='115200';
  await new Promise(resolve=>setTimeout(resolve,850));
  if(!port&&!connecting)connect(device);
 }
};
