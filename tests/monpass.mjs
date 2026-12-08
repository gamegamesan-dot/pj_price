/* Worker：X の DM で申し込んだ人だけを、合言葉でモニターにする（8.150・案B・カジの依頼）

   ・POST /mon/pass … 合言葉を作る（1回だけ・期限 ⚙ monPassDays・既定7日）。D1 にはハッシュと下4桁だけ。DM に貼る文を返す
   ・GET /mon/pass … 一覧（下4桁・未使用／使用済み／期限切れ）
   ・ボタン「合言葉でモニターを始める」→ 窓（モーダル）→ 合っていれば本人にロールを付け、monRoleAdd と同じ流れで始める
   ・まちがい・使用済み・期限切れ・2回目・会員は断り（本人だけ）、運営にも知らせる（合言葉は下4桁だけ）
   ・30分に5回まちがえたら30分受け付けない・ロールを付けられなければ合言葉を戻す
   ・ボタンのメッセージ：合言葉が入なら「合言葉でモニターを始める」（誰でも始められるボタンは monBtnOn のときだけ） */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post, ROOT } from './lib.mjs';
const T=harness('Worker：X の DM で申し込んだ人を合言葉でモニターにする（8.150）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('monpass');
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
  subOn:false, gdIdxOn:false, monBtnOn:false, monBtnUrl:URL0, monBtnCh:'555',
  monPassOn:true, monPassInvite:'https://discord.gg/AbC123', monPassDays:'7' };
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

const submit=async(env,dc,value,opt)=>{
  const o=opt||{};
  const it={ type:5, application_id:'777', token:'tok_'+(++tokN)+'-P.q', guild_id:o.guild||GUILD,
    member:{ user:{ id:dc, username:'u'+dc.slice(-3), global_name:'名'+dc.slice(-3) }, roles:o.roles||[], nick:null },
    data:{ custom_id:'pj_mon_pass_modal', components:[{ type:1, components:[{ type:4, custom_id:'pass', value:value }] }] } };
  const raw=JSON.stringify(it), ts=String(Math.floor(Date.now()/1000));
  const waits=[];
  const r=await asJson(await worker.fetch(new Request('https://x/dc/hook',{ method:'POST',
    headers:{ 'content-type':'application/json','X-Signature-Ed25519':await sign(ts,raw),'X-Signature-Timestamp':ts }, body:raw }),
    env,{ waitUntil:(p)=>waits.push(p) }));
  await Promise.all(waits);
  const ed=edits.filter((e)=>e.tok===it.token).slice(-1)[0];
  return { status:r.status, body:r.body, text:ed?ed.body.content:'' };
};
const make=async(env,note)=>await api(env,'/mon/pass',{ note:note||'' });
const passRow=async(env,id)=>await env.DB.prepare(`SELECT * FROM mon_pass WHERE id=?`).bind(id).first();
const opsText=()=>told.join('\n');

console.log('=== ① 合言葉を作る ===');
const env=await mkEnv();
{
  reset();
  const a=await make(env,'X:@taro');
  console.log('   '+JSON.stringify({ code:a.code, exp:a.exp_at }));
  ok(a.ok&&/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(a.code)&&a.last4===a.code.slice(-4),'★★★6文字（見まちがえやすい字なし）・下4桁');
  const exp=Date.parse(a.exp_at)-Date.now();
  ok(exp>6.9*86400000&&exp<7.1*86400000,'★★期限は既定7日（⚙ monPassDays）');
  const r=await env.DB.prepare(`SELECT * FROM mon_pass ORDER BY id DESC LIMIT 1`).first();
  ok(r&&r.last4===a.code.slice(-4)&&r.code_h&&r.code_h.length===64&&!JSON.stringify(r).includes(a.code)&&r.note==='X:@taro','★★★D1 には合言葉そのものを残さない（ハッシュと下4桁・メモ）');
  ok(/https:\/\/discord\.gg\/AbC123/.test(a.text)&&a.text.includes('合言葉：'+a.code)&&/1回だけ/.test(a.text)&&/https:\/\/discord\.com\/channels\/900\/555/.test(a.text)&&/72時間/.test(a.text),
     '★★★DM に貼る文（招待リンク・ボタンのチャンネル・合言葉・期限・1回だけ・72時間）');
  console.log(a.text.split('\n').map((l)=>'     '+l).join('\n'));
  const l=await api(env,'/mon/pass');
  ok(l.ok&&l.rows[0].last4===a.code.slice(-4)&&l.rows[0].state==='open'&&!JSON.stringify(l).includes(a.code),'★★一覧は下4桁だけ（合言葉そのものは出さない）');
  const b=await api(env,'/mon/pass',{});
  ok(b.code!==a.code,'★作るたびにちがう合言葉');
  const st=await asJson(await worker.fetch(new Request('https://x/mon/pass',{ method:'POST', headers:{ 'X-PJ-Key':'staff-key','content-type':'application/json' }, body:'{}' }),Object.assign({},env,{ STAFF_KEY:'staff-key' }),{}));
  ok(st.status===401||st.status===403,'★★管理者だけ（スタッフは作れない）');
}

