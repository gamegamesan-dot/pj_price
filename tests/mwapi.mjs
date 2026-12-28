/* Worker：MW 無在庫の API 出品（8.238・カジの依頼・12/18）

   ・⚙ mwApiOn（既定 切）が切のあいだは /direct/mw/verify・/direct/mw/add は何もしない（ダブり確認 /direct/mw/live は読むだけなので動く）
   ・作業者のキーでは使えない（管理者だけ・/direct/ の決まり）
   ・SKU は今の無在庫の形 W-<JAN>。CSV と同じ中身（csvRowFor の列）・写真は eBay（EPS）に預けてから
   ・確認（verify）は VerifyAddFixedPriceItem だけ（**出品はしない**）
   ・出品（add）は /direct/add と同じ二重出品の防ぎ方（下書きの状態・Item.UUID・同じ SKU）
   ・出品前のダブり確認は pj-sync の控え（items・jan_map・下書き）だけで見る（**eBay は呼ばない**）
   ・出品できたら items（W<JAN>・新品）に ItemID・売値・数量・原価・写真の印。仕入れの記録（skus）は作らない（無在庫）
   ・Actions のログ（sync_runs.note）に商品名・値段・ItemID の全部を出さない
   **この試験は eBay に本当には出品しない**（通信はすべて作り物。Add の呼び出しも作り物が数えるだけ）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：MW 無在庫の API 出品（8.238）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwapi');

const PIC=(n)=>'https://pj-img.example.workers.dev/i/20261218/0123abcd-4567-89ab-cdef-0123456789'+String(n).padStart(2,'0')+'.jpg';
let calls=[], trading=[], verifyMode='ok', addMode='ok', addSeen=0;
const ITEM_ID='257890123456';
const xmlOk=(call,extra)=>'<?xml version="1.0"?><'+call+'Response xmlns="urn:ebay:apis:eBLBaseComponents">'
  +'<Timestamp>2026-12-18T00:00:00Z</Timestamp><Ack>'+(extra&&extra.ack||'Success')+'</Ack>'+(extra&&extra.body||'')+'</'+call+'Response>';
const FEES='<Fees><Fee><Name>InsertionFee</Name><Fee currencyID="USD">0.35</Fee></Fee><Fee><Name>ListingFee</Name><Fee currencyID="USD">0.35</Fee></Fee></Fees>';
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, method:o.method||'GET', headers:o.headers||{}, body:String(o.body||'') });
  if(/identity\/v1\/oauth2\/token/.test(url))
    return new Response(JSON.stringify({ access_token:'tok-SECRET', expires_in:7200 }),{ status:200, headers:{ 'content-type':'application/json' } });
  if(/create_image_from_url/.test(url)){
    const n=calls.filter((c)=>/create_image_from_url/.test(c.url)).length;
    return new Response('',{ status:201, headers:{ location:'https://apim.ebay.com/commerce/media/v1_beta/image/IMG-'+n } });
  }
  if(/commerce\/media\/v1_beta\/image\/IMG-\d+$/.test(url)){
    const id=url.split('/').pop();
    const s=Buffer.from('1600X1200').toString('base64').replace(/=+$/,'');
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+s+'/z/'+id+'/$_57.JPG',
      expirationDate:'2027-01-01T00:00:00.000Z' }),{ status:200, headers:{ 'content-type':'application/json' } });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    trading.push({ call, body:String(o.body||'') });
    if(call==='VerifyAddFixedPriceItem'){
      if(verifyMode==='ng')return new Response(xmlOk(call,{ ack:'Failure', body:'<Errors><ShortMessage>Item specific Brand is missing.</ShortMessage>'
        +'<LongMessage>The item specific Brand is missing. Add Brand to this listing.</LongMessage><ErrorCode>21919303</ErrorCode>'
        +'<SeverityCode>Error</SeverityCode></Errors>' }),{ status:200 });
      return new Response(xmlOk(call,{ body:FEES }),{ status:200 });
    }
    if(call==='AddFixedPriceItem'){
      addSeen++;
      if(addMode==='throw')throw new Error('network down (試験)');
      if(addMode==='dup')return new Response(xmlOk(call,{ ack:'Failure', body:'<Errors><ShortMessage>Duplicate UUID used.</ShortMessage>'
        +'<LongMessage>The item was already listed. (item ID='+ITEM_ID+')</LongMessage><ErrorCode>488</ErrorCode><SeverityCode>Error</SeverityCode></Errors>' }),{ status:200 });
      return new Response(xmlOk(call,{ body:'<ItemID>'+ITEM_ID+'</ItemID><StartTime>2026-12-18T00:00:00Z</StartTime>'+FEES }),{ status:200 });
    }
    throw new Error('想定外の Trading の呼び出し: '+call);
  }
  if(/discord/.test(url))return new Response('',{ status:204 });
  throw new Error('想定外の通信: '+url);
};

const mkEnv=async(st)=>{
  const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt-SECRET' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:st||{} }),new Date().toISOString()).run();
  return env;
};
const H=(k)=>({ 'X-PJ-Key':k, 'content-type':'application/json' });
const call=async(env,path,body,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:H(key||'k'), body:JSON.stringify(body) }:{ headers:H(key||'k') }),env,{ waitUntil(){} })));
const JAN='4573173320011', SKU='W-'+JAN, TITLE='Test Figure Nendoroid Japan Official';
const COLS=(o)=>Object.assign({ CustomLabel:SKU, '*Category':'261068', '*Title':TITLE,
  StoreCategory:'', '*ConditionID':'1000', '*Description':'<div>MW test</div>', '*Format':'FixedPrice', '*Duration':'GTC',
  '*StartPrice':'61.20', '*Quantity':1, '*Location':'Tokyo, Japan', ShippingProfileName:'W2000MW',
  ReturnProfileName:'Returns 30d', PaymentProfileName:'Managed Payments', '*DispatchTimeMax':'',
  '*ReturnsAcceptedOption':'', BestOfferEnabled:'1', MinimumBestOfferPrice:'52.10', ImmediatePayRequired:'',
  '*C:Type':'Action Figure', 'C:Brand':'Good Smile Company', 'C:Franchise':'', 'C:Country of Origin':'China', 'C:MPN':'Does not apply' },o||{});
const BODY=(o)=>Object.assign({ sku:SKU, jan:JAN, asin:'', cost_yen:4380, weight_g:400, title_ja:'テストのフィギュア',
  cols:COLS(), pics:[PIC(1),PIC(2),PIC(3)] },o||{});

console.log('=== 入力の確かめ（directCheck の無在庫の形）===');
ok(W.directCheck(BODY(),'mw').why.length===0,'そろった無在庫の行は通る');
ok(W.MW_API_SKU_RE.test(SKU)&&!W.DIRECT_SKU_RE.test(SKU),'SKU は W-<JAN13桁>（スマホで出品の D- とは別）');
ok(W.directCheck(BODY(),'mw').cond==='new','無在庫は新品');
ok(W.directCheck(BODY({ sku:'D-'+JAN+'-N-2612181000', cols:COLS({ CustomLabel:'D-'+JAN+'-N-2612181000' }) }),'mw').why.some((x)=>/W-<JAN/.test(x)),'D- の SKU は無在庫の口では受けない');
ok(W.directCheck(BODY({ jan:'4573173320028' }),'mw').why.some((x)=>/JAN が合いません/.test(x)),'SKU と JAN が違えば止める');
ok(W.directCheck(BODY({ cols:COLS({ '*Format':'Auction', '*Duration':'7' }) }),'mw').why.some((x)=>/オークション/.test(x)),'無在庫はオークションで出さない');
const many=[]; for(let i=1;i<=13;i++)many.push(PIC(i));
ok(W.directCheck(BODY({ pics:many }),'mw').why.length===0,'写真は13枚でも通る（CSV と同じく24枚まで）');
ok(W.directCheck(BODY({ pics:many.concat(many) }),'mw').why.some((x)=>/24枚/.test(x)),'25枚以上は止める');
ok(W.directCheck(BODY({ sku:SKU }),undefined).why.some((x)=>/D-<ASIN/.test(x)),'スマホで出品の口（kind なし）は今までどおり D- だけ');

console.log('=== ⚙ が切・作業者のキー ===');
{
  const env=await mkEnv({});
  calls=[];
  const v=(await call(env,'/direct/mw/verify',BODY())).body;
  const a=(await call(env,'/direct/mw/add',{ draft:'0123456789ABCDEF0123456789ABCDEF' })).body;
  ok(v.error==='off'&&a.error==='off'&&v.server.mwApiOn==='none'&&/無在庫は API で出品する/.test(v.detail),'★⚙「無在庫は API で出品する」が切（未設定）のあいだは確認も出品もしない');
  const l=(await call(env,'/direct/mw/live',{ jans:[JAN] })).body;
  ok(l.ok&&l.jans[JAN]&&l.jans[JAN].live===false,'ダブり確認は⚙が切でも使える（読むだけ）');
  ok(calls.length===0,'★⚙が切のあいだも、ダブり確認でも、eBay には何も送らない');
  const env2=await mkEnv({ mwApiOn:true, ebayDirectOn:false });
  const s1=await call(env2,'/direct/mw/verify',BODY(),'staff-key-123');
  const s2=await call(env2,'/direct/mw/live',{ jans:[JAN] },'staff-key-123');
  ok(s1.status===403&&s2.status===403,'作業者のキーでは使えない（管理者だけ）');
  const d=(await call(env2,'/direct/verify',BODY())).body;
  ok(d.error==='off','無在庫の⚙だけ入でも、スマホで出品（/direct/verify）は今までどおり ebayDirectOn で止まる');
  const env3=await mkEnv({ mwApiOn:'1' });
  ok((await call(env3,'/direct/mw/verify',BODY())).body.error==='off','⚙の値は true のときだけ入（文字の "1" では動かない）');
}

console.log('=== ダブり確認（/direct/mw/live）===');
const env=await mkEnv({ mwApiOn:true });
const now=new Date().toISOString();
const JAN_E='4902370550467', ASIN_E='B0LIVEE001', JAN_W='4560000000016', JAN_U='4560000000023', JAN_0='4560000000030';
await env.DB.prepare(`INSERT INTO jan_map (jan,asin,src,at,created_at) VALUES (?1,?2,'catalog',?3,?3)`).bind(JAN_E,ASIN_E,now).run();
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES (?1,'new','ebay','',?2,?3,1,?4)`)
  .bind(ASIN_E,'111122223333','E-'+ASIN_E,now).run();
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,dropship,updated_at) VALUES (?1,'new','ebay','',?2,?3,0,1,?4)`)
  .bind('W'+JAN_W,'444455556666','W-'+JAN_W,now).run();
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES (?1,'used','ebay','',?2,?3,1,?4)`)
  .bind('B0USEDU001','777788889999','E-B0USEDU001-U',now).run();
await env.DB.prepare(`INSERT INTO jan_map (jan,asin,src,at,created_at) VALUES (?1,?2,'catalog',?3,?3)`).bind(JAN_U,'B0USEDU001',now).run();
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES (?1,'new','ebay','',NULL,?2,0,?3)`)
  .bind('W'+JAN_0,'W-'+JAN_0,now).run();
calls=[];
const L=(await call(env,'/direct/mw/live',{ jans:[JAN_E,JAN_W,JAN_U,JAN_0,JAN,'abc','123'] })).body;
console.log('   '+JSON.stringify({ n:L.n, live_n:L.live_n, E:L.jans[JAN_E].item_id, W:L.jans[JAN_W].own }));
ok(L.ok&&L.n===5,'JAN の形が違うものは外す（8桁・13桁だけ）');
ok(L.jans[JAN_E].live&&L.jans[JAN_E].item_id==='111122223333'&&L.jans[JAN_E].sku==='E-'+ASIN_E&&!L.jans[JAN_E].own,'★せどり・Amazon 無在庫の出品も、JAN→ASIN（jan_map）で見つける（own は空）');
ok(L.jans[JAN_W].live&&L.jans[JAN_W].own==='444455556666','★無在庫の W-<JAN> の出品は own に ItemID（数量0でも出品は残っているので出品中とみる）');
ok(!L.jans[JAN_U].live&&L.jans[JAN_U].rows.length===1&&L.jans[JAN_U].rows[0].cond==='used','中古の出品は rows には出すが、新品の重複にはしない（live は false）');
ok(!L.jans[JAN_0].live,'終了扱い（ItemID なし）の出品は出品中にしない');
ok(!L.jans[JAN].live,'出品の無い JAN は live:false');
ok(calls.length===0,'★ダブり確認は eBay を呼ばない（D1 を読むだけ）');
ok((await call(env,'/direct/mw/live',{ jans:[] })).body.error==='bad_input','JAN が無ければ bad_input');

console.log('=== 確認（Verify だけ・出品はしない）===');
calls=[]; trading=[]; addSeen=0;
const v1=(await call(env,'/direct/mw/verify',BODY())).body;
console.log('   '+JSON.stringify({ ok:v1.ok, state:v1.state, fee:v1.fee_total, eps:(v1.eps||[]).length }));
ok(v1.ok&&v1.state==='verified'&&/^[0-9A-F]{32}$/.test(v1.draft),'確かめが通り、下書きの番号を返す');
ok(trading.length===1&&trading[0].call==='VerifyAddFixedPriceItem','★Trading は VerifyAddFixedPriceItem を1回だけ（AddFixedPriceItem は呼ばない）');
ok(addSeen===0,'★確認では出品しない');
ok(calls.filter((c)=>/create_image_from_url/.test(c.url)).length===3&&(v1.eps||[]).length===3,'写真3枚を eBay（EPS）に預けた（CSV の PicURL と同じ順）');
const X=trading[0].body;
ok(X.indexOf('<SKU>'+SKU+'</SKU>')>=0&&X.indexOf('<UUID>'+v1.draft+'</UUID>')>=0,'SKU は W-<JAN>・UUID は下書きの番号');
ok(/<ConditionID>1000<\/ConditionID>/.test(X)&&/<CategoryID>261068<\/CategoryID>/.test(X)&&/<ShippingProfileName>W2000MW<\/ShippingProfileName>/.test(X),'CSV と同じ中身：状態・カテゴリ・配送ポリシー');
ok(/<Name>Brand<\/Name><Value>Good Smile Company<\/Value>/.test(X)&&/<Name>Type<\/Name><Value>Action Figure<\/Value>/.test(X)&&!/<Name>Franchise<\/Name>/.test(X),'Item specifics は値のある項目だけ（CSV の空の列は送らない）');
ok(/<StartPrice currencyID="USD">61\.20<\/StartPrice>/.test(X)&&/<MinimumBestOfferPrice currencyID="USD">52\.10/.test(X)&&/<ListingType>FixedPriceItem/.test(X),'売値・ベストオファーの自動拒否額・固定価格');
ok(!/pj-img/.test(X),'画像サーバーの URL は eBay に送らない（預けた URL だけ）');
const dr=await env.DB.prepare(`SELECT * FROM direct_list WHERE id=?`).bind(v1.draft).first();
ok(dr&&dr.state==='verified'&&dr.sku===SKU&&dr.jan===JAN&&dr.cond==='new'&&dr.cost_yen===4380,'下書き（direct_list）に SKU・JAN・新品・仕入れ値を残す');

console.log('=== 確認が通らない（eBay のエラー文を返す）===');
verifyMode='ng'; trading=[];
const vng=(await call(env,'/direct/mw/verify',BODY())).body;
ok(!vng.ok&&vng.error==='verify_ng'&&vng.errors[0].code==='21919303'&&/Brand is missing/.test(vng.errors[0].long),'通らないときは eBay のエラー文（番号・原文）と日本語の理由');
const ngAdd=(await call(env,'/direct/mw/add',{ draft:vng.draft })).body;
ok(ngAdd.error==='not_verified'&&addSeen===0,'★通らなかった下書きでは出品しない');
verifyMode='ok';

console.log('=== 口と下書きの種類 ===');
{
  const envD=await mkEnv({ mwApiOn:true, ebayDirectOn:true });
  const vv=(await call(envD,'/direct/mw/verify',BODY())).body;
  const x=(await call(envD,'/direct/add',{ draft:vv.draft })).body;
  ok(x.error==='bad_draft'&&addSeen===0,'無在庫の下書きはスマホで出品の口（/direct/add）では出さない');
  const SKD='D-B0DIRECT01-U-2612181000';
  const vd=(await call(envD,'/direct/verify',{ sku:SKD, jan:'', asin:'B0DIRECT01', cond:'used', qty:1, cost_yen:2000, weight_g:100,
    cols:COLS({ CustomLabel:SKD, '*ConditionID':'4000' }), pics:[PIC(1)] })).body;
  const y=(await call(envD,'/direct/mw/add',{ draft:vd.draft })).body;
  ok(vd.ok&&y.error==='bad_draft'&&addSeen===0,'スマホで出品の下書きは無在庫の口（/direct/mw/add）では出さない');
}

console.log('=== 出品する（1回だけ）===');
trading=[]; addSeen=0;
const [a1,a2]=await Promise.all([call(env,'/direct/mw/add',{ draft:v1.draft }),call(env,'/direct/mw/add',{ draft:v1.draft })]);
console.log('   '+JSON.stringify([a1.body.ok,a1.body.error||'',a2.body.ok,a2.body.error||'',addSeen]));
ok(addSeen===1,'★同時に2回送っても AddFixedPriceItem は1回だけ');
ok([a1.body,a2.body].some((x)=>x.ok&&x.item_id===ITEM_ID)&&[a1.body,a2.body].every((x)=>x.ok||x.error==='busy'),'ItemID を返す・もう1回は「いま出品しています」');
const ad=[a1.body,a2.body].filter((x)=>x.ok)[0];
ok((ad.eps||[]).length===3&&ad.eps.every((u)=>/^https:\/\/i\.ebayimg\.com\//.test(u))&&ad.price===61.2,'返りに eBay の写真の URL・売値（行に控える）');
const a3=(await call(env,'/direct/mw/add',{ draft:v1.draft })).body;
ok(a3.ok&&a3.same&&a3.item_id===ITEM_ID&&addSeen===1,'あとで送り直しても出品済みを返すだけ（eBay を呼ばない）');
const it=await env.DB.prepare(`SELECT * FROM items WHERE asin=? AND cond='new'`).bind('W'+JAN).first();
console.log('   '+JSON.stringify({ id:it&&it.ebay_item_id, sku:it&&it.ebay_sku, d:it&&it.dropship, eps:it&&it.pics_eps, n:it&&it.pics_n, oh:it&&it.on_hand }));
ok(it&&it.ebay_item_id===ITEM_ID&&it.ebay_sku===SKU&&it.ebay_qty===1&&it.ebay_price===61.2&&it.dropship===1,'★items（W<JAN>・新品）に ItemID・SKU・数量・売値・無在庫の印（次の取り込みを待たない）');
ok(it.cost_yen===4380&&it.weight_g===400&&it.pics_eps===1&&it.pics_n===3&&it.on_hand===0,'原価・重さ・写真は eBay 保管済みの印（切り替え待ちにしない）・手元在庫にはしない');
const sk=await env.DB.prepare(`SELECT COUNT(*) AS n FROM skus WHERE seller_sku=?`).bind(SKU).first();
ok(sk.n===0,'無在庫なので仕入れの記録（skus）は作らない');
const runs=await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind LIKE 'mw-api%' OR kind='direct-add'`).all();
const notes=JSON.stringify(runs.results||[]);
ok(notes.length>2&&notes.indexOf(ITEM_ID)<0&&notes.indexOf('…'+ITEM_ID.slice(-4))>=0&&notes.indexOf(TITLE)<0&&notes.indexOf('61.2')<0,'★ログ（sync_runs.note）に ItemID の全部・英題・値段を出さない（ItemID は下4桁だけ）');

console.log('=== 出品のあと：同じ SKU・同じ JAN ===');
trading=[];
const again=(await call(env,'/direct/mw/verify',BODY())).body;
ok(again.error==='already'&&again.item_id===ITEM_ID&&trading.length===0,'★同じ SKU をもう一度確かめると「出品してあります」と ItemID（eBay を呼ばない）');
const L2=(await call(env,'/direct/mw/live',{ jans:[JAN] })).body;
ok(L2.jans[JAN].live&&L2.jans[JAN].own===ITEM_ID,'★ダブり確認にすぐ出る（own に ItemID）');
const lvE=(await call(env,'/direct/mw/verify',BODY({ sku:'W-'+JAN_E, jan:JAN_E, cols:COLS({ CustomLabel:'W-'+JAN_E }) }))).body;
ok(lvE.error==='live'&&lvE.item_id==='111122223333'&&lvE.own===''&&trading.length===0,'★同じ JAN・新品の出品が別の SKU（E-）で出ていれば、確かめる前に止める');
const lvW=(await call(env,'/direct/mw/verify',BODY({ sku:'W-'+JAN_W, jan:JAN_W, cols:COLS({ CustomLabel:'W-'+JAN_W }) }))).body;
ok(lvW.error==='live'&&lvW.own==='444455556666','CSV で出した W-<JAN> の出品があれば、その ItemID を own で返す（行に入れる）');
/* 終わった出品（ItemID を外した）・3日より前の下書き：同じ SKU で出し直せる。 */
await env.DB.prepare(`UPDATE items SET ebay_item_id=NULL WHERE asin=?`).bind('W'+JAN).run();
await env.DB.prepare(`UPDATE direct_list SET added_at=? WHERE sku=? AND state='added'`).bind(new Date(Date.now()-4*86400000).toISOString(),SKU).run();
trading=[];
const re=(await call(env,'/direct/mw/verify',BODY())).body;
ok(re.ok&&re.state==='verified'&&trading.length===1,'★出品が終わって3日より前の下書きしか無ければ、同じ W-<JAN> で出し直せる');

