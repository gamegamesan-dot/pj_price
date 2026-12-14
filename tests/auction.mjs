/* Worker：スマホで出品のオークション形式（8.181・カジの依頼）

   ・今の固定価格と同じ Trading API。VerifyAddItem（確かめるだけ）→ AddItem（出品）・ListingType=Chinese
   ・許可表に足したのは VerifyAddItem と AddItem（write:true のときだけ）。再出品（RelistItem）・終わらせる（EndItem）は足さない
   ・開始価格（StartPrice）・即決価格（BuyItNowPrice・開始価格より30%以上）・期間（Days_3/5/7/10）・数量1
   ・ベストオファー・自動拒否額・最低落札価格（リザーブ）は送らない。配送ポリシー・Item specifics・写真は固定価格と同じ
   ・direct_list に形式・期間・即決価格・終わる日時（AddItem の EndTime）を控える（migrate-0091：列を足すだけ）
   ・オークションは items（価格の元データ）に入れない＝自動値下げ・売値の自動反映・在庫補充の対象にしない
   ・販売連携（注文の取り込み）は落札も固定価格と同じように拾う（orders・売れた知らせ）。「売れた値段で保つ」は立てない
   ・終わる日時を過ぎたら GetItem（読むだけ）で 落札／終了・未落札 を控える。GET /direct/auc で一覧
   **eBay に本当には出品しない**（通信はすべて作り物）。 */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：スマホで出品のオークション形式（8.181）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('auction');

