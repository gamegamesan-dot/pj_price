/* 決まり＋Worker＋画面：粗利の目安がマイナスの品は、会員に見せない（8.169・カジの依頼）

   起きたこと：12/4 に出したカードが、書き換えで「見込みの Amazon 粗利 ¥-1,377／利益率 -29%」のまま残っていた。
   新しく出すときは粗利の下限で止めていたが、出ているカードは書き換えだけ続くので、マイナスになっても残っていた。
   決まり（線は ⚙ subNegCut・既定 0円。粗利の目安＝Amazon の販売価格 − 手数料 − 会員価格 が線を下回る品）
   ・新しくは出さない
   ・出ているカードは「いまは仕入れ対象外です」に書き換える（値段・粗利・購入リンクを出さない・PATCH だけ）
   ・Shopify の在庫を 0 にする（MW の在庫切れと同じ印）。粗利が戻れば、次の配信で残りの数に戻す
   ・一覧・今週の新着・無料の10点に出さない
   ・カードは消さない（売り切れではない）
   ・粗利が分からない品は当てない
   ・毎時の回（jobSubNeg）で、いま出ている品に当てる。dry は数えるだけ */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBCARD from '../shared/subcard.js';
import SUBINDEX from '../shared/subindex.js';
import fs from 'node:fs';
const T=harness('決まり＋Worker＋画面：粗利の目安がマイナスの品は、会員に見せない（8.169）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('negout');
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

console.log('=== ① 決まり（線・カードの形・一覧）===');
{
  ok(W.subNegCutOf({})===0&&W.subNegCutOf({ subNegCut:'' })===0&&W.subNegCutOf({ subNegCut:'-500' })===-500&&W.subNegCutOf({ subNegCut:300 })===300&&W.subNegCutOf({ subNegCut:'abc' })===0,'★★★線は ⚙ subNegCut（既定 0円・マイナスの値も入る・読めない値は 0）');
  const c0={ negCut:0 };
  ok(W.subNegOut({ gross:-1 },c0)===true&&W.subNegOut({ gross:0 },c0)===false&&W.subNegOut({ gross:500 },c0)===false,'★★★線を下回る品だけ（0円ちょうどは当たらない）');
  ok(W.subNegOut({ gross:null },c0)===false&&W.subNegOut({},c0)===false,'★★★粗利が分からない品は当てない（マイナスと決めつけない）');
  ok(W.subNegOut({ gross:-999, one_id:3 },c0)===false,'★★1点ものは見ない');
  ok(W.subNegOut({ gross:-845 },{ negCut:-1000 })===false&&W.subNegOut({ gross:200 },{ negCut:300 })===true,'★★線を動かすと当たり方が変わる');
  const x={ jan:'4571304478254', name:'テストのゲーム', asin:'B0D1GSZJ8T', price:4700, gross:-1377, qty:5, left:3, neg_out:true };
  for(const o of [{ domain:'x.myshopify.com' },{ domain:'x.myshopify.com', bold:true },{ domain:'x.myshopify.com', compact:true }]){
    const t=JSON.stringify(SUBCARD.card(x,o));
    ok(/いまは仕入れ対象外です/.test(t)&&!/1,377|4,700|粗利 |利益率|購入する|myshopify|残り/.test(t),'★★★カードは「いまは仕入れ対象外です」（値段・粗利・利益率・購入リンク・残りを出さない）'+(o.bold?'：強弱のあるカード':(o.compact?'：短いカード':'')));
  }
  const tf=JSON.stringify(SUBCARD.card(x,{ free:true }));
  ok(/いまは仕入れ対象外です/.test(tf)&&!/4571304478254/.test(tf),'★★無料の人に見せるカードは JAN も出さない');
  ok(!/いまは仕入れ対象外です/.test(JSON.stringify(SUBCARD.card(Object.assign({},x,{ neg_out:false, gross:500 }),{ domain:'x.myshopify.com' }))),'★印が無ければ今までどおりのカード');
  ok(SUBINDEX.liveOf({ msg_id:'1', left:3 })===true&&SUBINDEX.liveOf({ msg_id:'1', left:3, neg_out:true })===false,'★★★一覧・今週の新着に出さない（shared/subindex.js の liveOf）');
}

/* ---- 作り物の Discord と Shopify ---- */
let dc=[], inv=[], ops=[];
const J=(v,st)=>new Response(JSON.stringify(v),{status:st||200,headers:{'content-type':'application/json'}});
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/myshopify\.com\/admin\/oauth\/access_token/.test(url))
    return J({ access_token:'shpat-SECRET-TOKEN', expires_in:86399, scope:'x' });
  if(/myshopify\.com\/admin\/api\//.test(url)){
    const b=JSON.parse(String(o.body||'{}'));
    const name=(/(?:query|mutation)\s+(\w+)/.exec(b.query)||[])[1]||'';
    if(name==='pjReady')return J({ data:{ shop:{ name:'店' },
      locations:{ nodes:[{ id:'gid://shopify/Location/1', name:'本店' }] },
      publications:{ nodes:[{ id:'gid://shopify/Publication/9', supportsFuturePublishing:true, catalog:{ title:'オンラインストア' } }] } } });
    if(name==='pjInv'){
      const q=b.variables.input.quantities[0];
      inv.push({ iid:q.inventoryItemId, qty:q.quantity });
      return J({ data:{ inventorySetQuantities:{ userErrors:[] } } });
    }
    if(name==='pjSet'){
      const h=b.variables.input.handle;
      inv.push({ set:h, qty:((((b.variables.input.variants||[])[0]||{}).inventoryQuantities||[])[0]||{}).quantity });
      return J({ data:{ productSet:{ product:{ id:'gid://shopify/Product/'+h, handle:h, status:'UNLISTED',
        variants:{ nodes:[{ id:'gid://v/'+h, inventoryItem:{ id:'gid://i/'+h } }] } }, userErrors:[] } } });
    }
    if(name==='pjPub')return J({ data:{ publishablePublish:{ userErrors:[] } } });
    return J({ data:{} });
  }
  if(/\/api\/webhooks\//.test(url)){ ops.push(JSON.parse(String(o.body||'{}')).content||''); return new Response(null,{status:204}); }
  if(/discord\.com\/api/.test(url)){
    const cc=/\/channels\/(\d+)$/.exec(url);
    if(cc)return J({ id:cc[1], name:'ch', guild_id:'555' });
    const m=/\/channels\/(\d+)\/(?:messages|pins)(?:\/(\d+))?/.exec(url)||[];
    let b=null; try{ b=o.body?JSON.parse(String(o.body)):null; }catch(e){ b=null; }
    dc.push({ method:String(o.method||'GET'), ch:m[1]||'', msg:m[2]||'', body:b });
    if(String(o.method)==='DELETE'||String(o.method)==='PUT')return new Response(null,{status:204});
    return J({ id:String(m[2]||(900000+dc.length)) });
  }
  return J({});
};
const CH='5555555555', FREE='6666666666';
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz',
  DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/7/ops-url-SECRET',
  SHOPIFY_WEBHOOK_SECRET:'shpss-test', SHOPIFY_CLIENT_ID:'cid-123', SHOPIFY_CLIENT_SECRET:'csec-SECRET-456' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(),
    settings:Object.assign({ subOn:false, subAutoOn:false, gdIdxOn:true, subTopicOn:false, subDomain:'omakase-ship.myshopify.com',
      subAllOn:true, subChAll:CH, subLimNAll:'0', subAllGrossMin:'300' },o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
let n=0;
/* amz … Amazon の販売価格（会員価格 3,645・手数料 1,200 → 粗利の目安＝amz − 4,845） */
const item=async(name,amz,o)=>{
  const x=o||{}, jan='49023708'+String(40000+(++n));
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,'NS',?2,20,'h',?3,?3,1)`).bind(jan,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,?3,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?4,'カート',?4)`).bind(jan,name,amz,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,by_role,put_at,loaded_at,at,created_at,auto_at,shop_pid,shop_iid,shop_at,shop_vis)
    VALUES (?1,1,5,3645,'','auto',?2,?2,?2,?2,?2,'gid://p',?3,?2,'ok')`).bind(jan,at,'gid://i/'+jan).run();
  return jan;
};
const Jn={ a:await item('ゲームA',9000), b:await item('ゲームB',9000), c:await item('ゲームC',9000) };
const setAmz=(j,px)=>env.DB.prepare(`UPDATE mw_amz SET price=?2 WHERE jan=?1`).bind(j,px).run();
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const rowOf=async(j)=>await env.DB.prepare(`SELECT * FROM mw_sub WHERE jan=?1`).bind(j).first();
const postOf=async(j,ch)=>await env.DB.prepare(`SELECT * FROM sub_post WHERE jan=?1 AND ch=?2`).bind(j,ch||CH).first();
const textOf=(x)=>JSON.stringify(((x||{}).body||{}).embeds||[]);
const isIdx=(x)=>/^今週の一覧/.test(String(((x||{}).body||{}).content||''));

console.log('=== ② ふつうに出しておく（3枚とも粗利はプラス）===');
{
  dc=[];
  await api('/sub/send',{ approve:true });
  ok(!!(await postOf(Jn.a))&&!!(await postOf(Jn.b))&&!!(await postOf(Jn.c)),'（カードを3枚出した）');
  const d=await api('/sub/neg/run',{ dry:true });
  ok(d.ok&&d.neg===0&&d.all===3&&d.cut===0,'★★マイナスの品が無ければ 0件');
  inv=[]; dc=[]; ops=[];
  const r=await W.jobSubNeg(env,{});
  ok(r.ok&&!inv.length&&!dc.length&&!ops.length,'★★★当たる品が無ければ、毎時の回は何もしない（呼ばない・知らせない）');
}

console.log('=== ③ Amazon の値段が下がって、粗利の目安がマイナスに（B：¥-845）===');
await setAmz(Jn.b,4000);
{
  inv=[]; dc=[];
  const d=await api('/sub/neg/run',{ dry:true });
  console.log('   '+JSON.stringify(d));
  ok(d.ok&&d.dry===true&&d.neg===1&&d.todo===1&&d.zeroed===0&&d.card_n===1,'★★★読むだけ：当たる品 1件・これから在庫 0 にする 1件・出ているカード 1枚');
  ok(d.items.length===1&&d.items[0].jan===Jn.b&&d.items[0].gross===-845&&d.items[0].name==='ゲームB','★★★一覧に商品名と粗利の目安（¥-845）');
  ok(!inv.length&&!dc.length&&!(await rowOf(Jn.b)).shop_zero_at,'★★★dry は Shopify も Discord も呼ばない・何も書かない');
}

console.log('=== ④ 毎時の回（jobSubNeg）が当てはめる ===');
{
  inv=[]; dc=[]; ops=[];
  const r=await W.jobSubNeg(env,{});
  console.log('   '+JSON.stringify(Object.assign({},r,{ items:undefined }))+' inv='+JSON.stringify(inv));
  ok(r.ok&&r.zero===1&&r.fail===0&&inv.length===1&&inv[0].iid==='gid://i/'+Jn.b&&inv[0].qty===0,'★★★Shopify の在庫を 0 にする（その品だけ）');
  ok(!!(await rowOf(Jn.b)).shop_zero_at&&!(await rowOf(Jn.a)).shop_zero_at,'★★★0 にした印（mw_sub.shop_zero_at）を付ける');
  const pt=dc.filter((x)=>x.method==='PATCH'&&x.ch===CH);
  const mb=String((await postOf(Jn.b)).msg_id);
  ok(r.cards===1&&pt.length===1&&pt[0].msg===mb&&!dc.some((x)=>x.method==='POST'||x.method==='DELETE'),'★★★そのカードだけを書き換える（PATCH 1枚・新しく送らない＝通知は鳴らない・消さない）');
  const t=textOf(pt[0]);
  ok(/いまは仕入れ対象外です/.test(t)&&!/-845|粗利 |利益率|購入する|myshopify\.com\/products/.test(t),'★★★カードは「いまは仕入れ対象外です」（マイナスの粗利も購入リンクも出さない）');
  ok((await postOf(Jn.b)).sold_out===0,'★★★売り切れの印は付けない（毎時の片づけで消されないように）');
  ok(ops.length===1&&/仕入れ対象外/.test(ops[0])&&!/ゲームB/.test(ops[0]),'★★運営に1回知らせる（件数だけ）');
  inv=[]; dc=[]; ops=[];
  const r2=await W.jobSubNeg(env,{});
  ok(r2.ok&&r2.zero===0&&r2.cards===0&&!inv.length&&!dc.some((x)=>x.method==='PATCH')&&!ops.length,'★★★次の毎時の回は何もしない（同じカードを何度も書き換えない・知らせない）');
}

console.log('=== ⑤ 配信・一覧・片づけ・カードの書き換え ===');
{
  const jd=await item('ゲームD',4500);            // まだ出していない・粗利の目安 ¥-345
  dc=[];
  const pl=await api('/sub/plan');
  const pa=(pl.plans||[]).filter((p)=>p.key==='all')[0]||{};
  ok(pa.neg_out===1&&(pa.neg_new+pa.low_gross)===1,'★★予定に「仕入れ対象外のカード 1」・新しく出さない 1（全件のチャンネルは、粗利の下限の件数に入る）');
  await api('/sub/send',{ approve:true });
  ok(!(await postOf(jd)),'★★★粗利の目安がマイナスの品は、新しく出さない');
  const mb=String((await postOf(Jn.b)).msg_id);
  ok(!dc.some((x)=>x.method==='PATCH'&&x.msg===mb),'★★★配信の回でも、対象外のカードは元に戻らない（同じ中身なので書き換えない）');
  /* 配信のあとに一覧も書き換わる（その中を見る）。 */
  const idx=dc.filter((x)=>isIdx(x)).map((x)=>String(x.body.content||'')+JSON.stringify(x.body.embeds||[])).join('\n');
  console.log('   一覧 '+idx.replace(/\s+/g,' ').slice(0,260));
  ok(/ゲームA/.test(idx)&&/ゲームC/.test(idx)&&!/ゲームB/.test(idx),'★★★一覧から、粗利がマイナスの品の行を外す（ほかの品は出る）');
  /* 毎時の片づけ（ぜんぶのカードを見る状態にしてから）。 */
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.prune.from','all',?1) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(at).run();
  dc=[];
  const prn=await W.jobSubPrune(env,{});
  console.log('   片づけ '+JSON.stringify({ del:prn.del, skip:prn.skip, why:prn.why }));
  ok(!dc.some((x)=>x.method==='DELETE'&&x.msg===mb)&&String((await postOf(Jn.b)).msg_id)===mb,'★★★毎時の片づけは、対象外のカードを消さない（売り切れではない）');
  /* 注文の取り込みなどでカードを書き換えても、対象外のまま。 */
  dc=[];
  await env.DB.prepare(`UPDATE sub_post SET card_h='' WHERE jan=?1`).bind(Jn.b).run();
  await W.subEditLeft(env,{ notes:[], errors:0 },[Jn.b]);
  const p2=dc.filter((x)=>x.method==='PATCH'&&x.msg===mb)[0];
  ok(p2&&/いまは仕入れ対象外です/.test(textOf(p2)),'★★★ほかの書き換え（注文の取り込み・上限の計算し直し）でも、対象外のまま');
}

console.log('=== ⑥ 線（⚙ subNegCut）を変える ===');
{
  await setCfg({ subNegCut:'-1000' });
  let d=await api('/sub/neg/run',{ dry:true });
  ok(d.cut===-1000&&d.neg===0,'★★★線を −1,000円にすると、¥-845 の品は当たらない');
  await setCfg({ subNegCut:'5000' });
  d=await api('/sub/neg/run',{ dry:true });
  ok(d.cut===5000&&d.neg===4,'★★線を上げると、粗利の目安がそれ未満の品が当たる（¥4,155 の品も）');
  await setCfg();
  d=await api('/sub/neg/run',{ dry:true });
  ok(d.cut===0&&d.neg===2,'★既定（0円）に戻る');
}

console.log('=== ⑦ 粗利が戻ったら、次の配信（自動配信）で元に戻す ===');
{
  await setCfg({ subAutoOn:true });
  inv=[]; dc=[];
  const t0=await W.jobSubAuto(env,{ dry:true });
  ok(t0.shop&&t0.shop.neg===2&&t0.shop.back===0,'★★マイナスのあいだは、自動配信でも戻さない（当たる品 2件）');
  await setAmz(Jn.b,9000);
  inv=[]; dc=[];
  const r=await W.jobSubAuto(env,{ force:true });
  console.log('   shop='+JSON.stringify(r.shop)+' inv='+JSON.stringify(inv));
  const back=inv.filter((x)=>x.iid==='gid://i/'+Jn.b)[0];
  ok(r.shop.back===1&&back&&back.qty===5,'★★★Shopify の在庫を残りの数に戻す（5点）');
  ok(!(await rowOf(Jn.b)).shop_zero_at,'★★★0 にした印を外す');
  const mb=String((await postOf(Jn.b)).msg_id);
  const p=dc.filter((x)=>x.method==='PATCH'&&x.msg===mb).pop();
  ok(p&&!/いまは仕入れ対象外です/.test(textOf(p))&&/myshopify\.com\/products/.test(textOf(p)),'★★★同じカードが元の形に戻る（購入リンクあり・新しく送らない）');
  ok(!dc.some((x)=>x.method==='POST'&&/ゲームB/.test(textOf(x))),'★★新しいカードとしては送らない（通知を鳴らさない）');
  await setCfg();
}

console.log('=== ⑧ 自動配信の回でも、マイナスになった品の在庫を 0 にする ===');
{
  await setCfg({ subAutoOn:true });
  await setAmz(Jn.c,4000);
  inv=[]; dc=[];
  const r=await W.jobSubAuto(env,{ force:true });
  const z=inv.filter((x)=>String(x.iid||'').slice(-13)===Jn.c)[0];
  console.log('   shop='+JSON.stringify(r.shop)+' inv='+JSON.stringify(inv));
  ok(z&&z.qty===0&&!!(await rowOf(Jn.c)).shop_zero_at,'★★★自動配信の回が Shopify の在庫を 0 にする（MW の在庫切れと同じ扱い）');
  const mc=String((await postOf(Jn.c)).msg_id);
  const p=dc.filter((x)=>x.method==='PATCH'&&x.msg===mc).pop();
  ok(p&&/いまは仕入れ対象外です/.test(textOf(p)),'★★★同じ回の配信が、カードを「いまは仕入れ対象外です」に書き換える');
  ok(mc!==''&&(await postOf(Jn.c)).sold_out===0,'★★カードは消さない・売り切れにしない');
  await setCfg();
}

console.log('=== ⑨ 無料の10点 ===');
{
  const e2=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
  const set2=async(o)=>e2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
    ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(),
      settings:Object.assign({ subOn:true, gdIdxOn:false, subFreeOn:true, subFreeCh:FREE, subHour:9,
        subFreeN:'3', subFreeTopPct:'0', subFreeLowPct:'0', subFreeGapDays:'0', subFreeLeftMin:'1',
        subDomain:'omakase-ship.myshopify.com', monBtnUrl:'https://example.com/pages/omakase-search' },o||{}) }),new Date().toISOString()).run();
  await set2();
  const add=async(jan,amz)=>{
    await e2.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at) VALUES (?1,'い',0,'NS',?2,20,'h',?3,?3)`).bind(jan,'無料の品'+jan.slice(-2),at).run();
    await e2.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,fee_ref,fee_tax,size_tier,size_long,size_wid,size_hei,size_g,rank,rank_cat,new_n,checked_at,basis,price_at)
      VALUES (?1,'B0FR000001',?2,?3,1200,900,90,'s',17,13,1.5,100,900,'ゲーム',3,?4,'カート',?4)`).bind(jan,'無料の品'+jan.slice(-2),amz,at).run();
    await e2.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,5,3000,'',?2,?2,?2,?2)`).bind(jan,at).run();
  };
  const F=(i)=>'49023709000'+String(10+i);
  for(let i=0;i<4;i++)await add(F(i),6000+i*100);
  const api2=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),e2,{}))).body;
  let pk=await api2('/sub/free');
  ok(pk.cand===4&&pk.neg===0,'（候補 4件・マイナス 0件）');
  /* 手残りは出るが、Amazon の粗利の目安がマイナスの品（Amazon 4,100 − 手数料 1,200 − 会員価格 3,000 ＝ ¥-100）。 */
  await e2.DB.prepare(`UPDATE mw_amz SET price=4100 WHERE jan=?1`).bind(F(0)).run();
  pk=await api2('/sub/free');
  console.log('   '+JSON.stringify({ cand:pk.cand, neg:pk.neg, rows:(pk.rows||[]).map((x)=>x.jan.slice(-2)) }));
  ok(pk.neg===1&&pk.cand===3&&!(pk.rows||[]).some((x)=>x.jan===F(0)),'★★★無料の10点に、粗利の目安がマイナスの品は選ばない');
  /* 今日もう出ている品がマイナスになったとき：8.204 そのカードは外して詰める（見出しの点数も合わせる・PATCH だけ）。 */
  await e2.DB.prepare(`UPDATE mw_amz SET price=6000 WHERE jan=?1`).bind(F(0)).run();
  dc=[];
  await api2('/sub/free/run',{});
  const shown=JSON.parse((await e2.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free'`).first()).v);
  const hit=(shown.hist[shown.day]||[])[0];
  await e2.DB.prepare(`UPDATE mw_amz SET price=4100 WHERE jan=?1`).bind(hit).run();
  dc=[];
  const r=await W.jobSubNeg(e2,{});
  const fp=dc.filter((x)=>x.method==='PATCH'&&x.ch===FREE);
  const ft=fp.map((x)=>textOf(x)).join('\n');
  const hitName='無料の品'+String(hit).slice(-2);
  const fh=fp.map((x)=>String(((x||{}).body||{}).content||'')).join('\n');
  console.log('   '+JSON.stringify({ free:r.free, n:fp.length, has:ft.indexOf(hitName)>=0, head:(fh.match(/無料でご覧いただける\d+点/)||[''])[0] }));
  ok(r.free===1&&fp.length>=1&&!/いまは仕入れ対象外です/.test(ft)&&ft.indexOf(hitName)<0&&fh.indexOf('無料でご覧いただける'+((shown.hist[shown.day]||[]).length-1)+'点')>=0&&!dc.some((x)=>x.method==='POST'&&x.ch===FREE),
     '★★★8.204 いま出ている無料の10点で粗利がマイナスになった品は、外して詰める（「仕入れ対象外」のカードにしない・見出しの点数も1つ減る・PATCH だけ）');
  ok(!new RegExp(hit).test(ft),'★★無料のカードに JAN は出さない');
  dc=[];
  const r2=await W.jobSubNeg(e2,{});
  ok(r2.free===0&&!dc.some((x)=>x.method==='PATCH'&&x.ch===FREE),'★★次の回は書き換えない（同じ中身）');
}

console.log('=== ⑩ 画面（⚙）と診断 ===');
{
  const html=read('index.html');
  ok(/id="subNegCut" value="0"/.test(html)&&(html.match(/'subCardRateHi','subNegCut'/g)||[]).length===2,'★★★⚙に線の欄（既定 0円）・保存する欄の表に入っている');
  ok(/id="subNegBtn"/.test(html)&&/mwPost\('\/sub\/neg\/run',\{ dry:true \}\)/.test(html)&&/window\.confirm\('粗利の目安が線を下回っている品が/.test(html),'★★⚙のボタン（先に件数と一覧を出して、確かめてから当てはめる）');
  ok(/function subNegGo\(\)\{[\s\S]{0,200}roleDenyPrice\('subNegNote'\)/.test(html),'★★管理者だけ');
  const w=read('proxy-sync/worker.js');
  ok(/try \{ await jobSubNeg\(env, \{\}\); \}[\s\S]{0,200}try \{ await jobSubPrune\(env, \{\}\); \}/.test(w),'★★★毎時の回で、片づけより前に見る');
  const D=await import('../proxy-sync/d1-diag.mjs');
  const lk=D.subNegLook([
    { jan:'4571304478254', price:4700, amz_price:4000, fee_total:677, shop_zero_at:'', cards:2 },
    { jan:'4900000000011', price:3000, amz_price:4100, fee_total:1200, shop_zero_at:'2026-12-05T00:00:00Z', cards:1 },
    { jan:'4900000000028', price:1000, amz_price:0, fee_total:0, shop_zero_at:'', cards:1 },
    { jan:'4900000000035', price:1000, amz_price:3000, fee_total:500, shop_zero_at:'', cards:1 }],{});
  const t=D.subNegLookText(lk).join('\n');
  console.log(t.split('\n').map((x)=>'   '+x).join('\n'));
  ok(lk.all===4&&lk.neg===2&&lk.unknown===1&&lk.zeroed===1&&lk.todo===1&&lk.cards===3,'★★★診断：当たる品 2件（分からない 1件は数えない）・在庫 0 済み 1・まだ 1・カード 3枚');
  ok(/…8254 −1,000円以下/.test(t)&&/…0011 −1〜−499円/.test(t)&&!/4571304478254|4,700|1,377/.test(t),'★★★ログには JAN の下4桁と粗利の段だけ（JAN ぜんぶ・値段・粗利の額は出さない）');
  ok(D.subNegLook([{ jan:'1', price:4700, amz_price:4000, fee_total:677 }],{ subNegCut:'-2000' }).neg===0,'★診断も⚙の線で数える');
  ok(!/name|wholesale|sha\b/.test(D.Q_SUB_NEG),'★★診断は商品名・卸値・仕入れ元を読まない');
}
await T.done();
