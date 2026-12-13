/* Worker・点検：MW で買えない W- を Amazon の新品で数量1のまま出す（下見）・数量0の点検（8.222・カジの依頼・12/13）

   ・cat_find「mw zero why [ItemID …]」… 数量0の W- の、いまの MW の状態・0にした理由・Amazon の値段の古さ（読むだけ）
   ・cat_find「mw amz plan」… 数量0の W- のうち MW で買えない品（行が無い・欠品・在庫0・出荷日数 99）を、
     いま Amazon の出品を取り直して、Amazon 本体か、すぐ発送の出品者の新品の最安値で計算する（下見・eBay は書き換えない）
     ・予約品（発売日が今日＋2日以降・未定）は数量0のまま
     ・Amazon に本体・すぐ発送の新品が無い品（予約・取り寄せだけ）は数量0のまま
     ・今の売値で下限利益を割らなければそのまま、割るなら目標利益の売値に直して数量1
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('MW で買えない W- を Amazon の新品で数量1（下見）・数量0の点検（8.222）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwamzplan');
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
const SELF='AN1VRQENFRJN5';
const off=(p,o)=>Object.assign({ SubCondition:'new', ListingPrice:{ Amount:p }, Shipping:{ Amount:0 }, SellerId:'S1', IsFulfilledByAmazon:false,
  ShippingTime:{ minimumHours:24, maximumHours:48, availabilityType:'NOW' } },o||{});
/* ASIN ごとの Amazon の出品（作り物）。 */
const OFF={
  B0GONE0001:[ off(4200,{ SellerId:SELF, ShippingTime:{ maximumHours:0, availabilityType:'NOW' } }), off(3900,{ ShippingTime:{ maximumHours:240, availabilityType:'NOW' } }) ],
  B0GONE0002:[ off(5000,{ IsFulfilledByAmazon:true, ShippingTime:{ maximumHours:24, availabilityType:'NOW' } }) ],
  B0PRE00003:[ off(6000,{ SellerId:SELF }) ],
  B0FUT00004:[ off(3000,{ SellerId:SELF, ShippingTime:{ availabilityType:'FUTURE_WITH_DATE', availableDate:'2027-02-01' } }) ],
  B0NOROW005:[ off(2500,{ IsFulfilledByAmazon:true }) ],
  B0SHIP9906:[ off(3500,{ IsFulfilledByAmazon:true }) ],
  B0MWOK0007:[ off(1000,{ SellerId:SELF }) ],
};
let ebay=[], asked=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/batches\/products\/pricing\/v0\/itemOffers/.test(url)){
    const b=JSON.parse(String(o.body||'{}'));
    return new Response(JSON.stringify({ responses:(b.requests||[]).map((r)=>{ const a=/items\/([A-Z0-9]{10})\//.exec(r.uri)[1]; asked.push(a);
      return { request:{ uri:r.uri, ItemCondition:r.ItemCondition }, body:{ payload:{ ASIN:a, Offers:OFF[a]||[], Summary:{ TotalOfferCount:(OFF[a]||[]).length } } } }; }) }),{ status:200 });
  }
  if(/ws\/api\.dll|sell\/inventory|sell\/account/.test(url)){ ebay.push(url); return new Response('<x><Ack>Success</Ack></x>',{status:200}); }
  if(/discord/.test(url))return new Response(null,{status:204});
  return new Response('{}',{status:200});
};

console.log('=== ① Amazon 本体か、すぐ発送の出品者の新品の最安値 ===');
{
  const a=W.amzNowOf(OFF.B0GONE0001,'new');
  ok(a.low===4200&&a.self===1&&a.n===1,'★★★発送まで240時間の出品者（安い）は入れず、Amazon 本体の値段');
  const b=W.amzNowOf(OFF.B0FUT00004,'new');
  ok(b.low===0&&b.n===0,'★★★予約（FUTURE_WITH_DATE）の Amazon 本体は入れない');
  const c=W.amzNowOf(OFF.B0GONE0002,'new');
  ok(c.low===5000&&c.fba===1,'FBA（24時間以内に発送）は入れる');
  const d=W.amzNowOf([off(1000,{ SubCondition:'used_good' }), off(1500)],'new');
  ok(d.low===1500,'中古は入れない');
  const e=W.amzNowOf([{ SubCondition:'new', ListingPrice:{ Amount:2000 }, Shipping:{ Amount:300 }, SellerId:'S9' }],'new');
  ok(e.low===2300,'発送の情報が無い出品は「すぐ発送」とみなす（送料込み）');
}

