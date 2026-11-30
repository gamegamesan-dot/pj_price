/* Worker：モニターを Discord のロールで始める（8.133・段B・カジの依頼）

   ・カジが Discord でモニターのロールを付けたら、そこから3日（⚙ monBtnHours・既定72時間）
   ・15分ごとの回が Discord の監査ログ（ロールの付け外し・action_type=25）を読む。始まりはロールを付けた時刻
   ・1人1回：2回目のロールはすぐ外して運営に知らせる（「やり直しを許す」を押した人は始められる）
   ・始めたら半額コードを作り、運営に知らせる。終わる前日（24時間前）に有料プランの案内とコードを DM
     （DM が届かなければ、運営に送る文を出す）。時間が来たら見回りがロールを外す
   ・カジがロールを手で外したら、そこで終わり。pj-sync 自身の付け外し・入にする前の記録・前の形のモニター（mem）は数えない
   ・⚙が切なら何もしない。監査ログを読めなければ運営に1日1回知らせる */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, ROOT } from './lib.mjs';
const T=harness('Worker：モニターを Discord のロールで始める（8.133）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('monrole');
const GUILD='900', ROLE={ monitor:'11', light:'12', standard:'13', premium:'14' }, KAJI='100000000000000077';
const BOT='123456789012345678';
const TOKEN=Buffer.from(BOT).toString('base64').replace(/=+$/,'')+'.AbCdEf.secret-part';
const EPOCH=1420070400000n;
const sf=(ms)=>((BigInt(Math.floor(ms))-EPOCH)<<22n).toString();
const userId=(days,n)=>((BigInt(Math.floor(Date.now()-days*86400000))-EPOCH)<<22n|BigInt(n)).toString();
/* ---- 偽の Discord・Shopify ---- */
let audit=[], auditFail=0, roles={}, dms=[], dmFail={}, told=[], made=[], calls=[];
const J=(o,st)=>new Response(JSON.stringify(o),{ status:st||200 });
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET').toUpperCase();
  let x;
  if(/\/api\/webhooks\//.test(url)){ told.push(JSON.parse(String(o.body||'{}')).content||''); return new Response(null,{status:204}); }
  if(/\/admin\/oauth\/access_token/.test(url))return J({ access_token:'shpat_SECRET', scope:'write_products,write_customers,write_discounts', expires_in:86399 });
  if(/\/admin\/api\/.*graphql/.test(url)){
    const b=JSON.parse(o.body);
    if(/discountCodeBasicCreate/.test(b.query)){ made.push(b.variables.d); return J({ data:{ discountCodeBasicCreate:{ userErrors:[], codeDiscountNode:{ id:'gid://shopify/DiscountCodeNode/'+(1000+made.length) } } } }); }
    return J({ data:{} });
  }
  if(/discord\.com\/api\/v10/.test(url)){
    const path=url.replace(/^https:\/\/discord\.com\/api\/v10/,'');
    calls.push({ m, path });
    if((x=/^\/guilds\/(\d+)\/audit-logs\?action_type=25&limit=(\d+)&after=(\d+)$/.exec(path))){
      if(auditFail){ return J({ code:50013 },403); }
      const after=BigInt(x[3]);
      const es=audit.filter((e)=>BigInt(e.id)>after).slice(0,Number(x[2]));
      return J({ audit_log_entries:es.slice().reverse(), users:es.map((e)=>({ id:e.target_id, username:'user'+e.target_id.slice(-3), global_name:'表示名'+e.target_id.slice(-3) })) });
    }
    if((x=/^\/guilds\/(\d+)\/members\/(\d+)\/roles\/(\d+)$/.exec(path))){
      roles[x[2]]=roles[x[2]]||new Set();
      if(m==='PUT')roles[x[2]].add(x[3]); else roles[x[2]].delete(x[3]);
      return new Response(null,{ status:204 });
    }
    if(path==='/users/@me/channels'){ const to=JSON.parse(o.body).recipient_id; return J({ id:'8'+to.slice(-6) }); }
    if((x=/^\/channels\/(8\d+)\/messages$/.exec(path))){
      const who=Object.keys(dmFail).filter((k)=>('8'+k.slice(-6))===x[1])[0];
      if(who)return J({ code:50007 },403);
      dms.push({ ch:x[1], content:JSON.parse(o.body).content });
      return J({ id:'m'+dms.length });
    }
    return J({},404);
  }
  return J({});
};
const SET0={ memOn:true, memGuild:GUILD, memRoleMonitor:ROLE.monitor, memRoleLight:ROLE.light, memRoleStandard:ROLE.standard,
  memRolePremium:ROLE.premium, memVarLight:'111', subShopAdmin:'pj-test.myshopify.com', subOn:false, gdIdxOn:false,
  monRoleOn:true, monBtnUrl:'https://example.com/pages/omakase-search' };
const setCfg=async(env,set)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},SET0,set||{}) }),new Date().toISOString()).run();
const mkEnv=async(set)=>{ const env=makeEnv({ DISCORD_BOT_TOKEN:TOKEN, SHOPIFY_CLIENT_ID:'cid', SHOPIFY_CLIENT_SECRET:'csec',
  DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' }); await setCfg(env,set); return env; };
const reset=()=>{ told=[]; dms=[]; made=[]; calls=[]; W.shopReset(); };
let seq=0;
const ev=(ms,target,kind,by)=>{ const e={ id:(BigInt(sf(ms))+BigInt(++seq)).toString(), user_id:by||KAJI, target_id:target, action_type:25,
  changes:[{ key:kind==='rm'?'$remove':'$add', new_value:[{ id:ROLE.monitor, name:'モニター' }] }] }; audit.push(e); return e; };
const row=async(env,dc)=>await env.DB.prepare(`SELECT * FROM mon WHERE dc=?`).bind(dc).first();

console.log('=== ① 切なら何もしない・入にする前の記録は数えない ===');
const env=await mkEnv();
{
  ok(W.dcBotId({ DISCORD_BOT_TOKEN:TOKEN })===BOT&&W.dcBotId({})==='','★ボットの番号はトークンから分かる（鍵は控えない）');
  const off=await mkEnv({ monRoleOn:false });
  reset();
  let r=await W.jobMonRoleWatch(off,{});
  ok(r.skip_why==='off'&&calls.length===0,'★★★⚙が切なら、監査ログも読まない');
  const old=userId(100,1);
  ev(Date.now()-3600000,old,'add');                          // 入にする前（1時間前）に付けたロール
  reset();
  r=await W.jobMonRoleWatch(env,{});
  ok(r.ok&&r.start===0&&!(await row(env,old)),'★★★入にする前に付けたロールは数えない（前からロールを持っている人を、新しいモニターにしない）');
  ok(calls.some((c)=>/audit-logs\?action_type=25&limit=100&after=\d+$/.test(c.path)),'★監査ログは、ロールの付け外しだけを読む');
  const st=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='mon.role'`).first()).v);
  ok(Math.abs(st.since_ms-Date.now())<5000,'★入にして最初に読んだ時刻を控える（そこから数える）');
  /* 試験のため、入にした時刻を30分前にずらす（1時間前のロールは数えないまま）。 */
  const s30=Date.now()-30*60000;
  await env.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='mon.role'`).bind(JSON.stringify({ since_ms:s30, last:W.dcIdOfMs(s30) })).run();
}

console.log('=== ② ロールを付けたら始める ===');
const A=userId(30,2);
{
  const t0=Date.now()-5*60000;                                // 5分前に付けた
  ev(t0,A,'add');
  reset();
  const r=await W.jobMonRoleWatch(env,{});
  const m=await row(env,A);
  console.log('   '+JSON.stringify(r)+'　'+(told[0]||'').replace(/\n/g,' ／ '));
  ok(r.start===1&&m.state==='active','★★★カジがロールを付けたら始める');
  ok(Math.abs(Date.parse(m.from_at)-t0)<2000&&Math.abs(Date.parse(m.end_at)-(t0+72*3600000))<2000,'★★★始まりはロールを付けた時刻。そこから3日（72時間）');
  ok(/^MON-/.test(m.code)&&made.length===1&&made[0].customerGets.value.percentage===0.5&&made[0].recurringCycleLimit===1,'★★★その人だけの半額コードを作る');
  ok(told.length===1&&/モニターを始めました（Discord …/.test(told[0])&&/半額コード：作りました/.test(told[0])&&told[0].indexOf(A)<0,'★★運営に知らせる（Discord の番号は下4桁だけ）');
  ok(m.dc_name==='表示名'+A.slice(-3),'★表示名は⚙が入なら控える');
  /* 8.134（カジの依頼）始めたときに本人にも DM（全件のチャンネルの場所・終わりの日時・購入には有料プランが要ること）。 */
  console.log('   '+((dms[0]||{}).content||'').replace(/\n/g,' ／ '));
  ok(dms.length===1&&/モニターを始めました/.test(dms[0].content)&&dms[0].content.indexOf('<t:'+Math.floor(Date.parse(m.end_at)/1000)+':f>')>=0
     &&/購入には有料プランの会員になる必要があります/.test(dms[0].content)&&/omakase-search/.test(dms[0].content),
     '★★★8.134 始めたときに本人へ DM：終わりの日時・購入には有料プランが要ること・申し込みページ');
  ok(!/discord\.com\/channels/.test(dms[0].content)&&dms[0].content.indexOf(m.code)<0,'★全件のチャンネルID が空ならリンクの行は入れない・コードは前日の知らせで渡す');
  ok(/始めたときの DM：送りました/.test(told[0]),'★運営への知らせに、DM を送れたか');
  ok(!calls.some((c)=>c.m==='PUT'),'★ロールは付け直さない（カジが付けたまま）');
  reset();
  const r2=await W.jobMonRoleWatch(env,{});
  ok(r2.start===0&&calls.length===1,'★★同じ記録を2回数えない（前に読んだところから読む）');
}

console.log('=== ②b 全件のチャンネルのリンク・DM が届かないとき（8.134）===');
{
  const env2=await mkEnv({ monAllCh:'5550001' });
  const a0=audit.length;                                           // 試しの記録は、あとの段（もとの env）に見せない
  reset();
  await W.jobMonRoleWatch(env2,{});                                 // 入にした時刻を控える
  const s30=Date.now()-30*60000;
  await env2.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='mon.role'`).bind(JSON.stringify({ since_ms:s30, last:W.dcIdOfMs(s30) })).run();
  const G=userId(30,8), H=userId(30,9);
  ev(Date.now()-4000,G,'add');
  reset();
  await W.jobMonRoleWatch(env2,{});
  const c=(dms[0]||{}).content||'';
  ok(/全部の商品はこちらのチャンネルです：\nhttps:\/\/discord\.com\/channels\/900\/5550001\n/.test(c),'★★★⚙の全件のチャンネルID から、チャンネルのリンクを入れる（行の最後に単独）');
  ok(W.urlGap(c)===c,'★★リンクの直後に字を続けない（8.126）');
  dmFail[H]=1;
  ev(Date.now()-3000,H,'add');
  reset();
  const r=await W.jobMonRoleWatch(env2,{});
  console.log('   '+(told[1]||'').split('\n')[0]);
  ok(r.start===1&&dms.length===0&&told.length===2&&/始めたときの DM：送れませんでした/.test(told[0])
     &&/モニターを始めたときの DM を送れませんでした（Discord …/.test(told[1])&&/DM を受け取らない設定/.test(told[1])
     &&/手で送るときの文：\n[\s\S]*discord\.com\/channels\/900\/5550001/.test(told[1])&&told[1].indexOf(H)<0,
     '★★★DM を受け取らない設定の人には、運営のチャンネルに送る文を出す（Discord の番号は下4桁だけ）');
  delete dmFail[H];
  audit.length=a0;
}

console.log('=== ③ 終わる前日の知らせ・終わり ===');
{
  await env.DB.prepare(`UPDATE mon SET end_at=? WHERE dc=?`).bind(new Date(Date.now()+23*3600000).toISOString(),A).run();
  reset();
  let t=await W.jobMonTick(env,{});
  const m=await row(env,A);
  console.log('   '+(dms[0]||{}).content.replace(/\n/g,' ／ '));
  ok(t.warn===1&&dms.length===1&&m.warn_at,'★★★終わる前日（24時間前）に DM で知らせる');
  ok(/で終わります/.test(dms[0].content)&&/有料プランの会員になると、全部の商品を見続けられて、購入もできます/.test(dms[0].content)
     &&dms[0].content.indexOf('`'+m.code+'`')>=0&&/最初の1か月が半額/.test(dms[0].content)&&!/最初の3回/.test(dms[0].content)&&/omakase-search/.test(dms[0].content),
     '★★★前日の DM に、有料プランの案内・その人だけの半額コード・申し込みページ');
  await env.DB.prepare(`UPDATE mon SET end_at=? WHERE dc=?`).bind(new Date(Date.now()-1000).toISOString(),A).run();
  roles[A]=new Set([ROLE.monitor]);
  reset();
  t=await W.jobMonTick(env,{});
  ok(t.end===1&&!roles[A].has(ROLE.monitor)&&(await row(env,A)).state==='ended','★★★3日たったらロールを外す');
  ok(/モニターが終わりました/.test((dms[0]||{}).content||'')&&/有料プランの会員になると/.test(dms[0].content),'★★終了時の DM にも有料プランの案内');
}

console.log('=== ④ 1人1回：2回目のロールはすぐ外して知らせる ===');
{
  ev(Date.now()-60000,A,'add');
  roles[A]=new Set([ROLE.monitor]);
  reset();
  const r=await W.jobMonRoleWatch(env,{});
  console.log('   '+(told[0]||'').replace(/\n/g,' ／ '));
  ok(r.again===1&&r.start===0&&!roles[A].has(ROLE.monitor)&&calls.some((c)=>c.m==='DELETE'&&c.path==='/guilds/900/members/'+A+'/roles/11'),'★★★2回目にロールが付いたら、すぐ外す');
  ok(/1人1回です。2回目のロールが付いたので外しました/.test(told[0])&&/やり直しを許す/.test(told[0])&&told[0].indexOf(A)<0,'★★★運営に知らせる（やり直しの方法も）');
  ok((await row(env,A)).state==='ended'&&made.length===0,'★控えは変えない・コードも作らない');
  /* やり直しを許した人は、もう一度始められる。 */
  const rt=await asJson(await worker.fetch(new Request('https://x/mon/retry',{ method:'POST', headers:{ 'X-PJ-Key':'k','content-type':'application/json' }, body:JSON.stringify({ dc:A }) }),env,{}));
  ok(rt.body.ok,'（やり直しを許す）');
  ev(Date.now()-30000,A,'add');
  reset();
  const r2=await W.jobMonRoleWatch(env,{});
  const m=await row(env,A);
  ok(r2.start===1&&m.state==='active'&&m.n===2&&m.warn_at===null,'★★★「やり直しを許す」を押した人は、もう一度始められる（知らせの印も最初から）');
}

console.log('=== ⑤ 数えないもの ===');
{
  /* pj-sync 自身が付けたロール。 */
  const B=userId(30,3);
  ev(Date.now()-20000,B,'add',BOT);
  /* 手でつないだ前の形のモニター（mem・期限の内）。 */
  const C=userId(30,4);
  await env.DB.prepare(`INSERT INTO mem (cust,dc,plan,paid_to,state,mon_from,at,created_at) VALUES ('7000004371',?,'monitor','','active',?,?,?)`)
    .bind(C,new Date().toISOString(),new Date().toISOString(),new Date().toISOString()).run();
  ev(Date.now()-10000,C,'add');
  /* ほかのロール。 */
  const D=userId(30,5);
  audit.push({ id:(BigInt(sf(Date.now()-5000))+BigInt(++seq)).toString(), user_id:KAJI, target_id:D, action_type:25,
    changes:[{ key:'$add', new_value:[{ id:ROLE.light, name:'ライト' }] }] });
  reset();
  const r=await W.jobMonRoleWatch(env,{});
  ok(!(await row(env,B))&&!(await row(env,C))&&!(await row(env,D))&&r.start===0,'★★★pj-sync 自身の付け外し・前の形のモニター（mem）・ほかのロールは数えない');
  ok(!calls.some((c)=>c.m==='DELETE'),'★★前の形のモニターのロールは外さない（12/18・12/19 まで今のまま）');
}

console.log('=== ⑥ カジがロールを手で外したら終わり ===');
{
  const E=userId(30,6);
  ev(Date.now()-2000,E,'add');
  await W.jobMonRoleWatch(env,{});
  ok((await row(env,E)).state==='active','（始まった）');
  ev(Date.now()-1000,E,'rm');
  reset();
  const r=await W.jobMonRoleWatch(env,{});
  const m=await row(env,E);
  ok(r.stop===1&&m.state==='ended'&&m.ended_at&&dms.length===0,'★★★カジがロールを手で外したら、そこで終わり（DM は出さない）');
  reset();
  const t=await W.jobMonTick(env,{});
  ok(t.end===0&&t.warn===0,'★見回りも、もう触らない');
}

console.log('=== ⑦ DM が届かないとき・監査ログを読めないとき ===');
{
  const F=userId(30,7);
  ev(Date.now()-500,F,'add');
  await W.jobMonRoleWatch(env,{});
  await env.DB.prepare(`UPDATE mon SET end_at=? WHERE dc=?`).bind(new Date(Date.now()+20*3600000).toISOString(),F).run();
  dmFail[F]=1; reset();
  await W.jobMonTick(env,{});
  const m=await row(env,F);
  console.log('   '+(told[0]||'').split('\n')[0]);
  ok(m.dm_ok===0&&told.length===1&&/前日の知らせを DM で送れませんでした（Discord …/.test(told[0])&&/DM を受け取らない設定/.test(told[0])
     &&/手で送るときの文：/.test(told[0])&&told[0].indexOf(m.code)>=0,'★★★DM が届かなければ、運営に知らせて送る文を出す（コードも）');
  delete dmFail[F];
  auditFail=1; reset();
  let r=await W.jobMonRoleWatch(env,{});
  ok(!r.ok&&/監査ログを表示」の権限がありません/.test(r.error)&&told.length===1&&/監査ログ）を読めませんでした/.test(told[0]),'★★★権限が無くて読めなければ、運営に知らせる');
  reset();
  r=await W.jobMonRoleWatch(env,{});
  ok(told.length===0,'★★同じ日にもう一度は知らせない');
  auditFail=0;
  const l=(await asJson(await worker.fetch(get('/mon'),env,{}))).body;
  ok(l.role_on===true&&/監査ログを表示/.test(l.role.error),'★⚙の一覧に、入／切と読めない理由を出す');
}

console.log('=== ⑧ 作り ===');
{
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  const A2=(u,m)=>{ try{ W.assertReadOnly(u,m,{},false); return true; }catch(e){ return false; } };
  ok(A2('https://discord.com/api/v10/guilds/900/audit-logs?action_type=25&limit=100&after=1','GET')
     &&!A2('https://discord.com/api/v10/guilds/900/audit-logs?limit=100','GET')&&!A2('https://discord.com/api/v10/guilds/900/audit-logs?action_type=25&limit=100&after=1','POST'),
     '★★監査ログは、ロールの付け外しを読むだけ（ほかの記録・書き込みは許していない）');
  const cr=/if \(cron\.indexOf\("\*\/15"\) === 0\) \{[\s\S]{0,2500}/.exec(src)[0];
  ok(cr.indexOf('jobMonRoleWatch(env, {})')>=0&&cr.indexOf('jobMonRoleWatch(env, {})')<cr.indexOf('jobMonTick(env, {})'),'★15分ごとの回で、見回りより先に読む');
  const runs=JSON.stringify(await env.DB.prepare(`SELECT * FROM sync_runs`).all())+JSON.stringify(await env.DB.prepare(`SELECT v FROM sync_state WHERE k='mon.role'`).all());
  ok(runs.indexOf('secret-part')<0&&runs.indexOf(TOKEN)<0,'★★★記録にボットの鍵を出さない');
}
T.done();
