/* 画面：スマホで出品のカテゴリが決まらない品を、自動で決めて登録する（8.206・カジの依頼・12/10）

   仮面ライダーギーツ モンスターレイズバックル（Amazon の分類「おもちゃ ＞ ベルト・なりきりアイテム（SPINNING_TOY_TOP）」）は
   dpCatGuess で決まらず、「カテゴリを確かめてください」のまま前の品のゲーム（139973）が残っていた。
   ・決まらない品だけ pj-sync の POST /direct/catpick を呼ぶ → 未登録なら確かめずに /ebay/cat/add で登録 → 選択肢に足して選ぶ
   ・メモは赤でなく「eBay の同じ商品の出品 n 件のうち m 件のカテゴリ『道筋（ID）』にしました（自動で登録）」＋ほかの候補を1行
   ・同じ分類の2つ目は覚えた対応で決まる。手で選び直したら /direct/catmap/set で対応を直す。⚙で一覧を見て消せる
   ・決まらない・pj-sync に届かない（③）ときは、カテゴリを空の「（カテゴリを選んでください）」にして「作る」と出品を止める
   ・ゲーム・フィギュアなど今の決まりで決まる品は今までどおり（自動では探さない）
   **出品はしない**。pj-sync・英題の API への通信はすべて作り物（eBay は呼ばない）。 */
const { harness } = require('./lib');
const T = harness('画面：カテゴリが決まらない品を自動で決める（8.206）');
const ok = T.ok;
const BUCKLE='4549660888888', BUCKLE2='4549660777779', OTHER='4549660555551', GAME='4902370550467';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(({ BUCKLE, BUCKLE2, OTHER, GAME })=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__log=[]; window.__pick=[]; window.__add=[]; window.__set=[]; window.__del=[]; window.__map={}; window.__down=false; window.__cats=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const TOY={ group:'toy_display_on_website', groupName:'おもちゃ', browse:'ベルト・なりきりアイテム', ptype:'SPINNING_TOY_TOP' };
  const LOOK={
    [BUCKLE]:{ name:'仮面ライダーギーツ DXモンスターレイズバックル', cls:TOY },
    [BUCKLE2]:{ name:'仮面ライダーギーツ DXブーストレイズバックル', cls:Object.assign({},TOY) },
    [OTHER]:{ name:'なにかの雑貨', cls:{ groupName:'ホーム', browse:'置物', ptype:'HOME_DECOR' } },
    [GAME]:{ name:'アレサCOLLECTION - Switch', cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ソフト', ptype:'VIDEO_GAME' } } };
  const keyOf=(c)=>{ const pt=String(c.ptype||'').toUpperCase(), br=String(c.browse||''); return (pt||br)?(pt+'|'+br):''; };
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\//.test(url)&&window.__down)throw new TypeError('Failed to fetch');
    if(/\/direct\/look/.test(url)){ const j=new URL(url).searchParams.get('jan'); window.__log.push('look');
      const L=LOOK[j]; return res({ ok:true, jan:j, found:true, asin:'B0'+j.slice(-8), name:L.name, gram:300, rank:100, low:{ new:{ low:5000, n:1 } }, cls:L.cls }); }
    if(/\/direct\/catpick/.test(url)){ window.__pick.push(body); window.__log.push('catpick');
      const k=keyOf(body.cls||{}), hit=window.__map[k];
      if(hit)return res({ ok:true, how:'map', key:k, cat:hit, src:hit.src||'' });
      if(k!==keyOf(TOY))return res({ ok:false, error:'none', key:k, detail:'同じ JAN の eBay の出品がありません・eBay の候補がありません' });
      const cat={ code:'158666', name:'Other Anime Collectibles', path:'Collectibles > Animation Collectibles > Other Anime Collectibles' };
      window.__map[k]=Object.assign({ src:'gtin' },cat);
      return res({ ok:true, how:'gtin', key:k, cat, n:5, m:3, share:60,
        others:[{ code:'261068', name:'Action Figures', path:'Toys & Hobbies > Action Figures & Accessories > Action Figures', m:1 },{ code:'19026', name:'Costumes', path:'', m:1 }] }); }
    if(/\/direct\/catmap\/set/.test(url)){ window.__set.push(body); window.__map[body.key]={ code:body.code, name:body.name, path:body.path, src:'manual' }; return res({ ok:true, key:body.key }); }
    if(/\/direct\/catmap\/del/.test(url)){ window.__del.push(body); delete window.__map[body.key]; return res({ ok:true, key:body.key }); }
    if(/\/direct\/catmap/.test(url)){ const rows=Object.keys(window.__map).map((k)=>Object.assign({ key:k, at:'2026-12-10T01:00:00Z' },window.__map[k])); return res({ ok:true, n:rows.length, rows }); }
    if(/\/ebay\/cat\/add/.test(url)){ window.__add.push(body); if(!/^(117042|171821|171831|262324|261068|261055|139973)$/.test(body.code))window.__log.push('add');
      window.__cats.push({ code:body.code, name:body.name||'', path:body.path||'', ja:'', tpl:'261055', need:['Brand'], opt:[], at:new Date().toISOString() });
      return res({ ok:true }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/title\.example\/(figure-)?titles/.test(url)){ window.__log.push('title'); return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:'Kamen Rider Geats DX Raise Buckle', sources:['ebay'], candidates:[] })) }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
},{ BUCKLE, BUCKLE2, OTHER, GAME });
await p.waitForTimeout(150);
const look=async(j)=>{ await p.evaluate((j)=>dpLookGo(j),j); await p.waitForFunction((j)=>dp.jan===j&&dp.catNote&&dp.catNote.jan===j&&!dp.catNote.busy,j,{ timeout:5000 }); await p.waitForTimeout(150); };
const st=()=>p.evaluate(()=>({ cat:$('dpCat').value, opt:$('dpCat').options[$('dpCat').selectedIndex]?$('dpCat').options[$('dpCat').selectedIndex].textContent:'', note:$('dpCatNote').textContent, html:$('dpCatNote').innerHTML, red:$('dpCatNote').style.color }));

