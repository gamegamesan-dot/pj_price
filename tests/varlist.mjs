/* Worker：バリエーション出品（8.260・カジの依頼・2027/1/1）

   1つの出品の中で、買い手に選択肢を選んでもらう形。使い道は「色違い」と「違うソフト」。
   ・「違うソフト」は⚙ varDiffOk（既定 切）が入になるまで、確かめ（VerifyAddFixedPriceItem）まで。画面が何を送っても Worker で止める
   ・items には入れない（var_list・var_opt）。フェイズB・自動値下げ・売値の追従・在庫補充・写真の入れ替えの対象にならない
   ・SKU は V-<番号>・V-<番号>-<連番>。parseLabel は読まない。出品の SKU が空でも、選択肢の最初の SKU を拾わない
   ・同じ商品・同じ状態の単品の出品がある選択肢は止める（逆向きも）
   ・出品全体の StartPrice・Quantity・ベストオファーは送らない。Variations の並びと写真の付け方
   ・二重出品よけ（下書きの状態・UUID・同じ番号）
   ・売れたら、選ばれた選択肢の名前・仕入れ値・重さを、知らせ・発送待ち・追跡番号の画面に出す
   ・数量・売値の直しは ItemID と SKU の両方で。送る前に GetItem で読み直し、残りが変わっていたら送らない
   **eBay に本当には出品しない**（通信はすべて作り物）。 */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, ROOT } from './lib.mjs';
