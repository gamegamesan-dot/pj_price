/* Worker：中古の状態ごとの Amazon 最安値（8.262・カジの依頼）
   ・/direct/look の low_grades に、良い・可などの最安値（本体＋送料）を別々に返す
   ・見えていない状態は項目を入れない（ほかの状態の値で代えない）
   ・今までの low（新品・中古の最安値）は変えない */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：中古の状態ごとの Amazon 最安値（8.262）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('gradelow');
const JAN='4582224495559', ASIN='B00BHAF688';
const of=(c,p,s)=>({ SubCondition:c, SellerId:'S'+p, ListingPrice:{ Amount:p }, Shipping:{ Amount:s||0 } });
let used=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), J=(o)=>new Response(JSON.stringify(o),{ status:200 });
  if(/o2\/token|oauth2\/token/.test(url))return J({ access_token:'t', expires_in:3600 });
  if(/catalog\/2022-04-01\/items\?/.test(url))return J({ items:[{ asin:ASIN, identifiers:[{ identifiers:[{ identifierType:'EAN', identifier:JAN }] }], summaries:[{ itemName:'試験 - PS3' }] }] });
  if(/itemOffers/.test(url)){
    return J({ responses:JSON.parse(i.body).requests.map((r)=>({ status:{ statusCode:200 }, request:r,
      body:{ payload:{ Offers:r.ItemCondition==='New'?[of('new',5000)]:used } } })) });
  }
  if(/discord/.test(url))return new Response(null,{ status:204 });
  return new Response('{}',{ status:404 });
};
const env=makeEnv({ LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:true } }),new Date().toISOString()).run();
const look=async()=>(await asJson(await worker.fetch(new Request('https://x/direct/look?jan='+JAN,{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;

used=[of('acceptable',300,350),of('acceptable',500),of('very_good',700),of('good',450,350),of('good',900),of('mint',1500)];
{
  const r=await look(), g=r.low_grades||{};
  console.log('   '+JSON.stringify(g));
  ok(g.good===800,'★良いの最安値は 本体＋送料（450＋350＝800）');
  ok(g.acceptable===500,'★可の最安値は送料込みで比べる（300＋350 より 500）');
  ok(g.very_good===700&&g.like_new===1500,'非常に良い・ほぼ新品も別々');
  ok(r.low.used.low===500&&r.low.new.low===5000,'今までの中古・新品の最安値は変わらない');
}
used=[of('acceptable',500),of('very_good',700)];
{
  const g=(await look()).low_grades;
  ok(g.good===undefined&&g.acceptable===500,'★良いの出品が見えなければ項目を入れない（ほかの状態の値で代えない）');
}
/* 出品が10件を超えても、10件に切る前の全部から拾う。 */
used=Array.from({ length:12 },(_,i)=>of('acceptable',100+i)).concat([of('good',2000)]);
ok((await look()).low_grades.good===2000,'可が10件以上並んでいても、良いの最安値を拾う');
used=[];
ok(JSON.stringify((await look()).low_grades)==='{}','中古の出品が無ければ空');
ok(W.gradeKey('Very Good')==='very_good'&&W.gradeKey('VeryGood')==='very_good'&&W.gradeKey('new')==='','つづりの揺れを吸収・新品は数えない');
await T.done();
