/* Worker：MW で買えない W- を Amazon の新品で数量1のまま出す（適用・8.222・カジの依頼・12/13）

   ・MW で買えない品（行が無い・欠品・在庫0・出荷日数 99）でも、Amazon に新品（本体か、すぐ発送の出品者）があり、
     24時間以内に取った値段で利益が出るなら、数量1のまま Amazon 基準の売値にする
   ・予約品（発売日が今日＋2日以降・未定）は Amazon にあっても数量0のまま
   ・Amazon の値段が古い（24時間超）・無い・商品違いの疑いなら、判断保留にせず数量0
   ・MW で買えない出品中の品の Amazon の値段を15分ごとに少しずつ取り直す（mw_amz_now）
   ・配送ポリシーは変えない
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, post, asJson } from './lib.mjs';
const T=harness('Worker：MW で買えない W- を Amazon の新品で数量1（8.222）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwamznow');
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
const SELF='AN1VRQENFRJN5';
const off=(p,o)=>Object.assign({ SubCondition:'new', ListingPrice:{ Amount:p }, Shipping:{ Amount:0 }, SellerId:'S1', IsFulfilledByAmazon:false,
  ShippingTime:{ maximumHours:48, availabilityType:'NOW' } },o||{});
const OFF={
  B0GONE0001:[ off(4200,{ SellerId:SELF }) ],
  B0FUT00002:[ off(3000,{ SellerId:SELF, ShippingTime:{ availabilityType:'FUTURE_WITH_DATE' } }) ],
  B0LIVE0003:[ off(9000,{ IsFulfilledByAmazon:true }) ],
  B0MWOK0004:[ off(1000,{ SellerId:SELF }) ],
  B0PRE00005:[ off(5000,{ SellerId:SELF }) ],
};
let sent=[], asked=[], dc=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/batches\/products\/pricing\/v0\/itemOffers/.test(url)){
    const b=JSON.parse(String(o.body||'{}'));
    return new Response(JSON.stringify({ responses:(b.requests||[]).map((r)=>{ const a=/items\/([A-Z0-9]{10})\//.exec(r.uri)[1]; asked.push(a);
      return { request:{ uri:r.uri, ItemCondition:r.ItemCondition }, body:{ payload:{ ASIN:a, Offers:OFF[a]||[], Summary:{ TotalOfferCount:(OFF[a]||[]).length } } } }; }) }),{ status:200 });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item>'
      +'<PrimaryCategory><CategoryID>139973</CategoryID></PrimaryCategory><SKU>W-X</SKU><Quantity>0</Quantity>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus><CurrentPrice currencyID="USD">80</CurrentPrice></SellingStatus></Item></GetItemResponse>',{status:200});
    sent.push({ call, body:String(o.body||'') });
    return new Response('<?xml version="1.0"?><X><Ack>Success</Ack></X>',{status:200});
  }
  if(/discord/.test(url)){ dc.push(String(o.body||'')); return new Response(null,{status:204}); }
  return new Response('{}',{status:200});
};
const ST={ fx:150, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:800, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176 };
await asJson(await worker.fetch(post('/settings',{ at:new Date(Date.now()+5000).toISOString(), settings:ST }),env));
const S=W.pricingS(ST,150);

console.log('=== ① 判定（mwAmzAlt）===');
{
  const fresh={ low:4200, self:1, fba:0, at:new Date().toISOString() };
  const old={ low:4200, self:1, fba:0, at:new Date(Date.now()-30*3600000).toISOString() };
  const r0={ ebay_qty:0, ebay_price:20, weight_g:150, prefix:'mwgame' }, r1={ ebay_qty:1, ebay_price:80, weight_g:150, prefix:'mwgame' };
  const cut='2026-12-15';
  const a=W.mwAmzAlt(S,r0,null,{ asin:'B0X' },fresh,ST,cut,'gone');
  ok(a.act==='restock'&&a.kind==='amz'&&a.to>20&&a.cost===4200&&/Amazon 本体/.test(a.why),'★★★MW で欠品・Amazon 本体の新品（24時間以内）→ 売値を直して数量1');
  const a2=W.mwAmzAlt(S,{ ebay_qty:0, ebay_price:200, weight_g:150, prefix:'mwgame' },null,{ asin:'B0X' },fresh,ST,cut,'gone');
  ok(a2.act==='relist'&&a2.to===0,'今の売値で下限を割らなければ今の売値のまま数量1');
  const b=W.mwAmzAlt(S,r1,null,{ asin:'B0X' },old,ST,cut,'gone');
  ok(b.act==='zero'&&/Amazon の値段が古い（30時間前）/.test(b.why),'★★★Amazon の値段が24時間より古い（出品中）→ 判断保留にせず数量0');
  const b0=W.mwAmzAlt(S,r0,null,{ asin:'B0X' },old,ST,cut,'gone');
  ok(!b0.act&&/戻しません/.test(b0.why),'古い値段では戻さない');
  const c=W.mwAmzAlt(S,r0,{ rel_ymd:'2027-01-20', gone_at:'x' },{ asin:'B0X' },fresh,ST,cut,'gone');
  ok(!c.act&&/予約品（発売日 2027\/01\/20）/.test(c.why),'★★★発売日が今日＋2日以降の予約品は Amazon にあっても数量0のまま');
  const c1=W.mwAmzAlt(S,r1,{ rel_ymd:'TBD', gone_at:'x' },{ asin:'B0X' },fresh,ST,cut,'gone');
  ok(c1.act==='zero','発売日未定の予約品（出品中）は数量0');
  const d=W.mwAmzAlt(S,r0,null,{ asin:'B0X' },{ low:0, at:new Date().toISOString() },ST,cut,'stock0');
  ok(!d.act&&/本体・すぐ発送の新品がありません/.test(d.why),'Amazon にすぐ発送の新品が無ければ数量0のまま');
  const e=W.mwAmzAlt(S,{ ebay_qty:1, ebay_price:20, weight_g:150, prefix:'mwgame' },null,{ asin:'B0X' },fresh,ST,cut,'gone');
  ok(e.act==='up'&&e.to>20,'出品中で Amazon の値段だと下限を割る → 売値を上げる（数量1のまま）');
  ok(W.mwNgOf(null)==='gone'&&W.mwNgOf({ stock:0 })==='stock0'&&W.mwNgOf({ stock:5, ship_days:99 })==='ship99'&&W.mwNgOf({ stock:5, ship_days:2 })==='','MW で買えない理由');
  const p=W.mwDropPlan(S,r0,{ stock:5, ship_days:2, wholesale:3000, gone_at:null },null,1.15,null,ST,null,{ amzNow:fresh, amzPre:cut });
  ok(p.kind!=='amz','MW で買える品は今までの決まり（Amazon すぐ発送の値段は使わない）');
}

/* 出品と MW・Amazon の控え。 */
const J={ gone:'4900000000011', fut:'4900000000028', live:'4900000000035', mwok:'4900000000042', pre:'4900000000059', stale:'4900000000066' };
const A={ gone:'B0GONE0001', fut:'B0FUT00002', live:'B0LIVE0003', mwok:'B0MWOK0004', pre:'B0PRE00005', stale:'B0STALE006' };
let n=0;
for(const k of Object.keys(J)){
  const qty=(k==='live'||k==='mwok'||k==='stale')?1:0;
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,ebay_ship_profile,weight_g,dropship,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,?5,?6,'W2000',150,1,'x')`).bind(A[k],'Test Game '+k+' Japan','W-'+J[k],'9602844551'+String(30+(++n)),qty,k==='live'?20:30).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,low,price_at,checked_at) VALUES (?1,?2,?3,5000,4000,'2026-12-01T00:00:00Z','x')`).bind(J[k],A[k],'テストのゲーム '+k).run();
  const mwok=k==='mwok';
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,name,wholesale,stock,ship_days,ship_text,gone_at,pick,rel_ymd,release,note,cond,list_price,row_hash,seen_at,created_at)
    VALUES (?1,'M1',0,?2,3000,?3,2,'2~3営業日',?4,1,?5,'','','新品',5000,'h','x','x')`)
    .bind(J[k],'テストのゲーム '+k,mwok?5:0,mwok?null:'2026-12-10T00:00:00Z',k==='pre'?'2027-03-01':'2024-01-01').run();
}
/* stale：前に Amazon で戻した品。Amazon の値段は30時間前（取り直しも失敗した想定で、印だけ古いまま）。 */
await env.DB.prepare(`INSERT INTO mw_amz_now (jan,asin,low,self,fba,n,any_low,at) VALUES (?1,?2,4000,1,0,1,4000,?3)`)
  .bind(J.stale,A.stale,new Date(Date.now()-30*3600000).toISOString()).run();

console.log('=== ② Amazon（すぐ発送）の値段の取り直し（jobMwAmzNow）===');
{
  asked=[]; sent=[];
  const r=await W.jobMwAmzNow(env);
  const rows=(await env.DB.prepare(`SELECT jan, low, self, at FROM mw_amz_now ORDER BY jan`).all()).results;
  const by={}; for(const x of rows)by[x.jan]=x;
  console.log('   '+JSON.stringify({ r, asked }));
  ok(asked.indexOf(A.mwok)<0,'★★MW で買える品は取り直さない（今までの取り直しで足りる）');
  ok([A.gone,A.fut,A.live,A.pre,A.stale].every((a)=>asked.indexOf(a)>=0),'★★MW で買えない出品中の品（数量0・1とも）を取り直す');
  ok(by[J.gone].low===4200&&by[J.gone].self===1&&by[J.fut].low===0&&by[J.live].low===9000,'すぐ発送の新品の最安値を控える（予約だけなら 0）');
  ok(by[J.stale].low===0&&Date.parse(by[J.stale].at)>Date.now()-60000,'古い行も取り直す（Amazon に無ければ 0）');
  ok(sent.length===0,'eBay には何も送らない');
  asked=[];
  const r2=await W.jobMwAmzNow(env);
  ok(r2.asked===0&&asked.length===0,'20時間以内に取った行は続けて取り直さない');
  /* stale を古いまま戻す（取り直しが失敗し続けた想定）。 */
  await env.DB.prepare(`UPDATE mw_amz_now SET low=4000, at=?2 WHERE jan=?1`).bind(J.stale,new Date(Date.now()-30*3600000).toISOString()).run();
}

console.log('=== ③ 段取り D（日次）で適用 ===');
{
  sent=[];
  const d=await W.jobMwDrop(env,{ approve:true, src:'daily' });
  const q=(await env.DB.prepare(`SELECT ebay_sku AS sku, ebay_qty AS qty, ebay_price AS price, ebay_ship_profile AS prof FROM items`).all()).results;
  const by={}; for(const x of q)by[x.sku.slice(2)]=x;
  console.log('   '+JSON.stringify({ rows:(d.rows||[]).map((x)=>x.jan.slice(-2)+':'+x.act+':'+x.kind), sent:sent.map((x)=>x.call) }));
  ok(by[J.gone].qty===1&&by[J.gone].price>30,'★★★MW で欠品・Amazon 本体の新品 → 数量1（Amazon 基準の売値）');
  ok(by[J.fut].qty===0,'★★Amazon が予約だけなら数量0のまま');
  ok(by[J.pre].qty===0,'★★★予約品（発売日が今日＋2日以降）は Amazon にあっても数量0のまま');
  ok(by[J.stale].qty===0,'★★★Amazon の値段が古い出品中の品は数量0に戻す（判断保留にしない）');
  ok(by[J.live].qty===1&&by[J.live].price>20,'出品中で Amazon の値段なら下限を割る品は売値を上げる');
  ok(by[J.mwok].qty===1,'MW で買える品は今までどおり');
  ok(Object.values(by).every((x)=>x.prof==='W2000'),'★★★配送ポリシーは変えない');
  const body=sent.map((x)=>x.body).join('\n');
  ok(!/ShippingProfile|SellerProfiles|EndItem/.test(body),'eBay へ配送ポリシーは送らない・出品は終了しない');
  const lg=(await env.DB.prepare(`SELECT jan, act, why_kind, why FROM mw_drop_log ORDER BY id`).all()).results;
  const g=lg.find((x)=>x.jan===J.gone);
  ok(g&&g.why_kind==='amz'&&/Amazon の新品で買える/.test(g.why),'記録の理由は amz（MW で買えないが Amazon で買える）');
  const blocks=W.mwDropNotifyBlocks(d,true).map((b)=>b.join('\n')).join('\n');
  ok(/MW で買えないが Amazon の新品で買える/.test(blocks),'知らせに「MW で買えないが Amazon の新品で買える」の見出し');
}

console.log('=== ④ 「mw amz apply」：Amazon の値段をそろえてから段取り D を回し、結果を Discord に（カジの OK・12/13）===');
{
  const K={ up:'4900000000073', same:'4900000000080', held:'4900000000097' };
  const KA={ up:'B0UP000007', same:'B0SAME0008', held:'B0HELD0009' };
  OFF[KA.up]=[ off(4500,{ IsFulfilledByAmazon:true }) ]; OFF[KA.same]=[ off(3000,{ SellerId:SELF }) ]; OFF[KA.held]=[ off(3000,{ SellerId:SELF }) ];
  const ids={ up:'960284459001', same:'960284459002', held:'960284459003' };
  for(const k of Object.keys(K)){
    await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,ebay_ship_profile,weight_g,dropship,updated_at)
      VALUES (?1,'new','ebay',?2,?3,?4,0,?5,'W2000',150,1,'x')`).bind(KA[k],'Apply Game '+k+' (Nintendo Switch) Japan','W-'+K[k],ids[k],k==='up'?20:200).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,low,price_at,checked_at) VALUES (?1,?2,?3,5000,4000,'2026-12-01T00:00:00Z','x')`).bind(K[k],KA[k],'テストのゲーム '+k).run();
  }
  await env.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES (?1,'手で直した','x','x')`).bind(ids.held).run();
  asked=[]; sent=[]; dc=[];
  const t1=await W.mwAmzApplyTick(env,true);
  ok(t1.phase==='drop'&&[KA.up,KA.same,KA.held].every((a)=>asked.indexOf(a)>=0),'★★1回目：MW で買えない品の Amazon の値段を取り直す（残りが無ければ次は段取り D）');
  ok(sent.length===0&&dc.length===0,'取り直しの回は eBay に何も送らない・知らせない');
  const k1=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_AMZ_APPLY_KICK).first()).v);
  ok(k1.phase==='drop','印は「段取り D」に進む');
  const t2=await W.mwAmzApplyTick(env,false);
  const q=(await env.DB.prepare(`SELECT ebay_sku AS sku, ebay_qty AS qty, ebay_price AS price, ebay_ship_profile AS prof FROM items`).all()).results;
  const by={}; for(const x of q)by[x.sku.slice(2)]=x;
  ok(t2.phase==='done'&&by[K.up].qty===1&&by[K.up].price>20,'★★★2回目：段取り D で Amazon 基準の売値に直して数量1');
  ok(by[K.same].qty===1&&by[K.same].price===200,'★★今の売値で利益が出る品は売値そのままで数量1');
  ok(by[K.held].qty===0,'★★★手で直した出品は戻さない');
  ok(by[K.up].prof==='W2000'&&by[K.same].prof==='W2000','配送ポリシーは変えない');
  ok(!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_AMZ_APPLY_KICK).first()),'終わったら印を消す');
  const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_AMZ_APPLY_LAST).first()).v);
  ok(last.amz.length>=2&&last.amz.some((x)=>x.item_id===ids.up&&x.act==='restock')&&!last.amz.some((x)=>x.item_id===ids.held),'結果を控える（手で直した出品は入らない）');
  const msg=dc.map((b)=>{ try { return JSON.parse(b).content||''; } catch(e){ return b; } }).join('\n');
  ok(/Amazon 基準で数量1に戻しました/.test(msg)&&/数量1に戻した：\d+件（売値そのまま \d+件・売値を直して戻した \d+件）/.test(msg),'★★★Discord に戻した件数');
  ok(new RegExp('ItemID '+ids.up+'　Apply Game up \\(Nintendo Switch\\) Japan　\\$20\\.00 → \\*\\*\\$\\d+\\.\\d\\d').test(msg),'★★★売値を直した品は ItemID・英題・新しい売値');
  const t3=await W.mwAmzApplyTick(env,false);
  ok(t3.skip==='no_kick','印が無ければ何もしない');
  const bl=W.mwAmzApplyBlocks({ at:'2026-12-13T18:00:00Z', runs:3, failed:1, amz:[{ item_id:'1', title:'A', act:'restock', from:10, to:12.5 },{ item_id:'2', title:'B', act:'relist', from:30, to:30 }] });
  ok(/売値そのまま 1件・売値を直して戻した 1件）・失敗 1件・段取り D を 3回/.test(bl.head.join('\n'))&&/\$10\.00 → \*\*\$12\.50\*\*/.test(bl.blocks.map((b)=>b.join('\n')).join('\n')),'知らせの形');
  const MD=await import('../proxy-sync/mwamz-diag.mjs');
  const D=await import('../proxy-sync/d1-diag.mjs');
  const rp=MD.mwAmzApplyReport(null,{ done_at:'2026-12-13T19:00:00Z', runs:3, failed:0, amz:[{ item_id:'960284459001', title:'Secret Title', act:'restock', from:20, to:31.5 },{ item_id:'960284459002', title:'Other', act:'relist', from:30, to:30 }] }).join('\n');
  ok(/数量1に戻した 2件（売値そのまま 1件・売値を直して戻した 1件）/.test(rp)&&/ItemID …9001　\$20\.00 → \$31\.50/.test(rp),'ログ：件数と、売値を直した品の ItemID 下4桁・売値');
  ok(!/Secret Title|960284459001/.test(rp),'★★★ログに英題・ItemID の全桁を出さない');
  ok(/段取り D を回し中/.test(MD.mwAmzApplyReport({ at:'x', phase:'drop', runs:1 },null).join('')),'進行中の表示');
  ok(D.catFindKickSql('mw amz apply show','2026-12-13T00:00:00Z')===''&&/cat\.find\.kick','mw amz apply'/.test(D.catFindKickSql('mw amz apply','2026-12-13T00:00:00Z')),'「mw amz apply」は pj-sync に頼む・show は読むだけ');
}
T.done();
