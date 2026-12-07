/* Worker：スマホで出品（API）で出した品は、アップロード結果を取り込まなくても販売連携・在庫の連携が動く（8.190・カジの依頼の確かめ）

   CSV（File Exchange）で出した行は「アップロード結果を取り込む」で ItemID を行に入れ、そのとき名簿（POST /listings）を送って
   pj-sync に知らせる。API（/direct/add）で出した品は、出品したその場で pj-sync が自分で控える：
   ・仕入れの記録（skus：SKU・仕入れ値・仕入日・JAN）と価格の元データ（items：ItemID・SKU・仕入れ値・重さ・手元在庫）
   この試験では**名簿を一度も送らずに**、
   ① 出品した直後の控え ② 在庫の見回り（POST /sync inventory：eBay の出品一覧 → 数量・値段）
   ③ 注文の取り込み（POST /sync orders：売れたら orders・売れた知らせ）④ 販売連携の一覧（GET /status）
   ⑤ 日次（POST /sync rollcall：「eBay に出ているのに在庫が無い」に数えない）が、ASIN の品と JAN だけの品の両方で動くことを見る。
   **eBay に本当には出品しない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：API で出した品は取り込みなしで販売連携・在庫の連携が動く（8.190）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('dpapisync');

const PIC=(n)=>'https://pj-img.example.workers.dev/i/20261207/0123abcd-4567-89ab-cdef-01234567890'+n+'.jpg';
const ID1='256711110001', ID2='256711110002';
let addN=0, active=[], eOrders=[], listingsPosted=0;
const xmlR=(call,ack,body)=>'<?xml version="1.0"?><'+call+'Response xmlns="urn:ebay:apis:eBLBaseComponents"><Ack>'+(ack||'Success')+'</Ack>'+(body||'')+'</'+call+'Response>';
const FEES='<Fees><Fee><Name>InsertionFee</Name><Fee currencyID="USD">0.35</Fee></Fee></Fees>';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/create_image_from_url/.test(url))
    return new Response('',{ status:201, headers:{ location:'https://apim.ebay.com/commerce/media/v1_beta/image/IMG-'+Math.random().toString(36).slice(2,8) } });
  if(/commerce\/media\/v1_beta\/image\/IMG-/.test(url)){
    const id=url.split('/').pop(), s=Buffer.from('1600X1600').toString('base64').replace(/=+$/,'');
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+s+'/z/'+id+'/$_57.JPG', expirationDate:'2027-01-01T00:00:00.000Z' }),{ status:200 });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    if(call==='VerifyAddFixedPriceItem')return new Response(xmlR(call,'Success',FEES),{ status:200 });
    if(call==='AddFixedPriceItem'){ addN++; return new Response(xmlR(call,'Success','<ItemID>'+(addN===1?ID1:ID2)+'</ItemID><StartTime>2026-12-07T04:20:00.000Z</StartTime>'+FEES),{ status:200 }); }
    if(call==='GetMyeBaySelling')
      return new Response('<GetMyeBaySellingResponse><Ack>Success</Ack><ActiveList><ItemArray>'
        +active.map((a)=>'<Item><ItemID>'+a.id+'</ItemID><SKU>'+a.sku+'</SKU><Title>T</Title><ListingType>FixedPriceItem</ListingType>'
          +'<Quantity>'+a.qty+'</Quantity><QuantityAvailable>'+a.qty+'</QuantityAvailable><SellingStatus><CurrentPrice currencyID="USD">'+a.price+'</CurrentPrice></SellingStatus></Item>').join('')
        +'</ItemArray><PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages></PaginationResult></ActiveList></GetMyeBaySellingResponse>',{ status:200 });
    return new Response(xmlR(call,'Success',''),{ status:200 });
  }
  if(/sell\/fulfillment\/v1\/order\?/.test(url))return new Response(JSON.stringify({ orders:eOrders, total:eOrders.length }),{ status:200 });
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/orders\/v0\/orders/.test(url))return new Response(JSON.stringify({ payload:{ Orders:[] } }),{ status:200 });
  if(/fba\/inventory/.test(url))return new Response(JSON.stringify({ payload:{ inventorySummaries:[] }, pagination:{} }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{ status:204 });
  return new Response('{}',{ status:200 });
};
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:true } }),new Date().toISOString()).run();
const call=async(path,body)=>{
  if(/^\/listings/.test(path))listingsPosted++;
  return (await asJson(await worker.fetch(new Request('https://x'+path,
    body?{ method:'POST', headers:{ 'X-PJ-Key':'k', 'content-type':'application/json' }, body:JSON.stringify(body) }:{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
};
const SKU1='D-B0APISYNC1-N-2612071320', SKU2='D-4580590204010-U-2612071325';
const COLS=(sku,cond)=>({ CustomLabel:sku, '*Category':'261055', '*Title':'Test Figure Japan', '*ConditionID':cond, '*Description':'<div>desc</div>',
  '*Format':'FixedPrice', '*Duration':'GTC', '*StartPrice':'45.00', BestOfferEnabled:'1', MinimumBestOfferPrice:'38.00', '*Quantity':2, '*Location':'Tokyo, Japan',
  ShippingProfileName:'W2000', ReturnProfileName:'Returns 30d', PaymentProfileName:'Pay', '*C:Type':'Figure', 'C:Brand':'Test', 'C:Country of Origin':'China' });
const BODY=(sku,jan,asin,cond)=>({ sku, jan, asin, cond, qty:2, cost_yen:2500, bought_on:'2026-12-07', weight_g:420, title_ja:'テストのフィギュア',
  cols:COLS(sku,cond==='new'?'1000':'3000'), pics:[PIC(1),PIC(2)] });

console.log('=== ① API で出品（名簿は送らない）→ その場で pj-sync が控える ===');
{
  for(const b of [BODY(SKU1,'4580590204027','B0APISYNC1','new'),BODY(SKU2,'4580590204010','','used')]){
    const v=await call('/direct/verify',b);
    const a=await call('/direct/add',{ draft:v.draft });
    ok(v.ok&&a.ok&&/^2567111100\d\d$/.test(String(a.item_id)),'出品できた（作り物）：'+b.sku.slice(0,16)+'…');
  }
  const i1=await env.DB.prepare(`SELECT * FROM items WHERE asin='B0APISYNC1' AND cond='new'`).first();
  const i2=await env.DB.prepare(`SELECT * FROM items WHERE asin='J4580590204010' AND cond='used'`).first();
  const s1=await env.DB.prepare(`SELECT * FROM skus WHERE seller_sku=?`).bind(SKU1).first();
  const s2=await env.DB.prepare(`SELECT * FROM skus WHERE seller_sku=?`).bind(SKU2).first();
  console.log('   '+JSON.stringify({ i1:i1&&{ id:i1.ebay_item_id, sku:i1.ebay_sku, on:i1.on_hand, qty:i1.ebay_qty, cost:i1.cost_yen, w:i1.weight_g }, i2:i2&&{ id:i2.ebay_item_id, on:i2.on_hand }, listingsPosted }));
  ok(listingsPosted===0,'名簿（POST /listings）は一度も送っていない＝アップロード結果の取り込みをしていない状態');
  ok(i1&&i1.ebay_item_id===ID1&&i1.ebay_sku===SKU1&&i1.on_hand===1&&i1.cost_yen===2500&&i1.weight_g===420&&i1.ebay_qty===2,'★★★ASIN の品：価格の元データ（items）に ItemID・SKU・手元在庫・仕入れ値・重さ・数量');
  ok(i2&&i2.ebay_item_id===ID2&&i2.ebay_sku===SKU2&&i2.on_hand===1,'★★★JAN だけの品：見かけの ASIN（J<JAN>）で同じく控える');
  ok(s1&&s1.prefix==='direct'&&s1.active===0&&s1.cost===2500&&s1.purchased_on==='2026-12-07'&&s2&&s2.jan==='4580590204010','★★仕入れの記録（skus）：仕入れ値・仕入日・JAN（Amazon の在庫の照会には入れない）');
  ok(i1.pics_eps===1&&i1.pics_n===2&&!!i1.pics_eps_at&&i2.pics_eps===1,'★★★8.191 写真は出品の前に eBay 保管へ上げてある：「写真を eBay 保管に切り替えた」印と枚数（切り替え待ちにしない）');
}

console.log('=== ② 在庫の見回り（POST /sync inventory）：eBay の出品一覧から数量・値段 ===');
{
  active=[{ id:ID1, sku:SKU1, qty:2, price:45 },{ id:ID2, sku:SKU2, qty:1, price:39.5 }];
  const r=await call('/sync',{ kind:'inventory' });
  const i1=await env.DB.prepare(`SELECT ebay_qty,ebay_price,ebay_seen_at,on_hand FROM items WHERE asin='B0APISYNC1' AND cond='new'`).first();
  const i2=await env.DB.prepare(`SELECT ebay_qty,ebay_price,ebay_seen_at,on_hand FROM items WHERE asin='J4580590204010' AND cond='used'`).first();
  const notes=String(r.note||'');
  console.log('   '+notes.slice(0,300));
  ok(i1.ebay_qty===2&&i1.ebay_price===45&&!!i1.ebay_seen_at&&i2.ebay_qty===1&&i2.ebay_price===39.5&&!!i2.ebay_seen_at,'★★★D- の SKU を読んで、数量・値段・見た時刻を items に入れる（両方の品）');
  ok(Number(r.errors)===0&&/eBay出品 2件/.test(notes)&&!/解析不可|取り込めない/.test(notes),'★エラーなし・「取り込めない形」に数えない（eBay出品 2件）');
  ok(i1.on_hand===1&&i2.on_hand===1,'手元在庫の印はそのまま');
}

console.log('=== ③ 注文の取り込み（POST /sync orders）：売れたら orders・売れた知らせ ===');
{
  const now=new Date().toISOString();
  eOrders=[{ orderId:'27-90000-00001', creationDate:now, lastModifiedDate:now, orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID',
      buyer:{ username:'secret_buyer' }, lineItems:[{ lineItemId:'800001', sku:SKU1, legacyItemId:ID1, soldFormat:'FIXED_PRICE', title:'Test Figure Japan', quantity:1, total:{ value:'45.00', currency:'USD' } }] },
    { orderId:'27-90000-00002', creationDate:now, lastModifiedDate:now, orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID',
      buyer:{ username:'secret_buyer2' }, lineItems:[{ lineItemId:'800002', sku:SKU2, legacyItemId:ID2, soldFormat:'FIXED_PRICE', title:'Test Figure Japan', quantity:1, total:{ value:'39.50', currency:'USD' } }] }];
  const r=await call('/sync',{ kind:'orders' });
  const o1=await env.DB.prepare(`SELECT asin,cond,qty,amount,sku FROM orders WHERE channel='ebay' AND order_id='27-90000-00001'`).first();
  const o2=await env.DB.prepare(`SELECT asin,cond,qty,amount,sku FROM orders WHERE channel='ebay' AND order_id='27-90000-00002'`).first();
  const ev=await env.DB.prepare(`SELECT type,asin,cond FROM events WHERE type='EBAY_SOLD'`).all();
  const evs=(ev.results||[]).map((e)=>e.asin+'|'+e.cond);
  const unk=await env.DB.prepare(`SELECT COUNT(*) AS n FROM events WHERE type LIKE '%UNKNOWN%' OR type LIKE '%UNPARSED%'`).first();
  const names=await env.DB.prepare(`SELECT COUNT(*) AS n FROM orders WHERE sku LIKE '%secret_buyer%'`).first();
  console.log('   '+JSON.stringify({ o1, o2, evs, errors:r.errors, note:String(r.note||'').slice(0,200) }));
  ok(o1&&o1.asin==='B0APISYNC1'&&o1.cond==='new'&&o1.qty===1&&o1.amount===45,'★★★ASIN の品が売れたら、その品の注文として取り込む（ASIN・状態・数量・金額）');
  ok(o2&&o2.asin==='J4580590204010'&&o2.cond==='used'&&o2.amount===39.5,'★★★JAN だけの品も同じ品（J<JAN>）として取り込む');
  ok(evs.indexOf('B0APISYNC1|new')>=0&&evs.indexOf('J4580590204010|used')>=0,'★★売れた知らせ（EBAY_SOLD）も両方');
  ok(Number(unk&&unk.n||0)===0&&Number(r.errors)===0,'「どの品か分からない売れ」にならない・エラーなし');
}

console.log('=== ④ 販売連携の一覧（GET /status）===');
{
  const st=await call('/status?limit=500');
  const it=(st.items||[]).filter((x)=>x.asin==='B0APISYNC1'&&x.cond==='new')[0];
  const it2=(st.items||[]).filter((x)=>x.asin==='J4580590204010'&&x.cond==='used')[0];
  console.log('   '+JSON.stringify({ it:it&&{ id:it.ebay_item_id, sku:it.ebay_sku, on:it.on_hand, cost:it.cost_yen, w:it.weight_g, qty:it.ebay_qty } }));
  ok(it&&String(it.ebay_item_id)===ID1&&it.ebay_sku===SKU1&&Number(it.on_hand)===1&&Number(it.cost_yen)===2500&&Number(it.weight_g)===420,'★★★販売連携タブの一覧に出る（ItemID・SKU・手元在庫・仕入れ値・重さ＝推奨売値・最低売値の元）');
  ok(it2&&String(it2.ebay_item_id)===ID2,'★JAN だけの品も');
}

console.log('=== ⑤ 日次（POST /sync rollcall）：「eBay に出ているのに在庫が無い」に数えない ===');
{
  const r=await call('/sync',{ kind:'rollcall' });
  const n=await env.DB.prepare(`SELECT COUNT(*) AS n FROM items WHERE scope='ebay' AND fba_seen_at IS NULL AND on_hand=0 AND asin IN ('B0APISYNC1','J4580590204010')`).first();
  const notes=String(r.note||'');
  console.log('   errors='+r.errors+' '+notes.slice(0,240));
  ok(Number(n.n)===0,'★★手元在庫なので「eBay出品ありFBA在庫なし」に入らない（知らせが出ない）');
}
console.log('=== ⑥ 8.191 前に出した品の写真の印（毎時の見回りで埋める）・GET /direct/listed ===');
{
  /* 8.191 より前に出した品：items に印が無い。 */
  await env.DB.prepare(`UPDATE items SET pics_eps=0, pics_eps_at=NULL, pics_n=NULL WHERE ebay_item_id=?1`).bind(ID1).run();
  const r=await call('/sync',{ kind:'inventory' });
  const i1=await env.DB.prepare(`SELECT pics_eps,pics_n,pics_eps_at FROM items WHERE ebay_item_id=?1`).bind(ID1).first();
  console.log('   '+String(r.note||'').slice(0,200));
  ok(i1.pics_eps===1&&i1.pics_n===2&&!!i1.pics_eps_at&&/スマホで出品の写真：eBay 保管の印 1件/.test(String(r.note||'')),'★★★前に API で出した品も、毎時の見回りで「eBay 保管」の印を立てる（切り替えはしない＝出品を編集しない）');
  const r2=await call('/sync',{ kind:'inventory' });
  ok(!/eBay 保管の印/.test(String(r2.note||'')),'印が付いた品は二度触らない');
  const L=await call('/direct/listed');
  const x=(L.rows||[]).filter((y)=>y.item_id===ID1)[0];
  console.log('   '+JSON.stringify(x));
  ok(L.ok&&x&&x.sku===SKU1&&x.url==='https://www.ebay.com/itm/'+ID1&&x.eps.length===2&&x.eps.every((u)=>/^https:\/\/i\.ebayimg\.com\//.test(u))&&x.fmt==='fixed','★★GET /direct/listed：SKU・ItemID・eBay の写真の URL（i.ebayimg.com）・形式');
  const st=(await asJson(await worker.fetch(new Request('https://x/direct/listed',{ headers:{ 'X-PJ-Key':'staff-key-123' } }),env,{ waitUntil(){} }))).body;
  ok(!st.ok||!st.rows,'作業者のキーでは見られない（管理者だけ）');
}
ok(addN===2&&listingsPosted===0,'（作り物の eBay・名簿は送らないまま最後まで）');
await T.done();