console.log('=== ② ボタン → 窓（モーダル）===');
{
  reset();
  const r=await press(env,idOf(30,1),'pj_mon_pass');
  ok(r.status===200&&r.body.type===9&&r.body.data.custom_id==='pj_mon_pass_modal'&&r.body.data.components[0].components[0].custom_id==='pass','★★★押すと合言葉を入れる窓を出す');
  await setCfg(env,{ monPassOn:false });
  const r2=await press(env,idOf(30,1),'pj_mon_pass');
  ok(r2.body.type===4&&/受け付けていません/.test(r2.text)&&r2.body.data.flags===64,'★⚙が切なら窓を出さない（本人だけに返事）');
  await setCfg(env,{});
}

console.log('=== ③ 合っていれば始める ===');
const U1=idOf(30,11);
{
  reset();
  const a=await make(env);
  const r=await submit(env,U1,' '+a.code.toLowerCase().slice(0,3)+'-'+a.code.slice(3)+' ');
  const m=await row(env,U1), p=await passRow(env,(await api(env,'/mon/pass')).rows.filter((x)=>x.last4===a.last4)[0].id);
  console.log('   '+r.text.split('\n')[0]);
  ok(r.body.type===5&&r.body.data.flags===64,'★★先に「考え中」（本人だけ）を返す');
  ok(roles[U1]&&roles[U1].has(ROLE.monitor),'★★★押した本人にモニターのロールを付ける');
  ok(m&&m.state==='active'&&Math.abs(Date.parse(m.end_at)-Date.parse(m.from_at)-72*3600000)<5000,'★★★monRoleAdd と同じ流れ：72時間のモニター');
  ok(p.used_dc===U1&&!!p.used_at,'★★★合言葉は使用済み（使った人・時刻）');
  ok(made.length===1&&dmSent.length===1&&/モニターを始めました/.test(dmSent[0].content),'★★半額コード・始めたときの DM（ロールで始めたときと同じ）');
  ok(/モニターを始めました/.test(r.text)&&/有料プラン/.test(r.text),'★★本人への返事');
  ok(/🟢 モニターを始めました/.test(opsText())&&opsText().includes('…'+a.last4+' の合言葉で')&&!opsText().includes(a.code),'★★★運営に知らせる（合言葉は下4桁だけ）');
}

