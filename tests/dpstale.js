/* 画面：スマホで出品の古い警告・お知らせ（8.219・カジの報告・12/13）

   ・6件をまとめて出品したあと、次の品（JAN を読む）を始めると、前の「✓ 出品待ちに入れました（いま 6件）」が残っていた
   ・英題・値段を作った（カードができた）あとに写真を足しても、カードの「⚠ 写真なし」が残っていた
   ・写真を上げている途中に「出品待ちに入れる」を押すと「写真なし」で入らず、上げ終わるとその知らせが消えて分からなかった
   直したこと：新しい品を始めたとき・写真を足したとき・まとめて出品したあとに古い知らせを消す。
   上げている途中に押したら「上げている途中」と出し、上げ終わったら「もう一度押す」を出す。
   **実際の出品はしない**（pj-sync・画像サーバーへの通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：古い警告・お知らせを消す（8.219）');
const ok = T.ok;
const J6=['4580590204010','4580590204027','4580590204034','4580590204041','4580590204058','4580590204065'];
const NEW='4549660000013';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='t';
  window.__verify=[]; window.__add=[]; window.__n=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body&&typeof o.body==='string'?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body); window.__n++;
      return res({ ok:true, draft:('D'+body.jan+'N'+window.__n).padEnd(32,'0').slice(0,32), eps:[], fee_total:0.35, fee_list:[], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body);
      const id='2567'+String(1000000+window.__add.length).slice(1)+'99';
      return res({ ok:true, draft:body.draft, item_id:id, url:'https://www.ebay.com/itm/'+id, warnings:[] }); }
    if(/sync\.example|img\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  window.__pic=(k)=>({ url:'https://img.example/i/20261213/'+k+'.jpg', key:k, w:1600, h:1600 });
  /* 写真を上げる口（onePicUp）は作り物。window.__gate があれば、それが解けるまで上げ終わらない。 */
  window.__up=0;
  window.onePicUp=function(f){ const k='up'+(++window.__up);
    return (window.__gate||Promise.resolve()).then(()=>window.__pic(k)); };
  /* 品の入力（JAN を読んだのと同じ dpJanSet を通す）。 */
  window.__fill=(jan)=>{
    dpJanSet(jan,false); dp.look={ ok:true, found:false };
    $('dpName').value='テストの品 '+jan; $('dpCost').value='1500'; $('dpCond').value='N';
    dpCatOpts('261055'); $('dpCat').value='261055'; $('dpGram').value='200';
    $('dpTen').value='Test Figure '+jan+' Japan';
  };
  window.__make=()=>{ dpMakeGo(); const r=dpRow(); r.specs.origin='China'; r.descHtml=csvDescFor(r); csvSaveList(); dpEditRender(); return r; };
  window.__mk=(jan)=>{
    window.__fill(jan);
    dp.pics=['a','b'].map((k)=>window.__pic(jan+k)); dpPicRender();
    window.__make();
    return dpQueueAdd();
  };
  window.__txt=(id)=>String(($(id)||{}).textContent||'');
});
await p.waitForTimeout(50);

console.log('=== ① 待ちが空のときに1件足すと「いま 1件」・次の JAN で前の知らせが消える ===');
{
  const t=await p.evaluate((j)=>{ dpReset(true); const okq=window.__mk(j);
    return { okq, res:window.__txt('dpResult'), n:dpQueueRows().length, jan:dp.jan }; },J6[0]);
  console.log('   '+JSON.stringify(t));
  ok(t.okq===true&&/いま\s*1件/.test(t.res)&&t.n===1,'★★★待ちが空のときに1件足すと「いま 1件」');
  ok(t.jan==='','★入れたあと入力は空（dp.jan も空）');
}

console.log('=== ② 6件を待ちに入れて「まとめて出品」→ 前の知らせが消える ===');
{
  const t=await p.evaluate((js)=>{ js.slice(1).forEach((j)=>window.__mk(j)); return { res:window.__txt('dpResult'), n:dpQueueRows().length }; },J6);
  ok(t.n===6&&/いま\s*6件/.test(t.res),'★入れたあとは「いま 6件」（6件たまった）');
  await p.evaluate(()=>dpBatchGo());
  await p.waitForFunction(()=>!dpQ.busy,null,{ timeout:15000 });
  const u=await p.evaluate(()=>({ res:window.__txt('dpResult'), conf:window.__txt('dpConfirm'), mk:window.__txt('dpMakeNote'),
    q:dpQueueRows().length, add:window.__add.length, qnote:window.__txt('dpQueue') }));
  console.log('   '+JSON.stringify({ res:u.res, conf:u.conf, q:u.q, add:u.add }));
  ok(u.add===6&&u.q===0,'★6件とも出品した（作り物）・待ちは空');
  ok(!/出品待ちに入れました|いま\s*6件/.test(u.res),'★★★まとめて出品したあと「出品待ちに入れました（いま 6件）」が残らない');
  ok(u.conf===''&&u.mk==='','★★入力欄の下の警告も残らない');
  ok(/出品した\s*6件/.test(u.qnote),'★⑤ の「✓ 出品した 6件」は残る（まとめて出品の結果）');
}

