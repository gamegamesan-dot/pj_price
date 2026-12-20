/* Worker：毎時7分の回でも値段だけ取り直す（12/21・カジの依頼）
   37分の回（jobMwAuto）だけでは値段が1回80件まで（1日 約1,900件）で、取り直しを待つ行が減らなかった。
   7分の回の最後に mwScanPrice だけを1回（⚙ mwAuto7・既定オン）。:30 までに終える。/mw/auto に kind='cron7' で1行。 */
import { harness, loadWorker, makeEnv, asJson, get } from './lib.mjs';
import fs from 'node:fs';
const T=harness('Worker：毎時7分の回でも値段だけ取り直す（12/21）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwauto7');
W.SP_GAP.getItemOffersBatch=0;
let calls=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, method:String(o.method||'GET') });
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/o2\/token/.test(url))return new Response(JSON.stringify({access_token:'t',expires_in:3600}),{status:200});
  if(/batches\/products\/pricing\/v0\/itemOffers/.test(url)){
    const reqs=(JSON.parse(String(o.body||'{}')).requests)||[];
    return new Response(JSON.stringify({ responses:reqs.map((q)=>{
      const a=(/\/items\/([A-Z0-9]{10})\/offers/.exec(String(q.uri||''))||[])[1]||'';
      return { request:q, status:{statusCode:200}, body:{ payload:{ ASIN:a, ItemCondition:q.ItemCondition, Summary:{ TotalOfferCount:1 },
        Offers:[{ SubCondition:'new', ListingPrice:{ Amount:9000, CurrencyCode:'JPY' }, Shipping:{ Amount:0, CurrencyCode:'JPY' } }] } } };
    }) }),{status:200});
  }
  throw new Error('想定外の通信（値段のほかは呼ばない）: '+url);
};
const env0=()=>makeEnv({ STAFF_KEY:'staff-key-123', LWA_CLIENT_ID:'ci', LWA_CLIENT_SECRET:'cs', LWA_REFRESH_TOKEN:'rt', SP_SELLER_ID:'A1SELLER9999' });
const cfg=(env,o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3) ON CONFLICT(k) DO UPDATE SET v=excluded.v`)
  .bind('ui.settings', JSON.stringify({ at:new Date().toISOString(), settings:o||{} }), new Date().toISOString()).run();
const seed=async(env,n)=>{
  for(let i=0;i<n;i++){
    const jan='49023705'+String(10000+i).slice(-5);
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,seen_at,created_at,pick)
      VALUES (?1,'いろは商会',0,'NS2',?2,20000,'','新品',3000,9,'','即日',0,'h',?3,?3,1)`).bind(jan,'商品'+i,'2026-11-09T00:00:00Z').run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,checked_at,created_at) VALUES (?1,?2,'n','2026-11-09T00:00:00Z','2026-11-09T00:00:00Z')`)
      .bind(jan,'B0SEVEN'+String(100+i).slice(-3)).run();
  }
};
const kinds=()=>calls.map((c)=>/itemOffers/.test(c.url)?'price':/catalog|restrictions|feesEstimate/.test(c.url)?'other':'').filter(Boolean);

console.log('=== 値段だけを1回 ===');
{
  const env=env0(); await cfg(env,{ mwAutoMode:'100' }); await seed(env,30); calls=[];
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  console.log('   '+JSON.stringify({ ok:r.ok, price:r.price_n, left:r.left, calls:r.calls, stopped:r.stopped, note:r.note }));
  ok(r.ok&&r.kind==='cron7'&&r.price_n===30&&r.left===0,'★★★値段を取る（30件・残り0）');
  ok(kinds().every((k)=>k==='price')&&kinds().length===2,'★★★呼ぶのは getItemOffersBatch だけ（ASIN・可否・手数料は回さない）・20件ずつ');
  const pa=await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_amz WHERE price_at IS NOT NULL`).first();
  ok(+pa.n===30,'取った値段は price_at に入る（37分の回と同じ書き方）');
  const d=(await asJson(await worker.fetch(get('/mw/auto?limit=10'),env,{}))).body;
  const row=d.rows[0];
  ok(d.rows.length===1&&row.kind==='cron7'&&+row.price_n===30&&+row.left_n===0&&/7分の回（値段だけ）/.test(row.note)&&/値段の残り 0件/.test(row.note),'★★★/mw/auto に kind=cron7 で1行（値段の件数・残りの件数）');
  ok(!+row.asin_n&&!+row.rst_n&&!+row.fee_n,'ASIN・可否・手数料は0');
}
{
  const env=env0(); await cfg(env,{ mwAutoMode:'100' }); await seed(env,100); calls=[];
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  ok(r.price_n===80&&r.left===20&&r.calls===4,'★★1回は80件まで（37分の回と同じ件数）・残りは次の回');
}
console.log('=== ⚙ ===');
{
  const env=env0(); await cfg(env,{ mwAutoMode:'100', mwAuto7:false }); await seed(env,5); calls=[];
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  ok(r.ok&&r.stopped==='off'&&!calls.length,'★★★⚙ mwAuto7 がオフなら動かさない');
  const d=(await asJson(await worker.fetch(get('/mw/auto?limit=10'),env,{}))).body;
  ok(d.rows.length===1&&d.rows[0].kind==='cron7'&&d.rows[0].stopped==='off','オフの回も1行残す');
  const env2=env0(); await cfg(env2,{ mwAutoMode:'off' }); await seed(env2,5); calls=[];
  const r2=await W.jobMwAutoPrice(env2,{ deadline: Date.now()+60000 });
  ok(r2.stopped==='off'&&!calls.length,'⚙ の自動の取り直し（mwAutoMode）がオフなら、7分の回も動かさない');
  const env3=env0(); await cfg(env3,{ mwAutoMode:'100' }); await seed(env3,5); calls=[];
  const r3=await W.jobMwAutoPrice(env3,{ deadline: Date.now()+60000 });
  ok(r3.price_n===5,'★既定はオン（設定が無いとき）');
}
console.log('=== 37分の回と重ならない ===');
{
  const h=Date.UTC(2026,11,21,1,0,0);
  ok(W.mwAuto7Deadline(h+7*60000)===h+7*60000+W.MW_AUTO7_MS,'ふだんは始めてから持ち時間（'+W.MW_AUTO7_MS/1000+'秒）まで');
  ok(W.mwAuto7Deadline(h+29.5*60000)===h+30*60000&&W.MW_AUTO7_END_MIN===30,'★★★遅れて始まっても :30 までに終える（37分の回の前）');
  ok(W.mwAuto7Deadline(h+37*60000)<h+37*60000,':30 を過ぎて始まったら、締め切りはもう過ぎている（動かない）');
  const env=env0(); await cfg(env,{ mwAutoMode:'100' }); await seed(env,5); calls=[];
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+3000 });
  ok(r.stopped==='late'&&!calls.length&&r.ok,'★★1回ぶんの時間が残っていなければ始めない（件数を減らす）');
  const env2=env0(); await cfg(env2,{ mwAutoMode:'100' }); await seed(env2,60); calls=[];
  const r2=await W.jobMwAutoPrice(env2,{ deadline: Date.now()+W.MW_PRICE_CALL_MS+2600+100 });
  ok(r2.price_n===20&&r2.left===40&&/time/.test(r2.stopped),'★★持ち時間が足りなければ件数を減らして終える');
}
console.log('=== Cron の並び（静的） ===');
{
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  const a=src.indexOf('async scheduled('), q15=src.indexOf('if (cron.indexOf("*/15") === 0)',a), q37=src.indexOf('if (cron.indexOf("37 ") === 0)',a);
  const p=src.indexOf('await jobMwAutoPrice(env',a), sub=src.indexOf('await jobSubAuto(env, {});',a), dly=src.indexOf('await jobMwDrop(env, { approve: true, src: "daily" });',a);
  const end=src.indexOf('export const __test',a);
  ok(p>q37&&p>sub&&p>dly&&p<end&&src.indexOf('jobMwAutoPrice(',p+10)<0,'★★★7分の回の**いちばん最後**（会員の配信・日次のあと）・15分と37分の回には入れない');
  ok(/WHERE kind='cron' ORDER BY id DESC LIMIT 1/.test(src.slice(src.indexOf('async function mwAutoMiss'),src.indexOf('async function mwAutoMiss')+800)),'37分の回が飛んだかの見張りは kind=cron だけを見る（7分の回で隠れない）');
  ok(/"mwAuto7",/.test(src.slice(src.indexOf('const SET_ADMIN_ONLY'),src.indexOf('const SET_LOG_MAX'))),'⚙ mwAuto7 は管理者だけが変えられる');
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/<input type="checkbox" id="mwAuto7" checked>/.test(html)&&/'mwAuto7',/.test(html.slice(html.indexOf('var ADV_AMZCHK'),html.indexOf('var ADV_AMZCHK')+2500)),'★⚙ のチェック（既定オン）・pj-sync に送る');
  ok(/'cron7'\?'<b>自動（毎時7分・値段だけ）<\/b>'/.test(html),'⚙ の記録に「自動（毎時7分・値段だけ）」と出す');
}
T.done();