/* 出品（数量0の W-）と MW・Amazon の控え。 */
const now=new Date().toISOString();
const J={ gone:'4900000000011', gone2:'4900000000028', pre:'4900000000035', fut:'4900000000042', norow:'4900000000059', s99:'4900000000066', mwok:'4900000000073', live:'4900000000080' };
const ASIN={ gone:'B0GONE0001', gone2:'B0GONE0002', pre:'B0PRE00003', fut:'B0FUT00004', norow:'B0NOROW005', s99:'B0SHIP9906', mwok:'B0MWOK0007', live:'B0LIVE0008' };
let n=0;
for(const k of Object.keys(J)){
  const qty=k==='live'?1:0, price=k==='gone'?60:25;
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,ebay_ship_profile,weight_g,dropship,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,?5,?6,'W2000',150,1,'x')`).bind(ASIN[k],'Test Game '+k+' Japan','W-'+J[k],'96028380'+String(7540+(++n)),qty,price).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,low,price_at,checked_at,amz,new_n) VALUES (?1,?2,?3,5000,4000,'2026-12-01T00:00:00Z','x',0,1)`)
    .bind(J[k],ASIN[k],'テストのゲーム '+k).run();
  if(k==='norow')continue;
  const gone=(k==='gone'||k==='gone2'||k==='pre'||k==='fut')?'2026-12-10T00:00:00Z':null;
  const rel=k==='pre'?'2027-03-01':'2024-01-01';
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,name,wholesale,stock,ship_days,ship_text,gone_at,pick,rel_ymd,release,note,cond,list_price,row_hash,seen_at,created_at)
    VALUES (?1,'M1',0,?2,3000,?3,?4,?5,?6,1,?7,'','','新品',5000,'h','x','x')`)
    .bind(J[k],'テストのゲーム '+k,k==='s99'||k==='mwok'||k==='live'?5:0,k==='s99'?99:2,k==='s99'?'':'2~3営業日',gone,rel).run();
}
await asJson(await worker.fetch(new Request('https://x/settings',{ method:'POST', headers:{'X-PJ-Key':'k','content-type':'application/json'},
  body:JSON.stringify({ at:new Date(Date.now()+5000).toISOString(), settings:{ fx:150, fxc:2, fee:13.6, intlFee:1.35, feeTax:10, fixed:0.4, pack:150, shipCharge:15, usTaxRate:8, baseProfit:800, saleRate:15, targetMode:'auto', mwShipFee:176 } }) }),env));

console.log('=== ② mw amz plan（下見）===');
{
  ebay=[]; asked=[];
  const amz0=JSON.stringify((await env.DB.prepare(`SELECT jan, low, price_at FROM mw_amz ORDER BY jan`).all()).results);
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','mw amz plan','x')`).run();
  await W.jobCatFindKick(env);
  const v=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_AMZ_PLAN).first()).v);
  const by={}; for(const x of v.rows.concat(v.skip))by[x.jan]=x;
  console.log('   '+JSON.stringify({ n:v.n, kinds:v.kinds, done:v.done, rows:v.rows.map((x)=>x.jan.slice(-2)+':'+x.act+':'+x.to+':'+x.profit) }));
  ok(v.done&&v.n.zero===7&&v.n.cand===6&&v.n.mw_ok===1,'★★数量0の W- のうち MW で買えない品（行が無い・欠品・出荷日数 99）だけを見る（MW で買える品は今までの決まり）');
  ok(by[J.gone].act==='restock'&&by[J.gone].to>25||by[J.gone].act==='relist','MW で欠品・Amazon 本体の新品 → 数量1');
  const g=by[J.gone];
  ok(g.act&&g.self===1&&g.profit>0&&g.cost===4200,'★★★仕入れ値は Amazon 本体（すぐ発送）の値段（240時間の安い出品者は使わない）・見込みの利益はプラス');
  ok(by[J.gone2].act&&by[J.gone2].fba===1,'FBA の新品 → 数量1');
  ok(by[J.norow].act&&by[J.s99].act,'★★MW に行が無い品・出荷日数 99 の品も、Amazon にすぐ発送の新品があれば数量1');
  ok(!by[J.pre].act&&/予約品（発売日 2027-03-01）/.test(by[J.pre].why),'★★★発売日が今日＋2日以降の予約品は Amazon にあっても数量0のまま');
  ok(!by[J.fut].act&&/本体・すぐ発送の新品がありません/.test(by[J.fut].why),'★★Amazon が予約（後日発送）だけなら数量0のまま');
  ok(!by[J.mwok]&&!by[J.live],'MW で買える品・数量1以上の品は下見に入れない');
  const r=by[J.gone];
  ok((r.act==='relist'&&r.to===r.now)||(r.act==='restock'&&r.to>=r.floor),'今の売値で下限を割らなければそのまま・割るなら目標利益の売値');
  ok(ebay.length===0,'★★★eBay には何も送らない（下見）');
  const amz1=JSON.stringify((await env.DB.prepare(`SELECT jan, low, price_at FROM mw_amz ORDER BY jan`).all()).results);
  ok(amz0===amz1,'控え（mw_amz）も変えない');
  const it=await env.DB.prepare(`SELECT SUM(ebay_qty) AS q FROM items`).first();
  ok(it.q===1,'pj の出品の数量も変えない');
  ok(asked.indexOf(ASIN.mwok)<0&&asked.indexOf(ASIN.live)<0,'MW で買える品の Amazon は聞かない');
  const k=await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_AMZ_PLAN_KICK).first();
  ok(!k||!k.v,'見終わったら印を消す');

  const { mwAmzPlanReport }=await import('../proxy-sync/mwamz-diag.mjs');
  const rep=mwAmzPlanReport(v), log=rep.lines.join('\n'), dis=rep.discord.join('\n');
  ok(/数量1に戻る：4件/.test(log)&&/予約品 1件/.test(log)&&/本体・すぐ発送の新品なし 1件/.test(log),'ログに件数と内訳');
  ok(log.indexOf('Test Game')<0&&!/96028380\d{4}/.test(log)&&log.indexOf('¥4,200')<0&&/…75\d\d/.test(log),'★★★ログに英題・ItemID の全桁・Amazon の仕入れ値を出さない');
  ok(/今 \$\d+\.\d\d → \$\d+\.\d\d/.test(log)&&/見込みの利益 ¥/.test(log),'ログに今の売値・新しい売値・見込みの利益');
  ok(dis.indexOf('Test Game gone Japan')>=0&&/ItemID 96028380\d{4}/.test(dis),'社内の Discord には英題と ItemID');
}

