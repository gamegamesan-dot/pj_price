/* 画面：MW の行の Brand に社のコード（N049 など）を入れない・139973 を返されたら候補から・手で直した行にも Brand／Type（8.211・カジの報告・12/11）

   8.210 で Brand の最後の手に r.mwSha（在庫CSVの「社」）を使っていたが、これは MW の売主のコード（N049・M200・MC02・Co114 など）。
   ・Brand に使うのは ⚙「メーカーごとの原産国」の英語の名前・MW の商品ページのメーカー名だけ。英字と数字だけの記号は入れない（分からなければ空＝不備）
   ・行に入っている記号の Brand は読み込んだときに空に戻す。書き出しの前にも Brand・英題・出品文の記号を確かめて不備にする
   ・/direct/catpick が 139973 を返したら、eBay の候補のうち 139973 以外のいちばん上
   ・手でカテゴリを直した周辺機器（カテゴリは入っているが Brand・Type が空）にも Brand・Type を入れる
   **eBay には何も出品しない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：MW の Brand に社のコードを入れない（8.211）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__pick=[]; window.__add=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.__cats=[
    { code:'171837', name:'Screen Protectors', path:'Video Game Accessories > Screen Protectors', ja:'', need:['Brand','Type'], opt:[], vals:{ Type:['Screen Protector'] }, tpl:'261055' },
    { code:'171814', name:'Cables & Adapters', path:'Video Game Accessories > Cables & Adapters', ja:'', need:['Brand','Type'], opt:[], vals:{ Type:['Cable','Adapter'] }, tpl:'261055' },
    { code:'171858', name:'Chargers & Charging Docks', path:'Video Game Accessories > Chargers & Charging Docks', ja:'', need:['Brand','Type'], opt:[], vals:{ Type:['Charging Dock','Charging Grip'] }, tpl:'261055' } ];
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/catpick/.test(url)){ window.__pick.push(body);
      if(body.jan==='4900000000401')   // 車内ホルダースタンド：eBay の出品は 139973 が多い・候補の1位は 139973、2位が Mounts & Stands
        return res({ ok:true, how:'gtin', key:'', cat:{ code:'139973', name:'Video Games', path:'' }, n:4, m:3,
          sugg:[{ code:'139973', name:'Video Games', path:'Video Games & Consoles > Video Games' },{ code:'182179', name:'Mounts & Stands', path:'Video Games & Consoles > Video Game Accessories > Mounts & Stands' }], others:[] });
      if(body.jan==='4900000000402')   // 候補にも 139973 しか無い
        return res({ ok:true, how:'gtin', key:'', cat:{ code:'139973', name:'Video Games', path:'' }, n:2, m:2, sugg:[{ code:'139973', name:'Video Games', path:'' }], others:[] });
      return res({ ok:false, error:'none' }); }
    if(/\/ebay\/cat\/add/.test(url)){ window.__add.push(body);
      window.__cats.push({ code:body.code, name:body.name, path:body.path, ja:'', need:['Brand','Type'], opt:[], vals:{ Type:['Stand','Mount'] }, tpl:'261055' });
      return res({ ok:true }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  csvList.length=0; csvSaveList();
});
await p.evaluate(()=>ebCatPull(true));
const row=(id,o)=>Object.assign({ id, src:'mw', sku:'', jan:'', asin:'', titleJa:'', titleEn:'', cat:'', catFixed:true, condId:1000, condErr:false,
  descHtml:'<p>x</p>', qty:1, cost:1000, specs:{ platform:'Nintendo Switch 2' }, dropship:true, buySource:'mw', mwKishu:'NS2H', mwMaker:'', mwSha:'N049',
  pics:[{ url:'https://img.example/x.jpg' }] },o||{});

console.log('=== ① Brand に社のコードを使わない ===');
{
  const t=await p.evaluate((rowS)=>{ const row=eval(rowS);
    const a=row('a',{ jan:'4900000000501', titleJa:'Switch 2 液晶保護フィルム', cat:'171837' });
    mwAccSpecFill(a);
    /* ⚙の表に英語の名前があればそれ（メーカー名で引く）。 */
    $('csvMakerOrigin').value='ホリ,Japan,HORI';
    const b=row('b',{ jan:'4900000000502', titleJa:'Switch 2 USB ケーブル', cat:'171814', mwMaker:'ホリ', mwSha:'M200' });
    mwAccSpecFill(b);
    const c=row('c',{ jan:'4900000000503', titleJa:'Switch 2 充電グリップ', cat:'171858', mwMaker:'Co114' });   // メーカー名の欄に記号
    mwAccSpecFill(c);
    return { a:{ brand:a.specs.brand, asp:csvAspectVal(a,'Brand'), type:csvAspectVal(a,'Type'), iss:csvIssues(a) },
      b:{ brand:b.specs.brand, asp:csvAspectVal(b,'Brand') }, c:{ brand:c.specs.brand, asp:csvAspectVal(c,'Brand') } }; },row.toString());
  console.log('   '+JSON.stringify(t));
  ok(t.a.brand===''&&t.a.asp===''&&t.a.iss.indexOf('必須の項目「Brand」が空')>=0,'★★★社が「N049」でメーカー名が無い行は、Brand が空（不備）');
  ok(t.a.type==='Screen Protector','Type は今までどおり入る');
  ok(t.b.brand==='HORI'&&t.b.asp==='HORI','★★⚙の表に英語の名前があればそれが入る（社の M200 は使わない）');
  ok(t.c.brand===''&&t.c.asp==='','★★英字と数字だけの記号は、どこから来ても Brand に入れない');
}

