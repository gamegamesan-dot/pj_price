/* Worker：Amazon で仕入れる品が売れたときの「要仕入れ」の知らせに、仕入れ先（本体／FBA／出品者）と商品ページ（8.223 の続き・カジの依頼・12/14）

   ・MW 無在庫（W-）の「どこで買うか」（jobBuyNote）は 8.222 の続きで済み（buynote.mjs）。
   ・ここは Amazon 無在庫（E-・amz_drop）と無在庫（M-・dropship）。売れた明細を初めて見たときだけ、
     「すぐ発送」の最安値と、だれから買うかを SP-API で取り、知らせに「仕入れ先：Amazon（FBA）」と商品ページを出す。
   ・取れなくても知らせは止めない（「取れませんでした」と出す）。同じ明細で取り直さない。
   **eBay・Amazon に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
const T=harness('Worker：要仕入れの知らせの仕入れ先（8.223 の続き）');
const ok=T.ok;
const { T:W }=await loadWorker('soldwho');
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
const SELF='AN1VRQENFRJN5';
const off=(p,o)=>Object.assign({ SubCondition:'new', ListingPrice:{ Amount:p }, Shipping:{ Amount:0 }, SellerId:'S1', IsFulfilledByAmazon:false,
  ShippingTime:{ maximumHours:48, availabilityType:'NOW' } },o||{});
const OFF={
  B0SOLDAMZ1:[ off(5200,{ SellerId:SELF }), off(4800,{ IsFulfilledByAmazon:true }), off(3000,{ ShippingTime:{ availabilityType:'FUTURE_WITH_DATE' } }) ],
  B0SOLDDRP2:[ off(2500,{ SellerId:SELF }) ],
  B0SOLDSLF3:[ off(1990,{ SellerId:'S9', ShippingTime:{ maximumHours:24, availabilityType:'NOW' } }) ],
};
let asked=[], eOrders=[], spDown=false;
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/sell\/fulfillment\/v1\/order\?/.test(url))return new Response(JSON.stringify({ orders:eOrders, total:eOrders.length }),{ status:200 });
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/orders\/v0\/orders/.test(url))return new Response(JSON.stringify({ payload:{ Orders:[] } }),{ status:200 });
  if(/batches\/products\/pricing\/v0\/itemOffers/.test(url)){
    if(spDown)return new Response('{"errors":[{"code":"QuotaExceeded"}]}',{ status:429 });
    const b=JSON.parse(String(o.body||'{}'));
    return new Response(JSON.stringify({ responses:(b.requests||[]).map((r)=>{ const a=/items\/([A-Z0-9]{10})\//.exec(r.uri)[1]; asked.push(a);
      return { request:{ uri:r.uri, ItemCondition:r.ItemCondition }, body:{ payload:{ ASIN:a, Offers:OFF[a]||[], Summary:{ TotalOfferCount:(OFF[a]||[]).length } } } }; }) }),{ status:200 });
  }
  if(/ws\/api\.dll/.test(url))return new Response('<?xml version="1.0"?><X><Ack>Success</Ack></X>',{status:200});
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  throw new Error('外へ出てはいけない: '+url);
};
const now=new Date().toISOString();
const seed=async(asin,sku,x)=>env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,dropship,amazon_lowest,amazon_lowest_at,weight_g,updated_at)
  VALUES (?1,'new','ebay',?2,?3,?4,1,40,?5,?6,?7,150,?7)`).bind(asin,asin+'の商品',sku,x.item,x.drop||0,x.low||0,now).run();
await seed('B0SOLDAMZ1','E-B0SOLDAMZ1',{ item:'1001', low:3000 });
await env.DB.prepare(`INSERT INTO amz_drop (asin,cond,at,why,created_at) VALUES ('B0SOLDAMZ1','new',?1,'t',?1)`).bind(now).run();
await seed('B0SOLDDRP2','M-B0SOLDDRP2',{ item:'1002', drop:1, low:2500 });
await seed('B0SOLDSLF3','M-B0SOLDSLF3',{ item:'1003', drop:1, low:1990 });
await seed('B0SOLDFBA9','E-B0SOLDFBA9',{ item:'1009', low:1000 });      // ふつうの FBA の行（Amazon で仕入れない）
const line=(id,sku,item)=>({ lineItemId:id, sku, legacyItemId:item, soldFormat:'FIXED_PRICE', title:'T', quantity:1, total:{ value:'40', currency:'USD' } });
const order=(id,lines)=>({ orderId:id, creationDate:now, lastModifiedDate:now, orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID',
  buyer:{ username:'secret-buyer' }, lineItems:lines });
const ev=async(id)=>{ const r=await env.DB.prepare(`SELECT detail FROM events WHERE type='EBAY_SOLD' AND dedup_key LIKE ?1`).bind('%|'+id+'|%').first(); return r?JSON.parse(r.detail):null; };

console.log('=== ① 初めて見た明細：仕入れ先と商品ページ ===');
eOrders=[ order('27-11111-00001',[ line('700001','E-B0SOLDAMZ1','1001'), line('700002','M-B0SOLDDRP2','1002'), line('700003','M-B0SOLDSLF3','1003'), line('700009','E-B0SOLDFBA9','1009') ]) ];
await W.syncOrders(env,W.newRun('orders'),0,10);
const d1=await ev('27-11111-00001');
console.log('   聞いた ASIN：'+JSON.stringify(asked));
ok(asked.includes('B0SOLDAMZ1')&&asked.includes('B0SOLDDRP2')&&asked.includes('B0SOLDSLF3'),'★★Amazon で仕入れる行（E- の Amazon 無在庫・M- の無在庫）だけ、売れた時点の値段を取る');
ok(!asked.includes('B0SOLDFBA9'),'★FBA から送る行は取らない（仕入れない）');
const rows=(await env.DB.prepare(`SELECT detail FROM events WHERE type='EBAY_SOLD' ORDER BY id`).all()).results.map((r)=>JSON.parse(r.detail));
const by=(a)=>rows.filter((x)=>x.asin===a)[0]||{};
ok(by('B0SOLDAMZ1').who==='FBA'&&by('B0SOLDAMZ1').now_low===4800,'★★★すぐ発送の最安値が FBA なら「FBA」（届くのが先の安い出品は使わない）');
ok(by('B0SOLDDRP2').who==='本体'&&by('B0SOLDDRP2').now_low===2500,'★★★Amazon 本体なら「本体」');
ok(by('B0SOLDSLF3').who==='出品者','★★★自己発送の出品者なら「出品者」');
const t1=W.EV_TEXT.EBAY_SOLD(by('B0SOLDAMZ1'));
console.log('   '+t1.replace(/\n/g,' ⏎ '));
ok(/\n　仕入れ先：\*\*Amazon（FBA）\*\*　すぐ発送の最安値 ¥4800\n/.test(t1),'★★★知らせに「仕入れ先：Amazon（FBA）」');
ok(/\n　https:\/\/www\.amazon\.co\.jp\/dp\/B0SOLDAMZ1$/.test(t1),'★★★商品ページは行の最後（Discord でそのまま押せる）');
ok(/^要仕入れ：eBayで売れた（Amazon 無在庫）：/.test(t1)&&/Amazonで注文して発送してください\n/.test(t1),'今までの文（要仕入れ・Amazonで注文して…）はそのまま');
const t2=W.EV_TEXT.EBAY_SOLD(by('B0SOLDDRP2'));
ok(/仕入れ先：\*\*Amazon（本体）\*\*/.test(t2)&&/dp\/B0SOLDDRP2$/.test(t2),'★★無在庫（M-）の行も仕入れ先と商品ページを出す');
ok(!rows.some((x)=>JSON.stringify(x).includes('secret-buyer')),'買った人の名前は入れない');
const tf=W.EV_TEXT.EBAY_SOLD(by('B0SOLDFBA9'));
ok(!/仕入れ先/.test(tf)&&!/amazon\.co\.jp/.test(tf),'FBA から送る行の知らせは今までどおり');