console.log('=== ③ 60件ずつ進める（15分ごとの回）===');
{
  ok(W.MW_AMZ_PLAN_STEP===60,'1回に60件（Amazon の呼び出しは3回）');
  const r=await W.mwAmzPlanTick(env,false);
  ok(r.skip==='no_kick','印が無ければ何もしない');
}

console.log('=== ④ 点検「mw zero why」（読むだけ）===');
{
  const D=await import('../proxy-sync/mwamz-diag.mjs');
  /* MW にある品（mwok）は手で直した出品・eBay で売れた記録つき。 */
  const mo=await env.DB.prepare(`SELECT ebay_item_id AS id FROM items WHERE ebay_sku=?1`).bind('W-'+J.mwok).first();
  await env.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES (?1,'手','x','x')`).bind(mo.id).run();
  await env.DB.prepare(`INSERT INTO orders (channel,order_id,sku,qty,ordered_at,created_at) VALUES ('ebay','O-1',?1,1,'2026-12-12T01:00:00Z','x')`).bind('W-'+J.mwok).run().catch((e)=>console.log('   orders: '+e.message));
  const a=(await env.DB.prepare(D.MW_ZERO_SQL).all()).results;
  const ids=['960283807541','960283807545','111111111'];
  const b=(await env.DB.prepare(D.zeroIdsSql(ids)).all()).results;
  const rep=D.mwZeroWhyReport(a,ids,b,Date.now()), log=rep.lines.join('\n'), dis=rep.discord.join('\n');
  console.log(log.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/数量0の W- の出品（ItemID あり）：7件/.test(log)&&/MW で欠品 4件/.test(log)&&/MW に行が無い 1件/.test(log)&&/MW の出荷日数 99 1件/.test(log),'★★数量0の件数と MW の状態の内訳');
  ok(/Amazon：新品あり（24時間より古い） 7件/.test(log),'Amazon の値段の古さ（24時間）');
  ok(/ItemID …7541　JAN …0011　数量 0　MW で欠品/.test(log)&&/ItemID …1111　pj の出品の控えにありません/.test(log),'指定の ItemID ごとの状態');
  ok(log.indexOf('Test Game')<0&&dis.indexOf('Test Game gone Japan')>=0&&dis.indexOf('960283807541')>=0,'英題・全桁は Discord にだけ');
  ok(/MW にあり（ほかの理由で0）：1件/.test(log)&&new RegExp('ItemID …'+mo.id.slice(-4)+'　JAN …0073　MW 在庫 5点・出荷 2日　0にした理由：記録なし　手で直した出品（自動で戻さない）・eBay で売れた 2026-12-12').test(log),'★★MW にある数量0の品を1件ずつ（在庫・理由・手で直した出品・売れた日）');
  ok(dis.indexOf('ItemID '+mo.id+'｜Test Game mwok Japan')>=0&&log.indexOf('Test Game mwok')<0,'MW にある品の英題・全桁は Discord にだけ');
  ok(D.MW_ZERO_SQL.indexOf('?')<0&&!/UPDATE|INSERT|DELETE/i.test(D.MW_ZERO_SQL),'読むだけの SQL（? なし）');
  const { catFindKickSql }=await import('../proxy-sync/d1-diag.mjs');
  const t='2026-12-13T00:00:00Z';
  ok(catFindKickSql('mw zero why 960283807541',t)===''&&catFindKickSql('mw amz plan show',t)===''&&/'mw amz plan'/.test(catFindKickSql('mw amz plan',t)),'mw zero why・mw amz plan show は読むだけ・mw amz plan は pj-sync に頼む');
}
T.done();
