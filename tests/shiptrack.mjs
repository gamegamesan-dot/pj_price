/* Worker：追跡番号を eBay に API で入れる（8.239・カジの依頼・12/18）

   ・POST /ship/track/check … getOrder（読むだけ）で注文を引く。商品名・SKU・数量・国・発送の状態・入っている追跡番号を返す
     **氏名・住所・買い手の ID は控えない**。12/21 から届け先（氏名・住所・電話）と値段は**返すだけ**（発送ラベル用・控えない）
   ・POST /ship/track/send … CompleteSale（Shipped=true・ShipmentTrackingDetails）で送る
     すでに追跡番号が入っている注文は force:true が無いかぎり止まる（上書きしない）
   ・CompleteSale は write:true を付けた呼び出しだけが許可リストを通る
   ・追跡番号は空白と記号を取り、日本郵便は 英字2＋数字9＋JP（9桁めは S10 の確かめの数字）でなければ止める
   ・作業者のキーでは使えない（/ship/ は管理者だけ）
   ・Actions のログ（sync_runs.note）には注文番号と追跡番号の下4桁だけ
   **この試験は eBay に本当には送らない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：追跡番号を eBay に入れる（8.239）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('shiptrack');

const OID='26-15545-73482';
const JP_OK='EX123456785JP';            // 12345678 → 確かめの数字 5
const JP_OK2='RR473124829JP';           // 47312482 → 9（UPU の例と同じ数字）
const NAME='Taro Buyer', STREET='1-2-3 Secret Street', BUYER='secretbuyer99';
let calls=[], trading=[], csMode='ok', fulfilled=[], orderMode='ok', carriersMode='ok';
const xml=(call,ack,body)=>'<?xml version="1.0"?><'+call+'Response xmlns="urn:ebay:apis:eBLBaseComponents">'
  +'<Timestamp>2026-12-18T00:00:00Z</Timestamp><Ack>'+ack+'</Ack>'+(body||'')+'</'+call+'Response>';
const ORDER=()=>({ orderId:OID, legacyOrderId:'1234-5678', creationDate:'2026-12-17T10:00:00.000Z',
  orderFulfillmentStatus: fulfilled.length?'FULFILLED':'NOT_STARTED', orderPaymentStatus:'PAID',
  cancelStatus:{ cancelState: orderMode==='canceled'?'CANCELED':'NONE_REQUESTED' },
  buyer:{ username:BUYER, buyerRegistrationAddress:{ fullName:NAME } },
  fulfillmentStartInstructions:[{ shippingStep:{ shippingServiceCode:'JP_EMS',
    shipTo:{ fullName:NAME, primaryPhone:{ phoneNumber:'5551234567' }, email:'buyer@example.com',
      contactAddress:{ addressLine1:STREET, addressLine2:'Apt 9Z', city:'Springfield', stateOrProvince:'IL', postalCode:'62704', countryCode:'US' } } } }],
  pricingSummary:{ priceSubtotal:{ value:'61.20', currency:'USD' }, deliveryCost:{ value:'15.00', currency:'USD' }, total:{ value:'76.20', currency:'USD' } },
  lineItems:[{ lineItemId:'10001', legacyItemId:'257890123456', sku:'W-4573173320011', title:'Test Figure Nendoroid',
    quantity:1, lineItemFulfillmentStatus:'NOT_STARTED', lineItemCost:{ value:'61.20', currency:'USD' } }] });
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, method:o.method||'GET', headers:o.headers||{}, body:String(o.body||'') });
  if(/identity\/v1\/oauth2\/token/.test(url))
    return new Response(JSON.stringify({ access_token:'tok-SECRET', expires_in:7200 }),{ status:200, headers:{ 'content-type':'application/json' } });
  if(/sell\/fulfillment\/v1\/order\/[\d-]+\/shipping_fulfillment$/.test(url)){
    if(orderMode==='fferr')return new Response('{}',{ status:500 });
    return new Response(JSON.stringify({ total:fulfilled.length, fulfillments:fulfilled.map((f,k)=>({ fulfillmentId:'F'+k,
      shipmentTrackingNumber:f.no, shippingCarrierCode:f.c, shippedDate:'2026-12-18T01:00:00.000Z', lineItems:[{ lineItemId:'10001', quantity:1 }] })) }),
      { status:200, headers:{ 'content-type':'application/json' } });
  }
  if(/sell\/fulfillment\/v1\/order\/[\d-]+$/.test(url)){
    if(orderMode==='404')return new Response(JSON.stringify({ errors:[{ errorId:32100 }] }),{ status:404 });
    return new Response(JSON.stringify(ORDER()),{ status:200, headers:{ 'content-type':'application/json' } });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    trading.push({ call, body:String(o.body||'') });
    if(call==='GeteBayDetails'){
      if(carriersMode==='ng')return new Response(xml(call,'Failure'),{ status:200 });
      return new Response(xml(call,'Success',
        '<ShippingCarrierDetails><ShippingCarrierID>1</ShippingCarrierID><Description>Japan Post</Description><ShippingCarrier>JapanPost</ShippingCarrier></ShippingCarrierDetails>'
       +'<ShippingCarrierDetails><ShippingCarrierID>2</ShippingCarrierID><Description>SpeedPAK</Description><ShippingCarrier>SpeedPAK</ShippingCarrier></ShippingCarrierDetails>'
       +'<ShippingCarrierDetails><ShippingCarrierID>3</ShippingCarrierID><Description>DHL Express</Description><ShippingCarrier>DHL</ShippingCarrier></ShippingCarrierDetails>'),{ status:200 });
    }
    if(call==='CompleteSale'){
      const b=String(o.body||'');
      if(csMode==='auth')return new Response(xml(call,'Failure','<Errors><ShortMessage>Insufficient permissions to fulfill the request.</ShortMessage>'
        +'<LongMessage>Insufficient permissions to fulfill the request.</LongMessage><ErrorCode>21916984</ErrorCode><SeverityCode>Error</SeverityCode></Errors>'),{ status:200 });
      if(csMode==='ng')return new Response(xml(call,'Failure','<Errors><ShortMessage>Invalid tracking number.</ShortMessage>'
        +'<LongMessage>The tracking number is not valid for the carrier.</LongMessage><ErrorCode>21916808</ErrorCode><SeverityCode>Error</SeverityCode></Errors>'),{ status:200 });
      fulfilled.push({ no:/<ShipmentTrackingNumber>([^<]+)</.exec(b)[1], c:/<ShippingCarrierUsed>([^<]+)</.exec(b)[1] });
      return new Response(xml(call,'Success'),{ status:200 });
    }
    throw new Error('想定外の Trading の呼び出し: '+call);
  }
  throw new Error('想定外の通信: '+url);
};
const mkEnv=()=>makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt-SECRET' });
const H=(k)=>({ 'X-PJ-Key':k, 'content-type':'application/json' });
const call=async(env,path,body,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:H(key||'k'), body:JSON.stringify(body) }:{ headers:H(key||'k') }),env,{ waitUntil(){} })));
const reset=()=>{ calls=[]; trading=[]; csMode='ok'; fulfilled=[]; orderMode='ok'; carriersMode='ok'; };
const notes=async(env)=>((await env.DB.prepare(`SELECT note FROM sync_runs`).all()).results||[]).map((r)=>String(r.note||'')).join(' | ');

console.log('=== 注文番号の形 ===');
ok(W.shipTrackOid('26-15545-73482')===OID,'画面の形（26-15545-73482）はそのまま');
ok(W.shipTrackOid(' 26 15545 73482 ')===OID,'空白まじり（コピーのときの空白）も受ける');
ok(W.shipTrackOid('261554573482')===OID,'ハイフン無しの12桁も受ける');
ok(W.shipTrackOid('２６－１５５４５－７３４８２')===OID,'全角の数字と横棒も受ける');
ok(W.shipTrackOid('26-15545-7348')==='','桁が足りないものは止める');
ok(W.shipTrackOid('110000000000-2000000000000')==='','古い形（ItemID-取引番号）は受けない');
ok(W.shipTrackOid("26-15545-73482/../x")==='','記号まじりは受けない');

console.log('=== 追跡番号の形 ===');
ok(W.shipS10Check('47312482')===9,'S10 の確かめの数字（UPU の例 47312482 → 9）');
ok(W.shipS10Check('12345678')===5,'S10（12345678 → 5）');
ok(W.shipTrackNorm(' ex 1234-5678-5 jp ')==='EX123456785JP','空白・記号を取り、大文字にする');
ok(W.shipTrackNorm('ＥＸ１２３４５６７８５ＪＰ')==='EX123456785JP','全角も半角に');
let c=W.shipTrackCheckNo('japanpost','EX 1234 5678 5 JP');
ok(c.ok&&c.tracking===JP_OK,'日本郵便：英字2＋数字9＋JP は通る');
ok(W.shipTrackCheckNo('japanpost','RR473124829JP').ok,'RR も通る');
ok(W.shipTrackCheckNo('japanpost','CP473124829JP').ok&&W.shipTrackCheckNo('japanpost','LX473124829JP').ok,'CP・LX も通る');
c=W.shipTrackCheckNo('japanpost','EX123456789JP');
ok(!c.ok&&/数字が合いません/.test(c.why),'確かめの数字が合わない（打ち間違い）は止める');
ok(!W.shipTrackCheckNo('japanpost','EX12345678JP').ok,'数字が8桁は止める');
ok(!W.shipTrackCheckNo('japanpost','EX123456785US').ok,'JP で終わらないものは止める');
ok(!W.shipTrackCheckNo('japanpost','1234567890').ok,'数字だけは止める');
ok(!W.shipTrackCheckNo('japanpost','').ok,'空は止める');
ok(W.shipTrackCheckNo('other','1Z999AA10123456784').ok,'その他：英数字8〜40文字は通る');
ok(!W.shipTrackCheckNo('other','ABC').ok,'その他：短すぎるものは止める');

console.log('=== CompleteSale の中身（XML）===');
const X=W.shipCompleteSaleXml(OID,'JapanPost',JP_OK);
ok(/^<\?xml version="1\.0" encoding="utf-8"\?><CompleteSaleRequest xmlns="urn:ebay:apis:eBLBaseComponents">/.test(X),'CompleteSaleRequest（名前空間つき）');
ok(X.indexOf('<OrderID>'+OID+'</OrderID>')>0,'OrderID は画面の形のまま');
ok(X.indexOf('<Shipped>true</Shipped>')>0,'Shipped=true');
ok(/<Shipment><ShipmentTrackingDetails><ShippingCarrierUsed>JapanPost<\/ShippingCarrierUsed><ShipmentTrackingNumber>EX123456785JP<\/ShipmentTrackingNumber><\/ShipmentTrackingDetails><\/Shipment>/.test(X),
  'Shipment/ShipmentTrackingDetails に ShippingCarrierUsed と ShipmentTrackingNumber');
ok(!/FeedbackInfo|<Paid>|ItemID|TransactionID/.test(X),'フィードバック・支払いの印・ItemID は送らない');
ok(/<ErrorLanguage>en_US<\/ErrorLanguage>/.test(X),'エラーは英語の文で受ける');
ok(W.shipCompleteSaleXml(OID,'A&B','X<1').indexOf('A&amp;B')>0,'値は XML の記号を逃がす');

console.log('=== 許可リスト（write:true の呼び出しだけ通る）===');
const TR='https://api.ebay.com/ws/api.dll';
const pass=(call,w)=>{ try{ W.assertReadOnly(TR,'POST',{ 'X-EBAY-API-CALL-NAME':call },!!w); return true; }catch(e){ return false; } };
ok(W.EBAY_SHIP_CALLS.length===1&&W.EBAY_SHIP_CALLS[0]==='CompleteSale','書き込みは CompleteSale だけ');
ok(!pass('CompleteSale',false),'CompleteSale は write:true が無いと止まる');
ok(pass('CompleteSale',true),'CompleteSale は write:true なら通る');
ok(pass('GeteBayDetails',false),'GeteBayDetails（配送会社の一覧）は読むだけで通る');
const fpass=(u)=>{ try{ W.assertReadOnly(u,'GET',{},false); return true; }catch(e){ return false; } };
ok(fpass('https://api.ebay.com/sell/fulfillment/v1/order/'+OID),'getOrder（番号で1件）は読むだけで通る');
ok(fpass('https://api.ebay.com/sell/fulfillment/v1/order/'+OID+'/shipping_fulfillment'),'getShippingFulfillments も読むだけで通る');
ok(!fpass('https://api.ebay.com/sell/fulfillment/v1/order/'+OID+'/shipping_fulfillment/F1/x'),'その下の別の形は通らない');
let blocked=false;
try{ W.assertReadOnly('https://api.ebay.com/sell/fulfillment/v1/order/'+OID+'/shipping_fulfillment','POST',{},true); }catch(e){ blocked=true; }
ok(blocked,'createShippingFulfillment（POST）は write:true でも通らない（使わない）');
ok(!pass('EndItem',true)&&!pass('RelistItem',true),'EndItem・RelistItem は足していない');

console.log('=== 配送会社の値 ===');
const CARS={ ok:true, list:[{ c:'JapanPost', d:'Japan Post' },{ c:'SpeedPAK', d:'SpeedPAK' },{ c:'DHL', d:'DHL Express' }] };
ok(W.shipCarrierCode('japanpost','',CARS).code==='JapanPost','日本郵便 → JapanPost');
ok(W.shipCarrierCode('japanpost','',{ ok:false, list:[] }).code==='JapanPost','一覧が読めなくても日本郵便は JapanPost');
ok(W.shipCarrierCode('speedpak','',CARS).code==='SpeedPAK','SpeedPAK → eBay の一覧にある値');
ok(!W.shipCarrierCode('speedpak','',{ ok:true, list:[{ c:'JapanPost', d:'Japan Post' }] }).ok,'SpeedPAK が一覧に無ければ止める');
ok(W.shipCarrierCode('other','dhl express',CARS).code==='DHL','その他：名前（Description）でも一覧の値に直す');
ok(!W.shipCarrierCode('other','Nowhere Courier',CARS).ok,'その他：一覧に無い名前は止める');
ok(!W.shipCarrierCode('other','<b>',CARS).ok,'その他：記号は止める');
ok(!W.shipCarrierCode('fedex?','',CARS).ok,'選べない値は止める');

console.log('=== /ship/track/check（読むだけ）===');
reset();
let env=mkEnv();
let r=await call(env,'/ship/track/check',{ orderId:OID });
ok(r.body.ok===true,'注文を読めた');
ok(r.body.order_id===OID&&r.body.status==='NOT_STARTED'&&r.body.status_ja==='未発送','注文番号と発送の状態（未発送）');
ok(r.body.country==='US','送り先の国（2文字）だけ');
ok(r.body.lines.length===1&&r.body.lines[0].title==='Test Figure Nendoroid'&&r.body.lines[0].sku==='W-4573173320011'&&r.body.lines[0].qty===1,'商品名・SKU・数量');
ok(Array.isArray(r.body.tracking)&&r.body.tracking.length===0,'まだ追跡番号は入っていない');
ok(r.body.carriers.ok&&r.body.carriers.japanpost&&r.body.carriers.speedpak==='SpeedPAK','eBay の配送会社の一覧に JapanPost と SpeedPAK がある');
let txt=JSON.stringify(r.body);
const st=r.body.ship_to||{};
ok(st.full_name===NAME&&st.line1===STREET&&st.line2==='Apt 9Z'&&st.city==='Springfield'&&st.state==='IL'&&st.postal==='62704'&&st.country==='US'&&st.phone==='5551234567',
  '★12/21 届け先（氏名・住所1/2・市・州・郵便番号・国・電話）を返す（発送ラベル用）');
ok(r.body.lines[0].cost&&r.body.lines[0].cost.value==='61.20'&&r.body.lines[0].cost.currency==='USD'&&r.body.total&&r.body.total.value==='76.20'&&r.body.delivery.value==='15.00','★行ごとの lineItemCost（USD）と注文の合計');
ok(txt.indexOf(BUYER)<0&&txt.indexOf('buyer@example.com')<0,'買い手の ID・メールは返さない');
const allDb=async(e)=>{
  const tb=((await e.DB.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all()).results||[]).map((x)=>x.name).filter((n)=>!/^sqlite_|^_cf/.test(n));
  let out='';
  for(const n of tb){ try{ out+=JSON.stringify(((await e.DB.prepare('SELECT * FROM "'+n+'"').all()).results||[])); }catch(err){} }
  return out;
};
let db=await allDb(env);
ok([NAME,STREET,'Apt 9Z','62704','5551234567','Springfield',BUYER].every((x)=>db.indexOf(x)<0),'★★★D1（どの表にも・sync_state・sync_runs のメモ）に氏名・住所・電話を控えない');
ok(r.body.ok&&W.shipToOf({ shipTo:{} }).full_name===''&&W.shipMoney({ value:'9000', currency:'JPY', convertedFromValue:'61.20', convertedFromCurrency:'USD' }).value==='61.20','円に直された金額は元の USD を出す');
ok(trading.every((t)=>t.call!=='CompleteSale'),'確かめるだけでは CompleteSale を呼ばない');
ok(calls.every((x)=>x.method==='GET'||/ws\/api\.dll|oauth2/.test(x.url)),'eBay の注文は GET で読むだけ');
ok((await notes(env)).indexOf(OID)<0,'ログに注文番号の全部を出さない');
ok(r.body.can_send===true,'送れる（取り消されていない）');
trading=[];
await call(env,'/ship/track/check',{ orderId:OID });
ok(!trading.some((t)=>t.call==='GeteBayDetails'),'配送会社の一覧は控えを使う（毎回は読まない）');

r=await call(env,'/ship/track/check',{ orderId:'26-1554' });
ok(r.body.ok===false&&r.body.error==='bad_order','形の違う注文番号は eBay に聞かずに止める');
reset(); orderMode='404';
r=await call(env,'/ship/track/check',{ orderId:OID });
ok(r.body.ok===false&&r.body.error==='not_found','見つからない注文は not_found');
reset(); orderMode='canceled';
r=await call(env,'/ship/track/check',{ orderId:OID });
ok(r.body.ok&&r.body.cancel==='canceled'&&r.body.can_send===false&&r.body.warn.some((w)=>/取り消され/.test(w)),'取り消された注文は送れないと出す');

console.log('=== 作業者のキーでは使えない ===');
reset(); env=mkEnv();
r=await call(env,'/ship/track/check',{ orderId:OID },'staff-key-123');
ok(r.status===403,'作業者のキーで /ship/track/check は 403');
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK },'staff-key-123');
ok(r.status===403&&!trading.some((t)=>t.call==='CompleteSale'),'作業者のキーで /ship/track/send は 403（送らない）');

console.log('=== /ship/track/send（作り物の eBay に送る）===');
reset(); env=mkEnv();
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:'ex-1234 5678 5jp' });
ok(r.body.ok===true,'送れた');
const cs=trading.filter((t)=>t.call==='CompleteSale');
ok(cs.length===1,'CompleteSale は1回だけ');
ok(cs[0]&&cs[0].body===W.shipCompleteSaleXml(OID,'JapanPost',JP_OK),'送った中身は整えた追跡番号（EX123456785JP）・JapanPost・OrderID');
const csCall=calls.find((x)=>/ws\/api\.dll/.test(x.url)&&x.headers['X-EBAY-API-CALL-NAME']==='CompleteSale');
ok(csCall&&csCall.headers['X-EBAY-API-COMPATIBILITY-LEVEL']==='1193'&&csCall.headers['X-EBAY-API-SITEID']==='0','COMPATIBILITY-LEVEL 1193・SITEID 0');
ok(r.body.confirmed===true&&r.body.status==='FULFILLED','送ったあと読み直して、追跡番号が入ったのを確かめた');
ok(r.body.sent&&r.body.sent.order_id===OID&&r.body.sent.carrier==='JapanPost'&&r.body.sent.tracking===JP_OK&&r.body.sent.result==='sent'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.body.sent.at_jst),
  '控え：注文番号・配送会社・追跡番号・日時（日本時間）');
let log=(await call(env,'/ship/track/log')).body;
ok(log.ok&&log.rows.length===1&&log.rows[0].tracking===JP_OK,'送った控えを /ship/track/log で読める');
db=JSON.stringify(((await env.DB.prepare(`SELECT k,v FROM sync_state`).all()).results||[]));
ok(db.indexOf(NAME)<0&&db.indexOf(STREET)<0&&db.indexOf(BUYER)<0&&db.indexOf('62704')<0,'控えに買い手の情報は入らない');
ok(!r.body.ship_to&&JSON.stringify(r.body).indexOf(NAME)<0&&JSON.stringify(r.body).indexOf(STREET)<0,'★送る（/ship/track/send）の返事には届け先を入れない');
db=await allDb(env);
ok([NAME,STREET,'Apt 9Z','62704','5551234567','Springfield'].every((x)=>db.indexOf(x)<0),'★★★送ったあとも、D1 のどの表にも届け先は入らない');
let nt=await notes(env);
ok(nt.indexOf(OID)<0&&nt.indexOf(JP_OK)<0&&/…3482/.test(nt)&&/…85JP/.test(nt),'ログは注文番号・追跡番号の下4桁だけ');
ok(nt.indexOf('tok-SECRET')<0&&nt.indexOf('rt-SECRET')<0,'ログにトークンを出さない');

console.log('=== 2回押し・上書きの防ぎ ===');
trading=[];
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='already_sent','pj からもう送った注文は止める（2回押し）');
ok(!trading.some((t)=>t.call==='CompleteSale'),'2回めは CompleteSale を呼ばない');
reset(); env=mkEnv();
fulfilled=[{ no:JP_OK2, c:'JapanPost' }];                    // eBay のサイトで先に入れてあった
r=await call(env,'/ship/track/check',{ orderId:OID });
ok(r.body.tracking.length===1&&r.body.tracking[0].number===JP_OK2&&r.body.tracking[0].carrier==='JapanPost','確かめるで、入っている追跡番号と配送会社が出る');
ok(r.body.warn.some((w)=>/すでに追跡番号/.test(w)),'「すでに入っています」と出す');
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='has_tracking'&&r.body.existing[0].number===JP_OK2,'force が無ければ上書きせずに止まる');
ok(!trading.some((t)=>t.call==='CompleteSale'),'止まったときは CompleteSale を呼ばない');
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK, force:'true' });
ok(r.body.error==='has_tracking','force は true（真偽）だけ受ける（文字の "true" では上書きしない）');
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK, force:true });
ok(r.body.ok===true&&trading.filter((t)=>t.call==='CompleteSale').length===1&&r.body.sent.force===true,'force:true なら送る（控えに上書きの印）');
reset(); env=mkEnv(); orderMode='fferr';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='tracking_unknown'&&!trading.some((t)=>t.call==='CompleteSale'),'入っている追跡番号が読めないときも送らない');

console.log('=== 同時に2回（印）===');
reset(); env=mkEnv();
ok(await W.shipTrackLock(env,OID)===true,'1回めは印を置ける');
ok(await W.shipTrackLock(env,OID)===false,'置いてあるあいだは2回めを置けない');
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='busy'&&!trading.some((t)=>t.call==='CompleteSale'),'送っているところへの2回めは止める');
await env.DB.prepare(`UPDATE sync_state SET updated_at=?1 WHERE k=?2`).bind(new Date(Date.now()-5*60*1000).toISOString(),'ship.track.lock.'+OID).run();
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===true,'古い印（2分より前）は外して送れる');
ok((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind('ship.track.lock.'+OID).first()).v==='0','送り終えたら印を外す');

console.log('=== 入力の誤りは eBay に送らない ===');
reset(); env=mkEnv();
for(const [b,err,l] of [
  [{ orderId:OID, carrier:'japanpost', tracking:'EX123456789JP' },'bad_tracking','確かめの数字が合わない追跡番号'],
  [{ orderId:OID, carrier:'japanpost', tracking:'1234567890' },'bad_tracking','日本郵便の形でない追跡番号'],
  [{ orderId:OID, carrier:'japanpost', tracking:'' },'bad_tracking','追跡番号が空'],
  [{ orderId:OID, carrier:'yamato', tracking:JP_OK },'bad_carrier','選べない配送会社'],
  [{ orderId:OID, carrier:'other', other:'Nowhere Courier', tracking:'AB12345678' },'bad_carrier','eBay の一覧に無い配送会社'],
  [{ orderId:'abc', carrier:'japanpost', tracking:JP_OK },'bad_order','形の違う注文番号'] ]){
  r=await call(env,'/ship/track/send',b);
  ok(r.body.ok===false&&r.body.error===err,l+' は止める（'+err+'）');
}
ok(!trading.some((t)=>t.call==='CompleteSale'),'どれも CompleteSale を呼んでいない');
reset(); env=mkEnv(); orderMode='canceled';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='canceled'&&!trading.some((t)=>t.call==='CompleteSale'),'取り消された注文には送らない');

console.log('=== SpeedPAK・その他 ===');
reset(); env=mkEnv();
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'speedpak', tracking:'EJ00012345678JP' });
ok(r.body.ok===true&&/<ShippingCarrierUsed>SpeedPAK</.test((trading.find((t)=>t.call==='CompleteSale')||{}).body||''),'SpeedPAK は eBay の一覧の値で送る');
reset(); env=mkEnv(); carriersMode='ng';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'speedpak', tracking:'EJ00012345678JP' });
ok(r.body.ok===false&&r.body.error==='bad_carrier'&&!trading.some((t)=>t.call==='CompleteSale'),'一覧が読めないときの SpeedPAK は止める');
reset(); env=mkEnv(); carriersMode='ng';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===true,'一覧が読めなくても日本郵便（JapanPost）は送れる');
reset(); env=mkEnv();
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'other', other:'DHL Express', tracking:'1234567890' });
ok(r.body.ok===true&&/<ShippingCarrierUsed>DHL</.test((trading.find((t)=>t.call==='CompleteSale')||{}).body||''),'その他は一覧の値（DHL）に直して送る');

console.log('=== eBay が断ったとき ===');
reset(); env=mkEnv(); csMode='ng';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='ebay'&&r.body.errors[0].code==='21916808'&&/not valid/.test(r.body.errors[0].long),'eBay のエラー文（番号と原文）を返す');
ok(r.body.sent&&r.body.sent.result==='failed'&&/21916808/.test(r.body.sent.err),'失敗も控える');
log=(await call(env,'/ship/track/log')).body;
ok(log.rows[0].result==='failed','控えの一覧にも失敗が出る');
trading=[]; csMode='ok';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===true,'失敗のあとは、直してもう一度送れる');
reset(); env=mkEnv(); csMode='auth';
r=await call(env,'/ship/track/send',{ orderId:OID, carrier:'japanpost', tracking:JP_OK });
ok(r.body.ok===false&&r.body.error==='auth'&&/同意のやり直し/.test(r.body.detail),'権限が足りないときは auth（同意のやり直しが要るかもしれない）と出す');

T.done();
