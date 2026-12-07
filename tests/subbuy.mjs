/* 決まり＋Worker：会員用の商品の注文を控えて、1週間の点数を数える（8.120・段1）

   ・プランごとに「1週間に◯点まで」（⚙ subLimW◯。既定 ライト5・スタンダード20・プレミアム50）
   ・週は締めの曜日（⚙・既定 月曜）の次の日の 0:00（日本時間）から
   ・注文の webhook から、会員用の商品（SKU が SUB-<JAN>-…）の行だけを控える
     （注文の番号・会員番号・JAN・点数・日時だけ。氏名・住所・メール・金額は残さない）
   ・1週間の上限を超えた注文、同じ商品を注文を分けて上限より多く買った注文は、運営に知らせる
     （pj は注文を止めない）
   ・取り消し・返金のぶんは今週の合計から引く。同じ注文・同じ返金を2回数えない */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('決まり＋Worker：会員用の商品の注文の控えと1週間の点数（8.120）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('subbuy');

console.log('=== ① 1週間の上限と週の区切り（決まりは1か所）===');
{
  ok(SUBPLAN.weekCap('light',{})===5&&SUBPLAN.weekCap('standard',{})===20&&SUBPLAN.weekCap('premium',{})===50,
     '★★★既定は ライト5・スタンダード20・プレミアム50点');
  ok(SUBPLAN.weekCap('premium',{ subLimWPremium:60 })===60,'★★★⚙で変えられる');
  ok(SUBPLAN.weekCap('monitor',{ subLimWLight:7 })===7,'★★★いまのモニターはライトの数で見る');
  ok(SUBPLAN.weekKey('2026-11-30T14:59:59Z','月')==='2026-11-24','★★★月曜 23:59（日本時間）までは前の週');
  ok(SUBPLAN.weekKey('2026-11-30T15:00:00Z','月')==='2026-12-01','★★★火曜 0:00 から次の週');
  ok(SUBPLAN.weekKey('2026-12-06T03:00:00Z','')==='2026-12-01','★空なら月曜が締め');
  ok(SUBPLAN.weekKey('2026-12-06T03:00:00Z','土')==='2026-12-06','★★締めの曜日を変えれば週も変わる（土曜が締め→日曜から）');
  ok(SUBPLAN.limIds('light').w==='subLimWLight'&&SUBPLAN.limIds('monitor').w==='subLimWLight','★⚙の名前は limIds の1か所');
}

/* ---- Worker ---- */
const SECRET='shpss-test-secret';
let told=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u);
  /* 8.136 会員でない人の注文の知らせ（別の試験 allch.mjs で見る）は、ここでは数えない。 */
  if(/\/api\/webhooks\//.test(url)){ const c0=JSON.parse(String((i||{}).body||'{}')).content||''; if(!/会員でない人の注文/.test(c0))told.push(c0); return new Response(null,{status:204}); }
  return new Response('{}',{status:200});
};
const env=makeEnv({ STAFF_KEY:'staff-key-123', SHOPIFY_WEBHOOK_SECRET:SECRET,
  DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ memOn:false, subOn:false, gdIdxOn:false } }),
        new Date().toISOString()).run();
