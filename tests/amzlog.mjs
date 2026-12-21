/* Worker：Amazon（SP-API）で取ったデータを、回ごとにファイル（R2）で残す（8.246・12/22 カジの依頼）
   ・getItemOffersBatch・searchCatalogItems を呼んだ回は、その回の全商品の結果を1つの CSV（1行＝1商品×状態）、元の応答を .json.gz に。
   ・呼んだが取れなかった商品も「失敗」の行に残す（出品が無いのと分ける）。
   ・D1（mw_amz）の動きは変えない。R2 に置けなくても値段の更新は止めない（notes に1行）。キー・トークンはファイルに入れない。
   ・30日より古い日は消す。/amz/log（一覧）・/amz/log/file（ダウンロード）は作業者キーでも見られる・キーが無ければ 401。
   **Amazon は本当には呼ばない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
import zlib from 'node:zlib';
const T=harness('Worker：Amazon 取得の記録を R2 にファイルで残す（8.246）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('amzlog');
W.SP_GAP.getItemOffersBatch=0;
const TOKEN='Atza|SECRET-ACCESS-TOKEN-9999', RT='Atzr|SECRET-REFRESH-8888', CS='client-secret-7777';

/* R2 の作り物（put／head／get／delete／list）。 */
function makeR2(opt){
  const m=new Map(); const o0=opt||{};
  return { m,
    async put(k,v,o){ if(o0.fail)throw new Error('r2 put failed (test)');
      const buf=typeof v==='string'?Buffer.from(v):Buffer.from(v instanceof ArrayBuffer?new Uint8Array(v):v);
      m.set(k,{ buf, o:o||{} }); return { key:k }; },
    async head(k){ return m.has(k)?{ key:k }:null; },
    async get(k){ const x=m.get(k); if(!x)return null; return { body:new Blob([x.buf]).stream(), size:x.buf.length }; },
    async delete(ks){ for(const k of [].concat(ks))m.delete(k); },
    async list(o){ const p=(o&&o.prefix)||'', d=o&&o.delimiter;
      const keys=[...m.keys()].filter((k)=>k.startsWith(p)).sort();
      if(d){ const set=new Set(); const objs=[];
        for(const k of keys){ const rest=k.slice(p.length); const i=rest.indexOf(d); if(i>=0)set.add(p+rest.slice(0,i+1)); else objs.push(k); }
        return { objects:objs.map((k)=>({ key:k, size:m.get(k).buf.length })), delimitedPrefixes:[...set], truncated:false }; }
      return { objects:keys.map((k)=>({ key:k, size:m.get(k).buf.length, customMetadata:(m.get(k).o||{}).customMetadata||{} })), delimitedPrefixes:[], truncated:false }; } };
}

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
/* CSV を読む（BOM・"..." の囲みに対応）。 */
function csvRows(t){
  t=t.replace(/^\ufeff/,''); const out=[]; let row=[], cur='', q=false;
  for(let i=0;i<t.length;i++){ const c=t[i];
    if(q){ if(c==='"'){ if(t[i+1]==='"'){ cur+='"'; i++; } else q=false; } else cur+=c; }
    else if(c==='"')q=true; else if(c===','){ row.push(cur); cur=''; }
    else if(c==='\r'){} else if(c==='\n'){ row.push(cur); out.push(row); row=[]; cur=''; } else cur+=c; }
  if(cur||row.length){ row.push(cur); out.push(row); }
  const head=out.shift(); return out.map((r)=>Object.fromEntries(head.map((h,i)=>[h,r[i]])));
}
const mwAmz=async(env)=>Object.fromEntries((await env.DB.prepare(`SELECT jan, price, basis, low, buybox, new_n, low_n, amz, fba_n, err FROM mw_amz ORDER BY jan`).all()).results.map((r)=>[r.jan,r]));

