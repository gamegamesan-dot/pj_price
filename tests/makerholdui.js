/* 画面：⚙「新しい出品を止めるメーカー」（12/23 カジの依頼・キーズファクトリーの原産国を確かめるまで）
   ・既定は「キーズファクトリー,原産国を確認中…」。この端末に控える（⚙の CSV の設定）
   ・MW の候補：メーカー（商品名の末尾の【 】・ページから読んだ名前）が止めるメーカーなら、出品リストに入れない（mwPushWhy）
   ・出品リストの行：まだ出品していない行は「不備」で書き出さない・API でも出さない（csvIssues）。Brand が Keys Factory の行も
   ・出品中の行（ItemID あり）は変えない。ほかのメーカーは今までどおり。⚙ から消せば止めない
   **出品はしない**。通信はすべて作り物。 */
const { harness }=require('./lib');
const T=harness('画面：新しい出品を止めるメーカー（12/23）');
const ok=T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.fetch=async(u)=>new Response(JSON.stringify({ ok:true }),{status:200});
});

console.log('=== ① ⚙ の既定 ===');
{
  const t=await p.evaluate(()=>({ v:$('csvMakerHold').value, cfg:CSV_CFG_IDS.indexOf('csvMakerHold')>=0,
    rows:csvMakerHoldRows().map((x)=>x.maker+'|'+Object.keys(x.brands).join(',')) }));
  console.log('   '+JSON.stringify(t));
  ok(/^キーズファクトリー,原産国を確認中/.test(t.v)&&/中国/.test(t.v),'★★★既定は「キーズファクトリー,原産国を確認中（旧カードポッドは中国…）」');
  ok(t.cfg,'★★この端末に控える（⚙の CSV の設定）');
  ok(t.rows.join()==='キーズファクトリー|keysfactory','★★表のブランド名（Keys Factory）も止める');
}

const base={ sha:'M200', idx:0, kishu:'NS2', list_price:3000, cond:'新品', wholesale:1200, stock:9, note:'', ship_days:0,
  asin:'', amz_low:0, pics_ok:3, release:'2025/01/01', mkt_at:'2026-12-20T00:00:00Z', mkt_n:5, mkt_n_new:5, mkt_low:999 };
const KF=Object.assign({},base,{ jan:'4528272010184', name:'カービィ カードポッド for Nintendo Switch 2【キーズファクトリー 】' });
const OT=Object.assign({},base,{ jan:'4902370550467', name:'ほかの周辺機器 for Nintendo Switch 2【ホリ 】' });

console.log('\n=== ② MW の候補：出品リストに入れない ===');
{
  const t=await p.evaluate(([a,b])=>{ mwRows=[a,b]; return { kf:mwPushWhy(a), ot:mwPushWhy(b) }; },[KF,OT]);
  console.log('   '+JSON.stringify(t));
  ok(/^新しい出品を止めるメーカー（キーズファクトリー）：原産国を確認中/.test(t.kf),'★★★キーズファクトリーの候補は出品リストに入れない（理由を出す）');
  ok(!/止めるメーカー/.test(t.ot),'★★★ほかのメーカーは今までどおり');
}

console.log('\n=== ③ 出品リストの行：まだ出品していない行は書き出さない ===');
{
  const t=await p.evaluate(()=>{
    const row=(o)=>Object.assign({ titleEn:'Keys Factory Card Pod Japan', descHtml:'<p>x</p>', catFixed:true, cat:'171831', src:'mw',
      jan:'4528272010184', titleJa:'カードポッド【キーズファクトリー 】', specs:{}, pics:['a'], itemId:'' },o||{});
    const has=(r)=>csvIssues(r).filter((x)=>/止めるメーカー/.test(x)).length>0;
    return {
      kfNew:has(row()),
      kfLive:has(row({ itemId:'880132512199' })),
      brandOnly:has(row({ titleJa:'カードポッド', jan:'4902370500001', mwMaker:'', specs:{ brand:'Keys Factory' } })),
      other:has(row({ titleJa:'ケース【ホリ 】', jan:'4902370500002', titleEn:'HORI Case', specs:{ brand:'HORI' } })),
      manual:has(row({ titleJa:'カードポッド', jan:'4902370500003', mwMaker:'キーズファクトリー' })),
    };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.kfNew,'★★★まだ出品していないキーズファクトリーの行は「不備」で書き出さない（API でも出さない）');
  ok(!t.kfLive,'★★★出品中の行（ItemID あり）は変えない');
  ok(t.brandOnly,'★★Brand が Keys Factory の行も止める（メーカー名が読めなくても）');
  ok(t.manual,'★カードに手で入れたメーカー名でも止める');
  ok(!t.other,'★★ほかのメーカーは今までどおり');
}

console.log('\n=== ④ ⚙ から消せば止めない ===');
{
  const t=await p.evaluate((a)=>{ $('csvMakerHold').value=''; return { why:mwPushWhy(a), n:csvMakerHoldRows().length }; },KF);
  ok(t.n===0&&!/止めるメーカー/.test(t.why),'★★⚙ の行を消せば、今までどおり出せる');
  const r=await p.evaluate(()=>{ $('csvMakerHold').dispatchEvent(new Event('input',{bubbles:true})); return true; });
  await p.waitForTimeout(400);
  await p.reload(); await p.waitForTimeout(1200);
  const v=await p.evaluate(()=>$('csvMakerHold').value);
  ok(v==='','★★空にした ⚙ は、開き直しても空のまま（既定に戻さない）');
}
await T.done();
})();
