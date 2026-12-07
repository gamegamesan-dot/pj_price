/* 画面：⚙「相場を見ずに出す」（mwNoGate・既定オン）（8.195・カジの決定 2026-12-08）

   ・window.mwNoGateOn() で読める（定期出品の予定タスクがこの関数で方式を見分ける）。pj-sync にも送る
   ・入：mwPushWhy で後回し（high）・未調査（none）・調べられなかった（err）を理由に止めない。
         写真なし・商品違いの疑い・値段を出せない・配送ポリシーで間に合わない、は今までどおり止める
   ・「写真が付いた出品候補を出品リストに入れる」もこれらの行を入れる
   ・売値は目標利益の売値。相場の97%のほうが高いときだけ上げる（相場に合わせて下げない）
   ・切：今までどおり
   **出品はしない**。通信はすべて作り物。 */
const { harness }=require('./lib');
const T=harness('画面：相場を見ずに出す（8.195）');
const ok=T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });

console.log('=== ① ⚙ と mwNoGateOn() ===');
{
  const t=await p.evaluate(()=>{
    const el=$('mwNoGate'), lab=(document.querySelector('label[for="mwNoGate"]')||{}).textContent||'';
    return { has:!!el, on:!!(el&&el.checked), fn:typeof window.mwNoGateOn, v:window.mwNoGateOn(), lab,
      chk:csvCfgChecks().indexOf('mwNoGate')>=0 };
  });
  ok(t.has&&t.on&&t.fn==='function'&&t.v===true,'★★★⚙「相場を見ずに出す」があり既定オン・window.mwNoGateOn() が true');
  ok(t.chk,'★この端末に控え、pj-sync にも送る（段取り D が読む）');
  ok(/115%/.test(t.lab)&&/97%/.test(t.lab),'何をするか（115%で止めない・売値の決め方）を書く');
}

/* 候補：ok・後回し・未調査・調べられなかった・写真なし（後回し）・商品違いの疑い。 */
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/mw\/img\?jan=/.test(url))return new Response(JSON.stringify({ ok:true, rows:[{ ok:1, url:'https://img.example/mw/'+url.slice(-13)+'.jpg', w:800, h:800 }] }),{status:200});
    if(/sync\.example/.test(url))return new Response(JSON.stringify({ ok:true }),{status:200});
    return real(u,i);
  };
  const base={ sha:'M200', idx:0, kishu:'PS5', list_price:8000, cond:'新品', wholesale:3000, stock:9, note:'', ship_days:0,
    asin:'', amz_low:0, pics_ok:3, release:'2025/01/01' };
  const mk=(jan,x)=>Object.assign({},base,{ jan, name:'テスト '+jan.slice(-4)+' - PS5' },x||{});
  window.__R=[
    mk('4988601000101',{ mkt_at:'2026-12-07T00:00:00Z', mkt_n:5, mkt_n_new:5, mkt_low:999 }),             // 出品候補（相場が高い）
    mk('4988601000102',{ mkt_at:'2026-12-07T00:00:00Z', mkt_n:5, mkt_n_new:5, mkt_low:5 }),               // 後回し（相場の115%超）
    mk('4988601000103'),                                                                                  // 未調査
    mk('4988601000104',{ mkt_at:'2026-12-07T00:00:00Z', mkt_err:'browse_429' }),                         // 調べられなかった
    mk('4988601000105',{ mkt_at:'2026-12-07T00:00:00Z', mkt_n:5, mkt_n_new:5, mkt_low:5, pics_ok:0 }),     // 写真なし
  ];
  mwRows=window.__R.slice();
  csvList.length=0; csvSaveList();
});

