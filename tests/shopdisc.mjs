/* Worker：半額コードを API で作れるかの試し（8.121・段2の最初）

   ・テスト用のコードを1つ作って、中身を読み、すぐ消す（期限は10分・使えるのは1回）
   ・頼む設定：50%引き・最初の3回の支払いだけ（recurringCycleLimit 3）・定期購入に効く・1回だけ・1人1回
   ・write_discounts が無ければ、何も作らず「足りない」とだけ返す
   ・だれが使えるかの書き方は、前の形（customerSelection）と新しい形（context）の両方を試す
   ・Actions の印（shop.discount.kick）で1回だけ動く。結果は数と設定の値だけ（鍵・顧客の情報は控えない） */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker：半額コードを API で作れるかの試し（8.121）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('shopdisc');
const HOST='pj-test.myshopify.com';
let scopeNow='write_products,write_customers', gql=[], mode='ok', made=[], deleted=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/\/admin\/oauth\/access_token/.test(url))
    return new Response(JSON.stringify({access_token:'shpat_SECRET_TOKEN',scope:scopeNow,expires_in:86399}),{status:200});
  if(/\/admin\/api\/.*graphql/.test(url)){
    const b=JSON.parse(o.body), v=b.variables||{};
    gql.push({ q:b.query, v });
    if(/discountCodeDelete/.test(b.query)){
      deleted.push(v.id);
      return new Response(JSON.stringify({data:{discountCodeDelete:{deletedCodeDiscountId:mode==='nodel'?null:v.id,
        userErrors:mode==='nodel'?[{message:'消せません'}]:[]}}}),{status:200});
    }
    const d=v.d||{};
    if(mode==='context'&&d.customerSelection)
      return new Response(JSON.stringify({data:{discountCodeBasicCreate:{codeDiscountNode:null,
        userErrors:[{field:['basicCodeDiscount','customerSelection'],message:'customerSelection is deprecated'}]}}}),{status:200});
    if(mode==='ng')
      return new Response(JSON.stringify({data:{discountCodeBasicCreate:{codeDiscountNode:null,
        userErrors:[{field:['basicCodeDiscount','recurringCycleLimit'],message:'Recurring cycle limit is not supported'}]}}}),{status:200});
    made.push(d);
    return new Response(JSON.stringify({data:{discountCodeBasicCreate:{userErrors:[],
      codeDiscountNode:{ id:'gid://shopify/DiscountCodeNode/'+(1000+made.length), codeDiscount:{
        status:'ACTIVE', startsAt:d.startsAt, endsAt:d.endsAt, usageLimit:d.usageLimit,
        appliesOncePerCustomer:d.appliesOncePerCustomer,
        recurringCycleLimit:mode==='no3'?1:d.recurringCycleLimit,
        customerGets:{ appliesOnSubscription:d.customerGets.appliesOnSubscription,
          appliesOnOneTimePurchase:d.customerGets.appliesOnOneTimePurchase,
          value:{ percentage:d.customerGets.value.percentage } } } } }}}),{status:200});
  }
  return new Response('{}',{status:200});
};
const mk=async()=>{
  const env=makeEnv({ SHOPIFY_CLIENT_ID:'cid', SHOPIFY_CLIENT_SECRET:'csec-SECRET' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ subShopAdmin:HOST,
      memVarLight:'111', memVarStandard:'222', memVarPremium:'333' } }),new Date().toISOString()).run();
  return env;
};
const saved=async(env)=>JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='shop.discount.test'`).first()).v);

console.log('=== ① 権限が無ければ何も作らない ===');
{
  const env=await mk(); W.shopReset(); gql=[]; made=[];
  const r=await W.shopDiscountTest(env);
  console.log('   '+r.why);
  ok(r.ok===false&&(r.miss||[]).join()==='write_discounts'&&/権限が足りません（write_discounts）/.test(r.why),
     '★★★write_discounts が無いと「足りない」と返す');
  ok(gql.length===0&&made.length===0,'★★★Shopify には何も作らない（呼びもしない）');
  ok((await saved(env)).miss.join()==='write_discounts','★結果を控える');
}

console.log('=== ② 権限があれば、作って・読んで・すぐ消す ===');
{
  scopeNow='write_products,write_customers,write_discounts';
  const env=await mk(); W.shopReset(); gql=[]; made=[]; deleted=[]; mode='ok';
  const t0=Date.now();
  const r=await W.shopDiscountTest(env);
  console.log('   '+r.why+' '+JSON.stringify(r.read));
  const d=made[0]||{};
  ok(r.ok===true&&r.created===true&&r.first3===true,'★★★「最初の3回だけ50%引き」で作れたと判定する');
  ok(d.recurringCycleLimit===3&&d.customerGets.value.percentage===0.5&&d.customerGets.appliesOnSubscription===true
     &&d.customerGets.appliesOnOneTimePurchase===false,'★★★頼む設定：50%・最初の3回・定期購入に効く');
  ok(d.usageLimit===1&&d.appliesOncePerCustomer===true,'★★★1回だけ・1人1回');
  const end=Date.parse(d.endsAt);
  ok(end-t0>9*60000&&end-t0<11*60000,'★★★期限は作ってから10分（消せなくても切れる）');
  ok(/^PJTEST-[A-Z0-9]{4,}$/.test(d.code),'★★コードは PJTEST- で始まる（本物と見分けられる）');
  ok((d.customerGets.items.products.productVariantsToAdd||[]).join()
     ==='gid://shopify/ProductVariant/111,gid://shopify/ProductVariant/222,gid://shopify/ProductVariant/333',
     '★★★対象は月額の3つの種類（⚙のバリアントの番号）だけ');
  ok(r.deleted===true&&deleted.length===1&&/DiscountCodeNode\/1001/.test(deleted[0]),'★★★作ったコードはすぐ消す');
  const sv=JSON.stringify(await saved(env));
  ok(!/SECRET|shpat_|csec/.test(sv),'★★★控えに鍵を入れない');
  const txt=DIAG.discTestText(sv).join('\n');
  console.log('   '+txt.replace(/\n/g,' ／ '));
  ok(/✅ 作れます/.test(txt)&&/試しのコードを消した：はい/.test(txt)&&/recurringCycleLimit/.test(txt),'★★Actions のログに結果と読み返した中身を出す');
}

console.log('=== ③ 書き方が変わっていたとき・作れないとき ===');
{
  let env=await mk(); W.shopReset(); made=[]; deleted=[]; mode='context';
  let r=await W.shopDiscountTest(env);
  ok(r.ok===true&&r.tries.length===2&&r.tries[0].ok===false&&r.tries[1].how==='context'&&r.tries[1].ok===true,
     '★★★前の書き方がだめなら、新しい書き方（context）でもう一度試す');
  ok(made[0].context&&!made[0].customerSelection,'★新しい書き方で頼んでいる');
  env=await mk(); W.shopReset(); made=[]; deleted=[]; mode='ng';
  r=await W.shopDiscountTest(env);
  console.log('   '+r.why+' '+JSON.stringify(r.tries.map((t)=>t.errors)));
  ok(r.ok===false&&!r.created&&r.tries.every((t)=>!t.ok&&/not supported/.test(t.errors.join())),
     '★★★作れないときは、Shopify の返事をそのまま控える');
  ok(deleted.length===0,'★作れていなければ消しにも行かない');
  env=await mk(); W.shopReset(); made=[]; deleted=[]; mode='no3';
  r=await W.shopDiscountTest(env);
  ok(r.created===true&&r.ok===false&&r.first3===false&&r.deleted===true&&/違うところ/.test(r.why),
     '★★★作れても「最初の3回」が効いていなければ ok にしない（読み返して確かめる）');
  env=await mk(); W.shopReset(); made=[]; deleted=[]; mode='nodel';
  r=await W.shopDiscountTest(env);
  ok(r.created===true&&r.deleted===false&&/消せません/.test(r.del_why),'★★消せなかったときは理由を控える（10分で切れる）');
  mode='ok';
}

console.log('=== ④ Actions の印で1回だけ動く ===');
{
  const env=await mk(); W.shopReset(); made=[]; deleted=[];
  let r=await W.jobShopDiscountKick(env);
  ok(r.skip==='no_kick'&&made.length===0,'★★★印が無ければ何もしない（勝手に作らない）');
  await env.DB.prepare(DIAG.discKickSql(new Date().toISOString())).run();
  r=await W.jobShopDiscountKick(env);
  ok(r.created===true&&made.length===1,'★★★印があれば1回試す');
  r=await W.jobShopDiscountKick(env);
  ok(r.skip==='no_kick'&&made.length===1,'★★★印は1回で消す（繰り返し作らない）');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/try \{ await jobShopDiscountKick\(env\); \}/.test(src),'★15分ごとの回が拾う');
  const y=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/discount_test:/.test(y)&&/--discount-kick/.test(y)&&/--discount-test/.test(y),'★★Actions から押せて、結果を読める');
}
T.done();
