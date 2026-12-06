/* Worker：その人だけの申し込みリンクで、注文と Discord を自動でつなぐ（8.166・カジの依頼）

   ・⚙ memLinkOn（既定 切）。切のあいだは何も変わらない（返事の文・ボタン・注文の扱い）
   ・「モニターの状態を見る」の返事・モニターの DM に、その人だけの申し込みリンク（申し込みページの URL＋?pj=<合言葉>）
   ・ボタン「会員の手続き（有料プラン）」：モニターを経ない人にも同じリンク。もう会員の人には出さない
   ・合言葉は1回使い切り・期限つき（⚙ memLinkDays・既定7日）。期限が1日より多く残っていれば同じ合言葉
   ・注文の知らせ（/mem/hook）：カートの attributes（pj_link）か商品の行の properties（_pj_link）の合言葉で、
     ライト・スタンダード・プレミアムのどれでも会員番号と Discord をつなぐ。ロールは付け直しで付く
   ・つなげなかった注文（合言葉が無い・見つからない・期限切れ・別の人が使った）は運営に知らせる（手でつなぐ）
   ・半額コード（MON-…）の注文は今までどおり。コードと合言葉の両方が付いていても知らせは1回
   ・氏名・住所・メールは持たない。知らせには合言葉・会員番号・Discord の番号を下4桁だけ
   ・テーマの部品（shopify/snippets/member-link.liquid）：会員の申し込みの商品ページだけで動く */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post, ROOT } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker：その人だけの申し込みリンクで、注文と Discord を自動でつなぐ（8.166）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('memlink');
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
        dmSent.push({ ch:x[1], content:b.content, am:b.allowed_mentions, comps:b.components||[] });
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
  return { status:r.status, body:r.body, text:ed?ed.body.content:String(((r.body||{}).data||{}).content||''), edit:ed||null, it,
    /* 8.171 申し込みのボタン（リンクのボタン）。 */
    comps:(ed?ed.body.components:((r.body||{}).data||{}).components)||[] };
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

/* 8.171 合言葉は、返事や DM に付けた申し込みのボタン（リンクのボタン）の URL に入っている。 */
const btnsOf=(x)=>(((x||{}).comps)||[]).flatMap((r)=>(r.components||[]));
const urlsOf=(x)=>btnsOf(x).map((b)=>String(b.url||''));
const dec=(t)=>{ try{ return decodeURIComponent(String(t||'')); }catch(e){ return String(t||''); } };
const tokOf=(x)=>{ const t=(typeof x==='string')?x:(urlsOf(x).join(' ')+' '+String((x||{}).text||(x||{}).content||''));
  return ((/pj=(ML-[A-Z2-9]{4}(?:-[A-Z2-9]{4}){3})/.exec(dec(t))||[])[1]||''); };
const orderL=(id,cust,o)=>{ const x=order(id,cust,(o||{}).code||'',(o||{}).variant);
  if((o||{}).attr)x.note_attributes=[{ name:'pj_link', value:o.attr }];
  if((o||{}).prop)x.line_items[0].properties=[{ name:'_pj_link', value:o.prop }];
  if((o||{}).at)x.created_at=o.at;
  return x; };
const memOf=async(env,cust)=>await env.DB.prepare(`SELECT * FROM mem WHERE cust=?`).bind(cust).first();
const linkOf=async(env,tok)=>await env.DB.prepare(`SELECT * FROM mem_link WHERE token=?`).bind(tok).first();

console.log('=== ① 既定は切（何も変わらない）===');
{
  const env=await mkEnv(); reset(); dmFail={};
  const A=idOf(30,61);
  await press(env,A);
  const s=await press(env,A,'pj_mon_state');
  ok(!/pj=ML-/.test(s.text)&&/お申し込みはこちら：https:\/\/example\.com\/pages\/omakase-search$/.test(s.text),'★★★切なら「モニターの状態を見る」の返事は今までどおり（ふつうの申し込みページの URL）');
  const j=await press(env,A,'pj_mem_join');
  ok(/受け付けていません/.test(j.text)&&Number(((j.body||{}).data||{}).flags)===64,'★★切なら「会員の手続き」は受け付けない');
  ok(!JSON.stringify(W.monMsgBody(await W.monSettings(env))).includes('pj_mem_join'),'★★切ならボタンは出さない');
  reset();
  const h=await hook(env,orderL(91001,'7100000001',{ variant:222, attr:'ML-AAAA-BBBB-CCCC-DDDD' }));
  ok(h.ok&&!h.link&&!(await memOf(env,'7100000001')).dc&&!told.some((t)=>/つなげませんでした|申し込みリンク/.test(t)),'★★★切なら注文の合言葉は見ない・知らせも出さない（今までどおり手でつなぐ）');
}

