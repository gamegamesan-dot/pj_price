/* 画面：FBA に在庫が戻った数量0の出品を戻す（8.212・カジの報告・12/11）
   ・販売連携タブ「FBA に在庫が戻った数量0の出品を見る」→ pj-sync の GET /pb/back の一覧（ItemID・FBA の販売可能・戻す数量・0にした日時と理由・写真の紐づけ）
   ・「数量を戻す」（確認つき）→ POST /pb/back。まとめて戻すときは confirm:true（10件まで）
   ・⚙「FBA に在庫が戻ったら数量を自動で戻す」（既定 切・pj-sync が読む）
   **出品は変えない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：FBA に在庫が戻った数量0の出品を戻す（8.212）');
const ok = T.ok;
(async()=>{
const p=await T.open();
const dialogs=[];
p.on('dialog',async d=>{ dialogs.push(d.message()); await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__posts=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/pb\/back/.test(url)&&(!o.method||o.method==='GET'))return res({ ok:true, n:3, need:2, rows:[
      { item_id:'168874750603', asin:'B01G1JR1B4', title:'Dragon Ball Fusions 3DS', fba:4, qty_to:2, zero_jst:'11/20 13:08', zero_why:'寝かせる', mode:'', eps:0, ext:1, back_n:1 },
      { item_id:'168874750604', asin:'B0000X3C36', title:'Some Game', fba:1, qty_to:1, zero_jst:'11/20 13:08', zero_why:'寝かせる', mode:'', eps:1, ext:0, back_n:0 },
      { item_id:'178526386729', asin:'B0000XVQF3', title:'Other Game', fba:1, qty_to:1, zero_jst:'11/16 22:08', zero_why:'寝かせる', mode:'', eps:0, ext:null, back_n:0 } ] });
    if(/\/pb\/back/.test(url)){ window.__posts.push(body);
      return res({ ok:true, n:body.item_ids.length, done:body.item_ids.length, items:body.item_ids.map((id)=>({ item_id:id, done:id!=='178526386729', pics:id==='168874750603'?'switched':'ok',
        error:id==='178526386729'?'写真を eBay 保管に入れ替えられません（数量は戻していません）':'' })) }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
});

console.log('=== ① 一覧 ===');
{
  await p.evaluate(()=>{ $('syncPbBackLoad').click(); });
  await p.waitForFunction(()=>$('syncPbBackList').querySelectorAll('[data-pbbackgo]').length===3,null,{ timeout:5000 });
  const t=await p.evaluate(()=>({ txt:$('syncPbBackList').textContent, all:!!$('syncPbBackAll') }));
  ok(/3件/.test(t.txt)&&/168874750603/.test(t.txt)&&/FBA 販売可能 4・戻す数量 2/.test(t.txt),'★★★FBA に在庫が戻った数量0の出品（ItemID・FBA の販売可能・戻す数量）');
  ok(/11\/20 13:08 に0（寝かせる）/.test(t.txt)&&/写真の紐づけあり（戻す前に入れ替えます）/.test(t.txt),'★0にした日時と理由・写真の紐づけ');
  ok(t.all,'2件以上ならまとめて戻すボタン');
}

console.log('=== ② 1件を戻す（確認つき） ===');
{
  dialogs.length=0;
  await p.evaluate(()=>{ document.querySelector('[data-pbbackgo="168874750603"]').click(); });
  await p.waitForFunction(()=>window.__posts.length===1,null,{ timeout:3000 });
  await p.waitForTimeout(100);
  const t=await p.evaluate(()=>({ post:window.__posts[0], txt:$('syncPbBackList').textContent, n:$('syncPbBackList').querySelectorAll('[data-pbbackgo]').length }));
  ok(dialogs.length===1&&/1件の eBay の数量を戻します（売値は変えません）/.test(dialogs[0])&&/数量 2/.test(dialogs[0]),'★★確認を出す（戻す数量）');
  ok(JSON.stringify(t.post)==='{"item_ids":["168874750603"],"confirm":false}','★★POST /pb/back に1件（confirm なし）');
  ok(/数量を戻した 1件/.test(t.txt)&&/写真を eBay 保管に入れ替えてから/.test(t.txt)&&t.n===2,'★戻した出品は一覧から消え、写真を入れ替えたことも出す');
}

console.log('=== ③ まとめて戻す（confirm:true）・戻せなかった理由 ===');
{
  await p.evaluate(()=>{ $('syncPbBackAll').click(); });
  await p.waitForFunction(()=>window.__posts.length===2,null,{ timeout:3000 });
  await p.waitForTimeout(100);
  const t=await p.evaluate(()=>({ post:window.__posts[1], txt:$('syncPbBackList').textContent }));
  ok(t.post.confirm===true&&t.post.item_ids.length===2,'★★まとめて戻すときは confirm:true');
  ok(/戻せなかった 1件：178526386729 写真を eBay 保管に入れ替えられません/.test(t.txt),'★戻せなかった出品は理由を出す');
}

console.log('=== ④ ⚙・管理者だけ ===');
{
  const t=await p.evaluate(()=>({ cb:!!$('pbBackAuto')&&$('pbBackAuto').type==='checkbox', def:$('pbBackAuto').checked, adv:ADV_AMZCHK.indexOf('pbBackAuto')>=0, cfg:CSV_CFG_IDS.indexOf('pbBackAuto')>=0 }));
  ok(t.cb&&t.def===false&&t.adv&&t.cfg,'★★⚙「FBA に在庫が戻ったら数量を自動で戻す」（既定 切・pj-sync に送る）');
  await p.evaluate(()=>{ syncRole='staff'; roleApply(); document.body.classList.add('staff'); });
  ok(await p.evaluate(()=>getComputedStyle($('syncPbBack')).display==='none'),'作業者の端末には出さない');
}
await T.done();
})();
