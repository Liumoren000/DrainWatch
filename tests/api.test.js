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
  assert.equal((await (await server.fetch(url+'?limit=1')).json()).rows.length,1);
  assert.equal((await post({...samples[0],muted:true})).status,422);
  assert.equal((await post({...samples[6],muted:true})).status,201);
  assert.equal((await (await server.fetch(url+'?limit=1')).json()).rows[0].muted,true);
  console.log(samples.length+' firmware records verified, peak '+data.peak_cm+' cm, '+data.faults+' faults');
});
