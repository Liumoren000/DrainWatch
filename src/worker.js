import {int, valid, summarise} from './telemetry.js';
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
    return {rows,...summarise(rows),server_ms:Date.now()};
  }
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
