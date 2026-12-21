/* Worker：Amazon（SP-API）の取得結果は R2 にファイルで残さない（12/22 カジ：8.246 の R2 保存は取りやめ）
   ・getItemOffersBatch・searchCatalogItems の結果は回の中で行に集める（8.247 の Drive 書き出し用・メモリだけ）。
   ・R2（AMZ_LOG・pj-amz-log）には触らない。run.notes に「保存先が無い」などの行は出さない。
   ・D1（mw_amz）の動きは変えない。/amz/log・/amz/log/file は無い。デプロイで R2 を結び付けない。
   **Amazon は本当には呼ばない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
import fs from 'node:fs';
const T=harness('Worker：Amazon の取得結果を R2 に残さない（8.246 取りやめ）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('amzlog');
W.SP_GAP.getItemOffersBatch=0;
const TOKEN='Atza|SECRET-ACCESS-TOKEN-9999', RT='Atzr|SECRET-REFRESH-8888', CS='client-secret-7777';

/* R2 の作り物：触られたら数える（触られないことを確かめる）。 */
function makeR2(){ const t={ n:0 }; const f=async()=>{ t.n++; return null; };
  return { t, put:f, head:f, get:f, delete:f, list:f }; }

/* 値段の応答の作り物：JAN の末尾で中身を変える。 */
let mode={ fail2:false }, nCall=0;
const offersOf=(a)=>{
  const i=+a.slice(-3);
  if(i%7===3)return { kind:'none', body:{ payload:{ ASIN:a, Summary:{ TotalOfferCount:0 }, Offers:[] } } };
  if(i%7===5)return { kind:'err', status:{ statusCode:400 }, body:{ errors:[{ code:'InvalidInput', message:'bad asin' }] } };
  return { kind:'ok', body:{ payload:{ ASIN:a, Summary:{ TotalOfferCount:3, BuyBoxPrices:[{ condition:'New', LandedPrice:{ Amount:9200 } }] },
    Offers:[
      { SubCondition:'new', SellerId:'AN1VRQENFRJN5', IsFulfilledByAmazon:true, ListingPrice:{ Amount:9000+i }, Shipping:{ Amount:0 },
        ShippingTime:{ maximumHours:24, availabilityType:'NOW' } },
      { SubCondition:'new', IsFulfilledByAmazon:false, ListingPrice:{ Amount:8500+i }, Shipping:{ Amount:350 } },
      { SubCondition:'new', IsFulfilledByAmazon:false, ListingPrice:{ Amount:12000 }, Shipping:{ Amount:0 } } ] } } };
};
let seen=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:TOKEN, expires_in:3600 }),{status:200});
  seen.push({ url, h:JSON.stringify(o.headers||{}) });
  if(/batches\/products\/pricing\/v0\/itemOffers/.test(url)){
    nCall++;
    if(mode.fail2&&nCall===2)return new Response(JSON.stringify({ errors:[{ code:'InternalFailure', message:'We encountered an internal error' }] }),{status:500});
    const reqs=(JSON.parse(String(o.body||'{}')).requests)||[];
    return new Response(JSON.stringify({ responses:reqs.map((q)=>{
      const a=(/\/items\/([A-Z0-9]{10})\/offers/.exec(String(q.uri||''))||[])[1]||'';
      const x=offersOf(a);
      return { request:q, status:x.status||{ statusCode:200 }, body:x.body };
    }) }),{status:200});
  }
  throw new Error('想定外の通信: '+url);
};
const env0=(extra)=>makeEnv(Object.assign({ STAFF_KEY:'staff-key-123', LWA_CLIENT_ID:'ci', LWA_CLIENT_SECRET:CS, LWA_REFRESH_TOKEN:RT, SP_SELLER_ID:'A1SELLER9999' },extra||{}));
const cfg=(env,o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3) ON CONFLICT(k) DO UPDATE SET v=excluded.v`)
  .bind('ui.settings', JSON.stringify({ at:new Date().toISOString(), settings:o||{} }), new Date().toISOString()).run();
const janOf=(i)=>'49023705'+String(10000+i).slice(-5);
const asinOf=(i)=>'B0SEVEN'+String(100+i).slice(-3);
const seed=async(env,n)=>{
  for(let i=0;i<n;i++){
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,seen_at,created_at,pick)
      VALUES (?1,'いろは商会',0,'NS2',?2,20000,'','新品',3000,9,'','即日',0,'h',?3,?3,1)`).bind(janOf(i),'商品'+i,'2026-11-09T00:00:00Z').run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,checked_at,created_at) VALUES (?1,?2,'n','2026-11-09T00:00:00Z','2026-11-09T00:00:00Z')`)
      .bind(janOf(i),asinOf(i)).run();
  }
};
const mwAmz=async(env)=>Object.fromEntries((await env.DB.prepare(`SELECT jan, price, basis, low, buybox, new_n, low_n, amz, fba_n, err FROM mw_amz ORDER BY jan`).all()).results.map((r)=>[r.jan,r]));

console.log('=== ① 7分の回（値段だけ）：45件・2回めの呼び出しは失敗 ===');
let dbA;
for(const [lab,withR2] of [['R2 の結び付けが無い',false],['R2 が結び付いていても',true]]){
  const R2=makeR2(); const env=env0(withR2?{ AMZ_LOG:R2 }:{}); await cfg(env,{ mwAutoMode:'100' }); await seed(env,45);
  mode={ fail2:true }; nCall=0; seen=[];
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  const db=await mwAmz(env);
  if(!dbA)dbA=db;
  const run=await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind='mw-auto7' ORDER BY id DESC LIMIT 1`).first();
  const note=String(run&&run.note||'');
  console.log('   '+lab+'：'+JSON.stringify({ price:r.price_n, calls:r.calls, r2:R2.t.n }));
  ok(r.ok&&r.price_n===45&&Object.keys(db).length===45,'★★★'+lab+'：値段の更新は今までどおり（45件）');
  ok(JSON.stringify(db)===JSON.stringify(dbA),'★★'+lab+'：mw_amz の中身は同じ');
  ok(!/保存先|pj-amz-log|R2|取得の記録/.test(note),'★★★'+lab+'：run.notes に「保存先が無い」などの行が出ない');
  ok(R2.t.n===0,'★★★'+lab+'：R2 には触らない');
  ok(seen.every((x)=>!/r2|cloudflarestorage/i.test(x.url)),'外へは Amazon だけ');
}