console.log('=== 途中で落ちた・同じ UUID でやり直す ===');
{
  const J2='4560000000047', S2='W-'+J2;
  const B2=BODY({ sku:S2, jan:J2, cols:COLS({ CustomLabel:S2 }) });
  const v2=(await call(env,'/direct/mw/verify',B2)).body;
  addMode='throw'; addSeen=0; trading=[];
  const x1=(await call(env,'/direct/mw/add',{ draft:v2.draft })).body;
  ok(x1.error==='exception'&&/二重には出品しません/.test(x1.detail),'通信が落ちたら「2分待って送り直す」（状態は出品の途中のまま）');
  addMode='ok';
  const vb=(await call(env,'/direct/mw/verify',B2)).body;
  ok(vb.error==='busy'&&vb.draft===v2.draft&&trading.length===1,'★出品の途中の SKU を確かめ直すと、新しい下書きを作らずに前の下書きの番号を返す');
  const L3=(await call(env,'/direct/mw/live',{ jans:[J2] })).body;
  ok(L3.jans[J2].live&&L3.jans[J2].adding,'ダブり確認でも「出品の途中」として出品中に数える');
  const x2=(await call(env,'/direct/mw/add',{ draft:v2.draft })).body;
  ok(x2.error==='busy'&&addSeen===1,'すぐ送り直しても出品しない（2分は待つ）');
  await env.DB.prepare(`UPDATE direct_list SET at=? WHERE id=?`).bind(new Date(Date.now()-180000).toISOString(),v2.draft).run();
  const vb2=(await call(env,'/direct/mw/verify',B2)).body;
  ok(vb2.error==='busy'&&vb2.draft===v2.draft,'2分たっても、確かめ直しは前の下書きを返す（別の UUID で出さない）');
  addMode='dup';
  const x3=(await call(env,'/direct/mw/add',{ draft:v2.draft })).body;
  ok(x3.ok&&x3.item_id===ITEM_ID&&x3.same,'★2分たってから同じ下書きで送ると同じ UUID で送り、eBay の「重複（488）」から前の ItemID を拾う');
  ok(trading.filter((t)=>t.call==='AddFixedPriceItem').every((t)=>t.body.indexOf('<UUID>'+v2.draft+'</UUID>')>=0),'やり直しも同じ UUID');
  addMode='ok';
}

