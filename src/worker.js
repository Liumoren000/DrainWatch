import { DurableObject } from 'cloudflare:workers';

function json(value,status=200) {
  return Response.json(value,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}

export class Station extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS samples (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, body TEXT)');
  }
  insert(sample) {
    const ts=Date.now();
    this.ctx.storage.transactionSync(()=>{
      this.sql.exec('INSERT INTO samples (ts,body) VALUES (?,?)', ts, JSON.stringify(sample));
      this.sql.exec('DELETE FROM samples WHERE id <= (SELECT MAX(id) FROM samples)-5760');
    });
    return ts;
  }
  history(n) {
    const rows=this.sql.exec('SELECT ts, body FROM samples ORDER BY id DESC LIMIT ?',n).toArray().reverse()
      .map(row=>({...JSON.parse(row.body),ts:row.ts}));
    const levels=rows.filter(x=>x.water_level_cm!==null);
    return {rows,peak_cm:levels.length?Math.max(...levels.map(x=>x.water_level_cm)):null,
      faults:rows.length-levels.length,server_ms:Date.now()};
  }
}

const int=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const cm=(n,a,b)=>typeof n==='number'&&int(n*10,a,b);
const keys='seq height_cm distance_cm water_level_cm rain_adc rain_intensity is_raining drain_blocked alarm status'.split(' ');
function valid(s) {
  if(!s||typeof s!=='object'||Object.keys(s).length!==keys.length+Number(Object.hasOwn(s,"muted"))||keys.some(k=>!Object.hasOwn(s,k))) return false;
  const {seq,height_cm:h,distance_cm:d,water_level_cm:l,rain_adc:adc,rain_intensity:r,
    is_raining:wet,drain_blocked:b,alarm,status}=s;
  if(!int(seq,0,4294967295)||!cm(h,100,3500)||!int(adc,0,1024)||!int(r,0,100)||
     wet!==(r>=15)||typeof b!=='boolean'||typeof alarm!=='boolean') return false;
  if(Object.hasOwn(s,'muted')&&(typeof s.muted!=='boolean'||(s.muted&&!alarm)))return false;
  if(d===null) return l===null&&status==='SENSOR_FAULT';
  if(!cm(d,20,h*10+20)||!cm(l,0,h*10)||l*10!==Math.max(0,h*10-d*10)) return false;
  if(alarm ? l*10*100<h*10*64 : l*10*100>=h*10*70) return false;
  return status===(alarm?'FLOOD_CRITICAL':l*10*100>=h*10*40||(wet&&b)?'WARNING':wet||b?'WATCH':'NORMAL');
}

export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if(url.pathname!=='/api/readings') return json({error:'Unknown path'},404);
    const db=env.STATION.getByName("drain-01");
    if(req.method==='GET') {
      const n=Number(url.searchParams.get('limit')??120);
      if(!int(n,1,5760)) return json({error:'Use limit 1 to 5760'},400);
      return json(await db.history(n));
    }
    if(req.method!=='POST') return json({error:'Use GET or POST'},405);
    if(!env.WRITE_TOKEN||env.WRITE_TOKEN.length<32) return json({error:'Write token not configured'},503);
    const auth=req.headers.get("Authorization")||"";
    const enc=new TextEncoder(), a=enc.encode(auth), t=enc.encode("Bearer "+env.WRITE_TOKEN);
    if(a.length!==t.length||!crypto.subtle.timingSafeEqual(a,t)) return json({error:'Unauthorized'},401);
    if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return json({error:'JSON required'},415);
    if(Number(req.headers.get('content-length'))>1024) return json({error:'Too large'},413);
    const body=await req.text();
    if(body.length>1024) return json({error:'Too large'},413);
    let s;
    try { s=JSON.parse(body); } catch { return json({error:'Invalid JSON'},400); }
    if(!valid(s)) return json({error:'Check telemetry fields and derived values'},422);
    return json({ts:await db.insert(s)},201);
  }
};
