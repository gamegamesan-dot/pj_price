/* Worker：スマホから eBay に直接出品（8.174・カジの依頼）

   ・⚙ ebayDirectOn（既定 切）が切のあいだは /direct/look・/direct/verify・/direct/add は何もしない
   ・作業者のキーでは使えない（管理者だけ）
   ・許可表：VerifyAddFixedPriceItem と AddFixedPriceItem は write:true のときだけ通る（ほかの書き込みは増やさない）
   ・SKU は D-<ASIN か JAN>-<N か U>-<YYMMDDHHMM>。parseLabel が読める・せどりすとの SKU とぶつからない
   ・確認（verify）：写真を Media API で eBay に預けて VerifyAddFixedPriceItem だけ呼ぶ（**出品はしない**）
   ・出品（add）：確認が通った下書きだけ。AddFixedPriceItem は1回だけ（二度押し・同時押し・やり直しでも二重に出さない。
     UUID が同じなので eBay も 488 で止める → その ItemID を使う）
   ・出品できたら仕入れの記録（skus：仕入れ値・仕入日・JAN）と価格の元データ（items：ItemID・仕入れ値・重さ）に残す
   ・eBay のエラーは日本語に
   **この試験は eBay に本当には出品しない**（通信はすべて作り物。Add の呼び出しも作り物が数えるだけ）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：スマホから eBay に直接出品（8.174）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('direct');

const PIC=(n)=>'https://pj-img.example.workers.dev/i/20261206/0123abcd-4567-89ab-cdef-01234567890'+n+'.jpg';
let calls=[], trading=[], verifyMode='ok', addMode='ok', epsLong=1600, addSeen=0;
const ITEM_ID='256789012345';
const xmlOk=(call,extra)=>'<?xml version="1.0"?><'+call+'Response xmlns="urn:ebay:apis:eBLBaseComponents">'
  +'<Timestamp>2026-12-06T00:00:00Z</Timestamp><Ack>'+(extra&&extra.ack||'Success')+'</Ack>'+(extra&&extra.body||'')+'</'+call+'Response>';
const FEES='<Fees><Fee><Name>InsertionFee</Name><Fee currencyID="USD">0.35</Fee></Fee>'
  +'<Fee><Name>BoldFee</Name><Fee currencyID="USD">0.0</Fee></Fee>'
  +'<Fee><Name>ListingFee</Name><Fee currencyID="USD">0.35</Fee></Fee></Fees>';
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
    const s=Buffer.from(epsLong+'X'+Math.round(epsLong*0.75)).toString('base64').replace(/=+$/,'');
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+s+'/z/'+id+'/$_57.JPG',
      expirationDate:'2027-01-01T00:00:00.000Z' }),{ status:200, headers:{ 'content-type':'application/json' } });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    trading.push({ call, body:String(o.body||'') });
    if(call==='VerifyAddFixedPriceItem'){
      if(verifyMode==='ng')return new Response(xmlOk(call,{ ack:'Failure', body:'<Errors><ShortMessage>Item specific Platform is missing.</ShortMessage>'
        +'<LongMessage>The item specific Platform is missing. Add Platform to this listing.</LongMessage><ErrorCode>21919303</ErrorCode>'
        +'<SeverityCode>Error</SeverityCode></Errors>' }),{ status:200 });
      return new Response(xmlOk(call,{ ack:'Warning', body:FEES+'<Errors><ShortMessage>Best Offer may be adjusted.</ShortMessage>'
        +'<LongMessage>Best Offer auto decline may be adjusted.</LongMessage><ErrorCode>21917091</ErrorCode><SeverityCode>Warning</SeverityCode></Errors>' }),{ status:200 });
    }
    if(call==='AddFixedPriceItem'){
      addSeen++;
      if(addMode==='throw')throw new Error('network down (試験)');
      if(addMode==='ng')return new Response(xmlOk(call,{ ack:'Failure', body:'<Errors><ShortMessage>Invalid shipping profile.</ShortMessage>'
        +'<LongMessage>The shipping profile name is not valid.</LongMessage><ErrorCode>21916835</ErrorCode><SeverityCode>Error</SeverityCode></Errors>' }),{ status:200 });
      if(addMode==='dup')return new Response(xmlOk(call,{ ack:'Failure', body:'<Errors><ShortMessage>Duplicate UUID used.</ShortMessage>'
        +'<LongMessage>The item was already listed. (item ID='+ITEM_ID+')</LongMessage><ErrorCode>488</ErrorCode><SeverityCode>Error</SeverityCode></Errors>' }),{ status:200 });
      return new Response(xmlOk(call,{ body:'<ItemID>'+ITEM_ID+'</ItemID><StartTime>2026-12-06T00:00:00Z</StartTime>'+FEES }),{ status:200 });
    }
    throw new Error('想定外の Trading の呼び出し: '+call);
  }
  if(/discord/.test(url))return new Response('',{ status:204 });
  throw new Error('想定外の通信: '+url);
};

const mkEnv=async(on)=>{
  const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt-SECRET' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:!!on } }),new Date().toISOString()).run();
  return env;
};
const H=(k)=>({ 'X-PJ-Key':k, 'content-type':'application/json' });
const call=async(env,path,body,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:H(key||'k'), body:JSON.stringify(body) }:{ headers:H(key||'k') }),env,{ waitUntil(){} })));
const SKU='D-B0DIRECT01-U-2612061030', JAN='4902370550467';
const COLS=(o)=>Object.assign({ CustomLabel:SKU, '*Category':'139973', '*Title':'Used Nintendo Switch Test Game Japan',
  '*ConditionID':'4000', '*Description':'<div>Test description</div>', '*Format':'FixedPrice', '*Duration':'GTC',
  '*StartPrice':'48.50', '*Quantity':1, '*Location':'Tokyo, Japan', ShippingProfileName:'W2000',
  ReturnProfileName:'Returns 30d Buyer Paid', PaymentProfileName:'Managed Payments Immediate', '*DispatchTimeMax':'',
  '*ReturnsAcceptedOption':'', BestOfferEnabled:'1', MinimumBestOfferPrice:'39.20',
  '*C:Game Name':'Test Game', '*C:Platform':'Nintendo Switch', 'C:Publisher':'', 'C:Region Code':'NTSC-J (Japan)' },o||{});
const BODY=(o)=>Object.assign({ sku:SKU, jan:JAN, asin:'B0DIRECT01', cond:'used', qty:1, cost_yen:2980, bought_on:'2026-12-06',
  weight_g:180, title_ja:'テストのゲーム', cols:COLS(), pics:[PIC(1),PIC(2)] },o||{});

console.log('=== 許可表（増えたのは Verify と Add だけ・write のときだけ）===');
const TR='https://api.ebay.com/ws/api.dll';
const guard=(call,write)=>{ try{ W.assertReadOnly(TR,'POST',{ 'X-EBAY-API-CALL-NAME':call },!!write); return 'ok'; }catch(e){ return 'blocked'; } };
ok(guard('VerifyAddFixedPriceItem',true)==='ok','VerifyAddFixedPriceItem は write:true で通る');
ok(guard('AddFixedPriceItem',true)==='ok','AddFixedPriceItem は write:true で通る');
ok(guard('AddFixedPriceItem',false)==='blocked','★write を付けない AddFixedPriceItem は通らない');
ok(guard('VerifyAddFixedPriceItem',false)==='blocked','write を付けない Verify も通らない');
ok(guard('EndFixedPriceItem',true)==='blocked','★出品を終わらせる呼び出しは増やしていない（EndFixedPriceItem は通らない）');
/* 8.181 オークション（AddItem）は write:true のときだけ通るようにした（tests/auction.mjs）。それ以外の書き込みは増やしていない。 */
ok(guard('AddItem',false)==='blocked'&&guard('RelistItem',true)==='blocked'&&guard('EndItem',true)==='blocked','write を付けない AddItem・再出品（RelistItem）・終わらせる（EndItem）は通らない');
ok(guard('UploadSiteHostedPictures',true)==='blocked','廃止された UploadSiteHostedPictures は通らない（写真は Media API）');