const PIC=(n)=>'https://pj-img.example.workers.dev/i/20261207/0123abcd-4567-89ab-cdef-01234567890'+n+'.jpg';
const ITEM_A='256700000001', ITEM_F='256700000099';
let trading=[], getItem={}, active=[], eOrders=[], endTime=new Date(Date.now()+7*86400000).toISOString().replace(/\.\d+Z$/,'.000Z');
const xmlR=(call,ack,body)=>'<?xml version="1.0"?><'+call+'Response xmlns="urn:ebay:apis:eBLBaseComponents"><Ack>'+(ack||'Success')+'</Ack>'+(body||'')+'</'+call+'Response>';
const FEES='<Fees><Fee><Name>InsertionFee</Name><Fee currencyID="USD">0.00</Fee></Fee>'
  +'<Fee><Name>BuyItNowFee</Name><Fee currencyID="USD">0.10</Fee></Fee><Fee><Name>ListingFee</Name><Fee currencyID="USD">0.10</Fee></Fee></Fees>';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/create_image_from_url/.test(url)){
    return new Response('',{ status:201, headers:{ location:'https://apim.ebay.com/commerce/media/v1_beta/image/IMG-'+Math.random().toString(36).slice(2,8) } });
  }
  if(/commerce\/media\/v1_beta\/image\/IMG-/.test(url)){
    const id=url.split('/').pop(), s=Buffer.from('1600X1200').toString('base64').replace(/=+$/,'');
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+s+'/z/'+id+'/$_57.JPG', expirationDate:'2027-01-01T00:00:00.000Z' }),{ status:200 });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    trading.push({ call, body:String(o.body||'') });
    if(call==='VerifyAddItem')return new Response(xmlR(call,'Success','<ItemID>0</ItemID>'+FEES),{ status:200 });
    if(call==='AddItem')return new Response(xmlR(call,'Success','<ItemID>'+ITEM_A+'</ItemID><StartTime>2026-12-07T04:20:00.000Z</StartTime><EndTime>'+endTime+'</EndTime>'+FEES),{ status:200 });
    if(call==='VerifyAddFixedPriceItem')return new Response(xmlR(call,'Success',FEES),{ status:200 });
    if(call==='GetItem'){
      const id=/<ItemID>(\d+)<\/ItemID>/.exec(String(o.body||''))[1];
      const g=getItem[id]||{ status:'Active', sold:0, bids:0, price:20 };
      return new Response(xmlR(call,'Success','<Item><ItemID>'+id+'</ItemID><ListingType>Chinese</ListingType><Quantity>1</Quantity>'
        +'<SellingStatus><BidCount>'+g.bids+'</BidCount><CurrentPrice currencyID="USD">'+g.price+'</CurrentPrice><QuantitySold>'+g.sold+'</QuantitySold>'
        +'<ListingStatus>'+g.status+'</ListingStatus></SellingStatus><ListingDetails><EndTime>'+endTime+'</EndTime></ListingDetails><EndTime>'+endTime+'</EndTime></Item>'),{ status:200 });
    }
    if(call==='GetMyeBaySelling')
      return new Response('<GetMyeBaySellingResponse><Ack>Success</Ack><ActiveList><ItemArray>'
        +active.map((a)=>'<Item><ItemID>'+a.id+'</ItemID><SKU>'+a.sku+'</SKU><Title>T</Title><ListingType>'+a.type+'</ListingType>'
          +'<Quantity>1</Quantity><QuantityAvailable>1</QuantityAvailable><SellingStatus><CurrentPrice currencyID="USD">'+a.price+'</CurrentPrice></SellingStatus></Item>').join('')
        +'</ItemArray><PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages></PaginationResult></ActiveList></GetMyeBaySellingResponse>',{ status:200 });
    throw new Error('想定外の Trading の呼び出し: '+call);
  }
  if(/sell\/fulfillment\/v1\/order\?/.test(url))return new Response(JSON.stringify({ orders:eOrders, total:eOrders.length }),{ status:200 });
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/orders\/v0\/orders/.test(url))return new Response(JSON.stringify({ payload:{ Orders:[] } }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{ status:204 });
  return new Response('{}',{ status:200 });
};
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:true } }),new Date().toISOString()).run();
const call=async(path,body,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:{ 'X-PJ-Key':key||'k', 'content-type':'application/json' }, body:JSON.stringify(body) }:{ headers:{ 'X-PJ-Key':key||'k' } }),env,{ waitUntil(){} }))).body;
const SKU='D-B00BHAF688-U-2612071320', JAN='4582224495559';
const COLS=(o)=>Object.assign({ CustomLabel:SKU, '*Category':'139973', '*Title':"Used PS3 JoJo's Bizarre Adventure All Star Battle Japan Import",
  '*ConditionID':'4000', '*Description':'<div>desc</div>', '*Format':'Auction', '*Duration':'7',
  '*StartPrice':'16.54', BuyItNowPrice:'29.80', BestOfferEnabled:'', MinimumBestOfferPrice:'', '*Quantity':1, '*Location':'Tokyo, Japan',
  ShippingProfileName:'W2000', ReturnProfileName:'Returns 30d', PaymentProfileName:'Pay', '*DispatchTimeMax':'',
  '*ReturnsAcceptedOption':'', '*C:Game Name':"JoJo's Bizarre Adventure All Star Battle", '*C:Platform':'Sony PlayStation 3' },o||{});
const BODY=(o)=>Object.assign({ sku:SKU, jan:JAN, asin:'B00BHAF688', cond:'used', qty:1, cost_yen:900, bought_on:'2026-12-07',
  weight_g:180, title_ja:'ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3', cols:COLS(), pics:[PIC(1),PIC(2)] },o||{});

console.log('=== ① 許可表（足したのは VerifyAddItem と AddItem だけ・write のときだけ）===');
{
  const TR='https://api.ebay.com/ws/api.dll';
  const guard=(c,w)=>{ try{ W.assertReadOnly(TR,'POST',{ 'X-EBAY-API-CALL-NAME':c },!!w); return 'ok'; }catch(e){ return 'blocked'; } };
  ok(guard('VerifyAddItem',true)==='ok'&&guard('AddItem',true)==='ok','★VerifyAddItem・AddItem は write:true で通る');
  ok(guard('AddItem',false)==='blocked'&&guard('VerifyAddItem',false)==='blocked','★★write を付けない AddItem・VerifyAddItem は通らない');
  ok(guard('RelistItem',true)==='blocked'&&guard('EndItem',true)==='blocked'&&guard('ReviseItem',true)==='blocked','★★再出品（RelistItem）・終わらせる（EndItem）・ReviseItem は足していない');
  const mg=fs.readFileSync(new URL('../proxy-sync/migrate-0091-direct-auction.sql',import.meta.url),'utf8');
  ok(/ALTER TABLE direct_list ADD COLUMN auc_fmt TEXT NOT NULL DEFAULT 'fixed'/.test(mg)&&!/UPDATE |DELETE |DROP /.test(mg.replace(/^--.*$/mg,''))&&W.schemaFixOf('auc_end')==='migrate-0091-direct-auction.sql','migrate-0091：列を足すだけ（今ある行は固定価格）');
}