console.log('=== ② 行に入っている記号の Brand は、読み込んだときに空に戻す・CSV に入れない ===');
{
  const t=await p.evaluate((rowS)=>{ const row=eval(rowS);
    $('csvMakerOrigin').value='';
    const d=row('d',{ jan:'4900000000601', titleJa:'横置きドックスタンド', titleEn:'Nintendo Switch 2 Dock Stand', cat:'171858' });
    d.specs.brand='N049'; d.specs.aspects={ Brand:'N049', Type:'Charging Dock' };
    const e=row('e',{ jan:'4900000000602', titleJa:'USB カメラ', titleEn:'Switch 2 USB Camera N049 Japan', cat:'171814' });
    e.specs.brand='HORI'; e.specs.aspects={ Brand:'HORI', Type:'Cable' };
    const f=row('f',{ jan:'4900000000603', titleJa:'microSD', titleEn:'microSD Express 256GB', cat:'171814', descHtml:'<p>Brand: <b>M200</b></p>', mwSha:'M200' });
    f.specs.brand='HORI'; f.specs.aspects={ Brand:'HORI', Type:'Cable' };
    const g=row('g',{ jan:'4900000000604', titleJa:'出品済み', cat:'171814', itemId:'256700002222' });
    g.specs.brand='N049';
    csvList.push(d,e,f,g); csvSaveList();
    const before={ d:csvIssues(d).filter((x)=>/MW のコード/.test(x)) };
    const n=mwSpecFixRun();
    const sp=csvExportSplit(); const bad=sp.bad.map((x)=>x.r.id);
    return { before, n, d:{ brand:d.specs.brand, asp:d.specs.aspects.Brand, iss:csvIssues(d) }, e:csvIssues(e).filter((x)=>/MW のコード/.test(x)),
      f:csvIssues(f).filter((x)=>/MW のコード/.test(x)), g:g.specs.brand, gi:csvIssues(g).filter((x)=>/MW のコード/.test(x)).length, bad }; },row.toString());
  console.log('   '+JSON.stringify(t));
  ok(t.before.d.length===1&&/Brand に MW のコード/.test(t.before.d[0]),'★★書き出しの前の確かめ：Brand の記号は不備');
  ok(t.d.brand===''&&t.d.asp===''&&t.d.iss.indexOf('必須の項目「Brand」が空')>=0,'★★★記号の Brand は読み込みで空に戻る（不備で CSV に入らない）');
  ok(t.e.length===1&&/英題に MW のコード/.test(t.e[0]),'★★英題に行の社のコードがあれば不備');
  ok(t.f.length===1&&/出品文に MW のコード/.test(t.f[0]),'★★出品文に行の社のコードがあれば不備');
  ok(t.bad.indexOf('d')>=0&&t.bad.indexOf('e')>=0&&t.bad.indexOf('f')>=0,'★★★記号のある行は CSV に入れない');
  ok(t.g==='N049'&&t.gi===0,'出品済みの行は触らない（不備にもしない）');
}

