/* 画面：無在庫（MW）のソフトでない周辺機器にゲームのカテゴリ（139973）を付けない（8.210・カジの報告・12/10）

   MW の機種 NS2H（Switch 2 の周辺機器）で Amazon の分類が「ゲーム」の品（画面保護フィルム・ケーブル・充電グリップ・スティックカバー・
   スタンド・microSD・USB カメラ）に mwCatOf が 139973 を付け、ゲームとして書き出されていた。
   ・ソフトでない品は 139973 にせず、スマホで出品の自動のカテゴリ（POST /direct/catpick）で決める。決まらなければ空（不備・CSV に入れない）
   ・Brand は MW のメーカー、Type はそのカテゴリの eBay の候補から。分からなければ不備
   ・残っている行（ソフトでないのに 139973）も同じ決め方で直す（ボタン）。新しく登録したカテゴリを出す
   **eBay には何も出品しない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：MW の周辺機器のカテゴリ（8.210）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__pick=[]; window.__add=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  const CAT={
    '4900000000101':{ code:'171837', name:'Screen Protectors', path:'Video Games & Consoles > Video Game Accessories > Screen Protectors' },
    '4900000000102':{ code:'171814', name:'Cables & Adapters', path:'Video Games & Consoles > Video Game Accessories > Cables & Adapters' },
    '4900000000103':{ code:'171858', name:'Chargers & Charging Docks', path:'Video Games & Consoles > Video Game Accessories > Chargers & Charging Docks' },
    '4900000000104':{ code:'117042', name:'Controllers & Attachments', path:'Video Games & Consoles > Video Game Accessories > Controllers & Attachments' },
    '4900000000106':{ code:'171831', name:'Cases, Covers & Skins', path:'Video Games & Consoles > Video Game Accessories > Cases, Covers & Skins' },
    '4900000000107':{ code:'171831', name:'Cases, Covers & Skins', path:'Video Games & Consoles > Video Game Accessories > Cases, Covers & Skins' } };
  const VALS={ '171837':['Screen Protector','Skin'], '171814':['Cable','Adapter'], '171858':['Charging Grip','Charging Dock'],
    '117042':['Thumb Grip','Controller'], '171831':['Case','Cover'] };
  window.__cats=[];
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/catpick/.test(url)){ window.__pick.push(body);
      const c=CAT[body.jan];
      if(!c)return res({ ok:false, error:'none', key:'', detail:'同じ JAN の eBay の出品がありません・eBay の候補がありません' });
      return res({ ok:true, how:'gtin', key:'', cat:c, n:6, m:5, share:83, others:[] }); }
    if(/\/ebay\/cat\/add/.test(url)){ window.__add.push(body);
      window.__cats.push({ code:body.code, name:body.name, path:body.path, ja:'', need:['Brand','Type'], opt:['Compatible Platform'], vals:{ Type:VALS[body.code]||[] }, tpl:'261055', seed:false });
      return res({ ok:true }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  csvList.length=0; csvSaveList();
});
await p.evaluate(()=>ebCatPull(true));
/* MW の候補の行（mwListRow で出品リストの行にする）。 */
/* 社（sha）は MW の売主のコード（Brand には使わない・8.211）。メーカー名は MW の商品ページから読んだ名前（mwMakerSet）。 */
const mk=(jan,kishu,name,o)=>Object.assign({ jan, kishu, name, mw_name:name, sha:'N049', rank_cat:'ゲーム', rank_sub_cat:'' },o||{});
const ROWS=[
  mk('4900000000101','NS2H','Nintendo Switch 2用 液晶保護フィルム 高透明'),
  mk('4900000000102','NS2H','Switch 2 USB Type-C ケーブル 1.5m'),
  mk('4900000000103','NS2H','Joy-Con 2 充電グリップ'),
  mk('4900000000104','NS2H','Switch 2 アナログスティックカバー 4個入り'),
  mk('4900000000105','NS2H','microSD Express カード 256GB'),
  mk('4900000000106','NS2H','Switch 2 グッズ セット'),
  mk('4900000000107','NS2H','Nintendo Switch 2 キャリングケース'),
  mk('4900000000201','NS2','マリオカート ワールド'),
  mk('4900000000202','NS2H','ドンキーコング バナンザ',{ rank_sub_cat:'Nintendo Switch 2 ゲームソフト' }) ];

