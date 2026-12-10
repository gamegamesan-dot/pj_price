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
  ok(t.col==='Fashion Doll'&&t.ds==='Fashion Doll'&&t.asp==='Fashion Doll','★★eBay に送る値（*C:Type）・出品CSVタブの値（specs.aspects）も同じ');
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
  ok(t.asp==='Doll'&&t.ds==='Doll'&&t.col==='Doll'&&t.field==='Doll'&&t.miss.length===0,'★★★出品CSVタブで入れた値がスマホで出品の欄・送る値にも出る');
}

console.log('=== ⑥ 欄を空にしたら、また必須が空（送る値と確かめが同じ） ===');
{
  await p.fill('#dpSpecBox [data-dpspecnm="Type"]','');
  await p.evaluate(()=>{ document.querySelector('#dpSpecBox [data-dpspecnm="Type"]').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(100);
  const t=await st();
  ok(t.col===''&&t.iss.indexOf('必須の項目「Type」が空')>=0&&t.open,'★空にしたら、送る値も空で警告が出る（開いたまま）');
}
await T.done();
})();
