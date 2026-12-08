/* 決まり＋Worker：無料の人に見せる商品（10点）（8.132・段A・カジの依頼）

   ・選び方（shared/subfree.js）：利益の上位20%・下位20%を外し、前の日までに出した品は2日出さない・その日の日付で混ぜて10点
     同じ日なら何度選んでも同じ。足りない日はある分だけ。数字は⚙で変えられる
   ・入れ替えは毎朝の配信の30分前（日本時間）。15分ごとの回が、その時刻を過ぎて、まだその日に出していなければ出す
   ・無料のチャンネルの同じメッセージを毎日書き換える（消さない・増やさない）
   ・カードは見るだけ：JAN・購入リンク・見出しのリンクを出さない。案内の文を1通目に出す
   ・⚙が切なら自動では出さない（「いま出す」は切でも出せる）。今日の10点を見る口は管理者だけ */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post, ROOT } from './lib.mjs';
import F from '../shared/subfree.js';
import SUBCARD from '../shared/subcard.js';
const T=harness('決まり＋Worker：無料の人に見せる商品（10点）（8.132）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('subfree');
const CH='600000000000000001';
let dc=[], fail=0, gone={};
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET');
  if(/discord\.com\/api\/v10\/channels\/\d+\/messages/.test(url)){
    const b=o.body?JSON.parse(o.body):null, id=(/messages\/(\d+)$/.exec(url)||[])[1]||'';
    dc.push({ m, url, id, body:b });
    if(fail){ fail--; return new Response(JSON.stringify({ code:50013 }),{status:403}); }
    if(m==='PATCH'&&gone[id])return new Response(JSON.stringify({ code:10008 }),{status:404});
    return new Response(JSON.stringify({ id:id||String(800000+dc.length) }),{status:200});
  }
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  return new Response('{}',{status:200});
};
const setCfg=(env,o)=>env.DB.prepare(
  `INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
   ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at`)
  .bind(JSON.stringify({ at:new Date().toISOString(),
    settings:Object.assign({ subOn:true, gdIdxOn:false, subFreeOn:true, subFreeCh:CH, subHour:9,
      subDomain:'omakase-ship.myshopify.com', monBtnUrl:'https://example.com/pages/omakase-search' },o||{}) }),
    new Date().toISOString()).run();
const add=async(env,jan,price,amz,o)=>{
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,gone_at)
    VALUES (?1,'いろは',0,'NS',?2,?3,'h',?4,?4,?5)`).bind(jan,'ゲーム'+jan.slice(-3),(o||{}).stock===undefined?20:o.stock,at,(o||{}).gone||null).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,fee_ref,fee_tax,size_tier,size_long,size_wid,size_hei,size_g,rank,rank_cat,new_n,checked_at,basis,price_at)
    VALUES (?1,?2,?3,?4,1200,900,90,'s',17,13,1.5,100,900,'ゲーム',3,?5,'カート',?5)`).bind(jan,'B0FR'+jan.slice(-6),'ゲーム'+jan.slice(-3),amz,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at)
    VALUES (?1,1,?3,?2,'',?4,?4,?4,?4)`).bind(jan,price,(o||{}).qty===undefined?2:o.qty,at).run();
};
const JAN=(n)=>'4902370'+String(551000+n);
const mk=async(n,o)=>{ const env=makeEnv({ DISCORD_BOT_TOKEN:'bot-SECRET', DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' }); await setCfg(env,o);
  for(let i=0;i<n;i++) await add(env,JAN(i),3000,4500+i*150);          // 利益が少しずつ違う品
  return env; };
const api=async(env,path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const stateOf=async(env)=>JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free'`).first()).v);