console.log('=== ① 7分の回（値段だけ）：45件・2回めの呼び出しは失敗 ===');
let envA, csvA, keyA, dbA;
{
  const R2=makeR2(); envA=env0({ AMZ_LOG:R2 }); await cfg(envA,{ mwAutoMode:'100' }); await seed(envA,45);
  mode={ fail2:true }; nCall=0; seen=[];
  const r=await W.jobMwAutoPrice(envA,{ deadline: Date.now()+60000 });
  console.log('   '+JSON.stringify({ price:r.price_n, calls:r.calls, note:r.note }));
  const keys=[...R2.m.keys()];
  console.log('   '+keys.join(' , '));
  const csvK=keys.find((k)=>/\.csv$/.test(k)), jsK=keys.find((k)=>/\.json\.gz$/.test(k));
  keyA=csvK;
  ok(keys.length===2&&!!csvK&&!!jsK,'★★★1つの回で CSV と .json.gz の2つ');
  const jst=new Date(Date.now()+9*3600000).toISOString();
  ok(/^amz\/\d{4}-\d{2}-\d{2}\/\d{4}_mw-auto7\.csv$/.test(csvK)&&csvK.slice(4,14)===jst.slice(0,10),'★★★名前は amz/YYYY-MM-DD/HHmm_回の種類.csv（日本時間）');
  ok(jsK===csvK.replace(/\.csv$/,'.json.gz'),'JSON も同じ回の名前');
  csvA=R2.m.get(csvK).buf.toString('utf8');
  const rows=csvRows(csvA);
  const head=csvA.replace(/^\ufeff/,'').split('\r\n')[0];
  ok(head==='取得時刻,回の種類,API,JAN,ASIN,状態,結果,最安値,最安の本体,送料,最安の人数,出品者数,すぐ発送の最安値,Amazon本体,FBA数,カートの値段,新品の出品数,安い順の出品,失敗した理由','★★★列：取得時刻・回の種類・JAN・ASIN・状態・最安値・本体・送料・人数・出品者数・すぐ発送・Amazon本体・FBA・カート・新品の出品数・安い順の出品・失敗した理由');
  const cnt={}; for(const x of rows)cnt[x['結果']]=(cnt[x['結果']]||0)+1;
  console.log('   '+JSON.stringify(cnt));
  ok(rows.length===45&&r.price_n===45,'★★★CSV の行数＝その回の件数（取れた＋出品なし＋失敗＝45）');
  ok(cnt['失敗']>=20&&rows.filter((x)=>x['結果']==='失敗'&&/HTTP 500/.test(x['失敗した理由'])).length===20,'★★★呼んだが取れなかった20件（2回めの呼び出し）は「失敗」と理由（HTTP 500）');
  ok(rows.some((x)=>x['結果']==='失敗'&&/400.*InvalidInput/.test(x['失敗した理由'])),'★★商品ごとのエラー（400）も「失敗」と理由');
  ok(rows.some((x)=>x['結果']==='出品なし'&&x['出品者数']==='0'&&x['最安値']===''),'★★★出品が無い商品は「出品なし」（失敗と分ける）');
  const md=R2.m.get(csvK).o.customMetadata;
  ok(+md.rows===45&&+md.fail===cnt['失敗']&&+md.ok===cnt['取れた']&&+md.none===cnt['出品なし']&&md.kind==='mw-auto7','ファイルの印（件数・失敗数・種類）');
  dbA=await mwAmz(envA);
  const okRows=rows.filter((x)=>x['結果']==='取れた');
  ok(okRows.length>0&&okRows.every((x)=>String(dbA[x.JAN].low)===x['最安値']),'★★★CSV の最安値＝同じ JAN の mw_amz.low（'+okRows.length+'件）');
  const one=okRows.find((x)=>x.JAN===janOf(0));
  console.log('   '+JSON.stringify(one));
  ok(one&&one.ASIN===asinOf(0)&&one['状態']==='新品'&&one['最安値']==='8950'&&one['最安の本体']==='8600'&&one['送料']==='350'&&one['最安の人数']==='1'
    &&one['出品者数']==='3'&&one['すぐ発送の最安値']==='8950'&&one['Amazon本体']==='あり'&&one['FBA数']==='1'&&one['カートの値段']==='9200'&&one['新品の出品数']==='0'
    &&one['安い順の出品']==='8950(new) / 9100(new) / 12000(new)'&&one['回の種類']==='mw-auto7'&&one.API==='getItemOffersBatch','★★1行の中身（最安＝本体＋送料・すぐ発送・Amazon 本体・FBA・カート・安い順）');
  const gz=zlib.gunzipSync(R2.m.get(jsK).buf).toString('utf8');
  const js=JSON.parse(gz);
  ok(Array.isArray(js)&&js.length===3&&js[1].status===500&&js[0].response&&Array.isArray(js[0].response.responses)&&js[0].request&&js[0].request.requests.length===20,'★★★元の応答（JSON）：呼び出しごと（要求・状態・応答）');
  const all=csvA+gz;
  ok(!all.includes(TOKEN)&&!all.includes(RT)&&!all.includes(CS)&&!/access_token|x-amz-access-token/.test(all),'★★★キー・トークンはファイルに入れない');
  ok(seen.some((s)=>s.h.includes(TOKEN)),'（Amazon には本当のトークンで呼んでいる）');
}

