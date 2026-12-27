/* shared/amcd.js と pj-sync：amiibo と CD-GM の決まり（8.253・12/27 カジの依頼）。**eBay には書き込まない**（通信はすべて作り物）。 */
import { createRequire } from 'module';
import fs from 'fs';
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const require=createRequire(import.meta.url);
const X=require('../shared/amcd.js');
const T=harness('amiibo と CD-GM の決まり（8.253）');
const ok=T.ok;
const now=Date.parse('2026-12-27T00:00:00Z'), d=(n)=>new Date(now-n*864e5).toISOString();
const J=(o)=>X.judge(Object.assign({ kishu:'amiibo', name:'amiibo テスト（テストシリーズ）', stock:2, shipDays:1, pre:'', artist:'',
  mkt:{ at:d(1), n:3, low:40, err:'' }, price:30, ship:10, profitAt:()=>500, nowMs:now },o));
console.log('=== ① judge ===');
ok(J({}).ok&&J({}).total===40,'決まりに合う品は出せる');
ok(J({ price:36 }).ok&&J({ price:36 }).pct===115,'★★総額が相場の115%ちょうどは出せる（$46 ／ $40）');
ok(J({ price:36.01 }).k==='high','★★★115%を1セントでも超えたら出さない');
ok(J({ profitAt:()=>0 }).k==='loss'&&J({ profitAt:()=>-1 }).k==='loss'&&J({ profitAt:()=>1 }).ok,'★★利益はプラスだけ（0円は出さない）');
ok(J({ stock:1 }).k==='stock','★★在庫1点は出さない');
ok(J({ shipDays:4 }).ok&&J({ shipDays:5 }).k==='ship'&&J({ shipDays:undefined }).k==='ship','★出荷4日以内だけ（分からないときは出さない）');
ok(J({ pre:'2027/02/01' }).k==='pre','予約品は出さない');
ok(J({ mkt:{} }).k==='none'&&J({ mkt:{ at:d(1), err:'browse_500' } }).k==='err'&&J({ mkt:{ at:d(1), n:0 } }).k==='nomkt','★★★未調査・調べられなかった・相場なしは出さない');
ok(J({ mkt:{ at:d(6.9), n:3, low:40 } }).ok&&J({ mkt:{ at:d(7.1), n:3, low:40 } }).k==='old','★★7日より古い相場は使わない');
ok(['どうぶつの森amiiboカード 第5弾（25パック入りBOX)','amiibo BOX','amiibo cards'].every((n)=>J({ name:n }).k==='card'),'★★★amiibo カードと BOX は出さない');
ok(J({ kishu:'CD-GM', name:'SOUND BOX' }).k==='artist'&&J({ kishu:'CD-GM', name:'SOUND BOX', artist:'SNK' }).ok,'★★★CD は Artist を確かめた品だけ（CD の題の BOX では止めない）');
console.log('=== ② 重さ・Artist の表・機種 ===');
ok(X.weightDef('amiibo','amiibo ルイージ')===250&&X.weightDef('CD-GM','x')===200&&X.weightDef('NS','x')===0,'既定の重さ（amiibo 1体 250g・CD 200g・ほかの機種は触らない）');
ok(X.weightDef('amiibo','amiibo トリプルセット[…]')===0&&X.weightDef('amiibo','amiibo カービィ&ウィング（カービィのエアライダーシリーズ）')===0,'★2体以上・大型の amiibo に1体の重さを当てない');
ok(X.packOf('amiibo')===100&&X.packOf('CD-GM')===60&&X.packOf('NS')===null,'梱包（amiibo 100g・CD 60g）');
const TB='4900000000001,Test Band\n4900000000002、Second\nゴミ\n490000000000,Short';
ok(X.artistOf(TB,'4900000000001')==='Test Band'&&X.artistOf(TB,'4900000000002')==='Second'&&X.artistOf(TB,'4900000000003')===''&&X.artistOf(TB,'490000000000')==='','★★Artist は表にある JAN だけ');
ok(X.kindOf('amiibo')==='amiibo'&&X.kindOf('CD-GM')==='CD'&&X.kindOf('CD')===''&&X.kindOf('')==='','機種は2つだけ');

console.log('=== ③ 相場を自動で調べ直す ===');
const { worker, T:W }=await loadWorker('amcd');
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec' });
let calls=[];
const it=(id,p)=>({ itemId:'v1|'+id+'|0', title:'amiibo', condition:'New', price:{ value:String(p), currency:'USD' }, itemWebUrl:'https://www.ebay.com/itm/'+id, shippingOptions:[{ shippingCost:{ value:'5' } }] });
globalThis.fetch=async(u)=>{
  const url=String(u);
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/item_summary\/search/.test(url)){ calls.push(new URL(url).searchParams.get('gtin')); return new Response(JSON.stringify({ total:1, itemSummaries:[it(1,30)] }),{status:200}); }
  if(/discord/.test(url))return new Response(null,{status:204});
  throw new Error('外へ出てはいけない: '+url);
};
const jan=(n)=>'45'+String(10000000000+n);
const row=(j,k,x)=>Object.assign({ jan:j, sha:'M300', idx:0, kishu:k, name:j+'の品', list_price:2000, release:'2025/01/01', cond:'新品', wholesale:1500, stock:2, note:'', ship_text:'即日出荷', ship_days:0 },x||{});
await asJson(await worker.fetch(new Request('https://x/mw/stock',{method:'POST',headers:{'X-PJ-Key':'k','content-type':'application/json'},body:JSON.stringify({ at:'2026-12-01T00:00:00Z', part:1, parts:1,
  rows:[row(jan(1),'amiibo'),row(jan(2),'amiibo',{ stock:1 }),row(jan(3),'CD-GM'),row(jan(4),'NS')] })}),env,{ waitUntil(){} }));
await W.jobAmcdMkt(env);
ok(calls.length===1&&calls[0]===jan(1),'★★1回目は amiibo の在庫2点以上だけ');
await W.jobAmcdMkt(env);
ok(calls.length===2&&calls[1]===jan(3),'★★次の回で CD-GM（ほかの機種・在庫1点は調べない）');
const r3=await W.jobAmcdMkt(env);
ok(r3.skip==='fresh'&&calls.length===2,'調べたばかりなら eBay を呼ばない');
await env.DB.prepare(`UPDATE mw_market SET checked_at=?1 WHERE jan=?2`).bind(new Date(Date.now()-8*864e5).toISOString(),jan(1)).run();
await W.jobAmcdMkt(env);
ok(calls.length===3&&calls[2]===jan(1),'★7日より古い相場は調べ直す');
ok(/await jobAmcdMkt\(env\)/.test(fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8')),'15分ごとの回で呼ぶ');
const diag=await import('../proxy-sync/d1-diag.mjs');
ok(diag.catFindKickSql('amcd look '+'A'.repeat(120),'x')==='','「amcd look」は印を置かない（読むだけ）');
T.done();