console.log('=== ② 入力の確かめ（開始価格・即決価格 30%・期間・数量1）===');
{
  ok(W.directBinMin(16.54)===21.51&&W.directBinMin(10)===13&&W.directBinMin(20)===26,'即決価格の下限＝開始価格×1.3（セント単位で切り上げ）');
  const k=W.directCheck(BODY());
  ok(k.why.length===0&&k.fmt==='auction'&&k.days===7&&k.bin===29.8&&k.price===16.54,'★そろったオークションの入力は通る（形式・期間・即決価格・開始価格）');
  const low=W.directCheck(BODY({ cols:COLS({ BuyItNowPrice:'21.00' }) }));
  console.log('   '+low.why.join('／'));
  ok(low.why.some((x)=>/即決価格は開始価格より30%以上/.test(x)&&/\$21\.51 以上/.test(x)),'★★★即決価格が開始価格の30%増しに届かなければ止める（いくら以上かも出す）');
  ok(W.directCheck(BODY({ cols:COLS({ BuyItNowPrice:'21.51' }) })).why.length===0,'ちょうど下限なら通る');
  ok(W.directCheck(BODY({ cols:COLS({ BuyItNowPrice:'' }) })).why.length===0&&W.directCheck(BODY({ cols:COLS({ BuyItNowPrice:'' }) })).bin===0,'★即決価格は任意（空なら付けない）');
  ok(W.directCheck(BODY({ cols:COLS({ '*Duration':'14' }) })).why.some((x)=>/3・5・7・10日/.test(x)),'期間は 3・5・7・10日だけ');
  ok(W.directCheck(BODY({ cols:COLS({ '*Quantity':2 }) })).why.some((x)=>/オークションの数量は1/.test(x)),'★数量は1だけ');
  ok(W.directCheck(BODY({ cols:COLS({ '*StartPrice':'' }) })).why.some((x)=>/開始価格がありません/.test(x)),'開始価格が無ければ止める');
  ok(W.directCheck(BODY({ cols:COLS({ ReservePrice:'25' }) })).why.some((x)=>/リザーブ/.test(x)),'最低落札価格（リザーブ）は付けない');
  ok(W.directCheck(BODY({ cols:COLS({ '*Format':'FixedPrice', '*Duration':'GTC', BuyItNowPrice:'', '*Quantity':3 }) })).fmt==='fixed','*Format が FixedPrice なら今までどおり固定価格');
}

