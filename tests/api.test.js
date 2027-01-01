import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {unstable_dev} from 'wrangler';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('Device JSON to local Worker and SQLite',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'dw-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const exe=join(dir,'logic');
  execFileSync('g++',['-std=c++17','tests/logic.cpp','-o',exe]);
  const samples=execFileSync(exe,{encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  const token=randomBytes(32).toString('hex');
  const server=await unstable_dev('src/worker.js',{config:'wrangler.jsonc',port:0,local:true,
    persist:false,vars:{WRITE_TOKEN:token},experimental:{disableExperimentalWarning:true}});
  t.after(()=>server.stop());
  const url='/api/readings';
  const post=(s,k=token)=>server.fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+k},body:JSON.stringify(s)});
  assert.equal((await post(samples[0],'bad')).status,401);
  assert.equal((await post({...samples[0],water_level_cm:1})).status,422);
  assert.equal((await server.fetch(url+'?limit=0')).status,400);
  for(const s of samples) {
    const res=await post(s);
    assert.equal(res.status,201,await res.text());
  }
  const data=await (await server.fetch(url)).json();
  assert.deepEqual(data.rows.map(({ts,...x})=>x),samples);
  assert.equal(data.peak_cm,35);
  assert.equal(data.faults,2);
  assert.equal(data.early_samples,1);assert.equal(data.critical_samples,2);assert.equal(data.muted_samples,0);
  assert.equal((await post({...samples[0],extra:'not permitted'})).status,422);
  assert.equal((await post({...samples[0],status:'FLOOD_CRITICAL'})).status,422);
  assert.equal((await server.fetch(url+'?limit=5761')).status,400);
  assert.equal((await server.fetch(url,{method:'PUT'})).status,405);
  assert.equal((await server.fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token},body:'{}'})).status,415);
  assert.equal((await (await server.fetch(url+'?limit=1')).json()).rows.length,1);
  assert.equal((await post({...samples[0],muted:true})).status,422);
  assert.equal((await post({...samples[6],muted:true})).status,201);
  assert.equal((await (await server.fetch(url+'?limit=1')).json()).rows[0].muted,true);
  console.log(samples.length+' firmware records verified, peak '+data.peak_cm+' cm, '+data.faults+' faults');
});

test('USB sketch on host peripherals: filtering, pulse, mute and re-arm',t=>{
  const dir=mkdtempSync(join(tmpdir(),'dwusb-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const exe=join(dir,'usb');
  execFileSync('g++',['-std=c++17','-Itests/host','tests/usb.cpp','-o',exe]);
  const samples=execFileSync(exe,{encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  assert.equal(samples.length,13);
  assert.equal(samples[0].distance_cm,43.9);
  assert.equal(samples[0].drain_blocked,false);
  assert.equal(samples[2].drain_blocked,true);
  assert.equal(samples[2].rain_intensity,68);
  assert.equal(samples[5].d2_drive,'2kHz');
  assert.equal(samples[6].muted,true);
  assert.equal(samples[8].distance_cm,52.1);
  assert.equal(samples[8].water_level_cm,null);
  assert.equal(samples[9].muted,false);
  assert.equal(samples[10].d2_drive,'2kHz');
});

import {valid,summarise} from '../src/telemetry.js';
test('Window metrics count observations and handle all-fault or empty windows',()=>{
  const fault={status:'SENSOR_FAULT',water_level_cm:null,alarm:true,muted:true};
  const cue={status:'WARNING',height_cm:50,water_level_cm:19.9,drain_blocked:true,is_raining:true};
  const high={...cue,status:'FLOOD_CRITICAL',water_level_cm:35,alarm:true};
  assert.equal(summarise([]).peak_cm,null);
  assert.equal(summarise([fault]).peak_cm,null);
  assert.deepEqual(summarise([cue,cue,{...cue,water_level_cm:20},high,fault]),{
    peak_cm:35,faults:1,early_samples:2,critical_samples:1,muted_samples:1});
});

test('Boundary sweep for rounded heights and boolean consistency',()=>{
  let count=0;
  for(let H=100;H<=3500;H++){
    for(const p of [40,64,70])for(const offset of [-1,0,1]){
      const mm=Math.ceil(H*p/100)+offset;
      for(const alarm of [false,true]){
        const s={height_cm:H/10,distance_cm:(H-mm)/10,water_level_cm:mm/10,
          rain_adc:1023,rain_intensity:0,is_raining:false,drain_blocked:false,
          alarm,seq:1,status:alarm?'FLOOD_CRITICAL':mm*100>=40*H?'WARNING':'NORMAL'};
        assert.equal(valid(s),alarm?mm*100>=64*H:mm*100<70*H);
        assert.equal(valid({...s,is_raining:true}),false);count++;
      }
    }
  }
  console.log(count+' combinations checked, plus contradictory wet flags');
});
