/* Worker：今の推奨売値より高い出品と、米国あての送料を下げたときの影響（8.228「price check」・読むだけ）
   ・ゲームソフトとそれ以外に分けて、今の推奨売値より高い出品の件数と、差の大きい上位
   ・米国あての請求送料を $15 → $13 にしたとき、今の売値で米国あての利益が下限利益を割る出品の件数（設定は変えない）
   ・eBay にも D1 の出品にも書かない。一覧は社内の Discord だけ
   ・「compete why <下4桁> <公開鍵>」は下4桁だけで1件の記録を引く（読むだけ）
   **eBay・Discord に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import PR from '../shared/pricing.js';
import { dutyApplyText } from '../proxy-sync/d1-diag.mjs';
import { competeWhyArg, competeWhySql, competeArg, competeSalesSql, competeLpSql, competeMwCostSql, lpImgUrlOk, cardStaleArg, cardStaleSql } from '../proxy-sync/compete-diag.mjs';
const T=harness('Worker：推奨売値より高い出品・送料を下げたときの影響（8.228）');
const ok=T.ok;
const { T:W }=await loadWorker('pricecheck');

const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:'6', feeTax:10, fixed:0.40, pack:100, shipCharge:15, usTaxRate:8,
  baseProfit:600, linkRate:9, saleRate:9, targetMode:'auto', taxRefund:true, stampDisc:true, dutyShip:false, mwShipFee:176 };
const S=W.pricingS(ST,160);

let posts=[], ebay=0, allowEbay=false, revised=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/discord/.test(url)){ posts.push(String(o.body||'')); return new Response(null,{status:204}); }
  if(/ebay/.test(url)){
    ebay++;
    if(!allowEbay) throw new Error('eBay には行かない');
    if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
    const body=String(o.body||''), name=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    revised.push({ name, body });
    if(name==='ReviseFixedPriceItem') return new Response('<R><Ack>Success</Ack><ItemID>'+((/<ItemID>(\d+)/.exec(body)||[])[1]||'')+'</ItemID></R>',{ status:200 });
    throw new Error('ほかの呼び出しはしない: '+name);
  }
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({});
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:ST })).run();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('fx.usdjpy',?1,'x')`).bind(JSON.stringify({ rate:160, at:new Date().toISOString() })).run().catch(()=>{});

const recJ=PR.priceFor(PR.forOrigin(S,'JP',true),2200,150,0).price, recOld=PR.priceFor(S,2200,150,0).price, recFig=PR.priceFor(S,3000,400,0).price;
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

console.log('\n=== ④の2 compete sales（MW で仕入れた品の販売の記録・読むだけ）===');
ok(competeArg('compete sales '+pub).op==='sales','★「compete sales <公開鍵>」を受け付ける');
const ss=competeSalesSql();
ok(Object.values(ss).every((x)=>/^SELECT /.test(x)&&!/\b(UPDATE|DELETE|INSERT|DROP|ALTER)\b/i.test(x))&&!/tracking|buyer|address/i.test(Object.values(ss).join(' ')),'★★読むだけ・追跡番号や購入者の情報は引かない');
for(const k of Object.keys(ss)){
  let e='';
  try { await env.DB.prepare(ss[k]).all(); } catch(x){ e=String(x&&x.message||x); }
  ok(!e,'問い合わせが通る：sales '+k+(e?' '+e:''));
}

console.log('\n=== ⑤ 再調達中なのに在庫がありそうなゲームソフト（数えるだけ）===');
const env2=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
await env2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`).bind(JSON.stringify({ at:new Date().toISOString(), settings:ST })).run();
await env2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('fx.usdjpy',?1,'x')`).bind(JSON.stringify({ rate:160, at:new Date().toISOString() })).run().catch(()=>{});
const SJ=PR.forOrigin(S,'JP',true);
const amzRec=PR.priceFor(SJ,3039,160,0).price, costRec=PR.priceFor(SJ,2200,160,0), costFloor=costRec.floor;
console.log('   Amazon 最安値で $'+amzRec+'・仕入 2,200円で $'+costRec.price+'（最低利益の線 $'+costFloor+'）');
const rs=[
  { id:'600000000573', sku:'mwgame-20261120-N-B0RS000001-2200', cost:2200, qty:5, price:37.56, duty:'JP', amzd:1, bo:1, dec:29.07 },
  { id:'600000000002', sku:'game-20261001-N-B0RS000002-2500', cost:2500, qty:1, price:40, fba:2 },
  { id:'600000000003', sku:'game-20261001-N-B0RS000003-2500', cost:2500, qty:1, price:40, hand:1 },
  { id:'600000000004', sku:'game-20261001-N-B0RS000004-2500', cost:2500, qty:1, price:40 },
  { id:'600000000005', sku:'game-20261001-N-B0RS000005-2500', cost:2500, qty:1, price:40, nors:1 },
  { id:'610000000573', sku:'mwgame-20261120-N-B0RS000006-2200', cost:2200, qty:0, price:37.56 },
];
for(const [n,x] of rs.entries()){
  const asin='B0RS'+String(n+1).padStart(6,'0');
  await env2.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,cost_yen,restocking,restock_price,fba_available,fba_seen_at,on_hand,amazon_lowest,amazon_lowest_at,ebay_bo,ebay_bo_decline,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,?5,?6,160,?7,?8,?6,?9,'x',?10,3039,?11,?12,?13,'x')`)
    .bind(asin,'RS '+x.id.slice(-4),x.id,x.sku,x.qty,x.price,x.cost,x.nors?0:1,x.fba||0,x.hand||0,new Date().toISOString(),x.bo||null,x.dec||null).run();
  await env2.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at,origin,title) VALUES (?1,'139973','x','Japan',?2)`).bind(x.id,'RS '+x.id.slice(-4)).run();
  if(x.duty) await env2.DB.prepare(`INSERT INTO duty_o (asin,cond,origin,item_id,at) VALUES (?1,'new','JP',?2,'x')`).bind(asin,x.id).run();
  if(x.amzd) await env2.DB.prepare(`INSERT INTO amz_drop (asin,cond,at,why,created_at) VALUES (?1,'new','x','在庫の根拠がないので Amazon 無在庫にしました','x')`).bind(asin).run();
}
posts=[];
const R2=(await W.jobPriceCheck(env2,Date.now(),13)).L;
console.log('   '+JSON.stringify(Object.assign({},R2.rs,{ rows:R2.rs.rows.map((x)=>x.item_id.slice(-4)+':'+x.kind+':'+x.crec) })));
ok(R2.rs.n===4&&R2.rs.hit===3&&R2.rs.fba===1&&R2.rs.hand===1&&R2.rs.mw===1&&R2.rs.other===1,'★★★再調達中のゲームソフトのうち、FBA に在庫・手元の印・MW で仕入れた品（SKU が mwgame-）を数える（FBA で仕入れて売り切れた品は入れない）');
const r573=R2.rs.rows.find((x)=>x.item_id==='600000000573');
ok(r573&&r573.crec===costRec.price&&r573.cost===2200&&r573.qty===5&&r573.amzd===1&&r573.sku==='mwgame-20261120-N-B0RS000001-2200','★★★仕入値（2,200円）で計算した推奨売値・SKU・数量・Amazon 無在庫の印');
ok(/再調達中なのに在庫がありそうな出品 3件/.test(posts.join('\n'))&&/600000000573/.test(posts.join('\n'))&&/mwgame-20261120-N-B0RS000001-2200/.test(posts.join('\n'))&&/直していません/.test(posts.join('\n')),'★★社内の Discord に一覧（ItemID・SKU・数量・今の売値 → 仕入値の推奨売値）・直さない');
const pl2=JSON.parse((await env2.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.PRICE_CHECK_LAST).first()).v);
const ln2=dutyApplyText({ 'price.check.last':JSON.stringify(pl2) }).join('\n');
ok(/在庫がありそうな出品 3件/.test(ln2)&&!/600000000|mwgame|RS /.test(ln2),'★★ログは件数だけ');
ok(Number((await env2.DB.prepare(`SELECT restocking FROM items WHERE ebay_item_id='600000000002'`).first()).restocking)===1,'★数えるだけ（再調達中は外さない）');

console.log('\n=== ⑥ restock off …0573（1件だけ直す）===');
posts=[]; allowEbay=true; revised=[];
let ro=await W.jobRestockOff(env2,'0573',Date.now());
console.log('   '+JSON.stringify(ro));
ok(ro.ok&&ro.lowered&&ro.item_id==='600000000573'&&ro.to===costRec.price&&ro.from===37.56,'★★★下4桁で1件に決まる（数量0の出品は数えない）・仕入 2,200円・⚙のまま・日本製の計算の推奨売値に下げる');
const rv=revised.find((x)=>x.name==='ReviseFixedPriceItem');
const sent=Number((/<StartPrice[^>]*>([\d.]+)</.exec(rv.body)||[])[1]||0), minBo=Number((/<MinimumBestOfferPrice[^>]*>([\d.]+)</.exec(rv.body)||[])[1]||0);
ok(Math.abs(sent-costRec.price)<0.001&&Math.abs(minBo-costFloor)<0.001&&minBo<sent,'★★★eBay に送る売値と、ベストオファーの自動拒否額＝最低利益の線');
const i573=await env2.DB.prepare(`SELECT * FROM items WHERE ebay_item_id='600000000573'`).first();
ok(Number(i573.restocking)===0&&i573.restock_price===null&&Number(i573.on_hand)===1&&Math.abs(i573.ebay_price-costRec.price)<0.001&&Math.abs(i573.ebay_bo_decline-costFloor)<0.001,'★★★pj：再調達中を外し・手元在庫の印・売値と自動拒否額');
ok(!(await env2.DB.prepare(`SELECT 1 AS x FROM amz_drop WHERE asin='B0RS000001'`).first()),'★★Amazon 無在庫の印も外す（売れても「Amazon で買って送る」と知らせない）');
ok(Number((await env2.DB.prepare(`SELECT restocking FROM items WHERE ebay_item_id='600000000002'`).first()).restocking)===1&&revised.filter((x)=>x.name==='ReviseFixedPriceItem').length===1,'★★ほかの出品には触らない');
ok(/restock off/.test(posts.join('\n'))&&/600000000573/.test(posts.join('\n'))&&new RegExp('\\$'+costRec.price.toFixed(2).replace('.','\\.')).test(posts.join('\n')),'★★社内の Discord に結果');
const ln3=dutyApplyText({ 'restock.off.last':(await env2.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.RESTOCK_OFF_LAST).first()).v }).join('\n');
console.log('   '+ln3);
ok(/restock off …0573/.test(ln3)&&/下げました/.test(ln3)&&!/60000000|\$/.test(ln3),'★★ログは下4桁だけ（売値も出さない）');
revised=[];
ro=await W.jobRestockOff(env2,'0573',Date.now());
ok(!ro.ok&&/再調達中ではありません/.test(ro.why)&&!revised.length,'★★二度目は何もしない');
await env2.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,cost_yen,restocking,updated_at) VALUES ('B0RSDUP','new','ebay','dup','700000000003','x',1,40,160,2500,1,'x')`).run();
revised=[];
ro=await W.jobRestockOff(env2,'0003',Date.now());
ok(!ro.ok&&/2件/.test(ro.why)&&!revised.length,'★★★下4桁が同じ出品が2件あれば何もしない');
await env2.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES ('600000000004','手','x','x')`).run();
ro=await W.jobRestockOff(env2,'0004',Date.now());
ok(!ro.ok&&/手で直した/.test(ro.why),'★★手で直した出品は触らない');
allowEbay=false;
{
  const lq=competeLpSql();
  ok(competeArg('compete lp '+pub).op==='lp'&&competeArg('compete lpx '+pub)===null,'★ compete lp を受け付ける');
  ok(Object.values(lq).every((x)=>/^SELECT /.test(x)&&!/\b(UPDATE|DELETE|INSERT|DROP|ALTER)\b/i.test(x))&&/status='Shipped'/.test(lq.fee)&&/fee_base/.test(lq.fee)&&/sub_post/.test(lq.post)&&/pos=0/.test(lq.img),'★★ LP の材料は読むだけ（発送済みの品の手数料・リストの値段・1枚目の画像）');
  ok(!/wholesale/.test(JSON.stringify(lq)),'★★卸値の列は読まない');
  ok(lpImgUrlOk('https://pj-img.x.workers.dev/i/12345678/0123abcd-0123-4567-89ab-0123456789ab.jpg')&&!lpImgUrlOk('https://example.com/products/1/2/3.jpg')&&!lpImgUrlOk('http://pj-img.x/i/12345678/0123abcd-0123-4567-89ab-0123456789ab.jpg'),'★★画像は pj-img の公開 URL の形だけ取りに行く');
}
{
  /* 8.235 compete mwcost：出品中の W- の仕入値の見直しの材料（読むだけ・同じ JAN の MW の行は全部）。 */
  const e=await makeEnv();
  await e.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,updated_at) VALUES ('B0MWC1','new','ebay','t','800000000001','W-4528272010344',1,28.68,'x')`).run();
  const mwr=(sha,idx,w,stk,pick)=>e.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,wholesale,stock,ship_days,row_hash,pick,seen_at,created_at) VALUES ('4528272010344',?1,?2,?3,?4,1,'h',?5,'x','x')`).bind(sha,idx,w,stk,pick).run();
  await mwr('A1',0,1443,0,1); await mwr('B2',0,2521,7,0);
  await e.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,wholesale,stock,ship_days,row_hash,pick,seen_at,created_at) VALUES ('4900000000999','A1',0,100,5,1,'h',1,'x','x')`).run();
  const sq=competeMwCostSql(), rs={};
  let allOk=true;
  for(const k of Object.keys(sq)){ try{ rs[k]=(await e.DB.prepare(sq[k]).all()).results; }catch(err){ allOk=false; console.log('   ',k,err.message); } }
  ok(competeArg('compete mwcost '+pub).op==='mwcost','★ compete mwcost を受け付ける');
  ok(allOk&&Object.values(sq).every((x)=>/^SELECT /.test(x)&&!/\b(UPDATE|DELETE|INSERT|DROP|ALTER)\b/i.test(x)),'★★★読むだけ（どの文も今の表で読める）');
  ok(rs.items.length===1&&rs.mw.length===2&&rs.mw.some((r)=>r.stock===7&&r.pick===0),'★★★出品中の W- の JAN だけ・同じ JAN の MW の行は在庫0・選ばれていない行も全部');
}
{
  /* 8.233 card stale：Amazon の値段の日時が14日より古いカードを数える（組み立てた日時で見る）。 */
  const e=await makeEnv();
  const D=(n)=>new Date(Date.now()-n*86400000).toISOString();
  const amz=async(jan,at,asin)=>e.DB.prepare(`INSERT INTO mw_amz (jan,asin,price_at,created_at) VALUES (?1,?2,?3,?4)`).bind(jan,asin===undefined?'B0X'+jan.slice(-4):asin,at,D(0)).run();
  const post=async(jan,plan,at,ed,o)=>e.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,at,edited_at,sold_out,off_at,created_at) VALUES (?1,'c-'||?2,?2,?3,?4,?5,?6,?7,?4)`)
    .bind(jan,plan,(o&&o.gone)?'':'m'+jan+plan,at,ed||null,(o&&o.so)?1:0,(o&&o.off)||null).run();
  await amz('4900000000001',D(1)); await amz('4900000000002',D(20)); await amz('4900000000003',null,''); await amz('4900000000004',D(12));
  await post('4900000000001','light',D(2),D(0.5));          // 新しい
  await post('4900000000002','light',D(2),D(0.2));          // 20日前の値段で書き換えた → 消えている
  await post('4900000000002','premium',D(30),null);         // 20日前の値段で30日前に送った → いまは出ている（次の書き換えで消える）
  await post('4900000000003','light',D(1),null);            // 値段の日時なし → 消えている
  await post('4900000000004','light',D(1),null);            // 12日 → あと3日以内
  await post('4900000000002','standard',D(1),null,{ so:1 });// 完売
  await post('4900000000002','monitor',D(1),null,{ off:D(1) });  // 受付終了（数えない）
  await post('4900000000004','monitor',D(1),null,{ gone:1 });    // 消したカード（数えない）
  const sq=cardStaleSql(14), rs={};
  for(const k of Object.keys(sq))rs[k]=(await e.DB.prepare(sq[k]).all()).results;
  const m=rs.sum[0];
  console.log('   '+JSON.stringify(m));
  ok(cardStaleArg('card stale')&&!cardStaleArg('card stale x')&&competeArg('card stale')===null,'★ card stale を受け付ける（ほかの指示とまじらない）');
  ok(m.n===6&&m.sold_out===1&&m.gone_now===3&&m.gone_sale===2&&m.no_at===1,'★★★出ているカード6枚のうち、組み立てたときに14日を過ぎていた（か日時なしの）3枚（完売を除くと2枚）');
  ok(m.gone_next===4&&m.soon3===1&&m.jans_old===2&&m.jans_no_asin===1,'★★次に書き換えると消える枚数・あと3日で消える枚数・ASIN の無い品');
  ok(rs.plan.find((x)=>x.plan==='premium').gone===0&&rs.plan.find((x)=>x.plan==='light').gone===2,'★プランごとの枚数');
  ok(Object.values(sq).every((x)=>/^SELECT /.test(x)&&!/\b(UPDATE|DELETE|INSERT|DROP|ALTER)\b/i.test(x)),'★★読むだけ');
}
T.done();