console.log('=== ② リンクを出す（モニターの状態を見る・会員の手続き）===');
let envL, MON, TOK;
{
  envL=await mkEnv({ memLinkOn:true }); reset(); dmFail={};
  MON=idOf(30,62);
  const st=await press(envL,MON);
  ok(tokOf(st)!=='','★★始めたときの返事にも、その人だけの申し込みリンク');
  const s=await press(envL,MON,'pj_mon_state');
  console.log(s.text.split('\n').map((l)=>'   '+l.replace(/ML-[A-Z2-9-]+/,'ML-…')).join('\n'));
  TOK=tokOf(s);
  ok(TOK!==''&&/下のボタンから/.test(s.text)&&/あなた専用の申し込みページ/.test(s.text)&&/1回だけ使えます/.test(s.text)&&/<t:\d+:f> まで/.test(s.text),'★★★「モニターの状態を見る」の返事に、その人だけの申し込みのボタン（期限・1回だけ）');
  ok(/ライトプランを半額で始められるコード：`MON-/.test(s.text)&&!/https:\/\//.test(s.text)&&!/ML-/.test(s.text),'★★★半額のコードは今までどおり文に出す・文には URL も合言葉も出さない（ボタンの中だけ）');
  console.log('   ボタン '+JSON.stringify(btnsOf(s).map((b)=>b.label+' → '+String(b.url).replace(/ML-[A-Z2-9-]+/,'ML-…').replace(/MON-[A-Z2-9-]+/,'MON-…'))));
  const mrow=await row(envL,MON), bs=btnsOf(s);
  ok(bs.length===3&&bs.every((b)=>b.type===2&&b.style===5&&!b.custom_id)&&bs.map((b)=>b.label).join()==='ライト（最初の1か月 半額）,スタンダード,プレミアム','★★★8.171 プランごとのリンクのボタン（ライト・スタンダード・プレミアム）。モニターの人のライトは「最初の1か月 半額」');
  ok(bs[1].url===URL0+'?variant=222&pj='+TOK&&bs[2].url===URL0+'?variant=333&pj='+TOK,'★★★8.171 ボタンのリンクは 申し込みページ＋そのプランの種類（variant）＋合言葉');
  ok(bs[0].url==='https://example.com/discount/'+mrow.code+'?redirect='+encodeURIComponent('/pages/omakase-search?variant=111&pj='+TOK),'★★★8.171 モニターの人のライトは、半額コードが自動で入る割引つきリンク（同じ店の申し込みページに戻る）');
  ok(!urlsOf(s).some((u)=>u.indexOf(MON)>=0)&&bs.every((b)=>String(b.url).length<=512&&!/¥|円/.test(b.label)),'★★★8.171 URL に Discord の番号を載せない・ボタンに金額を書かない');
  ok(Number(((s.body||{}).data||{}).flags)===64,'★押した本人だけに見える');
  const s2=await press(envL,MON,'pj_mon_state');
  ok(tokOf(s2)===TOK&&tokOf(st)===TOK,'★★もう一度押しても同じ合言葉（期限が1日より多く残っているあいだ）');
  const lr=await linkOf(envL,TOK);
  const days=(Date.parse(lr.exp_at)-Date.parse(lr.made_at))/86400000;
  ok(lr.dc===MON&&Math.round(days)===7&&!lr.used_at&&Object.keys(lr).join()==='token,dc,src,made_at,exp_at,used_at,used_order,used_cust','★★★控えるのは合言葉・Discord の番号・時刻・使った注文と会員番号だけ（期限 7日）');
  /* 会員の手続き：モニターを経ない人。 */
  const NEW=idOf(30,63);
  const j=await press(envL,NEW,'pj_mem_join');
  console.log(j.text.split('\n').map((l)=>'   '+l.replace(/ML-[A-Z2-9-]+/,'ML-…')).join('\n'));
  ok(tokOf(j)!==''&&tokOf(j)!==TOK&&/有料プランのお申し込み/.test(j.text)&&/ライト・スタンダード・プレミアムから選べます/.test(j.text)&&!/¥|円/.test(j.text),'★★★「会員の手続き」：モニターを経ない人にも、その人だけのリンク（料金は書かない）');
  ok((await linkOf(envL,tokOf(j))).src==='join'&&!(await row(envL,NEW)),'★★モニターは始まらない（リンクを出すだけ）');
  const jm=await press(envL,MON,'pj_mem_join');
  ok(tokOf(jm)===TOK&&/MON-/.test(jm.text),'★モニター中の人が押したら、同じ合言葉と半額のコード');
  const body=W.monMsgBody(await W.monSettings(envL));
  ok(JSON.stringify(body.components).includes('pj_mem_join')&&/「有料プランに申し込む」から/.test(body.content)&&body.components[0].components.length<=5
     &&body.components[0].components.some((b)=>b.label==='有料プランに申し込む'&&b.custom_id==='pj_mem_join'),'★★★#はじめに に「有料プランに申し込む」ボタンと案内の1行が出る');
  ok(btnsOf(j).map((b)=>b.label).join()==='ライト,スタンダード,プレミアム'&&btnsOf(j)[0].url===URL0+'?variant=111&pj='+tokOf(j)&&!/MON-|discount/.test(j.text+urlsOf(j).join()),'★★★8.171 モニターをしていない人のライトは、ふつうのリンク（半額は効かない）');
  ok(btnsOf(jm)[0].label==='ライト（最初の1か月 半額）'&&/\/discount\/MON-/.test(btnsOf(jm)[0].url)&&/自動で入ります/.test(jm.text),'★★8.171 モニター中の人が「有料プランに申し込む」を押しても、同じ半額のボタン');
  ok(btnsOf(st).length===3&&/下のボタンから/.test(st.text),'★★8.171 始めたときの返事にも同じボタン');
  const out=await press(envL,NEW,'pj_mem_join',{ guild:'12345' });
  ok(/サーバーの中で押してください/.test(out.text),'★ほかのサーバーからは受け付けない');
  ok(!/pj=/.test(W.memLinkUrl('',TOK))&&W.memLinkUrl('https://a.example/p?country=JP',TOK)==='https://a.example/p?country=JP&pj='+TOK,'★★URL に ? があれば & でつなぐ（?country=JP の後ろ）');
}

console.log('=== ③ 注文が来たら自動でつなぐ（スタンダード・プレミアムも）===');
{
  reset();
  /* モニター中の人が、スタンダードをリンクから申し込んだ（カートの attributes）。 */
  let h=await hook(envL,orderL(92001,'7200000001',{ variant:222, attr:TOK.toLowerCase() }),'orders/create');
  console.log('   '+JSON.stringify(h.link)+' '+JSON.stringify(told));
  let m=await memOf(envL,'7200000001');
  ok(h.link&&h.link.linked&&m.dc===MON&&m.plan==='standard','★★★スタンダードの注文でも、会員番号と Discord をつなぐ（合言葉は大文字小文字を見ない）');
  ok(roles[MON]&&roles[MON].has(ROLE.standard)&&!roles[MON].has(ROLE.monitor)&&(await row(envL,MON)).state==='joined','★★★ロールが付く（モニターは終わりにして有料のロールに替える）');
  const lr=await linkOf(envL,TOK);
  ok(lr.used_order==='92001'&&lr.used_cust==='7200000001'&&!!lr.used_at,'★★合言葉は使い切り（使った注文と会員番号を控える）');
  ok(told.length===1&&/🎉 入会（申し込みリンク）：会員 …0001（Discord …\d{4}）／スタンダード/.test(told[0])&&/Discord とつなぎました/.test(told[0]),'★★★運営に知らせる（会員番号・Discord は下4桁）');
  ok(!told.join('').includes(TOK)&&!/タロウ|ヤマダ|taro@|千代田/.test(told.join('')+JSON.stringify(m)+JSON.stringify(lr)),'★★★合言葉・氏名・住所・メールは出さない・持たない');
  /* 同じ注文の2通目（orders/paid）と、次の月の支払い。 */
  reset();
  h=await hook(envL,orderL(92001,'7200000001',{ variant:222, attr:TOK }),'orders/paid');
  const h2=await hook(envL,orderL(92002,'7200000001',{ variant:222, attr:TOK }),'orders/paid');
  ok(h.link&&h.link.same&&h2.link&&h2.link.same&&told.length===0,'★★★同じ注文の2通目・同じ会員の次の支払いは、何もしない（知らせも出さない）');
  /* プレミアム：商品の行の properties（「今すぐ購入」の道）。モニターを経ない人。 */
  const NEW=idOf(30,64);
  const t2=tokOf(await press(envL,NEW,'pj_mem_join'));
  reset();
  h=await hook(envL,orderL(92010,'7200000002',{ variant:333, prop:t2 }));
  m=await memOf(envL,'7200000002');
  ok(h.link.linked&&m.dc===NEW&&m.plan==='premium'&&roles[NEW].has(ROLE.premium)&&/／プレミアム/.test(told[0]),'★★★プレミアム・モニターを経ない人も同じ（商品の行の properties でも読む）');
  const again=await press(envL,NEW,'pj_mem_join');
  console.log(again.text.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/会員の手続きは済んでいます/.test(again.text)&&/いまのプラン：プレミアムプラン/.test(again.text)&&/お支払い済みの期限：<t:\d+:D>/.test(again.text)&&/プランの変更・解約/.test(again.text)
     &&tokOf(again)===''&&!btnsOf(again).length,'★★★8.171 もう会員の人には、いまのプランと期限、変更・解約の案内（ボタンは出さない）');
  const st=await press(envL,NEW,'pj_mon_state');
  ok(tokOf(st)==='','★もう会員の人の「モニターの状態を見る」にもリンクは出さない');
}

console.log('=== ④ つなげなかった注文は運営に知らせる ===');
{
  const env=await mkEnv({ memLinkOn:true }); reset();
  const P=idOf(30,71), Q=idOf(30,72);
  const tp=tokOf(await press(env,P,'pj_mem_join'));
  /* 合言葉が無い（はじめての注文）。 */
  reset();
  let h=await hook(env,orderL(93001,'7300000001',{ variant:222 }));
  ok(h.ok&&!h.link.linked&&told.length===1&&/⚠ 入会の注文を Discord とつなげませんでした：会員 …0001／スタンダード/.test(told[0])&&/合言葉がありません/.test(told[0])&&/手でつなぐ/.test(told[0]),'★★★合言葉が無い注文：運営に知らせる（手でつなぐ）');
  reset();
  await hook(env,orderL(93002,'7300000001',{ variant:222 }));
  ok(told.length===0,'★★2回目からの支払いでは、もう知らせない');
  /* 見つからない合言葉。 */
  reset();
  h=await hook(env,orderL(93010,'7300000002',{ variant:111, attr:'ML-ZZZZ-ZZZZ-ZZZZ-ZZZZ' }));
  ok(!h.link.linked&&/合言葉（…ZZZZ）が見つかりません/.test(told[0])&&!(await memOf(env,'7300000002')).dc,'★★★見つからない合言葉：つながない・知らせる（下4桁）');
  reset();
  h=await hook(env,orderL(93011,'7300000003',{ variant:111, attr:'<script>alert(1)</script>' }));
  ok(/合言葉の形が違います/.test(told[0])&&!/script/.test(told[0]),'★★形の違う値は捨てる（知らせに中身を出さない）');
  /* 期限切れ。 */
  await env.DB.prepare(`UPDATE mem_link SET exp_at=? WHERE token=?`).bind(new Date(Date.now()-3600000).toISOString(),tp).run();
  reset();
  h=await hook(env,orderL(93020,'7300000004',{ variant:333, attr:tp }));
  ok(!h.link.linked&&/期限が切れています/.test(told[0])&&!(await memOf(env,'7300000004')).dc&&!(await linkOf(env,tp)).used_at,'★★★期限切れの合言葉：つながない・知らせる（使ったことにしない）');
  const tp2=tokOf(await press(env,P,'pj_mem_join'));
  ok(tp2!==''&&tp2!==tp,'★★期限が切れたあとに押すと、新しい合言葉');
  /* 別の人がもう使った。 */
  const tq=tokOf(await press(env,Q,'pj_mem_join'));
  await hook(env,orderL(93030,'7300000005',{ variant:111, attr:tq }));
  reset();
  h=await hook(env,orderL(93031,'7300000006',{ variant:111, attr:tq }));
  ok(!h.link.linked&&/別の会員（…0005）がもう使っています/.test(told[0])&&!(await memOf(env,'7300000006')).dc&&(await memOf(env,'7300000005')).dc===Q,'★★★別の会員がもう使った合言葉：つながない・知らせる（先の人のつなぎは変えない）');
  /* もう別の Discord とつないである会員。 */
  await env.DB.prepare(`UPDATE mem SET dc='999000111222333444' WHERE cust='7300000001'`).run();
  reset();
  h=await hook(env,orderL(93040,'7300000001',{ variant:222, attr:tp2 }));
  ok(!h.link.linked&&/もう別の Discord（…3444）とつないであります（つなぎは変えていません）/.test(told[0])&&(await memOf(env,'7300000001')).dc==='999000111222333444','★★もう別の Discord とつないである会員は、書き換えない（知らせる）');
  /* 会員の注文でない（定期購入の行が無い）。 */
  reset();
  const od=orderL(93050,'7300000009',{ attr:tq }); od.line_items=[{ variant_id:999, price:'500.00', quantity:1 }];
  h=await hook(env,od);
  ok(!h.link&&told.length===0,'★会員の申し込みでない注文は見ない');
}

console.log('=== ⑤ 半額コード（MON-…）の注文は今までどおり ===');
{
  const env=await mkEnv({ memLinkOn:true }); reset(); dmFail={};
  const M=idOf(30,81);
  await press(env,M);
  const m=await row(env,M);
  const tk=tokOf(await press(env,M,'pj_mon_state'));
  /* コードだけ（リンクを使わなかった）。 */
  reset();
  let h=await hook(env,orderL(94001,'7400000001',{ code:m.code }));
  ok(h.mon&&h.mon.linked&&(await memOf(env,'7400000001')).dc===M&&told.length===1&&/🎉 モニターから入会/.test(told[0]),'★★★半額コードだけの注文：今までどおりつなぐ（「合言葉がありません」は言わない）');
  /* コードと合言葉の両方。 */
  const M2=idOf(30,82);
  await press(env,M2);
  const m2=await row(env,M2);
  const tk2=tokOf(await press(env,M2,'pj_mon_state'));
  reset();
  h=await hook(env,orderL(94010,'7400000002',{ code:m2.code, attr:tk2 }));
  ok(h.mon.linked&&h.link.linked&&told.length===1&&/🎉 モニターから入会/.test(told[0])&&(await linkOf(env,tk2)).used_order==='94010','★★★コードと合言葉の両方：つなぎは1つ・知らせは1回（合言葉は使い切りにする）');
  ok(tk!=='','（リンクは出ていた）');
}

console.log('=== ⑥ モニターの DM にもリンク ===');
{
  const env=await mkEnv({ memLinkOn:true, monBtnWarnH:'12' }); reset(); dmFail={};
  const M=idOf(30,91);
  await press(env,M);
  await env.DB.prepare(`UPDATE mon SET end_at=? WHERE dc=?`).bind(new Date(Date.now()+3600000).toISOString(),M).run();
  reset();
  await W.jobMonTick(env,{});
  const w=dmSent.filter((x)=>/終わります/.test(x.content))[0];
  ok(w&&tokOf(w)!==''&&btnsOf(w).length===3&&/下のボタンから/.test(w.content)&&!/https:\/\//.test(w.content)&&/\/discount\/MON-/.test(btnsOf(w)[0].url),'★★★終わる前の DM に、その人だけの申し込みのボタン（ライトは半額が自動）');
  await env.DB.prepare(`UPDATE mon SET end_at=? WHERE dc=?`).bind(new Date(Date.now()-60000).toISOString(),M).run();
  reset();
  await W.jobMonTick(env,{});
  const e=dmSent.filter((x)=>/終わりました/.test(x.content))[0];
  ok(e&&tokOf(e)===tokOf(w)&&btnsOf(e).length===3,'★★終わったときの DM にも同じボタン');
}

console.log('=== ⑦ テーマの部品・マイグレーション・⚙ ===');
{
  const sn=fs.readFileSync(ROOT+'/shopify/snippets/member-link.liquid','utf8');
  ok(/pj_link_handles = 'omakase-search-member'/.test(sn)&&/template\.name == 'product'/.test(sn),'★★★会員の申し込みの商品ページだけで動く');
  ok(/attributes: \{ pj_link: tok \}/.test(sn)&&/properties\[_pj_link\]/.test(sn)&&/cart\/update\.js/.test(sn),'★★★カートの attributes（pj_link）と商品の行の properties（_pj_link）の両方に入れる');
  const re=(/var RE = (\/.*\/);/.exec(sn)||[])[1]||'';
  ok(re==='/'+W.MEM_LINK_RE.source+'/'&&W.MEM_LINK_RE.test(W.memLinkNew())&&!W.MEM_LINK_RE.test('ML-AAAA-BBBB-CCCC-DDD0'),'★★★合言葉の形はテーマと pj-sync で同じ（形の違う値は捨てる）');
  ok(!/customer\.|email|first_name|address/i.test(sn.replace(/\{%- comment -%\}[\s\S]*?\{%- endcomment -%\}/,'')),'★★顧客の名前・メール・住所は読まない');
  const mig=fs.readFileSync(ROOT+'/proxy-sync/migrate-0086-mem-link.sql','utf8'), sch=fs.readFileSync(ROOT+'/proxy-sync/schema.sql','utf8');
  ok(/CREATE TABLE IF NOT EXISTS mem_link/.test(mig)&&/CREATE TABLE IF NOT EXISTS mem_link/.test(sch)&&!/name|mail|addr/i.test(mig.replace(/^--.*$/gm,'')),'★★マイグレーション（mem_link・氏名・メール・住所の列は無い）');
  ok(W.schemaFixOf('mem_link')==='migrate-0086-mem-link.sql'&&W.SCHEMA_TABLES.indexOf('mem_link')>=0,'★D1 の作りの確かめに入っている');
  const html=fs.readFileSync(ROOT+'/index.html','utf8');
  ok(/id="memLinkOn">/.test(html)&&/id="memLinkDays"/.test(html)&&/'memLinkOn',/.test(html)&&(html.match(/'monPassDays','memLinkDays',/g)||[]).length===2,'★★⚙（既定 切・期限の日数・pj-sync に渡す一覧）');
  const cfg=await W.monSettings(await mkEnv({ memLinkOn:true, memLinkDays:'3' }));
  ok(cfg.linkOn===true&&cfg.linkDays===3&&(await W.monSettings(await mkEnv({}))).linkOn===false,'★⚙の読み方（既定 切・7日）');
}
console.log('=== ⑧ 8.171 細かいところ（半額はモニターの人だけ・期限・会員の案内・無料10点の見出し）===');
{
  const env=await mkEnv({ memLinkOn:true }); reset(); dmFail={};
  /* URL の作り方。 */
  const T0='ML-AAAA-BBBB-CCCC-DDDD';
  ok(W.memPlanUrl('https://a.example/products/x?country=JP',T0,'111')==='https://a.example/products/x?country=JP&variant=111&pj='+T0,'★★★申し込みページの URL に ? があれば & でつなぐ（?country=JP の後ろに variant と pj）');
  ok(W.memPlanUrl('https://a.example/products/x?variant=999&country=JP',T0,'222')==='https://a.example/products/x?country=JP&variant=222&pj='+T0,'★★⚙の URL に variant が付いていても、選んだプランの種類を優先する');
  ok(W.memPlanUrl('https://a.example/products/x',T0,'')==='https://a.example/products/x?pj='+T0&&W.memPlanUrl('https://a.example/p','ML-bad','111')==='','★種類の番号が⚙に無ければ variant は付けない・合言葉の形でなければ作らない');
  ok(W.memDiscUrl('https://a.example/products/x?variant=111&pj='+T0,'MON-ABCD-EFGH')==='https://a.example/discount/MON-ABCD-EFGH?redirect='+encodeURIComponent('/products/x?variant=111&pj='+T0),'★★★割引つきリンクは 同じ店の /discount/<コード>?redirect=<申し込みページ>');
  ok(W.memDiscUrl('https://a.example/p','bad code')===''&&W.memDiscUrl('javascript:alert(1)','MON-ABCD-EFGH')==='','★★コードや URL の形が違えば作らない');
  ok(decodeURIComponent(W.memDiscUrl('https://a.example/p?pj='+T0,'MON-ABCD-EFGH').split('redirect=')[1]).indexOf('//')<0,'★★飛び先は同じ店の中のパスだけ（よその店に飛ばさない）');

  /* 半額コードの期限が過ぎた人：ライトもふつうのリンクに戻る。 */
  const M=idOf(30,101);
  await press(env,M);
  let s1=await press(env,M,'pj_mon_state');
  ok(btnsOf(s1)[0].label==='ライト（最初の1か月 半額）','（期限の内は半額のボタン）');
  await env.DB.prepare(`UPDATE mon SET code_to=? WHERE dc=?`).bind(new Date(Date.now()-3600000).toISOString(),M).run();
  s1=await press(env,M,'pj_mon_state');
  ok(btnsOf(s1).map((b)=>b.label).join()==='ライト,スタンダード,プレミアム'&&!/discount/.test(urlsOf(s1).join())&&/期限（<t:\d+:f>）は過ぎました/.test(s1.text),'★★★半額コードの期限が過ぎたら、ライトもふつうのリンク（半額は効かない・コードの期限は今までどおり）');
  const j1=await press(env,M,'pj_mem_join');
  ok(!/MON-/.test(j1.text)&&btnsOf(j1)[0].label==='ライト','★★「有料プランに申し込む」でも同じ（期限切れのコードは出さない）');
  /* コードを使った人（入会した人）には、もう半額のボタンは出ない。 */
  const M2=idOf(30,102);
  await press(env,M2);
  const m2=await row(env,M2);
  await hook(env,orderL(95001,'7500000001',{ code:m2.code }));
  const s2=await press(env,M2,'pj_mon_state');
  ok(!btnsOf(s2).length&&/使用済み/.test(s2.text),'★★★半額はお一人1回（使ったあとは、ボタンもコードも出さない）');
  const j2=await press(env,M2,'pj_mem_join');
  console.log(j2.text.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/会員の手続きは済んでいます/.test(j2.text)&&/いまのプラン：ライトプラン/.test(j2.text)&&/毎月のお支払いで1か月ずつ延びます/.test(j2.text)&&/#お問い合わせ の「Create ticket」からご連絡ください。$/.test(j2.text)&&!btnsOf(j2).length,'★★★もう会員の人：いまのプラン・期限・変更と解約の案内（既定の文）');
  /* ⚙の案内文。 */
  await setCfg(env,{ memLinkOn:true, memManageNote:'プランの変更・解約は、アカウントのページから行えます。' });
  const j3=await press(env,M2,'pj_mem_join');
  ok(/アカウントのページから行えます。$/.test(j3.text)&&!/Create ticket/.test(j3.text),'★★変更・解約の案内は⚙で書き換えられる');
  /* 期限と猶予を過ぎた元会員は、また申し込める。 */
  await env.DB.prepare(`UPDATE mem SET paid_to=? WHERE cust='7500000001'`).bind(new Date(Date.now()-40*86400000).toISOString()).run();
  const j4=await press(env,M2,'pj_mem_join');
  ok(btnsOf(j4).length===3&&btnsOf(j4)[0].label==='ライト','★★期限が切れた元会員は、また申し込める（半額はもう効かない）');
  /* 種類の番号が⚙に無いプラン：variant なしのリンク（ページで選ぶ）。 */
  const env2=await mkEnv({ memLinkOn:true, memVarPremium:'' }); reset();
  const N=idOf(30,103);
  const j5=await press(env2,N,'pj_mem_join');
  ok(btnsOf(j5).length===3&&btnsOf(j5)[2].url===URL0+'?pj='+tokOf(j5),'★種類の番号が⚙に無いプランは、variant なしのリンク');
  /* ロールで始めたときの DM：素の URL でなく、#はじめに のボタンへ案内する。 */
  const cfg=await W.monSettings(env);
  const rt=W.monTextRoleStart({ end_at:new Date(Date.now()+3600000).toISOString() },cfg,Date.now());
  ok(/<#555> の「有料プランに申し込む」ボタンから/.test(rt)&&!/example\.com/.test(rt),'★★ロールで始めたときの DM は、#はじめに のボタンへ案内する（つながらない申し込みを減らす）');
  const rt0=W.monTextRoleStart({ end_at:new Date(Date.now()+3600000).toISOString() },await W.monSettings(await mkEnv({})),Date.now());
  ok(/お申し込みはこちら：\nhttps:\/\/example\.com\/pages\/omakase-search/.test(rt0),'★⚙が切なら今までどおり');
  /* 無料の10点の見出し。 */
  const fcOn=await W.subFreeCfg(env), fcOff=await W.subFreeCfg(await mkEnv({}));
  const hOn=W.subFreeHead(fcOn,10,'2026-12-06'), hOff=W.subFreeHead(fcOff,10,'2026-12-06');
  console.log(hOn.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/有料プランの会員になってください（<#555> の「有料プランに申し込む」ボタンから）$/.test(hOn)&&!/example\.com/.test(hOn),'★★★無料の10点の見出し：申し込みは #はじめに のボタンへ案内する（申し込みページの URL は出さない）');
  ok(/有料プランの会員になってください\nhttps:\/\/example\.com\/pages\/omakase-search$/.test(hOff),'★★⚙が切なら今までどおり（申し込みページの URL）');
  ok(/<#555>/.test(W.subFreeHead(Object.assign({},fcOn,{ note:'自分の文 {n}点 {join}' }),3,'2026-12-06'))&&/\nhttps:\/\/example/.test(W.subFreeHead(Object.assign({},fcOn,{ note:'自分の文 {url}' }),3,'2026-12-06')),'★⚙で書いた案内の文でも {join} を使える（{url} は今までどおり）');
  /* 前日の知らせを DM で送れなかったとき：運営に出す文に「ボタンは付かない」と添える。 */
  const D=idOf(30,104);
  const envW=await mkEnv({ memLinkOn:true, monBtnWarnH:'12' }); reset();
  await press(envW,D);
  await envW.DB.prepare(`UPDATE mon SET end_at=? WHERE dc=?`).bind(new Date(Date.now()+3600000).toISOString(),D).run();
  dmFail[D]=1; reset();
  await W.jobMonTick(envW,{});
  ok(told.some((t)=>/手で送るときの文/.test(t)&&/手で送る文にはボタンが付きません/.test(t)&&!/ML-/.test(t)),'★★DM を送れなかったとき：運営に出す文に「ボタンは付きません・#はじめに を案内」と添える（合言葉は出さない）');
  dmFail={};
  /* ⚙の欄。 */
  const html=fs.readFileSync(ROOT+'/index.html','utf8');
  ok(/id="memManageNote"/.test(html)&&/'memManageNote'/.test(html),'★★⚙に「変更・解約の案内」の欄（pj-sync に渡す一覧に入っている）');
  ok(W.MEM_MANAGE_DEF==='プランの変更・解約は、#お問い合わせ の「Create ticket」からご連絡ください。','★既定の案内の文');
}
await T.done();
