/* 画面：ポーチ・ケース類の新しい出品を止める（8.256・12/28 カジの依頼）。 */
const { harness } = require('./lib');
const T = harness('画面：ポーチ・ケース類の新しい出品を止める（8.256）'), ok = T.ok;
(async()=>{
const p=await T.open(); await p.waitForTimeout(300);
const v=await p.evaluate(()=>{
  const c={ jan:'4961818041363', sha:'X', idx:0, kishu:'NS2H', name:'キルティングミディアムポーチ for Nintendo Switch 2', cond:'新品', wholesale:2000, stock:5, ship_days:1, pics_ok:2 };
  const g=Object.assign({},c,{ jan:'4961818041370', name:'Joy-Con 2 TPUカバー' });
  const row=(o)=>Object.assign({ id:'a', src:'mw', buySource:'mw', dropship:true, jan:c.jan, cat:'171831', titleEn:'HORI Quilted Medium Pouch for Nintendo Switch 2', titleJa:c.name, specs:{}, itemId:'', price:80, floor:70, qty:1, condId:1000 },o||{});
  const H=(r)=>csvIssues(r).some(x=>x===PJP.CASE_HOLD_WHY), o={};
  o.def=$('dutyCaseHold').value; o.keep=CSV_CFG_IDS.indexOf('dutyCaseHold')>=0||ADV_CATRULE.indexOf('dutyCaseHold')>=0;
  o.push=[mwPushWhy(c)===PJP.CASE_HOLD_WHY,mwPushWhy(g)===PJP.CASE_HOLD_WHY];
  o.iss=[H(row()),H(row({ itemId:'123456789012' })),H(row({ titleEn:'Joy-Con 2 TPU Cover', titleJa:'TPUカバー' })),H(row({ buySource:'', dropship:false, src:'sedori' }))];
  csvList=[row({ descHtml:'<div>x</div>' })]; o.exp=csvExportSplit(null).rows.length;
  mwRows=[c,g]; const pc=mwPicCand(); o.pic=[!!pc.ok[c.jan],!!pc.ok[g.jan]];
  $('dutyCaseHold').value='off'; o.off=[H(row()),mwPushWhy(c)===PJP.CASE_HOLD_WHY]; $('dutyCaseHold').value='on'; csvList=[]; mwRows=[];
  return o; });
console.log('   '+JSON.stringify(v));
ok(v.def==='on','既定は「止める」');
ok(v.push[0]&&!v.push[1],'★★★候補から出品リストに入れない（カバーは今までどおり）');
ok(v.iss[0]&&!v.iss[2]&&v.iss[3]&&v.exp===0,'★★★書き出し・API・有在庫の出品の直前にも止める');
ok(!v.iss[1],'★★出品中の行は止めない');
ok(!v.pic[0]&&v.pic[1],'止めている品の写真は取りに行かない');
ok(!v.off[0]&&!v.off[1],'⚙「止めない」で元に戻る');
await T.done();
})();
