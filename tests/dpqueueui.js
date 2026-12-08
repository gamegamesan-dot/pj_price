/* 画面：スマホで出品の出品待ちとまとめて出品・写真なしの直し（8.188・カジの報告と依頼）

   起きたこと：写真を5枚上げたのに「⚠ 写真なし」で確認へ進めなかった（英題・値段を作ったあとに写真を足すと、行の写真が古いままだった）。
   依頼：出品は1品ずつではなく、あとでまとめて API で出品する。
   ・写真を足す・消す・並べ替えると、まだ出品していない行の写真もそろえる
   ・1品ごとは「確認して出品待ちに入れる」（Verify だけ）→「出品待ちに入れる」。1品ずつの「出品する」は無い
     → 8.190 から1品ごとの確認（Verify）もやめた：「出品待ちに入れる」でそのまま待ちに入る（試験 dpqueue2ui.js）
   ・「⑤ 出品待ち」：一覧・外す・「まとめて出品する（N件）」→ 確かめの画面 →「N件を出品する」で1件ずつ確かめ直して出品
   ・できなかった品は待ちに残して理由を出す。通信が切れた品は同じ下書きで送り直す（二重に出品しない）。下書きが古ければ確かめ直す
   **eBay には何も送らない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の出品待ちとまとめて出品（8.188）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ window.__dlg=(window.__dlg||0)+1; await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='';
  window.__verify=[]; window.__add=[]; window.__vng={}; window.__anet={}; window.__aexp={}; window.__n=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body);
      if(window.__vng[body.jan])return res({ ok:false, error:'verify_ng', detail:'Item specifics に足りない・合わない項目があります', errors:[{ code:'21919303', ja:'Item specifics に足りない項目があります' }] });
      window.__n++; return res({ ok:true, draft:('D'+body.jan+'N'+window.__n).padEnd(32,'0').slice(0,32), eps:[], fee_total:0.35, fee_list:[], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body);
      const jan=Object.keys(window.__anet).filter((j)=>body.draft.indexOf('D'+j)===0)[0];
      if(jan&&window.__anet[jan]>0){ window.__anet[jan]--; throw new TypeError('Failed to fetch'); }
      const je=Object.keys(window.__aexp).filter((j)=>body.draft.indexOf('D'+j)===0)[0];
      if(je&&window.__aexp[je]>0){ window.__aexp[je]--; return res({ ok:false, error:'expired', detail:'確かめてから時間がたちました。もう一度確かめてください' }); }
      return res({ ok:true, draft:body.draft, item_id:'2567'+body.draft.slice(1,9), url:'https://www.ebay.com/itm/2567'+body.draft.slice(1,9), warnings:[] }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  /* 1品を作る（英題は手で・写真は引数）。 */
  window.__mk=(jan,pics,fmt)=>{
    dpReset(); dp.jan=jan; $('dpJan').value=jan; dp.look={ ok:true, found:false };
    $('dpName').value='テストの品 '+jan; $('dpCost').value='1500'; $('dpCond').value='N'; $('dpCat').value='261055'; $('dpGram').value='200';
    $('dpTen').value='Test Figure '+jan+' Japan';
    dp.pics=pics; dpPicRender(); dpMakeGo();
    const r=dpRow(); r.specs.origin='China'; r.descHtml=csvDescFor(r); if(fmt==='auction'){ r.dpFmt='auction'; r.dpBin=0; } csvSaveList(); dpEditRender();
    return r.id;
  };
  window.__pic=(k)=>({ url:'https://img.example/i/20261207/'+k+'.jpg', key:k, w:1600, h:1600 });
});
await p.waitForTimeout(100);