console.log('=== SKU（D-…）===');
const pl=W.parseLabel(SKU);
ok(pl.ok&&pl.asin==='B0DIRECT01'&&pl.cond==='used'&&pl.scope==='ebay'&&pl.from==='direct','D-<ASIN>-U-… を ASIN・中古として読む');
const pj=W.parseLabel('D-'+JAN+'-N-2612061030');
ok(pj.ok&&pj.asin==='J'+JAN&&pj.cond==='new','ASIN が無い品は D-<JAN>-N-… → J<JAN>・新品');
ok(!W.parseLabel('D-B0DIRECT01-X-2612061030').ok,'状態が N／U 以外の D- は読まない');
ok(!W.parseLabel('D-B0DIRECT01-N-26120610').ok,'日時が10桁でない D- は読まない');
const sed=W.parseLabel('G-20250101-U-B0PLAN00001-1200');
ok((sed.from||'')!=='direct'&&!W.DIRECT_SKU_RE.test('G-20250101-U-B0PLAN00001-1200'),'せどりすとの SKU は今までどおり（direct にならない）');
ok(W.DIRECT_SKU_RE.test(SKU)&&!W.DIRECT_SKU_RE.test('E-B0DIRECT01-U')&&!W.DIRECT_SKU_RE.test('W-'+JAN),'E-／W- の形とはぶつからない');