const T=harness('Worker：バリエーション出品（8.260）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('varlist');
const V=W.VARLIST;

/* ===== 作り物の eBay ===== */
const NUM='2701010315', PSKU='V-'+NUM, ITEM='256800000001';
const PIC=(n)=>'https://pj-img.example.workers.dev/i/20270101/0123abcd-4567-89ab-cdef-0123456789'+String(n).padStart(2,'0')+'.jpg';
const EPS=(n,z)=>'https://i.ebayimg.com/00/s/'+Buffer.from((z||1600)+'X'+(z||1200)).toString('base64').replace(/=+$/,'')+'/z/IMG~'+n+'/$_57.JPG';
let trading=[], calls=[], listing=null, verifyMode='ok', addMode='ok', revMode='ok', epsLong=1600, active=[], eOrders=[], discord=[], lag=null;
const xmlR=(call,ack,body)=>'<?xml version="1.0"?><'+call+'Response xmlns="urn:ebay:apis:eBLBaseComponents"><Ack>'+(ack||'Success')+'</Ack>'+(body||'')+'</'+call+'Response>';
const FEES='<Fees><Fee><Name>InsertionFee</Name><Fee currencyID="USD">0.35</Fee></Fee><Fee><Name>ListingFee</Name><Fee currencyID="USD">0.35</Fee></Fee></Fees>';
const errX=(code,sh,lo)=>'<Errors><ShortMessage>'+sh+'</ShortMessage><LongMessage>'+lo+'</LongMessage><ErrorCode>'+code+'</ErrorCode><SeverityCode>Error</SeverityCode></Errors>';
/* 本物の XML として読めるか（タグの対応・並び）を確かめるための、小さな読み手。 */
function xmlTree(s){
  const root={ t:'', c:[], x:'' }, st=[root];
  const re=/<(\/?)([A-Za-z][\w.]*)((?:\s[^<>]*?)?)(\/?)>|<\?[^>]*\?>|([^<]+)/g;
  let m, at=0;
  while((m=re.exec(s))){
    if(m.index!==at)throw new Error('読めない所：'+s.slice(at,at+40));
    at=re.lastIndex;
    if(m[5]!==undefined){ if(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;)/.test(m[5]))throw new Error('& がそのまま：'+m[5].slice(0,40)); st[st.length-1].x+=m[5]; continue; }
    if(!m[2])continue;
    if(m[1]){ const e=st.pop(); if(e.t!==m[2])throw new Error('閉じ方が違う：'+e.t+' / '+m[2]); continue; }
    const n={ t:m[2], c:[], x:'' }; st[st.length-1].c.push(n); if(!m[4])st.push(n);
  }
  if(at!==s.length||st.length!==1)throw new Error('最後まで読めない');
  return root;
}
const kid=(n,t)=>((n&&n.c)||[]).filter((x)=>x.t===t);
const un=(s)=>String(s||'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&');
const txt=(n,...p)=>{ let x=n; for(const t of p)x=kid(x,t)[0]; return x?un(x.x):''; };
const varsX=(L)=>'<Variations>'+L.vars.map((v)=>'<Variation><SKU>'+v.sku+'</SKU><StartPrice currencyID="USD">'+v.price.toFixed(2)+'</StartPrice><Quantity>'+v.qty+'</Quantity>'
  +'<VariationSpecifics><NameValueList><Name>'+L.axis+'</Name><Value>'+v.name.replace(/&/g,'&amp;')+'</Value></NameValueList></VariationSpecifics>'
  +'<SellingStatus><QuantitySold>'+v.sold+'</QuantitySold></SellingStatus></Variation>').join('')+'</Variations>';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  calls.push({ url, method:o.method||'GET' });
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/create_image_from_url/.test(url)){
    const n=calls.filter((c)=>/create_image_from_url/.test(c.url)).length;
    return new Response('',{ status:201, headers:{ location:'https://apim.ebay.com/commerce/media/v1_beta/image/IMG-'+n } });
  }
  if(/commerce\/media\/v1_beta\/image\/IMG-/.test(url)){
    const id=url.split('/').pop(), s=Buffer.from(epsLong+'X'+Math.round(epsLong*0.75)).toString('base64').replace(/=+$/,'');
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+s+'/z/'+id+'/$_57.JPG', expirationDate:'2027-03-01T00:00:00.000Z' }),{ status:200 });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'', body=String(o.body||'');
    trading.push({ call, body });
    if(call==='VerifyAddFixedPriceItem'){
      if(verifyMode==='cat')return new Response(xmlR(call,'Failure',errX(21916564,'Variations not enabled in category.','Variations are not allowed in the selected category.')),{ status:200 });
      if(verifyMode==='pid'&&!/<VariationProductListingDetails>/.test(body))
        return new Response(xmlR(call,'Failure',errX(21919303,'The UPC field is missing.','The UPC field is missing. Please add UPC to the listing and retry.')),{ status:200 });
      return new Response(xmlR(call,'Success','<ItemID>0</ItemID>'+FEES),{ status:200 });
    }
    if(call==='AddFixedPriceItem'){
      const it=xmlTree(body).c[0].c.filter((x)=>x.t==='Item')[0], vs=kid(it,'Variations')[0];
      const make=()=>{ listing={ id:ITEM, sku:txt(it,'SKU'), title:txt(it,'Title'), status:'Active', axis:txt(kid(vs,'VariationSpecificsSet')[0],'NameValueList','Name'),
        vars:kid(vs,'Variation').map((v)=>({ sku:txt(v,'SKU'), name:txt(v,'VariationSpecifics','NameValueList','Value'), price:Number(txt(v,'StartPrice')), qty:Number(txt(v,'Quantity')), sold:0 })) }; };
      if(addMode==='throw'){ make(); throw new Error('network down (試験)'); }
      if(addMode==='ng')return new Response(xmlR(call,'Failure',errX(21916835,'Invalid shipping profile.','The shipping profile name is not valid.')),{ status:200 });
      if(addMode==='dup')return new Response(xmlR(call,'Failure',errX(488,'Duplicate UUID used.','The item was already listed. (item ID='+ITEM+')')),{ status:200 });
      make();
      return new Response(xmlR(call,'Success','<ItemID>'+ITEM+'</ItemID><StartTime>2027-01-01T00:00:00Z</StartTime>'+FEES),{ status:200 });
    }
    if(call==='GetItem'){
      const id=/<ItemID>(\d+)<\/ItemID>/.exec(body)[1];
      if(!listing||id!==listing.id)return new Response(xmlR(call,'Failure',errX(17,'Item not found.','Item not found.')),{ status:200 });
      return new Response(xmlR(call,'Success','<Item><ItemID>'+id+'</ItemID><PrimaryCategory><CategoryID>79730</CategoryID></PrimaryCategory>'+(listing.noSku?'':('<SKU>'+listing.sku+'</SKU>'))+varsX(listing)
        +'<Quantity>'+listing.vars.reduce((t,v)=>t+v.qty,0)+'</Quantity><SellingStatus><CurrentPrice currencyID="USD">'+listing.vars[0].price.toFixed(2)+'</CurrentPrice><QuantitySold>'
        +listing.vars.reduce((t,v)=>t+v.sold,0)+'</QuantitySold><ListingStatus>'+listing.status+'</ListingStatus></SellingStatus></Item>'),{ status:200 });
    }
    if(call==='ReviseInventoryStatus'){
      if(revMode==='ng')return new Response(xmlR(call,'Failure',errX(21916750,'FixedPrice item ended.','You are not allowed to revise an ended item.')),{ status:200 });
      const list=kid(xmlTree(body).c[0],'InventoryStatus');
      if(revMode!=='lost')for(const s of list){ const v=listing.vars.filter((x)=>x.sku===txt(s,'SKU'))[0];
        if(kid(s,'Quantity').length)v.qty=v.sold+Number(txt(s,'Quantity'));
        if(kid(s,'StartPrice').length)v.price=Number(txt(s,'StartPrice')); }
      return new Response(xmlR(call,'Success'),{ status:200 });
    }
    if(call==='GetMyeBaySelling')
      return new Response('<GetMyeBaySellingResponse><Ack>Success</Ack><ActiveList><ItemArray>'+active.join('')
        +'</ItemArray><PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages></PaginationResult></ActiveList></GetMyeBaySellingResponse>',{ status:200 });
    if(call==='GeteBayDetails')return new Response(xmlR(call,'Success','<ShippingCarrierDetails><Description>Japan Post</Description><ShippingCarrier>JapanPost</ShippingCarrier></ShippingCarrierDetails>'),{ status:200 });
    throw new Error('想定外の Trading の呼び出し: '+call);
  }
  if(/sell\/fulfillment\/v1\/order\/[\d-]+\/shipping_fulfillment$/.test(url))return new Response(JSON.stringify({ total:0, fulfillments:[] }),{ status:200 });
  if(/sell\/fulfillment\/v1\/order\/[\d-]+$/.test(url)){
    const id=url.split('/').pop(), h=eOrders.filter((x)=>x.orderId===id)[0];
    return h?new Response(JSON.stringify(h),{ status:200 }):new Response('{}',{ status:404 });
  }
  if(/sell\/fulfillment\/v1\/order\?/.test(url))return new Response(JSON.stringify({ orders:eOrders, total:eOrders.length }),{ status:200 });
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/orders\/v0\/orders/.test(url))return new Response(JSON.stringify({ payload:{ Orders:[] } }),{ status:200 });
  if(/discord/.test(url)){ discord.push(String(o.body||'')); return new Response(null,{ status:204 }); }
  return new Response('{}',{ status:200 });
};
const mk=async(set)=>{
  const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt',
    LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({ ebayDirectOn:true },set||{}) }),new Date().toISOString()).run();
  return env;
};
const setCfg=(env,set)=>env.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='ui.settings'`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({ ebayDirectOn:true },set) })).run();
const callR=async(env,path,body,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:{ 'X-PJ-Key':key||'k', 'content-type':'application/json' }, body:JSON.stringify(body) }:{ headers:{ 'X-PJ-Key':key||'k' } }),env,{ waitUntil(){} })));
const call=async(env,path,body,key)=>(await callR(env,path,body,key)).body;
const reset=()=>{ trading=[]; calls=[]; listing=null; verifyMode='ok'; addMode='ok'; revMode='ok'; epsLong=1600; active=[]; eOrders=[]; discord=[]; };
const nOf=(c)=>trading.filter((x)=>x.call===c).length;
const q1=(env,sql,...a)=>env.DB._db.prepare(sql).get(...a), qa=(env,sql,...a)=>env.DB._db.prepare(sql).all(...a);
const OPT=(n,o)=>Object.assign({ n, name:['Red','Blue','Clear & Black','White','Yellow'][n-1]||('Color '+n), jan:'', cost_yen:220+n, gram:20, ship_g:60, qty:n+1, price:4.5+n,
  pics:[{ url:PIC(n*2), eps:EPS(n*2) },{ url:PIC(n*2+1), eps:EPS(n*2+1) }] },o||{});
const D=(o)=>Object.assign({ num:NUM, kind:'color', title:'Sanwa OBSF-30 Arcade Button 30mm Choose Color Japan', cat:'79730', cond:'new', cond_id:'1000', cond_desc:'',
  desc:'<div>Please choose <b>the color</b> & quantity.</div>', axis:'Color', location:'Tokyo, Japan', ship:'W2000', ret:'Returns 30d Buyer Paid', pay:'Managed Payments Immediate',
  specs:[{ name:'Brand', value:'Sanwa Denshi' },{ name:'Model', value:'OBSF-30' }], pics:[{ url:PIC(1), eps:EPS(1) }], opts:[OPT(1),OPT(2),OPT(3)], form:{ memo:'画面の入力' } },o||{});
const GAME=(o)=>D(Object.assign({ num:'2701010400', kind:'diff', title:'Nintendo Switch Mario Games Choose Your Title Japan Import', cat:'139973', cond:'cart', cond_id:'4000',
  cond_desc:'Game cartridge only.', axis:'Game Title', specs:[{ name:'Game Name', value:'Mario' },{ name:'Platform', value:'Nintendo Switch' }],
  opts:[OPT(1,{ name:'Super Mario Odyssey', jan:'4902370537864' }),OPT(2,{ name:'Mario Kart 8 Deluxe', jan:'4902370536485' })] },o||{}));

const LI=(o)=>Object.assign({ lineItemId:'1', legacyItemId:ITEM, sku:PSKU+'-02', title:'Sanwa OBSF-30 Arcade Button 30mm Choose Color Japan', quantity:2, lineItemCost:{ value:'13.80', currency:'USD' },
  variationAspects:[{ name:'Color', value:'Blue' }], lineItemFulfillmentStatus:'NOT_STARTED', soldFormat:'FIXED_PRICE' },o||{});
const ORD=(id,lines,at)=>({ orderId:id, creationDate:at||new Date(Date.now()+60000).toISOString(), orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID', cancelStatus:{ cancelState:'NONE_REQUESTED' }, buyer:{ username:'b1' },
  fulfillmentStartInstructions:[{ shippingStep:{ shippingServiceCode:'JP_EMS', shipTo:{ contactAddress:{ countryCode:'US', postalCode:'62704', addressLine1:'x' } } } }], pricingSummary:{ deliveryCost:{ value:'5.00', currency:'USD' } }, lineItems:lines });

console.log('=== ① 番号の形（今の行に結び付けない）===');
ok(V.skuOf(NUM)===PSKU&&V.skuOf(NUM,3)===PSKU+'-03','出品は V-<番号>、選択肢は V-<番号>-<連番2桁>');
ok(V.skuParse(PSKU).n===0&&V.skuParse(PSKU+'-12').n===12&&V.skuParse(PSKU+'-12').num===NUM,'番号と連番を読める');
ok(['V-123','V-'+NUM+'-1','V-'+NUM+'-001','E-B0DIRECT01','W-4902370536485','D-B0DIRECT01-U-2612061030','','v'].every((x)=>V.skuParse(x)===null),'ほかの形は V- として読まない');
ok(!W.parseLabel(PSKU).ok&&!W.parseLabel(PSKU+'-01').ok,'★★★parseLabel は V- を読まない（items の行に結び付かない）');
ok(!W.DIRECT_SKU_RE.test(PSKU+'-01'),'スマホで出品（D-）の形ともぶつからない');

console.log('=== ② 決まり（shared/varlist.js）===');
{
  const why=(d)=>V.issues(d).map((x)=>V.issueText(x,d.opts)).join('／');
  ok(why(W.varNorm(D()))==='','そろった「色違い」は通る');
  ok(why(W.varNorm(GAME()))==='','そろった「違うソフト」も中身の決まりは通る（出品は⚙で止める）');
  ok(/80字/.test(why(W.varNorm(D({ title:'x'.repeat(81) })))),'英題は80字まで');
  ok(/50字/.test(why(W.varNorm(D({ opts:[OPT(1,{ name:'x'.repeat(51) }),OPT(2)] })))),'選択肢の名前は50字まで');
  ok(/同じ名前/.test(why(W.varNorm(D({ opts:[OPT(1,{ name:'Red' }),OPT(2,{ name:' red ' })] })))),'★名前の重なりは止める（大文字小文字・空白の違いも同じとみなす）');
  ok(/同じ JAN/.test(why(W.varNorm(GAME({ opts:[OPT(1,{ jan:'4902370537864' }),OPT(2,{ jan:'4902370537864' })] })))),'同じ JAN の選択肢は止める');
  ok(/2つ以上/.test(why(W.varNorm(D({ opts:[OPT(1)] })))),'選択肢は2つ以上');
  ok(/30個まで/.test(why(W.varNorm(D({ opts:Array.from({ length:31 },(_,i)=>OPT(i+1)) })))),'★選択肢は30個まで（eBay の「1つの名前に値は30まで」と同じ）');
  ok(why(W.varNorm(D({ opts:Array.from({ length:30 },(_,i)=>OPT(i+1)) })))==='','30個は通る');
  ok(/数量は1〜/.test(why(W.varNorm(D({ opts:[OPT(1,{ qty:0 }),OPT(2)] })))),'出品するときの数量は1以上');
  ok(/12枚まで/.test(why(W.varNorm(D({ opts:[OPT(1,{ pics:Array.from({ length:13 },(_,i)=>({ url:PIC(i), eps:EPS(i) })) }),OPT(2)] })))),'写真は選択肢ごとに12枚まで');
  ok(/写真がありません/.test(why(W.varNorm(D({ opts:[OPT(1,{ pics:[] }),OPT(2)] }))))&&/代表写真がありません/.test(why(W.varNorm(D({ pics:[] })))),'写真の無い選択肢・代表写真なしは止める');
  ok(/同じ名前です/.test(why(W.varNorm(D({ axis:'brand' })))),'★★選ぶ欄の名前が Item specifics の項目と同じなら止める（大文字小文字を見ない）');
  ok(/日本語/.test(why(W.varNorm(D({ opts:[OPT(1,{ name:'赤' }),OPT(2)] })))),'買い手に見える名前に日本語があれば止める');
  ok(/「違うソフト」で出してください/.test(why(W.varNorm(D({ cat:'139973' })))),'★★ゲームソフトのカテゴリを「色違い」で出すのは止める（⚙の止めをすり抜けない）');
  ok(/合っていません/.test(why(W.varNorm(D({ cond:'used' }))))&&/合っていません/.test(why(W.varNorm(D({ cond_id:'3000' })))),'状態の番号（1000＝新品）と、新品／中古の区別が食い違えば止める（重複の見比べが狂わないように）');
  ok(/カートリッジのみは/.test(why(W.varNorm(D({ cond:'cart' })))),'カートリッジのみはゲームソフトだけ');
  ok(V.axisOf('diff')==='Game Title'&&V.axisOf('color')==='Color','選ぶ欄の名前の初期値（違うソフト＝Game Title・色違い＝Color）');
  const g=V.gameNameIdeas(['Super Mario Odyssey - w/ Manual','Mario Kart 8 Deluxe','Mario Party Superstars']);
  ok(g[0].v==='Mario'&&g[1].v==='Multiple Titles','Game Name の案：共通する言葉（Mario）と Multiple Titles');
  ok(V.gameNameIdeas(['Zelda','Metroid Dread']).length===1,'共通する言葉が無ければ Multiple Titles だけ');
}

console.log('=== ③ eBay に送る中身 ===');
{
  const k=W.varNorm(D()), x=W.varItemXml(k,'A'.repeat(32),false);
  let it=null; try{ it=xmlTree(x).c[0]; }catch(e){ console.log('   '+e.message); }
  ok(!!it&&it.t==='Item','★XML として読める（& や < も正しく書き換えてある）');
  const top=it.c.map((n)=>n.t);
  ok(top.indexOf('StartPrice')<0&&top.indexOf('Quantity')<0,'★★★出品全体の StartPrice と Quantity は送らない');
  ok(!/BestOffer/.test(x),'★★ベストオファーは付けない');
  ok(txt(it,'SKU')===PSKU&&txt(it,'UUID')==='A'.repeat(32)&&txt(it,'ListingDuration')==='GTC'&&txt(it,'ListingType')==='FixedPriceItem','SKU・UUID・固定価格・GTC');
  ok(txt(it,'SellerProfiles','SellerShippingProfile','ShippingProfileName')==='W2000','配送ポリシーは名前で指定する');
  const vs=kid(it,'Variations')[0], ord=vs.c.map((n)=>n.t);
  ok(ord.join(',')==='VariationSpecificsSet,Variation,Variation,Variation,Pictures','★★Variations の並び（VariationSpecificsSet → Variation を続けて → Pictures は1つだけ）');
  const set=kid(kid(vs,'VariationSpecificsSet')[0],'NameValueList')[0];
  ok(txt(set,'Name')==='Color'&&kid(set,'Value').map((n)=>un(n.x)).join('|')==='Red|Blue|Clear & Black','選ぶ欄の名前と、選択肢の名前がそろっている');
  const v=kid(vs,'Variation');
  ok(v.map((n)=>txt(n,'SKU')).join('|')===[1,2,3].map((n)=>PSKU+'-0'+n).join('|')&&v.map((n)=>txt(n,'StartPrice')).join('|')==='5.50|6.50|7.50'&&v.map((n)=>txt(n,'Quantity')).join('|')==='2|3|4','★選択肢ごとの SKU・売値・数量');
  const pi=kid(vs,'Pictures')[0], ps=kid(pi,'VariationSpecificPictureSet');
  ok(txt(pi,'VariationSpecificName')==='Color'&&ps.length===3&&ps.every((n)=>kid(n,'PictureURL').length===2)&&txt(ps[2],'VariationSpecificValue')==='Clear & Black','★★写真は選択肢ごとの VariationSpecificPictureSet');
  ok(!/pj-img/.test(x)&&(x.match(/i\.ebayimg\.com/g)||[]).length===7,'写真の URL は eBay に預けたものだけ（画像サーバーの URL は送らない）');
  ok(kid(kid(it,'ItemSpecifics')[0],'NameValueList').map((n)=>txt(n,'Name')).join('|')==='Brand|Model','Item specifics に選ぶ欄の名前は入れない');
  ok(!/ProductListingDetails/.test(x),'商品コード（EAN／UPC）は、eBay に言われたときだけ付ける');
  const x2=W.varItemXml(W.varNorm(GAME()),'B'.repeat(32),true), v2=kid(kid(xmlTree(x2).c[0],'Variations')[0],'Variation');
  ok(v2.map((n)=>txt(n,'VariationProductListingDetails','EAN')).join('|')==='4902370537864|4902370536485'&&v2.every((n)=>txt(n,'VariationProductListingDetails','UPC')==='Does not apply')
    &&!/<\/ItemSpecifics>[^]*<ProductListingDetails>/.test(x2),'付けるときは選択肢ごと（出品全体の ProductListingDetails は送らない）');
}

console.log('=== ④ 管理者だけ・許可表 ===');
{
  const env=await mk({ varDiffOk:true }); reset();
  const r=[];
  for(const p of ['/var/list','/var/draft?id=1'])r.push((await callR(env,p,null,'staff-key-123')).status);
  for(const p of ['/var/pics','/var/verify','/var/add','/var/del','/var/look','/var/revise'])r.push((await callR(env,p,{},'staff-key-123')).status);
  ok(r.every((s)=>s===403),'★★作業者のキーでは、バリエーション出品のどの窓口も使えない（'+r.join(',')+'）');
  ok(trading.length===0,'eBay も呼ばない');
  const TR='https://api.ebay.com/ws/api.dll', g=(c,w)=>{ try{ W.assertReadOnly(TR,'POST',{ 'X-EBAY-API-CALL-NAME':c },!!w); return 'ok'; }catch(e){ return 'blocked'; } };
  ok(g('EndFixedPriceItem',true)==='blocked'&&g('RelistFixedPriceItem',true)==='blocked','★出品を終わらせる・再出品する呼び出しは増やしていない');
  const s=await call(env,'/settings');
  ok(!s.error,'設定は読める');
  const p2=await callR(env,'/settings',{ settings:{ varDiffOk:true } },'staff-key-123');
  ok(p2.status===403||(p2.body.skipped||p2.body.denied||[]).length>0||p2.body.ok===false||/管理者/.test(JSON.stringify(p2.body)),'★作業者は⚙「違う商品をまとめる出品」を変えられない（'+p2.status+'）');
}

console.log('=== ⑤ 写真を eBay に預ける ===');
{
  const env=await mk(); reset();
  const r=await call(env,'/var/pics',{ urls:[PIC(1),PIC(2),PIC(3),PIC(4),PIC(5)] });
  ok(r.ok&&r.rows.length===5&&r.rows.every((x)=>/^https:\/\/i\.ebayimg\.com\//.test(x.eps)&&x.w===1600)&&r.rows.map((x)=>x.url).join()===[1,2,3,4,5].map(PIC).join(),'5枚をまとめて預けて、渡した順に返る');
  ok((await call(env,'/var/pics',{ urls:['https://example.com/a.jpg'] })).error==='bad_url','画像サーバー以外の URL は預けない');
  ok((await call(env,'/var/pics',{ urls:Array.from({ length:13 },(_,i)=>PIC(i)) })).error==='bad_input','1回12枚まで');
  epsLong=400;
  const s=await call(env,'/var/pics',{ urls:[PIC(1)] });
  ok(!s.ok&&!s.rows[0].ok&&/500px/.test(s.rows[0].error),'小さすぎる写真は理由を出す（'+s.rows[0].error+'）');
}

console.log('=== ⑥ 確かめる（出品はしない）===');
{
  const env=await mk(); reset();
  const bad=await call(env,'/var/verify',D({ title:'', opts:[OPT(1,{ pics:[{ url:PIC(1), eps:'' }] }),OPT(2)] }));
  ok(!bad.ok&&bad.error==='bad_input'&&bad.why.some((x)=>/英題がありません/.test(x))&&bad.why.some((x)=>/選択肢1：eBay に預けていない写真/.test(x))&&trading.length===0,'足りないものは理由を全部返して、eBay は呼ばない');
  const r=await call(env,'/var/verify',D());
  ok(r.ok&&r.state==='verified'&&r.can_add&&r.fee_total===0.35&&r.sku===PSKU,'確かめが通る・手数料の見込み（$'+r.fee_total+'）');
  ok(nOf('VerifyAddFixedPriceItem')===1&&nOf('AddFixedPriceItem')===0,'★★★確かめでは出品しない（Add を呼ばない）');
  ok(q1(env,'SELECT COUNT(*) AS n FROM var_list').n===1&&q1(env,'SELECT COUNT(*) AS n FROM var_opt').n===3,'新しい表に、出品1行・選択肢3行');
  ok(q1(env,'SELECT COUNT(*) AS n FROM items').n===0&&q1(env,'SELECT COUNT(*) AS n FROM skus').n===0,'★★★items（価格の元データ）と skus には入れない');
  const r2=await call(env,'/var/verify',D({ title:'Sanwa OBSF-30 Pushbutton Choose Color' }));
  ok(r2.ok&&r2.draft!==r.draft&&q1(env,'SELECT COUNT(*) AS n FROM var_list').n===1&&q1(env,'SELECT COUNT(*) AS n FROM var_opt').n===3,'同じ番号の確かめ直しは、前の下書きを置き換える（増えない）');
  verifyMode='cat';
  const c=await call(env,'/var/verify',D());
  ok(!c.ok&&c.error==='verify_ng'&&/このカテゴリでは、バリエーション出品ができません/.test(c.detail)&&c.errors[0].long&&!c.can_add,'★eBay のエラーは日本語にして、もとの文も返す（'+c.detail+'）');
  ok((await call(env,'/var/add',{ draft:c.draft })).error==='not_verified'&&nOf('AddFixedPriceItem')===0,'★★確かめが通っていない下書きは出品できない');
  verifyMode='pid'; trading=[];
  const p=await call(env,'/var/verify',D());
  ok(p.ok&&p.pid===true&&nOf('VerifyAddFixedPriceItem')===2&&/<EAN>Does not apply<\/EAN>/.test(q1(env,'SELECT item_xml AS x FROM var_list').x),'商品コードが要ると言われたら、付けて1回だけ確かめ直す（出品もその中身）');
  const dr=await call(env,'/var/draft?id='+p.draft);
  ok(dr.ok&&dr.form.memo==='画面の入力','下書きの入力を読める（続きから開く）');
  const l=await call(env,'/var/list');
  ok(l.ok&&l.rows.length===0&&l.drafts.length===1&&l.server.varDiffOk==='none'&&l.diff_on===false,'一覧に下書きとして出る');
  ok((await call(env,'/var/del',{ draft:p.draft })).ok&&q1(env,'SELECT COUNT(*) AS n FROM var_opt').n===0,'出品していない下書きは消せる');
  const nt=qa(env,'SELECT note FROM sync_runs').map((x)=>String(x.note||'')).join('|');
  ok(!/Sanwa|OBSF|221|https?:/.test(nt),'★記録のメモに商品名・仕入れ値・URL を書かない');
}

console.log('=== ⑦ 「違うソフト」は⚙が入になるまで確かめまで ===');
{
  const env=await mk(); reset();
  const v=await call(env,'/var/verify',GAME());
  ok(v.ok&&v.state==='verified'&&v.can_add===false&&/確かめまで/.test(v.stop_why),'⚙が切でも確かめはできる。出品できない理由を返す');
  const a=await call(env,'/var/add',{ draft:v.draft });
  ok(!a.ok&&a.error==='diff_off'&&nOf('AddFixedPriceItem')===0,'★★★⚙が切なら、画面が送ってきても Worker で止める（Add を呼ばない）');
  ok(q1(env,'SELECT state AS s FROM var_list').s==='verified','下書きはそのまま残る');
  await setCfg(env,{ varDiffOk:'1' });
  ok((await call(env,'/var/add',{ draft:v.draft })).error==='diff_off','⚙の値が「入」とはっきりしないときも止める');
  await setCfg(env,{ varDiffOk:true });
  const a2=await call(env,'/var/add',{ draft:v.draft });
  ok(a2.ok&&a2.item_id===ITEM&&nOf('AddFixedPriceItem')===1,'⚙が入なら出品できる');
}

console.log('=== ⑧ 出品する（色違いは⚙に関係なく・二重に出さない）===');
let ENV=null;
{
  const env=ENV=await mk(); reset();
  const v=await call(env,'/var/verify',D()), xml=q1(env,'SELECT item_xml AS x FROM var_list').x;
  const [a,b]=await Promise.all([call(env,'/var/add',{ draft:v.draft }),call(env,'/var/add',{ draft:v.draft })]);
  ok(nOf('AddFixedPriceItem')===1&&[a,b].some((x)=>x.ok&&x.item_id===ITEM)&&[a,b].every((x)=>x.ok||x.error==='busy'),'★★★同時に2回押しても、出品は1回だけ');
  ok(trading.filter((x)=>x.call==='AddFixedPriceItem')[0].body.indexOf(xml)>0,'★★確かめた中身と同じものを送る');
  const c=await call(env,'/var/add',{ draft:v.draft });
  ok(c.ok&&c.same&&c.item_id===ITEM&&nOf('AddFixedPriceItem')===1,'もう一度押しても、前の ItemID が返るだけ');
  const again=await call(env,'/var/verify',D());
  ok(!again.ok&&again.error==='already'&&again.item_id===ITEM&&q1(env,'SELECT COUNT(*) AS n FROM var_list').n===1,'出品した番号は、確かめ直せない（控えも消えない）');
  const l=await call(env,'/var/list'), r=l.rows[0];
  ok(l.rows.length===1&&r.status==='Active'&&r.opts.map((o)=>o.left).join()==='2,3,4'&&r.opts.every((o)=>o.sold===0)&&r.opts[2].name==='Clear & Black'&&r.opts[0].cost_yen===221,'一覧に、選択肢ごとの売値・残り・売れた数・仕入れ値');
  ok(q1(env,'SELECT COUNT(*) AS n FROM items').n===0,'★★★出品しても items には入らない');
  ok((await call(env,'/var/del',{ draft:v.draft })).error==='not_draft','出品したものは消せない');
  /* 途中で落ちた（eBay には通っていた）：同じ UUID でやり直して、488 の ItemID を使う。 */
  const e2=await mk(); trading=[]; addMode='throw';
  const v2=await call(e2,'/var/verify',D()), t1=await call(e2,'/var/add',{ draft:v2.draft });
  ok(!t1.ok&&t1.error==='exception'&&q1(e2,'SELECT state AS s FROM var_list').s==='adding','通信が切れたら「出品の途中」で止まる（'+t1.detail.slice(0,20)+'…）');
  ok((await call(e2,'/var/add',{ draft:v2.draft })).error==='busy'&&nOf('AddFixedPriceItem')===1,'2分たつまでは、もう一度は送らない');
  ok((await call(e2,'/var/verify',D())).error==='busy','出品の途中の番号は確かめ直せない（控えを消さない）');
  e2.DB._db.prepare(`UPDATE var_list SET at=?`).run(new Date(Date.now()-130000).toISOString()); addMode='dup';
  const t2=await call(e2,'/var/add',{ draft:v2.draft });
  ok(t2.ok&&t2.item_id===ITEM&&nOf('AddFixedPriceItem')===2,'★★やり直しは同じ UUID。eBay の「もう出品してある（488）」から ItemID を拾う');
  const e3=await mk(); addMode='ng'; const v3=await call(e3,'/var/verify',D()), t3=await call(e3,'/var/add',{ draft:v3.draft });
  ok(!t3.ok&&t3.error==='add_ng'&&/ビジネスポリシー/.test(t3.detail)&&q1(e3,'SELECT state AS s FROM var_list').s==='add_ng','出品できなければ、理由を日本語で（'+t3.detail+'）');
  addMode='ok'; const v4=await call(e3,'/var/verify',D()); e3.DB._db.prepare(`UPDATE var_list SET verified_at=?`).run(new Date(Date.now()-7*3600000).toISOString());
  ok((await call(e3,'/var/add',{ draft:v4.draft })).error==='expired','確かめてから6時間を過ぎたら、もう一度確かめてもらう');
  /* 列の有無は「ある」だけを覚えるので、別に読み込んだ Worker で確かめる。 */
  const w2=await loadWorker('varlist-notable'), e4=makeEnv({ STAFF_KEY:'s' }); e4.DB._db.exec('DROP TABLE var_list'); e4.DB._db.exec('DROP TABLE var_opt');
  const nt4=(await asJson(await w2.worker.fetch(new Request('https://x/var/list',{ headers:{ 'X-PJ-Key':'k' } }),e4,{ waitUntil(){} }))).body;
  ok(nt4.error==='no_table'&&/migrate-0100/.test(nt4.detail),'表がまだ無いときは、流す SQL の名前（migrate-0100）を返す');
  eOrders=[ORD('55-55555-55555',[LI()])]; await w2.T.syncOrders(Object.assign(e4,{ EBAY_CLIENT_ID:'c', EBAY_CLIENT_SECRET:'s', EBAY_USER_REFRESH_TOKEN:'r', LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b' }),w2.T.newRun('t'),0,10);
  ok(q1(e4,`SELECT COUNT(*) AS n FROM events WHERE type='EBAY_SOLD_UNMATCHED'`).n===1&&JSON.parse(q1(e4,`SELECT detail AS p FROM events`).p).vari==='Blue','★表がまだ無くても、注文の取り込みは止まらない（選ばれた選択肢も出る）');
}

console.log('=== ⑨ 同じ商品の単品の出品があれば止める ===');
{
  const env=await mk({ varDiffOk:true }); reset();
  const put=(asin,cond,item,sku,qty)=>env.DB._db.prepare(`INSERT INTO items (asin,cond,scope,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES (?,?,'ebay',?,?,?,'2027-01-01')`).run(asin,cond,item,sku,qty);
  put('J4902370537864','cart','256111111111','M-X',1);
  const G=GAME();
  let r=await call(env,'/var/verify',G);
  ok(!r.ok&&r.error==='live'&&r.stop.length===1&&r.stop[0].n===1&&/256111111111/.test(r.why[0])&&/選択肢1（Super Mario Odyssey）/.test(r.why[0])&&trading.length===0,'★★★同じ JAN・同じ状態の単品が出ていたら、どの選択肢かと理由を出して止める（eBay も呼ばない）');
  env.DB._db.prepare(`UPDATE items SET cond='used'`).run();
  r=await call(env,'/var/verify',G);
  ok(r.ok,'状態が違えば（中古とカートリッジのみ）止めない');
  env.DB._db.prepare(`UPDATE items SET cond='cart', ebay_qty=0`).run();
  r=await call(env,'/var/verify',G);
  ok(r.ok&&r.warn.length===1&&/数量0/.test(r.warn[0].why),'数量0の出品は止めずに知らせる（戻すと重複になる）');
  /* 確かめたあとに単品が出た。 */
  env.DB._db.prepare(`UPDATE items SET ebay_qty=2`).run();
  const a=await call(env,'/var/add',{ draft:r.draft });
  ok(!a.ok&&a.error==='live'&&nOf('AddFixedPriceItem')===0,'★★出品する直前にも、もう一度見て止める');
  env.DB._db.prepare(`DELETE FROM items`).run();
  /* ASIN の行（JAN は仕入れの記録から引く）。 */
  put('B01MARIO01','cart','256222222222','E-B01MARIO01',3);
  env.DB._db.prepare(`INSERT INTO skus (seller_sku,asin,cond,jan,updated_at) VALUES ('G-1','B01MARIO01','cart','4902370536485','2027-01-01')`).run();
  r=await call(env,'/var/verify',G);
  ok(!r.ok&&r.stop[0].n===2&&/256222222222/.test(r.why[0]),'ASIN で持っている行も、仕入れの記録の JAN から引いて止める');
  env.DB._db.prepare(`DELETE FROM items`).run(); env.DB._db.prepare(`DELETE FROM skus`).run();
  r=await call(env,'/var/verify',G); const add=await call(env,'/var/add',{ draft:r.draft });
  ok(add.ok,'単品が無ければ出せる');
  /* 別のバリエーション出品に同じ品。 */
  const o=await call(env,'/var/verify',GAME({ num:'2701010500' }));
  ok(!o.ok&&o.stop.length===2&&/別のバリエーション出品/.test(o.why[0]),'別のバリエーション出品の選択肢と同じ商品も止める');
  /* 逆向き：単品を出すとき。 */
  const m=await W.varOthers(env,['4902370537864'],'cart','');
  ok(m['4902370537864'].length===1&&m['4902370537864'][0].left===2,'JAN と状態から、出ている選択肢を引ける');
  const cols={ CustomLabel:'D-B01MARIO09-U-2701011200', '*Category':'139973', '*Title':'Super Mario Odyssey Nintendo Switch Japan', '*ConditionID':'4000', '*Description':'<div>d</div>', '*Format':'FixedPrice', '*Duration':'GTC',
    '*StartPrice':'30.00', '*Quantity':1, '*Location':'Tokyo, Japan', ShippingProfileName:'W2000', ReturnProfileName:'R', PaymentProfileName:'P', '*C:Game Name':'Super Mario Odyssey', '*C:Platform':'Nintendo Switch' };
  env.DB._db.prepare(`UPDATE var_list SET cond='used'`).run(); trading=[];
  const s=await call(env,'/direct/verify',{ sku:cols.CustomLabel, jan:'4902370537864', asin:'B01MARIO09', cond:'used', qty:1, cost_yen:2000, bought_on:'2027-01-01', weight_g:80, title_ja:'t', cols, pics:[PIC(1)] });
  ok(!s.ok&&s.error==='live'&&/バリエーション出品の選択肢「Super Mario Odyssey」/.test(s.detail)&&trading.length===0,'★★スマホで出品：同じ品がバリエーションにあれば止める（'+String(s.detail).slice(0,40)+'…）');
}

console.log('=== ⑨-2 型番が同じ出品（JAN も SKU も無い手作りの出品）===');
{
  ok(W.varModels({ title:'Sanwa OBSF-30 Arcade Button 30mm Choose Color Japan PS5', specs:[{ name:'Model', value:'OBSF-30' },{ name:'MPN', value:'JLF-TP-8YT' },{ name:'Brand', value:'X99Z' }] }).join()==='OBSF-30,JLF-TP-8YT','題名と Model・MPN から型番を拾う（30mm・PS5 は型番とみなさない）');
  ok(W.varModels({ title:'Nintendo Switch Mario Games Choose Your Title Japan Import', specs:[] }).length===0,'型番の無い題名では見比べない');
  const env=await mk(); reset();
  active=['<Item><ItemID>168800000001</ItemID><Title>Sanwa Push Buttons OBSF-30 30mm Arcade parts &amp; Japan</Title><ListingType>FixedPriceItem</ListingType><Quantity>189</Quantity><SellingStatus><CurrentPrice currencyID="USD">4</CurrentPrice><QuantitySold>1</QuantitySold></SellingStatus></Item>',
    '<Item><ItemID>168800000002</ItemID><Title>Sanwa OBSF-30RG Button</Title><ListingType>FixedPriceItem</ListingType><Quantity>5</Quantity><SellingStatus><CurrentPrice currencyID="USD">4</CurrentPrice></SellingStatus></Item>'];
  await W.syncEbayActive(env,W.newRun('t'));
  env.DB._db.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES ('B0OBSF0001','new','ebay','三和電子 押しボタン OBSF-30-K 黒','256333333333','E-B0OBSF0001',2,'2027-01-01'),('B0OBSF0002','new','ebay','三和電子 OBSF-30-R 赤','256333333334','E-B0OBSF0002',0,'2027-01-01')`).run();
  const r=await call(env,'/var/verify',D());
  ok(r.ok&&r.like.map((x)=>x.item_id).join()==='168800000001,256333333333','★★★JAN の無い選択肢でも、同じ型番の出品（SKU の無い手作りの出品・日本語の題名の行）を知らせる。OBSF-30RG（違う型番）と数量0は出さない');
  ok(r.like[0].qty===188&&r.like[0].title.indexOf('&')>0&&r.can_add,'残りの数も出す。止めはしない（まとめ売りなど、違う品のことがある）');
}

