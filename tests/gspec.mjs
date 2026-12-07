/* Worker：ゲームの Item specifics（Publisher・Genre・Release Year）を JAN から取る（8.193・カジの依頼）

   聖剣伝説2（JAN 4988601009973・PS4）で Publisher・Genre・Release Year が空のまま出品になっていた。
   pj-sync は JAN から次の順で取る（読むだけ）。前の段で取れなかった項目だけを次の段で埋める。
     1) eBay カタログ：product_summary/search で ePID → GET product/{epid} の aspects
     2) Browse：item_summary/search?gtin= の出品（3件まで）を getItem で開き localizedAspects（割れたら多い方）
     3) Amazon（SP-API・日本）：Publisher（publisher → manufacturer）と発売年。Genre は入れない
   Platform と Region Code は返さない（アプリの値のまま）。カタログが 401／403 ならスコープの名前を返す。
   **eBay にも Amazon にも書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：ゲームの Item specifics を JAN から（8.193）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('gspec');

const JAN='4988601009973', EPID='25034153061', ASIN='B0786QNSDK';
let calls=[], mode={};
const CAT_ASPECTS=[
  { localizedName:'Publisher', localizedValues:['Square Enix'] },
  { localizedName:'Genre', localizedValues:['Action RPG','Role Playing'] },
  { localizedName:'Release Year', localizedValues:['2018'] },
  { localizedName:'Platform', localizedValues:['Sony PlayStation 4'] },
  { localizedName:'Region Code', localizedValues:['NTSC-U/C (US/Canada)'] },
  { localizedName:'Rating', localizedValues:['CERO A (All Ages)'] },
  { localizedName:'Video Game Series', localizedValues:['Mana'] },
  { localizedName:'Game Name', localizedValues:['Secret of Mana'] } ];
const ITEMS={
  'v1|111|0':[{ name:'Publisher', value:'Square Enix' },{ name:'Genre', value:'Action RPG' },{ name:'Release Year', value:'2018' },{ name:'Platform', value:'Sony PlayStation 4' },{ name:'Region Code', value:'NTSC-J (Japan)' }],
  'v1|222|0':[{ name:'Publisher', value:'SQUARE ENIX' },{ name:'Genre', value:'Role Playing' },{ name:'Year of Release', value:'2018-02-15' },{ name:'Sub-Genre', value:'Action' }],
  'v1|333|0':[{ name:'Publisher', value:'Square Enix' },{ name:'Genre', value:'Action RPG' },{ name:'Release Year', value:'2019' }] };
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{}; calls.push({ url, method:o.method||'GET', body:String(o.body||'') });
  if(/api\.ebay\.com\/identity\/v1\/oauth2\/token/.test(url)){
    const cat=/commerce\.catalog\.readonly/.test(decodeURIComponent(String(o.body||'')));
    if(cat&&mode.catTok)return new Response('{"error":"invalid_scope"}',{ status:400 });
    return new Response(JSON.stringify({ access_token:cat?'tokcat':'tokbase', expires_in:7200 }),{ status:200 });
  }
  if(/commerce\/catalog\/v1_beta\/product_summary\/search\?/.test(url)){
    if(mode.catSearch)return new Response('{"errors":[{"errorId":1100}]}',{ status:mode.catSearch });
    if(mode.catNone)return new Response('{}',{ status:200 });
    return new Response(JSON.stringify({ productSummaries:[{ epid:EPID, title:'Secret of Mana PS4', gtins:[JAN] }] }),{ status:200 });
  }
  if(/commerce\/catalog\/v1_beta\/product\//.test(url)){
    if(mode.catProduct)return new Response('{"errors":[{"errorId":1100}]}',{ status:mode.catProduct });
    const asp=mode.catOnlyPub?CAT_ASPECTS.slice(0,1):CAT_ASPECTS;
    return new Response(JSON.stringify({ epid:EPID, title:'Secret of Mana', aspects:asp }),{ status:200 });
  }
  if(/buy\/browse\/v1\/item_summary\/search\?/.test(url)){
    if(mode.browseNone)return new Response(JSON.stringify({ total:0 }),{ status:200 });
    return new Response(JSON.stringify({ itemSummaries:Object.keys(ITEMS).concat(['v1|444|0']).map((id)=>({ itemId:id, title:'x', epid:EPID })) }),{ status:200 });
  }
  if(/buy\/browse\/v1\/item\//.test(url)){
    const id=decodeURIComponent(url.split('/item/')[1]);
    return new Response(JSON.stringify({ itemId:id, localizedAspects:(ITEMS[id]||[]).map((x)=>Object.assign({ type:'STRING' },x)) }),{ status:200 });
  }
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/catalog\/2022-04-01\/items\?/.test(url)){
    const q=new URL(url).searchParams;
    if(q.get('identifiersType')==='ASIN')
      return new Response(JSON.stringify({ items:[{ asin:ASIN,
        attributes:{ platform:[{ value:'PlayStation 4' }], manufacturer:[{ value:'スクウェア・エニックス' }], release_date:[{ value:'2018-02-15T00:00:01Z' }] },
        summaries:[{ itemName:'聖剣伝説2 SECRET of MANA - PS4', manufacturer:'スクウェア・エニックス', browseClassification:{ displayName:'ゲームソフト' },
          websiteDisplayGroup:'video_games_display_on_website' }] }] }),{ status:200 });
    if(/attributes/.test(q.get('includedData')||''))
      return new Response(JSON.stringify({ items:[{ asin:ASIN, attributes:{ manufacturer:[{ value:'スクウェア・エニックス' }], release_date:[{ value:'2018-02-15' }] },
        summaries:[{ manufacturer:'スクウェア・エニックス', releaseDate:'2018-02-15' }] }] }),{ status:200 });
    return new Response(JSON.stringify({ items:[{ asin:ASIN, identifiers:[{ identifiers:[{ identifierType:'EAN', identifier:JAN }] }],
      summaries:[{ itemName:'聖剣伝説2 SECRET of MANA - PS4' }], salesRanks:[] }] }),{ status:200 });
  }
  if(/itemOffers/.test(url))return new Response(JSON.stringify({ responses:[] }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{ status:204 });
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:true } }),new Date().toISOString()).run();
const post=async(body)=>(await asJson(await worker.fetch(new Request('https://x/catalog',
  { method:'POST', headers:{ 'X-PJ-Key':'k', 'content-type':'application/json' }, body:JSON.stringify(body) }),env,{ waitUntil(){} }))).body;
/* アプリのトークンは KV に控えるので、場面ごとに消す（スコープの有り無しを切り替えるため）。 */
const reset=async(m)=>{ mode=m||{}; calls=[]; for(const k of ['ebay:app:https://api.ebay.com/oauth/api_scope/commerce.catalog.readonly','ebay:app:https://api.ebay.com/oauth/api_scope'])await env.SYNC_CACHE.delete(k); };
const writes=()=>calls.filter((c)=>c.method!=='GET'&&!/oauth2\/token|o2\/token/.test(c.url));
const seen=(re)=>calls.filter((c)=>re.test(c.url));