console.log('=== 入力の確かめ（directCheck）===');
ok(W.directCheck(BODY()).why.length===0,'そろった入力は通る');
const bad=W.directCheck(BODY({ sku:'E-B0DIRECT01-U', cost_yen:0, pics:[], cols:COLS({ '*Title':'x'.repeat(81), '*StartPrice':'' }) }));
console.log('   '+bad.why.join('／'));
ok(bad.why.some((x)=>/SKU の形/.test(x)),'SKU の形が違えば止める');
ok(bad.why.some((x)=>/仕入れ値/.test(x)),'仕入れ値が無ければ止める');
ok(bad.why.some((x)=>/写真がありません/.test(x)),'写真が無ければ止める');
ok(bad.why.some((x)=>/80字/.test(x)),'英題が80字を超えたら止める');
ok(bad.why.some((x)=>/売値/.test(x)),'売値が無ければ止める');
ok(W.directCheck(BODY({ pics:['https://example.com/a.jpg'] })).why.some((x)=>/写真の URL/.test(x)),'画像サーバー以外の写真の URL は使わない');
ok(W.directCheck(BODY({ cols:COLS({ CustomLabel:'D-OTHER' }) })).why.some((x)=>/CustomLabel/.test(x)),'SKU と CustomLabel が違えば止める');
ok(W.directCheck(BODY({ pics:new Array(13).fill(PIC(1)) })).why.some((x)=>/12枚/.test(x)),'写真は12枚まで');

console.log('=== Item（XML）===');
const xml=W.directItemXml(BODY(),['https://i.ebayimg.com/a.jpg','https://i.ebayimg.com/b.jpg'],'0123456789ABCDEF0123456789ABCDEF');
ok(/<SKU>D-B0DIRECT01-U-2612061030<\/SKU>/.test(xml)&&/<UUID>0123456789ABCDEF0123456789ABCDEF<\/UUID>/.test(xml),'SKU と UUID（二重出品の止め）を入れる');
ok(/<PictureURL>https:\/\/i\.ebayimg\.com\/a\.jpg<\/PictureURL><PictureURL>https:\/\/i\.ebayimg\.com\/b\.jpg<\/PictureURL>/.test(xml),'写真は eBay に預けた URL を順に入れる（1枚目がメイン）');
ok(!/pj-img/.test(xml),'画像サーバーの URL は eBay に送らない');
ok(/<Name>Platform<\/Name><Value>Nintendo Switch<\/Value>/.test(xml)&&!/<Name>Publisher<\/Name>/.test(xml),'Item specifics は値のある項目だけ');
ok(/<MinimumBestOfferPrice currencyID="USD">39\.20<\/MinimumBestOfferPrice>/.test(xml)&&/<BestOfferEnabled>true/.test(xml),'最低売値はベストオファーの自動拒否額');
ok(/<ShippingProfileName>W2000<\/ShippingProfileName>/.test(xml)&&/<StartPrice currencyID="USD">48\.50<\/StartPrice>/.test(xml),'配送ポリシーと売値');
ok(/<Description>&lt;div&gt;Test description&lt;\/div&gt;<\/Description>/.test(xml),'説明文は XML として逃がす');