console.log('=== ① モンスターレイズバックル：自動で決めて登録して選ぶ ===');
{
  /* 前の品はゲーム（139973）だった。 */
  await p.evaluate(()=>{ $('dpCat').value='139973'; });
  await look(BUCKLE);
  const s=await st();
  console.log('   '+JSON.stringify({ cat:s.cat, opt:s.opt, note:s.note }));
  const pk=await p.evaluate(()=>window.__pick.slice());
  ok(pk.length===1&&pk[0].jan===BUCKLE&&pk[0].cls.ptype==='SPINNING_TOY_TOP'&&/モンスターレイズバックル/.test(pk[0].q),'★★決まらない品は pj-sync の /direct/catpick を呼ぶ（JAN・Amazon の分類・商品名）');
  /* はじめから用意するカテゴリ（8.84）の自動の登録は数えない。 */
  const add=await p.evaluate(()=>window.__add.filter((x)=>x.code==='158666'));
  ok(add.length===1&&add[0].code==='158666'&&add[0].path==='Collectibles > Animation Collectibles > Other Anime Collectibles','★★★未登録のカテゴリは確かめずに /ebay/cat/add で登録する（道筋も渡す）');
  ok(s.cat==='158666'&&/158666/.test(s.opt),'★★★登録したカテゴリを選択肢に足して選ぶ（ゲームの 139973 を残さない）');
  ok(s.note.indexOf('eBay の同じ商品の出品 5 件のうち 3 件のカテゴリ『Collectibles > Animation Collectibles > Other Anime Collectibles（158666）』にしました（自動で登録）')===0,'★★★メモ「eBay の同じ商品の出品 n 件のうち m 件のカテゴリ『道筋（ID）』にしました（自動で登録）」');
  ok(s.red===''&&!/⚠/.test(s.note),'★★メモはふつうの色（赤くしない）');
  ok(/ほかの候補：Toys & Hobbies > Action Figures & Accessories > Action Figures（261068） 1件／Costumes（19026） 1件/.test(s.note),'★ほかの候補を1行で');
  const lg=await p.evaluate(()=>window.__log.join(','));
  ok(/catpick,add.*title/.test(lg)&&lg.indexOf('title')>lg.indexOf('add'),'★カテゴリを決めてから英語タイトルを作る（'+lg+'）');
  ok(await p.evaluate(()=>typeof dpBuildRow()!=='string'||dpBuildRow()!=='カテゴリを選んでください'),'カテゴリが決まれば「作る」は止めない');
}

