/* 画面：MW 無在庫の予約品を出品リストに入れない（8.203・カジの報告）

   発売日 2026/12/10 の予約品が eBay で売れてしまった。
   ・⚙「予約品を外す：発売日が今日から [2] 日後以降」（mwPreDays・既定 2）。pj-sync にも送る（候補・毎日の見直しが読む）
   ・mwPushWhy：発売日（空なら備考）が今日（日本時間）＋日数以降・未定の行は「予約品（発売日 …）」で止める
     （pj-sync の /mw/list でも外しているが、画面に残っている古い行の控え）
   ・空欄・「発売中」は今までどおり入れる
   ・「写真が付いた出品候補を出品リストに入れる」でも入らない
   **出品はしない**。通信はすべて作り物。 */
const { harness }=require('./lib');
const T=harness('画面：予約品を出品リストに入れない（8.203）');
const ok=T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });

console.log('=== ① ⚙ mwPreDays ===');
{
  const t=await p.evaluate(()=>{
    const el=$('mwPreDays'), lab=(document.querySelector('label[for="mwPreDays"]')||{}).textContent||'';
    return { has:!!el, v:el&&el.value, lab, push:ADV_AMZCOND.indexOf('mwPreDays')>=0, fn:typeof window.mwPreOf,
      gate:typeof window.mwNoGateOn, ids:['csvMwLoad','csvMwMkt','mwPicIn','mwPicTake','csvMwPush','csvGenAll','csvExport','csvOsAll','csvOsOnly'].every((id)=>document.querySelectorAll('#'+id).length===1) };
  });
  ok(t.has&&t.v==='2','★★★⚙「予約品を外す」があり既定 2日');
  ok(t.push,'★★pj-sync に送る（候補・毎日の見直しが同じ日数を読む）');
  ok(/発売日/.test(t.lab)&&t.fn==='function','何をするかを書く・window.mwPreOf で読める');
  ok(t.gate==='function'&&t.ids,'定期出品の予定タスクが使うボタン・関数はそのまま');
}

/* 候補。日付は今日（日本時間）からの日数で作る。 */
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/mw\/img\?jan=/.test(url))return new Response(JSON.stringify({ ok:true, rows:[{ ok:1, url:'https://img.example/mw/'+url.slice(-13)+'.jpg', w:800, h:800 }] }),{status:200});
    if(/sync\.example/.test(url))return new Response(JSON.stringify({ ok:true }),{status:200});
    return real(u,i);
  };
  const day=(d)=>new Date(Date.now()+9*3600000+d*86400000).toISOString().slice(0,10).replace(/-/g,'/');
  const base={ sha:'M200', idx:0, kishu:'PS5', list_price:8000, cond:'新品', wholesale:3000, stock:9, note:'', ship_days:0,
    asin:'', amz_low:0, pics_ok:3, mkt_at:'2026-12-07T00:00:00Z', mkt_n:5, mkt_n_new:5, mkt_low:999 };
  const mk=(jan,x)=>Object.assign({},base,{ jan, name:'テスト '+jan.slice(-4)+' - PS5' },x||{});
  window.__R=[
    mk('4988601000201',{ release:'2025/01/01' }),                       // 0 発売済み
    mk('4988601000202',{ release:day(1) }),                             // 1 明日
    mk('4988601000203',{ release:day(2) }),                             // 2 2日後（外す）
    mk('4988601000204',{ release:'未定' }),                              // 3 未定（外す）
    mk('4988601000205',{ release:'発売中' }),                            // 4 発売中
    mk('4988601000206',{ release:'' }),                                 // 5 空欄
    mk('4988601000207',{ release:'', note:day(5)+'/(木)発売新作' }),       // 6 備考で5日後（外す）
    mk('4988601000208',{ release:(new Date().getFullYear()+1)+'年3月' }),  // 7 来年の月だけ（外す）
    mk('4988601000209',{ release:day(2), rel_ymd:'' }),                 // 8 pj-sync が読んだ値（rel_ymd）があればそれを使う
  ];
  mwRows=window.__R.slice();
  csvList.length=0; csvSaveList();
});

console.log('=== ② mwPushWhy：予約品は入れない ===');
{
  const t=await p.evaluate(()=>mwRows.map((r)=>mwPushWhy(r)));
  console.log('   '+JSON.stringify(t.map((x)=>x.slice(0,30))));
  ok(t[0]===''&&t[1]===''&&t[4]===''&&t[5]==='','★★★発売済み・明日発売・発売中・空欄は今までどおり入れられる');
  ok(/^予約品（発売日 \d{4}\/\d{2}\/\d{2}）/.test(t[2])&&/予約品（発売日 未定）/.test(t[3]),'★★★2日後・未定は「予約品」で止める');
  ok(/^予約品/.test(t[6])&&/^予約品/.test(t[7]),'★★備考の発売日・日の無い「来年3月」（月末）も止める');
  ok(t[8]==='','pj-sync が読んだ値（rel_ymd）があればそれを使う');
}

console.log('=== ③ 「写真が付いた出品候補を出品リストに入れる」 ===');
{
  await p.evaluate(()=>{ mwPushRun(); });
  await p.waitForTimeout(800);
  const t=await p.evaluate(()=>csvList.map((r)=>r.jan.slice(-2)).sort());
  console.log('   '+JSON.stringify(t));
  ok(JSON.stringify(t)===JSON.stringify(['01','02','05','06','09']),'★★★予約品は出品リストに入らない');
}

console.log('=== ④ ⚙ の日数を変える ===');
{
  const t=await p.evaluate(()=>{
    $('mwPreDays').value='11'; const a=mwRows.map((r)=>mwPushWhy(r)?1:0);
    $('mwPreDays').value='0'; const b=mwPushWhy(mwRows[1]);
    $('mwPreDays').value=''; const c=mwPushWhy(mwRows[2]);
    $('mwPreDays').value='2';
    return { a, b, c };
  });
  ok(t.a[2]===0&&t.a[6]===0&&t.a[3]===1&&t.a[7]===1,'★★11日なら 2日後・備考の5日後は入れられる（未定・来年は止める）');
  ok(/^予約品/.test(t.b),'0日なら明日発売も止める');
  ok(/^予約品/.test(t.c),'空欄なら既定の 2日');
}

T.done();
})();