console.log('=== ① 選び方（shared/subfree.js）===');
{
  const rows=Array.from({length:30},(_,i)=>({ key:'J'+String(i).padStart(2,'0'), profit:i*100 }));
  const a=F.pick(rows,F.DEF,'2026-12-01',{});
  console.log('   '+JSON.stringify({ total:a.total, top:a.top, low:a.low, band:a.band, from:a.from, to:a.to, picked:a.picked }));
  ok(F.DEF.n===10&&F.DEF.topPct===20&&F.DEF.lowPct===20&&F.DEF.gapDays===2,'★★★初期値：10点・上位20%・下位20%を外す・前の日までに出した品は2日出さない');
  ok(a.picked.length===10&&a.top===6&&a.low===6&&a.to===2300&&a.from===600,'★★★30件なら上位6件・下位6件を外し、真ん中の18件から10点');
  ok(a.picked.every((k)=>{ const p=Number(k.slice(1))*100; return p>=600&&p<=2300; }),'★★★いちばん利益の大きい品（上位）と薄すぎる品（下位）は出さない');
  ok(JSON.stringify(F.pick(rows,F.DEF,'2026-12-01',{}).picked)===JSON.stringify(a.picked),'★★同じ日なら何度選んでも同じ10点');
  const b=F.pick(rows,F.DEF,'2026-12-02',{ '2026-12-01':a.picked });
  /* 8.170（カジの依頼）前の日に出した品は**候補が足りるかぎり**避ける。真ん中 18件のうち 10点を前の日に出したので、
     まだ出していない 8点をぜんぶ選び、足りない 2点だけ前の日の品で埋める（v421 までは 8点のままだった）。 */
  const freshB=rows.map((r)=>r.key).filter((k)=>{ const p=Number(k.slice(1))*100; return p>=600&&p<=2300&&a.picked.indexOf(k)<0; });
  ok(b.recent===10&&freshB.length===8&&freshB.every((k)=>b.picked.indexOf(k)>=0)&&b.picked.slice(0,8).every((k)=>a.picked.indexOf(k)<0),'★★★前の日に出した品は、候補が足りるかぎり出さない（まだ出していない 8点が先）');
  const c=F.pick(rows,F.DEF,'2026-12-03',{ '2026-12-01':a.picked, '2026-12-02':b.picked });
  const onlyA=a.picked.filter((k)=>b.picked.indexOf(k)<0);
  ok(c.picked.length===10&&c.refill===10&&onlyA.every((k)=>c.picked.slice(0,onlyA.length).indexOf(k)>=0),'★★2日のあいだに全部出してしまったら、出した日が古い品（2日前だけに出した品）から埋める');
  const d=F.pick(rows,F.DEF,'2026-12-04',{ '2026-12-01':a.picked, '2026-12-02':b.picked });
  ok(d.picked.some((k)=>a.picked.indexOf(k)>=0),'★3日前の品は、また出せる');
  ok(b.picked.length===10&&b.refill===2,'★★8.170 足りない日は、前に出した品で埋めて10点にそろえる（足りない 2点だけ）');
  ok(F.pick(rows,{ n:10, topPct:0, lowPct:0, gapDays:0 },'2026-12-01',{}).band===30,'★⚙で 0% にすれば外さない');
  ok(F.pick([{ key:'A', profit:500 },{ key:'B', profit:null },{ key:'C', profit:300 }],F.DEF,'2026-12-01',{}).total===2,'★利益が分からない品は候補にしない');
  ok(F.pick([{ key:'A', profit:500 }],F.DEF,'2026-12-01',{}).picked.join()==='A','★候補が1件だけなら、その1件');
  ok(F.atMin(9)===510&&F.hm(F.atMin(9))==='8:30'&&F.atMin(12)===690&&F.atMin(0)===1410,'★★★入れ替えは毎朝の配信の30分前（9時 → 8:30）');
  const op=F.optOf({ subFreeN:'15', subFreeTopPct:'30', subFreeLowPct:'', subFreeGapDays:'0' });
  ok(op.n===15&&op.topPct===30&&op.lowPct===20&&op.gapDays===0&&F.optOf({ subFreeN:'99' }).n===10,'★⚙で変えられる（空は初期値・おかしな値は初期値）');
  ok(F.DEF.leftMin===2&&F.optOf({}).leftMin===2&&F.optOf({ subFreeLeftMin:'3' }).leftMin===3&&F.optOf({ subFreeLeftMin:'0' }).leftMin===2,
     '★★8.134 残りが◯点以上の品だけ（初期値2・⚙で変えられる）');
}

