/* 画面：スマホで出品の欄の整理（8.235・カジの依頼）

   「開発の途中で使わなくなった項目・不要な項目を出さない」の1回目（スマホで出品の欄）。
   ・JAN なし（写真で探す）：押したらカメラ → 撮ったらそのまま探す（tests/photoidui.js で見る）
   ・いちばん上の使い方の文は「説明」に畳む（既定は閉じる・開けば今までの文・開閉は端末に覚える）
   ・「pj-sync の設定：入（画面の⚙と同じ）」は出さない。pj-sync 側と画面の⚙が食い違っているときだけ赤で出す
   機能は消していない（出す・出さないだけ）。pj-sync への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の欄の整理（8.235）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__srv={ ebayDirectOn:true };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'2026-12-16T01:00:00.000Z', settings:Object.assign({},window.__srv) });
    if(/sync\.example/.test(url))return res({ ok:true, rows:[] });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; dpShow();
});
await p.waitForTimeout(200);

console.log('=== ① 使い方の文は「説明」に畳む ===');
{
  const t=await p.evaluate(()=>{ const d=document.querySelector('#dpBox details.exp[data-exp="dpHow"]');
    const n=d&&d.querySelector('.note2');
    return { has:!!d, open:d&&d.open, sum:d&&d.querySelector('summary').textContent, txt:n?n.textContent:'',
      h:d?Math.round(d.getBoundingClientRect().height):-1 }; });
  console.log('   '+JSON.stringify({ open:t.open, h:t.h }));
  ok(t.has&&t.open===false&&/説明/.test(t.sum),'★★★使い方の文は「説明」に畳んである（既定は閉じる＝「説明 ▸」の1行だけ）');
  ok(t.h>0&&t.h<40&&/JAN を撮る → 仕入れ値 → 写真/.test(t.txt)&&/せどりすとの取り込みと CSV はこれまでどおり使えます/.test(t.txt),'★★文そのものは消していない（開けば今までの文）');
  await p.click('#dpBox details.exp[data-exp="dpHow"] > summary');
  await p.waitForTimeout(150);                         // 開閉の知らせ（toggle）は少し遅れて届く
  const o=await p.evaluate(()=>{ const d=document.querySelector('#dpBox details.exp[data-exp="dpHow"]');
    return { open:d.open, shown:d.getBoundingClientRect().height>60, st:JSON.parse(localStorage.getItem('pj:exp:v1')||'{}').dpHow }; });
  ok(o.open&&o.shown&&o.st===1,'★開くと読める・開いたことを端末に覚える（ほかの「説明」と同じ仕組み）');
  await p.click('#dpBox details.exp[data-exp="dpHow"] > summary');
  await p.waitForTimeout(150);
  const c=await p.evaluate(()=>JSON.parse(localStorage.getItem('pj:exp:v1')||'{}').dpHow);
  ok(c===undefined,'閉じたら覚えも消す');
}

console.log('=== ② pj-sync 側の⚙の値：同じなら出さない・食い違いだけ赤で出す ===');
{
  await p.evaluate(()=>dpSrvCheck());
  await p.waitForTimeout(150);
  const a=await p.evaluate(()=>({ d:$('dpSrvNote').style.display, t:$('dpSrvNote').textContent, v:dpSrv&&dpSrv.v, vis:!!$('dpSrvNote').getClientRects().length }));
  ok(a.v===true&&a.d==='none'&&a.t===''&&a.vis===false,'★★★同じ（pj-sync も入・画面も入）なら行を出さない');
  await p.evaluate(()=>{ window.__srv={ ebayDirectOn:false }; return dpSrvCheck(); });
  await p.waitForTimeout(150);
  const b=await p.evaluate(()=>({ d:$('dpSrvNote').style.display, t:$('dpSrvNote').textContent, c:$('dpSrvNote').style.color, vis:!!$('dpSrvNote').getClientRects().length }));
  ok(b.d===''&&b.vis&&/⚠ pj-sync の設定：切（画面の⚙は入）/.test(b.t)&&/送り直します/.test(b.t)&&/bad/.test(b.c),'★★★食い違っているとき（pj-sync 切・画面 入）は今までどおり赤で出す');
  await p.evaluate(()=>{ window.__srv={}; return dpSrvCheck(); });
  await p.waitForTimeout(150);
  const n=await p.evaluate(()=>({ d:$('dpSrvNote').style.display, t:$('dpSrvNote').textContent }));
  ok(n.d===''&&/まだ届いていません/.test(n.t),'★★pj-sync にまだ届いていないときも出す');
  await p.evaluate(()=>{ window.__srv={ ebayDirectOn:true }; return dpSrvCheck(); });
  await p.waitForTimeout(150);
  const e=await p.evaluate(()=>({ d:$('dpSrvNote').style.display, t:$('dpSrvNote').textContent }));
  ok(e.d==='none'&&e.t==='','★そろったら、また出さなくなる');
}

console.log('=== ③ いちばん上：見出しのすぐ下が「① JAN」のボタンになる（スマホの幅）===');
{
  const t=await p.evaluate(()=>{ const y=(el)=>Math.round(el.getBoundingClientRect().top);
    return { head:y($('dpBox').querySelector('.h')), jan:y($('dpJanCam')), ph:y($('dpPhOpen')), w:document.documentElement.scrollWidth }; });
  console.log('   '+JSON.stringify(t));
  ok(t.jan-t.head<150,'★★見出しから「📷 JANを撮る」まで 150px 以内（説明の文と確かめの行のぶん詰まった）');
  ok(t.w<=390,'横にはみ出さない');
}

T.done();
})();