console.log('=== ① カタログが使える：ePID の商品情報から ===');
{
  await reset();
  const d=await post({ gtins:[JAN], gspec_gtins:[JAN] });
  const g=d.gtins[JAN].gspec;
  console.log('   '+JSON.stringify(g.vals)+' '+JSON.stringify(g.src));
  ok(d.gtins[JAN].list.length===1&&d.gtins[JAN].list[0].epid===EPID,'照合の候補は今までどおり返す');
  ok(g.vals.Publisher==='Square Enix'&&g.vals.Genre==='Action RPG'&&g.vals['Release Year']==='2018','★★★JAN 4988601009973 → Publisher=Square Enix・Genre=Action RPG・Release Year=2018');
  ok(g.vals.Rating==='CERO A (All Ages)'&&g.vals['Video Game Series']==='Mana','あれば Rating・Video Game Series も');
  ok(!('Platform' in g.vals)&&!('Region Code' in g.vals)&&!('Game Name' in g.vals),'★Platform と Region Code は返さない（アプリの値を上書きしない）');
  ok(['Publisher','Genre','Release Year'].every((k)=>g.src[k]==='catalog')&&g.epid===EPID,'取った先は eBay カタログ（ePID も返す）');
  const pr=seen(/commerce\/catalog\/v1_beta\/product\//);
  ok(pr.length===1&&pr[0].method==='GET'&&new RegExp('/product/'+EPID+'$').test(pr[0].url),'★ePID が取れたら GET product/{epid} を1回');
  ok(!seen(/buy\/browse/).length&&!seen(/identifiersType=EAN/).length,'カタログで3項目そろえば Browse も Amazon も呼ばない');
  ok(!g.need_scope&&!d.need_scope,'スコープの不足は無い');
  ok(!writes().length,'★読むだけ（トークンのほかに GET 以外の呼び出しが無い）');
}

console.log('=== ② カタログのスコープが無い：Browse の出品を getItem で開く ===');
{
  await reset({ catTok:true });
  const d=await post({ gtins:[JAN], gspec_gtins:[JAN] });
  const g=d.gtins[JAN].gspec;
  console.log('   '+JSON.stringify(g.vals)+' '+JSON.stringify(g.steps));
  ok(d.gtins[JAN].from==='browse','照合は今までどおり Browse に切り替わる');
  const gi=seen(/buy\/browse\/v1\/item\//);
  ok(gi.length===3&&gi.every((c)=>c.method==='GET'&&/\/item\/v1%7C\d+%7C0$/.test(c.url)),'★見つけた出品を3件まで getItem で開く（番号は v1|…|0 を URL の形にして）');
  ok(g.vals.Publisher==='Square Enix','Publisher：大文字小文字が違っても同じ値に数え、多い方（先の出品の書き方）');
  ok(g.vals.Genre==='Action RPG','★★Genre：出品で値が割れたら多い方（Action RPG 2件・Role Playing 1件）');
  ok(g.vals['Release Year']==='2018','★Release Year：2018-02-15 も 2018 に数え、多い方（2018 2件・2019 1件）');
  ok(g.vals['Sub-Genre']==='Action','あれば Sub-Genre も');
  ok(!('Platform' in g.vals)&&!('Region Code' in g.vals),'Platform・Region Code は返さない');
  ok(['Publisher','Genre','Release Year'].every((k)=>g.src[k]==='browse'),'取った先は eBay の出品');
  ok(g.need_scope===W.EBAY_CAT_SCOPE&&d.need_scope===W.EBAY_CAT_SCOPE,'★★カタログが使えないときは必要なスコープの名前を返す（'+W.EBAY_CAT_SCOPE+'）');
  ok(!seen(/identifiersType=EAN/).length,'Browse で3項目そろえば Amazon は呼ばない');
  ok(!writes().length,'読むだけ');
}

console.log('=== ③ カタログの商品情報が 403 ===');
{
  await reset({ catProduct:403 });
  const d=await post({ gtins:[JAN], gspec_gtins:[JAN] });
  const g=d.gtins[JAN].gspec;
  ok(g.need_scope===W.EBAY_CAT_SCOPE,'★product が 403 → スコープの名前を返す');
  ok(g.steps.some((x)=>x.step==='catalog_product'&&x.status===403),'段ごとの返事に 403 が残る');
  ok(g.vals.Genre==='Action RPG'&&g.src.Genre==='browse','Browse の出品で埋める');
}

console.log('=== ④ カタログには Publisher だけ・残りは Browse ===');
{
  await reset({ catOnlyPub:true });
  const d=await post({ gtins:[JAN], gspec_gtins:[JAN] });
  const g=d.gtins[JAN].gspec;
  ok(g.src.Publisher==='catalog'&&g.src.Genre==='browse'&&g.src['Release Year']==='browse','★前の段で取れなかった項目だけ次の段で埋める（項目ごとに取った先）');
}

console.log('=== ⑤ eBay で取れない：Amazon（SP-API）の Publisher と発売年 ===');
{
  await reset({ catNone:true, browseNone:true });
  const d=await post({ gtins:[JAN], gspec_gtins:[JAN] });
  const g=d.gtins[JAN].gspec;
  console.log('   '+JSON.stringify(g.vals)+' '+JSON.stringify(g.src));
  ok(g.vals.Publisher==='スクウェア・エニックス'&&g.vals['Release Year']==='2018','★★Amazon から Publisher（manufacturer）と発売年（2018-02-15 → 2018）');
  ok(!g.vals.Genre,'★Genre は Amazon からは入れない（空のまま）');
  ok(g.src.Publisher==='amazon'&&g.src['Release Year']==='amazon','取った先は Amazon');
  const am=seen(/catalog\/2022-04-01\/items\?/);
  ok(am.length===1&&am[0].method==='GET'&&/identifiersType=EAN/.test(am[0].url)&&/includedData=attributes%2Csummaries/.test(am[0].url),'Amazon は JAN で1回だけ引く（読むだけ）');
}

console.log('=== ⑥ ゲームでない行（gspec_gtins に無い）は今までどおり ===');
{
  await reset();
  const d=await post({ gtins:[JAN] });
  ok(d.gtins[JAN].list.length===1&&!d.gtins[JAN].gspec,'Item specifics を頼まなければ返さない');
  ok(!seen(/commerce\/catalog\/v1_beta\/product\//).length&&!seen(/buy\/browse/).length,'★product も Browse も呼ばない（呼び出しの数は今までどおり）');
}

console.log('=== ⑦ スマホで出品の「引く」（/direct/look）でも返す ===');
{
  await reset();
  const r=(await asJson(await worker.fetch(new Request('https://x/direct/look?jan='+JAN,{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
  ok(r.ok&&r.found&&r.gspec&&r.gspec.vals.Publisher==='Square Enix'&&r.gspec.vals.Genre==='Action RPG'&&r.gspec.vals['Release Year']==='2018','★★「引く」の返りに gspec（Publisher・Genre・Release Year）');
  ok(r.cls&&r.cls.publisher==='スクウェア・エニックス'&&r.cls.release_year==='2018','Amazon の Publisher と発売年は、機種の手がかりと同じ1回の呼び出しから（cls）');
  await reset({ catNone:true, browseNone:true });
  const r2=(await asJson(await worker.fetch(new Request('https://x/direct/look?jan='+JAN,{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
  ok(r2.gspec.vals.Publisher==='スクウェア・エニックス'&&r2.gspec.src.Publisher==='amazon'&&!r2.gspec.vals.Genre,'eBay で取れなければ Amazon の値（Genre は空）');
  ok(!seen(/includedData=attributes%2Csummaries$/).length&&r2.gspec.steps.some((x)=>x.step==='amazon'&&x.skip==='have'),'★Amazon をもう1回は引かない（引いたときの値を使う）');
}

console.log('=== ⑧ 値のそろえ方・読むだけの見張り ===');
{
  ok(W.gspecVal('Release Year','2018-02-15T00:00:01Z')==='2018'&&W.gspecVal('Release Year','Feb 2018')==='2018'&&W.gspecVal('Release Year','abc')===''&&W.gspecVal('Release Year','123456')==='','Release Year は4桁の年だけ');
  ok(W.gspecKeyOf('Sub-Genre')==='Sub-Genre'&&W.gspecKeyOf('Year of Release')==='Release Year'&&W.gspecKeyOf('Platform')===''&&W.gspecKeyOf('Region Code')==='','項目名のゆれ（Platform・Region Code は拾わない）');
  ok(W.gspecVal('Publisher','x'.repeat(80)).length===65,'65文字まで');
  const v=W.gspecVote([{ Genre:'A' },{ Genre:'B' },{ Genre:'B' },{}]);
  ok(v.Genre==='B','多い方');
  ok(W.gspecVote([{ Genre:'A' },{ Genre:'B' }]).Genre==='A','同じ数なら先の出品');
  ok(W.gspecVote([{ Publisher:'square Enix' },{ Publisher:'Square Enix' },{ Publisher:'Capcom' }]).Publisher==='Square Enix','★8.194 書き方が割れたら大文字で始まる語が多いほう（本番で square Enix を選んでいた）');
  ok(W.gspecVote([{ Publisher:'SQUARE ENIX' },{ Publisher:'Square Enix' },{ Publisher:'Square Enix' }]).Publisher==='Square Enix','書き方はいちばん多いもの');
  let thrown='';
  try{ W.assertReadOnly('https://api.ebay.com/buy/browse/v1/item/v1%7C123%7C0','GET',{},false); }catch(e){ thrown=e.message; }
  ok(!thrown,'getItem（GET）は通る');
  thrown='';
  try{ W.assertReadOnly('https://api.ebay.com/buy/browse/v1/item/v1%7C123%7C0','POST',{},false); }catch(e){ thrown=e.message; }
  ok(/blocked_by_readonly_guard/.test(thrown),'★getItem の形でも GET 以外は止める');
  thrown='';
  try{ W.assertReadOnly('https://api.ebay.com/buy/browse/v1/item/get_items_by_item_group?x=1','GET',{},false); }catch(e){ thrown=e.message; }
  ok(/blocked_by_readonly_guard/.test(thrown),'v1|…|… の形でない item は通さない');
}

console.log('=== ⑨ Actions の確かめ（cat_find に「jan 4988601009973」）===');
{
  await reset({ catTok:true });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3)`).bind(W.CAT_FIND_KICK,'jan '+JAN,new Date().toISOString()).run();
  const out=await W.jobCatFindKick(env);
  const row=out.rows[0];
  ok(row&&row.q==='jan …9973'&&!JSON.stringify(out).includes(JAN),'★JAN は下4桁だけ控える');
  ok(row.gspec&&row.gspec.need_scope===W.EBAY_CAT_SCOPE&&row.gspec.vals.Genre==='Action RPG','スコープの不足と取れた値を控える');
  const { catFindText }=await import('../proxy-sync/d1-diag.mjs');
  const lines=catFindText(JSON.stringify(out)).join('\n');
  console.log(lines.split('\n').map((x)=>'   | '+x).join('\n'));
  ok(/必要なスコープ：api\.ebay\.com\/oauth\/api_scope\/commerce\.catalog\.readonly/.test(lines)&&/Genre：Action RPG（browse）/.test(lines),'ログにスコープの名前（https:// を外して）と取れた値・取った先');
  ok(!/Mana/.test(lines)&&!lines.includes(JAN),'Video Game Series の値と JAN の全桁はログに出さない');
}

T.done();