console.log('=== ② 同じ分類の2つ目は覚えた対応で決まる（登録し直さない） ===');
{
  await look(BUCKLE2);
  const s=await st();
  const pk=await p.evaluate(()=>window.__pick.slice(-1)[0]);
  ok(s.cat==='158666'&&/同じ Amazon の分類で前に決めたカテゴリ『Collectibles > Animation Collectibles > Other Anime Collectibles（158666）』にしました（eBay は呼んでいません）/.test(s.note),'★★★同じ分類の2つ目は覚えた対応で決まる（メモにそう出す）');
  ok(pk.jan===BUCKLE2&&(await p.evaluate(()=>window.__add.filter((x)=>x.code==='158666').length))===1,'★登録済みなので /ebay/cat/add は呼ばない');
}

console.log('=== ③ 手で選び直したら対応を直す ===');
{
  await p.evaluate(()=>{ $('dpCat').value='261068'; $('dpCat').dispatchEvent(new Event('change')); });
  await p.waitForFunction(()=>window.__set.length>0,null,{ timeout:3000 });
  await p.waitForTimeout(100);
  const st3=await p.evaluate(()=>({ set:window.__set.slice(), note:$('dpCatNote').textContent }));
  ok(st3.set.length===1&&st3.set[0].key==='SPINNING_TOY_TOP|ベルト・なりきりアイテム'&&st3.set[0].code==='261068','★★★手で選び直したら /direct/catmap/set でその分類の対応を直す');
  ok(/次から 261068 にします/.test(st3.note),'★直したことをメモに出す');
  await look(BUCKLE);
  const s=await st();
  ok(s.cat==='261068'&&/手で選び直した対応/.test(s.note),'★★次の同じ分類の品は手で直したカテゴリになる');
}