console.log('=== ③ 新しい品：JAN を読む → 写真を足す → 作る → 古い警告・知らせが残らない ===');
{
  /* 作る前に前の品の知らせがある状態（いま 6件・入れられません）にしておく（直す前に起きていた形）。 */
  await p.evaluate(()=>{
    $('dpResult').innerHTML='<div id="dpQAddOk">✓ 出品待ちに入れました（いま <b>6件</b>・まだ出品していません）</div>';
    $('dpConfirm').innerHTML='<div class="warn" id="dpQAddNg">出品待ちに入れられません。<br>⚠ 写真なし</div>';
    dpPicNote('2枚を足しました。');
  });
  const t1=await p.evaluate((j)=>{ window.__fill(j); return { res:window.__txt('dpResult'), conf:window.__txt('dpConfirm'), pn:window.__txt('dpPicNote') }; },NEW);
  ok(t1.res===''&&t1.conf==='','★★★新しい品の JAN を読んだら、前の品の「いま 6件」「⚠ 写真なし」が消える');
  ok(t1.pn==='','★前の品の写真の知らせも消える（この品の写真はまだ無い）');
  /* 写真3枚を足す（本物の dpPicAdd を通す・上げる口だけ作り物）。 */
  await p.evaluate(()=>dpPicAdd([new Blob(['a']),new Blob(['b']),new Blob(['c'])],true));
  const t2=await p.evaluate(()=>{ const r=window.__make();
    return { pics:dp.pics.length, rp:(r.pics||[]).length, edit:window.__txt('dpEdit'), res:window.__txt('dpResult'), conf:window.__txt('dpConfirm') }; });
  console.log('   '+JSON.stringify({ pics:t2.pics, rp:t2.rp, res:t2.res, conf:t2.conf }));
  ok(t2.pics===3&&t2.rp===3,'★写真3枚が行に入っている');
  ok(!/写真なし/.test(t2.edit)&&!/写真なし/.test(t2.conf),'★★★「⚠ 写真なし」が出ない');
  ok(!/いま\s*6件/.test(t2.res),'★★★「出品待ちに入れました（いま 6件）」が出ない');
  const t3=await p.evaluate(()=>{ const okq=dpQueueAdd(); return { okq, res:window.__txt('dpResult'), n:dpQueueRows().length }; });
  ok(t3.okq===true&&t3.n===1&&/いま\s*1件/.test(t3.res),'★★★1回押すと待ちに入り「いま 1件」');
}

console.log('=== ④ 作ったあとに写真を足す → カードの「⚠ 写真なし」が消える ===');
{
  const t=await p.evaluate((j)=>{ dpReset(true); window.__fill(j); window.__make(); return window.__txt('dpEdit'); },'4580590204072');
  ok(/写真なし/.test(t),'★写真を足す前はカードに「⚠ 写真なし」');
  await p.evaluate(()=>dpPicAdd([new Blob(['a']),new Blob(['b'])],true));
  const u=await p.evaluate(()=>({ edit:window.__txt('dpEdit'), rp:(dpRow().pics||[]).length }));
  ok(!/写真なし/.test(u.edit)&&u.rp===2,'★★★写真を足したらカードの「⚠ 写真なし」が消える（行の写真も2枚）');
  /* 写真を消して0枚にすると、また出る。 */
  await p.evaluate(()=>{ dpPicDel(1); dpPicDel(0); });
  ok(/写真なし/.test(await p.evaluate(()=>window.__txt('dpEdit'))),'★写真を全部消すとカードに「⚠ 写真なし」が出る');
}

console.log('=== ⑤ 写真を上げている途中に「出品待ちに入れる」を押す ===');
{
  await p.evaluate(()=>{ let go; window.__gate=new Promise((r)=>{ go=r; }); window.__go=go;
    window.__padd=dpPicAdd([new Blob(['a']),new Blob(['b']),new Blob(['c'])],true); });
  const t=await p.evaluate(()=>{ const okq=dpQueueAdd(); return { okq, conf:window.__txt('dpConfirm'), q:!!dpRow().dpQueued, busy:!!document.getElementById('dpQAddBusy') }; });
  console.log('   '+JSON.stringify(t));
  ok(t.okq===false&&!t.q,'★上げている途中は待ちに入れない');
  ok(t.busy&&/上げている途中/.test(t.conf)&&!/写真なし/.test(t.conf),'★★★「写真なし」ではなく「写真を上げている途中です」と出る');
  await p.evaluate(()=>{ window.__go(); return window.__padd; });
  const u=await p.evaluate(()=>({ conf:window.__txt('dpConfirm'), again:!!document.getElementById('dpQAddAgain'), pics:dp.pics.length, edit:window.__txt('dpEdit') }));
  ok(u.again&&/もう一度/.test(u.conf)&&u.pics===3,'★★★上げ終わったら「もう一度押してください」が出る（知らせが黙って消えない）');
  ok(!/写真なし/.test(u.edit),'★カードの「⚠ 写真なし」も消える');
  const v=await p.evaluate(()=>{ window.__gate=null; const n0=dpQueueRows().length; const okq=dpQueueAdd(); return { okq, n0, n:dpQueueRows().length, res:window.__txt('dpResult') }; });
  ok(v.okq===true&&v.n===v.n0+1&&new RegExp('いま\\s*'+v.n+'件').test(v.res),'★★もう一度押すと待ちに入る');
}

console.log('=== ⑥ 加工の欄に写真があるのに、出品の写真に足していない ===');
{
  const t=await p.evaluate((j)=>{ dpReset(true); window.__fill(j); window.__make();
    dpBg.items.push({ id:'bgx', st:'done', pick:'out' });
    const okq=dpQueueAdd(); const c=window.__txt('dpConfirm'); dpBg.items=[]; return { okq, c }; },'4580590204089');
  ok(t.okq===false&&/加工の欄に\s*1枚/.test(t.c)&&/選んだ写真を上げる/.test(t.c),'★★写真なしの理由に「加工の欄に1枚・選んだ写真を上げる」を添える');
}

T.done();
})();