console.log('=== ② 出す（無料のチャンネルの1通を書き換える）===');
let env;
{
  env=await mk(30);
  dc=[];
  const r=await api(env,'/sub/free/run',{});
  console.log('   '+JSON.stringify(r));
  const posts=dc.filter((x)=>x.m==='POST'), body=posts[0].body;
  ok(r.ok&&r.n===10&&r.posted>=1&&posts.every((x)=>x.url.indexOf('/channels/'+CH+'/')>=0),'★★★⚙の無料のチャンネルに、10点を出す');
  const embeds=posts.flatMap((x)=>x.body.embeds||[]);
  ok(embeds.length===10,'★★カードは10枚');
  const txt=JSON.stringify(posts.map((x)=>x.body));
  ok(!/"name":"JAN"/.test(txt)&&!/4902370551/.test(txt),'★★★JAN を出さない（会員用の商品の住所が JAN から分かるため）');
  ok(!/omakase-ship\.myshopify\.com|\/products\/sub-|購入する\]\(/.test(txt)&&embeds.every((e)=>!e.url),'★★★購入リンク・見出しのリンクを出さない');
  ok(embeds.every((e)=>(e.fields||[]).some((f)=>f.name==='購入'&&f.value==='モニター会員は全てのリストを閲覧いただけます。有料会員になるとご購入いただけます。')),'★★購入の欄は「モニター会員は全てのリストを閲覧いただけます。有料会員になるとご購入いただけます。」（8.162）');
  ok(/今日の商品/.test(body.content)&&/無料でご覧いただける10点/.test(body.content)&&/X（@omakase_bottsun）の DM で「リスト希望」とお送りください/.test(body.content)&&!/モニター希望/.test(body.content)&&/3日間・お一人1回/.test(body.content)
     &&/有料プランの会員/.test(body.content)&&/\nhttps:\/\/example\.com\/pages\/omakase-search$/.test(body.content),'★★★1通目に案内（全件を見るには DM・買うには有料プラン・申し込みページ）');
  /* 8.134（カジの依頼）購入できる数は「残り◯点」だけ・送料は「会員便 ¥200〜¥1,200」の1行だけ。 */
  const fv=(e,n)=>((e.fields||[]).filter((f)=>f.name===n)[0]||{}).value||'';
  console.log('   購入できる数：'+fv(embeds[0],'購入できる数')+'／送料：'+fv(embeds[0],'送料'));
  ok(embeds.every((e)=>fv(e,'購入できる数')==='残り 2点'),'★★★8.134 無料のカードの「購入できる数」は「残り◯点」だけ（お一人◯点までは出さない）');
  ok(embeds.every((e)=>fv(e,'送料')!==''&&!/^会員便 ¥\d[\d,]*〜¥\d[\d,]*$/.test(fv(e,'送料'))),'★★★8.204 無料のカードの送料は、その品のジャンルのチャンネルと同じ書き方（「会員便 ¥◯〜¥◯」の幅は出さない）');
  ok(!/@everyone|@here/.test(txt)&&JSON.stringify(body.allowed_mentions)==='{"parse":[]}','★@everyone は使わない・通知を鳴らさない');
  ok(!/卸値|wholesale|いろは|MW/.test(txt),'★★卸値・仕入れ元は出さない');
  const st=await stateOf(env);
  ok(st.ch===CH&&st.msgs.length===posts.length&&st.day===r.day&&st.hist[r.day].length===10,'★出したメッセージと品を控える');
  /* もう一度出す（同じ日）→ 同じメッセージを書き換える。 */
  dc=[];
  const r2=await api(env,'/sub/free/run',{});
  ok(r2.posted===0&&r2.edited===st.msgs.length&&dc.every((x)=>x.m==='PATCH'&&st.msgs.indexOf(x.id)>=0),'★★★2回目からは同じメッセージを書き換える（増やさない）');
  ok(!dc.some((x)=>x.m==='DELETE'),'★★★メッセージを消さない');
  ok(JSON.stringify(dc.flatMap((x)=>x.body.embeds||[]).map((e)=>e.title))===JSON.stringify(embeds.map((e)=>e.title)),'★★同じ日なら同じ10点');
  /* 誰かがメッセージを消していたら、新しく出す。 */
  gone[st.msgs[0]]=1; dc=[];
  const r3=await api(env,'/sub/free/run',{});
  ok(r3.posted===1&&dc.some((x)=>x.m==='POST'),'★消えていたメッセージは、新しく出し直す');
  gone={};
}