console.log('=== ② 回の中の行（8.247 の Drive 用）は今までどおり集める ===');
{
  const env=env0(); await cfg(env,{ mwAutoMode:'100' }); await seed(env,3);
  mode={}; nCall=0;
  const run=W.newRun('mw-auto'); run.amzKind='mw-auto-cron';
  await W.amazonLowest(env,run,[{ asin:asinOf(0), cond:'new' },{ asin:asinOf(1), cond:'new' }]);
  const L=run.amzLog;
  ok(L&&L.rows.length===2&&L.calls===1&&L.rows.every((x)=>x.api==='getItemOffersBatch')&&L.rows[0].res==='取れた'&&L.rows[1].res==='出品なし','★★★商品ごとの行（取れた・出品なし／呼び出し1回）');
  ok(!('rawN' in L)&&!('w' in L)&&!('buf' in L),'★★元の応答（JSON）は持たない');
  ok(Object.keys(run).indexOf('amzLog')<0,'run に見える項目は増やさない');
  await W.saveRun(env,run);
  ok(!run.amzLog,'回の終わりで行を手放す');
  const sr=await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind='mw-auto' ORDER BY id DESC LIMIT 1`).first();
  ok(!/保存先|pj-amz-log|R2/.test(String(sr&&sr.note||'')),'★★saveRun でも R2 の行は出ない');
  const r4=W.newRun('pricing'); const r5=await W.spCall(env,r4,'/batches/products/pricing/v0/itemOffers',{ method:'POST', label:'getItemOffersBatch',
    body:JSON.stringify({ requests:[{ uri:'/products/pricing/v0/items/'+asinOf(0)+'/offers', method:'GET', MarketplaceId:'A1VC38T7YXB528', ItemCondition:'New', CustomerType:'Consumer' }] }) });
  ok(r5.ok&&!('raw' in r5)&&!('rawJson' in r5),'★★呼ぶ側に返す形は今までどおり（原文は持たせない）');
}

console.log('=== ③ searchCatalogItems の行 ===');
{
  const run=W.newRun('mw-auto'); const L=W.amzLogOf(run);
  const items=[{ asin:'B0CAT00001', identifiers:[{ identifiers:[{ identifierType:'EAN', identifier:'4902370500001' }] }] }];
  W.amzLogCatalogRows(L,'2026-12-21T00:00:00Z','/catalog/2022-04-01/items?identifiers=4902370500001%2C4902370500002&identifiersType=EAN',{ ok:true, status:200, data:{ items } });
  W.amzLogCatalogRows(L,'2026-12-21T00:00:00Z','/catalog/2022-04-01/items?identifiers=4902370500004&identifiersType=EAN',{ ok:false, status:429, quota:true, err:'QuotaExceeded' });
  const rows=L.rows;
  ok(rows.length===3&&rows[0].asin==='B0CAT00001'&&rows[0].res==='取れた'&&rows[1].res==='見つからない'&&rows[2].res==='失敗'&&/HTTP 429（上限）/.test(rows[2].why),'★★要求した識別子ごとに1行（取れた・見つからない・失敗）');
}

console.log('=== ④ /amz/log は無い・R2 の処理と設定が残っていない ===');
{
  const env=env0({ AMZ_LOG:makeR2() });
  const h={ 'X-PJ-Key':'staff-key-123' };
  for(const u of ['/amz/log?date=2026-12-22','/amz/log/file?key=amz/2026-12-22/0037_mw-auto-cron.csv']){
    const res=await worker.fetch(new Request('https://x'+u,{ headers:h }),env,{});
    ok(res.status!==200,'★★'+u.split('?')[0]+' は答えない（'+res.status+'）');
  }
  for(const k of ['amzLogFlush','amzLogPrune','amzLogList','amzLogFile','amzLogCsv','AMZ_LOG_COLS'])ok(!(k in W),k+' は無い');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(!/env\.AMZ_LOG\b/.test(src)&&!/amzLogPrune|amzLogFlush/.test(src),'★★★worker に R2 へ書く処理が無い');
  ok(!/保存先（R2/.test(src),'★★★「保存先が無い」の行が無い');
  const toml=fs.readFileSync(new URL('../proxy-sync/wrangler.toml',import.meta.url),'utf8');
  ok(!/r2_buckets|AMZ_LOG|pj-amz-log/.test(toml),'★★★wrangler.toml に R2 の結び付けが無い');
  const wf=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(!/r2_buckets|r2 bucket|pj-amz-log|AMZ_LOG/.test(wf),'★★★デプロイで R2 を作らない・結び付けない');
  ok(/put GOOGLE_SA_KEY/.test(wf)&&/put GDRIVE_AMZ_FILE_ID/.test(wf),'★★Drive の鍵（8.247）の登録は残す');
  ok(/gdriveAmzExport\(env, run, L\)/.test(src),'★★Drive への書き出し（8.247）は残す');
}
T.done();