console.log('=== ④ 断る ===');
{
  reset();
  const a=await make(env);
  const r=await submit(env,U1,a.code);
  ok(/モニター中/.test(r.text)&&!(await passRow(env,(await env.DB.prepare(`SELECT id FROM mon_pass WHERE last4=?`).bind(a.last4).first()).id)).used_at,'★いまモニター中の人：合言葉は使わない');
  /* 終わった人（2回目） */
  await env.DB.prepare(`UPDATE mon SET state='ended' WHERE dc=?`).bind(U1).run();
  reset();
  const r2=await submit(env,U1,a.code);
  ok(/お一人1回/.test(r2.text)&&/1人1回/.test(opsText())&&!(roles[U1]&&false),'★★★2回目のモニター：断る・運営に知らせる・合言葉は使わない');
  /* 使用済み */
  const U2=idOf(30,12);
  reset();
  const b=await make(env);
  await submit(env,idOf(30,13),b.code);
  reset();
  const r3=await submit(env,U2,b.code);
  ok(/もう使われています/.test(r3.text)&&/使用済みの合言葉：合言葉 …/.test(opsText())&&!opsText().includes(b.code)&&!(roles[U2]&&roles[U2].has(ROLE.monitor)),'★★★使用済み：断る・運営に知らせる（下4桁）');
  /* 期限切れ */
  reset();
  const c=await make(env);
  await env.DB.prepare(`UPDATE mon_pass SET exp_at=? WHERE last4=?`).bind(new Date(Date.now()-1000).toISOString(),c.last4).run();
  const r4=await submit(env,idOf(30,14),c.code);
  ok(/期限が切れています/.test(r4.text)&&/期限切れの合言葉/.test(opsText()),'★★★期限切れ：断る・運営に知らせる');
  /* 会員 */
  reset();
  const d=await make(env);
  const r5=await submit(env,idOf(30,15),d.code,{ roles:[ROLE.light] });
  ok(/会員の方/.test(r5.text)&&/会員の方が合言葉/.test(opsText()),'★★会員の方：断る・運営に知らせる');
  /* まちがい・総当たり */
  reset();
  const U3=idOf(30,16);
  const rs=[];
  for(let i=0;i<5;i++)rs.push((await submit(env,U3,'ZZZZZ'+i)).text);
  ok(/ちがうようです/.test(rs[0])&&/合言葉がちがう/.test(opsText()),'★★まちがい：やさしく断る・運営に知らせる');
  ok(/30分ほど/.test(rs[4])&&/30分受け付けません/.test(opsText()),'★★★5回まちがえたら30分受け付けない');
  const e=await make(env);
  const r6=await submit(env,U3,e.code);
  ok(/しばらく受け付けません/.test(r6.text)&&!(roles[U3]&&roles[U3].has(ROLE.monitor)),'★★★受け付けないあいだは、正しい合言葉でも始めない');
  /* ロールを付けられない */
  reset();
  const f=await make(env);
  roleFail=1;
  const U4=idOf(30,17);
  const r7=await submit(env,U4,f.code);
  const pf=await env.DB.prepare(`SELECT * FROM mon_pass WHERE last4=? ORDER BY id DESC`).bind(f.last4).first();
  ok(/うまく始められませんでした/.test(r7.text)&&!pf.used_at&&!(await row(env,U4))&&/まだ使えます/.test(opsText()),'★★ロールを付けられなければ、合言葉を戻して運営に知らせる');
  const r8=await submit(env,U4,f.code);
  ok(/モニターを始めました/.test(r8.text),'★もう一度入れれば始められる');
  /* よそのサーバー */
  const g=await make(env);
  const r9=await submit(env,idOf(30,18),g.code,{ guild:'999' });
  ok(/サーバーの中で/.test(r9.text),'★よそのサーバーでは使えない');
}

console.log('=== ⑤ ボタンのメッセージ ===');
{
  const btn=(c)=>W.monMsgBtns(c).map((b)=>b.custom_id).join();
  ok(btn({ passOn:true, want:false })==='pj_mon_pass,pj_mon_state','★★★合言葉が入：「合言葉でモニターを始める」と「状態を見る」（誰でも始められるボタンは出さない）');
  ok(btn({ passOn:false, want:false })==='pj_mon_start,pj_mon_state'&&btn({ passOn:true, want:true })==='pj_mon_pass,pj_mon_start,pj_mon_state','★★切なら今までどおり・誰でも始められるボタンは monBtnOn のときだけ');
  reset();
  const r=await api(env,'/mon/post',{});
  const body=(posts[0]||{}).body||{};
  ok(r.ok&&/合言葉/.test(body.content)&&body.components[0].components[0].label==='合言葉でモニターを始める','★★ボタンのメッセージ（文とボタン）');
  /* 普通のボタンは、合言葉が入で monBtnOn が切なら受け付けない（誰でも始められない）。 */
  reset();
  const r2=await press(env,idOf(30,19),'pj_mon_start');
  ok(/受け付けていません/.test(r2.text)&&!roles[idOf(30,19)],'★★★普通の招待リンクで入っただけの人は始められない（合言葉が要る）');
}