const hmac=async(raw)=>{
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(SECRET),{ name:'HMAC', hash:'SHA-256' },false,['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(raw)))));
};
const hook=async(body,topic)=>{
  const raw=JSON.stringify(body);
  return (await asJson(await worker.fetch(new Request('https://x/mem/hook',{ method:'POST',
    headers:{ 'content-type':'application/json','X-Shopify-Topic':topic||'orders/paid',
      'X-Shopify-Hmac-Sha256':await hmac(raw) }, body:raw }),env,{}))).body;
};
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const J=(n)=>'49023705520'+String(n).padStart(2,'0');
const C1='7000004371', C2='7000005347';
let seq=100;
const order=(id,cust,tags,lines,at,extra)=>Object.assign({ id:String(id), name:'#'+id, created_at:at||'2026-12-02T03:00:00Z',
  customer:{ id:cust, tags:tags, email:'secret@example.com', first_name:'山田', last_name:'太郎' },
  shipping_address:{ address1:'東京都どこか1-2-3', name:'山田 太郎' },
  line_items:lines.map((l)=>({ id:String(++seq), sku:l.sku||('SUB-'+l.jan+'-20261201'), quantity:l.qty,
    title:'ひみつの商品名', price:'3645' })) },extra||{});
const rows=async()=>(await env.DB.prepare(`SELECT * FROM sub_buy ORDER BY id`).all()).results;

console.log('=== ② 注文を控える（会員用の商品の行だけ・人の情報は残さない）===');
{
  let r=await hook(order(9001,C1,'member-list, grade-light',[{ jan:J(1), qty:1 },{ jan:J(2), qty:1 },
    { sku:'OS-4902370552099-20261201', qty:3 },{ sku:'ONE-12-20261201', qty:1 }]));
  const a=await rows();
  console.log('   '+JSON.stringify(r.buy||r));
  ok(a.length===2&&a.every((x)=>x.order_id==='9001'&&x.cust===C1&&x.week==='2026-12-01'&&x.plan==='light'),
     '★★★会員用の商品（SUB-）の行だけを、会員番号・週・プランつきで控える');
  ok(!a.some((x)=>/^one-|^OS/i.test(x.jan)),'★★海外向け（os-）・1点もの（one-）は数えない');
  const dump=JSON.stringify(a);
  ok(!/山田|太郎|secret@|東京都|ひみつ|3645/.test(dump),'★★★氏名・住所・メール・商品名・金額は残さない');
  const cols=Object.keys(a[0]).sort().join();
  ok(cols==='at,back,canceled_at,created_at,cust,id,jan,line_id,order_id,order_no,plan,qty,week','★★★控える列はこれだけ');
  /* 同じ注文が orders/create でもう一度来る（行の番号は同じ）。 */
  const dupBody=order(9001,C1,'member-list, grade-light',[]);
  dupBody.line_items=[{ id:String(a[0].line_id), sku:'SUB-'+J(1)+'-20261201', quantity:1 },
                      { id:String(a[1].line_id), sku:'SUB-'+J(2)+'-20261201', quantity:1 }];
  r=await hook(dupBody,'orders/create');
  ok((await rows()).length===2&&!r.buy,'★★★同じ注文の同じ行は1回だけ（create と paid の両方が来ても）');
  ok(told.length===0,'★上限の内なら知らせない');
}

console.log('=== ③ 1週間の上限を超えたら運営に知らせる ===');
{
  /* ライト（週5点）：いま2点（①の2行）＋別の行が1つ入っているかもしれないので数え直す。 */
  await env.DB.prepare(`DELETE FROM sub_buy`).run();
  told=[];
  await hook(order(9101,C1,'member-list, grade-light',[{ jan:J(1), qty:1 },{ jan:J(2), qty:1 },{ jan:J(3), qty:1 }]));
  await hook(order(9102,C1,'member-list, grade-light',[{ jan:J(4), qty:1 },{ jan:J(5), qty:1 }]));
  ok(told.length===0,'★★ちょうど5点までは知らせない');
  const b9103=order(9103,C1,'member-list, grade-light',[{ jan:J(6), qty:1 }]);
  const r=await hook(b9103);
  console.log('   '+(told[0]||'').replace(/\n/g,' ／ '));
  ok(told.length===1&&/今週の上限を超えた注文/.test(told[0])&&/今週の合計 6点／上限 5点/.test(told[0]),
     '★★★6点目の注文で運営に知らせる（今週の合計と上限）');
  ok(/#9103/.test(told[0])&&/…4371/.test(told[0])&&/ライト/.test(told[0]),'★★★注文番号・会員番号の下4桁・プランを出す');
  ok(!new RegExp(C1).test(told[0])&&!/山田|secret@|東京都|ひみつ/.test(told[0]),'★★★会員番号の全部・氏名・メール・住所・商品名は出さない');
  ok(/手でお願いします/.test(told[0])&&r.buy&&r.buy.over===1,'★★pj は注文を止めない（手で対応と書く）');
  await hook(b9103,'orders/create');
  ok(told.length===1,'★★★同じ注文を2回知らせない');
  /* 週が変われば、また0から。 */
  told=[];
  await hook(order(9104,C1,'member-list, grade-light',[{ jan:J(7), qty:1 }],'2026-12-08T15:00:00Z'));
  ok(told.length===0&&(await W.subWeekOf(env,C1,'2026-12-08')).n===1,'★★★次の週はまた0から数える');
}

console.log('=== ④ 同じ商品を注文を分けて上限より多く ===');
{
  told=[];
  /* プレミアム（1商品5点・週50点）：3点＋3点＝6点。 */
  await hook(order(9201,C2,'member-list, grade-premium',[{ jan:J(10), qty:3 }]));
  ok(told.length===0,'★1つめは上限の内');
  await hook(order(9202,C2,'member-list, grade-premium',[{ jan:J(10), qty:3 }]));
  console.log('   '+(told[0]||'').replace(/\n/g,' ／ '));
  ok(told.length===1&&/同じ商品（\d+）を今週 合計 6点／上限 5点/.test(told[0])&&/プレミアム/.test(told[0]),
     '★★★注文を分けて同じ商品を上限より多く買ったら知らせる');
}

console.log('=== ⑤ プランの見分け方 ===');
{
  /* 会員の控え（mem）でいま会員なら、そのプラン（注文のタグより先）。 */
  await env.DB.prepare(`INSERT INTO mem (cust,dc,plan,paid_to,state,at,created_at) VALUES (?1,'1','standard',?2,'active',?3,?3)`)
    .bind('7000000010',new Date(Date.now()+20*86400000).toISOString(),new Date().toISOString()).run();
  ok(await W.subBuyPlan(env,'7000000010',['grade-light'],Date.now())==='standard','★★会員の控えでいま会員なら、そのプラン');
  ok(await W.subBuyPlan(env,'7000000011',['member-list','grade-light','grade-premium'],Date.now())==='premium','★控えに無ければ顧客のタグのいちばん上');
  ok(await W.subBuyPlan(env,'7000000012',[],Date.now())==='','★分からなければ空');
  told=[];
  for(let i=0;i<6;i++) await hook(order(9300+i,'7000000012','',[{ jan:J(20+i), qty:1 }]));
  ok(told.length===1&&/分かりません（ライトの上限で見ました）/.test(told[0]),'★★★プランが分からない注文は、いちばんきびしい上限（ライト）で見る');
  /* モニター（いまの2人）はライト相当。 */
  told=[];
  for(let i=0;i<6;i++) await hook(order(9400+i,'7000006803','member-list, grade-monitor',[{ jan:J(30+i), qty:1 }]));
  ok(told.length===1&&/上限 5点/.test(told[0])&&/モニター/.test(told[0]),'★★★いまのモニターは週5点（ライト相当）');
}

console.log('=== ⑥ 取り消し・返金は今週の合計から引く ===');
{
  const wk='2026-12-01';
  const n0=(await W.subWeekOf(env,C1,wk)).n;
  console.log('   いま '+n0+'点');
  ok(n0===6,'★いま6点');
  const line=(await env.DB.prepare(`SELECT line_id FROM sub_buy WHERE order_id='9103'`).first()).line_id;
  let r=await hook({ id:'555', order_id:9103, refund_line_items:[{ line_item_id:Number(line), quantity:1 }] },'refunds/create');
  ok(r.refund&&r.refund.n===1&&(await W.subWeekOf(env,C1,wk)).n===5,'★★★返金した点数を引く（6→5点）');
  r=await hook({ id:'555', order_id:9103, refund_line_items:[{ line_item_id:Number(line), quantity:1 }] },'refunds/create');
  ok(r.refund.same===true&&(await W.subWeekOf(env,C1,wk)).n===5,'★★★同じ返金を2回引かない');
  r=await hook({ id:'9102', cancelled_at:'2026-12-03T00:00:00Z' },'orders/cancelled');
  ok(r.cancel&&r.cancel.n===2&&(await W.subWeekOf(env,C1,wk)).n===3,'★★★取り消した注文は合計から外す（5→3点）');
  r=await hook({ id:'9102', cancelled_at:'2026-12-03T00:00:00Z' },'orders/cancelled');
  ok(r.cancel.n===0,'★2回目は何もしない');
  const bad=await asJson(await worker.fetch(new Request('https://x/mem/hook',{ method:'POST',
    headers:{ 'X-Shopify-Topic':'orders/cancelled','X-Shopify-Hmac-Sha256':'bad' }, body:'{"id":"9101"}' }),env,{}));
  ok(bad.status===401&&(await W.subWeekOf(env,C1,wk)).n===3,'★★★署名が違う知らせは受けない');
}

console.log('=== ⑦ 会員の一覧・確認用の出力・表が無いとき ===');
{
  await env.DB.prepare(`INSERT INTO mem (cust,dc,plan,paid_to,state,at,created_at) VALUES (?1,'2','light',?2,'active',?3,?3)`)
    .bind(C1,new Date(Date.now()+20*86400000).toISOString(),new Date().toISOString()).run();
  const wkNow=SUBPLAN.weekKey(Date.now(),'');
  /* ③ の「次の週」の注文（2026-12-08 の週）は、いまがその週になると今週に数えてしまう（12/8 から落ちていた）。
     その注文は遠い週へよけてから、2026-12-01 の週の注文を「いまの週」に移す。 */
  if(wkNow!=='2026-12-01')await env.DB.prepare(`UPDATE sub_buy SET week='2000-01-04' WHERE cust=?1 AND order_id='9104'`).bind(C1).run();
  await env.DB.prepare(`UPDATE sub_buy SET week=?1 WHERE cust=?2 AND week='2026-12-01'`).bind(wkNow,C1).run();
  const d=await api('/mem');
  const me=(d.rows||[]).filter((x)=>x.cust===C1)[0]||{};
  console.log('   '+JSON.stringify({ week:d.week, wkNow, ok:d.week_ok, n:me.week_n, cap:me.week_cap }));
  ok(d.week_ok===true&&d.week===wkNow&&me.week_n===3&&me.week_cap===5,'★★★会員の一覧に「今週◯点／上限◯点」を返す');
  const q=DIAG.Q_SUB_WEEK;
  ok(/substr\(cust,-4\)/.test(q)&&!/name|title|price|email/.test(q),'★★★確認用の出力は会員番号の下4桁・数だけ');
  const y=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/--sub-week/.test(y),'★Actions から読める');
  const sql=fs.readFileSync(new URL('../proxy-sync/migrate-0080-sub-buy.sql',import.meta.url),'utf8').replace(/--.*$/gm,'');
  ok(!/name|mail|address|price|yen|UPDATE|%/i.test(sql),'★★★移行は表を足すだけ（氏名・メール・住所・金額の列なし・データを動かさない）');
  ok(W.schemaFixOf('sub_buy')==='migrate-0080-sub-buy.sql','★表が無いときに流すマイグレーション');
  /* 表が無い D1（列の有無は Worker が覚えるので、別に読み込んだ Worker で確かめる）。 */
  const e2=makeEnv({ SHOPIFY_WEBHOOK_SECRET:SECRET });
  await e2.DB.prepare(`DROP TABLE sub_buy`).run();
  const W2=(await loadWorker('subbuy-notable')).T;
  const r=await W2.subBuyHook(e2,{ notes:[] },order(1,C1,'',[{ jan:J(1), qty:1 }]));
  ok(r.skip==='no_table','★★表が無い D1 でも落ちない（何もしない）');
  const h=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="subLimWLight" value="5"/.test(h)&&/id="subLimWStandard" value="20"/.test(h)&&/id="subLimWPremium" value="50"/.test(h),
     '★★★⚙に「1週間に買える数」（既定 5・20・50）');
  ok((h.match(/'subLimWLight','subLimWStandard','subLimWPremium'/g)||[]).length===2&&/\[ids\.n,ids\.q,ids\.w\]/.test(h),
     '★★⚙を控えて pj-sync に渡す');
  ok(/function memWeekHtml/.test(h),'★会員の一覧に今週の点数を出す');
}
console.log('=== ⑧ ⚙の欄を変えた回数（8.122・仕分けの裏づけ）===');
{
  ok(!/before_json|after_json/.test(DIAG.Q_CFG_KEYS),'★★★履歴の値（前の値・後の値）は読まない');
  const c=DIAG.cfgKeysSum([{ at:'2026-11-20T00:00:00Z', keys:'subMonFrom,fx' },{ at:'2026-11-25T00:00:00Z', keys:'subMonFrom' },
    { at:'2026-11-10T00:00:00Z', keys:'bad key!,memGuild' }]);
  ok(c.writes===3&&c.list[0].key==='subMonFrom'&&c.list[0].n===2&&c.list[0].last.slice(0,10)==='2026-11-25','★★欄ごとに回数と最後の日を数える（多い順）');
  ok(!c.list.some((x)=>/bad/.test(x.key)),'★欄の名前でないものは出さない');
}
T.done();