console.log('=== ③ Item（XML）===');
{
  const x=W.directItemXml(BODY({ cols:COLS({ BestOfferEnabled:'1', MinimumBestOfferPrice:'15.00' }) }),['https://i.ebayimg.com/a.jpg','https://i.ebayimg.com/b.jpg'],'0123456789ABCDEF0123456789ABCDEF');
  ok(/<ListingType>Chinese<\/ListingType><ListingDuration>Days_7<\/ListingDuration>/.test(x),'★★★オークション（Chinese）・期間 Days_7');
  ok(/<StartPrice currencyID="USD">16\.54<\/StartPrice>/.test(x)&&/<BuyItNowPrice currencyID="USD">29\.80<\/BuyItNowPrice>/.test(x)&&/<Quantity>1<\/Quantity>/.test(x),'★★開始価格・即決価格・数量1');
  ok(!/BestOffer/.test(x)&&!/ReservePrice/.test(x),'★★ベストオファー・自動拒否額・最低落札価格は送らない');
  ok(/<ShippingProfileName>W2000<\/ShippingProfileName>/.test(x)&&/<Name>Platform<\/Name><Value>Sony PlayStation 3<\/Value>/.test(x)&&/<PictureURL>https:\/\/i\.ebayimg\.com\/a\.jpg<\/PictureURL>/.test(x)&&/<SKU>D-B00BHAF688-U-2612071320<\/SKU>/.test(x),'配送ポリシー・Item specifics・写真・SKU は固定価格と同じ');
  const nb=W.directItemXml(BODY({ cols:COLS({ BuyItNowPrice:'' }) }),['https://i.ebayimg.com/a.jpg'],'0123456789ABCDEF0123456789ABCDEF');
  ok(!/BuyItNowPrice/.test(nb),'即決価格が空なら付けない');
  const fx=W.directItemXml(BODY({ cols:COLS({ '*Format':'FixedPrice', '*Duration':'GTC', '*Quantity':3, BestOfferEnabled:'1', MinimumBestOfferPrice:'15.00' }) }),['https://i.ebayimg.com/a.jpg'],'0123456789ABCDEF0123456789ABCDEF');
  ok(/<ListingType>FixedPriceItem<\/ListingType><ListingDuration>GTC<\/ListingDuration>/.test(fx)&&/<Quantity>3<\/Quantity>/.test(fx)&&/MinimumBestOfferPrice/.test(fx)&&!/BuyItNowPrice/.test(fx),'★固定価格は今までどおり（GTC・数量・ベストオファー）');
}

console.log('=== ④ 確認（VerifyAddItem）→ 出品（AddItem）===');
let draft='';
{
  trading=[];
  const v=await call('/direct/verify',BODY());
  console.log('   '+JSON.stringify({ ok:v.ok, fmt:v.fmt, days:v.days, bin:v.bin, start:v.start, end_est:v.end_est, fee:v.fee_total, err:v.detail }));
  ok(v.ok&&trading.map((t)=>t.call).join(',')==='VerifyAddItem','★★★確認は VerifyAddItem だけ（出品はしない・固定価格の Verify も呼ばない）');
  ok(v.fmt==='auction'&&v.days===7&&v.bin===29.8&&v.start===16.54,'★確認の結果に 形式・期間・即決価格・開始価格');
  const est=Date.parse(v.end_est)-Date.now();
  ok(Math.abs(est-7*86400000)<60000,'★終わる日時の見込み（いま出品したら＋7日）');
  ok(v.fee_total===0.1&&v.fee_list.some((f)=>f.name==='BuyItNowFee'),'手数料の見込み（即決価格の手数料も）');
  const row=await env.DB.prepare(`SELECT state,auc_fmt,auc_days,auc_bin,qty,price FROM direct_list WHERE id=?`).bind(v.draft).first();
  ok(row.state==='verified'&&row.auc_fmt==='auction'&&row.auc_days===7&&row.auc_bin===29.8&&row.qty===1&&row.price===16.54,'下書きに 形式・期間・即決価格（数量1・開始価格）');
  draft=v.draft;
  trading=[];
  const [a1,a2]=await Promise.all([call('/direct/add',{ draft }),call('/direct/add',{ draft })]);
  const a3=await call('/direct/add',{ draft });
  console.log('   '+JSON.stringify({ ok:a1.ok, item:a1.item_id, fmt:a1.fmt, end:a1.end_at, st:a1.auc_state }));
  ok(trading.filter((t)=>t.call==='AddItem').length===1&&!trading.some((t)=>/FixedPrice/.test(t.call)),'★★★出品は AddItem を1回だけ（同時押し・押し直しでも二重に出さない）');
  ok((a1.ok||a2.ok)&&a3.ok&&a3.item_id===ITEM_A,'ItemID を返す');
  ok(a3.fmt==='auction'&&a3.end_at===endTime&&a3.auc_state==='live','★★終わる日時は eBay が返した EndTime・様子は「出品中」');
  ok(/<ListingType>Chinese/.test(trading.filter((t)=>t.call==='AddItem')[0].body),'確かめた中身（Chinese）をそのまま送る');
  const sk=await env.DB.prepare(`SELECT cost,purchased_on,prefix FROM skus WHERE seller_sku=?`).bind(SKU).first();
  const it=await env.DB.prepare(`SELECT ebay_item_id FROM items WHERE asin='B00BHAF688' AND cond='used'`).first();
  ok(sk&&sk.cost===900&&sk.prefix==='direct','仕入れの記録（skus：仕入れ値・仕入日）は残す');
  ok(!it||!it.ebay_item_id,'★★★価格の元データ（items）には入れない（自動値下げ・売値の自動反映・在庫補充の対象にしない）');
}