console.log('=== ⑥ 8.172 申し込みの入口の文・投稿済みのメッセージを書き換えるだけ ===');
{
  const cfgP=await W.monSettings(env);
  const b=W.monMsgBody(cfgP);
  console.log(String(b.content).split('\n').map((l)=>'   '+l).join('\n'));
  ok(new RegExp('^\\*\\*モニター（'+cfgP.hours+'時間・無料）\\*\\*\\nX（@omakase_bottsun）の DM で「リスト希望」とお送りください（アカウントの状況などにより、お受けできない場合があります）。折り返しお送りする合言葉を「合言葉でモニターを始める」に入れると、'+cfgP.hours+'時間のあいだ、会員向けの商品リストを見られます（購入はできません）。\\n').test(b.content),
     '★★★合言葉が入のときの文：申し込みの入口（X の DM だけ・お受けできない場合がある）を先に書く（後ろは今のまま）');
  ok(!/お問い合わせ/.test(b.content),'★★★8.173 Discord の「お問い合わせ」からの申し込みは案内しない');
  ok(!/X の DM でお送りした合言葉/.test(b.content)&&/・お一人1回だけです/.test(b.content)&&/・残りの時間と半額のコードは「モニターの状態を見る」でいつでも確かめられます/.test(b.content),'★★ほかの行は変えない');
  const b0=W.monMsgBody(Object.assign({},cfgP,{ passOn:false }));
  ok(/^\*\*モニター（\d+時間・無料）\*\*\nボタンを押すと、/.test(b0.content)&&!/omakase_bottsun/.test(b0.content),'★★合言葉が切のときの文は今のまま');
  ok(JSON.stringify(b.components)===JSON.stringify([{ type:1, components:W.monMsgBtns(cfgP) }]),'★★★ボタンは変えない');
  /* Actions の印：いまのメッセージを書き換えるだけ。 */
  const ms0=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='mon.msg'`).first()).v);
  reset();
  let k=await W.jobMonPostKick(env);
  ok(k.skip==='no_kick'&&!posts.length,'★印が無ければ何もしない');
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('mon.post.kick','2026-12-06T00:00:00Z','x')`).run();
  reset();
  k=await W.jobMonPostKick(env);
  console.log('   '+JSON.stringify(k)+' '+JSON.stringify(posts.map((x)=>(x.patch?'PATCH ':'POST ')+x.ch+'/'+(x.id||''))));
  ok(k.ok&&k.edited&&posts.length===1&&posts[0].patch===true&&posts[0].id===String(ms0.id)&&posts[0].ch===String(ms0.ch),'★★★投稿済みのメッセージを書き換える（PATCH 1回・新しく出さない＝通知は鳴らない）');
  ok(/omakase_bottsun/.test(posts[0].body.content)&&posts[0].body.components[0].components.length===b.components[0].components.length&&k.pass_how===true&&k.btns===b.components[0].components.length,'★★★書き換えた文に申し込みの入口が入り、ボタンはそのまま');
  ok(!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k='mon.post.kick'`).first()),'★★印は消す（同じ回を繰り返さない）');
  const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='mon.post.last'`).first()).v);
  ok(last.ok===true&&last.edited===true&&!/omakase|合言葉/.test(JSON.stringify(last)),'★★結果の控えは できたか・長さ・ボタンの数だけ（文は控えない）');
  /* 書き換えられないとき（メッセージが消えていた）：新しくは出さない。 */
  const f0=globalThis.fetch;
  globalThis.fetch=async(u,i)=>{ if(/\/channels\/\d+\/messages\/\d+$/.test(String(u))&&String((i||{}).method)==='PATCH')return J({ code:10008 },404); return f0(u,i); };
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('mon.post.kick','x','x')`).run();
  reset();
  k=await W.jobMonPostKick(env);
  globalThis.fetch=f0;
  ok(!k.ok&&k.error==='edit_failed'&&/新しくは出していません/.test(k.detail)&&!posts.some((x)=>!x.patch),'★★★書き換えられないときは、新しく投稿しない（理由を控える）');
  /* 控えが無いとき。 */
  const envN=await mkEnv();
  await envN.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('mon.post.kick','x','x')`).run();
  reset();
  k=await W.jobMonPostKick(envN);
  ok(!k.ok&&k.error==='no_message'&&!posts.length,'★★控えが無いときも、新しく投稿しない');
  /* ⚙のボタン（POST /mon/post）は今までどおり（控えがあれば書き換え・無ければ出す）。 */
  reset();
  const rp=await api(envN,'/mon/post',{});
  ok(rp.ok&&posts.length===1&&!posts[0].patch,'★⚙の「ボタンのメッセージを出す」は今までどおり');
  /* 診断と Actions。 */
  const D=await import('../proxy-sync/d1-diag.mjs');
  const t=D.monPostText([{ k:'mon.msg', v:JSON.stringify({ ch:'1234567890', id:'99', at:'2026-12-06T00:00:00Z' }) },{ k:'mon.post.last', v:JSON.stringify(last) }]).join('\n');
  console.log(t.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/控え：あり（チャンネル …7890/.test(t)&&/できた・いまのメッセージを書き換えた（新しく出していない）/.test(t)&&/申し込みの入口の文：入っている/.test(t)&&!/1234567890/.test(t),'★★診断：書き換えの結果（チャンネルは下4桁）');
  ok(/'mon\.post\.kick'/.test(D.monPostKickSql('x')),'★印の SQL');
  const fs2=await import('node:fs');
  const wf=fs2.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/mon_post_now:/.test(wf)&&/if: inputs\.mon_post_now && !inputs\.dry_run/.test(wf)&&/d1-diag\.mjs --mon-post-kick/.test(wf),'★★Actions から印を置ける（dry_run のときは置かない）');
  const w=fs2.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/try \{ await jobMonPostKick\(env\); \}/.test(w),'★15分ごとの回が印を拾う');
}
await T.done();
