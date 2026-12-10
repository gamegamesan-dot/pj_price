/* 画面：スマホで出品の出品待ち・待ちから外した品の詳細に「削除する」（8.208・カジの依頼・12/10）

   重複出品（「同じ商品がもう出品されています（重複出品）」）で出品できなかった品を、スマホで出品の画面から消せなかった。
   ・詳細の小窓に「削除する」（出品待ち・待ちから外した品だけ。出品済みには出さない）。確認を1回
     消し方は出品CSVタブの「削除」と同じ csvDeleteRows（ゴミ箱へ・下に「元に戻す」）。ItemID 待ち（csvWaitId）の行は同じ確認
   ・消したら小窓を閉じ、一覧を直す。入力欄に開いている品なら入力欄も空に（dpReset の確認は重ねない）
   ・まとめて出品・eBay で確かめている最中は押せない
   ・エラー（dpBatchErr・dpCheck）のすぐ下にも「直す」「削除する」
   ・待ちから外しても出品できなかった理由は残す（詳細とカード）。出品待ちに戻したら消す
   ・重複出品は eBay の返事（LongMessage）から、すでに出ている出品の ItemID を出す（タップで eBay の出品ページ）
   **実際の出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：出品待ち・待ちから外した品の「削除する」（8.208）');
const ok = T.ok;
const A='4580590204010', B='4580590204027', C='4580590204034';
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
const ids=await p.evaluate(({ A, B, C })=>[window.__mk(A),window.__mk(B),window.__mk(C)],{ A, B, C });
await p.evaluate(()=>{ dpReset(true); });
const open=(id)=>p.evaluate((id)=>{ dpQDetailOpen(id); const d=$('pjLight');
  return { kind:$('dpQD').getAttribute('data-kind'), del:!!$('dpQDDel'), delDis:$('dpQDDel')?$('dpQDDel').disabled:null,
    acts:[].slice.call(d.querySelectorAll('[data-dpqacts]')).map((x)=>x.getAttribute('data-dpqacts')+':'+[].slice.call(x.querySelectorAll('button')).map((b)=>b.textContent+(b.disabled?'(x)':'')).join('|')),
    err:($('dpQDErr')||{}).textContent||'', chk:($('dpQDChkNg')||{}).textContent||'', dup:(d.querySelector('[data-dpdup] a')||{}).href||'', txt:d.textContent }; },id);

console.log('=== ① まとめて出品：重複出品で出品できなかった品 ===');
{
  ok((await p.evaluate(()=>dpQueueRows().length))===3,'3品を出品待ちに入れた');
  await p.evaluate(()=>dpBatchGo());
  await p.waitForFunction(()=>!dpQ.busy,null,{ timeout:10000 });
  const t=await open(ids[0]);
  console.log('   '+JSON.stringify({ kind:t.kind, acts:t.acts, err:t.err.slice(0,80), dup:t.dup }));
  ok(t.kind==='q'&&/前回まとめて出品したときに出品できませんでした：同じ商品がもう出品されています（重複出品）/.test(t.err),'出品できなかった理由（今までどおり）');
  ok(t.dup==='https://www.ebay.com/itm/'+DUP&&new RegExp('すでに出ている出品：Item ID '+DUP).test(t.err),'★★★重複出品は、すでに出ている出品の ItemID を出す（タップで eBay の出品ページ）');
  ok(t.acts.length===1&&t.acts[0]==='err:直す|削除する','★★★エラーのすぐ下に「直す」「削除する」');
  ok(t.del&&!t.delDis,'★★出品待ちの品の詳細に「削除する」');
  const done=await p.evaluate(()=>dpDoneRows().map((r)=>r.id));
  ok(done.length===2,'ほかの2品は出品できた');
  const d=await open(done[0]);
  ok(d.kind==='done'&&!d.del&&d.acts.length===0&&!/削除する/.test(d.txt),'★★★出品済みの品の詳細には「削除する」を出さない');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ② 待ちから外しても理由を残す・カードにも ===');
{
  await p.evaluate((id)=>{ dpQDetailOpen(id); $('dpQDOff').click(); },ids[0]);
  await p.waitForTimeout(100);
  const t=await open(ids[0]);
  ok(t.kind==='off'&&/出品できませんでした：同じ商品がもう出品されています/.test(t.err)&&t.dup==='https://www.ebay.com/itm/'+DUP,'★★★待ちから外しても、出品できなかった理由と重複の ItemID を残す');
  ok(t.acts[0]==='err:直す|削除する'&&t.del,'★★待ちから外した品の詳細にも「削除する」（エラーの下にも）');
  await p.evaluate(()=>pjLightClose());
  const c=await p.evaluate(()=>{ const x=$('dpQOff').querySelector('[data-kind="off"]'); return x?x.textContent:''; });
  ok(/⚠ 同じ商品がもう出品されています/.test(c)&&/タップ →「直す」か「出品待ちに戻す」か「削除」/.test(c),'★★カードにも理由と「削除」の案内');
}

console.log('=== ③ 削除する → 確認 → ゴミ箱 → 元に戻す ===');
{
  dialogs.length=0;
  await p.evaluate((id)=>{ dpQDetailOpen(id); document.querySelector('[data-dpqacts="err"] [data-dpqdel]').click(); },ids[0]);
  await p.waitForTimeout(150);
  const t=await p.evaluate((id)=>({ inList:!!csvRowById(id), trash:!!csvTrashOf(id), off:dpOffRows().length, light:$('pjLight').style.display,
    undo:$('csvUndoBar').style.display, utxt:$('csvUndoText').textContent }),ids[0]);
  console.log('   '+JSON.stringify(Object.assign({ dialogs },t)));
  ok(dialogs.length===1&&/この品を削除します。ゴミ箱（⚙の「ときどき使う操作」）から30日のあいだ戻せます。/.test(dialogs[0]),'★★確認を1回出す');
  ok(!t.inList&&t.trash&&t.off===0,'★★★出品リスト・待ちから外した品から消えて、ゴミ箱に入る');
  ok(t.light==='none'&&t.undo==='flex'&&/を削除しました/.test(t.utxt),'★小窓を閉じ、下に「元に戻す」');
  await p.click('#csvUndoBtn');
  await p.waitForTimeout(150);
  const u=await p.evaluate((id)=>({ inList:!!csvRowById(id), off:dpOffRows().map((r)=>r.id), card:!!$('dpQOff').querySelector('[data-dpqopen="'+id+'"]') }),ids[0]);
  ok(u.inList&&u.off[0]===ids[0]&&u.card,'★★★「元に戻す」で同じ一覧（待ちから外した品）に戻る');
  /* 確認で「キャンセル」なら消さない。 */
  dismiss=true; dialogs.length=0;
  await p.evaluate((id)=>{ dpQDetailOpen(id); $('dpQDDel').click(); },ids[0]);
  await p.waitForTimeout(100);
  dismiss=false;
  ok(dialogs.length===1&&(await p.evaluate((id)=>!!csvRowById(id),ids[0])),'確認でやめれば消さない');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ④ 出品待ちに戻したら理由を消す（今までどおり） ===');
{
  await p.evaluate((id)=>{ dpQDetailOpen(id); $('dpQDBack').click(); },ids[0]);
  await p.waitForTimeout(100);
  const t=await p.evaluate((id)=>{ const r=csvRowById(id); return { q:!!r.dpQueued, err:r.dpBatchErr, dup:r.dpDupId }; },ids[0]);
  ok(t.q&&t.err===''&&t.dup==='','★出品待ちに戻したら、理由と重複の ItemID を消す');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ⑤ 入力欄に開いている品を消すと、入力欄も空に ===');
{
  await p.evaluate((id)=>{ dpQDetailOpen(id); $('dpQDEdit').click(); },ids[0]);
  await p.waitForTimeout(100);
  const a=await p.evaluate(()=>({ row:dp.rowId, name:$('dpName').value, pics:dp.pics.length }));
  ok(a.row===ids[0]&&a.pics===2&&/テストの品/.test(a.name),'（その品を入力欄に開いた）');
  dialogs.length=0;
  await p.evaluate((id)=>{ dpQDetailOpen(id); $('dpQDDel').click(); },ids[0]);
  await p.waitForTimeout(150);
  const t=await p.evaluate((id)=>({ inList:!!csvRowById(id), row:dp.rowId, name:$('dpName').value, pics:dp.pics.length, q:dpQueueRows().length, jan:dp.jan }),ids[0]);
  ok(!t.inList&&t.row===''&&t.name===''&&t.pics===0&&t.jan===''&&t.q===0,'★★★入力欄に開いている品を消すと、入力欄も空になる・出品待ちからも消える');
  ok(dialogs.length===1&&!/入力と写真を空にします/.test(dialogs.join('|')),'★「入力と写真を空にします…」の確認は重ねて出さない');
}

console.log('=== ⑥ eBay で確かめて通らなかった品：エラーの下にも ===');
{
  await p.click('#csvUndoBtn');                  // ⑤で消した品を戻す（出品待ち）
  await p.waitForTimeout(100);
  await p.evaluate(()=>{ window.__chkDup=true; });
  await p.evaluate((id)=>{ dpQDetailOpen(id); return dpQCheck(id); },ids[0]);
  await p.waitForTimeout(150);
  const t=await open(ids[0]);
  ok(/eBay で確かめたら通りませんでした/.test(t.chk)&&new RegExp('Item ID '+DUP).test(t.chk)&&t.acts.indexOf('chk:直す|削除する')>=0,'★★確かめのエラーの下にも ItemID と「直す」「削除する」');
  await p.evaluate(()=>{ window.__chkDup=false; pjLightClose(); });
}

console.log('=== ⑦ まとめて出品・確かめている最中は押せない ===');
{
  const t=await p.evaluate((id)=>{ const o={};
    dpQ.busy=true; dpQDetailOpen(id); o.busy=[$('dpQDDel')].concat([].slice.call(document.querySelectorAll('[data-dpqdel]'))).every((b)=>b.disabled); o.busyDel=dpQDelete(id); dpQ.busy=false;
    dpQ.chk=id; dpQDetailOpen(id); o.chk=$('dpQDDel').disabled; o.chkDel=dpQDelete(id); dpQ.chk='';
    o.left=!!csvRowById(id); pjLightClose(); return o; },ids[0]);
  ok(t.busy&&t.busyDel===false,'★★まとめて出品の最中は押せない');
  ok(t.chk&&t.chkDel===false&&t.left,'★★eBay で確かめている最中は押せない');
}

console.log('=== ⑧ ItemID 待ちの行は出品CSVタブと同じ確認 ===');
{
  await p.evaluate((id)=>{ const r=csvRowById(id); r.priceSent=1; csvSaveList(); },ids[0]);
  ok(await p.evaluate((id)=>csvWaitId(csvRowById(id)),ids[0]),'（ItemID 待ちの行にした）');
  dialogs.length=0;
  await p.evaluate((id)=>{ dpQDetailOpen(id); $('dpQDDel').click(); },ids[0]);
  await p.waitForTimeout(100);
  ok(dialogs.length===2&&/ItemID がまだ入っていない行が 1件あります/.test(dialogs[1])&&/それでも消しますか/.test(dialogs[1])&&!(await p.evaluate((id)=>!!csvRowById(id),ids[0])),'★★ItemID 待ちの行は出品CSVタブと同じ確認を出してから消す');
}
await T.done();
})();