console.log('=== ⑩ 出品一覧の取り込み（選択肢の SKU を取り違えない）===');
{
  const env=ENV; reset();
  /* 1回目の出品（ENV）の選択肢と同じ形を、eBay 側にも作る。 */
  listing={ id:ITEM, sku:PSKU, status:'Active', axis:'Color', vars:[{ sku:PSKU+'-01', name:'Red', price:5.5, qty:2, sold:1 },{ sku:PSKU+'-02', name:'Blue', price:6.9, qty:3, sold:0 },{ sku:PSKU+'-03', name:'Clear & Black', price:7.5, qty:4, sold:4 }] };
  const other='<Item><ItemID>256900000009</ItemID><Title>Old multi listing</Title><ListingType>FixedPriceItem</ListingType><Variations><Variation><SKU>E-B0OLDFIRST</SKU><StartPrice currencyID="USD">9.99</StartPrice><Quantity>7</Quantity>'
    +'<VariationSpecifics><NameValueList><Name>Size</Name><Value>S</Value></NameValueList></VariationSpecifics><SellingStatus><QuantitySold>1</QuantitySold></SellingStatus></Variation></Variations><Quantity>12</Quantity>'
    +'<SellingStatus><CurrentPrice currencyID="USD">9.99</CurrentPrice><QuantitySold>2</QuantitySold></SellingStatus></Item>';
  const mine='<Item><ItemID>'+ITEM+'</ItemID><Title>Sanwa</Title><ListingType>FixedPriceItem</ListingType>'+varsX(listing)+'<Quantity>9</Quantity><SellingStatus><CurrentPrice currencyID="USD">5.50</CurrentPrice></SellingStatus></Item>';
  const single='<Item><ItemID>256900000001</ItemID><SKU>E-B0SINGLE01</SKU><Title>Single</Title><ListingType>FixedPriceItem</ListingType><Quantity>1</Quantity><QuantityAvailable>1</QuantityAvailable><SellingStatus><CurrentPrice currencyID="USD">20</CurrentPrice></SellingStatus></Item>';
  active=[mine,other,single];
  const run=W.newRun('t');
  const g=await W.ebayActive(env,run), og=g.rows.filter((x)=>x.itemId==='256900000009')[0], mg=g.rows.filter((x)=>x.itemId===ITEM)[0];
  ok(og.sku===''&&og.qty===10,'★★★出品の SKU が空のとき、選択肢の最初の SKU（E-B0OLDFIRST）を拾わない。数量も出品全体の値（'+og.qty+'）');
  ok(mg.vars.length===3&&mg.vars[0].left===1&&mg.vars[2].left===0&&mg.vars[2].name==='Clear & Black','選択肢ごとの残りは別に読む');
  await W.syncEbayActive(env,W.newRun('t'));
  const it=qa(env,'SELECT asin, ebay_item_id AS i FROM items');
  ok(it.length===1&&it[0].asin==='B0SINGLE01','★★★items に入るのは単品だけ（バリエーションは入らない・選択肢の SKU の行もできない）');
  const o=qa(env,'SELECT sku,left_n AS l,sold_n AS s,price AS p FROM var_opt ORDER BY n');
  ok(o.map((x)=>x.l+'/'+x.s+'/'+x.p).join(' ')==='1/1/5.5 3/0/6.9 0/4/7.5','選択肢の残り・売れた数・売値を控える（eBay で直した売値も入る）');
  const nt=qa(env,'SELECT note FROM sync_runs').map((x)=>x.note||'').join('|'), un0=JSON.parse(q1(env,`SELECT v FROM sync_state WHERE k='ebay.unparsed.kinds'`).v);
  ok(un0.n===1&&un0.kinds['CustomLabel が空']===1,'「対応付けできない出品」に数えるのは、pj のものでないほうだけ');
  const gi=await call(env,'/ebay/item?id='+ITEM);
  ok(gi.ok&&gi.variations.length===3&&gi.variations[0].left===1&&gi.variations[2].name==='Clear & Black'&&gi.quantity===9,'1件の読み取り（/ebay/item）でも、選択肢ごとの残りが見える。出品全体の数量は取り違えない');
  /* 一覧から消えた。 */
  active=[single];
  await W.syncEbayActive(env,W.newRun('t'));
  ok(q1(env,'SELECT status AS s FROM var_list').s==='Active','出してすぐ（3時間以内）は、一覧に無くても終了とみなさない');
  env.DB._db.prepare(`UPDATE var_list SET added_at=?`).run(new Date(Date.now()-5*3600000).toISOString());
  await W.syncEbayActive(env,W.newRun('t'));
  ok(q1(env,'SELECT status AS s FROM var_list').s==='Ended','3時間を過ぎて、全ページ読めた回の一覧に無ければ「終了」');
  active=[mine,single]; await W.syncEbayActive(env,W.newRun('t'));
  ok(q1(env,'SELECT status AS s FROM var_list').s==='Active','また出ていれば「出品中」に戻る');
}

