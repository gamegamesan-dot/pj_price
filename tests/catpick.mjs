/* Worker：スマホで出品のカテゴリが決まらない品を、自動で決める（8.206・カジの依頼・12/10）

   仮面ライダーギーツ モンスターレイズバックル（Amazon の分類「おもちゃ ＞ ベルト・なりきりアイテム（SPINNING_TOY_TOP）」）は
   画面の決まり（dpCatGuess）でカテゴリが決まらず、前の品のゲームのカテゴリが残っていた。画面は決まらない品だけ POST /direct/catpick を呼ぶ。
     0) 覚えた対応（Amazon の分類 → eBay カテゴリ）があれば eBay を呼ばずにそれ（how 'map'）
     1) 同じ JAN の eBay の出品（Browse item_summary/search?gtin=）でいちばん多い葉のカテゴリ（件数と割合）
     2) getCategorySuggestions の1位（1 が 3件未満・1位が半分未満のときの比べ合わせ、1 が無いときはこれ）
     3) どちらも取れなければ ok:false（error 'none'）
   決めたら分類ごとに控える。GET /direct/catmap で一覧、/direct/catmap/set で手で直す、/direct/catmap/del で消す。
   **eBay には書き込まない**（通信はすべて作り物・読むだけ）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：カテゴリが決まらない品を自動で決める（8.206）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('catpick');

const JAN='4549660888888';
const CLS={ group:'toy_display_on_website', groupName:'おもちゃ', browse:'ベルト・なりきりアイテム', ptype:'SPINNING_TOY_TOP' };
let calls=[], mode={};
const item=(id,name)=>({ itemId:'v1|'+Math.random()+'|0', title:'x', leafCategoryIds:[id], categories:[{ categoryId:id, categoryName:name },{ categoryId:'1', categoryName:'Collectibles' }] });
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{}; calls.push({ url, method:o.method||'GET' });
  if(/identity\/v1\/oauth2\/token/.test(url)){
    if(mode.tokNg)return new Response('no',{ status:401 });
    return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  }
  if(/buy\/browse\/v1\/item_summary\/search\?/.test(url)){
    if(mode.browseNg)return new Response('{"errors":[]}',{ status:500 });
    if(mode.browseNone)return new Response(JSON.stringify({ total:0 }),{ status:200 });
    const a=mode.few?[item('261068','Action Figures')]
      :mode.split?[item('158666','Other Anime Collectibles'),item('158666','Other Anime Collectibles'),item('261068','Action Figures'),item('261068','Action Figures'),item('2624','Other Toys')]
      :[item('158666','Other Anime Collectibles'),item('158666','Other Anime Collectibles'),item('158666','Other Anime Collectibles'),item('261068','Action Figures'),item('19026','Costumes')];
    return new Response(JSON.stringify({ total:a.length, itemSummaries:a }),{ status:200 });
  }
  if(/get_category_suggestions/.test(url)){
    if(mode.suggNg)return new Response('ng',{ status:500 });
    return new Response(JSON.stringify({ categorySuggestions:[
      { category:{ categoryId:'261068', categoryName:'Action Figures' }, categoryTreeNodeAncestors:[{ categoryName:'Action Figures & Accessories' },{ categoryName:'Toys & Hobbies' }] },
      { category:{ categoryId:'158666', categoryName:'Other Anime Collectibles' }, categoryTreeNodeAncestors:[{ categoryName:'Animation Collectibles' },{ categoryName:'Collectibles' }] },
      { category:{ categoryId:'2624', categoryName:'Other Toys' }, categoryTreeNodeAncestors:[{ categoryName:'Toys & Hobbies' }] }] }),{ status:200 });
  }
  if(/discord/.test(url))return new Response(null,{ status:204 });
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec' });
const req=async(path,body)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:{ 'X-PJ-Key':'k', 'content-type':'application/json' }, body:JSON.stringify(body) }:{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
const reset=async(m)=>{ mode=m||{}; calls=[]; await env.SYNC_CACHE.delete('ebay:app:https://api.ebay.com/oauth/api_scope'); };
const ebay=()=>calls.filter((c)=>/api\.ebay\.com/.test(c.url)&&!/oauth2\/token/.test(c.url));
const writes=()=>calls.filter((c)=>c.method!=='GET'&&!/oauth2\/token|discord/.test(c.url));
const clear=async()=>{ await env.DB.prepare(`DELETE FROM sync_state WHERE k=?1`).bind(W.DIRECT_CATMAP).run(); };

console.log('=== ① 同じ JAN の eBay の出品にいちばん多いカテゴリ（3件以上・半分以上） ===');
{
  await reset(); await clear();
  const r=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'仮面ライダーギーツ DXモンスターレイズバックル' });
  console.log('   '+JSON.stringify({ how:r.how, cat:r.cat, n:r.n, m:r.m, share:r.share, others:r.others }));
  ok(r.ok===true&&r.how==='gtin'&&r.cat.code==='158666','★★★同じ商品の出品 5 件のうち 3 件のカテゴリ（Other Anime Collectibles）にする');
  ok(r.n===5&&r.m===3&&r.share===60,'★件数と割合を返す（5件中3件・60%）');
  ok(r.cat.path==='Collectibles > Animation Collectibles > Other Anime Collectibles','道筋は候補の祖先から');
  ok(r.others.map((x)=>x.code).join()==='261068,19026,2624','ほかの候補（出品の2位から・候補の残り）を3つまで');
  ok(r.key==='SPINNING_TOY_TOP|ベルト・なりきりアイテム','分類の鍵（商品タイプ｜ブラウズの分類）');
  const u=ebay().find((c)=>/item_summary\/search/.test(c.url))||{};
  ok(/gtin=4549660888888/.test(u.url)&&/limit=50/.test(u.url),'Browse は gtin= で 50件まで');
  ok(writes().length===0,'★★eBay には書き込まない（GET だけ）');
}

console.log('=== ② 出品が少ない・割れているときは候補の1位と比べる ===');
{
  await reset({ split:true }); await clear();
  const r=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x' });
  ok(r.ok&&r.how==='gtin_weak'&&r.cat.code==='158666'&&r.n===5&&r.m===2,'★割れていて候補の1位と違う：出品の1位のまま（how gtin_weak）');
  await reset({ few:true }); await clear();
  const r2=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x' });
  ok(r2.ok&&r2.how==='both'&&r2.cat.code==='261068'&&r2.n===1,'★★出品が1件で候補の1位と同じ：それ（how both）');
  await reset({ browseNone:true }); await clear();
  const r3=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'Kamen Rider Geats Monster Raise Buckle' });
  ok(r3.ok&&r3.how==='sugg'&&r3.cat.code==='261068'&&r3.cat.path==='Toys & Hobbies > Action Figures & Accessories > Action Figures','★★★出品が無ければ候補の1位（Action Figures 261068）');
  ok(!r3.n&&r3.others.map((x)=>x.code).join()==='158666,2624','ほかの候補は候補の2位から');
}

console.log('=== ③ どちらも取れない（eBay に届かない） ===');
{
  await reset({ browseNg:true, suggNg:true }); await clear();
  const r=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x' });
  ok(r.ok===false&&r.error==='none'&&!r.cat&&/eBay の検索が 500/.test(r.detail),'★★★取れなければ ok:false（none）と理由');
  const m=await req('/direct/catmap');
  ok(m.ok&&m.n===0,'決まらなかったら控えない');
  await reset({ tokNg:true }); await clear();
  const r2=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'' });
  ok(r2.ok===false&&r2.error==='none'&&/トークン/.test(r2.detail)&&/英題・商品名がありません/.test(r2.detail),'トークンが取れない・言葉が無いときも none');
}

console.log('=== ④ 覚えた対応：同じ分類の2つ目は eBay を呼ばずに決まる ===');
{
  await reset(); await clear();
  await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x' });
  await reset();
  const r=await req('/direct/catpick',{ jan:'4549660777779', cls:Object.assign({},CLS,{ groupName:'別の名前' }), q:'別の品' });
  ok(r.ok&&r.how==='map'&&r.cat.code==='158666'&&r.src==='gtin','★★★同じ分類の2つ目は覚えた対応で決まる');
  ok(ebay().length===0&&calls.length===0,'★★★eBay を呼ばない（トークンも取らない）');
  const r2=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x', fresh:true });
  ok(r2.how==='gtin'&&ebay().length>=1,'fresh なら覚えた対応を使わずに探し直す');
  await reset();
  const r3=await req('/direct/catpick',{ jan:JAN, cls:{ browse:'ベルト・なりきりアイテム', ptype:'OTHER' }, q:'x' });
  ok(r3.how!=='map','分類が違えば覚えた対応は使わない');
}

console.log('=== ⑤ 一覧・手で直す・消す ===');
{
  await reset(); await clear();
  await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x' });
  const key=W.directCatKey(CLS);
  const s=await req('/direct/catmap/set',{ key:key, code:'261068', name:'Action Figures', path:'Toys & Hobbies > Action Figures & Accessories > Action Figures' });
  ok(s.ok&&s.key===key,'★★手で選び直した対応を控える');
  await reset();
  const r=await req('/direct/catpick',{ jan:'4549660666661', cls:CLS, q:'x' });
  ok(r.how==='map'&&r.cat.code==='261068'&&r.src==='manual'&&ebay().length===0,'★★★手で直した対応で次から決まる（eBay は呼ばない）');
  await new Promise((ok)=>setTimeout(ok,5));     // 時刻（ミリ秒）をずらす
  const s2=await req('/direct/catmap/set',{ cls:{ ptype:'TOY_FIGURE', browse:'変身グッズ' }, code:'19026', name:'Costumes' });
  ok(s2.ok&&s2.key==='TOY_FIGURE|変身グッズ','分類（cls）からも鍵を作れる');
  const bad=await req('/direct/catmap/set',{ key:key, code:'abc' });
  ok(bad.ok===false&&bad.error==='bad_code','番号でないカテゴリは控えない');
  const l=await req('/direct/catmap');
  ok(l.ok&&l.n===2&&l.rows[0].key==='TOY_FIGURE|変身グッズ'&&l.rows.some((x)=>x.key===key&&x.code==='261068'&&x.src==='manual'),'★★一覧（新しい順・カテゴリ・決め方）');
  const d=await req('/direct/catmap/del',{ key:key });
  ok(d.ok,'★★消せる');
  const l2=await req('/direct/catmap');
  ok(l2.n===1&&!l2.rows.some((x)=>x.key===key),'消した対応は一覧から無くなる');
  const d2=await req('/direct/catmap/del',{ key:key });
  ok(d2.ok===false&&d2.error==='not_found','無い対応は not_found');
  await reset();
  const r2=await req('/direct/catpick',{ jan:JAN, cls:CLS, q:'x' });
  ok(r2.how==='gtin'&&ebay().length>=1,'消したら次は eBay で探し直す');
}

console.log('=== ⑥ 多くなりすぎたら古い順に捨てる・管理者だけ ===');
{
  await clear();
  const m={};
  for(let i=0;i<W.DIRECT_CATMAP_MAX+5;i++)m['P'+i+'|b']={ code:'261068', at:new Date(Date.UTC(2026,0,1,0,0,i)).toISOString() };
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3)`).bind(W.DIRECT_CATMAP,JSON.stringify(m),new Date().toISOString()).run();
  await req('/direct/catmap/set',{ key:'NEW|x', code:'2624' });
  const l=await req('/direct/catmap');
  ok(l.n===W.DIRECT_CATMAP_MAX&&!l.rows.some((x)=>x.key==='P0|b')&&l.rows.some((x)=>x.key==='NEW|x'),'★上限（300件）を超えたら古い順に捨てる');
  const env2=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', PJ_ACCESS_KEY:'k', PJ_MEMBER_KEY:'mk' });
  const res=await worker.fetch(new Request('https://x/direct/catmap',{ headers:{ 'X-PJ-Key':'mk' } }),env2,{ waitUntil(){} });
  ok(res.status!==200||(await res.clone().json().catch(()=>({}))).ok!==true,'管理者のキーでないと使えない');
}
await T.done();
