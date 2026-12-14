/* Worker＋診断：Amazon の注文ごとの売上明細を読む（8.230・カジの依頼・読むだけ）
   ・d1-diag の「compete fin <暗号文>」が注文番号を amz.fin.kick に置く（ログには件数だけ）
   ・15分ごとの回が、注文の状態（getOrder）・明細（getOrderItems）・売上明細（Finances）を6件ずつ読んで amz.fin.last に控える
   ・Finances の権限が無い（403）なら止めて理由を残す
   ・Amazon に書かない（GET だけ）・購入者の情報は読まない
   **Amazon に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import { competeArg, competeFinOf, competeFinSql, competeBox, competeOpen, competeKey, competeSalesSql } from '../proxy-sync/compete-diag.mjs';
import { dutyApplyText } from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker＋診断：Amazon の売上明細を読む（8.230）');
const ok=T.ok;
const { T:W }=await loadWorker('amzfin');
W.SP_GAP.getOrder=0; W.SP_GAP.getOrderItems=0; W.SP_GAP.listFinancialEventsByOrderId=0;

console.log('=== ① 注文番号は暗号文の中だけ ===');
const key=competeKey('secret');
const ids=['250-0000000-0000001','250-0000000-0000002','250-0000000-0000003','249-0000000-0000004','249-0000000-0000005','503-0000000-0000006','503-0000000-0000007'];
const box=competeBox({ orders: ids.concat(['bad', ids[0]]) }, key);
ok(competeArg('compete fin '+box).op==='fin','★「compete fin <暗号文>」を受け付ける');
const v=competeFinOf(competeOpen(box,key),'2026-12-14T00:00:00.000Z');
ok(v.ids.length===7&&v.ids[0]===ids[0]&&v.i===0,'★★注文番号の形だけ通す・重ねない');
ok(/INSERT INTO sync_state/.test(competeFinSql(v))&&/amz\.fin\.kick/.test(competeFinSql(v)),'印を置く SQL');
ok(/amz\.fin\.last/.test(competeSalesSql().fin),'★販売結果の材料（compete sales）に売上明細の控えも入れる');

console.log('\n=== ② 15分ごとの回で6件ずつ読む ===');
const env=makeEnv({ LWA_CLIENT_ID:'ci', LWA_CLIENT_SECRET:'cs', LWA_REFRESH_TOKEN:'rt', SP_SELLER_ID:'A1SELLER9999' });
let calls=[], finDeny=false;
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/o2\/token/.test(url)) return new Response(JSON.stringify({access_token:'t',expires_in:3600}),{status:200});
  if(/sellingpartnerapi/.test(url)){
    calls.push({ url, m:o.method||'GET' });
    const id=(/orders\/([0-9-]+)/.exec(url)||[])[1]||'';
    if(/financialEvents/.test(url)){
      if(finDeny) return new Response(JSON.stringify({ errors:[{ code:'Unauthorized', message:'Access to requested resource is denied.' }] }),{status:403});
      return new Response(JSON.stringify({ payload:{ FinancialEvents:{ ShipmentEventList:[{ AmazonOrderId:id, PostedDate:'2026-12-10T00:00:00Z',
        ShipmentItemList:[{ SellerSKU:'game-X', QuantityShipped:1,
          ItemChargeList:[{ ChargeType:'Principal', ChargeAmount:{ CurrencyCode:'JPY', CurrencyAmount:5428 } }],
          ItemFeeList:[{ FeeType:'Commission', FeeAmount:{ CurrencyCode:'JPY', CurrencyAmount:-814 } },{ FeeType:'FBAPerUnitFulfillmentFee', FeeAmount:{ CurrencyCode:'JPY', CurrencyAmount:-318 } }] }] }],
        RefundEventList:[] } } }),{status:200});
    }
    if(/orderItems/.test(url)) return new Response(JSON.stringify({ payload:{ OrderItems:[{ OrderItemId:'1', SellerSKU:'game-X', ASIN:'B0X', QuantityOrdered:1, ItemPrice:{ CurrencyCode:'JPY', Amount:'5428' } }] } }),{status:200});
    return new Response(JSON.stringify({ payload:{ AmazonOrderId:id, OrderStatus:id.endsWith('6')?'Pending':'Shipped', PurchaseDate:'2026-12-08T00:00:00Z', LastUpdateDate:'2026-12-09T00:00:00Z',
      PaymentMethod:id.endsWith('6')?'CVS':'Other', PaymentMethodDetails:id.endsWith('6')?['CVS']:['Standard'], FulfillmentChannel:'AFN', SalesChannel:'Amazon.co.jp', OrderTotal:{ CurrencyCode:'JPY', Amount:'5428' },
      BuyerInfo:{ BuyerEmail:'should-not-keep@example.com' } } }),{status:200});
  }
  throw new Error('外へ出てはいけない: '+url);
};
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('amz.fin.kick',?1,'x')`).bind(JSON.stringify(v)).run();
let r=await W.jobAmzFinTick(env);
ok(r.phase==='read'&&r.i===6&&r.n===7,'★★1回目は6件まで読んで続きを残す');
r=await W.jobAmzFinTick(env);
ok(r.phase==='done'&&r.fin_ok===7,'★★2回目で読み終える');
ok(calls.every((c)=>c.m==='GET'),'★★★Amazon には GET だけ（書かない）');
const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='amz.fin.last'`).first()).v);
const r6=last.rows.find((x)=>x.id.endsWith('6')), r1=last.rows[0];
console.log('   '+JSON.stringify(r1).slice(0,400));
ok(r1.status==='Shipped'&&r1.lines[0].amount===5428&&r1.fin.ship[0].items[0].charges[0].amt===5428&&r1.fin.ship[0].items[0].fees.map((f)=>f.type+':'+f.amt).join()==='Commission:-814,FBAPerUnitFulfillmentFee:-318',
  '★★★売れた値段（Principal）と手数料の内訳（販売手数料・FBA 手数料）');
ok(r6.status==='Pending'&&r6.pay==='CVS'&&r6.pay_d.join()==='CVS','★★注文の状態と支払い方法（発送前の注文が何を待っているか）');
ok(!/should-not-keep/.test(JSON.stringify(last)),'★★★購入者の情報は控えない');
ok(!(await env.DB.prepare(`SELECT 1 AS x FROM sync_state WHERE k='amz.fin.kick'`).first()),'読み終えたら印を消す');
const ln=dutyApplyText({ 'amz.fin.last':JSON.stringify(last) }).join('\n');
console.log('   '+ln);
ok(/7／7件を読んだ・売上明細が取れた 7件/.test(ln)&&!/250-|249-|503-|5428/.test(ln),'★★ログは件数だけ（注文番号・金額は出さない）');

console.log('\n=== ③ 権限が無ければ止める ===');
finDeny=true; calls=[];
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('amz.fin.kick',?1,'x')`).bind(JSON.stringify(competeFinOf({ orders:ids },'2026-12-14T00:00:00.000Z'))).run();
r=await W.jobAmzFinTick(env);
const l2=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='amz.fin.last'`).first()).v);
ok(r.phase==='done'&&!r.ok&&/権限がありません/.test(l2.err)&&l2.read===1,'★★★403 なら1件目で止めて理由を残す（残りは読まない）');
const ln2=dutyApplyText({ 'amz.fin.last':JSON.stringify(l2) }).join('\n');
ok(/権限がありません/.test(ln2),'★ログに止まった理由');
T.done();
