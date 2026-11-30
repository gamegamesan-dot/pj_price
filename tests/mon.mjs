/* Worker：モニターを Discord のボタンで始める（8.125・段2）

   ・口は POST /dc/hook。pj の鍵は見ず、Discord の署名（Ed25519）を確かめる（合わなければ 401）
   ・「モニターを始める」→ ロールを付ける・72時間（⚙）で外す・1人1回（Discord の番号）
   ・断る人：アカウントを作って7日（⚙）未満／いま会員・前に会員だった人／いまのモニター
   ・⚙で入にしても、申し込みページの URL が無いあいだは受け付けない
   ・始めたときに、その人だけの半額コード（50%・最初の1回〔8.135〕・1回だけ・ライトだけ・終了＋3日）を作って渡す
   ・終了の12時間前（⚙）と終了時に DM。届かなくても止めない（「モニターの状態を見る」で確かめられる）
   ・コードの注文が来たら、会員番号と Discord を自動でつなぐ。悪用は運営に知らせるだけ（止めない）
   ・⚙の一覧：「やり直しを許す」「いま終わらせる」「ボタンのメッセージを出す」（2回目からは書き換え）
   ・氏名・住所・メールは持たない。返事はどれも押した本人だけに見える（flags 64）・@everyone は鳴らさない */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post, ROOT } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker：モニターを Discord のボタンで始める（8.125）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mon');