console.log('=== eBay の応答を読む（日本語）===');
const pr=W.directParse(xmlOk('VerifyAddFixedPriceItem',{ ack:'Failure', body:FEES+'<Errors><ShortMessage>Picture too small</ShortMessage><LongMessage>The longest side must be at least 500 pixels.</LongMessage><ErrorCode>21919137</ErrorCode><SeverityCode>Error</SeverityCode></Errors>' }),200);
ok(!pr.ok&&pr.errors.length===1&&/写真が小さすぎます/.test(pr.errors[0].ja),'写真が小さいエラーを日本語に');
ok(pr.fee_total===0.35&&pr.fees.length===1&&pr.fees[0].name==='InsertionFee','手数料：出品手数料の合計と0でない項目');
ok(/ビジネスポリシー/.test(W.directErrJa({ code:'21916835', short:'Invalid shipping profile.' })),'ポリシー名のエラー');
ok(/重複出品/.test(W.directErrJa({ code:'488', short:'Duplicate UUID used.' })),'重複のエラー');
ok(W.directErrJa({ code:'1', short:'zzz' })==='eBay が受け付けませんでした','知らないエラーは「受け付けませんでした」（原文も一緒に返す）');

console.log('=== ⚙ が切・作業者のキー ===');
{
  const env=await mkEnv(false);
  calls=[];
  const a=await call(env,'/direct/look?jan='+JAN);
  const v=await call(env,'/direct/verify',BODY());
  const d=await call(env,'/direct/add',{ draft:'0123456789ABCDEF0123456789ABCDEF' });
  ok(a.body.error==='off'&&v.body.error==='off'&&d.body.error==='off','★⚙が切のあいだは3つとも「切」と返すだけ');
  ok(calls.length===0,'★⚙が切のあいだは eBay にも Amazon にも何も送らない');
  const env2=await mkEnv(true);
  const s=await call(env2,'/direct/verify',BODY(),'staff-key-123');
  ok(s.status===403,'作業者のキーでは使えない（管理者だけ）');
  const b=await call(env2,'/direct/look?jan=123');
  ok(b.body.error==='bad_jan','JAN の形が違えば引かない');
}

console.log('=== 8.177 ⚙の保存：人がいま変えた項目は、pj-sync の保存時刻が新しくても受ける・切のときはサーバー側の値を返す ===');
{
  const env=makeEnv({});
  const fut='2099-01-01T00:00:00.000Z', now=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ at:fut, settings:{ subOn:true } }),now).run();
  const off0=(await call(env,'/direct/look?jan=4589889290918')).body;
  console.log('   '+JSON.stringify(off0));
  ok(off0.error==='off'&&off0.server.ebayDirectOn==='none'&&off0.server.at===fut&&/サーバー側の設定値：まだ届いていません/.test(off0.detail),'★★★切のときは「サーバー側の設定値」（無い／入／切）と保存時刻を返す');
  const old=(await call(env,'/settings',{ at:now, settings:{ ebayDirectOn:true } })).body;
  ok(old.stored===false&&old.settings.ebayDirectOn===undefined,'開いたときの突き合わせ（user なし）は今までどおり、保存時刻が新しいほうを残す');
  const u=(await call(env,'/settings',{ at:now, user:true, settings:{ ebayDirectOn:true } })).body;
  ok(u.stored===true&&u.user===true&&u.settings.ebayDirectOn===true&&u.settings.subOn===true&&u.at===fut,'★★★人がいま変えた項目（user:true）は受ける・ほかの項目はそのまま・保存時刻は新しいほう（戻さない）');
  const g=(await call(env,'/settings')).body;
  ok(g.settings.ebayDirectOn===true,'pj-sync が読む値も入');
  const on=(await call(env,'/direct/look?jan=123')).body;
  ok(on.error==='bad_jan','入になったので、JAN の確かめまで進む');
  const off2=(await call(env,'/settings',{ at:now, user:true, settings:{ ebayDirectOn:false } })).body;
  const off3=(await call(env,'/direct/look?jan=4589889290918')).body;
  ok(off2.stored&&off3.error==='off'&&off3.server.ebayDirectOn==='off'&&/サーバー側の設定値：切/.test(off3.detail),'切に戻すと「サーバー側の設定値：切」');
  const rep=(await call(env,'/settings',{ at:now, user:true, replace:true, settings:{} })).body;
  ok(rep.stored===false,'まるごと置き換え（replace）は user でも時刻で比べる');
}