console.log('=== ⑪ 注文（売れた知らせ・選択肢の残り）===');
{
  const env=ENV; reset();
  eOrders=[ORD('11-11111-11111',[LI()])];
  await W.syncOrders(env,W.newRun('t'),0,10);
  const ev=qa(env,`SELECT detail AS p, sku AS s FROM events WHERE type='EBAY_SOLD_UNMATCHED'`);
  ok(ev.length===1&&ev[0].s===PSKU+'-02','売れた知らせが1件');
  const d=JSON.parse(ev[0].p);
  ok(d.vari==='Blue'&&d.vari_name==='Color'&&d.cost===222&&d.gram===60&&d.left===1,'★★★選ばれた選択肢・仕入れ値・重さ・残りを SKU から引く（'+JSON.stringify({ vari:d.vari, cost:d.cost, gram:d.gram, left:d.left })+'）');
  ok(q1(env,`SELECT left_n AS l FROM var_opt WHERE n=2`).l===1&&q1(env,`SELECT sold_n AS l FROM var_opt WHERE n=2`).l===2,'★選択肢の残りが減る（3 → 1）・売れた数が増える');
  await W.syncOrders(env,W.newRun('t'),0,10);
  ok(q1(env,`SELECT left_n AS l FROM var_opt WHERE n=2`).l===1&&qa(env,`SELECT 1 FROM events WHERE type='EBAY_SOLD_UNMATCHED'`).length===1,'★★同じ注文が何度返っても、残りは1回しか減らない・知らせも1回');
  ok(q1(env,`SELECT COUNT(*) AS n FROM items WHERE ebay_item_id=?`,ITEM).n===0,'注文からも items に行はできない');
  const tx=W.EV_TEXT?W.EV_TEXT.EBAY_SOLD_UNMATCHED(d):'';
  if(tx)ok(/\*\*Blue\*\*/.test(tx)&&tx.indexOf('Blue')<tx.indexOf('Sanwa')&&/仕入れ値 ¥222/.test(tx)&&/60g/.test(tx),'★★知らせの文は選択肢が先頭（題名はどれも同じなので）');
  /* 出品の SKU で返ってきても、ItemID と選択肢の名前で決める。 */
  eOrders=[ORD('22-22222-22222',[LI({ lineItemId:'2', sku:PSKU, quantity:1, variationAspects:[{ name:'Color', value:'red' }] })]),
           ORD('33-33333-33333',[LI({ lineItemId:'3', sku:'', legacyItemId:'256900000009', title:'Old multi listing', quantity:1, variationAspects:[{ name:'Size', value:'S' },{ name:'Color', value:'Navy' }] })])];
  await W.syncOrders(env,W.newRun('t'),0,10);
  ok(q1(env,`SELECT sku AS s FROM orders WHERE order_id='22-22222-22222'`).s===PSKU+'-01'&&q1(env,`SELECT left_n AS l FROM var_opt WHERE n=1`).l===0,'★出品の SKU で返ってきたときは、ItemID と名前から選択肢を決める（残りも減る）');
  const o3=JSON.parse(q1(env,`SELECT detail AS p FROM events WHERE dedup_key LIKE '%33-33333-33333%'`).p);
  ok(o3.vari==='Size: S / Color: Navy'&&!o3.v,'pj のものでないバリエーション出品も、選ばれた選択肢を出す（'+o3.vari+'）');
  if(W.EV_TEXT)ok(/選択肢 \*\*Size: S/.test(W.EV_TEXT.EBAY_SOLD_UNMATCHED(o3))&&/売り切れ/.test(W.EV_TEXT.EBAY_SOLD_UNMATCHED(JSON.parse(q1(env,`SELECT detail AS p FROM events WHERE dedup_key LIKE '%22-22222-22222%'`).p))),'残り0なら「売り切れ」と、戻し方を書く');
  const st=await call(env,'/status?limit=1&sold=200');
  const sr=(st.sold_recent||[]).filter((x)=>x.sku===PSKU+'-02')[0];
  ok(!!sr&&sr.vari==='Blue'&&sr.vari_cost===222,'最近売れた品の一覧にも選択肢の名前');
}

