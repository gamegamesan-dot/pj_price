/* Worker：入れ直しの予定に使う「いちばん新しい値」（8.143・v396・カジの報告 2026-12-01）

   ・POST /os/latest … JAN ごとに MW の卸値・在庫（pick=1）、Amazon の最安値と取った日時（mw_amz）、Shopify の値段・状態
     （読むだけ・管理者だけ） */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
const T=harness('Worker：入れ直しの予定のいちばん新しい値 /os/latest（8.143）');
const ok=T.ok;
const { worker }=await loadWorker('oslatest');

/* ---- Worker ---- */
globalThis.fetch=async()=>new Response('{}',{status:200});
const env=makeEnv({ STAFF_KEY:'staff-key-123' });
const at='2026-12-01T03:00:00.000Z';
const J='4902370550011', K='4902370550012', G='4902370550013', N='4902370550014';
await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,'NS','x',7,2800,'h',?2,?2,1)`).bind(J,at).run();
await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick) VALUES (?1,'ろ',0,'NS','x',3,2500,'h2',?2,?2,0)`).bind(J,at).run();
await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,gone_at) VALUES (?1,'い',0,'NS','x',0,3000,'h3',?2,?2,1,?2)`).bind(G,at).run();
await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,low,checked_at,price_at) VALUES (?1,'B0X','x',2787,?2,?3)`).bind(J,at,'2026-12-01T05:00:00.000Z').run();
await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,low,checked_at) VALUES (?1,'B0Y','y',4100,?2)`).bind(K,at).run();

console.log('=== ① POST /os/latest ===');
{
  const r=await asJson(await worker.fetch(post('/os/latest',{ jans:[J,K,G,N,'123','abc',J] }),env,{}));
  const by={}; for(const x of (r.body.rows||[]))by[x.jan]=x;
  console.log('   '+JSON.stringify(r.body.rows));
  ok(r.status===200&&r.body.ok&&r.body.n===4,'★★JAN だけ・重なりは1回（13桁でないものは飛ばす）');
  ok(by[J].wholesale===2800&&by[J].stock===7&&by[J].mw_live===1&&by[J].amz_low===2787&&by[J].amz_at==='2026-12-01T05:00:00.000Z','★★★卸値・在庫は選んだ仕入れ元（pick=1・見回りと同じ）・Amazon の最安値と取った日時（price_at）');
  ok(by[K].wholesale===0&&by[K].mw_live===0&&by[K].amz_low===4100&&by[K].amz_at===at,'★★MW に無い品は卸値 0・Amazon だけ（日時は price_at が無ければ checked_at）');
  ok(by[G].mw_live===0&&by[G].wholesale===0&&by[N].amz_low===0&&by[N].handle==='os-'+N,'★★MW から消えた品は mw_live 0・何も無い品も行は返す');
  ok(r.body.shop_ok===false&&by[J].shop===null,'★Shopify の鍵が無ければ shop は null（読めなかった理由を返す）');
  const before=await env.DB.prepare(`SELECT COUNT(*) AS n FROM os_item`).first();
  ok(Number(before.n)===0,'★★何も書き換えない（読むだけ）');
  const s=await asJson(await worker.fetch(new Request('https://x/os/latest',{ method:'POST', headers:{ 'X-PJ-Key':'staff-key-123','content-type':'application/json' }, body:JSON.stringify({ jans:[J] }) }),env,{}));
  ok(s.status===403||s.status===401,'★★★管理者だけ（卸値を返すため・スタッフは使えない）');
}
{
  const fs=await import('node:fs');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok((src.match(/variants\(first: 1\) \{ nodes \{ price \} \}/g)||[]).length===2&&/price: osShopPrice\(x\)/.test(src),'★★Shopify の os- を読むとき、いまの値段（最初のバリアント）も読む（まとめて・1件ずつの両方）');
}
console.log('=== ② 控えが多くても通る（v397・カジの報告：520件で D1_ERROR too many terms in compound SELECT）===');
{
  /* 試験の DB を D1 に近づける：まとめる UNION（compound SELECT）は D1 では少しの数で落ちるので使わせない・
     1つの文に渡す値は 100 まで。 */
  const prep=env.DB.prepare.bind(env.DB);
  let maxB=0, union=0, calls=0;
  env.DB.prepare=(sql)=>{
    const st=prep(sql);
    if(/\b(UNION|VALUES\s*\(\s*\?\s*\)\s*,)/i.test(String(sql))&&/jan/i.test(String(sql)))union++;
    const bind=st.bind.bind(st);
    st.bind=(...a)=>{ maxB=Math.max(maxB,a.length); calls++; if(a.length>100)throw new Error('D1_ERROR: too many SQL variables'); return bind(...a); };
    return st;
  };
  const many=[];
  for(let i=0;i<1300;i++)many.push(String(4900000000000+i));
  many.push(J,G);
  const r=await asJson(await worker.fetch(post('/os/latest',{ jans:many }),env,{}));
  env.DB.prepare=prep;
  const by={}; for(const x of (r.body.rows||[]))by[x.jan]=x;
  console.log('   '+JSON.stringify({ status:r.status, n:r.body.n, maxB, union, calls }));
  ok(r.status===200&&r.body.ok&&r.body.n===1302,'★★★1300件より多い JAN でも 500 にならない（全部の行を返す）');
  ok(union===0&&maxB<=100&&maxB>0,'★★★JAN をまとめる UNION を使わない・1つの文の値は 100 まで（分けて聞く）');
  ok(by[J].wholesale===2800&&by[J].stock===7&&by[J].amz_low===2787&&by[G].mw_live===0&&by['4900000000000'].amz_low===0,'★★分けて聞いても値は同じ（pick=1 の卸値・最安値・消えた品）');
  const big=await asJson(await worker.fetch(post('/os/latest',{ jans:many.concat(many.map((j)=>String(+j+5000))) }),env,{}));
  ok(big.status===200&&big.body.n===1500,'★1回に返すのは 1500件まで（画面は 1000件ずつ送る）');
}
await T.done();