console.log('=== ③ 入れ替えの時刻（毎朝の配信の30分前）===');
{
  const e=await mk(30);
  const at=(h,m)=>Date.parse('2026-12-01T00:00:00Z')-9*3600000+(h*60+m)*60000;   // 日本時間 12/1 h:m
  dc=[];
  let r=await W.jobSubFreeTick(e,at(8,15));
  ok(r.skip==='early'&&dc.length===0,'★★8:15（配信 9時の45分前）は、まだ出さない');
  r=await W.jobSubFreeTick(e,at(8,30));
  ok(r.ok&&r.n===10&&dc.length>=1,'★★★8:30（配信の30分前）に出す');
  dc=[];
  r=await W.jobSubFreeTick(e,at(10,0));
  ok(r.skip==='done'&&dc.length===0,'★★その日にもう出していれば、出さない（1日1回）');
  /* 自動配信の時刻（12時・20時）があれば、その最初の時刻の30分前。 */
  await setCfg(e,{ subAutoOn:true, subAutoHours:'12,20' });
  const fc=await W.subFreeCfg(e);
  ok(fc.base===12&&F.hm(fc.at)==='11:30','★★★自動配信なら、その日の最初の配信（12時）の30分前（11:30）');
  /* ⚙が切なら、自動では出さない。 */
  await setCfg(e,{ subFreeOn:false });
  dc=[];
  r=await W.jobSubFreeTick(e,at(23,0)+86400000);
  ok(r.skip==='off'&&dc.length===0,'★★★⚙が切なら、自動では出さない');
  /* 試験を流す日付で「前の日に出した品」が変わらないよう、控えを消してから出す。 */
  await e.DB.prepare(`DELETE FROM sync_state WHERE k='sub.free'`).run();
  r=await api(e,'/sub/free/run',{});
  ok(r.ok&&r.n===10,'★★「いま出す（試し）」は切でも出せる');
  await setCfg(e,{ subFreeCh:'' });
  r=await api(e,'/sub/free/run',{});
  ok(r.error==='no_channel','★チャンネルID が無ければ出さない');
}

console.log('=== ④ 候補（残り・在庫）と⚙の数 ===');
{
  const e=makeEnv({ DISCORD_BOT_TOKEN:'bot-SECRET' }); await setCfg(e,{ subFreeN:'5' });
  for(let i=0;i<10;i++) await add(e,JAN(i),3000,4500+i*150);
  await add(e,JAN(50),3000,9000,{ stock:0 });                // MW の在庫0
  await add(e,JAN(51),3000,9000,{ gone:'2026-11-29T00:00:00Z' });   // MW が欠品
  await add(e,JAN(52),3000,9000,{ qty:0 });                  // 出せる数0
  await add(e,JAN(53),3000,9000,{ qty:1 });                  // 8.134 残り1（見に来たころには売り切れていることが多い）
  const pk=await api(e,'/sub/free');
  console.log('   '+JSON.stringify({ cand:pk.cand, total:pk.total, top:pk.top, low:pk.low, band:pk.band, n:pk.rows.length, at:pk.at }));
  ok(pk.cand===10&&pk.rows.length===5,'★★★在庫0・欠品・出せる数0の品は候補にしない。⚙の数（5点）だけ選ぶ');
  ok(pk.few===1&&pk.rows.every((r)=>r.jan!==JAN(53))&&pk.opt.leftMin===2,'★★★8.134 残りが2点未満の品は出さない（外した数も返す）');
  await setCfg(e,{ subFreeN:'20', subFreeTopPct:'0', subFreeLowPct:'0', subFreeLeftMin:'1' });
  const pk1=await api(e,'/sub/free');
  ok(pk1.few===0&&pk1.rows.some((r)=>r.jan===JAN(53)),'★★⚙で1にすれば、残り1の品も出す');
  await setCfg(e,{ subFreeN:'5' });
  ok(pk.rows.every((r)=>typeof r.profit==='number'&&r.name&&r.price===3000&&r.left===2),'★⚙の「今日の10点を見る」：品・販売価格・利益・残り');
  ok(/無料でご覧いただける5点/.test(pk.head)&&pk.at==='8:30','★案内の文と入れ替えの時刻も返す');
  const st=await asJson(await worker.fetch(new Request('https://x/sub/free',{ headers:{ 'X-PJ-Key':'staff-key-123' } }),Object.assign(e,{ STAFF_KEY:'staff-key-123' }),{}));
  ok(st.status===403,'★★★今日の10点を見る口は管理者だけ（利益が出るため）');
  /* 案内の文を⚙で変える。 */
  await setCfg(e,{ subFreeNote:'お試しの{n}点（{date}）{url}' });
  const pk2=await api(e,'/sub/free');
  ok(/^お試しの\d+点（\d+\/\d+）\nhttps:\/\/example\.com/.test(pk2.head),'★★案内の文は⚙で変えられる（{n}・{date}・{url} を入れられる）');
}

