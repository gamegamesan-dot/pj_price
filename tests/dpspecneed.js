/* 画面：スマホで出品の Item specifics の欄に入れた必須の項目を、確かめにも入れる（8.209・カジの報告・12/10）

   リカちゃんの品（カテゴリ 262346 Dolls & Doll Playsets・必須は Type）で「⚠ 必須の項目「Type」が空」。
   Item specifics の欄で Type に入れても、確かめ（dpIssuesOf → csvIssues → csvNeedMiss → csvAspectVal）は specs.aspects しか見ず、
   警告が消えず「出品待ちに入れる」も止まったままだった（eBay に送る中身 dpCols には入っていた）。
   ・確かめは Item specifics の欄の値（dpSpec）も見る。出品CSVタブの「このカテゴリの必須の項目」とも値をそろえる
   ・必須の項目が空のときは Item specifics を開いて出し、必須の項目を上に。警告の「Type が空」を押すとその欄へ。描き直しても開いたまま
   ・必須の項目には eBay の候補（GET /ebay/cat の vals）を選べるように出す（手入力もできる）
   **出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：Item specifics の欄の必須の項目を確かめに入れる（8.209）');
const ok = T.ok;
const JAN='4904810123453';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate((JAN)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='';
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.__cats=[{ code:'262346', name:'Dolls & Doll Playsets', ja:'', path:'Toys & Hobbies > Dolls & Accessories > Dolls & Doll Playsets', need:['Type'], opt:['Brand','Character'],
    vals:{ Type:['Doll','Doll Playset','Fashion Doll'] }, tpl:'261055', seed:false }];
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
},JAN);
await p.evaluate(()=>ebCatPull(true));
await p.waitForTimeout(100);
await p.evaluate((JAN)=>{
  dpReset(true); dp.jan=JAN; dp.look={ ok:true, found:false }; $('dpJan').value=JAN;
  $('dpName').value='リカちゃん ドレスセット'; $('dpCost').value='1800'; $('dpCond').value='N';
  dpCatOpts('262346'); $('dpCat').value='262346'; $('dpGram').value='300';
  $('dpTen').value='Licca-chan Doll Dress Set Takara Tomy Japan';
  dp.pics=[{ url:'https://img.example/i/20261210/a.jpg', key:'a', w:1600, h:1600 }]; dpPicRender(); dpMakeGo();
  const r=dpRow(); r.specs.origin='Japan'; r.descHtml=csvDescFor(r); csvSaveList(); dpEditRender();
},JAN);
const st=()=>p.evaluate(()=>{ const r=dpRow(), box=$('dpSpecBox');
  const labs=box?[].slice.call(box.querySelectorAll('label')).map((x)=>x.textContent.replace(/\s+/g,' ').trim()):[];
  return { open:box?box.open:null, sum:box?box.querySelector('summary').textContent:'', first:labs[0]||'', n:labs.length,
    warn:($('dpEdit').querySelector('.warn')||{}).textContent||'', need:!!$('dpEdit').querySelector('[data-dpneed="Type"]'),
    iss:dpIssuesOf(r).iss, miss:csvNeedMiss(r), col:dpCols(r)['*C:Type'], asp:((r.specs||{}).aspects||{}).Type, ds:(r.dpSpec||{})['*C:Type'],
    q:dpQueueCheck(r,true).iss, cands:[].slice.call(document.querySelectorAll('#dpSpecBox [data-dpspecpick]')).map((b)=>b.textContent),
    dl:(()=>{ const i=box&&box.querySelector('[data-dpspecnm="Type"]'); const l=i&&i.list; return l?[].slice.call(l.options).map((o)=>o.value):[]; })() }; });

console.log('=== ① 必須の項目が空：Item specifics を開いて、必須を上に・候補 ===');
{
  const t=await st();
  console.log('   '+JSON.stringify({ open:t.open, sum:t.sum, first:t.first, n:t.n, iss:t.iss, cands:t.cands, dl:t.dl }));
  ok(t.iss.indexOf('必須の項目「Type」が空')>=0&&t.col==='','（必須の項目「Type」が空）');
  ok(t.open===true&&/必須が空/.test(t.sum),'★★★必須の項目が空のときは Item specifics を開いて出す');
  ok(/^Type 必須/.test(t.first),'★★必須の項目を上に並べる');
  ok(t.cands.join('|')==='Doll|Doll Playset|Fashion Doll'&&t.dl.join('|')==='Doll|Doll Playset|Fashion Doll','★★★必須の項目は eBay の候補から選べる（候補のボタン・欄の一覧）');
  ok(t.need&&/押すと入れる欄へ/.test(t.warn),'★警告の「Type が空」は押せる');
}

console.log('=== ② 警告を押すとその欄へ ===');
{
  await p.evaluate(()=>{ $('dpSpecBox').open=false; });
  await p.waitForTimeout(50);
  await p.click('[data-dpneed="Type"]');
  await p.waitForTimeout(100);
  const t=await p.evaluate(()=>({ open:$('dpSpecBox').open, act:document.activeElement&&document.activeElement.getAttribute('data-dpspecnm') }));
  ok(t.open&&t.act==='Type','★★★警告の「Type が空」を押すと Item specifics を開いて Type の欄へ（入力できる）');
}

console.log('=== ③ 欄で入れると警告が消え、出品待ちに入れられる・eBay に送る値も同じ ===');
{
  await p.fill('#dpSpecBox [data-dpspecnm="Type"]','Fashion Doll');
  await p.evaluate(()=>{ document.querySelector('#dpSpecBox [data-dpspecnm="Type"]').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(100);
  const t=await st();
  console.log('   '+JSON.stringify({ iss:t.iss, col:t.col, asp:t.asp, ds:t.ds, open:t.open }));
  ok(t.iss.indexOf('必須の項目「Type」が空')<0&&t.miss.length===0&&!t.need,'★★★欄で入れたら「必須の項目「Type」が空」が消える');
  ok(t.col==='Fashion Doll'&&t.ds===undefined&&t.asp==='Fashion Doll','★★eBay に送る値（*C:Type）・出品CSVタブの値（specs.aspects）も同じ（欄の値は行の specs に入れる）');
  ok(t.open===true,'★描き直しても Item specifics は開いたまま');
  ok(t.q.length===0,'★出品待ちに入れるときの確かめも通る');
  const rid=await p.evaluate(()=>dpRow().id);
  await p.evaluate(()=>dpQueueAdd());
  await p.waitForTimeout(100);
  ok(await p.evaluate((id)=>!!csvRowById(id).dpQueued,rid),'★★★出品待ちに入れられる');
  ok(await p.evaluate((id)=>csvIssues(csvRowById(id)).indexOf('必須の項目「Type」が空')<0,rid),'まとめて出品の前の確かめ（csvIssues）も通る');
  /* 入れたあとは入力欄が空になるので、その品を開き直して続ける。 */
  await p.evaluate((id)=>{ dpOpenRow(id); },rid);
  await p.waitForTimeout(100);
}

