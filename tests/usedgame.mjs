/* 中古のゲームソフトだけ利益の決まりを別にする（8.264・カジの依頼 2027/1/2）
   ・⚙ usedGameBase（下限利益）・usedGameRate（仕入への連動率）。空なら共通の値のまま
   ・中古＝new・loose 以外（カートリッジのみも）。ゲームかは eBay のカテゴリ → 無ければ SKU の種類
   ・関税の直し（duty_o）と重ねて使える・何度通しても同じ */
import fs from 'node:fs';
import { harness, loadWorker } from './lib.mjs';
import PR from '../shared/pricing.js';
const T=harness('中古ゲームだけの利益の決まり（8.264）');
const ok=T.ok;
const { T:W }=await loadWorker('usedgame');
const ST={ fx:'162.74', fxc:'2', fee:'13.6', intlFee:'1.35', feeTax:'10', fixed:'0.40', pack:'100', usTaxRate:'8', saleRate:'9',
  baseProfit:'600', linkRate:'9', targetMode:'auto', taxRefund:true, stampDisc:true, autoAdRate:'8' };
const A=W.pricingS(ST,162.74), B=W.pricingS(Object.assign({},ST,{ usedGameBase:'400', usedGameRate:'12' }),162.74);
const R=(o)=>Object.assign({ cond:'used', ebay_cat:'139973', prefix:'GAME', cost_yen:950, weight_g:150, amazon_lowest:950 },o||{});
const px=(S,r)=>PR.recOf(S,r);
console.log('   950円：'+px(A,R()).price+'（¥'+Math.round(px(A,R()).profit)+'）→ '+px(B,R()).price+'（¥'+Math.round(px(B,R()).profit)+'）');
ok(Math.abs(px(B,R()).profit-514)<=2,'★★★中古ゲーム：400＋950×12%＝514円');
ok(Math.abs(px(A,R()).profit-685.5)<=2,'★★空のとき：今までどおり 600＋950×9%');
ok(PR.rowS(A,R())===A,'★空のときは設定をそのまま返す');
ok(px(B,R({ cond:'new' })).price===px(A,R({ cond:'new' })).price,'★★★新品のゲームは変わらない');
ok(px(B,R({ ebay_cat:'261055' })).price===px(A,R({ ebay_cat:'261055' })).price,'★★★中古でもゲーム以外は変わらない');
ok(px(B,R({ cond:'loose' })).price===px(A,R({ cond:'loose' })).price,'★箱なしフィギュアは変わらない');
ok(px(B,R({ cond:'cart' })).price<px(A,R({ cond:'cart' })).price,'★★カートリッジのみも中古ゲーム');
ok(px(B,R({ ebay_cat:'' })).price===px(B,R()).price&&px(B,R({ ebay_cat:'', prefix:'HOBBY' })).price===px(A,R({ ebay_cat:'', prefix:'HOBBY' })).price,'★カテゴリが無ければ SKU の種類で決める');
ok(px(B,R({ cost_yen:8430, duty_o:'JP' })).price>px(A,R({ cost_yen:8430, duty_o:'JP' })).price,'★仕入れ値が高い品は少し上がる（12% が効く）');
{ const s=PR.rowS(B,R({ duty_o:'JP' })); ok(s.origin==='JP'&&s.baseProfit===400&&s.linkRate===12,'★★関税の直しと重ねて使える'); }
{ const s=PR.rowS(B,R()); ok(PR.rowS(s,R())===s&&PR.usedS(s,true)===s,'★何度通しても同じ'); }
{ const s=PR.rowS(PR.settings(Object.assign({},ST,{ usedGameBase:'0' })),R()); ok(s.baseProfit===0&&s.linkRate===9,'★0 は 0 として使う・片方だけでもよい'); }
ok(B.baseProfit===600&&B.linkRate===9,'★共通の設定は書き換えない');
const h=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
ok(/id="usedGameBase"/.test(h)&&/id="usedGameRate"/.test(h)&&(h.match(/'usedGameBase','usedGameRate',/g)||[]).length===2,'★⚙ に2つの欄・端末に控え・pj-sync にも送る');
await T.done();