console.log('=== ① ソフトかどうかを見分ける ===');
{
  const t=await p.evaluate((ROWS)=>ROWS.map((r)=>({ jan:r.jan, s:mwSoftOf(r), c:mwCatOf(r) })),ROWS);
  console.log('   '+JSON.stringify(t.map((x)=>x.s+':'+x.c)));
  ok(t.slice(0,7).every((x)=>x.s==='acc'&&x.c===''),'★★★ソフトでない周辺機器（フィルム・ケーブル・充電グリップ・スティックカバー・microSD・グッズ・ケース）は 139973 にしない（空）');
  ok(t[7].s==='soft'&&t[7].c==='139973','★★★ソフトは 139973 のまま');
  ok(t[8].s==='soft'&&t[8].c==='139973','Amazon の小分類がソフトなら、機種が NS2H でもソフト');
}

console.log('=== ② 出品リストに入れる → 自動でカテゴリを決めて登録・Brand・Type ===');
{
  await p.evaluate((ROWS)=>{ ROWS.forEach((r)=>mwMakerSet(r.jan,'HORI')); ROWS.forEach((r,i)=>csvList.push(mwListRow(r,[{ url:'https://img.example/i/'+r.jan+'.jpg', w:1000, h:1000 }],i))); csvSaveList(); },ROWS);
  const pre=await p.evaluate(()=>csvList.map((r)=>({ cat:r.cat, iss:csvIssues(r).filter((x)=>/カテゴリ/.test(x)) })));
  ok(pre.slice(0,7).every((x)=>x.cat===''&&x.iss.length===1&&/カテゴリを確かめてください/.test(x.iss[0])),'★★決まるまではカテゴリが空・「カテゴリを確かめてください」の不備');
  await p.evaluate(()=>mwCatPickRun(null,$('csvMwCatNote')));
  const t=await p.evaluate(()=>csvList.map((r)=>({ jan:r.jan, cat:r.cat, brand:csvAspectVal(r,'Brand'), type:csvAspectVal(r,'Type'), iss:csvIssues(r).filter((x)=>/カテゴリ|必須/.test(x)), why:r.catPickWhy||'' })));
  console.log('   '+JSON.stringify(t.map((x)=>x.cat+'/'+x.type+'/'+x.brand)));
  const by={}; t.forEach((x)=>{ by[x.jan]=x; });
  ok(by['4900000000101'].cat==='171837'&&by['4900000000102'].cat==='171814'&&by['4900000000103'].cat==='171858'&&by['4900000000104'].cat==='117042',
    '★★★画面保護フィルム → 171837・ケーブル → 171814・充電グリップ → 171858・スティックカバー → 117042');
  ok(by['4900000000201'].cat==='139973'&&by['4900000000202'].cat==='139973','★★ソフトは 139973 のまま');
  const picked=await p.evaluate(()=>window.__pick.map((b)=>b.jan));
  ok(picked.indexOf('4900000000201')<0&&picked.indexOf('4900000000202')<0&&picked.length===7,'★ソフトは eBay で探さない（周辺機器の7件だけ）');
  ok(await p.evaluate(()=>window.__pick.every((b)=>JSON.stringify(b.cls)==='{}'&&b.q)),'Amazon の分類ごとの覚えた対応は使わない（品ごとに JAN で探す）');
  ok(by['4900000000101'].type==='Screen Protector'&&by['4900000000102'].type==='Cable'&&by['4900000000103'].type==='Charging Grip'&&by['4900000000104'].type==='Thumb Grip'&&by['4900000000107'].type==='Case',
    '★★★Type はそのカテゴリの eBay の候補から（Screen Protector・Cable・Charging Grip・Thumb Grip・Case）');
  ok(['4900000000101','4900000000102','4900000000103','4900000000104'].every((j)=>by[j].brand!==''&&by[j].iss.length===0),'★★★Brand が入り、カテゴリと必須の不備が無くなる');
  ok(/eBay の同じ商品の出品 6 件のうち 5 件/.test(by['4900000000101'].why),'決めた理由を行に控える');
  /* はじめから用意するカテゴリ（8.84）の自動の登録は数えない。 */
  const add=await p.evaluate(()=>window.__add.map((b)=>b.code).filter((c)=>['117042','171814','171831','171837','171858'].indexOf(c)>=0).sort().join());
  ok(add==='117042,171814,171831,171837,171858','★★未登録のカテゴリは登録する（同じカテゴリは1回）');
  const note=await p.evaluate(()=>$('csvMwCatNote').textContent);
  console.log('   '+note);
  ok(/決めた 6件/.test(note)&&/決められなかった 1件/.test(note)&&/新しく登録したカテゴリ：.*Screen Protectors（171837）/.test(note),'★★★新しく登録したカテゴリを画面に出す');
}