console.log('=== ② 入：後回し・未調査・調べられなかったでは止めない ===');
{
  const t=await p.evaluate(()=>{
    const w=(i)=>mwPushWhy(mwRows[i]);
    const j=(i)=>mwMktJudge(mwRows[i],mwRec(mwRows[i])).k;
    return { k:[0,1,2,3,4].map(j), why:[0,1,2,3,4].map(w), btn:mwPushBtn(mwRows[1]), cand:Object.keys(mwPicCand().ok).length };
  });
  console.log('   '+JSON.stringify(t.k)+' '+JSON.stringify(t.why));
  ok(t.k[1]==='high'&&t.k[2]==='none'&&t.k[3]==='err','区分（mwMktJudge）はそのまま：後回し・未調査・調べられなかった');
  ok(t.why[0]===''&&t.why[1]===''&&t.why[2]===''&&t.why[3]==='','★★★入：後回し・未調査・調べられなかった行も出品リストに入れられる');
  ok(/写真なし/.test(t.why[4]),'★写真なしは今までどおり止める');
  ok(/出品リストに入れる/.test(t.btn),'後回しの行にも「出品リストに入れる」ボタン');
  ok(t.cand===5,'写真を取る候補にも入る（後回し・未調査・調べられなかった）');
}

console.log('=== ③ 「写真が付いた出品候補を出品リストに入れる」・売値 ===');
{
  await p.evaluate(()=>{ mwPushRun(); });
  await p.waitForTimeout(800);
  const t=await p.evaluate(()=>{
    const by={}; csvList.forEach((r)=>{ by[r.jan]=r; });
    const rec=(jan)=>mwRec(window.__R.filter((r)=>r.jan===jan)[0]);
    const sell=(jan)=>mwSell(window.__R.filter((r)=>r.jan===jan)[0],rec(jan));
    return { n:csvList.length, jans:csvList.map((r)=>r.jan.slice(-4)),
      hi:{ price:csvStartPrice(by['4988601000102']), mode:by['4988601000102'].priceMode||'', target:rec('4988601000102').price },
      ok:{ price:csvStartPrice(by['4988601000101']), target:rec('4988601000101').price, sell:sell('4988601000101').price },
      none:{ price:csvStartPrice(by['4988601000103']), target:rec('4988601000103').price } };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.n===4&&t.jans.indexOf('0105')<0,'★★★写真のある4件（後回し・未調査・調べられなかったも）を入れる・写真なしは入れない');
  ok(t.hi.mode===''&&Math.abs(t.hi.price-t.hi.target)<0.01,'★★後回しの行：目標利益の売値（相場に合わせて下げない）');
  ok(t.ok.sell>t.ok.target&&Math.abs(t.ok.price-t.ok.sell)<0.01,'★相場が取れていて相場の97%のほうが高いときだけ上げる');
  ok(Math.abs(t.none.price-t.none.target)<0.01,'未調査の行は目標利益の売値');
}

console.log('=== ④ 切：今までどおり ===');
{
  const t=await p.evaluate(()=>{
    $('mwNoGate').checked=false; $('mwNoGate').dispatchEvent(new Event('change'));
    csvList.length=0; csvSaveList();
    return { v:window.mwNoGateOn(), why:[1,2,3].map((i)=>mwPushWhy(mwRows[i])), btn:mwPushBtn(mwRows[1]), cand:Object.keys(mwPicCand().ok).length };
  });
  console.log('   '+JSON.stringify(t.why));
  ok(t.v===false&&/後回し/.test(t.why[0])&&/まだ調べていません/.test(t.why[1])&&/調べられませんでした/.test(t.why[2]),'★★切：後回し・未調査・調べられなかったで止める（今までどおり）');
  ok(t.btn===''&&t.cand===1,'切：後回しの行にはボタンを出さない・写真の候補は①②だけ（ここでは出品候補の1件）');
  await p.evaluate(()=>{ $('mwNoGate').checked=true; $('mwNoGate').dispatchEvent(new Event('change')); });
}

console.log('=== ⑤ 外の作業が使う ID・関数はそのまま ===');
{
  const s=await p.evaluate(()=>({
    uniq:['csvMwLoad','csvMwMkt','mwPicIn','mwPicTake','csvMwPush','csvGenAll','csvExport','csvOsAll','csvOsOnly','mwNoGate'].every((id)=>document.querySelectorAll('#'+id).length===1),
    fns:['csvDeleteRows','csvPageGo','csvSaveList','mwMktJudge','mwRec','mwPicNgOf','mwNoGateOn'].every((f)=>typeof window[f]==='function') }));
  ok(s.uniq&&s.fns,'csvMwPush・mwMktJudge などはそのまま');
}
await T.done();
})();