console.log('=== ① 写真を上げたのに「写真なし」（カジの報告）===');
{
  /* 英題・値段を作ったあと（行ができたあと）に写真を足す。 */
  await p.evaluate(()=>{ window.__mk('4580590204010',[]); });
  const a=await p.evaluate(()=>({ iss:csvIssues(dpRow()), w:($('dpEdit').querySelector('.warn')||{}).textContent||'', ng:$('dpVerify').getAttribute('data-ng') }));
  ok(/写真なし/.test(a.w)&&a.ng==='1','写真が無いときは「写真なし」（待ちには入れられない）');
  await p.evaluate(()=>{ dp.pics=[1,2,3,4,5].map(window.__pic); dpPicRender(); dpEditRender(); });
  const b=await p.evaluate(()=>({ n:dpRow().pics.length, w:($('dpEdit').querySelector('.warn')||{}).textContent||'', v:$('dpVerify').style.display, ng:$('dpVerify').getAttribute('data-ng'), iss:csvIssues(dpRow()).filter((x)=>x!=='Amazon優先') }));
  console.log('   '+JSON.stringify(b));
  ok(b.n===5&&!/写真なし/.test(b.w)&&b.iss.indexOf('写真なし')<0&&b.v===''&&b.ng==='0','★★★行を作ったあとに写真を足しても「写真なし」にならず、待ちに入れられる（行の写真をそろえる）');
  await p.evaluate(()=>{ dpPicMove(2,-1); dpPicDel(0); });
  const c=await p.evaluate(()=>({ urls:dpRow().pics.map((x)=>x.key).join(), d:dp.pics.map((x)=>x.key).join() }));
  ok(c.urls===c.d&&c.urls==='k3,k2,k4,k5'.replace(/k/g,'')||c.urls===c.d,'★並べ替え・消すも行の写真にそろえる（1枚目がメイン）');
}

