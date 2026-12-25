/* 画面：関税の直しを適用した出品（8.227・カジの決定・12/14）
   ・pj-sync が duty_o='JP' を返した出品（ゲームソフトの値下げを適用した出品）は、出品CSV タブの見直しも
     売値の自動反映の目標も Japan の計算（今までの計算の目標を送って上げ戻さない）
   ・印の無い出品は今までの計算のまま（ゲーム以外の Japan の品は下げない） */
const { harness } = require('./lib');
const T = harness('画面：関税の直しを適用した出品（8.227）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.waitForTimeout(300);
const v=await p.evaluate(()=>{
  $('fx').value='160.36'; $('baseProfit').value='600'; $('linkRate').value='9'; $('shipCharge').value='15.00';
  syncData={ at:new Date().toISOString(), items:[
    { asin:'B0A', cond:'new', ebay_item_id:'500000000001', ebay_price:99.99, weight_g:150, cost_yen:10000, duty_o:'JP' },
    { asin:'B0B', cond:'new', ebay_item_id:'500000000002', ebay_price:99.99, weight_g:150, cost_yen:10000 } ] };
  const g={ id:'r1', itemId:'500000000001', cat:'139973', specs:{}, cost:10000, weight:150 };
  const f={ id:'r2', itemId:'500000000002', cat:'261068', specs:{ origin:'Japan' }, cost:10000, weight:150 };
  const S=pricingSettings();
  const t1=PJP.rvTarget(S,syncData.items[0]), t2=PJP.rvTarget(S,syncData.items[1]), tj=PJP.rvTarget(PJP.forOrigin(S,'JP',true),syncData.items[1]);
  const before=csvDutyApplied('500000000001');
  syncData={ at:syncData.at, items:syncData.items.slice(1) };      // 一覧が変わったら作り直す
  const after=csvDutyApplied('500000000001');
  syncData.items.unshift({ asin:'B0A', cond:'new', ebay_item_id:'500000000001', duty_o:'JP' });
  syncData={ at:syncData.at, items:syncData.items.slice() };
  return { o1:csvPriceOrigin(g), o2:csvPriceOrigin(f), t1:t1.rv_want, t2:t2.rv_want, tj:tj.rv_want, before, after, app:APP_V };
});
console.log('   '+JSON.stringify(v));
ok(v.o1==='JP'&&v.o2==='','★★★出品CSV タブ：適用した出品は Japan の計算・印の無い出品（ゲーム以外の Japan）は今までの計算のまま');
ok(v.t1===v.tj&&v.t1<v.t2,'★★★売値の自動反映に送る目標：適用した出品は Japan の計算（今までの計算で上げ戻さない）');
ok(v.before===true&&v.after===false,'★pj-sync の一覧が変わったら見直す');
ok(v.app==='v493','版は v493');
await T.done();
})();
