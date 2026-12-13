/* 画面：スマホで出品の「⑤ 出品待ち」の並び（8.218・カジの依頼・12/13）

   ・出品待ちのカードは、待ちに入れた日時が新しい順（最新の品が一番上）。待ちに足した品は一番上に出る
   ・表示だけ。「まとめて出品する」で出品する順（入れた順）は変えない
   ・日時の無い前の版の行は下に、元の順のまま
   ・「出品済み（スマホで出品）」も新しい順（出品した日時）
   **実際の出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：出品待ち・出品済みの並び（8.218）');
const ok = T.ok;
const A='4580590204010', B='4580590204027', C='4580590204034', D='4580590204041';
const DUP='256712345678';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
const dialogs=[]; let dismiss=false;
p.on('dialog',async d=>{ dialogs.push(d.message()); if(dismiss)await d.dismiss(); else await d.accept(); });
await p.evaluate(({ A, DUP })=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='';
  window.__verify=[]; window.__add=[]; window.__n=0; window.__dupJan=A; window.__chkDup=false;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  const dupErr={ code:'21919067', sev:'Error', short:'Listing violates the Duplicate Listings policy.',
    long:'This Listing is a duplicate of your item: Test Figure (' + DUP + '). Under the Duplicate Listings policy you cannot have more than one listing.', ja:'同じ商品がもう出品されています（重複出品）' };
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body); window.__n++;
      if(window.__chkDup)return res({ ok:false, error:'verify_ng', detail:'同じ商品がもう出品されています（重複出品）', errors:[dupErr], warnings:[] });
      return res({ ok:true, draft:('D'+body.jan+'N'+window.__n).padEnd(32,'0').slice(0,32), eps:[], fee_total:0.35, fee_list:[], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body);
      if(body.draft.indexOf('D'+window.__dupJan)===0)return res({ ok:false, error:'add_ng', detail:'同じ商品がもう出品されています（重複出品）', errors:[dupErr], warnings:[] });
      const id='2567'+String(1000000+window.__add.length).slice(1)+'99';
      return res({ ok:true, draft:body.draft, item_id:id, url:'https://www.ebay.com/itm/'+id, warnings:[] }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  window.__pic=(k)=>({ url:'https://img.example/i/20261210/'+k+'.jpg', key:k, w:1600, h:1600 });
  window.__mk=(jan)=>{
    dpReset(true); dp.jan=jan; dp.look={ ok:true, found:false }; $('dpJan').value=jan;
    $('dpName').value='テストの品 '+jan; $('dpCost').value='1500'; $('dpCond').value='N';
    dpCatOpts('261055'); $('dpCat').value='261055'; $('dpGram').value='200';
    $('dpTen').value='Test Figure '+jan+' Japan';
    dp.pics=['a','b'].map((k)=>window.__pic(jan+k)); dpPicRender(); dpMakeGo();
    const r=dpRow(); r.specs.origin='China'; r.descHtml=csvDescFor(r); csvSaveList(); dpEditRender();
    dpQueueAdd();
    return r.id;
  };
},{ A, DUP });
await p.waitForTimeout(100);

const cards=(sel)=>p.evaluate((sel)=>[].slice.call(document.querySelectorAll(sel+' [data-dpqopen]')).map((x)=>x.getAttribute('data-dpqopen')).filter((v,i,a)=>a.indexOf(v)===i),sel);
const ids=[];
for(const j of [A,B,C]){ ids.push(await p.evaluate((j)=>window.__mk(j),j)); await p.waitForTimeout(15); }
await p.evaluate(()=>{ dpReset(true); dpQueueRender(); });

console.log('=== ① 出品待ちは新しい順（最新の品が一番上）===');
{
  const c=await cards('#dpQueue');
  console.log('   '+JSON.stringify({ cards:c, ids }));
  ok(c.length===3&&c[0]===ids[2]&&c[1]===ids[1]&&c[2]===ids[0],'★★★待ちに入れた日時が新しい順（C → B → A）');
  const q=await p.evaluate(()=>dpQueueRows().map((r)=>r.id));
  ok(JSON.stringify(q)===JSON.stringify(ids),'★★★まとめて出品する順は変えない（入れた順 A → B → C）');
}

console.log('=== ② 待ちに品を足すと一番上 ===');
{
  await p.waitForTimeout(15);
  const idD=await p.evaluate((j)=>{ const id=window.__mk(j); dpReset(true); dpQueueRender(); return id; },D);
  ids.push(idD);
  const c=await cards('#dpQueue');
  ok(c[0]===idD&&c.length===4,'★★★足した品（D）が一番上に出る');
  /* 待ちから外して入れ直すと、入れ直した日時でまた一番上。 */
  await p.waitForTimeout(15);
  await p.evaluate((id)=>{ dpQueueOff(id); const r=csvRowById(id); dpQueuePut(r); dpQueueRender(); },ids[0]);
  const c2=await cards('#dpQueue');
  ok(c2[0]===ids[0],'★★待ちから外して入れ直した品は一番上');
}

console.log('=== ③ 日時の無い前の版の行は下・元の順 ===');
{
  const t=await p.evaluate(()=>{
    const a=dpQueueView([{ id:'x1', dpQueuedAt:'' },{ id:'x2', dpQueuedAt:'2026-12-13T01:00:00Z' },{ id:'x3' },{ id:'x4', dpQueuedAt:'2026-12-13T02:00:00Z' }]);
    return a.map((r)=>r.id).join();
  });
  ok(t==='x4,x2,x1,x3','★日時のある行が新しい順に上・無い行は下に元の順');
}

console.log('=== ④ まとめて出品は入れた順・出品済みは新しい順 ===');
{
  await p.evaluate(()=>{ window.__verify=[]; });
  await p.evaluate(()=>dpBatchGo());
  await p.waitForFunction(()=>!dpQ.busy,null,{ timeout:15000 });
  const t=await p.evaluate(()=>({ order:window.__verify.map((b)=>b.jan), done:dpDoneRows().map((r)=>r.id+'|'+r.listedAt) }));
  console.log('   '+JSON.stringify(t));
  ok(JSON.stringify(t.order)===JSON.stringify([A,B,C,D]),'★★★まとめて出品する順は今までどおり（出品リストの並び・表示の順とは別）');
  const at=t.done.map((x)=>x.split('|')[1]);
  ok(at.length>=3&&at.every((v,i)=>i===0||at[i-1]>=v),'★★★出品済み（スマホで出品）は出品した日時が新しい順');
  const c=await cards('#dpDone');
  ok(c[0]===t.done[0].split('|')[0],'★出品済みの一覧も一番上が最新');
}

T.done();
})();