const HOST='pj-test.myshopify.com', SECRET='whsec-SECRET', GUILD='900';
const ROLE={ monitor:'11', light:'12', standard:'13', premium:'14' };
const URL0='https://example.com/pages/omakase-search';
const EPOCH=1420070400000;
/* ---- Discord の鍵（試験用に作る）---- */
const kp=await crypto.subtle.generateKey({ name:'Ed25519' },true,['sign','verify']);
const hex=(u)=>Array.from(new Uint8Array(u)).map((b)=>b.toString(16).padStart(2,'0')).join('');
const PUB=hex(await crypto.subtle.exportKey('raw',kp.publicKey));
const sign=async(ts,raw)=>hex(await crypto.subtle.sign('Ed25519',kp.privateKey,new TextEncoder().encode(ts+raw)));
/* ---- 偽の Discord・Shopify ---- */
let dcCalls=[], roles={}, inGuild={}, roleFail=0, dmFail={}, dmSent=[], edits=[], posts=[], told=[];
let gql=[], made=[], deleted=[], discMode='ok';
const J=(o,st)=>new Response(JSON.stringify(o),{ status:st||200 });
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET').toUpperCase();
  let x;
  if(/\/api\/webhooks\//.test(url)){ told.push(JSON.parse(String(o.body||'{}')).content||''); return new Response(null,{status:204}); }
  if(/\/admin\/oauth\/access_token/.test(url))return J({ access_token:'shpat_SECRET_TOKEN', scope:'write_products,write_customers,write_discounts', expires_in:86399 });
  if(/\/admin\/api\/.*graphql/.test(url)){
    const b=JSON.parse(o.body), v=b.variables||{};
    gql.push({ q:b.query, v });
    if(/discountCodeDelete/.test(b.query)){ deleted.push(v.id); return J({ data:{ discountCodeDelete:{ deletedCodeDiscountId:v.id, userErrors:[] } } }); }
    if(/discountCodeBasicCreate/.test(b.query)){
      if(discMode==='ng')return J({ data:{ discountCodeBasicCreate:{ codeDiscountNode:null, userErrors:[{ field:['x'], message:'作れません（試験）' }] } } });
      made.push(v.d);
      return J({ data:{ discountCodeBasicCreate:{ userErrors:[], codeDiscountNode:{ id:'gid://shopify/DiscountCodeNode/'+(1000+made.length), codeDiscount:{} } } } });
    }
    /* 顧客タグ（会員の付け直しが呼ぶ）。 */
    if(/customer\(id/.test(b.query))return J({ data:{ customer:{ id:v.id, tags:[] } } });
    return J({ data:{ tagsAdd:{ userErrors:[] }, tagsRemove:{ userErrors:[] } } });
  }
  if(/discord\.com\/api\/v10/.test(url)){
    const path=url.replace(/^https:\/\/discord\.com\/api\/v10/,'');
    dcCalls.push({ m, path, auth:String((o.headers||{}).authorization||''), body:o.body?JSON.parse(o.body):null });
    if((x=/^\/guilds\/(\d+)\/members\/(\d+)\/roles\/(\d+)$/.exec(path))){
      if(roleFail>0){ roleFail--; return J({ code:50013 },403); }
      if(inGuild[x[2]]===false)return J({ code:10007 },404);
      roles[x[2]]=roles[x[2]]||new Set();
      if(m==='PUT')roles[x[2]].add(x[3]); else roles[x[2]].delete(x[3]);
      return new Response(null,{ status:204 });
    }
    if((x=/^\/guilds\/(\d+)\/members\/(\d+)$/.exec(path))){
      if(inGuild[x[2]]===false)return J({ code:10007 },404);
      return J({ roles:Array.from(roles[x[2]]||[]) });
    }
    if(path==='/users/@me/channels'){
      const to=JSON.parse(o.body).recipient_id;
      return J({ id:'8'+to.slice(-6) });
    }
    if((x=/^\/channels\/(\d+)\/messages$/.exec(path))){
      const b=JSON.parse(o.body);
      if(/^8/.test(x[1])){                       // DM の口
        const who=Object.keys(dmFail).filter((k)=>('8'+k.slice(-6))===x[1])[0];
        if(who&&dmFail[who])return J({ code:50007 },403);
        dmSent.push({ ch:x[1], content:b.content, am:b.allowed_mentions });
        return J({ id:'m'+dmSent.length });
      }
      if(x[1]==='404')return J({ code:10003 },404);
      posts.push({ ch:x[1], body:b });
      return J({ id:String(7000+posts.length) });
    }
    if((x=/^\/channels\/(\d+)\/messages\/(\d+)$/.exec(path))){ posts.push({ ch:x[1], id:x[2], patch:true, body:JSON.parse(o.body) }); return J({ id:x[2] }); }
    if((x=/^\/webhooks\/(\d+)\/([^/]+)\/messages\/@original$/.exec(path))){ edits.push({ app:x[1], tok:x[2], body:JSON.parse(o.body) }); return J({ id:'e' }); }
    return J({},404);
  }
  return J({});
};
const SET0={ memOn:true, memGuild:GUILD, memRoleMonitor:ROLE.monitor, memRoleLight:ROLE.light, memRoleStandard:ROLE.standard,
  memRolePremium:ROLE.premium, memVarLight:'111', memVarStandard:'222', memVarPremium:'333', subShopAdmin:HOST,
  subOn:false, gdIdxOn:false, monBtnOn:true, monBtnUrl:URL0, monBtnCh:'555' };
const mkEnv=async(set,extra)=>{
  const env=makeEnv(Object.assign({ DISCORD_BOT_TOKEN:'bot-SECRET-TOKEN', DISCORD_PUBLIC_KEY:PUB, SHOPIFY_CLIENT_ID:'cid',
    SHOPIFY_CLIENT_SECRET:'csec-SECRET', SHOPIFY_WEBHOOK_SECRET:SECRET, DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' },extra||{}));
  await setCfg(env,set);
  return env;
};
const setCfg=async(env,set)=>{
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
    ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(),
      settings:Object.assign({},SET0,set||{}) }),new Date().toISOString()).run();
};
const reset=()=>{ dcCalls=[]; dmSent=[]; edits=[]; posts=[]; told=[]; gql=[]; made=[]; deleted=[]; W.shopReset(); };
/* アカウントを作ってから days 日たった人の番号。 */
const idOf=(days,n)=>((BigInt(Math.floor(Date.now()-days*86400000-EPOCH))<<22n)+BigInt(n||1)).toString();
let tokN=0;
const press=async(env,dc,btn,opt)=>{
  const o=opt||{};
  const it={ type:3, application_id:'777', token:'tok_'+(++tokN)+'-A.b', guild_id:o.guild||GUILD,
    member:{ user:{ id:dc, username:'user'+dc.slice(-3), global_name:'表示名'+dc.slice(-3) }, roles:o.roles||[], nick:null },
    data:{ custom_id:btn||'pj_mon_start', component_type:2 } };
  const raw=JSON.stringify(it), ts=String(Math.floor(Date.now()/1000));
  const waits=[];
  const r=await asJson(await worker.fetch(new Request('https://x/dc/hook',{ method:'POST',
    headers:{ 'content-type':'application/json','X-Signature-Ed25519':o.sig||await sign(ts,raw),'X-Signature-Timestamp':ts }, body:raw }),
    env,{ waitUntil:(p)=>waits.push(p) }));
  await Promise.all(waits);
  const ed=edits.filter((e)=>e.tok===it.token).slice(-1)[0];
  return { status:r.status, body:r.body, text:ed?ed.body.content:String(((r.body||{}).data||{}).content||''), edit:ed||null, it };
};
const row=async(env,dc)=>await env.DB.prepare(`SELECT * FROM mon WHERE dc=?`).bind(dc).first();
const api=async(env,path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const hmac=async(raw)=>{
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(SECRET),{ name:'HMAC', hash:'SHA-256' },false,['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(raw)))));
};
const hook=async(env,body,topic)=>{
  const raw=JSON.stringify(body);
  return (await asJson(await worker.fetch(new Request('https://x/mem/hook',{ method:'POST',
    headers:{ 'content-type':'application/json','X-Shopify-Topic':topic||'orders/paid','X-Shopify-Hmac-Sha256':await hmac(raw) }, body:raw }),env,{}))).body;
};
const order=(id,cust,code,variant)=>({ id:id, created_at:new Date().toISOString(),
  customer:{ id:cust, first_name:'タロウ', last_name:'ヤマダ', email:'taro@example.com' },
  shipping_address:{ name:'ヤマダ タロウ', address1:'東京都千代田区1-1' },
  discount_codes:code?[{ code:code, amount:'990.00', type:'percentage' }]:[],
  line_items:[{ variant_id:Number(variant||111), price:'1980.00', quantity:1, selling_plan_allocation:{ selling_plan:{ id:5 } } }] });

console.log('=== ① 署名を確かめる（鍵は見ない）===');
{
  const env=await mkEnv(); reset();
  const raw=JSON.stringify({ type:1 }), ts=String(Math.floor(Date.now()/1000));
  const call=async(sig,e,body)=>await asJson(await worker.fetch(new Request('https://x/dc/hook',{ method:'POST',
    headers:{ 'X-Signature-Ed25519':sig,'X-Signature-Timestamp':ts }, body:body||raw }),e||env,{}));
  let r=await call(await sign(ts,raw));
  ok(r.status===200&&r.body.type===1,'★★★正しい署名の PING に PONG を返す（Discord の疎通の確認）');
  r=await call('00'.repeat(64));
  ok(r.status===401&&r.body.error==='bad_signature','★★★署名が違えば 401');
  r=await call(await sign(ts,raw),env,JSON.stringify({ type:1, x:1 }));
  ok(r.status===401,'★★★本文を書き換えたら 401');
  r=await call('zz');
  ok(r.status===401,'★署名の形がおかしければ 401');
  r=await call(await sign(ts,raw),await mkEnv({}, { DISCORD_PUBLIC_KEY:'' }));
  ok(r.status===401,'★★公開鍵が登録されていなければ、ぜんぶ 401');
  const g=await asJson(await worker.fetch(new Request('https://x/dc/hook',{ method:'GET' }),env,{}));
  ok(g.status===401,'★GET は受けない（鍵が要る口の扱い）');
  ok(dcCalls.length===0,'★署名の確認だけでは Discord を呼ばない');
}

console.log('=== ② 切・申し込みページの URL が無いあいだは受け付けない ===');
{
  const dc=idOf(30,2);
  let env=await mkEnv({ monBtnOn:false }); reset();
  let r=await press(env,dc);
  console.log('   '+r.text);
  ok(/受け付けていません/.test(r.text)&&!(await row(env,dc))&&!dcCalls.some((c)=>/roles/.test(c.path)),'★★★⚙が切なら断る（ロールも控えも作らない）');
  env=await mkEnv({ monBtnOn:true, monBtnUrl:'' }); reset();
  r=await press(env,dc);
  ok(/受け付けていません/.test(r.text)&&!(await row(env,dc)),'★★★入でも、申し込みページの URL が無ければ受け付けない');
  let c=await W.monSettings(env);
  ok(c.want===true&&c.monOn===false&&/申し込みページの URL/.test(W.monOffWhy(c,env)),'★★理由は「申し込みページの URL が入っていません」');
  env=await mkEnv({ monBtnUrl:'http://example.com/x' }); c=await W.monSettings(env);
  ok(c.monOn===false&&W.monUrlOf('https://a.example/p?x=1')!==''&&W.monUrlOf('javascript:alert(1)')===''&&W.monUrlOf('https://a.example/<b>')==='',
     '★URL は https だけ（おかしな形は入っていない扱い）');
  ok(/DISCORD_PUBLIC_KEY/.test(W.monOffWhy(await W.monSettings(await mkEnv()),{}))&&W.monOffWhy(await W.monSettings(await mkEnv()),{ DISCORD_PUBLIC_KEY:PUB })==='',
     '★公開鍵が無いときも理由に出す。そろえば受け付ける');
  ok(/モニターのロールID/.test(W.monOffWhy(await W.monSettings(await mkEnv({ memRoleMonitor:'' })),{ DISCORD_PUBLIC_KEY:PUB })),'★モニターのロールID が無いときも受け付けない');
  c=await W.monSettings(await mkEnv());
  ok(c.hours===72&&c.codeDays===3&&c.minAge===7&&c.warnH===24,'★★既定は 72時間・終了＋3日・7日未満は断る・24時間前（前日）に知らせる（8.133）');
  c=await W.monSettings(await mkEnv({ monBtnHours:'48', monBtnCodeDays:'0', monBtnMinAge:'0', monBtnWarnH:'0' }));
  ok(c.hours===48&&c.codeDays===0&&c.minAge===0&&c.warnH===0,'★⚙で変えられる（0 も受ける）');
}

console.log('=== ③ 始める：ロール・72時間・その人だけの半額コード ===');
const A=idOf(30,3);
const envA=await mkEnv();
{
  reset();
  const t0=Date.now();
  const r=await press(envA,A);
  console.log('   '+r.text.replace(/\n/g,' ／ '));
  ok(r.status===200&&r.body.type===5&&r.body.data.flags===64,'★★★先に「考え中」を返す（押した本人だけに見える・3秒の決まりに間に合わせる）');
  ok(roles[A]&&roles[A].has(ROLE.monitor)&&roles[A].size===1,'★★★モニターのロールだけを付ける');
  const m=await row(envA,A);
  const end=Date.parse(m.end_at), from=Date.parse(m.from_at);
  ok(m.state==='active'&&Math.abs(end-from-72*3600000)<5&&Math.abs(from-t0)<5000&&m.n===1,'★★★72時間ぶんを控える（state active）');
  const d=made[0]||{};
  ok(made.length===1&&d.code===m.code&&/^MON-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(m.code),'★★★半額コードを1つ作る（名前は乱数・Discord の番号は入れない）');
  ok(d.usageLimit===1&&d.appliesOncePerCustomer===true&&d.recurringCycleLimit===1&&d.customerGets.value.percentage===0.5
     &&d.customerGets.appliesOnSubscription===true&&d.customerGets.appliesOnOneTimePurchase===false,'★★★50%引き・最初の1回の支払いだけ（8.135）・1回だけ・定期購入だけ');
  ok(JSON.stringify(d.customerGets.items)==='{"products":{"productVariantsToAdd":["gid://shopify/ProductVariant/111"]}}','★★★効くのはライトだけ');
  ok(Math.abs(Date.parse(d.endsAt)-(end+3*86400000))<5&&m.code_to===d.endsAt&&/DiscountCodeNode/.test(m.code_id),'★★★期限はモニター終了＋3日');
  ok(m.code.indexOf(A.slice(-4))<0&&d.title.indexOf(A)<0,'★コードにも題にも Discord の番号を入れない');
  const e=r.edit;
  ok(e&&e.app==='777'&&e.tok===r.it.token&&JSON.stringify(e.body.allowed_mentions)==='{"parse":[]}','★★返事を書き換える（だれにも通知を鳴らさない）');
  const sec=Math.floor(end/1000);
  ok(r.text.indexOf('<t:'+sec+':f>')>=0&&r.text.indexOf('<t:'+sec+':R>')>=0,'★★★終わる時刻を出す（見る人の端末の時間で出る書き方）');
  ok(r.text.indexOf('`'+m.code+'`')>=0&&/最初の1か月が半額/.test(r.text)&&!/最初の3回/.test(r.text)&&r.text.indexOf('<t:'+Math.floor(Date.parse(m.code_to)/1000)+':f>')>=0,'★★★半額コードと期限を出す');
  ok(r.text.indexOf(URL0)>=0&&/購入はできません/.test(r.text)&&/DM でお知らせします/.test(r.text)&&/モニターの状態を見る/.test(r.text),'★★申し込みページ・買えないこと・DM と状態のボタンの案内');
  ok(m.dc_name==='表示名'+A.slice(-3),'★表示名は⚙が入なら控える');
  ok(told.length===0,'★うまくいったときは運営に知らせない');
}

console.log('=== ④ 1人1回 ===');
{
  reset();
  const m0=await row(envA,A);
  const r=await press(envA,A);
  console.log('   '+r.text.replace(/\n/g,' ／ '));
  const m=await row(envA,A);
  ok(/モニター中です/.test(r.text)&&r.text.indexOf(m.code)>=0,'★★★もう一度押すと、いまの状態とコードを見せる');
  ok(m.from_at===m0.from_at&&m.end_at===m0.end_at&&m.code===m0.code&&m.n===1&&made.length===0&&!dcCalls.some((c)=>/roles/.test(c.path)),
     '★★★時間は延びない・コードも作り直さない・ロールも触らない');
  const s=await press(envA,A,'pj_mon_state');
  ok(s.body.type===4&&s.body.data.flags===64&&/モニター中です/.test(s.text)&&s.text.indexOf(m.code)>=0&&JSON.stringify(s.body.data.allowed_mentions)==='{"parse":[]}',
     '★★★「モニターの状態を見る」は、その場で本人だけに返す（残り時間とコード）');
  const n=await press(envA,idOf(30,4),'pj_mon_state');
  ok(/まだモニターを始めていません/.test(n.text),'★始めていない人には、そう返す');
  /* 同時に2回押されても1回だけ。 */
  reset();
  const B=idOf(40,5);
  const two=await Promise.all([press(envA,B),press(envA,B)]);
  ok(made.length===1&&(await row(envA,B)).n===1&&dcCalls.filter((c)=>c.m==='PUT').length===1,'★★★同時に2回押されても、始まるのは1回（コードも1つ）');
  ok(two.every((x)=>/モニター/.test(x.text)),'★どちらにも返事が出る');
}

console.log('=== ⑤ 断る人 ===');
{
  const env=await mkEnv(); reset();
  const young=idOf(3,6);
  let r=await press(env,young);
  console.log('   '+r.text);
  const born=W.dcBornMs(young);
  ok(/7日たつと/.test(r.text)&&r.text.indexOf('<t:'+Math.floor((born+7*86400000)/1000)+':D>')>=0,'★★★アカウントを作って7日未満は断る（いつから始められるかを出す）');
  ok(!(await row(env,young))&&!roles[young]&&made.length===0,'★★★控えもロールもコードも作らない（あとで押せる）');
  ok(Math.abs(W.dcBornMs(idOf(10,1))-(Date.now()-10*86400000))<2000&&W.dcBornMs('175928847299117063')===1462015105796,'★アカウントを作った時刻は Discord の番号から出す');
  await setCfg(env,{ monBtnMinAge:'0' });
  r=await press(env,young);
  ok(/モニターを始めました/.test(r.text),'★⚙を0日にすれば受ける');
  await setCfg(env,{});
  const paid=idOf(100,7);
  r=await press(env,paid,'pj_mon_start',{ roles:[ROLE.standard] });
  ok(/会員の方・以前に会員だった方は、モニターの対象外/.test(r.text)&&!(await row(env,paid)),'★★★有料のロールを持っている人は断る');
  const ex=idOf(200,8);
  await env.DB.prepare(`INSERT INTO mem (cust,dc,plan,paid_to,state,at,created_at) VALUES ('7001',?,'light','2020-01-01T00:00:00Z','expired',?,?)`)
    .bind(ex,new Date().toISOString(),new Date().toISOString()).run();
  r=await press(env,ex);
  ok(/対象外/.test(r.text)&&!(await row(env,ex)),'★★★前に会員だった人（期限切れ・解約）は断る');
  const old=idOf(200,9);
  await env.DB.prepare(`INSERT INTO mem (cust,dc,plan,paid_to,state,mon_from,at,created_at) VALUES ('7002',?,'monitor','','active',?,?,?)`)
    .bind(old,new Date().toISOString(),new Date().toISOString(),new Date().toISOString()).run();
  r=await press(env,old);
  ok(/すでにモニター中です/.test(r.text)&&!(await row(env,old)),'★★いままでの形のモニター（手でつないだ人）は「すでにモニター中」');
  r=await press(env,idOf(50,10),'pj_mon_start',{ guild:'901' });
  ok(/サーバーの中で押してください/.test(r.text),'★ほかのサーバーからは受けない');
  ok(made.length===1,'★断った人にはコードを作らない');
}

console.log('=== ⑥ ロールを付けられないとき・コードを作れないとき ===');
{
  const env=await mkEnv(); reset();
  const C=idOf(30,11);
  roleFail=1;
  let r=await press(env,C);
  let m=await row(env,C);
  console.log('   '+r.text+' ／ '+(told[0]||'').split('\n')[0]);
  ok(/うまく始められませんでした/.test(r.text)&&m.state==='retry'&&/権限/.test(m.err),'★★★ロールを付けられなければ、押し直せる状態に戻す');
  ok(told.length===1&&/ロールを付けられませんでした/.test(told[0])&&told[0].indexOf(C)<0&&told[0].indexOf('…'+C.slice(-4))>=0,'★★運営に知らせる（Discord の番号は下4桁だけ）');
  ok(made.length===0,'★コードは作らない');
  r=await press(env,C);
  m=await row(env,C);
  ok(/モニターを始めました/.test(r.text)&&m.state==='active'&&m.n===2&&m.err===''&&roles[C].has(ROLE.monitor),'★★★押し直すと始まる');
  /* コードを作れない。 */
  reset(); discMode='ng';
  const D=idOf(30,12);
  r=await press(env,D);
  m=await row(env,D);
  console.log('   '+r.text.replace(/\n/g,' ／ '));
  ok(m.state==='active'&&roles[D].has(ROLE.monitor)&&!m.code&&/作れません/.test(m.code_err),'★★★コードを作れなくても、モニターは始める');
  ok(/モニターを始めました/.test(r.text)&&/半額のコードは準備中です/.test(r.text),'★★返事は「コードは準備中」');
  ok(told.length===1&&/半額コードを作れませんでした/.test(told[0]),'★★運営に知らせる');
  let t=await W.jobMonTick(env,{});
  ok(t.code===0&&told.length===1,'★見回りで作り直す。まだ作れなくても、運営への知らせは最初の1回だけ');
  discMode='ok';
  t=await W.jobMonTick(env,{});
  m=await row(env,D);
  ok(t.code===1&&/^MON-/.test(m.code)&&m.code_err===''&&Math.abs(Date.parse(m.code_to)-(Date.parse(m.end_at)+3*86400000))<5,'★★★作れるようになったら、次の見回りで作る（期限は同じ決まり）');
  const s=await press(env,D,'pj_mon_state');
  ok(s.text.indexOf(m.code)>=0,'★★「モニターの状態を見る」でコードが見られる');
  /* ライトのバリアントが⚙に無い。 */
  const env2=await mkEnv({ memVarLight:'' }); reset();
  const E=idOf(30,13);
  r=await press(env2,E);
  ok(/準備中/.test(r.text)&&/ライトのバリアント/.test((await row(env2,E)).code_err)&&gql.length===0,'★ライトのバリアントの番号が無ければ、Shopify を呼ばずに理由を控える');
}

console.log('=== ⑦ 終了の前の知らせ（DM）===');
const envT=await mkEnv();
const P=idOf(30,21), Q=idOf(30,22);
{
  reset();
  await press(envT,P); await press(envT,Q);
  let t=await W.jobMonTick(envT,{});
  ok(t.warn===0&&t.end===0&&dmSent.length===0,'★まだ先の人には何もしない');
  const soon=new Date(Date.now()+11*3600000).toISOString();
  await envT.DB.prepare(`UPDATE mon SET end_at=?`).bind(soon).run();
  dmFail[Q]=true;
  reset();
  t=await W.jobMonTick(envT,{});
  const p=await row(envT,P), q=await row(envT,Q);
  console.log('   '+(dmSent[0]||{}).content.replace(/\n/g,' ／ '));
  ok(t.warn===2&&dmSent.length===1,'★★★終了の24時間前（前日）を切ったら DM を出す');
  ok(dmSent[0].content.indexOf('<t:'+Math.floor(Date.parse(soon)/1000)+':f>')>=0&&dmSent[0].content.indexOf('`'+p.code+'`')>=0
     &&dmSent[0].content.indexOf(URL0)>=0&&JSON.stringify(dmSent[0].am)==='{"parse":[]}','★★★文に、終わる時刻・半額コード・期限・申し込みページ');
  ok(p.warn_at&&p.dm_ok===1&&q.warn_at&&q.dm_ok===0,'★★★DM が届かなかった人は印（dm_ok 0）。届かなくても止めない');
  ok(roles[P].has(ROLE.monitor)&&roles[Q].has(ROLE.monitor)&&p.state==='active','★知らせただけではロールは外さない');
  reset();
  t=await W.jobMonTick(envT,{});
  ok(t.warn===0&&dmSent.length===0&&dcCalls.length===0,'★★同じ知らせは2回出さない');
  ok(!dcCalls.some((c)=>/guilds/.test(c.path)&&c.m==='GET'),'★会員のメッセージや一覧は読まない');
  /* 大勢いても、手を入れる人だけを見る（もう知らせた人で枠を使い切らない）。 */
  const envN=await mkEnv(); reset();
  const iso=(ms)=>new Date(ms).toISOString();
  for(let i=0;i<60;i++)                                    // もう知らせた60人（あと5〜11時間）
    await envN.DB.prepare(`INSERT INTO mon (dc,state,from_at,end_at,code,code_to,warn_at,n,at,created_at) VALUES (?,'active',?,?,?,?,?,1,?,?)`)
      .bind(String(5000+i),iso(Date.now()-60*3600000),iso(Date.now()+(5+i/10)*3600000),'MON-OLD0-'+String(1000+i),iso(Date.now()+90*3600000),
            iso(Date.now()-3600000),iso(Date.now()),iso(Date.now())).run();
  for(let i=0;i<100;i++)                                   // まだ先の100人
    await envN.DB.prepare(`INSERT INTO mon (dc,state,from_at,end_at,code,code_to,n,at,created_at) VALUES (?,'active',?,?,?,?,1,?,?)`)
      .bind(String(6000+i),iso(Date.now()),iso(Date.now()+70*3600000),'MON-FAR0-'+String(1000+i),iso(Date.now()+140*3600000),iso(Date.now()),iso(Date.now())).run();
  await envN.DB.prepare(`INSERT INTO mon (dc,state,from_at,end_at,code,code_to,n,at,created_at) VALUES ('7001','active',?,?,?,?,1,?,?)`)
    .bind(iso(Date.now()-61*3600000),iso(Date.now()+11.5*3600000),'MON-NEW0-0001',iso(Date.now()+90*3600000),iso(Date.now()),iso(Date.now())).run();
  await envN.DB.prepare(`INSERT INTO mon (dc,state,from_at,end_at,code,code_to,warn_at,n,at,created_at) VALUES ('7002','active',?,?,?,?,?,1,?,?)`)
    .bind(iso(Date.now()-73*3600000),iso(Date.now()-60000),'MON-END0-0001',iso(Date.now()+70*3600000),iso(Date.now()-12*3600000),iso(Date.now()),iso(Date.now())).run();
  t=await W.jobMonTick(envN,{});
  ok(t.warn===1&&t.end===1&&(await row(envN,'7001')).warn_at&&(await row(envN,'7002')).state==='ended',
     '★★★モニターが大勢いても、知らせる人・終わる人を取りこぼさない（もう知らせた人・まだ先の人で枠を使い切らない）');
  ok(dcCalls.length<=6,'★手を入れる人のぶんだけ Discord を呼ぶ（'+dcCalls.length+'回）');
  /* 一度に大勢が終わるときは、1回の見回りで40人まで。残りは次の回。 */
  await envN.DB.prepare(`UPDATE mon SET end_at=? WHERE dc LIKE '50%'`).bind(iso(Date.now()-1000)).run();
  t=await W.jobMonTick(envN,{});
  const t2n=await W.jobMonTick(envN,{});
  ok(t.end===40&&t2n.end===20,'★★一度に大勢が終わるときは、1回に40人まで・残りは次の回（'+t.end+'＋'+t2n.end+'）');
}

console.log('=== ⑧ 終了：ロールを外す・終了の DM ===');
{
  reset(); dmFail={}; dmFail[Q]=true;
  await setCfg(envT,{ monBtnOn:false });               // 切にしても、始めた人の終わりは見る
  await envT.DB.prepare(`UPDATE mon SET end_at=?`).bind(new Date(Date.now()-60000).toISOString()).run();
  const t=await W.jobMonTick(envT,{});
  const p=await row(envT,P), q=await row(envT,Q);
  console.log('   '+(dmSent[0]||{}).content.replace(/\n/g,' ／ '));
  ok(t.end===2&&!roles[P].has(ROLE.monitor)&&!roles[Q].has(ROLE.monitor),'★★★時間が過ぎたらモニターのロールを外す（⚙を切にしていても）');
  ok(p.state==='ended'&&p.ended_at&&p.end_note_at&&p.dm_ok===1&&q.state==='ended'&&q.dm_ok===0,'★★★終了を控える。DM が届かなかった人は印');
  ok(dmSent.length===1&&/モニターが終わりました/.test(dmSent[0].content)&&dmSent[0].content.indexOf('`'+p.code+'`')>=0,'★★★終了の DM に半額コードと期限');
  ok(!dcCalls.some((c)=>c.m==='DELETE'&&!/\/roles\/11$/.test(c.path)),'★外すのはモニターのロールだけ（追い出さない・ほかのロールは触らない）');
  reset();
  ok((await W.jobMonTick(envT,{})).end===0&&dcCalls.length===0,'★終わった人は、もう見ない');
  await setCfg(envT,{});
  let s=await press(envT,P,'pj_mon_state');
  ok(/終わりました/.test(s.text)&&/お一人1回/.test(s.text)&&s.text.indexOf(p.code)>=0,'★★終わったあとも、期限まではコードを見られる');
  s=await press(envT,P);
  ok(/終わりました/.test(s.text)&&(await row(envT,P)).state==='ended'&&!roles[P].has(ROLE.monitor),'★★★終わった人が「始める」を押しても始まらない（1人1回）');
  await envT.DB.prepare(`UPDATE mon SET code_to=? WHERE dc=?`).bind(new Date(Date.now()-1000).toISOString(),P).run();
  s=await press(envT,P,'pj_mon_state');
  ok(/期限（.*）は過ぎました/.test(s.text)&&s.text.indexOf(p.code)<0,'★★コードの期限が過ぎたら、コードは見せない');
  /* サーバーを出た人・ロールを外せない人。 */
  const R=idOf(30,23), S=idOf(30,24);
  await press(envT,R); await press(envT,S);
  await envT.DB.prepare(`UPDATE mon SET end_at=? WHERE dc IN (?,?)`).bind(new Date(Date.now()-1000).toISOString(),R,S).run();
  inGuild[R]=false; reset();
  roleFail=1;                                           // 先に見る1人（R か S）で 403
  let t2=await W.jobMonTick(envT,{});
  const done=[await row(envT,R),await row(envT,S)];
  ok(t2.end+t2.fail===2&&t2.fail===1&&told.length===1&&/ロールを外せませんでした/.test(told[0]),'★★ロールを外せなかったら運営に知らせ、次の見回りでやり直す');
  inGuild[R]=false; reset();
  t2=await W.jobMonTick(envT,{});
  ok((await row(envT,R)).state==='ended'&&(await row(envT,S)).state==='ended'&&told.length===0,'★★★サーバーを出た人は、外すロールが無いので終わりにする');
  ok(done.length===2,'（2人ぶんを見た）');
  inGuild={};
}

console.log('=== ⑨ コードの注文が来たら、自動でつなぐ ===');
{
  const env=await mkEnv(); reset(); dmFail={};
  const M=idOf(30,31);
  await press(env,M);
  let m=await row(env,M);
  reset();
  let h=await hook(env,order(88001,'7000001234',m.code.toLowerCase()),'orders/create');
  m=await row(env,M);
  const mr=await env.DB.prepare(`SELECT * FROM mem WHERE cust='7000001234'`).first();
  console.log('   '+(told[0]||'').replace(/\n/g,' ／ '));
  ok(h.ok&&h.mon&&h.mon.linked===true,'★★★半額コードの注文を受けたら、つなぐ');
  ok(mr.dc===M&&mr.plan==='light'&&m.used_order==='88001'&&m.used_cust==='7000001234'&&m.state==='joined','★★★会員番号と Discord がつながる（「手でつなぐ」が要らない）');
  ok(roles[M].has(ROLE.light)&&!roles[M].has(ROLE.monitor),'★★★ライトのロールが付き、モニターのロールが外れる');
  ok(told.length===1&&/モニターから入会：会員 …1234（Discord …/.test(told[0])&&/ライト/.test(told[0])&&told[0].indexOf(M)<0&&told[0].indexOf('7000001234')<0,
     '★★運営に知らせる（会員番号・Discord の番号は下4桁だけ）');
  const dump=JSON.stringify(await env.DB.prepare(`SELECT * FROM mon`).all())+JSON.stringify(await env.DB.prepare(`SELECT * FROM mem`).all())
    +JSON.stringify(await env.DB.prepare(`SELECT * FROM mem_log`).all())+told.join('');
  ok(!/ヤマダ|タロウ|taro@|千代田/.test(dump),'★★★氏名・住所・メールはどこにも残さない');
  reset();
  h=await hook(env,order(88001,'7000001234',m.code),'orders/paid');
  ok(told.length===0&&(!h.mon||h.mon.same===true),'★★同じ注文がもう一度来ても、知らせは1回だけ');
  h=await hook(env,order(88002,'7000001234',m.code),'orders/paid');
  ok(told.length===0&&h.mon&&h.mon.same===true,'★★2回目・3回目の支払い（同じコードが付いてくる）は何もしない');
  /* 入会した人には、終了の知らせを出さない。 */
  await env.DB.prepare(`UPDATE mon SET end_at=?, state='active' WHERE dc=?`).bind(new Date(Date.now()-1000).toISOString(),M).run();
  reset();
  await W.jobMonTick(env,{});
  ok(dmSent.length===0&&(await row(env,M)).state==='joined','★★入会した人には、終了の DM を出さない');
  let s=await press(env,M,'pj_mon_state');
  ok(/使用済み/.test(s.text)&&s.text.indexOf(m.code)<0,'★使ったあとは、コードを見せない');
  /* ロールの自動が切のとき。 */
  const env2=await mkEnv({ memOn:false }); reset();
  const N=idOf(30,32);
  await press(env2,N);
  const n0=await row(env2,N);
  reset();
  await hook(env2,order(88010,'7000005678',n0.code));
  const n1=await row(env2,N);
  ok(n1.used_order==='88010'&&n1.state==='active'&&roles[N].has(ROLE.monitor)&&/ロールは手で付けてください/.test(told[0]||''),
     '★★ロールの自動が切なら、つなぐだけ。モニターのロールは時間まで残し、運営に「手で付けて」と知らせる');
  /* コードが discount_applications の側にだけ入っている形の注文でも拾う。 */
  const env3=await mkEnv(); reset();
  const O=idOf(30,33);
  await press(env3,O);
  const o0=await row(env3,O);
  const od=order(88020,'7000007777','');
  od.discount_applications=[{ type:'discount_code', code:o0.code, value:'50.0', value_type:'percentage' },{ type:'automatic', title:'MON-XXXX-YYYY' }];
  h=await hook(env3,od);
  ok(h.mon&&h.mon.linked===true&&(await row(env3,O)).used_order==='88020','★★コードが discount_applications の側に入っている注文でも拾う');
  /* コードの付いていない注文・知らないコード。 */
  reset();
  h=await hook(env2,order(88011,'7000009999','SUMMER10'));
  ok(!h.mon&&told.length===0,'★ほかのコードの注文は今までどおり');
}

console.log('=== ⑩ 悪用の見張り（止めない・知らせるだけ）===');
{
  const env=await mkEnv(); reset();
  const X=idOf(30,41), Y=idOf(30,42), Z=idOf(30,43);
  await press(env,X); await press(env,Y); await press(env,Z);
  const x=await row(env,X), y=await row(env,Y), z=await row(env,Z);
  await hook(env,order(89001,'7000002222',x.code));
  reset();
  await hook(env,order(89002,'7000002222',y.code));
  console.log('   '+(told[0]||'').replace(/\n/g,' ／ '));
  ok(/同じ会員が、別のモニターのコードも使っています（2つ目）/.test(told[0]||''),'★★★同じ会員が2つ目のモニターコードを使ったら知らせる');
  ok(/前にも支払いの注文があります/.test(told[0]||''),'★★前から支払いのある会員が使ったら知らせる');
  ok(/別の Discord（….*）とつないであります/.test(told[0]||'')&&(await env.DB.prepare(`SELECT dc FROM mem WHERE cust='7000002222'`).first()).dc===X,
     '★★★もう別の Discord とつないである会員は、つなぎを書き換えない');
  reset();
  await hook(env,order(89003,'7000003333',x.code));
  ok(/別の会員（…2222）がもう使っています/.test(told[0]||'')&&(await row(env,X)).used_cust==='7000002222','★★使用済みのコードを別の会員が使ったら知らせる（控えは変えない）');
  ok((await row(env,Z)).used_order===null,'★ほかの人の控えは触らない');
}

console.log('=== ⑪ ⚙の一覧・やり直しを許す・いま終わらせる ===');
{
  const env=await mkEnv(); reset(); dmFail={};
  const U=idOf(30,51);
  await press(env,U);
  const u0=await row(env,U);
  let l=await api(env,'/mon');
  const r0=l.rows[0];
  console.log('   '+JSON.stringify(Object.assign({},r0,{ dc:'…', code:'…' })));
  ok(l.ok&&l.on===true&&l.why===''&&l.key===true&&l.url===true&&l.n===1&&l.hours===72,'★★一覧に、受け付けているか・理由・公開鍵の有無を出す');
  ok(r0.dc===U&&r0.state==='active'&&r0.left_h>71&&r0.left_h<=72&&r0.code===u0.code&&r0.used===false&&r0.dm_ok===null,'★★行に、状態・残り時間・コード・使ったか・DM の印');
  let r=await api(env,'/mon/retry',{ dc:U });
  ok(r.error==='active'&&/いま終わらせる/.test(r.detail),'★モニター中の人は、先に終わらせる');
  reset();
  r=await api(env,'/mon/end',{ dc:U });
  let u=await row(env,U);
  ok(r.ok&&r.dm===true&&u.state==='ended'&&!roles[U].has(ROLE.monitor)&&dmSent.length===1&&/モニターが終わりました/.test(dmSent[0].content),
     '★★★「いま終わらせる」で、ロールが外れて終了の DM が出る（72時間を待たずに試せる）');
  ok(Math.abs(Date.parse(u.end_at)-Date.now())<5000,'★終わる時刻もいまに直す');
  r=await api(env,'/mon/end',{ dc:U });
  ok(r.error==='not_active','★終わった人をもう一度終わらせることはしない');
  r=await api(env,'/mon/retry',{ dc:U });
  ok(r.ok&&(await row(env,U)).state==='retry','★★「やり直しを許す」で押し直せる状態にする');
  let s=await press(env,U,'pj_mon_state');
  ok(/もう一度「モニターを始める」を押せます/.test(s.text),'★状態のボタンにもそう出る');
  reset();
  s=await press(env,U);
  u=await row(env,U);
  ok(/モニターを始めました/.test(s.text)&&u.state==='active'&&u.n===2&&roles[U].has(ROLE.monitor)&&u.warn_at===null&&u.ended_at===null&&u.end_note_at===null,
     '★★★同じアカウントでもう一度始められる（知らせの印も最初から）');
  ok(deleted.join()===u0.code_id&&u.code!==u0.code&&made.length===1,'★★前のコード（使っていない）は消して、新しいコードを作る');
  /* 何度でも。 */
  await api(env,'/mon/end',{ dc:U }); await api(env,'/mon/retry',{ dc:U });
  s=await press(env,U);
  ok((await row(env,U)).n===3&&/モニターを始めました/.test(s.text),'★★何度でも試せる');
  r=await api(env,'/mon/retry',{ dc:'123' });
  ok(r.error==='no_row','★控えの無い人は直せない');
  /* 作業者用の鍵・鍵なしでは見られない。 */
  const e2=await mkEnv({}, { STAFF_KEY:'staff-key-123' });
  const st=await asJson(await worker.fetch(new Request('https://x/mon',{ headers:{ 'X-PJ-Key':'staff-key-123' } }),e2,{}));
  const no=await asJson(await worker.fetch(new Request('https://x/mon'),e2,{}));
  ok(st.status===403&&no.status===401,'★★★一覧は管理者だけ（作業者用の鍵・鍵なしでは見られない）');
}

console.log('=== ⑫ ボタンのメッセージを出す ===');
{
  const env=await mkEnv(); reset();
  let r=await api(env,'/mon/post',{});
  const b=(posts[0]||{}).body||{};
  console.log('   '+String(b.content||'').replace(/\n/g,' ／ '));
  ok(r.ok&&r.edited===false&&posts.length===1&&posts[0].ch==='555','★★★⚙のチャンネルにボットで出す');
  const btn=((b.components||[])[0]||{}).components||[];
  ok(btn.length===2&&btn[0].custom_id==='pj_mon_start'&&btn[0].label==='モニターを始める'&&btn[1].custom_id==='pj_mon_state'&&btn[1].label==='モニターの状態を見る',
     '★★★ボタンは「モニターを始める」「モニターの状態を見る」');
  ok(/72時間/.test(b.content)&&/購入はできません/.test(b.content)&&/お一人1回/.test(b.content)&&/半額/.test(b.content)&&!/@everyone|@here/.test(b.content)
     &&JSON.stringify(b.allowed_mentions)==='{"parse":[]}','★★文に、時間・買えないこと・1人1回・半額（@everyone は使わない）');
  r=await api(env,'/mon/post',{});
  ok(r.ok&&r.edited===true&&posts.length===2&&posts[1].patch===true&&posts[1].id===String(7001),'★★★2回目からは同じメッセージを書き換える（消さない・増やさない）');
  ok(!dcCalls.some((c)=>c.m==='DELETE'),'★★★メッセージを消す呼び出しはしない');
  await setCfg(env,{ monBtnCh:'556', monBtnHours:'48' });
  r=await api(env,'/mon/post',{});
  ok(r.ok&&r.edited===false&&posts[2].ch==='556'&&/48時間/.test(posts[2].body.content),'★チャンネルを変えたら、新しいチャンネルに出す（時間は⚙のとおり）');
  await setCfg(env,{ monBtnCh:'' });
  r=await api(env,'/mon/post',{});
  ok(r.error==='no_channel','★チャンネルID が無ければ出さない');
  await setCfg(env,{ monBtnCh:'404' });
  r=await api(env,'/mon/post',{});
  ok(r.error==='discord'&&/チャンネルがありません/.test(r.detail),'★出せなかった理由を返す');
  await setCfg(env,{ monBtnOn:false });
  r=await api(env,'/mon/post',{});
  ok(r.ok&&/切にしています/.test(r.why),'★切のままでも出せる（受け付けない理由を一緒に返す）');
}

console.log('=== ⑬ 表が無い D1・行き先の許可・作り ===');
{
  const { worker:w2, T:W2 }=await loadWorker('mon-notable');
  const env=await mkEnv(); env.DB._db.exec('DROP TABLE mon');
  const t=await W2.jobMonTick(env,{});
  ok(t.ok&&t.skip==='no_table','★★表が無い D1 でも見回りは落ちない');
  const l=(await asJson(await w2.fetch(get('/mon'),env,{}))).body;
  ok(l.error==='no_table'&&/migrate-0082-mon\.sql/.test(l.detail),'★一覧は「表がありません」と返す');
  const h=await hook(env,order(90001,'7000004444','MON-AAAA-BBBB'));
  ok(h.ok&&!h.mon,'★注文の受け口も落ちない');
  const A2=(u,m,w)=>{ try{ W.assertReadOnly(u,m,{},w); return true; }catch(e){ return false; } };
  ok(A2('https://discord.com/api/v10/users/@me/channels','POST',true)&&!A2('https://discord.com/api/v10/users/@me/channels','POST',false)
     &&!A2('https://discord.com/api/v10/users/@me/channels','GET',true),'★★DM の口を開く呼び出しだけを許す（書くと明示したときだけ）');
  ok(A2('https://discord.com/api/v10/webhooks/777/tok_1-A.b/messages/@original','PATCH',true)
     &&!A2('https://discord.com/api/v10/webhooks/777/tok/messages/123','PATCH',true)&&!A2('https://discord.com/api/v10/webhooks/777/tok/messages/@original','DELETE',true),
     '★★返事の書き換えだけを許す（ほかのメッセージ・消すことは許していない）');
  ok(!A2('https://discord.com/api/v10/guilds/900/members/1','DELETE',true)&&!A2('https://discord.com/api/v10/guilds/900/bans/1','PUT',true),'★★★追い出し・BAN は許していない');
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  const mig=fs.readFileSync(ROOT+'/proxy-sync/migrate-0082-mon.sql','utf8');
  const sch=fs.readFileSync(ROOT+'/proxy-sync/schema.sql','utf8');
  const body=(s)=>/CREATE TABLE IF NOT EXISTS mon \(([\s\S]*?)\);/.exec(s)[1].replace(/\s+/g,' ').replace(/--[^,]*/g,'').trim();
  ok(body(mig)===body(sch)&&mig.indexOf('%')<0&&!/\b(UPDATE|DELETE|DROP|INSERT)\b/i.test(mig.replace(/^--.*$/gm,'')),'★★移行ファイルは表を足すだけ（schema.sql と同じ形）');
  ok(!/name|email|address|phone/i.test(body(mig).replace(/dc_name/g,'')),'★★★表に氏名・メール・住所・電話の列が無い');
  ok(/"mon"/.test(/const SCHEMA_TABLES = \[[\s\S]*?\];/.exec(src)[0])&&/\["mon", "migrate-0082-mon\.sql"\]/.test(src),'★表の一覧と直し方に載せる');
  ok(/url\.pathname === "\/dc\/hook"[\s\S]{0,200}dcHook\(env, request, ctx\)/.test(src)
     &&src.indexOf('url.pathname === "/dc/hook"')<src.indexOf('const role = keyRole(request, env);'),'★/dc/hook は鍵を見る前に受ける（署名で確かめる）');
  ok(/jobMonTick\(env, \{\}\)/.test(/if \(cron\.indexOf\("\*\/15"\) === 0\) \{[\s\S]{0,2500}/.exec(src)[0]),'★★見回りは15分ごとの回');
  const wf=fs.readFileSync(ROOT+'/.github/workflows/deploy-pj-sync.yml','utf8');
  ok(/DISCORD_PUBLIC_KEY: \$\{\{ secrets\.DISCORD_PUBLIC_KEY \}\}/.test(wf)&&/put DISCORD_PUBLIC_KEY/.test(wf),'★★★公開鍵は GitHub Secrets → put_secrets で登録できる');
  /* 記録に、鍵・押したときの合言葉・コードを出さない。 */
  const e3=await mkEnv(); reset();
  const V=idOf(30,61);
  const pr=await press(e3,V);
  const runs=JSON.stringify(await e3.DB.prepare(`SELECT * FROM sync_runs`).all());
  ok(runs.indexOf('bot-SECRET')<0&&runs.indexOf(pr.it.token)<0&&runs.indexOf((await row(e3,V)).code)<0&&runs.indexOf('shpat_')<0,'★★★実行の記録に、鍵・合言葉・コードを出さない');
  /* 確認用の出力（Actions・公開のログ）は数だけ。 */
  const cnt=(await e3.DB.prepare(DIAG.Q_MON_COUNT).all()).results;
  const lines=DIAG.monCountText(cnt).join('\n');
  console.log('   '+lines);
  ok(/モニター中 1人 \| コードあり 1 \| コードを使った 0 \| DM が届かない 0/.test(lines)&&lines.indexOf(V)<0&&lines.indexOf(V.slice(-4))<0
     &&!/MON-/.test(lines)&&DIAG.monCountText([])[0]==='（まだモニターを始めた人がいません）','★★★確認用の出力は数だけ（Discord の番号・コードを出さない）');
  ok(/--mon-count/.test(wf),'★確認の実行で数を見られる');
  const e4=await mkEnv({ memKeepName:false });
  await press(e4,V);
  ok((await row(e4,V)).dc_name==='','★★⚙「表示名も控える」を切にしたら、表示名は控えない');
}
await T.done();