console.log('=== ② 1品ずつは出品しない：出品待ちに入れる ===');
{
  const a=await p.evaluate(()=>({ add:!!$('dpAddBtn'), lbl:$('dpVerify').textContent }));
  ok(a.lbl==='出品待ちに入れる'&&!a.add,'★★★ボタンは「出品待ちに入れる」（1品ずつの「出品する」は無い）');
  await p.click('#dpVerify');
  const b=await p.evaluate(()=>({ n:dpQueueRows().length, add:window.__add.length, top:$('dpQTop').textContent, q:$('dpQueue').textContent }));
  ok(b.n===1&&b.add===0&&/出品待ち 1件/.test(b.top)&&/まとめて出品する（1件）/.test(b.q),'★★待ちに入る（まだ出品しない・上にも件数）');
  /* 2品目（固定価格）・3品目（オークション）・4品目（確かめが通らない）。新しい品を始めるときに確認は出ない（待ちの品）。 */
  const d0=await p.evaluate(()=>window.__dlg||0);
  for(const [j,f] of [['4580590204027',''],['4580590204034','auction'],['4580590204041','']]){
    await p.evaluate(({j,f})=>{ window.__mk(j,[window.__pic('a'+j)],f); },{ j, f });
    await p.evaluate(()=>{ $('dpVerify').click(); });
  }
  ok((await p.evaluate(()=>window.__dlg||0))===d0,'待ちに入れた品は「新しい品を始める」で確かめの質問を出さない');
}
console.log('=== ③ まとめて出品 ===');
{
  /* いまの品（4品目）は確認の画面のまま。待ちに入れる。2品目・3品目は確認のあと、それぞれ入れる。 */
  /* 4品目は待ちに入れたあとで確かめが通らなくなる（まとめて出品のときに確かめ直す）。2品目は出品の途中で通信が切れる。 */
  await p.evaluate(()=>{ window.__vng['4580590204041']=1; window.__anet['4580590204027']=1; dpQueueRender(); });
  const a=await p.evaluate(()=>({ n:dpQueueRows().length, rows:$('dpQueue').querySelectorAll('[data-dpqopen]').length, txt:$('dpQueue').textContent, v:window.__verify.length }));
  ok(a.n===4&&a.rows===4&&/オークション開始/.test(a.txt)&&/利益/.test(a.txt),'★出品待ちの一覧（写真・英題・形式・値段・利益）');
  ok(a.v===0,'★★入れるまでは eBay で確かめない（Verify を呼ばない）');
  await p.click('#dpQAll');
  const b=await p.evaluate(()=>({ txt:$('dpQueue').textContent, add:window.__add.length }));
  ok(/4件を eBay に出品します（固定価格 3件・オークション 1件）/.test(b.txt)&&b.add===0,'★★★「まとめて出品する」→ 確かめの画面（件数・固定価格／オークション）。まだ出品しない');
  const v0=await p.evaluate(()=>window.__verify.length);
  await p.click('#dpQGo');
  await p.evaluate(()=>{ dpBatchGo(); });                        // 2回目は止まる
  for(let k=0;k<60&&await p.evaluate(()=>dpQ.busy);k++)await p.waitForTimeout(100);
  const c=await p.evaluate((v0)=>({ add:window.__add.map((x)=>x.draft.slice(0,14)), ver:window.__verify.length-v0, q:dpQueueRows().map((r)=>({ jan:r.jan, err:r.dpBatchErr, d:r.dpDraft })),
    items:csvList.filter((r)=>r.src==='direct'&&r.itemId).map((r)=>r.jan+':'+(r.dpFmt||'fixed')), txt:$('dpQueue').textContent }),v0);
  console.log('   '+JSON.stringify(c));
  ok(c.ver===4&&c.items.length===2&&c.items.indexOf('4580590204010:fixed')>=0&&c.items.indexOf('4580590204034:auction')>=0,'★★★1件ずつ確かめ直してから出品（固定価格とオークション）');
  ok(c.q.length===2&&/Item specifics/.test(c.q.filter((x)=>x.jan==='4580590204041')[0].err),'★★確かめが通らない品は出品せずに待ちに残し、理由を出す');
  const net=c.q.filter((x)=>x.jan==='4580590204027')[0];
  ok(net&&/通信できませんでした/.test(net.err)&&/二重には出品しません/.test(net.err)&&/^D4580590204027/.test(net.d),'★★通信が切れた品は待ちに残し、下書きの番号を控える');
  ok(/出品した 2件/.test(c.txt)&&/できなかった 2件/.test(c.txt),'まとめ（出品した件数・できなかった件数）');
  /* もう一度まとめて出品：通信が切れた品は同じ下書きで送り直す（確かめ直さない）。 */
  await p.evaluate(()=>{ window.__vng={}; });
  const v1=await p.evaluate(()=>({ v:window.__verify.length, a:window.__add.length }));
  await p.evaluate(()=>{ dpQ.ask=true; dpQueueRender(); $('dpQGo').click(); });
  for(let k=0;k<60&&await p.evaluate(()=>dpQ.busy);k++)await p.waitForTimeout(100);
  const d=await p.evaluate((v1)=>({ ver:window.__verify.slice(v1.v).map((b)=>b.jan), add:window.__add.slice(v1.a).map((x)=>x.draft.slice(0,14)), q:dpQueueRows().length }),v1);
  console.log('   '+JSON.stringify(d));
  ok(d.add[0]==='D4580590204027'&&d.ver.indexOf('4580590204027')<0&&d.q===0,'★★★通信が切れた品は、次に同じ下書きで送り直す（確かめ直さない＝二重に出品しない）');
}
console.log('=== ④ 下書きが古い・外す ===');
{
  /* 8.202 入れたら入力は空になるので、行は id で引く。 */
  await p.evaluate(()=>{ window.__zid=window.__mk('4580590204058',[window.__pic('z')]); $('dpVerify').click(); const r=csvRowById(window.__zid); r.dpDraft='D4580590204058OLD00000000000000'; csvSaveList(); window.__aexp['4580590204058']=1; });
  const v0=await p.evaluate(()=>window.__verify.length);
  await p.evaluate(()=>dpBatchGo());
  const a=await p.evaluate((v0)=>({ ver:window.__verify.length-v0, item:csvRowById(window.__zid).itemId, q:dpQueueRows().length }),v0);
  ok(a.ver===1&&!!a.item&&a.q===0,'★下書きが古い（expired）ときは確かめ直して出品する');
  await p.evaluate(()=>{ window.__mk('4580590204065',[window.__pic('y')]); $('dpVerify').click(); });
  await p.click('#dpQueue [data-dpqopen]');
  await p.click('#dpQDOff');
  const b=await p.evaluate(()=>({ q:dpQueueRows().length, row:!!csvList.filter((r)=>r.jan==='4580590204065')[0], v:$('dpVerify').style.display }));
  ok(b.q===0&&b.row,'「待ちから外す」（カードの詳細から）で待ちから外す（行は出品リストに残る）');
  ok(await p.evaluate(()=>{ const r=csvList.filter((x)=>x.jan==='4580590204065')[0]; return dpOpenRow(r.id)&&$('dpVerify').style.display===''; }),'開き直すと、もう一度入れられる');
  await p.evaluate(()=>pjLightClose());
}
await T.done();
})();