console.log('=== ④ 候補のボタンで選ぶ ===');
{
  await p.click('#dpSpecBox [data-dpspecpick="Doll Playset"]');
  await p.waitForTimeout(100);
  const t=await st();
  ok(t.col==='Doll Playset'&&t.asp==='Doll Playset','★候補を押すとその値が入る（送る値・出品CSVタブの値とも）');
}

console.log('=== ⑤ 出品CSVタブで入れた値がスマホで出品の欄にも出る ===');
{
  const t=await p.evaluate(()=>{ const r=dpRow();
    const box=document.createElement('div'); box.innerHTML=csvAspectFields(r);
    const before=box.querySelector('[data-aspk="Type"]').value;
    /* 出品CSVタブの欄で入れたことにする（同じ処理を通す）。 */
    const inp=document.createElement('input'); inp.setAttribute('data-aspk','Type'); inp.setAttribute('data-aspid',r.id); inp.value='Doll';
    $('csvList').appendChild(inp); inp.dispatchEvent(new Event('input',{ bubbles:true })); inp.dispatchEvent(new Event('change',{ bubbles:true })); inp.remove();
    return { before, asp:r.specs.aspects.Type, ds:r.dpSpec['*C:Type'], col:dpCols(r)['*C:Type'], field:document.querySelector('#dpSpecBox [data-dpspecnm="Type"]').value, miss:csvNeedMiss(r) }; });
  console.log('   '+JSON.stringify(t));
  ok(t.before==='Doll Playset','★スマホで出品で入れた値が出品CSVタブの欄にも出る');
  ok(t.asp==='Doll'&&t.ds===undefined&&t.col==='Doll'&&t.field==='Doll'&&t.miss.length===0,'★★★出品CSVタブで入れた値がスマホで出品の欄・送る値にも出る');
}