console.log('=== ⑫ 発送待ち・追跡番号の画面 ===');
{
  const env=ENV; reset();
  eOrders=[ORD('11-11111-11111',[LI()],'2027-01-01T01:00:00.000Z'),ORD('44-44444-44444',[LI({ sku:PSKU+'-01', quantity:1, variationAspects:[{ name:'Color', value:'Red' }] }),LI({ lineItemId:'9', sku:'E-B0SINGLE01', legacyItemId:'256900000001', title:'Single', quantity:1, variationAspects:undefined })],'2027-01-01T02:00:00.000Z')];
  listing={ id:ITEM, sku:PSKU, status:'Active', axis:'Color', vars:[{ sku:PSKU+'-01', name:'Red', price:5.5, qty:2, sold:1 }] };
  const s=await call(env,'/ship/queue'), a=(s.rows||[]).filter((x)=>x.order_id==='11-11111-11111')[0], b=(s.rows||[]).filter((x)=>x.order_id==='44-44444-44444')[0];
  ok(!!a&&a.lines[0].vari==='Blue'&&a.lines[0].vari_name==='Color'&&a.lines[0].cost_yen===222&&a.lines[0].ship_g===60,'★★★発送待ちの明細に、選択肢の名前・仕入れ値・重さ');
  ok(a.weight_hint===120&&!a.weight_g,'重さの目安（60g×2）を出す。はかった重さの欄には入れない');
  ok(b.lines[0].vari==='Red'&&b.lines[1].vari===''&&b.weight_hint===0,'重さの分からない品が混ざる注文には、目安を出さない');
  const t=await call(env,'/ship/track/check',{ order:'11-11111-11111' });
  ok(t.ok&&t.lines[0].vari==='Blue'&&t.lines[0].cost_yen===222&&t.lines[0].ship_g===60,'★★追跡番号の画面にも、選択肢の名前・仕入れ値・重さ');
}