console.log('=== ② R2 が無い・R2 に置けない：値段の更新は止めない ===');
for(const [lab,extra,re] of [['保存先が無い',{},/保存先（R2 の pj-amz-log）が無い/],['置けない',{ AMZ_LOG:makeR2({ fail:true }) },/ファイルにできなかった（値段の更新は済み）/]]){
  const env=env0(extra); await cfg(env,{ mwAutoMode:'100' }); await seed(env,45);
  mode={ fail2:true }; nCall=0;
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  const db=await mwAmz(env);
  ok(r.ok&&r.price_n===45&&JSON.stringify(db)===JSON.stringify(dbA),'★★★'+lab+'ときも mw_amz は同じに更新される');
  const run=await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind='mw-auto7' ORDER BY id DESC LIMIT 1`).first();
  ok(re.test(String(run&&run.note)),'★★'+lab+'ことは run.notes に1行');
}

console.log('=== ③ 37分の回（手で押した回）・同じ分の2回め ===');
{
  const R2=makeR2(); const env=env0({ AMZ_LOG:R2 }); await cfg(env,{ mwAutoMode:'100' }); await seed(env,3);
  mode={}; nCall=0;
  const fixed=new Date('2026-12-21T15:37:10Z').toISOString();
  const run=W.newRun('mw-auto'); run.amzKind='mw-auto-cron'; run.startedAt=fixed;
  await W.amazonLowest(env,run,[{ asin:asinOf(0), cond:'new' },{ asin:asinOf(1), cond:'new' }]);
  await W.saveRun(env,run);
  const run2=W.newRun('mw-auto'); run2.amzKind='mw-auto-cron'; run2.startedAt=fixed;
  await W.amazonLowest(env,run2,[{ asin:asinOf(2), cond:'new' }]);
  await W.saveRun(env,run2);
  const keys=[...R2.m.keys()].sort();
  console.log('   '+keys.join(' , '));
  ok(keys.includes('amz/2026-12-22/0037_mw-auto-cron.csv'),'★★★日本時間の日付と時刻（12/22 00:37）');
  ok(keys.includes('amz/2026-12-22/003710_mw-auto-cron.csv'),'同じ分に同じ種類の回があれば秒まで付ける（上書きしない）');
  const rows=csvRows(R2.m.get('amz/2026-12-22/0037_mw-auto-cron.csv').buf.toString('utf8'));
  ok(rows.length===2&&rows[0].JAN===janOf(0)&&rows[1].JAN===janOf(1),'★★JAN が分からない回（ASIN だけ）は mw_amz の JAN で埋める');
  const run3=W.newRun('x'); await W.saveRun(env,run3);
  ok([...R2.m.keys()].length===4,'Amazon を呼ばなかった回はファイルを作らない');
  const r4=W.newRun('pricing'); const r5=await W.spCall(env,r4,'/batches/products/pricing/v0/itemOffers',{ method:'POST', label:'getItemOffersBatch',
    body:JSON.stringify({ requests:[{ uri:'/products/pricing/v0/items/'+asinOf(0)+'/offers', method:'GET', MarketplaceId:'A1VC38T7YXB528', ItemCondition:'New', CustomerType:'Consumer' }] }) });
  ok(r5.ok&&!('raw' in r5)&&!('rawJson' in r5)&&Object.keys(r4).indexOf('amzLog')<0,'呼ぶ側に返す形は今までどおり（原文は持たせない・run に見える項目を増やさない）');
}

console.log('=== ④ searchCatalogItems ===');
{
  const run=W.newRun('mw-auto'); const L=W.amzLogOf(run);
  const items=[{ asin:'B0CAT00001', identifiers:[{ identifiers:[{ identifierType:'EAN', identifier:'4902370500001' }] }] }];
  W.amzLogCatalogRows(L,'2026-12-21T00:00:00Z','/catalog/2022-04-01/items?identifiers=4902370500001%2C4902370500002&identifiersType=EAN',{ ok:true, status:200, data:{ items } });
  W.amzLogCatalogRows(L,'2026-12-21T00:00:00Z','/catalog/2022-04-01/items?identifiers=4902370500003&identifiersType=EAN',{ ok:true, status:200, data:{ items:[] } });
  W.amzLogCatalogRows(L,'2026-12-21T00:00:00Z','/catalog/2022-04-01/items?identifiers=4902370500004&identifiersType=EAN',{ ok:false, status:429, quota:true, err:'QuotaExceeded' });
  W.amzLogCatalogRows(L,'2026-12-21T00:00:00Z','/catalog/2022-04-01/items?identifiers=B0CAT00009&identifiersType=ASIN',{ ok:true, status:200, data:{ items:[{ asin:'B0CAT00009' }] } });
  const rows=csvRows(W.amzLogCsv(L.rows,'mw-auto-cron'));
  console.log('   '+rows.map((x)=>x.JAN+':'+x.ASIN+':'+x['結果']+':'+x['失敗した理由']).join(' | '));
  ok(rows.length===5&&rows.every((x)=>x.API==='searchCatalogItems'&&x['状態']===''),'★★★要求した識別子ごとに1行（API の列で分かる）');
  ok(rows[0].ASIN==='B0CAT00001'&&rows[0]['結果']==='取れた'&&rows[1]['結果']==='見つからない'&&/まとめて引いた答えに無い/.test(rows[1]['失敗した理由']),'★★当たった JAN と、まとめて引いて当たらなかった JAN');
  ok(rows[2]['結果']==='見つからない'&&/カタログに無い/.test(rows[2]['失敗した理由'])&&rows[3]['結果']==='失敗'&&/HTTP 429（上限）/.test(rows[3]['失敗した理由']),'★★★「カタログに無い」と「取れなかった（429）」を分ける');
  ok(rows[4].ASIN==='B0CAT00009'&&rows[4]['結果']==='取れた','ASIN で引いた回');
}

console.log('=== ⑤ /amz/log・/amz/log/file（作業者キー） ===');
{
  const date=keyA.slice(4,14);
  const h=(k)=>({ 'X-PJ-Key':k });
  const st=(await asJson(await worker.fetch(new Request('https://x/amz/log?date='+date,{ headers:h('staff-key-123') }),envA,{}))).body;
  console.log('   '+JSON.stringify(st.runs[0]));
  const x=st.runs[0];
  ok(st.ok&&st.runs.length===1&&x.kind==='mw-auto7'&&x.rows===45&&x.fail>=20&&x.csv===keyA&&x.json===keyA.replace(/\.csv$/,'.json.gz')&&x.csv_size>0,'★★★作業者キーで、回の時刻・種類・件数・失敗数・CSV／JSON の場所');
  const no=await worker.fetch(new Request('https://x/amz/log?date='+date),envA,{});
  ok(no.status===401,'★★★キーが無ければ 401');
  const f=await worker.fetch(new Request('https://x/amz/log/file?key='+encodeURIComponent(keyA),{ headers:h('staff-key-123') }),envA,{});
  const ft=Buffer.from(await f.arrayBuffer()).toString('utf8');
  ok(f.status===200&&/attachment; filename="/.test(f.headers.get('content-disposition')||'')&&ft===csvA,'★★★CSV をそのまま返す（ダウンロード）');
  const fj=await worker.fetch(new Request('https://x/amz/log/file?key='+encodeURIComponent(keyA.replace(/\.csv$/,'.json.gz')),{ headers:h('staff-key-123') }),envA,{});
  ok(fj.status===200&&/gzip/.test(fj.headers.get('content-type')||''),'JSON（gzip）も返す');
  const bad=await worker.fetch(new Request('https://x/amz/log/file?key='+encodeURIComponent('../secret'),{ headers:h('staff-key-123') }),envA,{});
  ok(bad.status===400,'決まった形の名前のほかは返さない');
  const nof=await worker.fetch(new Request('https://x/amz/log/file?key='+encodeURIComponent(keyA)),envA,{});
  ok(nof.status===401,'★ファイルもキーが無ければ 401');
  const nb=(await asJson(await worker.fetch(new Request('https://x/amz/log',{ headers:h('k') }),env0(),{}))).body;
  ok(nb.ok===false&&nb.error==='no_bucket','保存先が無いときはそう答える');
}

console.log('=== ⑥ 30日より古い日は消す ===');
{
  const R2=makeR2(); const env=env0({ AMZ_LOG:R2 });
  const now=Date.parse('2026-12-22T03:00:00Z');   // 日本時間 12/22 12:00
  for(const d of ['2026-11-20','2026-11-21','2026-11-22','2026-11-23','2026-12-22'])
    for(const f of ['0037_mw-auto-cron.csv','0037_mw-auto-cron.json.gz','0107_pricing-hot.csv'])await R2.put('amz/'+d+'/'+f,'x');
  await R2.put('other/keep.txt','x');
  const r=await W.amzLogPrune(env,now);
  const left=[...R2.m.keys()].map((k)=>k.slice(0,14)).filter((k)=>/^amz/.test(k));
  console.log('   '+JSON.stringify(r)+' '+[...new Set(left)].join(','));
  ok(r.deleted===6&&!left.some((k)=>k<'amz/2026-11-22'),'★★★30日より前（11/22 より前）の日を消す');
  ok(left.filter((k)=>k==='amz/2026-11-22').length===3&&left.filter((k)=>k==='amz/2026-12-22').length===3&&R2.m.has('other/keep.txt'),'30日以内と、amz/ のほかは消さない');
  const src=(await import('node:fs')).readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/try \{ await amzLogPrune\(env, Date\.now\(\)\); \}/.test(src),'毎時7分の回で消す');
}
T.done();
