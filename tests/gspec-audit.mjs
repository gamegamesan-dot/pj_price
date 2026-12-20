/* 12/20 出品中のゲームの Item specifics の見回り（gspec audit・読むだけ）。
   **この試験は eBay を本当には呼ばない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
const T=harness('出品中のゲームの Item specifics の見回り（12/20）');
const ok=T.ok;
const { T:W }=await loadWorker('gspec-audit');

console.log('=== 決まり ===');
ok(W.gaRatingSys('M - Mature')==='esrb'&&W.gaRatingSys('E-Everyone')==='esrb'&&W.gaRatingSys('T-Teen')==='esrb','ESRB を見分ける');
ok(W.gaRatingSys('CERO A')==='cero'&&W.gaRatingSys('CERO D (17+)')==='cero'&&W.gaRatingSys('A')==='cero'&&W.gaRatingSys('CERO Z')==='cero','CERO を見分ける');
ok(W.gaRatingSys('PEGI 12')==='pegi'&&W.gaRatingSys('')==='','PEGI・空');
const it=(title,specs)=>({ title, specs });
const pm={ Publisher:'Nintendo', Genre:'Role Playing', 'Sub-Genre':'Bowling, Boxing', Rating:'M - Mature', 'Video Game Series':'Super Mario Bros.' };
const why=W.gaReasons(it('Nintendo Switch Paper Mario RPG The Thousand-Year Door Japan Import New',{}),pm);
ok(why.join()==='rating_us,sub_sport,sub_multi','★Paper Mario（1952）：Rating が CERO でない・Sub-Genre がスポーツの種目・複数（Series の Mario は英題にある）');
ok(W.gaReasons(it('PS5 God of War Ragnarok Japanese Ver.',{}),{ Genre:'Action & Adventure', 'Sub-Genre':'Action RPG', Rating:'CERO Z', 'Video Game Series':'God of War' }).length===0,'合っている品は引っかからない');
ok(W.gaReasons(it('Switch Mario Sports Superstars Japan',{}),{ Genre:'Sports', 'Sub-Genre':'Golf', Rating:'CERO A' }).length===0,'Genre がスポーツなら種目の Sub-Genre はよい');
ok(W.gaReasons(it('3DS Pokemon Alpha Sapphire Japanese Ver.',{}),{ 'Video Game Series':'Pokémon' }).length===0,'Series は字の飾り（é）を外して英題と比べる');
ok(W.gaReasons(it('PS4 Snow Bros. Wonderland Japanese Ver.',{}),{ 'Video Game Series':'Final Fantasy' }).join()==='series_title','Series の語が英題に無い');
ok(W.gaReasons(it('Xbox Halo US Version',{}),{ Rating:'M - Mature' }).length===0,'日本版でなければ ESRB はよい');
const sup=W.gaSupport({ Rating:'M - Mature', Genre:'Role Playing', Publisher:'Nintendo' },[{ Rating:'E - Everyone', Genre:'Role Playing', Publisher:'Nintendo' },{ Rating:'M - Mature', Genre:'Role Playing' },{ Rating:'E - Everyone', Genre:'RPG' }]);
ok(sup.Rating.conf==='weak'&&sup.Rating.sup===1&&sup.Rating.top==='E - Everyone'&&sup.Rating.topN===2,'★支持が1件だけ（ほかが多い）＝weak');
ok(sup.Genre.conf==='ok'&&sup.Publisher.conf==='weak'&&sup['Sub-Genre'].conf==='','2件以上かつ最多＝ok・出品に無い項目は数えない');
ok(W.gaSupport({ Rating:'CERO A' },[{ Rating:'E' }]).Rating.conf==='differs'&&W.gaSupport({ Rating:'CERO A' },[{}]).Rating.conf==='none','0件＝differs・誰も入れていない＝none');

console.log('=== 見回り（GetSellerList → 見本を Browse）===');
let calls=[];
const spec=(n,vs)=>'<NameValueList><Name>'+n+'</Name>'+vs.map((v)=>'<Value>'+v+'</Value>').join('')+'</NameValueList>';
const item=(id,sku,title,specs,ean,cat)=>'<Item><ItemID>'+id+'</ItemID><SKU>'+sku+'</SKU><Title>'+title+'</Title><PrimaryCategory><CategoryID>'+(cat||'139973')+'</CategoryID><CategoryName>Video Games</CategoryName></PrimaryCategory>'
  +'<ListingType>FixedPriceItem</ListingType><SellingStatus><ListingStatus>Active</ListingStatus></SellingStatus>'+(ean?'<ProductListingDetails><EAN>'+ean+'</EAN></ProductListingDetails>':'')+'<ItemSpecifics>'+specs+'</ItemSpecifics></Item>';
const page=(n,items,pages)=>'<?xml version="1.0"?><GetSellerListResponse><Ack>Success</Ack><PaginationResult><TotalNumberOfPages>'+pages+'</TotalNumberOfPages><TotalNumberOfEntries>3</TotalNumberOfEntries></PaginationResult>'
  +'<HasMoreItems>'+(n<pages)+'</HasMoreItems><ItemArray>'+items+'</ItemArray><PageNumber>'+n+'</PageNumber></GetSellerListResponse>';
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, method:o.method||'GET', headers:o.headers||{}, body:String(o.body||'') });
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok-SECRET', expires_in:7200 }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    if(call!=='GetSellerList')throw new Error('想定外の Trading: '+call);
    const n=Number(/<PageNumber>(\d+)</.exec(o.body)[1]);
    if(stripMode&&(/ProductListingDetails/.test(o.body)||(stripMode==='all'&&/<CategoryID>/.test(o.body)))){
      const real=await globalThis.fetch.raw(o.body,n); return new Response(real.replace(/<ItemSpecifics>[\s\S]*?<\/ItemSpecifics>/g,''),{ status:200 });
    }
    return new Response(globalThis.fetch.raw(o.body,n),{ status:200 });
  }
  return other(url);
};
let stripMode='';
globalThis.fetch.raw=(body,n)=>{
    if(n===1)return (page(1,item('1001','W-4902370551952','Nintendo Switch Paper Mario RPG Japan Import New',spec('Genre',['Role Playing'])+spec('Sub-Genre',['Bowling','Boxing'])+spec('Rating',['M - Mature'])+spec('Platform',['Nintendo Switch']),'')
      +item('1002','MW-ABC','PS5 God of War Ragnarok Japanese Ver.',spec('Genre',['Action & Adventure'])+spec('Rating',['CERO Z']),'4948872016476'),2));
    return (page(2,item('1003','D-B0X-N-1','Some Figure Japan',spec('Rating',['M - Mature']),'','261068'),2));
};
const other=(url)=>{
  if(/buy\/browse\/v1\/item_summary\/search/.test(url))return new Response(JSON.stringify({ itemSummaries:/gtin=4902370551952/.test(url)?[{ itemId:'v1|1001|0' },{ itemId:'v1|2001|0' },{ itemId:'v1|2002|0' }]:[{ itemId:'v1|2003|0' }] }),{ status:200 });
  if(/buy\/browse\/v1\/item\/v1%7C2001/.test(url))return new Response(JSON.stringify({ localizedAspects:[{ name:'Rating', value:'E - Everyone' },{ name:'Genre', value:'Role Playing' }] }),{ status:200 });
  if(/buy\/browse\/v1\/item\/v1%7C2002/.test(url))return new Response(JSON.stringify({ localizedAspects:[{ name:'Rating', value:'E - Everyone' },{ name:'Genre', value:'Role Playing' },{ name:'Sub-Genre', value:'Bowling, Boxing' }] }),{ status:200 });
  if(/buy\/browse\/v1\/item\/v1%7C1001/.test(url))throw new Error('自分の出品は開かない');
  if(/buy\/browse\/v1\/item\/v1/.test(url))return new Response(JSON.stringify({ localizedAspects:[] }),{ status:200 });
  throw new Error('想定外の通信: '+url);
};
const fetch0=globalThis.fetch;
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
const r=await W.gspecAudit(env,30);
ok(r.ok&&r.pages===2&&r.games===2,'★全ページを読み、ゲーム（139973）の出品だけ数える（'+r.games+'件）');
ok(r.flagged===1&&r.flags.rating_us===1&&r.flags.sub_sport===1&&r.flags.sub_multi===1&&r.prefix.W===1,'引っかかった数と理由・SKU の種類（W-）');
ok(r.rows[0].vals['Sub-Genre']==='Bowling, Boxing'&&r.rows[0].jan==='4902370551952','値が複数なら「, 」でつなぐ・JAN は SKU からも取る');
const sl=calls.filter((c)=>/ws\/api\.dll/.test(c.url));
ok(sl.length===2&&sl.every((c)=>/<CategoryID>139973<\/CategoryID>/.test(c.body)&&/<OutputSelector>ProductListingDetails<\/OutputSelector>/.test(c.body)),'GetSellerList はゲームのカテゴリだけ・EAN も読む');
ok(r.sample.n===2&&r.sample.rows[0].item_id==='1001'&&!r.sample.errs,'見本：引っかかった品を先に（自分の出品は開かない）');
const s1=r.sample.rows[0];
ok(s1.others===2&&s1.sup.Rating.conf==='differs'&&s1.sup.Rating.top==='E - Everyone'&&s1.sup['Sub-Genre'].conf==='weak'&&s1.sup.Genre.conf==='ok','★自分の出品は数えない・他の出品の支持（Rating は誰も M でない・Sub-Genre は1件だけ）');
ok(r.sample.stats.Rating.differs>=1,'項目ごとの集計');
ok(r.all_prefix.W===1&&r.all_prefix.other===1&&r.names.some((x)=>x[0]==='Platform'&&x[1]===1)&&r.names.some((x)=>x[0]==='Genre'&&x[1]===2),'★全体の SKU の種類と、項目の名前ごとの件数（名前と数だけ）');
ok(/SKU W 1・other 1/.test(W.gspecAuditInfo(r))&&/項目名 Genre 2/.test(W.gspecAuditInfo(r)),'Actions の行に SKU の種類と項目名の件数');
ok(!calls.some((c)=>(c.method!=='GET'&&!/oauth2\/token|ws\/api\.dll/.test(c.url))||/ReviseFixedPriceItem|ReviseItem|AddItem|graphqlapi/.test(c.url+JSON.stringify(c.headers)+c.body)),'★書き込みの呼び出しはしない（読むだけ）');
const st=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.GSPEC_AUDIT).first()).v);
ok(st.games===2&&st.rows.length===1,'結果は gspec.audit に控える');
const info=W.gspecAuditInfo(r);
ok(/出品中のゲーム 2件/.test(info)&&/CERO でない 1/.test(info)&&!/Paper|Mario|M - Mature|SECRET|1001|4902370551952/.test(info),'★Actions の行は件数だけ（英題・値・ID・JAN を出さない）');

ok(r.mode==='cat+ean'&&r.diag.length===1,'項目が読めれば、カテゴリ＋EAN の形のまま');
for(const [sm,want] of [['pld','cat'],['all','plain']]){
  stripMode=sm; calls=[];
  const r2=await W.gspecAudit(env,0);
  ok(r2.ok&&r2.mode===want&&r2.games===2&&r2.flagged===1&&r2.diag.length===(want==='cat'?2:3),'★1ページ目で項目が空なら絞り込みを外して読み直す（'+sm+' → '+want+'）');
}
stripMode='never';
globalThis.fetch.raw0=globalThis.fetch.raw;
{
  const keep=globalThis.fetch;
  globalThis.fetch=async(u,i)=>{ if(/ws\/api\.dll/.test(String(u))){ return new Response(keep.raw(String((i||{}).body||''),1).replace(/<ItemSpecifics>[\s\S]*?<\/ItemSpecifics>/g,''),{ status:200 }); } return keep(u,i); };
  globalThis.fetch.raw=keep.raw;
  const r3=await W.gspecAudit(env,0);
  ok(!r3.ok&&r3.error==='no_specifics'&&/項目が読めませんでした/.test(W.gspecAuditInfo(r3)),'どの形でも項目が読めなければ止めて、そう書く（0件と書かない）');
  globalThis.fetch=keep;
}
stripMode='';
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','gspec audit 5','2026-12-20T00:00:00Z') ON CONFLICT(k) DO UPDATE SET v=excluded.v`).run();
await W.jobCatFindKick(env);
const lp=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='cat.find.last'`).first()).v);
ok(lp.rows[0].q==='gspec audit'&&lp.rows[0].ok&&/引っかかった 1件/.test(lp.rows[0].info),'Actions の cat_find「gspec audit 5」から');
const D=await import('../proxy-sync/d1-diag.mjs');
ok(/引っかかった 1件/.test(D.catFindText(JSON.stringify(lp)).join('\n')),'d1-diag の出力に件数が出る');
T.done();