console.log('=== ⑤ 同じ商品のオークションが終わっていない・一覧 ===');
{
  const v=await call('/direct/verify',BODY({ sku:'D-B00BHAF688-U-2612071330', cols:COLS({ CustomLabel:'D-B00BHAF688-U-2612071330' }) }));
  ok(!v.ok&&v.error==='live'&&/オークションがまだ終わっていません/.test(v.detail)&&/ItemID 256700000001/.test(v.detail),'★同じ商品・同じ状態のオークションが終わる前は、もう1つ出さない');
  const l=await call('/direct/auc');
  console.log('   '+JSON.stringify(l.rows));
  ok(l.ok&&l.rows.length===1&&l.rows[0].item_id===ITEM_A&&l.rows[0].auc_state==='live'&&l.rows[0].end_at===endTime&&l.rows[0].bin===29.8,'★GET /direct/auc：オークションの一覧（終わる日時・即決価格・様子）');
  const st=await call('/direct/auc',null,'staff-key-123');
  ok(!st.ok||!st.rows,'作業者のキーでは見られない（管理者だけ）');
}

console.log('=== ⑥ 出品の取り込み：オークションは価格の元データに入れない ===');
{
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,updated_at) VALUES ('B0FIXED001','new','ebay','x',?1)`).bind(new Date().toISOString()).run();
  active=[{ id:ITEM_A, sku:SKU, type:'Chinese', price:18.5 },{ id:ITEM_F, sku:'D-B0FIXED001-N-2612061000', type:'FixedPriceItem', price:40 }];
  const run=W.newRun('t');
  await W.syncEbayActive(env,run);
  const a=await env.DB.prepare(`SELECT ebay_item_id FROM items WHERE asin='B00BHAF688' AND cond='used'`).first();
  const f=await env.DB.prepare(`SELECT ebay_item_id,ebay_price FROM items WHERE asin='B0FIXED001' AND cond='new'`).first();
  console.log('   '+run.notes.join(' / '));
  ok((!a||!a.ebay_item_id)&&f.ebay_item_id===ITEM_F&&f.ebay_price===40,'★★★オークション（Chinese）は items に入れない・固定価格は今までどおり');
  ok(run.notes.some((x)=>/オークションの出品 1件は価格の元データに入れない/.test(x))&&!run.notes.some((x)=>/解析不可/.test(x)),'記録に件数（「取り込めない形」には数えない）');
}

console.log('=== ⑦ 販売連携：落札を固定価格と同じように拾う ===');
{
  eOrders=[{ orderId:'27-11111-22222', creationDate:new Date().toISOString(), orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID',
    buyer:{ username:'secret_buyer' }, lineItems:[{ lineItemId:'900001', sku:SKU, legacyItemId:ITEM_A, soldFormat:'AUCTION', title:'JoJo', quantity:1,
      total:{ value:'31.50', currency:'USD' } }] }];
  const run=W.newRun('orders');
  await W.syncOrders(env,run,0,10);
  const o=await env.DB.prepare(`SELECT asin,cond,qty,amount,sku FROM orders WHERE channel='ebay' AND order_id='27-11111-22222'`).first();
  const ev=await env.DB.prepare(`SELECT type,asin,cond FROM events WHERE type='EBAY_SOLD' AND asin='B00BHAF688'`).all();
  const d=await env.DB.prepare(`SELECT auc_result,auc_final FROM direct_list WHERE id=?`).bind(draft).first();
  const it=await env.DB.prepare(`SELECT sold_keep FROM items WHERE asin='B00BHAF688' AND cond='used'`).first();
  console.log('   '+JSON.stringify({ o, ev:(ev.results||[]).length, d, sk:it&&it.sold_keep }));
  ok(o&&o.asin==='B00BHAF688'&&o.cond==='used'&&o.qty===1&&o.amount===31.5,'★★★落札を注文として取り込む（ASIN・状態・数量・金額＝固定価格と同じ）');
  ok((ev.results||[]).length>=1,'★売れた知らせ（EBAY_SOLD）も固定価格と同じ');
  ok(d.auc_result==='sold'&&d.auc_final===31.5,'★★下書きの表に「落札」と落札額');
  ok(!it||!it.sold_keep,'「売れた値段で保つ」（在庫補充）はオークションでは立てない');
  ok(run.notes.some((x)=>/sk_skip B00BHAF688\|used auction/.test(x)),'記録に理由');
}

console.log('=== ⑧ 終わったオークションの結果（GetItem・読むだけ）===');
{
  /* 2つ目のオークション（売れずに終わる）を作る。 */
  const SKU2='D-4901234567894-N-2612071400';
  endTime=new Date(Date.now()+3*86400000).toISOString();
  const v=await call('/direct/verify',BODY({ sku:SKU2, jan:'4901234567894', asin:'', cond:'new', cols:COLS({ CustomLabel:SKU2, '*ConditionID':'1000', '*Duration':'3', BuyItNowPrice:'' }) }));
  ok(v.ok&&v.days===3&&v.bin===0,'期間3日・即決価格なしでも確かめられる');
  const a=await call('/direct/add',{ draft:v.draft });
  ok(a.ok&&a.end_at===endTime&&a.bin===0,'出品（作り物）');
  const id2=a.draft;
  /* 時間を過ぎたことにする。 */
  const past=new Date(Date.now()-3600000).toISOString();
  endTime=past;   // eBay の GetItem も過ぎた時刻を返す
  await env.DB.prepare(`UPDATE direct_list SET auc_end=?2, item_id='256700000002' WHERE id=?1`).bind(id2,past).run();
  const l0=await call('/direct/auc');
  ok(l0.rows.filter((r)=>r.item_id==='256700000002')[0].auc_state==='ended','時間を過ぎて結果が出る前は「終了（確かめ中）」');
  getItem['256700000002']={ status:'Active', sold:0, bids:0, price:16.54 };
  trading=[];
  const r0=await W.jobDirectAuc(env,{});
  ok(r0.checked===1&&r0.wait===1&&trading.every((t)=>t.call==='GetItem'),'eBay でまだ終わっていなければ待つ（読むだけ＝GetItem だけ）');
  const r1=await W.jobDirectAuc(env,{});
  ok(r1.skip==='none','30分は聞き直さない');
  await env.DB.prepare(`UPDATE direct_list SET auc_checked=NULL WHERE id=?1`).bind(id2).run();
  getItem['256700000002']={ status:'Completed', sold:0, bids:0, price:16.54 };
  const r2=await W.jobDirectAuc(env,{});
  const d=await env.DB.prepare(`SELECT auc_result,auc_bids FROM direct_list WHERE id=?`).bind(id2).first();
  console.log('   '+JSON.stringify({ r2, d }));
  ok(r2.unsold===1&&d.auc_result==='unsold'&&d.auc_bids===0,'★★★売れずに終わった品は「終了・未落札」（unsold）');
  const l=await call('/direct/auc');
  ok(l.rows.filter((r)=>r.item_id==='256700000002')[0].auc_state==='unsold'&&l.rows.filter((r)=>r.item_id===ITEM_A)[0].auc_state==='sold','★一覧で 落札／終了・未落札 が分かる');
  ok(!trading.some((t)=>/Relist|Add|Revise|End/.test(t.call)),'★★再出品はしない（手で）・書き込みは無い');
  const r3=await W.jobDirectAuc(env,{});
  ok(r3.skip==='none','結果が出た行はもう聞かない');
}
await T.done();