console.log('=== 確認（Verify だけ・出品はしない）===');
const env=await mkEnv(true);
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,updated_at) VALUES ('B0DIRECT01','used','ebay','',?1)`).bind(new Date().toISOString()).run();
calls=[]; trading=[]; addSeen=0;
const v1=(await call(env,'/direct/verify',BODY())).body;
console.log('   '+JSON.stringify({ ok:v1.ok, state:v1.state, fee:v1.fee_total, warn:(v1.warnings||[]).length, eps:(v1.eps||[]).length }));
ok(v1.ok&&v1.state==='verified'&&/^[0-9A-F]{32}$/.test(v1.draft),'確かめが通り、下書きの番号を返す');
ok(trading.length===1&&trading[0].call==='VerifyAddFixedPriceItem','★Trading は VerifyAddFixedPriceItem を1回だけ（AddFixedPriceItem は呼ばない）');
ok(addSeen===0,'★確認では出品しない');
ok(calls.filter((c)=>/create_image_from_url/.test(c.url)).length===2&&(v1.eps||[]).every((u)=>/^https:\/\/i\.ebayimg\.com\//.test(u)),'写真2枚を Media API で eBay に預けた');
ok(/<UUID>[0-9A-F]{32}<\/UUID>/.test(trading[0].body)&&trading[0].body.indexOf('<UUID>'+v1.draft+'</UUID>')>=0,'下書きの番号＝Item の UUID');
ok(v1.fee_total===0.35&&(v1.warnings||[]).length===1&&v1.warnings[0].ja,'手数料の見込みと警告（日本語つき）');
ok(!JSON.stringify(v1).includes('tok-SECRET')&&!JSON.stringify(v1).includes('rt-SECRET'),'応答にトークンを出さない');
const dr=await env.DB.prepare(`SELECT * FROM direct_list WHERE id=?`).bind(v1.draft).first();
ok(dr&&dr.state==='verified'&&dr.cost_yen===2980&&dr.jan===JAN&&dr.bought_on==='2026-12-06'&&/<SKU>D-B0DIRECT01/.test(dr.item_xml),'下書きに仕入れ値・JAN・仕入日・送る Item を残す');

console.log('=== 確認が通らない ===');
verifyMode='ng'; trading=[];
const vng=(await call(env,'/direct/verify',BODY())).body;
ok(!vng.ok&&vng.error==='verify_ng'&&/Item specifics/.test(vng.detail)&&vng.errors[0].code==='21919303','通らないときは日本語の理由と eBay の番号');
ok(trading.every((t)=>t.call!=='AddFixedPriceItem'),'通らないときも出品しない');
const ngAdd=(await call(env,'/direct/add',{ draft:vng.draft })).body;
ok(ngAdd.error==='not_verified'&&addSeen===0,'★通らなかった下書きでは「出品する」を押しても出品しない');
verifyMode='ok';
epsLong=400; trading=[];
const vs=(await call(env,'/direct/verify',BODY())).body;
ok(vs.error==='eps_small'&&trading.length===0,'長辺500px未満の写真なら Verify まで行かずに止める');
epsLong=1600;

console.log('=== 出品する（1回だけ）===');
trading=[]; addSeen=0;
const [a1,a2]=await Promise.all([call(env,'/direct/add',{ draft:v1.draft }),call(env,'/direct/add',{ draft:v1.draft })]);
console.log('   '+JSON.stringify([a1.body.ok,a1.body.error||'',a2.body.ok,a2.body.error||'',addSeen]));
ok(addSeen===1,'★同時に2回押しても AddFixedPriceItem は1回だけ');
const okOne=[a1.body,a2.body].filter((x)=>x.ok&&x.item_id===ITEM_ID);
ok(okOne.length>=1,'ItemID を返す');
ok([a1.body,a2.body].every((x)=>x.ok||x.error==='busy'),'もう1回は「いま出品しています」（二重には出さない）');
const a3=(await call(env,'/direct/add',{ draft:v1.draft })).body;
ok(a3.ok&&a3.same&&a3.item_id===ITEM_ID&&a3.url==='https://www.ebay.com/itm/'+ITEM_ID&&addSeen===1,'★あとで押し直しても出品済みを返すだけ（eBay を呼ばない）');
const sk=await env.DB.prepare(`SELECT * FROM skus WHERE seller_sku=?`).bind(SKU).first();
ok(sk&&sk.prefix==='direct'&&sk.active===0&&sk.cost===2980&&sk.purchased_on==='2026-12-06'&&sk.jan===JAN&&sk.buy_src==='other','仕入れの記録（skus）：仕入れ値・仕入日・JAN（Amazon の照会には入れない active=0）');
const it=await env.DB.prepare(`SELECT * FROM items WHERE asin='B0DIRECT01' AND cond='used'`).first();
ok(it&&it.ebay_item_id===ITEM_ID&&it.ebay_sku===SKU&&it.cost_yen===2980&&it.weight_g===180&&it.on_hand===1&&it.ebay_qty===1,'価格の元データ（items）：ItemID・SKU・仕入れ値・重さ・手元在庫');
const again=(await call(env,'/direct/verify',BODY())).body;
ok(again.error==='already'&&/ItemID/.test(again.detail),'同じ SKU をもう一度確認しようとすると「出品してあります」');
const live=(await call(env,'/direct/verify',BODY({ sku:'D-B0DIRECT01-U-2612061045', cols:COLS({ CustomLabel:'D-B0DIRECT01-U-2612061045' }) }))).body;
ok(live.error==='live'&&live.item_id===ITEM_ID,'★同じ商品・同じ状態の出品が eBay にあれば、新しく出さずに数量を増やす案内');

console.log('=== 途中で落ちた・同じ UUID でやり直す ===');
{
  const SK2='D-'+JAN+'-N-2612061100';
  const v2=(await call(env,'/direct/verify',BODY({ sku:SK2, asin:'', cond:'new', cols:COLS({ CustomLabel:SK2, '*ConditionID':'1000' }) }))).body;
  ok(v2.ok,'ASIN が無い品（JAN だけ）も確かめられる');
  addMode='throw'; addSeen=0; trading=[];
  const x1=(await call(env,'/direct/add',{ draft:v2.draft })).body;
  ok(x1.error==='exception'&&/二重には出品しません/.test(x1.detail),'通信が落ちたら「2分待って押し直す」案内（状態は出品中のまま）');
  addMode='ok';
  const x2=(await call(env,'/direct/add',{ draft:v2.draft })).body;
  ok(x2.error==='busy'&&addSeen===1,'すぐ押し直しても出品しない（2分は待つ）');
  await env.DB.prepare(`UPDATE direct_list SET at=? WHERE id=?`).bind(new Date(Date.now()-180000).toISOString(),v2.draft).run();
  addMode='dup';
  const x3=(await call(env,'/direct/add',{ draft:v2.draft })).body;
  ok(x3.ok&&x3.item_id===ITEM_ID&&x3.same,'★2分たってから押すと同じ UUID で送り、eBay の「重複（488）」から前の ItemID を拾う');
  ok(trading.filter((t)=>t.call==='AddFixedPriceItem').every((t)=>t.body.indexOf('<UUID>'+v2.draft+'</UUID>')>=0),'やり直しも同じ UUID（eBay 側でも二重に出ない）');
  const it2=await env.DB.prepare(`SELECT * FROM items WHERE asin=? AND cond='new'`).bind('J'+JAN).first();
  ok(it2&&it2.ebay_item_id===ITEM_ID,'JAN だけの品は J<JAN> で価格の元データに入る');
  addMode='ok';
}

console.log('=== 出品できない・期限切れ ===');
{
  const SK3='D-B0DIRECT02-N-2612061200';
  const v3=(await call(env,'/direct/verify',BODY({ sku:SK3, asin:'B0DIRECT02', cond:'new', cols:COLS({ CustomLabel:SK3, '*ConditionID':'1000' }) }))).body;
  addMode='ng';
  const y1=(await call(env,'/direct/add',{ draft:v3.draft })).body;
  ok(!y1.ok&&y1.error==='add_ng'&&/ビジネスポリシー/.test(y1.detail),'出品できないときは日本語の理由');
  const st=await env.DB.prepare(`SELECT state FROM direct_list WHERE id=?`).bind(v3.draft).first();
  ok(st.state==='add_ng','下書きは「出品できなかった」に（もう一度「確認」からやり直す）');
  addMode='ok';
  const SK4='D-B0DIRECT03-N-2612061300';
  const v4=(await call(env,'/direct/verify',BODY({ sku:SK4, asin:'B0DIRECT03', cond:'new', cols:COLS({ CustomLabel:SK4, '*ConditionID':'1000' }) }))).body;
  await env.DB.prepare(`UPDATE direct_list SET verified_at=? WHERE id=?`).bind(new Date(Date.now()-7*3600000).toISOString(),v4.draft).run();
  addSeen=0;
  const z=(await call(env,'/direct/add',{ draft:v4.draft })).body;
  ok(z.error==='expired'&&addSeen===0,'確かめてから6時間たった下書きは出品しない（確認からやり直す）');
  const bd=(await call(env,'/direct/add',{ draft:'xyz' })).body;
  ok(bd.error==='bad_draft','下書きの番号が無ければ出品しない');
}
console.log('=== 表（migrate-0088）===');
{
  const fs=await import('node:fs');
  const mg=fs.readFileSync(new URL('../proxy-sync/migrate-0088-direct-list.sql',import.meta.url),'utf8');
  const sc=fs.readFileSync(new URL('../proxy-sync/schema.sql',import.meta.url),'utf8');
  ok(W.schemaFixOf('direct_list')==='migrate-0088-direct-list.sql'&&W.SCHEMA_TABLES.indexOf('direct_list')>=0,'表が無いときに流すファイルが分かる（migrate-0088）');
  ok(/CREATE TABLE IF NOT EXISTS direct_list/.test(mg)&&/CREATE TABLE IF NOT EXISTS direct_list/.test(sc),'migrate-0088 と schema.sql の両方');
  ok(!/name_ja|address|email|氏名/.test(mg.replace(/^--.*$/mg,'')),'名前・住所・メールの列は無い');
  const env0=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
  env0.DB._db.exec('DROP TABLE direct_list');
  await env0.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ settings:{ ebayDirectOn:true } }),new Date().toISOString()).run();
  /* 列の有無の控え（COL_OK）は読み込みごとなので、新しく読み込んだ Worker で見る。 */
  const { worker:w2 }=await loadWorker('direct-notable');
  const n0=(await asJson(await w2.fetch(new Request('https://x/direct/verify',{ method:'POST', headers:H('k'), body:JSON.stringify(BODY()) }),env0,{ waitUntil(){} }))).body;
  ok(n0.error==='no_table'&&/migrate-0088/.test(n0.detail),'表が無いときは止めて、流すファイルを言う');
}
ok(calls.every((c)=>!/ebay\.com/.test(c.url)||/api\.ebay\.com\/(ws\/api\.dll|identity)|apim\.ebay\.com\/commerce\/media/.test(c.url)),'eBay へは Trading・Media・トークンの口だけ（作り物）');
T.done();