console.log('=== ④ ゲームは今までどおり（自動では探さない） ===');
{
  const n0=await p.evaluate(()=>window.__pick.length);
  await look(GAME);
  const s=await st();
  ok(s.cat==='139973'&&/ゲームソフト（139973）にしました/.test(s.note)&&(await p.evaluate(()=>window.__pick.length))===n0,'★★★ゲームは今の決まりで決める（/direct/catpick を呼ばない）');
  await p.evaluate(()=>{ $('dpCat').value='261055'; $('dpCat').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(150);
  ok((await p.evaluate(()=>window.__set.length))===1,'今の決まりで決まる品を手で直しても、分類の対応は控えない');
}

console.log('=== ⑤ 決まらない（③）：空のカテゴリで「作る」と出品を止める ===');
{
  await look(OTHER);
  const s=await st();
  ok(s.cat===''&&s.opt==='（カテゴリを選んでください）','★★★決まらなければカテゴリは空の「（カテゴリを選んでください）」（ゲームを残さない）');
  ok(/⚠/.test(s.note)&&/カテゴリを確かめてください/.test(s.note)&&/自動で探せませんでした/.test(s.note)&&s.red!=='','★⚠ と理由（赤）');
  await p.fill('#dpCost','1200');
  await p.evaluate(()=>dpMakeGo());
  ok(/カテゴリを選んでください/.test(await p.textContent('#dpMakeNote')),'★★★「英題・出品文・値段を作る」を止める');
  ok((await p.evaluate(()=>dpBuildRow()))==='カテゴリを選んでください','★★出品（出品待ちに入れる）も同じ理由で止める');
  await p.evaluate(()=>dpCatOpts(''));
  ok((await p.evaluate(()=>$('dpCat').value))==='','選択肢を作り直しても空のまま（139973 に戻さない）');
  /* 手で選べば、その分類の対応を控える。 */
  await p.evaluate(()=>{ $('dpCat').value='261068'; $('dpCat').dispatchEvent(new Event('change')); });
  await p.waitForFunction(()=>window.__set.length>1,null,{ timeout:3000 });
  ok((await p.evaluate(()=>window.__set.slice(-1)[0].key))==='HOME_DECOR|置物','決まらなかった品も、手で選んだら対応を控える');
}

console.log('=== ⑥ pj-sync に届かない：③と同じ（ゲームを残さない） ===');
{
  await look(GAME);
  ok((await p.evaluate(()=>$('dpCat').value))==='139973','（前の品はゲーム）');
  await p.evaluate(()=>{ window.__down=true; dp.catManualJan=''; dp.look=null; dp.jan=''; dp.lookedJan=''; });
  /* 引けないので、引けた後の分かれ道を直接通す（Amazon の分類はあるが pj-sync に届かない）。 */
  await p.evaluate((j)=>{ dp.jan=j; $('dpName').value='仮面ライダー なにか'; return dpCatAuto({ found:true, cls:{ ptype:'TOY_X', browse:'変身' } },j); },BUCKLE2);
  const s=await st();
  ok(s.cat===''&&/pj-sync に届きませんでした/.test(s.note),'★★★pj-sync に届かないときも空のカテゴリ（139973 を残さない）と理由');
  await p.evaluate(()=>{ window.__down=false; $('syncApi').value=''; });
  await p.evaluate((j)=>{ $('dpCat').value='139973'; return dpCatAuto({ found:true, cls:{ ptype:'TOY_X', browse:'変身' } },j); },BUCKLE2);
  const s2=await st();
  ok(s2.cat===''&&/URL とキーがありません/.test(s2.note),'⚙の pj-sync が空でも空のカテゴリ');
  await p.evaluate(()=>{ $('syncApi').value='https://sync.example'; });
}

console.log('=== ⑦ ⚙ 覚えた対応の一覧・消す ===');
{
  await p.evaluate(()=>{ $('dpCatMapLoad').click(); });
  await p.waitForFunction(()=>/件/.test($('dpCatMapList').textContent),null,{ timeout:3000 });
  const t=await p.evaluate(()=>({ txt:$('dpCatMapList').textContent, n:$('dpCatMapList').querySelectorAll('[data-dpcatmapdel]').length }));
  ok(t.n===2&&/ベルト・なりきりアイテム（SPINNING_TOY_TOP） → Toys/.test(t.txt)===false&&/ベルト・なりきりアイテム（SPINNING_TOY_TOP） → /.test(t.txt)&&/261068/.test(t.txt)&&/手で選び直した/.test(t.txt),'★★⚙に一覧（分類 → カテゴリ・決め方）');
  await p.evaluate(()=>{ document.querySelector('[data-dpcatmapdel="SPINNING_TOY_TOP|ベルト・なりきりアイテム"]').click(); });   // ⚙は閉じているので押す処理だけ
  await p.waitForFunction(()=>$('dpCatMapList').querySelectorAll('[data-dpcatmapdel]').length===1,null,{ timeout:3000 });
  ok((await p.evaluate(()=>window.__del.slice()))[0].key==='SPINNING_TOY_TOP|ベルト・なりきりアイテム','★★「消す」で /direct/catmap/del（一覧を読み直す）');
}
await T.done();
})();