console.log('=== ⑬ 数量・売値を選択肢ごとに直す ===');
{
  const env=ENV; reset();
  listing={ id:ITEM, sku:PSKU, status:'Active', axis:'Color', vars:[{ sku:PSKU+'-01', name:'Red', price:5.5, qty:2, sold:2 },{ sku:PSKU+'-02', name:'Blue', price:6.9, qty:3, sold:2 },{ sku:PSKU+'-03', name:'Clear & Black', price:7.5, qty:4, sold:4 }] };
  const lk=await call(env,'/var/look',{ item_id:ITEM });
  ok(lk.ok&&lk.opts.map((o)=>o.left+'/'+o.sold).join(' ')==='0/2 1/2 0/4'&&nOf('ReviseInventoryStatus')===0,'読み直し（GetItem）で、残りと売れた数が合う');
  const bad=await call(env,'/var/revise',{ item_id:ITEM, rows:[{ sku:'E-B0SINGLE01', qty:3 }] });
  ok(!bad.ok&&bad.error==='bad_input'&&nOf('GetItem')===1,'この出品の選択肢でない SKU は送らない');
  const mv=await call(env,'/var/revise',{ item_id:ITEM, rows:[{ sku:PSKU+'-02', qty:5, seen:3 }] });
  ok(!mv.ok&&mv.error==='moved'&&nOf('ReviseInventoryStatus')===0&&/残りが 3 から 1/.test(mv.detail)&&mv.opts[1].left===1,'★★★画面で見ていた残りと違えば、送らずに今の数を返す（売れた直後に数量を上書きしない）');
  const p0=await call(env,'/var/revise',{ item_id:ITEM, rows:[{ sku:PSKU+'-01', price:9.99, seen:0 }] });
  ok(!p0.ok&&/売値を直せません/.test(p0.detail)&&nOf('ReviseInventoryStatus')===0,'残りが0の選択肢は、売値だけは直せない（eBay の決まり）');
  trading=[];
  const r=await call(env,'/var/revise',{ item_id:ITEM, rows:[{ sku:PSKU+'-01', qty:3, price:6.25, seen:0 },{ sku:PSKU+'-02', qty:0, seen:1 }] });
  const sent=trading.filter((x)=>x.call==='ReviseInventoryStatus');
  ok(r.ok&&r.n_ok===2&&sent.length===1,'2つの選択肢を直せる');
  ok((sent[0].body.match(new RegExp('<ItemID>'+ITEM+'</ItemID><SKU>'+PSKU+'-0[12]</SKU>','g'))||[]).length===2,'★★★どの選択肢にも ItemID と SKU の両方を付ける');
  ok(trading.map((x)=>x.call).join()==='GetItem,ReviseInventoryStatus,GetItem','★★送る前に読み直し、送ったあとも読み直して確かめる');
  ok(r.opts[0].left===3&&r.opts[0].price===6.25&&r.opts[1].left===0&&r.opts.length===3,'0 から戻した数・売値が入る。0 にした選択肢も消えずに残る');
  ok((sent[0].body.match(/<StartPrice/g)||[]).length===1,'売値を直さない選択肢には StartPrice を付けない');
  /* 5つ以上は4つずつ。 */
  const e5=await mk(); reset();
  const v=await call(e5,'/var/verify',D({ opts:[1,2,3,4,5].map((n)=>OPT(n)) })); await call(e5,'/var/add',{ draft:v.draft }); trading=[];
  const r5=await call(e5,'/var/revise',{ item_id:ITEM, rows:[1,2,3,4,5].map((n)=>({ sku:PSKU+'-0'+n, qty:9, seen:n+1 })) });
  ok(r5.ok&&nOf('ReviseInventoryStatus')===2,'ReviseInventoryStatus は4件ずつに分ける');
  revMode='lost';
  const lo=await call(e5,'/var/revise',{ item_id:ITEM, rows:[{ sku:PSKU+'-01', qty:2, seen:9 }] });
  ok(!lo.ok&&lo.error==='partial'&&/eBay の値は 残り 9/.test(lo.detail),'★eBay が Success と返しても、読み直して入っていなければ「入っていない」と出す');
  revMode='ng';
  const ng=await call(e5,'/var/revise',{ item_id:ITEM, rows:[{ sku:PSKU+'-01', qty:2, seen:9 }] });
  ok(!ng.ok&&/終わって|終了|21916750/.test(ng.detail),'eBay のエラーは理由を出す');
  listing.status='Completed'; revMode='ok'; trading=[];
  const en=await call(e5,'/var/revise',{ item_id:ITEM, rows:[{ sku:PSKU+'-01', qty:2 }] });
  ok(!en.ok&&en.error==='ended'&&nOf('ReviseInventoryStatus')===0&&q1(e5,'SELECT status AS s FROM var_list').s==='Ended','終わった出品には送らない');
}

console.log('=== ⑭ 自動の処理に入らない（コードの確かめ）===');
{
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  const a=src.indexOf('/* ===== 8.260（カジの依頼・2027/1/1）バリエーション出品'), b=src.indexOf('/* ===== 8.186（カジの依頼）写真の背景加工');
  const sec=src.slice(a,b);
  ok(a>0&&b>a&&!/INSERT INTO (items|skus|direct_list)|UPDATE (items|skus|direct_list)|DELETE FROM (items|skus|direct_list)|itemSeed\(/.test(sec),'★★★バリエーションの処理は、items・skus・direct_list に書かない');
  ok(!/End(FixedPrice)?Item"|RelistFixedPriceItem"|ReviseFixedPriceItem"/.test(sec),'出品を終わらせる・作り直す・丸ごと書き換える呼び出しは無い');
  const out=src.slice(0,a)+src.slice(b);
  ok(!/UPDATE var_|INSERT INTO var_|DELETE FROM var_/.test(out),'ほかの処理は var_list・var_opt を書き換えない');
}
T.done();
