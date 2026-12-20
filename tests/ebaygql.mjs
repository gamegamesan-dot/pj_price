/* 8.243 eBay の Trading API → Listing API（GraphQL）の移行の下調べ（shared/ebaygql.js・pj-sync の /ebay/gql/*）

   ・再同意の URL：いまの2つ（sell.fulfillment.readonly・sell.inventory）＋移行に要る6つを1回で
   ・AddFixedPriceItem の XML（directItemXml が作るもの）→ createListing の input（VALIDATE・SKU だけ試し用）
   ・guard：createListing は operationMode が "VALIDATE" と書いてあるときだけ。EXECUTE・updateListing・endListing などは通らない
   ・/ebay/gql/plan は送らない（GraphQL を呼ばない）。/ebay/gql/validate は plan の hash が合うときに1回だけ
   ・/ebay/gql/read は sellerListings（読むだけ）
   **この試験は eBay を本当には呼ばない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson, ROOT } from './lib.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';
const req=createRequire(import.meta.url);
const G=req(path.join(ROOT,'shared/ebaygql.js'));
const T=harness('eBay の Listing API（GraphQL）の下調べ（8.243）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('ebaygql');

const S=(s)=>'https://api.ebay.com/oauth/api_scope/'+s;
console.log('=== 再同意の URL ===');
const cu=G.consentUrl();
const sc=decodeURIComponent(/scope=([^&]+)/.exec(cu)[1]).split(' ');
ok(/^https:\/\/auth\.ebay\.com\/oauth2\/authorize\?client_id=<APP_ID>&response_type=code&redirect_uri=Ocean_Boueki-OceanBou-listin-qfhxlabns&scope=/.test(cu),'同意の URL の形（APP_ID は値を入れない・RuName は Ocean_Boueki-OceanBou-listin-qfhxlabns）');
ok(cu.indexOf('pj-sync')<0,'★「pj-sync」（Display Title）を RuName に使わない');
ok(sc.indexOf(S('sell.fulfillment.readonly'))>=0&&sc.indexOf(S('sell.inventory'))>=0,'★いまの2つ（注文の取り込みなど）も入れる（入れないと止まる）');
ok(['sell.listing','sell.listing.read','sell.fulfillment','sell.finances','sell.order.read','sell.account.readonly','commerce.catalog.readonly','sell.analytics.readonly'].every((s)=>sc.indexOf(S(s))>=0),
  '★移行に要る8つ（Listing・追跡番号・手数料・注文・ポリシーの番号と在庫0の設定・カタログ・閲覧数と評価）を1回の同意で');
ok(sc.length===10&&new Set(sc).size===10,'10個・重なりなし（sell.analytics.readonly を入れた版）');
const sc9=decodeURIComponent(/scope=([^&]+)/.exec(G.consentUrl(null,null,true))[1]).split(' ');
ok(sc9.length===9&&sc9.indexOf(S('sell.analytics.readonly'))<0&&sc9.indexOf(S('commerce.catalog.readonly'))>=0,'★だめだったとき用の9つ版（sell.analytics.readonly だけ外す）');
ok(G.SCOPE_GROUPS.some((g)=>g.k==='catalog')&&G.SCOPE_GROUPS.some((g)=>g.k==='analytics'&&g.opt),'gql check でカタログと Analytics も確かめる');
ok(G.SCOPE_GROUPS.some((g)=>g.k==='account'&&g.s.join()==='sell.account.readonly'),'gql check で sell.account.readonly も確かめる');
ok(G.GQL_SCOPES.join(' ')==='sell.listing sell.listing.read','Listing API のトークンは sell.listing と sell.listing.read だけで作る');

console.log('=== AddFixedPriceItem の XML → createListing の input ===');
const cols={ '*Title':'Game of Life for Nintendo Switch Japan &amp; More', '*Description':'<p>New & sealed</p>', '*Category':'139973', '*ConditionID':'1000',
  '*StartPrice':'56.24', '*Quantity':'1', '*Location':'Japan', '*DispatchTimeMax':'10', 'ShippingProfileName':'W2000-MW', 'ReturnProfileName':'Return 30', 'PaymentProfileName':'Pay',
  '*ReturnsAcceptedOption':'ReturnsAccepted', 'C:Brand':'Takara Tomy', '*C:Platform':'Nintendo Switch', 'C:Region Code':'NTSC-J (Japan)', 'BestOfferEnabled':'1', 'MinimumBestOfferPrice':'50', 'StoreCategory':'12345678' };
const EPS=['https://i.ebayimg.com/00/s/MTYwMFgxNjAw/z/aaa/$_57.JPG?set_id=1','https://i.ebayimg.com/00/s/MTYwMFgxNjAw/z/bbb/$_57.JPG'];
const UUID='0123456789abcdef0123456789abcdef';
const XML=W.directItemXml({ sku:'W-4904810930822', cols }, EPS, UUID);
const it=G.parseItem(XML);
ok(it.sku==='W-4904810930822'&&it.uuid===UUID&&it.title==='Game of Life for Nintendo Switch Japan &amp; More'&&it.description==='<p>New & sealed</p>','SKU・UUID・英題・説明（XML の記号を戻す）');
ok(it.cat==='139973'&&it.cond==='1000'&&it.start==='56.24'&&it.qty===1&&it.type==='FixedPriceItem'&&it.duration==='GTC'&&it.store_cat==='12345678','カテゴリ・状態・売値・数量・形式・期間・ストアカテゴリ');
ok(it.ship_name==='W2000-MW'&&it.ret_name==='Return 30'&&it.pay_name==='Pay'&&!it.ship_id,'ビジネスポリシーは名前だけ（番号は入っていない）');
ok(it.pics.length===2&&it.specs.length===3&&it.bo_on&&it.bo_min==='50.00','写真2枚・Item specifics 3件・ベストオファー');
let b=G.toCreateInput(it,{ sku:G.testSku(it.sku), idem:G.idemOf(UUID) });
const inp=b.input;
ok(inp.options.operationMode==='VALIDATE','★★★operationMode は必ず VALIDATE（出品しない）');
ok(inp.sku==='T-GQL-W-4904810930822'&&inp.sku!==it.sku,'★SKU だけ試し用に変える（T-GQL- を頭に）');
ok(inp.idempotencyKey==='0123456789ABCDEF0123456789ABCDEF'&&G.idemOk(inp.idempotencyKey),'idempotencyKey は16進32文字（UUID を大文字に）');
ok(inp.marketplace==='EBAY_US'&&inp.listingTerms.listingFormat==='FIXED_PRICE'&&inp.listingTerms.lifecycleTerms.listingDurationInDays==='GTC','EBAY_US・固定価格・GTC');
const li=inp.listingItems.items[0];
ok(li.itemTerms.pricingTerms.fixedPrice==='56.24'&&typeof li.itemTerms.pricingTerms.fixedPrice==='string','売値は文字の10進数（Decimal）');
ok(li.itemTerms.availability.quantityAvailable===1,'数量は書く（省略できない）');
ok(inp.product.title===it.title&&inp.product.description==='<p>New & sealed</p>'&&inp.product.categories.primaryCategoryId==='139973'&&inp.product.categories.storePrimaryCategoryId==='12345678','英題・説明・カテゴリ・ストアカテゴリ');
ok(inp.product.itemCondition.conditionId==='1000'&&inp.product.imageUrls.length===2,'状態・写真');
ok(JSON.stringify(inp.product.aspects)===JSON.stringify([{ name:'Brand', values:['Takara Tomy'] },{ name:'Platform', values:['Nintendo Switch'] },{ name:'Region Code', values:['NTSC-J (Japan)'] }]),'Item specifics → aspects（name と values）');
ok(inp.listingTerms.itemLocation.country==='JP'&&inp.listingTerms.itemLocation.location==='Japan','発送元');
ok(inp.listingTerms.bestOfferTerms.bestOfferEnabled===true&&inp.listingTerms.bestOfferTerms.autoDeclineThreshold==='50.00','ベストオファー（自動拒否額）');
ok(!inp.listingTerms.fulfillmentTerms&&b.need.some((x)=>/配送ポリシーの番号/.test(x))&&b.need.some((x)=>/返品ポリシーの番号/.test(x)),
  '★★★XML の名前だけではポリシーを指定できない（番号が要る）→ 足りないものに出す');
ok(b.map.some((m)=>m.from==='SellerProfiles'&&m.how==='shape')&&b.map.some((m)=>m.from==='DispatchTimeMax'&&m.how==='drop')&&b.map.some((m)=>m.from==='ReturnPolicy'&&m.how==='drop')&&b.map.some((m)=>m.from==='Currency'&&m.how==='drop'),
  '対応表：ポリシーは形が変わる・DispatchTimeMax・ReturnPolicy・Currency は送らない');
ok(!b.gaps.length,'directItemXml の項目は全部どこかに対応する（行き先の無い項目なし）');
b=G.toCreateInput(it,{ sku:'X', idem:'1'.repeat(32), pol:{ ship:'111', ret:'222', pay:'333' } });
ok(b.input.listingTerms.fulfillmentTerms.shippingTerms.businessPolicy.businessPolicyId==='111'&&b.input.listingTerms.returnTerms.businessPolicyId==='222'&&b.input.listingTerms.paymentTerms.businessPolicyId==='333'&&!b.need.length,
  'ポリシーの番号があれば足りないものは無い');
ok(!b.input.listingTerms.fulfillmentTerms.shippingTerms.handlingTimeDuration,'ポリシーを使うときは handlingTime などほかの配送項目を書かない');
b=G.toCreateInput(G.parseItem('<Item><Title>T</Title><Foo>1</Foo><PictureDetails><PictureURL>http://x/a.jpg</PictureURL></PictureDetails></Item>'),{});
ok(b.gaps.some((g)=>g.from==='Foo')&&b.gaps.some((g)=>/https でない/.test(g.why))&&b.need.some((x)=>/idempotencyKey/.test(x)),'知らない項目・http の写真・鍵が無いことを出す');
ok(G.testSku('W-'+'9'.repeat(60)).length===50,'試し用の SKU は50文字まで');

console.log('=== guard（送ってよい中身か）===');
const V={ input:{ options:{ operationMode:'VALIDATE' }, sku:'T' } };
const doc=G.validateDoc(null);
const gd=(q,v,w)=>{ try{ return G.guard(JSON.stringify(v===undefined?{ query:q }:{ query:q, variables:v }),w); }catch(e){ return 'NG'; } };
ok(gd(doc,V,true)==='validate','createListing（VALIDATE）は write:true で通る');
ok(gd(doc,V,false)==='NG','write:true が無ければ通らない');
ok(gd(doc,{ input:{ sku:'T' } },true)==='NG','★★★operationMode を書かない（＝eBay は EXECUTE とみなす）は通らない');
ok(gd(doc,{ input:{ options:{ operationMode:'EXECUTE' } } },true)==='NG','★★★EXECUTE は通らない');
ok(gd(doc,{ input:{ options:{ operationMode:'validate' } } },true)==='NG','小文字の validate も通らない');
ok(gd(doc.replace('createListing(input: $input) {','createListing(input: $input) {\n    x: __typename'),V,true)==='NG','別名（:）は使えない');
ok(gd(doc.replace(/\n}$/,'\n  updateListing { __typename }\n}'),V,true)==='NG','★2つ目のルート（updateListing など）は使えない');
for(const m of ['updateListing','bulkUpdateInventory','endListing','relistListing','createSecondChanceListing'])
  ok(gd('mutation X($input: CreateListingInput!) {\n  '+m+'(input: $input) { __typename }\n}',V,true)==='NG',m+' は送れない');
ok(gd(doc.replace('__typename','__typename @include'),V,true)==='NG','ディレクティブ（@）は使えない');
ok(gd(doc.replace('__typename','...Frag'),V,true)==='NG','名前付きの断片は使えない');
ok(gd(doc.replace('__typename','listing(id: "1") { listingId }'),V,true)==='NG','引数・文字列は使えない');
ok(gd(doc,Object.assign({ other:1 },V),true)==='NG','input のほかの変数は使えない');
ok((()=>{ try{ G.guard(JSON.stringify({ query:doc, variables:V, extensions:{} }),true); return 'x'; }catch(e){ return 'NG'; } })()==='NG','query・variables・operationName のほかの項目は使えない');
ok(gd(G.TYPES_DOC,undefined,false)==='read','型の問い合わせ（決まった1本）は読むだけ');
ok(gd(G.TYPES_DOC.replace('ListingWarning','Foo'),undefined,false)==='NG','型の問い合わせは決まった文だけ');
ok(gd(G.readDoc(null),G.readVars('168935137683'),false)==='read','sellerListings（1件）は読むだけ');
ok(gd(G.readDoc(null),{ input:{ listings:[{ listingId:'168935137683' },{ listingId:'168935137684' }] } },false)==='NG','sellerListings は1件だけ');
const tps={ out:{ kind:'UNION', possibleTypes:[{ name:'CreateListingSuccess' },{ name:'CreateListingValidationSuccess' },{ name:'CreateListingValidationError' }] },
  warn:{ kind:'UNION', possibleTypes:[{ name:'ListingValidationWarning' },{ name:'StandardListingWarning' },{ name:'Odd' }] },
  viol:{ kind:'UNION', possibleTypes:[{ name:'StandardListingValidationRuleViolation' },{ name:'SubsidiaryListingViolation' }] } };
const doc2=G.validateDoc(tps);
ok(/\.\.\. on ListingValidationWarning \{ warningCode warningMessage inputPath/.test(doc2)&&/\.\.\. on StandardListingValidationRuleViolation \{ violationCode violationDescription inputPath/.test(doc2)&&!/on Odd/.test(doc2),
  '型が分かれば警告・違反の中身（code・inputPath）を取る。知らない型は __typename だけ');
ok(gd(doc2,V,true)==='validate','型を入れた書類も guard を通る');
ok(G.validateDoc({ warn:{ kind:'UNION', possibleTypes:[{ name:'Bad Name{' }] } }).indexOf('Bad')<0,'型の名前に変な文字があれば使わない');

console.log('=== net() の許可表 ===');
const GQ='https://graphqlapi.ebay.com/graphql';
const pass=(body,w)=>{ try{ W.assertReadOnly(GQ,'POST',{},!!w,body); return true; }catch(e){ return false; } };
ok(pass(JSON.stringify({ query:doc, variables:V }),true),'VALIDATE は write:true で通る');
ok(!pass(JSON.stringify({ query:doc, variables:V }),false),'write:true が無ければ止まる');
ok(!pass(JSON.stringify({ query:doc, variables:{ input:{} } }),true),'★★★EXECUTE（operationMode なし）は write:true でも止まる');
ok(pass(JSON.stringify({ query:G.TYPES_DOC }),false)&&pass(JSON.stringify({ query:G.readDoc(null), variables:G.readVars('168935137683') }),false),'読むだけは write なしで通る');
ok(!pass('not json',true)&&!pass(undefined,true),'中身が JSON でなければ止まる');
ok((()=>{ try{ W.assertReadOnly(GQ,'GET',{},true,''); return false; }catch(e){ return true; } })(),'GET は止まる');

console.log('=== pj-sync：/ebay/gql/* ===');
let calls=[], gql=[], discord=[], tokenMode='old', createMode='viol', getItemMode='ok', catMode='ng';
const LIVE='<?xml version="1.0"?><GetItemResponse xmlns="urn:ebay:apis:eBLBaseComponents"><Ack>Success</Ack><Item><ItemID>168935137683</ItemID>'
  +'<SKU>W-4904810930822</SKU><Title>Game of Life for Nintendo Switch Japan</Title><Description>&lt;p&gt;Live&lt;/p&gt;</Description>'
  +'<PrimaryCategory><CategoryID>139973</CategoryID><CategoryName>Video Games</CategoryName></PrimaryCategory><Storefront><StoreCategoryID>12345678</StoreCategoryID><StoreCategory2ID>0</StoreCategory2ID></Storefront>'
  +'<ConditionID>1000</ConditionID><ListingType>FixedPriceItem</ListingType><ListingDuration>GTC</ListingDuration><StartPrice currencyID="USD">54.99</StartPrice>'
  +'<Quantity>3</Quantity><Currency>USD</Currency><Country>JP</Country><Location>Japan</Location><DispatchTimeMax>10</DispatchTimeMax>'
  +'<SellingStatus><CurrentPrice currencyID="USD">54.99</CurrentPrice><QuantitySold>2</QuantitySold><ListingStatus>Active</ListingStatus></SellingStatus>'
  +'<SellerProfiles><SellerShippingProfile><ShippingProfileID>5001</ShippingProfileID><ShippingProfileName>W2000-MW</ShippingProfileName></SellerShippingProfile>'
  +'<SellerReturnProfile><ReturnProfileID>5002</ReturnProfileID><ReturnProfileName>Return 30</ReturnProfileName></SellerReturnProfile>'
  +'<SellerPaymentProfile><PaymentProfileID>5003</PaymentProfileID><PaymentProfileName>Pay</PaymentProfileName></SellerPaymentProfile></SellerProfiles>'
  +'<PictureDetails><GalleryType>Gallery</GalleryType><PictureURL>'+EPS[0].replace(/&/g,'&amp;')+'</PictureURL><PictureURL>'+EPS[1]+'</PictureURL></PictureDetails>'
  +'<ItemSpecifics><NameValueList><Name>Brand</Name><Value>Takara Tomy</Value></NameValueList><NameValueList><Name>Platform</Name><Value>Nintendo Switch</Value></NameValueList></ItemSpecifics>'
  +'<ListingDetails><StartTime>2026-12-18T08:50:00.000Z</StartTime><MinimumBestOfferPrice currencyID="USD">50.00</MinimumBestOfferPrice></ListingDetails>'
  +'<BestOfferDetails><BestOfferEnabled>true</BestOfferEnabled></BestOfferDetails><HitCount>3</HitCount></Item></GetItemResponse>';
const TYPES={ data:tps };
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, method:o.method||'GET', headers:o.headers||{}, body:String(o.body||'') });
  if(/identity\/v1\/oauth2\/token/.test(url)){
    const p=new URLSearchParams(String(o.body||''));
    const scopes=String(p.get('scope')||'').split(' ').filter(Boolean);
    const rt=p.get('refresh_token');
    if(rt==='rt-DEAD')return new Response(JSON.stringify({ error:'invalid_grant', error_description:'the provided authorization refresh token is invalid' }),{ status:400 });
    if(p.get('grant_type')==='client_credentials'){
      if(catMode==='ng'&&/commerce\.catalog/.test(scopes.join(' ')))return new Response(JSON.stringify({ error:'invalid_scope', error_description:'The requested scope is invalid' }),{ status:400 });
      return new Response(JSON.stringify({ access_token:'app-SECRET', expires_in:7200 }),{ status:200 });
    }
    const has=rt==='rt-NEW'?G.CONSENT.map((c)=>S(c.s)):[S('sell.fulfillment.readonly'),S('sell.inventory')];
    if(tokenMode==='dead')return new Response(JSON.stringify({ error:'invalid_grant' }),{ status:400 });
    if(scopes.length&&!scopes.every((s)=>has.indexOf(s)>=0))return new Response(JSON.stringify({ error:'invalid_scope', error_description:'The requested scope is invalid' }),{ status:400 });
    return new Response(JSON.stringify({ access_token:'tok-'+(rt==='rt-NEW'?'NEW':'OLD')+'-SECRET', expires_in:7200 }),{ status:200 });
  }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    if(call!=='GetItem')throw new Error('想定外の Trading の呼び出し: '+call);
    if(getItemMode==='ended')return new Response(LIVE.replace('<ListingStatus>Active','<ListingStatus>Completed'),{ status:200 });
    return new Response(LIVE,{ status:200 });
  }
  if(url===GQ){
    const bd=JSON.parse(String(o.body||'{}'));
    gql.push({ body:bd, headers:o.headers||{} });
    if(bd.query===G.TYPES_DOC)return new Response(JSON.stringify(TYPES),{ status:200 });
    if(/^mutation PjValidate/.test(bd.query)){
      if(createMode==='gqlerr')return new Response(JSON.stringify({ errors:[{ message:'Validation error of type FieldUndefined' }] }),{ status:200 });
      if(createMode==='ok')return new Response(JSON.stringify({ data:{ createListing:{ __typename:'CreateListingValidationSuccess', listing:{ listingId:'0' },
        listingFees:[{ listingFeeType:'INSERTION', feeAmount:{ value:'0.35', currency:'USD' }, promotionalDiscount:{ value:'0.35', currency:'USD' } }],
        warnings:[{ __typename:'ListingValidationWarning', warningCode:'LSTNG_X', warningMessage:'warn', inputPath:['input.product.aspects'] }] } } }),{ status:200 });
      return new Response(JSON.stringify({ data:{ createListing:{ __typename:'CreateListingValidationError', errorCode:'LSTNG_VALIDATION', errorMessage:'bad',
        violations:[{ __typename:'StandardListingValidationRuleViolation', violationCode:'LSTNG_ASPECT_REQUIRED', violationDescription:'Model is required', inputPath:['input.product.aspects'],
          additionalInformation:[{ name:'aspectName', value:'Model' }] }], warnings:[] } } }),{ status:200 });
    }
    if(/^query PjListing/.test(bd.query))return new Response(JSON.stringify({ data:{ sellerListings:{ __typename:'ListingsSuccess', listings:[{ __typename:'SellerListing',
      listingId:'168935137683', sku:'W-4904810930822', marketplace:'EBAY_US',
      sellerProduct:{ title:'Game of Life for Nintendo Switch Japan', description:'<p>Live</p>', categories:{ primaryCategory:{ categoryId:'139973' }, storePrimaryCategory:{ id:'12345678' } },
        images:[{ ebayImageUrl:EPS[0] },{ ebayImageUrl:EPS[1] }], aspects:[{ name:'Brand', values:['Takara Tomy'] },{ name:'Platform', values:['Nintendo Switch'] }], itemCondition:{ itemConditionId:'1000' } },
      items:[{ itemId:'1', sku:'W-4904810930822', itemTerms:{ availability:{ quantityAvailable:1, quantitySold:2 }, pricingTerms:{ fixedPrice:{ original:{ value:'54.99', currency:'USD' } } } } }],
      listingTerms:{ listingFormat:'FIXED_PRICE', lifecycleTerms:{ listingStatus:'ACTIVE', listingDurationInDays:'GTC' },
        listingPaymentTerms:{ businessPolicy:{ businessPolicyId:'5003' } }, listingReturnTerms:{ businessPolicy:{ businessPolicyId:'5002' } } } }] } } }),{ status:200 });
    throw new Error('想定外の GraphQL');
  }
  if(/commerce\/catalog\/v1_beta\/product_summary\/search/.test(url)){
    const jan=new URL(url).searchParams.get('gtin');
    if(jan==='4900000000017')return new Response(JSON.stringify({ productSummaries:[{ epid:'E9', title:'Other Game', gtins:['4900000099999'] }] }),{ status:200 });
    if(jan==='4900000000024')return new Response(JSON.stringify({ errors:[{ errorId:1 }] }),{ status:500 });
    return new Response(JSON.stringify({ productSummaries:[{ epid:'E1', title:'SECRET-TITLE', gtins:[jan] }] }),{ status:200 });
  }
  if(/commerce\/catalog\/v1_beta\/product\/E/.test(url))return new Response(JSON.stringify({ title:'Cat Game Title', aspects:[{ localizedName:'Publisher', localizedValues:['Takara Tomy'] },{ localizedName:'Genre', localizedValues:['Board Game'] },{ localizedName:'Release Year', localizedValues:['2021'] },{ localizedName:'Platform', localizedValues:['Nintendo Switch'] }] }),{ status:200 });
  if(/buy\/browse\/v1\/item_summary\/search/.test(url))return new Response(JSON.stringify({ itemSummaries:[{ itemId:'v1|111|0', epid:'E1' }] }),{ status:200 });
  if(/buy\/browse\/v1\/item\/v1/.test(url))return new Response(JSON.stringify({ localizedAspects:[{ name:'Publisher', value:'TOMY' },{ name:'Genre', value:'Party' }] }),{ status:200 });
  if(/api\.amazon\.com\/auth\/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'lwa', expires_in:3600 }),{ status:200 });
  if(/sellingpartnerapi-fe\.amazon\.com\/catalog\/2022-04-01\/items/.test(url))return new Response(JSON.stringify({ items:[{ attributes:{ publisher:[{ value:'Takara Tomy' }], release_date:[{ value:'2021-11-11' }] }, summaries:[{}] }] }),{ status:200 });
  if(/developer\/analytics\/v1_beta\/(user_)?rate_limit/.test(url))return new Response(JSON.stringify({ rateLimits:[{ apiContext:'commerce', apiName:'Catalog', resources:[{ name:'commerce.catalog.product.search', rates:[{ limit:/user_/.test(url)?5000:10000, remaining:4990, timeWindow:86400, reset:'2026-12-21T07:00:00Z' }] }] }] }),{ status:200 });
  if(/discord/.test(url)){ discord.push(String(o.body||'')); return new Response(null,{ status:204 }); }
  throw new Error('想定外の通信: '+url);
};
const base={ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt-OLD' };
const H=(k)=>({ 'X-PJ-Key':k, 'content-type':'application/json' });
const call=async(env,method,p,b,key)=>(await asJson(await worker.fetch(new Request('https://x'+p,{ method, headers:H(key||'k'), body:b===undefined?undefined:JSON.stringify(b) }),env,{ waitUntil(){} })));
const reset=()=>{ calls=[]; gql=[]; discord=[]; tokenMode='old'; createMode='viol'; getItemMode='ok'; };
const notes=async(env)=>((await env.DB.prepare(`SELECT note FROM sync_runs`).all()).results||[]).map((r)=>String(r.note||'')).join(' | ');
const seed=async(env)=>{
  await env.DB.prepare(`INSERT INTO direct_list (id,state,sku,jan,cond,qty,title,cat,price,item_xml,item_id,made_at,at) VALUES ('d1','added','W-4904810930822','4904810930822','new',1,'Game of Life','139973',56.24,?1,'168935137683','2026-12-18T08:40:00Z','2026-12-18T08:50:00Z')`).bind(XML).run();
  await env.DB.prepare(`INSERT INTO items (updated_at,asin,cond,scope,ebay_item_id,title) VALUES ('2026-12-18T00:00:00Z','W4904810930822','new','ebay','168935137683','Game of Life')`).run();
};

reset();
let env=makeEnv(base);
await seed(env);
let r=await call(env,'GET','/ebay/gql/check',undefined,'staff-key-123');
ok(r.status===403,'作業者のキーでは使えない（管理者だけ）');
r=await call(env,'GET','/ebay/gql/check');
ok(r.body.ok&&r.body.src==='EBAY_USER_REFRESH_TOKEN'&&r.body.groups.now==='ok'&&r.body.groups.listing==='scope'&&r.body.groups.finances==='scope'&&r.body.groups.account==='scope'&&r.body.ready===false,
  '★★★いまのトークン：いまの2つは ok・Listing など8つは scope のエラー（再同意が要る）');
ok(/1-3c/.test(r.body.detail)&&/scope=/.test(r.body.consent)&&r.body.scopes.length===10,'再同意の手順の場所と URL を返す');
ok(!gql.length,'check では GraphQL を呼ばない');

reset();
r=await call(env,'GET','/ebay/gql/plan?item=168935137683');
ok(r.body.ok===true&&r.body.item_id==='168935137683'&&/^[0-9a-f]{64}$/.test(r.body.hash),'★plan：中身を作って hash を返す');
ok(!gql.length&&calls.filter((c)=>/ws\/api\.dll/.test(c.url)).length===1,'★★★plan は GraphQL を呼ばない（送らない）。GetItem（読むだけ）を1回');
const pv=r.body.vars.input;
ok(pv.options.operationMode==='VALIDATE'&&pv.sku==='T-GQL-W-4904810930822','VALIDATE・試し用の SKU');
ok(pv.listingItems.items[0].itemTerms.pricingTerms.fixedPrice==='54.99'&&pv.listingItems.items[0].itemTerms.availability.quantityAvailable===1,'★売値・数量は「いま」の値（GetItem・3−売れた2＝1）');
ok(pv.listingTerms.fulfillmentTerms.shippingTerms.businessPolicy.businessPolicyId==='5001'&&pv.listingTerms.returnTerms.businessPolicyId==='5002'&&pv.listingTerms.paymentTerms.businessPolicyId==='5003',
  '★ポリシーの番号は GetItem の SellerProfiles から');
ok(pv.product.description==='<p>Live</p>'&&pv.product.imageUrls[0]===EPS[0],'説明・写真の URL（XML の記号を戻す）');
ok(!r.body.need.length&&r.body.map.some((m)=>m.from==='SellerProfiles')&&r.body.names_xml.indexOf('UUID')>=0,'足りないもの無し・対応表は AddFixedPriceItem の控えの XML から');
ok(discord.length===1&&/送っていません/.test(discord[0])&&/gql validate [0-9a-f]{8}/.test(discord[0]),'社内の Discord に下見（送っていない・頼み方）');
const planHash=r.body.hash;
let nt=await notes(env);
ok(!/168935137683|Game of Life|tok-|rt-/.test(nt)&&/gql plan item=7683/.test(nt),'ログは ItemID の下4桁だけ（英題・トークンを出さない）');
r=await call(env,'GET','/ebay/gql/plan?item=7683');
ok(r.body.ok===true&&r.body.item_id==='168935137683','下4桁でも決まる');
const hash2=r.body.hash;
ok(hash2!==planHash,'作り直すと idempotencyKey が変わるので hash も変わる');
reset(); getItemMode='ended';
r=await call(env,'GET','/ebay/gql/plan?item=7683');
ok(r.body.ok===false&&r.body.error==='not_active','いま出品中でなければ作らない');
reset();
r=await call(env,'GET','/ebay/gql/plan?item=9999');
ok(r.body.ok===false&&r.body.error==='none','見つからない');

console.log('--- validate ---');
reset();
r=await call(env,'POST','/ebay/gql/validate',{ hash:planHash.slice(0,8) });
ok(r.body.ok===false&&r.body.error==='hash'&&!gql.length,'★古い plan の hash では送らない（見せた中身と違う）');
r=await call(env,'POST','/ebay/gql/validate',{ hash:'abc' });
ok(r.body.error==='bad_input','hash は8文字以上');
reset();
r=await call(env,'POST','/ebay/gql/validate',{ hash:hash2.slice(0,8) });
ok(r.body.ok===false&&r.body.error==='token_scope'&&/1-3c/.test(r.body.detail)&&!gql.length,'★★★いまのトークン（sell.listing なし）では GraphQL を呼ばずに止まる＝再同意が要る');

reset();
env.EBAY_GQL_REFRESH_TOKEN='rt-NEW';
r=await call(env,'GET','/ebay/gql/check');
ok(r.body.src==='EBAY_GQL_REFRESH_TOKEN'&&r.body.ready===true&&Object.values(r.body.groups).every((v)=>v==='ok'),'再同意のトークン（EBAY_GQL_REFRESH_TOKEN）なら全部 ok');
ok(r.body.user==='ok'&&r.body.same===false,'★いまの同期の鍵（EBAY_USER_REFRESH_TOKEN）も別に確かめる・2つが同じ値かは true/false だけ');
const catCall=calls.filter((c)=>/commerce\/catalog/.test(c.url));
ok(r.body.catalog_read==='ok'&&catCall.length===1&&/tok-NEW/.test(catCall[0].headers.authorization||''),'★カタログ：ユーザーのトークンで1件引けたか（状態だけ）');
ok(!/SECRET|rt-NEW|rt-OLD/.test(JSON.stringify(r.body)),'返事に鍵の値を出さない');
reset(); createMode='gqlerr';
r=await call(env,'POST','/ebay/gql/validate',{ hash:hash2.slice(0,8) });
ok(r.body.executed===false&&r.body.gql_errors.length===1,'GraphQL の書類の誤り（eBay が中身を見ていない）');
ok(!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.GQL_DONE).first()),'★書類の誤りは「1回」に数えない');
reset();
r=await call(env,'POST','/ebay/gql/validate',{ hash:hash2.slice(0,8) });
ok(r.body.executed===true&&r.body.type==='CreateListingValidationError'&&r.body.ok===false,'★VALIDATE の結果：CreateListingValidationError');
ok(r.body.violations.length===1&&r.body.violations[0].code==='LSTNG_ASPECT_REQUIRED'&&r.body.violations[0].path[0]==='input.product.aspects'&&r.body.violations[0].info[0].value==='Model',
  '★★violationCode・inputPath・追加の情報を読む');
const vs=gql.filter((g)=>/^mutation PjValidate/.test(g.body.query));
ok(gql.length===2&&gql[0].body.query===G.TYPES_DOC&&vs.length===1,'型の問い合わせ1回＋createListing 1回');
ok(vs[0].body.variables.input.options.operationMode==='VALIDATE','★★★送った中身は VALIDATE');
ok(G.stableJson(vs[0].body.variables)===G.stableJson(r.body.hash?JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.GQL_PLAN).first()).v).vars:null),'★送った中身は plan で見せた中身と同じ');
ok(vs[0].headers['X-EBAY-C-MARKETPLACE-ID']==='EBAY_US'&&vs[0].headers['content-type']==='application/json'&&/^Bearer tok-NEW-SECRET$/.test(vs[0].headers.authorization),'ヘッダー（Bearer・EBAY_US・JSON）');
ok(/on StandardListingValidationRuleViolation \{ violationCode violationDescription inputPath/.test(vs[0].body.query),'型の問い合わせの答えで書類に違反の中身を入れた');
ok(calls.filter((c)=>/oauth2\/token/.test(c.url)).every((c)=>/scope=/.test(c.body)),'トークンは権限を決めて作る');
ok(discord.some((d)=>/LSTNG_ASPECT_REQUIRED/.test(d)&&/出品しない/.test(d)),'結果を社内の Discord に');
reset();
r=await call(env,'POST','/ebay/gql/validate',{ hash:hash2.slice(0,8) });
ok(r.body.ok===false&&r.body.error==='already'&&!gql.length,'★★★2回目は送らない（1回だけ）');
nt=await notes(env);
ok(!/Game of Life|tok-|rt-|168935137683/.test(nt)&&/gql validate item=7683 http=200 type=CreateListingValidationError viol=1/.test(nt),'ログは下4桁・種類・件数だけ');

console.log('--- 成功のとき（別の環境）---');
reset();
let env2=makeEnv(Object.assign({},base,{ EBAY_GQL_REFRESH_TOKEN:'rt-NEW' }));
await seed(env2);
r=await call(env2,'GET','/ebay/gql/plan?item=7683');
const h3=r.body.hash;
reset(); createMode='ok';
r=await call(env2,'POST','/ebay/gql/validate',{ hash:h3.slice(0,12) });
ok(r.body.ok===true&&r.body.type==='CreateListingValidationSuccess'&&r.body.fees[0].type==='INSERTION'&&r.body.fees[0].value==='0.35'&&r.body.warnings[0].code==='LSTNG_X',
  'CreateListingValidationSuccess：手数料の見積もりと警告');

console.log('--- read（sellerListings）---');
reset();
r=await call(env,'GET','/ebay/gql/read?item=7683');
ok(r.body.ok===true&&r.body.found&&r.body.one.listing_id==='168935137683'&&r.body.one.status==='ACTIVE','★Trading で出した出品を sellerListings で読めた');
ok(r.body.same&&Object.values(r.body.same).every(Boolean),'GetItem と同じ値（英題・SKU・カテゴリ・売値・数量・写真・Item specifics・状態・ポリシー）');
const rq=gql.filter((g)=>/^query PjListing/.test(g.body.query));
ok(rq.length===1&&rq[0].body.variables.input.listings.length===1,'sellerListings は1件ずつ');
ok(!gql.some((g)=>/^mutation/.test(g.body.query)),'read ではミューテーションを送らない');
reset();
r=await call(env,'GET','/ebay/gql/last');
ok(r.body.ok&&r.body.validated&&r.body.validated.type==='CreateListingValidationError'&&r.body.read&&r.body.check,'前の回の結果');

console.log('--- 12/20：型の問い合わせに答えないとき・読めなかった回のやり直し（1回だけ）---');
{
  const d0=G.validateDoc(null);
  ok(/\.\.\. on StandardListingValidationRuleViolation \{ violationCode violationDescription inputPath additionalInformation \{ name value \} \}/.test(d0)&&/\.\.\. on StandardListingWarning \{ warningCode/.test(d0),'★型の問い合わせが通らなくても、資料の形で違反・警告の番号を読む');
  ok(G.guard(JSON.stringify({ query:d0, variables:{ input:{ options:{ operationMode:'VALIDATE' } } } }),true)==='validate','その書類も guard を通る（VALIDATE だけ）');
  const doneRow=await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.GQL_DONE).first();
  const d1=JSON.parse(doneRow.v);
  reset();
  let rr=await W.gqlValidate(env,hash2.slice(0,8),true);
  ok(rr.ok===false&&rr.error==='already'&&!gql.length,'番号を読めた回のあとは、retry でも送らない');
  d1.violations=[{ type:'StandardListingValidationRuleViolation', code:'', msg:'', path:[], info:[] }]; d1.types_ok=false;
  await env.DB.prepare(`UPDATE sync_state SET v=?2 WHERE k=?1`).bind(W.GQL_DONE,JSON.stringify(d1)).run();
  reset();
  rr=await W.gqlValidate(env,hash2.slice(0,8),false);
  ok(rr.error==='already'&&!gql.length,'retry と書かなければ送らない');
  reset();
  rr=await W.gqlValidate(env,'deadbeef',true);
  ok(rr.error==='already'&&!gql.length,'hash が違えば送らない');
  reset();
  rr=await W.gqlValidate(env,hash2.slice(0,8),true);
  const sent=gql.filter((g)=>/^mutation PjValidate/.test(g.body.query));
  ok(sent.length===1&&sent[0].body.variables.input.options.operationMode==='VALIDATE'&&rr.retry===true&&rr.first&&rr.violations[0].code==='LSTNG_ASPECT_REQUIRED','★読めなかった回のあとは、同じ plan で VALIDATE をもう1回だけ（番号が読める）');
  reset();
  rr=await W.gqlValidate(env,hash2.slice(0,8),true);
  ok(rr.error==='already'&&!gql.length,'★やり直しは1回だけ');
}

console.log('--- Actions の cat_find から ---');
reset();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','gql check|gql read 7683','2026-12-19T00:00:00Z')`).run();
const k=await W.jobCatFindKick(env);
const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='cat.find.last'`).first()).v);
ok(last.rows.length===2&&last.rows[0].q==='gql check'&&last.rows[0].ok&&last.rows[1].q==='gql read 7683'&&last.rows[1].ok,'「gql check」「gql read 下4桁」を15分ごとの回で');
{
  const D0=await import('../proxy-sync/d1-diag.mjs');
  const tx=D0.catFindText(JSON.stringify(last)).join('\n');
  ok(/now=ok/.test(last.rows[0].info)&&/EBAY_USER_REFRESH_TOKEN=ok/.test(last.rows[0].info)&&/同じ値=/.test(last.rows[0].info)&&/now=ok .*listing=ok/.test(tx),'★gql check は公開鍵なしでも、権限ごとの ok が Actions の出力に出る');
  ok(!/SECRET|rt-NEW|rt-OLD|https?:/.test(last.rows[0].info),'行に鍵の値・URL は入らない');
}
ok(!calls.some((c)=>/taxonomy/.test(c.url)),'カテゴリの検索には回さない');

console.log('--- 古いトークンが使えなくなっても同期を止めない（12/20）---');
{
  const envD=makeEnv(Object.assign({},base,{ EBAY_USER_REFRESH_TOKEN:'rt-DEAD', EBAY_GQL_REFRESH_TOKEN:'rt-NEW' }));
  reset();
  const run={ notes:[], errors:0, calls:0, bytes:0 };
  let tk='', err='';
  try{ tk=await W.ebayToken(envD, Object.assign({ src:'t', http:{} }, run)); }catch(e){ err=String(e.message); }
  const tc=calls.filter((c)=>/oauth2\/token/.test(c.url));
  ok(tk==='tok-NEW-SECRET'&&!err&&tc.length===2&&/refresh_token=rt-NEW/.test(tc[1].body)&&/sell\.inventory/.test(decodeURIComponent(tc[1].body)),'★EBAY_USER_REFRESH_TOKEN が invalid_grant なら EBAY_GQL_REFRESH_TOKEN（いまの2つの権限）で取る');
  const envE=makeEnv(Object.assign({},base,{ EBAY_USER_REFRESH_TOKEN:'rt-DEAD' }));
  reset(); err='';
  try{ await W.ebayToken(envE, { src:'t', notes:[], errors:0, calls:0, bytes:0, http:{} }); }catch(e){ err=String(e.message); }
  ok(/失効/.test(err)&&calls.filter((c)=>/oauth2\/token/.test(c.url)).length===1,'EBAY_GQL_REFRESH_TOKEN が無ければ、いままでどおり「失効」で止まる');
  const envF=makeEnv(Object.assign({},base,{ EBAY_USER_REFRESH_TOKEN:'rt-DEAD', EBAY_GQL_REFRESH_TOKEN:'rt-DEAD' }));
  reset(); err='';
  try{ await W.ebayToken(envF, { src:'t', notes:[], errors:0, calls:0, bytes:0, http:{} }); }catch(e){ err=String(e.message); }
  ok(/失効/.test(err)&&calls.filter((c)=>/oauth2\/token/.test(c.url)).length===1,'同じ値なら2回は聞かない');
}

console.log('--- tools/ebay-reconsent.ps1（PC で1回で済ませる手順）---');
{
  const fs=await import('node:fs');
  const raw=fs.readFileSync(new URL('../tools/ebay-reconsent.ps1',import.meta.url));
  ok(raw[0]===0xEF&&raw[1]===0xBB&&raw[2]===0xBF,'UTF-8（BOM 付き）＝Windows PowerShell 5.1 で日本語が化けない');
  const ps=raw.toString('utf8');
  const arr=/\$Scopes = @\(([\s\S]*?)\)/.exec(ps)[1].match(/'([^']+)'/g).map((x)=>x.slice(1,-1));
  ok(arr.join(' ')===G.CONSENT.map((c)=>c.s).join(' '),'★権限の並びが shared/ebaygql.js と同じ（URL も同じになる）');
  ok(/\$Optional = @\('sell\.analytics\.readonly'\)/.test(ps)&&/\[switch\]\$NoAnalytics/.test(ps),'-NoAnalytics で9つ版');
  ok(ps.indexOf("$RuName   = '"+G.RUNAME+"'")>=0,'RuName が同じ');
  ok(/Read-Host 'Cert ID[^']*' -AsSecureString/.test(ps)&&/Read-Host '戻った先の URL[^']*' -AsSecureString/.test(ps)&&/PJ_ACCESS_KEY[^']*' -AsSecureString/.test(ps),'★Cert ID・戻った URL・管理者キーは画面に出さない');
  ok(!/APP_ID:CERT_ID|Write-Host[^\n]*\$rt\b(?!\.Length)|Write-Host[^\n]*\$Cert|Write-Host[^\n]*\$code\b/.test(ps),'★refresh_token・Cert ID・code を画面に出さない');
  ok(/if \(\$res\['now'\] -ne 'ok'\)[\s\S]*?exit 1/.test(ps)&&ps.indexOf("$res['now'] -ne 'ok'")<ps.indexOf('wrangler secret put'),'★いまの2つの権限が取れたときだけ登録する');
  ok(ps.indexOf("'EBAY_GQL_REFRESH_TOKEN', 'EBAY_USER_REFRESH_TOKEN'")>0,'両方に登録する（GQL が先＝途中で止まっても同期は GQL で続く）');
  ok(/npx --yes wrangler whoami --json/.test(ps)&&/"loggedIn"\\s\*:\\s\*true/.test(ps)&&!/Write-Host[^\n]*\$who/.test(ps),'★ログインは whoami --json の loggedIn で見る（終了コードでは分からない・中身は出さない）');
  ok(/dry_run を外す・run_migrations を外す・deploy を外す/.test(ps)&&!/（dry_run を外す）で cat_find/.test(ps),'確かめだけの案内（デプロイ・マイグレーションを走らせない）');
  ok(/foreach \(\$h in 1, 3, 11, 14, 18, 20, 23\)/.test(ps),'出品の時間（1日7回・14:17 と 20:17 も）は登録しない');
  ok(!/npx (?!--yes )/.test(ps.replace(/^\s*#.*$/mg,'').replace(/'[^'\n]*'/g,"''"))&&(ps.match(/npx --yes wrangler/g)||[]).length===2,'★npx は --yes（whoami と secret put の両方）');
  const groups=/\$Groups = \[ordered\]@\{([\s\S]*?)\n\}/.exec(ps)[1];
  ok(G.SCOPE_GROUPS.filter((g)=>!g.opt).every((g)=>new RegExp('\\b'+g.k+'\\s+= @\\('+g.s.map((x)=>"'"+x.replace(/\./g,'\\.')+"'").join(', ')+'\\)').test(groups)),'確かめる組が gql check と同じ');
}

console.log('--- catalog preview（12/20：ユーザーのトークンでのカタログの下見・出品しない）---');
{
  const envP=makeEnv(Object.assign({},base,{ EBAY_USER_REFRESH_TOKEN:'rt-NEW', EBAY_GQL_REFRESH_TOKEN:'rt-NEW', LWA_CLIENT_ID:'l', LWA_CLIENT_SECRET:'s', SPAPI_REFRESH_TOKEN_FE:'r' }));
  await W.ensureSchema?.(envP).catch?.(()=>{});
  const xml=(j)=>'<Item><SKU>W-'+j+'</SKU><Title>T '+j+'</Title><ItemSpecifics><NameValueList><Name>Publisher</Name><Value>Listed Pub</Value></NameValueList></ItemSpecifics></Item>';
  let ok1=true;
  for(const [i,j] of [['1','4904810930822'],['2','4900000000017'],['3','4900000000024']]){
    try{ await envP.DB.prepare(`INSERT INTO direct_list (id,state,sku,item_id,title,price,qty,item_xml,made_at,at) VALUES (?1,'added',?2,?3,?4,10,1,?5,?6,?6)`).bind('p'+i,'W-'+j,'16893513'+i+'000','T '+j,xml(j),'2026-12-20T0'+i+':00:00Z').run(); }catch(e){ ok1=false; console.log('  insert',e.message); }
  }
  reset(); catMode='ng';
  const pr=await W.catPreview(envP,10);
  ok(ok1&&pr.ok&&pr.rows.length===3,'最近の W- の出品から JAN を取る（新しい順）');
  const by={}; for(const x of pr.rows) by[x.jan]=x;
  const a1=by['4904810930822'];
  ok(a1&&a1.listed.Publisher==='Listed Pub','出品したときの値も並べる');
  ok(a1.now.vals.Publisher==='TOMY'&&a1.now.src.Publisher==='browse'&&a1.now.need_scope===1,'★いまのやり方：カタログは invalid_scope → Browse の値');
  ok(a1.catalog.vals.Publisher==='Takara Tomy'&&a1.catalog.src.Publisher==='catalog'&&a1.catalog.vals['Release Year']==='2021'&&a1.catalog.cat.exact===true&&a1.catalog.cat.platform==='Nintendo Switch','★カタログあり：ユーザーのトークンでカタログの値・JAN がぴったり同じか・機種');
  ok(a1.diff.indexOf('Publisher')>=0&&a1.diff.indexOf('Genre')>=0,'違う項目を並べる');
  const a2=by['4900000000017'];
  ok(a2.catalog.cat&&a2.catalog.cat.exact===false,'★取り違えの見張り：選んだ品の JAN が引いた JAN と違えば exact=false');
  const a3=by['4900000000024'];
  ok(a3.catalog.vals.Publisher==='TOMY'&&a3.catalog.src.Publisher==='browse'&&!a3.catalog.cat,'★カタログがエラーなら、いまのやり方（Browse → Amazon）に戻る');
  const catCalls=calls.filter((c)=>/commerce\/catalog\/v1_beta\/product_summary/.test(c.url));
  ok(catCalls.some((c)=>/tok-NEW/.test(c.headers.authorization||'')),'カタログありはユーザーのトークンで呼ぶ');
  ok(pr.limits.user&&pr.limits.user.rates[0].limit===5000&&pr.limits.app.rates[0].limit===10000,'呼び出しの上限（アプリ・ユーザー）を読む');
  ok(!calls.some((c)=>/ws\/api\.dll|graphqlapi/.test(c.url)||(c.method!=='GET'&&!/oauth2\/token|auth\/o2\/token/.test(c.url))),'★出品・書き込みの呼び出しはしない（読むだけ）');
  const st=JSON.parse((await envP.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.CAT_PREVIEW).first()).v);
  ok(st.rows.length===3,'結果は catalog.preview に控える');
  await envP.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','catalog preview 3','2026-12-20T00:00:00Z') ON CONFLICT(k) DO UPDATE SET v=excluded.v`).run();
  await W.jobCatFindKick(envP);
  const lp=JSON.parse((await envP.DB.prepare(`SELECT v FROM sync_state WHERE k='cat.find.last'`).first()).v);
  reset();
  const pg=await W.catPreview(envP,10,true);
  ok(pg.ok&&pg.game===true&&pg.rows.length===0,'game だけ：カテゴリ 139973 の出品だけ（この試しの XML にはカテゴリが無いので0件）');
  ok(lp.rows[0].q==='catalog preview'&&lp.rows[0].ok&&/3件/.test(lp.rows[0].info)&&!/SECRET|Takara|TOMY/.test(JSON.stringify(lp.rows[0])),'Actions の cat_find から（行には件数だけ）');
}

console.log('--- catalog check（12/20：カタログが使えるようになったか）---');
const D=await import('../proxy-sync/d1-diag.mjs');
for(const m of ['ng','ok']){
  reset(); catMode=m;
  await env.DB.prepare(`DELETE FROM sync_state WHERE k='ebay:app_token' OR k LIKE 'ebay.app%'`).run().catch(()=>{});
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','catalog check','2026-12-20T00:00:00Z') ON CONFLICT(k) DO UPDATE SET v=excluded.v`).run();
  await W.jobCatFindKick(env);
  const l=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='cat.find.last'`).first()).v);
  const row=l.rows[0], txt=D.catFindText(JSON.stringify(l)).join('\n');
  const cc=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='catalog.check.last'`).first()).v);
  if(m==='ng'){
    ok(row.q==='catalog check'&&row.ok===false&&/app_token=ng 400 invalid_scope/.test(row.err)&&/browse=ok/.test(row.err)&&cc.ready===false,'★まだ使えない：アプリのトークンが invalid_scope（Browse は使える）');
    ok(!calls.some((c)=>/commerce\/catalog/.test(c.url)),'トークンが取れなければ照会しない');
  } else {
    ok(row.ok===true&&/app_token=ok search=200/.test(row.err)&&cc.ready===true&&/カタログが使えます/.test(txt),'★使える：トークン ok・照会 200');
  }
  ok(!/SECRET|https?:/.test(JSON.stringify(row))&&!/SECRET/.test(txt)&&!/SECRET/.test(JSON.stringify(cc)),'ログ・控えにトークン・商品名・URL を出さない');
  ok(!calls.some((c)=>/graphqlapi|ws\/api\.dll/.test(c.url)),'出品の API は呼ばない（読むだけ）');
}
ok(D.catFindKickSql('catalog check','2026-12-20T00:00:00Z')!=='','Actions の cat_find から印を置ける');

T.done();