console.log('=== ⑥ 欄を空にしたら、また必須が空（送る値と確かめが同じ） ===');
{
  await p.fill('#dpSpecBox [data-dpspecnm="Type"]','');
  await p.evaluate(()=>{ document.querySelector('#dpSpecBox [data-dpspecnm="Type"]').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(100);
  const t=await st();
  ok(t.col===''&&t.iss.indexOf('必須の項目「Type」が空')>=0&&t.open,'★空にしたら、送る値も空で警告が出る（開いたまま）');
}
console.log('=== ⑦ ゲーム：Game Name・Platform を欄で入れる ===');
const GJ='4988601009973';
await p.evaluate((GJ)=>{
  dpReset(true); dp.jan=GJ; dp.look={ ok:true, found:false }; $('dpJan').value=GJ;
  $('dpName').value='なにかのゲーム'; $('dpCost').value='1500'; $('dpCond').value='UVG';
  dpCatOpts('139973'); $('dpCat').value='139973'; $('dpGram').value='120';
  $('dpTen').value='Used Some Game Japan Import';          // 英題に機種が無い
  dp.pics=[{ url:'https://img.example/i/20261210/g.jpg', key:'g', w:1600, h:1600 }]; dpPicRender(); dpMakeGo();
  const r=dpRow(); r.descHtml=csvDescFor(r); r.specs.gameName=''; r.specs.platform=''; r.dpSpec={ '*C:Game Name':'', '*C:Platform':'' }; csvSaveList(); dpEditRender();
},GJ);
const gs=()=>p.evaluate(()=>{ const r=dpRow(), o=dpCols(r), box=$('dpSpecBox');
  return { iss:dpIssuesOf(r).iss, gn:o['*C:Game Name'], pl:o['*C:Platform'], sgn:r.specs.gameName, spl:r.specs.platform, ds:JSON.stringify(r.dpSpec||{}),
    open:box.open, first:[].slice.call(box.querySelectorAll('label')).slice(0,2).map((x)=>x.textContent.replace(/\s.*$/,'')).join(','),
    links:[].slice.call($('dpEdit').querySelectorAll('[data-dpneed]')).map((a)=>a.getAttribute('data-dpneed')).join(','),
    plList:(()=>{ const i=box.querySelector('[data-dpspecnm="Platform"]'); return i&&i.list?i.list.options.length:0; })() }; });
{
  const t=await gs();
  console.log('   '+JSON.stringify(t));
  ok(t.iss.indexOf('Game Name なし')>=0&&t.iss.indexOf('Platform なし')>=0&&t.gn===''&&t.pl==='','★★欄が空なら「Game Name なし」「Platform なし」（空のまま送らない・英題をそのまま Game Name にしない）');
  ok(t.open&&/Game Name|Platform/.test(t.first)&&t.links==='Game Name,Platform','★★Item specifics を開いて必須を上に・「〜なし」を押すとその欄へ');
  ok(t.plList>=20,'★Platform は機種の一覧から選べる');
  await p.click('[data-dpneed="Platform"]');
  await p.waitForTimeout(80);
  ok((await p.evaluate(()=>document.activeElement&&document.activeElement.getAttribute('data-dpspecnm')))==='Platform','警告の「Platform なし」を押すと Platform の欄へ');
  for(const [nm,v] of [['Game Name','Mafia III'],['Platform','Playstation 4']]){
    await p.fill('#dpSpecBox [data-dpspecnm="'+nm+'"]',v);
    await p.evaluate((nm)=>{ document.querySelector('#dpSpecBox [data-dpspecnm="'+nm+'"]').dispatchEvent(new Event('change')); },nm);
    await p.waitForTimeout(80);
  }
  const u=await gs();
  console.log('   '+JSON.stringify(u));
  ok(u.iss.indexOf('Game Name なし')<0&&u.iss.indexOf('Platform なし')<0,'★★★欄で入れたら「Game Name なし」「Platform なし」が消える');
  ok(u.gn==='Mafia III'&&u.sgn==='Mafia III'&&u.pl==='Sony PlayStation 4'&&u.spl==='Sony PlayStation 4'&&u.ds==='{}','★★★送る値と行の specs が同じ（「Playstation 4」は「Sony PlayStation 4」に直す）');
  ok(await p.evaluate(()=>dpQueueCheck(dpRow(),true).iss.length===0&&csvIssues(dpRow()).length===0),'★★出品待ちに入れるとき・まとめて出品の前の確かめも通る');
  /* 空にしたら警告（空のまま送らない）。 */
  await p.fill('#dpSpecBox [data-dpspecnm="Platform"]','');
  await p.evaluate(()=>{ document.querySelector('#dpSpecBox [data-dpspecnm="Platform"]').dispatchEvent(new Event('change')); dpSpecRebuild(dpRow(),false); });
  await p.waitForTimeout(80);
  const w=await gs();
  ok(w.pl===''&&w.iss.indexOf('Platform なし')>=0&&w.open,'★★Platform を空にしたら「Platform なし」（作り直しても埋め戻さない・開いたまま）');
}

console.log('=== ⑧ Game Name が英題をそのまま出していた行は、英題から作った名前を入れる ===');
{
  const t=await p.evaluate(()=>{ const r=dpRow(); r.titleEn='Used PS4 Mafia III Japan Import'; r.specs.gameName=''; r.specs.gameNameClr=false; r.dpSpec={};
    const o=dpCols(r); return { gn:o['*C:Game Name'], sgn:r.specs.gameName }; });
  ok(t.gn==='Mafia III'&&t.sgn==='Mafia III','★★英題をそのまま出していた Game Name は、英題から作った名前（Mafia III）にする');
}

console.log('=== ⑨ JAN なし（写真で探す）でゲームに決めた品 ===');
{
  await p.evaluate(()=>{ $('dpConfirm').innerHTML='<div>✓ 出品待ちに入れました（前の品）</div>'; dpReset(true); $('dpConfirm').innerHTML='<div>✓ 出品待ちに入れました（前の品）</div>';
    dpPh.res={ read:{ name_ja:'マフィア III PS4', texts:['MAFIA III','PS4','2K'], kind:'other' }, fields:{ brand:'2K Games', series:'Mafia', item_name:'Mafia III', item_type:'other' }, similar:[] };
    dpCatOpts('139973');
    dpPhApply('マフィア III',  '139973', dpPh.res.fields, null); });
  await p.waitForTimeout(100);
  const a=await p.evaluate(()=>({ ten:$('dpTen').value, conf:$('dpConfirm').textContent, nj:dpNjOn() }));
  console.log('   '+JSON.stringify(a));
  ok(a.nj&&a.conf==='','★★前の品の「✓ 出品待ちに入れました」を消す');
  ok(/PS4 Mafia III/.test(a.ten)&&/Japan/.test(a.ten)&&!/2K Games Mafia Mafia/.test(a.ten),'★★★英題はゲームの形（機種＋ソフト名＋Japan）');
  await p.evaluate(()=>{ $('dpCost').value='1500'; $('dpCond').value='UVG'; $('dpCond').dispatchEvent(new Event('change')); $('dpGram').value='120'; dp.pics=[{ url:'https://img.example/i/20261210/m.jpg', key:'m', w:1600, h:1600 }]; dpPicRender(); dpMakeGo(); });
  await p.waitForTimeout(150);
  const b=await p.evaluate(()=>{ const r=dpRow(); if(!r)return { err:dpBuildRow() }; const o=dpCols(r); return { gn:o['*C:Game Name'], pl:o['*C:Platform'], ten:r.titleEn, iss:dpIssuesOf(r).iss }; });
  console.log('   '+JSON.stringify(b));
  ok(b.pl==='Sony PlayStation 4'&&b.gn==='Mafia III','★★★Platform（写真から読めた機種）と Game Name が入る');
  ok(b.iss.length===0&&/^Used PS4 Mafia III/.test(b.ten),'★「Platform なし」「Game Name なし」は出ない（中古にしたら英題も Used から・ほかの警告もなし）');
  /* 機種が読めないとき：Platform は空（選んでもらう）。 */
  const c=await p.evaluate(()=>{ dpPh.res={ read:{ name_ja:'なにかのソフト', texts:['SOFT'] }, fields:{ series:'Some Soft', item_type:'other' } };
    return dpPhGame(dpPh.res.fields); });
  ok(c.name==='Some Soft'&&c.plat===null,'機種が読めなければ Platform は空（推測しない）');
}
await T.done();
})();
