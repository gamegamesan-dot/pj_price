/* Worker：Amazon で買えるあいだは Amazon 基準のままにし、値上げしない W-（12/28・カジの依頼）と、
   段取り D の amiibo・CD の重さ（梱包込みの総重量）。**eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, post, asJson } from './lib.mjs';
const T=harness('値上げしない W-（Amazon 基準）と amiibo・CD の重さ'); const ok=T.ok;
const { worker, T:W }=await loadWorker('keepamz');
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c', DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/1/abc' });
let sent=[], dc=[], asked=[];
globalThis.fetch=async(u,i)=>{ const url=String(u&&u.url?u.url:u), o=i||{};
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{status:200});
  if(/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:7200 }),{status:200});
  if(/itemOffers/.test(url)){ const b=JSON.parse(String(o.body||'{}'));
    return new Response(JSON.stringify({ responses:(b.requests||[]).map((r)=>{ const a=/items\/([A-Z0-9]{10})\//.exec(r.uri)[1]; asked.push(a);
      return { request:{ uri:r.uri, ItemCondition:r.ItemCondition }, body:{ payload:{ ASIN:a, Offers:[], Summary:{ TotalOfferCount:0 } } } }; }) }),{status:200}); }
  if(/ws\/api\.dll/.test(url)){ sent.push(String(o.body||'')); return new Response('<?xml version="1.0"?><X><Ack>Success</Ack></X>',{status:200}); }
  if(/discord/.test(url)){ dc.push(String(o.body||'')); return new Response(null,{status:204}); }
  return new Response('{}',{status:200}); };
const ST={ fx:150, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:800, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176 };
await asJson(await worker.fetch(post('/settings',{ at:new Date(Date.now()+5000).toISOString(), settings:ST }),env));
const S=W.pricingS(ST,150);
const J='4984995905563', J2='4995506003944', ago=(h)=>new Date(Date.now()-h*3600000).toISOString();
const mw=(o)=>Object.assign({ stock:1, ship_days:4, ship_text:'1/7(木)', wholesale:3500, gone_at:null, kishu:'P4', name:'ソウルハッカーズ2' },o||{});
const row=(j,q,p)=>({ ebay_sku:'W-'+j, ebay_qty:q, ebay_price:p, weight_g:140 });
const plan=(j,q,p,m,nw)=>W.mwDropPlan(S,row(j,q,p),m,null,undefined,null,ST,null,{ amzNow:nw, preCut:'' });
const nw=(low,h)=>({ low, self:0, fba:0, at:ago(h||1) });

console.log('=== ① 判断 ===');
{
  const hi=plan(J,1,32,mw(),nw(1380)), other=plan(J2,1,32,mw(),nw(1380));
  ok(!hi.act&&hi.kind==='keep'&&hi.cost===1380,'★★★MW の出荷日が数字に戻っても、Amazon（¥1,380）で買えるあいだは値上げしない');
  ok(other.act==='up'&&other.to>40,'★★ほかの品は今までの決まり（MW 基準で値上げ）');
  const bad=plan(J,1,5,mw(),nw(1380));
  ok(!bad.act&&bad.keep_tell===1&&/Amazon 基準でも赤字/.test(bad.why)&&bad.keep_profit<0,'★★★Amazon 基準でも赤字なら、値段を変えずに知らせる：'+bad.why);
  const f=hi.pf-0.5, thin=plan(J,1,f,mw(),nw(1380));
  ok(!thin.act&&thin.keep_tell===1&&/下限利益を割る/.test(thin.why),'下限利益だけ割るときも値上げせず知らせる');
  ok(!plan(J,1,5,mw({ ship_days:99 }),nw(1380)).act,'★★MW が 99 のままの Amazon 基準の値上げもしない');
  const z=plan(J,0,32,mw(),nw(1380)); ok(z.act==='relist'&&z.to===0,'数量0は今の売値のまま戻す');
  ok(!plan(J,0,5,mw(),nw(1380)).act,'今の売値で下限を割るときは、売値を直して戻すこともしない');
  ok(!plan(J,1,32,mw(),nw(1380,40)).act,'Amazon の値段が24〜48時間前でも、取り直すまで値上げしない');
  ok(plan(J,1,32,mw(),nw(0)).act==='up'&&plan(J,1,32,mw(),nw(1380,60)).act==='up','★★Amazon に無くなった・48時間より古いときは今までの決まり');
  ok(plan(J,1,5,mw({ wholesale:900 }),nw(1380)).act==='up','MW のほうが安いときは今までの決まり');
}
console.log('=== ② 段取り D：eBay に送らず、知らせは1日1回 ===');
{
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,weight_g,dropship,updated_at) VALUES ('B0KEEP0001','new','ebay','Soul Hackers 2 Japan',?1,'960200000001',1,5,140,1,'x')`).bind('W-'+J).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,low,price_at,checked_at) VALUES (?1,'B0KEEP0001','ソウルハッカーズ2 - PS4',1287,1300,'2026-12-10T00:00:00Z','x')`).bind(J).run();
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,wholesale,stock,ship_days,ship_text,pick,cond,list_price,row_hash,seen_at,created_at) VALUES (?1,'M1',0,'P4','ソウルハッカーズ2',3500,1,4,'1/7(木)',1,'新品',8980,'h','x','x')`).bind(J).run();
  await env.DB.prepare(`INSERT INTO mw_amz_now (jan,asin,low,self,fba,n,any_low,at) VALUES (?1,'B0KEEP0001',1380,0,0,1,1380,?2)`).bind(J,ago(21)).run();
  sent=[]; dc=[];
  const r=await W.jobMwDrop(env,{ approve:true, src:'daily' }); await W.jobMwDrop(env,{ approve:true, src:'daily' });
  const it=await env.DB.prepare(`SELECT ebay_qty q, ebay_price p FROM items WHERE asin='B0KEEP0001'`).first();
  ok(r.ok&&!sent.length&&it.q===1&&it.p===5,'★★★売値・数量を変えない（eBay に何も送らない）');
  const told=dc.filter((x)=>/値上げしない品/.test(x)); ok(told.length===1&&/960200000001/.test(told[0])&&/赤字/.test(told[0]),'★★社内の Discord に1日1回だけ知らせる（'+told.length+'通）');
  asked=[]; await W.jobMwAmzNow(env); ok(asked.indexOf('B0KEEP0001')>=0,'★★MW で買える日数になっても、Amazon の値段を取り直し続ける');
}
console.log('=== ③ amiibo・CD の重さ（段取り D）===');
{
  const w=W.mwDropWeight, r={ prefix:'' };
  ok(w(r,{ kishu:'amiibo', name:'amiibo ソラ' },null)===250&&w(r,{ kishu:'CD-GM', name:'SOUND' },null)===200,'★★★重さが無いときは amiibo 250g・CD 200g（何も足さない）');
  ok(w(r,{ kishu:'amiibo', name:'amiibo ソラ' },{ amz_g:120 })===220&&w(r,{ kishu:'CD-GM', name:'x' },{ amz_g:100 })===160,'Amazon の重さがあれば 100g・60g だけ足す');
  ok(w({ weight_g:250 },{ kishu:'amiibo', name:'amiibo ソラ' },{ amz_g:120 })===250,'出品のときの重さがあればそれを使う');
  ok(w(r,{ kishu:'NS', name:'x' },{ amz_g:80 })===80&&w({ prefix:'mwgame' },{ kishu:'NS', name:'x' },null)===150&&w(r,null,null)===400,'★★ほかの機種は今までどおり');
}
T.done();
