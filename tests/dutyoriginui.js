/* 画面：関税を原産国で分ける・作業 PC で先に出す品（8.225・カジの決定・12/14）
   ・⚙「関税を原産国で分ける」（既定 入）。Japan の品は米国あての関税 0%・Zonos ¥799
   ・出品リストの行：ゲームソフト（139973）は Japan・原産国が China なら今までの計算
   ・MW の候補：機種がゲームソフトなら Japan
   ・先に出す品（pj-sync の mw.prio）：候補一覧の先頭・売値は「推奨売値。ただし相手の売値−$1 でも利益が下限利益（¥600）以上なら、その値段」 */
const { harness } = require('./lib');
const T = harness('画面：関税を原産国で分ける・先に出す品（8.225）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.waitForTimeout(300);
console.log('=== ① ⚙ と出品リストの行 ===');
let v=await p.evaluate(()=>{
  $('fx').value='160.36'; $('baseProfit').value='600'; $('linkRate').value='9'; $('shipCharge').value='15.00'; $('mwShipFee').value='176';
  const on=$('dutyOrigin').value;
  const jp=csvPriceFor(10000,150,0,'JP').price, no=csvPriceFor(10000,150,0,'').price;
  $('dutyOrigin').value='off';
  const off=csvPriceFor(10000,150,0,'JP').price;
  $('dutyOrigin').value='on';
  return { on, jp, no, off,
    g:csvOriginOf({ cat:'139973', specs:{} }), gc:csvOriginOf({ cat:'139973', specs:{ origin:'China' } }),
    f:csvOriginOf({ cat:'261068', specs:{ origin:'China' } }), fj:csvOriginOf({ cat:'261068', specs:{ origin:'Japan' } }), fn:csvOriginOf({ cat:'261068', specs:{} }),
    mw:mwOriginOf({ kishu:'NS' }), mh:mwOriginOf({ kishu:'NSHD' }), ma:mwOriginOf({ kishu:'accessory' }),
    keys:(document.documentElement.outerHTML.match(/'dutyKinds','dutyOrigin'/g)||[]).length };
});
console.log('   '+JSON.stringify(v));
ok(v.on==='on','★★⚙「関税を原産国で分ける」は既定 入');
ok(v.jp<v.no&&v.off===v.no,'★★★Japan の推奨売値は下がる・切なら今までの計算');
/* 12/24 Japan の 0% はゲームソフトだけ。ゲームソフトでない品は Japan でも通常の式（値付けの原産国は空）。 */
ok(v.g==='JP'&&v.gc==='JP'&&v.f===''&&v.fj===''&&v.fn==='','★★出品リストの行：ゲームソフトは Japan（CSV も Japan で出す）・ゲームソフトでない品は Japan でも通常の式（12/24）');
ok(v.mw==='JP'&&v.mh===''&&v.ma==='','★MW の候補：機種がソフトなら Japan・ハード・周辺機器は今までの計算');
ok(v.keys===2,'⚙の値は端末の保存・pj-sync との同期の両方に入る');
v=await p.evaluate(()=>{
  const old={ cat:'139973', specs:{}, itemId:'123456789012' };
  const nw={ cat:'139973', specs:{} };
  const a=csvPriceOrigin(old), b=csvPriceOrigin(nw); nw.itemId='223456789012';
  return { a, b, c:csvPriceOrigin(nw), stamp:nw.dutyO, oldStamp:!!old.dutyO };
});
ok(v.a===''&&!v.oldStamp,'★★★この版より前に出品した行（ItemID あり・印なし）は今までの計算（今出ている品の売値は変えない）');
ok(v.b==='JP'&&v.stamp===1&&v.c==='JP','★★出品前に値付けした行は印を付け、出品したあとも同じ計算（今までの計算に戻って値上げしない）');

console.log('\n=== ② 先に出す品（mw.prio）：並びと売値 ===');
v=await p.evaluate(()=>{
  $('mwNoGate').checked=true;
  const base={ sha:'M200', cond:'新品', stock:5, ship_days:0, ship_text:'即日', list_price:8000, pics_ok:1, pics_n:1, mkt_n:0, asin:'' };
  const a=Object.assign({},base,{ jan:'4560221911548', kishu:'NS', name:'ゲーム A', mw_name:'ゲーム A', wholesale:5832 });
  const b=Object.assign({},base,{ jan:'4902370554380', kishu:'NS', name:'ゲーム B', mw_name:'ゲーム B', wholesale:5856 });
  const c=Object.assign({},base,{ jan:'4902370550001', kishu:'NS', name:'ゲーム C', mw_name:'ゲーム C', wholesale:3000 });
  const recA=mwRec(a), recB=mwRec(b);
  /* A：相手の売値が推奨より十分高い → 推奨売値のまま。B：相手の売値−$1 でも利益 ¥600 以上 → 相手−$1。 */
  const totA=Math.round((recA.price+15+30)*100)/100;
  const m=PJP.model(csvOriginS(pricingSettings(),'JP'),{ cost:recB.cost, weight:recB.weight, flat:0 });
  let lo=1,hi=1000; for(let k=0;k<60;k++){ const mid=(lo+hi)/2; if(Math.min(m.zoneProfit(mid,4).profit,m.zoneProfit(mid,m.basisZone).profit)>=650)hi=mid; else lo=mid; }
  const totB=Math.round((hi+15+1)*100)/100;           // 相手−$1−送料$15 で利益 ¥650 くらい
  const totC=5;                                         // 相手がとても安い → 推奨売値のまま
  const d=Object.assign({},base,{ jan:'4902370550002', kishu:'NS', name:'ゲーム D', mw_name:'ゲーム D', wholesale:2000 });
  const rows=mwPrioSort([d,c,a,b],{ by:{ '4560221911548':totA, '4902370554380':totB, '4902370550001':totC }, until:'2099-01-01T00:00:00.000Z' });
  const order=rows.map((r)=>r.jan.slice(-4));
  mwRows=rows;
  const pics=[{ url:'https://x/i/1.jpg', w:600, h:600 }];
  const ra=mwListRow(a,pics,0), rb=mwListRow(b,pics,1), rc=mwListRow(c,pics,2);
  const pk=mwPushPick().take.map((r)=>r.jan.slice(-4));
  return { order, pk, n:mwPrioN(), recA:recA.price, recB:recB.price, totB,
    a:{ mode:ra.priceMode, price:ra.price, start:csvStartPrice(ra), prio:ra.mwPrio, up:ra.mwSellUp },
    b:{ mode:rb.priceMode, sold:rb.sold, start:csvStartPrice(rb), prof:csvMktProfitAt(rb,csvStartPrice(rb)) },
    c:{ mode:rc.priceMode, start:csvStartPrice(rc), prio:rc.mwPrio } };
});
console.log('   '+JSON.stringify(v));
ok(v.n===3&&v.order.join()==='0001,1548,4380,0002','★★先に出す品は候補一覧の先頭（それぞれの中は今までの並び）');
ok(v.pk.join()==='0001,1548,4380,0002','★★出品リストにも先に出す品から入れる（無在庫の上限で切られるのは後ろ）');
ok(v.a.mode===''&&Math.abs(v.a.start-v.recA)<0.01&&v.a.prio===1&&v.a.up===0,'★★★相手の売値が高い品：推奨売値（相場の97%に上げない）');
ok(v.b.mode==='sold'&&Math.abs(v.b.sold-(v.totB-1))<0.01&&v.b.start<v.recB&&v.b.prof>=600,'★★★相手の売値−$1 でも利益 ¥600 以上なら、その値段（推奨より安い）');
ok(v.c.mode===''&&v.c.prio===1,'★★相手の売値−$1 だと利益 ¥600 に届かないなら推奨売値のまま');
v=await p.evaluate(()=>{ mwPrioSort([],null); return { n:mwPrioN() }; });
ok(v.n===0,'pj-sync が返さなければ（期限切れ・未設定）今までどおり');
console.log('\n=== 12/24 ⚙ 通常の式の切り替え（日付・率・金額）===');
v=await p.evaluate(()=>{
  const a=pricingSettings(), pa=csvPriceFor(3000,400,0,'').price;
  $('dutyNewAt').value='2020-01-01';
  const b=pricingSettings(), pb=csvPriceFor(3000,400,0,'').price;
  $('dutyNewFee').value='900';
  const c=pricingSettings(), pc=csvPriceFor(3000,400,0,'').price, g=csvPriceFor(3000,150,0,'JP').price;
  $('dutyNewAt').value=''; $('dutyNewFee').value='';
  return { a:[a.dutyNew,a.usDutyFixed], b:[b.dutyNew,b.usDutyFixed,b.usDutyRate], c:[c.usDutyFixed], pa, pb, pc, g, gFix:PJP.forOrigin(c,'JP',true).usDutyFixed };
});
console.log('   '+JSON.stringify(v));
ok(v.a[0]===false&&v.b[0]===true&&v.b[1]===799&&Math.abs(v.b[2]-0.125*1.1015)<1e-9,'★★★⚙ の日付を過ぎたら 12.5%＋（¥799＋関税の10.15%）・それまでは今までの式');
ok(v.pb>v.pa&&v.pc>v.pb&&v.c[0]===900,'★★⚙ の金額を変えると推奨売値も変わる');
ok(v.gFix===900,'★Japan のゲームソフトの手数料も ⚙ の手数料の固定分');
await T.done();
})();
