/* 画面：スマホで出品でフィギュアに本のカテゴリを付けない（8.217・カジの報告）

   起きていたこと：ドラゴンクエスト クリスタルモンスターズ ギャラリー メタルドラキー（箱入りのフィギュア・B0G1LLD3LH）が、
   自動のカテゴリ（/direct/catpick）で本のカテゴリになり、Item specifics の必須に Author・Book Title が出た。
   ・名前に「フィギュア」が無いフィギュアの商品ライン（クリスタルモンスターズなど）は、Amazon の分類を見る前にフィギュア
   ・自動で決まったカテゴリが本で、品の名前・英題に本の言葉が無いとき：フィギュアと分かればフィギュアのカテゴリに直す
     （覚えた対応もフィギュアに直す。Amazon の分類が本の分類なら直さない）・分からなければ空にして ⚠
   ・本の品（ガイドブックなど）は本のカテゴリのまま
   ・選んであるカテゴリが本で品と合わないときは ⚠ と「フィギュアのカテゴリにする」→ カテゴリを直して、そのカテゴリの必須で Item specifics を取り直す
   ・無在庫（MW）の周辺機器のカテゴリも本にしない
   **出品はしない**。通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：フィギュアに本のカテゴリを付けない（8.217）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__pick=[]; window.__map=[]; window.__figs=[]; window.__add=[];
  window.__pickRes={ ok:true, how:'sugg', key:'ABIS_BOOK|本', cat:{ code:'261186', name:'Books', path:'Books & Magazines > Books' }, others:[], sugg:[] };
  window.__cats=[
    { code:'261055', name:'Anime & Manga Figures', path:'Collectibles > Animation Art & Merchandise > Animation Merchandise > Figures', ja:'', tpl:'261055', need:['Type','Character','Franchise'], opt:[], at:'2026-12-01T00:00:00Z' },
    { code:'261186', name:'Books', path:'Books & Magazines > Books', ja:'', tpl:'261055', need:['Author','Book Title','Language'], opt:[], at:'2026-12-13T00:00:00Z' } ];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body&&typeof o.body==='string'?JSON.parse(o.body):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/ebay\/cat\/add/.test(url)){ window.__add.push(body); return res({ ok:true }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/\/direct\/catpick/.test(url)){ window.__pick.push(body); return res(window.__pickRes); }
    if(/\/direct\/catmap\/set/.test(url)){ window.__map.push(body); return res({ ok:true, key:body.key }); }
    if(/\/direct\/look/.test(url))return res(window.__look);
    if(/title\.example\/figure-titles/.test(url)){ window.__figs.push(body);
      return res({ results:(body.items||[]).map((x)=>({ status:'ok', sources:['amazon_jp'], candidates:[],
        fields:{ brand:'Square Enix', series:'Dragon Quest', series_short:'Dragon Quest', chara:'Metal Drakky', chara_short:'Metal Drakky', chara_alias:'', item_name:'', variant:'', line:'Crystal Monsters', scale:'', origin:'China', item_type:'figure',
          aspects:Object.fromEntries((x.need_aspects||[]).map((k)=>[k,{ Type:'Figure', Character:'Metal Drakky', Franchise:'Dragon Quest', Author:'Square Enix', 'Book Title':'Dragon Quest', Language:'Japanese' }[k]||'x'])) } })) }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
});
await p.waitForTimeout(150);
await p.evaluate(()=>ebCatPull(true));
await p.waitForTimeout(150);
const JAN1='4988601009973', JAN2='4902370550467', JAN3='4549660000014';
const look=(jan,name,cls)=>p.evaluate(({ jan, name, cls })=>{ window.__look={ ok:true, jan, found:true, asin:'B0G1LLD3LH', name, gram:200, rank:900, low:{}, cls, plat_texts:[] }; dpReset(); dpLookGo(jan); },{ jan, name, cls });
const st=()=>p.evaluate(()=>({ cat:$('dpCat').value, note:$('dpCatNote').textContent, btn:!!$('dpBookFix'), pick:window.__pick.length, map:window.__map.slice(), figs:window.__figs.length }));
const BOOKCLS={ group:'book_display_on_website', groupName:'本', browse:'本', ptype:'ABIS_BOOK' };

console.log('=== ① 名前に「フィギュア」が無いフィギュアの商品ライン → フィギュア（Amazon の分類が本でも）===');
{
  await look(JAN1,'スクウェア・エニックス ドラゴンクエスト クリスタルモンスターズ ギャラリー メタルドラキー',BOOKCLS);
  await p.waitForTimeout(400);
  const t=await st();
  console.log('   '+JSON.stringify({ cat:t.cat, note:t.note.slice(0,80) }));
  ok(t.cat==='261055'&&t.pick===0,'★★★クリスタルモンスターズはフィギュア（261055）・eBay にカテゴリを聞かない');
  ok(!/⚠/.test(t.note),'⚠ は出ない');
}

console.log('=== ② 自動で本のカテゴリになった・フィギュアと分からない品 → 空にして ⚠ ===');
{
  await p.evaluate(()=>{ window.__pick=[]; window.__map=[]; });
  await look(JAN2,'スクエニ メタルドラキー 置物',BOOKCLS);
  await p.waitForTimeout(400);
  const t=await st();
  console.log('   '+JSON.stringify({ cat:t.cat, note:t.note.slice(0,120) }));
  ok(t.pick===1&&t.cat==='','★★★本のカテゴリ（261186）にしない（空にする）');
  ok(/⚠/.test(t.note)&&/本のカテゴリ/.test(t.note)&&/カテゴリを確認してください/.test(t.note),'★★★「⚠ … カテゴリを確認してください」');
  ok(t.map.length===0,'Amazon の分類が本（ABIS_BOOK）なので、覚えた対応は直さない');
}

console.log('=== ③ 自動で本のカテゴリになった・英題からフィギュアと分かる品 → フィギュアに直す ===');
{
  await p.evaluate(()=>{ window.__pick=[]; window.__map=[];
    window.__pickRes={ ok:true, how:'gtin', key:'TOY_OTHER|おもちゃ', n:3, m:2, cat:{ code:'261186', name:'Books', path:'' }, others:[], sugg:[] }; });
  await p.evaluate(({ JAN3 })=>{
    dpReset(); dp.jan=JAN3; dp.look={ ok:true, found:true, asin:'B0G1LLD3LH', name:'スクエニ メタルドラキー', cls:{ group:'toy', groupName:'おもちゃ', browse:'おもちゃ', ptype:'TOY_OTHER' } };
    $('dpName').value='スクエニ メタルドラキー'; $('dpTen').value='Square Enix Dragon Quest Metal Drakky Figure Japan Import';
    dp.title={ text:$('dpTen').value, srcText:'', status:'ok', manual:false, specs:{}, jan:JAN3 };
    return dpCatAuto(dp.look,JAN3);
  },{ JAN3 });
  await p.waitForTimeout(300);
  const t=await st();
  console.log('   '+JSON.stringify({ cat:t.cat, note:t.note.slice(0,120), map:t.map }));
  ok(t.cat==='261055','★★★本のカテゴリ（261186）→ フィギュア（261055）に直す');
  ok(/本のカテゴリ/.test(t.note)&&/フィギュア（261055）にしました/.test(t.note)&&/確認してください/.test(t.note),'★★どこから直したかと「確認してください」');
  ok(t.map.length===1&&t.map[0].key==='TOY_OTHER|おもちゃ'&&t.map[0].code==='261055','★★覚えた対応（おもちゃ → 本）もフィギュアに直す（次から本にならない）');
}

console.log('=== ④ 本の品は本のカテゴリのまま ===');
{
  await p.evaluate(()=>{ window.__pick=[]; window.__map=[];
    window.__pickRes={ ok:true, how:'sugg', key:'ABIS_BOOK|本', cat:{ code:'261186', name:'Books', path:'Books & Magazines > Books' }, others:[], sugg:[] }; });
  await look('4900000000009','ドラゴンクエストXI 公式ガイドブック',BOOKCLS);
  await p.waitForTimeout(400);
  const t=await st();
  ok(t.cat==='261186'&&!/⚠/.test(t.note),'★★★ガイドブック（本の言葉がある）は本のカテゴリのまま・⚠ なし');
}

console.log('=== ⑤ 選んであるカテゴリが本（前に作った品）→ ⚠ とボタン → フィギュアにして Item specifics を取り直す ===');
{
  await p.evaluate(()=>{
    dpReset(); dp.jan='4988601009973';
    dp.look={ ok:true, found:true, asin:'B0G1LLD3LH', name:'スクウェア・エニックス ドラゴンクエスト クリスタルモンスターズ ギャラリー メタルドラキー', gram:200, cls:{ ptype:'ABIS_BOOK', browse:'本', groupName:'本' } };
    $('dpName').value=dp.look.name; $('dpCost').value='2000'; $('dpQty').value='1';
    $('dpTen').value='Square Enix Dragon Quest Metal Drakky Crystal Monsters Prize Figure Japan Import';
    dp.title={ text:$('dpTen').value, srcText:'', status:'ok', manual:false, specs:{}, jan:dp.jan };
    dpCatOpts('261186'); $('dpCat').value='261186';
    const r=dpBuildRow(); r.specs.aspects={ Author:'Stephen King', 'Book Title':"'salem's Lot" }; r.specs.aspCat='261186'; csvSaveList();
    dp.catNote=null; dpCatNoteShow();
    window.__figs=[];
  });
  const t0=await st();
  console.log('   '+JSON.stringify({ note:t0.note.slice(0,90), btn:t0.btn }));
  ok(/⚠/.test(t0.note)&&/本のカテゴリ（261186）/.test(t0.note)&&/確認してください/.test(t0.note)&&t0.btn,'★★★本のカテゴリを選んであれば ⚠ と「フィギュアのカテゴリにする」');
  await p.click('#dpBookFix');
  await p.waitForTimeout(500);
  const t=await p.evaluate(()=>{ const r=dpRow(); const o=dpCols(r);
    return { cat:r.cat, sel:$('dpCat').value, need:Object.keys(o).filter((k)=>/^\*C:/.test(k)), spec:Object.keys(o).filter((k)=>/^C:/.test(k)).length,
      type:o['*C:Type']||o['C:Type'], auth:o['*C:Author']||o['C:Author']||'', btitle:o['*C:Book Title']||o['C:Book Title']||'', title:r.titleEn, note:$('dpCatNote').textContent, mk:$('dpMakeNote').textContent }; });
  console.log('   '+JSON.stringify(t));
  ok(t.cat==='261055'&&t.sel==='261055','★★★カテゴリをフィギュア（261055）に直す');
  ok(t.type==='Figure'&&!t.auth&&!t.btitle&&t.need.indexOf('*C:Author')<0&&t.need.indexOf('*C:Book Title')<0,'★★★Item specifics はフィギュアの項目で作り直す（Type＝Figure・Author・Book Title は出さない）');
  ok(/作り直しました/.test(t.mk),'★★行を作り直す（「英題・出品文・値段を作る」を押したのと同じ）');
  ok(/Metal Drakky/.test(t.title)&&t.title.length<=80,'英題はそのまま（フィギュアの英題）');
  ok(!/⚠/.test(t.note),'直したら ⚠ は消える');
}

console.log('=== ⑤b 登録したフィギュアのカテゴリなら、そのカテゴリの必須で Item specifics を取り直す ===');
{
  await p.evaluate(()=>{
    window.__cats.push({ code:'158666', name:'Other Anime Collectibles', path:'Collectibles > Animation Art & Merchandise > Other', ja:'', tpl:'261055', need:['Type','Character','Franchise'], opt:[], at:'2026-12-01T00:00:00Z' });
    return ebCatPull(true);
  });
  await p.waitForTimeout(150);
  await p.evaluate(()=>{ dpCatOpts('261186'); $('dpCat').value='261186'; const r=dpBuildRow(); r.specs.aspCat='261186'; csvSaveList(); window.__figs=[]; dpCatOpts('158666'); $('dpCat').value='158666'; $('dpCat').dispatchEvent(new Event('change')); dpMakeGo(); });
  await p.waitForTimeout(500);
  const t=await p.evaluate(()=>{ const r=dpRow(); return { cat:r.cat, aspCat:r.specs.aspCat, needs:window.__figs.map((b)=>b.items[0].need_aspects), asp:r.specs.aspects, mk:$('dpMakeNote').textContent }; });
  console.log('   '+JSON.stringify(t));
  ok(t.cat==='158666'&&t.aspCat==='158666'&&t.needs.some((n)=>JSON.stringify(n)===JSON.stringify(['Type','Character','Franchise'])),'★★★カテゴリを変えたら、そのカテゴリの必須（Type・Character・Franchise）で取り直す');
  ok(t.asp.Character==='Metal Drakky'&&/取り直しました/.test(t.mk),'★★取り直した値が入る・そう出す');
  ok(!('Author' in t.asp)&&!('Book Title' in t.asp),'★前のカテゴリ（本）で取った Author・Book Title は残さない');
}

console.log('=== ⑥ 本のカテゴリの見分け・無在庫（MW）の周辺機器 ===');
{
  const t=await p.evaluate(()=>({ a:catIsBook('261186'), b:catIsBook('261055'), c:catIsBook('99999',{ name:'Fiction', path:'Books & Magazines > Books > Fiction' }),
    d:catIsBook('99998',{ name:'Other', path:'', need:['Book Title'] }), e:catIsBook('99997',{ name:'Bookends', path:'Home > Bookends' }) }));
  ok(t.a&&!t.b&&t.c&&t.d&&!t.e,'★★本のカテゴリ：道筋・名前の Books か、必須に Book Title（Bookends は本ではない）');
  await p.evaluate(()=>{ window.__pickRes={ ok:true, how:'sugg', cat:{ code:'261186', name:'Books', path:'Books & Magazines > Books' }, others:[],
    sugg:[{ code:'261186', name:'Books', path:'Books & Magazines > Books' },{ code:'139973', name:'Video Games', path:'Video Games' },{ code:'117042', name:'Controllers & Attachments', path:'Video Games & Consoles > Video Game Accessories > Controllers & Attachments' }] }; });
  const m=await p.evaluate(()=>{ const r={ id:'mwx', src:'mw', jan:'4900000000015', titleEn:'Nintendo Switch Joy-Con Grip', titleJa:'ジョイコン グリップ', cat:'', specs:{} };
    return mwCatPickRun([r],null).then(()=>({ cat:r.cat, why:r.catPickWhy })); });
  console.log('   '+JSON.stringify(m));
  ok(m.cat==='117042'&&/本/.test(m.why),'★★無在庫の周辺機器：本のカテゴリなら eBay の候補のうち本・ソフト以外のいちばん上');
}

T.done();
})();
