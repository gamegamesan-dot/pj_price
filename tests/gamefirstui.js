/* 画面：MW 無在庫はまだ出品していないゲームソフトを先に出す（8.226・カジの決定・12/14）
   ・並び：①先に出す品（mw.prio）②まだ出品していないゲームソフト（Switch／Switch 2／PS5／PS4 のソフト）③今までの順
   ・ソフトかどうかは出品リストのカテゴリ（139973）で見る（周辺機器・本体・ほかの機種は②に入れない）
   ・出品済み（この端末の出品リスト・pj-sync の W-<JAN>）は②に入れない
   ・出品リストに入れる順も同じ（無在庫の上限で切られるのは後ろ）
   ・ゲームソフトの Country of Origin は Japan。パッケージが別の国の表記と分かっている品は手で選んだ国（関税もその国で計算）
   ・出品用の写真は版の印（app=474）を付けて取る（古い画面には pj-sync が渡さない） */
const { harness } = require('./lib');
const T = harness('画面：まだ出品していないゲームソフトを先に出す（8.226）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.waitForTimeout(300);
console.log('=== ① 並び ===');
let v=await p.evaluate(()=>{
  $('mwNoGate').checked=true;
  const base={ sha:'M200', cond:'新品', stock:5, ship_days:0, ship_text:'即日', list_price:8000, pics_ok:1, pics_n:1, mkt_n:0, asin:'' };
  const R=(jan,kishu,name,ws)=>Object.assign({},base,{ jan, kishu, name, mw_name:name, wholesale:ws });
  const rows=[
    R('4900000000011','plushtoy','ぬいぐるみ',1000),
    R('4900000000028','NS','ゲームA',2000),
    R('4900000000035','NSHD','Switch 本体',3000),
    R('4900000000042','P5','ゲームB',2500),
    R('4900000000059','3DS','ゲームC',1500),
    R('4900000000066','NS2','ゲームD 出品済み',2600),
    R('4900000000073','P4','ゲームE',2700),
    R('4900000000080','NS2','ゲームF',2800),
    R('4900000000097','TTBX','カードボックス',900),
  ];
  syncData={ at:new Date().toISOString(), items:[{ ebay_sku:'W-4900000000066', ebay_item_id:'1' }] };
  const out=mwPrioSort(rows.slice(),{ by:{ '4900000000011':30 }, until:'2099-01-01T00:00:00.000Z' });
  mwRows=out;
  const pk=mwPushPick().take.map((r)=>r.jan.slice(-2));
  const html=document.documentElement.outerHTML;
  return { order:out.map((r)=>r.jan.slice(-2)), n:mwGameFirstN, pk,
    soft:{ ns:mwGameFirstOf(rows[1]), hd:mwGameFirstOf(rows[2]), ds:mwGameFirstOf(rows[4]) },
    app:mwAppNum(), appUrl:/\/mw\/img\?jan='\+encodeURIComponent\(String\(r\.jan\)\)\+'&app='\+mwAppNum\(\)/.test(html) };
});
console.log('   '+JSON.stringify(v));
ok(v.order.join()==='11,28,42,73,80,35,59,66,97','★★★①先に出す品 ②まだ出品していないゲームソフト（NS・P5・P4・NS2）③今までの順');
ok(v.n===4,'★まだ出品していないゲームソフトの件数（候補一覧の知らせに出す）');
ok(v.soft.ns&&!v.soft.hd&&!v.soft.ds,'★★本体・周辺機器（NSHD）・ほかの機種（3DS）は②に入れない');
/* 12/25 TTBX（97・相場 未調査）は相場で黒字の品だけなので入れない（8.251）。 */
ok(v.pk.join()==='11,28,42,73,80,35,59','★★出品リストに入れる順も同じ・pj-sync で出品済みの W-（66）と相場の無い TTBX（97）は入れない');
ok(Number(v.app)>=474&&v.appUrl,'★★出品用の写真は版の印（app=474 以上）を付けて取る');

console.log('\n=== ② ゲームソフトの Country of Origin ===');
v=await p.evaluate(()=>{
  $('fx').value='160.36'; $('baseProfit').value='600'; $('linkRate').value='9'; $('shipCharge').value='15.00';
  const r={ id:'g1', cat:'139973', specs:{}, jan:'4900000000028', cost:5000, weight:150 };
  const a={ o:csvGameOrigin(r), c:csvOriginOf(r), sel:csvOriginSelect(r) };
  r.specs={ origin:'China', originManual:true };
  const b={ o:csvGameOrigin(r), c:csvOriginOf(r), sel:csvOriginSelect(r) };
  r.specs={ origin:'China', originMaker:true };
  const c={ o:csvGameOrigin(r), c:csvOriginOf(r) };
  return { a, b, c };
});
console.log('   '+JSON.stringify({ a:[v.a.o,v.a.c], b:[v.b.o,v.b.c], c:[v.c.o,v.c.c] }));
ok(v.a.o==='Japan'&&v.a.c==='JP'&&/Japan（ゲームソフトの既定）/.test(v.a.sel),'★★★ゲームソフトは既定で Japan（関税 0%）');
ok(v.b.o==='China'&&v.b.c==='CN'&&/selected>原産国：China/.test(v.b.sel),'★★パッケージが別の国の表記と分かって手で選んだ品は、その国（関税もその国で計算）');
ok(v.c.o==='Japan'&&v.c.c==='JP','★メーカーの表の既定（人が選んでいない値）ではゲームソフトを変えない');
await T.done();
})();