console.log('=== ③ catpick が 139973 を返したら、候補の 139973 以外のいちばん上 ===');
{
  await p.evaluate((rowS)=>{ const row=eval(rowS);
    csvList.length=0;
    csvList.push(row('h',{ jan:'4900000000401', titleJa:'車内ホルダースタンド', cat:'139973', mwMaker:'サイバーガジェット' }));
    csvList.push(row('i',{ jan:'4900000000402', titleJa:'Switch 2 スタンド ミニ', cat:'139973' }));
    csvSaveList(); },row.toString());
  await p.evaluate(()=>mwCatPickRun(null,$('csvMwCatNote')));
  const t=await p.evaluate(()=>({ h:{ cat:csvRowById('h').cat, why:csvRowById('h').catPickWhy, type:csvAspectVal(csvRowById('h'),'Type'), brand:csvAspectVal(csvRowById('h'),'Brand') },
    i:{ cat:csvRowById('i').cat, iss:csvIssues(csvRowById('i')).filter((x)=>/カテゴリ/.test(x)) }, add:window.__add.map((b)=>b.code), note:$('csvMwCatNote').textContent }));
  console.log('   '+JSON.stringify(t));
  ok(t.h.cat==='182179'&&/ゲームソフト以外のいちばん上『.*Mounts & Stands（182179）』/.test(t.h.why),'★★★catpick が 139973 を返した周辺機器は、候補の 139973 以外のいちばん上（182179 Mounts & Stands）');
  ok(t.add.indexOf('182179')>=0&&/新しく登録したカテゴリ：.*182179/.test(t.note),'★未登録なら登録して、登録したカテゴリを出す');
  ok(t.h.type==='Stand'&&t.h.brand==='サイバーガジェット','Type・Brand（MW のメーカー名）も入る');
  ok(t.i.cat===''&&t.i.iss.length===1,'★候補にも 139973 しか無ければ今までどおり不備');
}

console.log('=== ④ 手でカテゴリを直した周辺機器にも Brand・Type ===');
{
  const t=await p.evaluate((rowS)=>{ const row=eval(rowS);
    csvList.length=0;
    csvList.push(row('j',{ jan:'4900000000701', titleJa:'Switch 2 液晶保護フィルム', cat:'171837', mwMaker:'HORI' }));
    csvList.push(row('k',{ jan:'4900000000702', titleJa:'Switch 2 ケーブル', cat:'171814' }));
    csvList.push(row('l',{ jan:'4900000000703', titleJa:'マリオカート', cat:'139973', mwKishu:'NS2' }));
    csvSaveList();
    const rows=mwSpecFixRows().map((r)=>r.id);
    $('csvMwCatFix').click();
    return { rows, j:{ b:csvAspectVal(csvRowById('j'),'Brand'), t:csvAspectVal(csvRowById('j'),'Type') }, k:{ b:csvAspectVal(csvRowById('k'),'Brand'), t:csvAspectVal(csvRowById('k'),'Type'), iss:csvIssues(csvRowById('k')).filter((x)=>/必須/.test(x)) },
      note:$('csvMwCatNote').textContent }; },row.toString());
  console.log('   '+JSON.stringify(t));
  ok(t.rows.join()==='j,k','カテゴリは入っているが Brand・Type が空の行が対象（ソフトは入らない）');
  ok(t.j.b==='HORI'&&t.j.t==='Screen Protector','★★★手で直した周辺機器にも Brand・Type が入る（「周辺機器のカテゴリを決め直す」）');
  ok(t.k.t==='Cable'&&t.k.b===''&&t.k.iss.indexOf('必須の項目「Brand」が空')>=0,'★メーカーが分からない行は Brand が空のまま不備');
  ok(/Brand・Type を 2件に入れました/.test(t.note),'入れた件数を出す');
}
await T.done();
})();