console.log('=== ② 同じ明細をもう一度見ても取り直さない ===');
asked=[];
await W.syncOrders(env,W.newRun('orders'),0,10);
ok(asked.length===0,'★★同じ注文が返ってきても（発送などで更新）、SP-API を呼ばない');

console.log('=== ③ 取れなかったとき ===');
asked=[]; spDown=true;
eOrders=[ order('27-11111-00002',[ line('700011','E-B0SOLDAMZ1','1001') ]) ];
let threw=false;
try { await W.syncOrders(env,W.newRun('orders'),0,10); } catch(e){ threw=true; }
ok(!threw,'★★SP-API が止まっていても注文の取り込みは止めない');
const d3=(await env.DB.prepare(`SELECT detail FROM events WHERE type='EBAY_SOLD' AND dedup_key LIKE '%27-11111-00002%'`).first());
ok(!!d3,'売れた知らせは作る');
const t3=W.EV_TEXT.EBAY_SOLD(JSON.parse(d3.detail));
ok(/仕入れ先：\*\*Amazon\*\*（本体／FBA／出品者は取れませんでした）/.test(t3)&&/dp\/B0SOLDAMZ1$/.test(t3),'★★取れなければ「取れませんでした」と書き、商品ページは出す');

console.log('=== ④ 小さな道具 ===');
ok(W.soldAmzWho({ nowLow:100, nowSelf:1, nowFba:1 }).who==='本体','本体が先');
ok(W.soldAmzWho({ nowLow:100, nowSelf:0, nowFba:1 }).who==='FBA','FBA');
ok(W.soldAmzWho({ nowLow:0, low:900 })===null&&W.soldAmzWho(null)===null,'すぐ発送が無ければ null');
T.done();