console.log('=== 同じ SKU の別の下書き（確かめを2回した）===');
{
  const J3='4560000000054', S3='W-'+J3;
  const B3=BODY({ sku:S3, jan:J3, cols:COLS({ CustomLabel:S3, '*Title':'Another Test Figure Japan' }) });   // 8.254 同じ英題は出さないので英題を変える
  const p1=(await call(env,'/direct/mw/verify',B3)).body, p2=(await call(env,'/direct/mw/verify',B3)).body;
  ok(p1.ok&&p2.ok&&p1.draft!==p2.draft,'出品の前なら確かめは2回できる（下書きが2つ）');
  addSeen=0;
  const q1=(await call(env,'/direct/mw/add',{ draft:p1.draft })).body;
  const q2=(await call(env,'/direct/mw/add',{ draft:p2.draft })).body;
  ok(q1.ok&&q2.ok&&q2.same&&q2.item_id===q1.item_id&&addSeen===1,'★もう一方の下書きで送っても、同じ SKU の出品済みを返すだけ（2つ目は出さない）');
}
console.log('=== OK 待ちの品は pj-sync でも断る（12/28 カジの依頼）===');
{
  const set=(t)=>env4.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='ui.settings'`).bind(JSON.stringify({ at:new Date().toISOString(), settings:{ mwApiOn:true, mwPickJans:t } })).run();
  const env4=await mkEnv({ mwApiOn:true });
  const go=async(cat)=>{ calls=[]; trading=[]; const v=(await call(env4,'/direct/mw/verify',BODY({ cols:COLS({ '*Category':cat||'261068' }) }))).body; return { v, n:calls.length }; };
  addMode='ok'; verifyMode='ok';
  await set(JAN); const w=await go(), w2=await go('182180');
  ok(w.v.error==='pick_wait'&&w2.v.error==='pick_wait'&&w.n===0&&w2.n===0,'★★★表で OK 待ちの JAN は確かめも断る（eBay に何も送らない）');
  await set(''); const u=await go('182180'), u2=await go('176984');
  ok(u.v.error==='pick_wait'&&u2.v.error==='pick_wait'&&u.n===0,'★★★amiibo・CD のカテゴリは、表に OK が無ければ断る');
  const n=await go('261068'); ok(n.v.ok===true,'★ほかの品は今までどおり通る');
  await set(JAN+',OK'); await env4.DB.prepare(`DELETE FROM direct_list`).run();
  const g=await go('182180'); ok(g.v.ok===true&&!!g.v.draft,'★比べる用：OK を付ければ通る');
  await set(JAN); calls=[]; trading=[];
  const a=(await call(env4,'/direct/mw/add',{ draft:g.v.draft })).body;
  ok(a.error==='bad_draft'&&/OK 待ち/.test(a.detail)&&calls.length===0,'★★★確かめたあとで OK 待ちに戻したら、出品も断る');
}
T.done();