console.log('=== ⑤ 出せなかったとき ===');
{
  const e=await mk(12);
  fail=1; dc=[];
  const r=await api(e,'/sub/free/run',{});
  ok(!r.ok&&r.fail===1&&/403/.test(r.why),'★出せなかった理由を返す');
  const st=await stateOf(e);
  ok(st.day!==r.day&&!st.hist[r.day],'★★出せなかった日は「出した」と控えない（次の15分ごとの回でやり直す）');
}

console.log('=== ⑥ 作り ===');
{
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  ok(/import SUBFREE from "\.\.\/shared\/subfree\.js"/.test(src)&&/jobSubFreeTick\(env\)/.test(/if \(cron\.indexOf\("\*\/15"\) === 0\) \{[\s\S]{0,1500}/.exec(src)[0]),
     '★決まりは shared/subfree.js の1か所。15分ごとの回で見る');
  const c=SUBCARD.card({ jan:'4902370551001', name:'テスト', qty:2, price:3000 },{ domain:'omakase-ship.myshopify.com' });
  ok(c.fields.some((f)=>f.name==='JAN')&&c.fields.some((f)=>f.name==='購入リンク')&&!!c.url,'★★会員のカードは今までどおり（JAN・購入リンク・見出しのリンクあり）');
}
console.log('=== ⑦ 8.162 いま出ているカードを、品はそのままで今の文に書き換える ===');
{
  const e2=await mk(30);
  dc=[];
  const r0=await api(e2,'/sub/free/run',{});
  const st0=await stateOf(e2);
  const ids0=dc.filter((x)=>x.m==='POST').map((x,i)=>st0.msgs[i]);
  await setCfg(e2,{ subFreeOn:false });                     // カジの環境：⚙ subFreeOn は切
  dc=[];
  const d=await api(e2,'/sub/free/retext',{ dry:true });
  console.log('   '+JSON.stringify({ ok:d.ok, n:d.n, msgs:d.msgs, day:d.day, first:d.items&&d.items[0] }));
  ok(d.ok&&d.dry&&d.n===10&&dc.length===0&&d.items.map((x)=>x.jan).join()===st0.hist[st0.day].join(),'★★★試し（dry）は Discord に何も送らず、控えの日の同じ品・同じ並びで中身を返す');
  ok(d.items.every((x)=>x.price===3000&&x.left===2),'★★値段と残りの数は、いまの会員用の商品の値');
  dc=[];
  const r=await api(e2,'/sub/free/retext',{});
  console.log('   '+JSON.stringify({ ok:r.ok, edited:r.edited, calls:dc.map((x)=>x.m+':'+x.id) }));
  ok(r.ok&&r.edited===st0.msgs.filter(Boolean).length&&dc.every((x)=>x.m==='PATCH')&&dc.map((x)=>x.id).join()===st0.msgs.filter(Boolean).slice(0,dc.length).join(),'★★★同じメッセージを書き換えるだけ（PATCH・新しく送らない＝通知は鳴らない）。⚙ subFreeOn が切でも使える');
  const emb=dc.flatMap((x)=>x.body.embeds||[]);
  ok(emb.length===10&&emb.every((e)=>(e.fields||[]).some((f)=>f.name==='購入'&&f.value===SUBCARD.FREE_BUY_DEF)),'★★★カードの「購入」は新しい文');
  const pre=JSON.stringify(r0), post0=dc[0].body.content;
  ok(/今日の商品/.test(post0)&&dc.every((x)=>x.body.allowed_mentions&&x.body.allowed_mentions.parse.length===0),'★★1通目の案内も同じ形（だれにも通知しない）');
  const st1=await stateOf(e2);
  ok(JSON.stringify(st1.hist)===JSON.stringify(st0.hist)&&st1.day===st0.day&&JSON.stringify(st1.msgs)===JSON.stringify(st0.msgs),'★★控え（日・品・メッセージ）は変えない（次の日の選び方に響かない）');
  /* 控えの品が見つからないときは書き換えない（品が変わるため）。 */
  await e2.DB.prepare(`DELETE FROM mw_sub WHERE jan=?1`).bind(st0.hist[st0.day][0]).run();
  dc=[];
  const m=await api(e2,'/sub/free/retext',{});
  ok(!m.ok&&m.error==='missing'&&dc.length===0,'★★★控えの品が1つでも見つからなければ、何も書き換えない');
  const e3=await mk(3);
  const n0=await api(e3,'/sub/free/retext',{ dry:true });
  ok(!n0.ok&&n0.error==='no_msgs','★控えが無いとき');
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="subFreeRetextBtn"/.test(html)&&/mwPost\('\/sub\/free\/retext',\{ dry:true \}\)/.test(html)&&/window\.confirm\('いま出ている無料のカード/.test(html),'★★⚙のボタン（先に中身を出して、確かめてから書き換える）');
}

console.log('=== 8.170 前の日の品は候補が足りるかぎり避ける・足りなければ埋める／いますぐ入れ替える／診断 ===');
{
  /* 候補が多いとき：前の日までに出した品は選ばない（今までどおり）。 */
  const big=Array.from({length:40},(_,i)=>({ key:'K'+String(i).padStart(2,'0'), profit:i*100 }));
  const d1=F.pick(big,F.DEF,'2026-12-01',{});
  const d2=F.pick(big,F.DEF,'2026-12-02',{ '2026-12-01':d1.picked });
  ok(d2.picked.length===10&&d2.refill===0&&!d2.picked.some((k)=>d1.picked.indexOf(k)>=0),'★★★候補が足りる日は、前の日に出した品を1つも選ばない（10点とも入れ替わる）');
  /* 候補が少ないとき：まだ出していない品を先に全部選び、足りない分だけ前に出した品で埋める。 */
  const few=Array.from({length:14},(_,i)=>({ key:'J'+String(i).padStart(2,'0'), profit:i*100 }));
  const o=Object.assign({},F.DEF,{ topPct:0, lowPct:0 });
  const a=F.pick(few,o,'2026-12-01',{});
  const b=F.pick(few,o,'2026-12-02',{ '2026-12-01':a.picked });
  const fresh=few.map((r)=>r.key).filter((k)=>a.picked.indexOf(k)<0);
  console.log('   1日目 '+a.picked.join()+'／2日目 '+b.picked.join()+'（埋めた '+b.refill+'）');
  ok(b.picked.length===10&&b.refill===6&&fresh.every((k)=>b.picked.indexOf(k)>=0),'★★★候補が足りない日は、まだ出していない品（4点）をぜんぶ選び、足りない6点だけ前の日の品で埋める（10点にそろえる）');
  ok(b.picked.slice(0,4).every((k)=>fresh.indexOf(k)>=0),'★★新しい品が先・埋めた品はあと');
  const c=F.pick(few,o,'2026-12-03',{ '2026-12-01':a.picked, '2026-12-02':b.picked });
  const only1=a.picked.filter((k)=>b.picked.indexOf(k)<0);
  ok(c.picked.length===10&&only1.every((k)=>c.picked.slice(0,only1.length).indexOf(k)>=0),'★★埋めるときは、出した日が古い品から（きのう出した品はなるべく後）');
  ok(new Set(c.picked).size===10,'★同じ品を2回選ばない');
  ok(F.pick(few.slice(0,3),o,'2026-12-02',{ '2026-12-01':['J00','J01','J02'] }).picked.length===3,'★候補が3点しか無ければ3点（無い品は作らない）');

  /* いますぐ入れ替える（Actions の印）：⚙が切でも、その日の10点と日付に書き換える。 */
  const e=await mk(60);
  await api(e,'/sub/free/run',{});                               // 前に出した10点
  const st0=await stateOf(e);
  /* 控えを「12/1 に出したまま」にする（⚙は切）。 */
  const old={ ch:st0.ch, msgs:st0.msgs, day:'2026-12-01', hist:{ '2026-12-01':st0.hist[st0.day] }, at:'2026-11-30T16:52:00Z' };
  await e.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='sub.free'`).bind(JSON.stringify(old)).run();
  await setCfg(e,{ subFreeOn:false });
  dc=[];
  let r=await W.jobSubFreeTick(e);
  ok(r.skip==='off'&&dc.length===0,'★★★⚙が切のあいだは、毎朝の入れ替えは動かない（12/1 のまま残っていた原因）');
  r=await W.jobSubFreeKick(e);
  ok(r.skip==='no_kick'&&dc.length===0,'★印が無ければ何もしない');
  await e.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.free.kick','2026-12-06T00:00:00Z','x')`).run();
  dc=[];
  r=await W.jobSubFreeKick(e);
  const st1=await stateOf(e);
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  console.log('   '+JSON.stringify({ ok:r.ok, day:r.day, n:r.n, edited:r.edited, posted:r.posted, same_prev:r.same_prev, refill:r.refill }));
  ok(r.ok&&r.n===10&&r.day===today&&st1.day===today&&st1.hist[today].length===10,'★★★印があれば、その日の10点に入れ替えて控える（⚙が切でも）');
  ok(dc.length>=1&&dc.every((x)=>x.m==='PATCH'&&old.msgs.indexOf(x.id)>=0),'★★★同じメッセージを書き換えるだけ（新しく送らない＝通知は鳴らない）');
  const md=today.slice(5).replace('-','/').replace(/^0/,'').replace('/0','/');
  ok(new RegExp('無料でご覧いただける10点・'+md.replace('/','\\/')).test(String(dc[0].body.content||'')),'★★★見出しの日付がその日（'+md+'）になる');
  ok(r.same_prev===0&&!st1.hist[today].some((k)=>old.hist['2026-12-01'].indexOf(k)>=0)&&r.prev_day==='2026-12-01','★★★前の回（12/1 に出したまま残っていた10点）と同じ品は1つも無い（何日前に出した品でも、いま出している品は避ける）');
  ok(!(await e.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free.kick'`).first()),'★★印は消す（同じ回を繰り返さない）');
  const last=JSON.parse((await e.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free.last'`).first()).v);
  ok(last.forced===true&&last.same_prev===0&&last.refill===0&&last.n===10&&!/ゲーム|4902370/.test(JSON.stringify(last)),'★★最後の回の控えは数だけ（商品名・JAN は控えない）');
  /* ⚙を入にすれば、次の日からは毎朝の回が入れ替える。 */
  await setCfg(e,{ subFreeOn:true });
  dc=[];
  /* 次の日の 10:00（日本時間）。入れ替えの時刻（8:30）を過ぎている。 */
  const tomo10=Date.parse(today+'T00:00:00Z')-9*3600000+86400000+10*3600000;
  r=await W.jobSubFreeTick(e,tomo10);
  const st2=await stateOf(e);
  ok(r.ok&&r.n===10&&st2.day!==today&&!st2.hist[st2.day].some((k)=>st1.hist[today].indexOf(k)>=0),'★★★⚙が入なら、次の日の朝に入れ替わる（前の日の10点は選ばない）');

  /* 診断（数だけ）。 */
  const D=await import('../proxy-sync/d1-diag.mjs');
  const t=D.subFreeLookText({ subFreeOn:false, subFreeCh:'1234567890', subAutoOn:true, subAutoEvery:'week', subAutoWeekHour:12 },
    [{ k:'sub.free', v:JSON.stringify(old) },{ k:'sub.free.last', v:JSON.stringify({ at:'2026-11-30T16:52:10Z', day:'2026-12-01', ok:true, n:10, posted:2, edited:0, fail:0, cand:60, band:36, recent:0 }) }],
    [],'2026-12-06T01:00:00Z').join('\n');
  console.log(t.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/毎日入れ替える」：切/.test(t)&&/出している日 2026-12-01（今日は 2026-12-06）/.test(t)&&/今日の入れ替えがまだです/.test(t)&&/1回も走っていません/.test(t),'★★★診断で原因が分かる（⚙の入／切・出している日・入れ替えの処理が走ったか）');
  ok(/チャンネル …7890/.test(t)&&!/1234567890/.test(t)&&!/4902370/.test(t),'★★チャンネルは下4桁・品は数だけ');
  ok(/'sub\.free\.kick'/.test(D.subFreeKickSql('x'))&&!/name|price/.test(D.Q_SUB_FREE_RUNS),'★いますぐ入れ替える印の SQL');
  const wf=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/sub_free_now:/.test(wf)&&/if: inputs\.sub_free_now && !inputs\.dry_run/.test(wf)&&/d1-diag\.mjs --sub-free-kick/.test(wf),'★★Actions から印を置ける（dry_run のときは置かない）');
  const w=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/try \{ await jobSubFreeKick\(env\); \}/.test(w),'★15分ごとの回が印を拾う');
}
T.done();