console.log('=== ③ 決まらない・Type が分からない行は不備で CSV に入れない ===');
{
  const t=await p.evaluate(()=>{ const sd=csvList.find((r)=>r.jan==='4900000000105'), gl=csvList.find((r)=>r.jan==='4900000000106');
    const sp=csvExportSplit(); const badJ=sp.bad.map((x)=>x.r.jan), rowJ=sp.rows.map((x)=>x.jan||((x.r||{}).jan));
    return { sd:{ cat:sd.cat, iss:csvIssues(sd) }, gl:{ cat:gl.cat, type:csvAspectVal(gl,'Type'), iss:csvIssues(gl) }, badJ, rowJ }; });
  console.log('   '+JSON.stringify({ sd:t.sd.iss, gl:t.gl.iss }));
  ok(t.sd.cat===''&&t.sd.iss.some((x)=>/カテゴリを確かめてください（自動で決められませんでした/.test(x)),'★★★決まらない行（microSD）は 139973 にせず「カテゴリを確かめてください」');
  ok(t.gl.cat==='171831'&&t.gl.type===''&&t.gl.iss.indexOf('必須の項目「Type」が空')>=0,'★★Type が候補から分からない行（グッズ セット）は空のまま不備（推測しない）');
  ok(t.badJ.indexOf('4900000000105')>=0&&t.badJ.indexOf('4900000000106')>=0,'★★★不備の行は CSV に入れない');
}

console.log('=== ④ 残っている行（ソフトでないのに 139973）をボタンで直す ===');
{
  await p.evaluate(()=>{
    const old=(jan,name,o)=>Object.assign({ id:'old'+jan, src:'mw', sku:'', jan, asin:'', titleJa:name, titleEn:'', cat:'139973', catFixed:true, condId:1000, condErr:false,
      descHtml:'', qty:1, cost:1000, specs:{ platform:'Nintendo Switch 2' }, dropship:true, buySource:'mw', mwKishu:'NS2H', mwMaker:'HORI', pics:[{ url:'https://img.example/x.jpg' }] },o||{});
    csvList.push(old('4900000000107','Switch 2 スタンド 角度調整'));
    csvList.push(old('4900000000101','Switch 2 液晶保護フィルム'));
    csvList.push(old('4900000000301','マリオパーティ ジャンボリー',{ mwKishu:'NS2' }));
    csvList.push(old('4900000000102','Switch 2 ケーブル',{ itemId:'256700001111' }));
    csvSaveList(); window.__pick=[]; });
  const n=await p.evaluate(()=>mwCatFixRows().map((r)=>r.id));
  ok(n.join()==='old4900000000107,old4900000000101','★★直す行：ソフトでないのに 139973 の行だけ（ソフト・出品済み・決められなかった行は入れない）');
  await p.evaluate(()=>$('csvMwCatFix').click());          // 出品CSVタブのボタン（閉じているので押す処理だけ）
  await p.waitForFunction(()=>!mwCatBusy&&window.__pick.length>=2,null,{ timeout:5000 });
  await p.waitForTimeout(100);
  const t=await p.evaluate(()=>['old4900000000107','old4900000000101','old4900000000301','old4900000000102'].map((id)=>{ const r=csvRowById(id); return r.cat; }));
  ok(t[0]==='171831'&&t[1]==='171837','★★★ボタンで、残っている行のカテゴリを直す');
  ok(t[2]==='139973'&&t[3]==='139973','ソフトと出品済みの行は変えない');
  ok(await p.evaluate(()=>mwCatFixRows().length===0),'直したら、もう直す行は無い（1回だけ）');
}
await T.done();
})();
