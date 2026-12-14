/* Worker：今の推奨売値より高い出品と、米国あての送料を下げたときの影響（8.228「price check」・読むだけ）
   ・ゲームソフトとそれ以外に分けて、今の推奨売値より高い出品の件数と、差の大きい上位
   ・米国あての請求送料を $15 → $13 にしたとき、今の売値で米国あての利益が下限利益を割る出品の件数（設定は変えない）
   ・eBay にも D1 の出品にも書かない。一覧は社内の Discord だけ
   ・「compete why <下4桁> <公開鍵>」は下4桁だけで1件の記録を引く（読むだけ）
   **eBay・Discord に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import PR from '../shared/pricing.js';
import { dutyApplyText } from '../proxy-sync/d1-diag.mjs';
import { competeWhyArg, competeWhySql, competeArg } from '../proxy-sync/compete-diag.mjs';
const T=harness('Worker：推奨売値より高い出品・送料を下げたときの影響（8.228）');
const ok=T.ok;
const { T:W }=await loadWorker('pricecheck');

const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:'6', feeTax:10, fixed:0.40, pack:100, shipCharge:15, usTaxRate:8,
  baseProfit:600, linkRate:9, saleRate:9, targetMode:'auto', taxRefund:true, stampDisc:true, dutyShip:false, mwShipFee:176 };
const S=W.pricingS(ST,160);

let posts=[], ebay=0;
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/discord/.test(url)){ posts.push(String(o.body||'')); return new Response(null,{status:204}); }
  if(/ebay/.test(url)){ ebay++; throw new Error('eBay には行かない'); }
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({});
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:ST })).run();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('fx.usdjpy',?1,'x')`).bind(JSON.stringify({ rate:160, at:new Date().toISOString() })).run().catch(()=>{});

const recJ=PR.priceFor(PR.forOrigin(S,'JP'),2200,150,0).price, recOld=PR.priceFor(S,2200,150,0).price, recFig=PR.priceFor(S,3000,400,0).price;
const p13=PR.model(Object.assign({},S,{ shipCharge:13 }),{ cost:2200, weight:150, flat:0 });
/* 米国あての利益がちょうど下限の少し上になる売値（$15 なら割らない・$13 なら割る）。 */
const m15=PR.model(S,{ cost:3000, weight:400, flat:0 }), c4=m15.zoneCoef(4);
let edge=Math.ceil(((600+c4.rest)/c4.den)*100)/100+0.30;
const rows=[
  { id:'500000000001', cat:'139973', title:'Game JP high', price:recJ+3.62, duty:'JP', cost:2200, w:150 },
  { id:'500000000002', cat:'139973', title:'Game old high', price:recOld+1, cost:2200, w:150 },
  { id:'500000000003', cat:'139973', title:'Game at rec', price:recOld, cost:2200, w:150 },
  { id:'500000000004', cat:'261068', title:'Figure high', price:recFig+5, cost:3000, w:400 },
  { id:'500000000005', cat:'261068', title:'Figure low', price:recFig-1, cost:3000, w:400 },
  { id:'500000000006', cat:'261068', title:'Figure US edge', price:edge, cost:3000, w:400 },
  { id:'500000000007', cat:'139973', title:'Game held', price:99, cost:2200, w:150 },
];
for(const [n,x] of rows.entries()){
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,cost_yen,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,1,?5,?6,?7,'x')`).bind('B0PC'+String(n).padStart(3,'0'),x.title,x.id,'E-'+x.id,x.price,x.w,x.cost).run();
  await env.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at,origin,title) VALUES (?1,?2,'x','Japan',?3)`).bind(x.id,x.cat,x.title).run();
  if(x.duty) await env.DB.prepare(`INSERT INTO duty_o (asin,cond,origin,item_id,at) VALUES (?1,'new','JP',?2,'x')`).bind('B0PC'+String(n).padStart(3,'0'),x.id).run();
}
await env.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES ('500000000007','手で直した','x','x')`).run();
const before=JSON.stringify((await env.DB.prepare(`SELECT ebay_item_id,ebay_price,ebay_qty FROM items ORDER BY ebay_item_id`).all()).results);

console.log('=== ① 推奨売値より高い出品 ===');
const r=await W.jobPriceCheck(env,Date.now(),13);
ok(r.ok,'★回る');
const L=r.L;
console.log('   '+JSON.stringify({ game:[L.game.n,L.game.above], other:[L.other.n,L.other.above], held:L.held, us:L.us }));
ok(L.held===1&&L.game.n===3&&L.other.n===3,'★★手で直した出品は数えない・ゲームソフト（カテゴリ 139973）とそれ以外に分ける');
ok(L.game.above===2&&L.game.top[0].item_id==='500000000001'&&Math.abs(L.game.top[0].gap-3.62)<0.011&&L.game.top[0].jp===1,
  '★★★関税の直しを適用した品は Japan の計算の推奨売値と比べる・差の大きい順');
ok(L.other.above===1&&L.other.top[0].item_id==='500000000004','★★ゲーム以外：今の推奨売値より高い品だけ（推奨以下は入れない）');

console.log('\n=== ② 米国あての送料を $13 にしたとき ===');
const e6=PR.model(S,{ cost:3000, weight:400, flat:0 }).zoneProfit(edge,4).profit, e6b=PR.model(Object.assign({},S,{ shipCharge:13 }),{ cost:3000, weight:400, flat:0 }).zoneProfit(edge,4).profit;
console.log('   境目の品：$15 '+Math.round(e6)+'円 → $13 '+Math.round(e6b)+'円');
ok(e6>=600&&e6b<600,'（前提）境目の品は $15 なら下限を割らず、$13 なら割る');
ok(L.us.newly>=1&&L.us.top.some((x)=>x.item_id==='500000000006'&&x.p1>=600&&x.p2<600)&&L.us.newly_other>=1,'★★★送料を下げると新しく下限を割る出品を数える（利益の円つき）');
ok(L.us.below_new>=L.us.below_now&&L.ship_from===15&&L.ship_to===13,'★割る件数は増える方向だけ・送料の前後を残す');
ok(p13.zoneProfit(recJ,4).profit>0,'（前提）計算できる');

console.log('\n=== ③ 書かない・知らせ ===');
const after=JSON.stringify((await env.DB.prepare(`SELECT ebay_item_id,ebay_price,ebay_qty FROM items ORDER BY ebay_item_id`).all()).results);
ok(before===after&&ebay===0,'★★★読むだけ（売値も数量も変えない・eBay に行かない）');
const st=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='ui.settings'`).first()).v).settings;
ok(Number(st.shipCharge)===15,'★★★送料の設定は変えない');
const txt=posts.join('\n');
ok(/price check/.test(txt)&&/500000000001/.test(txt)&&/Game JP high/.test(txt)&&/500000000006/.test(txt)&&/\$13/.test(txt),'★★社内の Discord：件数と上位の一覧（ItemID・英題・売値）');
const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.PRICE_CHECK_LAST).first()).v);
ok(typeof last.game.top==='number'&&!/Game JP high/.test(JSON.stringify(last)),'★★控え（price.check.last）は件数だけ（英題を残さない）');
const lines=dutyApplyText({ 'price.check.last':JSON.stringify(last) }).join('\n');
console.log('   '+lines);
ok(/ゲームソフト 2／3件/.test(lines)&&/\$15→\$13/.test(lines)&&!/5000000000/.test(lines)&&!/Game/.test(lines),'★★Actions のログは件数だけ');

console.log('\n=== ④ compete why ===');
const pub='AbC_-=';
ok(competeWhyArg('compete why 0573 '+pub).tail==='0573'&&competeWhyArg('compete why 960218970573 '+pub)===null,'★★下4桁だけ受け付ける（ItemID を全部は書かせない）');
ok(competeArg('compete why 0573 '+pub)===null,'★ほかの compete の指示とまじらない');
const sq=competeWhySql('0573');
ok(/LIKE '%0573'/.test(sq.items)&&/settings_log/.test(sq.settings_log)&&/rv_log/.test(sq.rv)&&Object.values(sq).every((x)=>/^SELECT /.test(x)&&!/\b(UPDATE|DELETE|INSERT|DROP|ALTER)\b/i.test(x)),'★★読むだけの問い合わせ');
for(const k of Object.keys(sq)){
  let e='';
  try { await env.DB.prepare(sq[k]).all(); } catch(x){ e=String(x&&x.message||x); }
  ok(!e,'問い合わせが通る：'+k+(e?' '+e:''));
}
T.done();
