/* 決まり＋Worker：海外向け（os-）の仕入れ値は MW と Amazon の安い方（8.140・カジの決定・2026-12-01）

   1. 仕入れ値 ＝ 安い方（MW＝卸値×1.1＋MW 仕入れ送料（⚙）・Amazon＝最安値・送料 0）
   2. 値段 ＝（仕入れ値＋梱包材＋目標利益）÷（1 − 決済手数料率）。目標利益＝下限＋仕入れの元の値×連動率
   3. 出すか：Amazon 仕入れ → 出す／MW 仕入れ → 値段が Amazon 最安値の⚙ ◯%（既定120%）以下なら出す・超えたら下書き
      ／Amazon が分からない → 今の式のまま出す
   ・書き出し・直しCSV・値段だけの CSV のどれでも、MW の卸値だけの元の式に戻さない
   ・pj-sync の見回り（MW の取り込みのあと）も新しい式で比べる（「出すか」を控えた行）。前の控えは今までどおり
   ・Shopify の os- の注文（SKU は W-<JAN>）は「どこで仕入れるか」を知らせる */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import OSS from '../shared/osscsv.js';
const T=harness('決まり＋Worker：os- の仕入れ値は MW と Amazon の安い方（8.140）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('osamz');
const OPT={ profitBase:500, profitRate:10, pay:3.6, ship:176, pack:50, status:'active' };

console.log('=== ① 式（shared/osscsv.js）===');
{
  const old=Math.ceil((3300+176+50+(500+330))/(1-0.036));
  const a=OSS.pxOf({ wholesale:3000 },OPT);
  ok(a.src==='mw'&&a.price===old&&a.live,'★★★Amazon の最安値が分からない品は、今の式のまま（MW）で出す');
  const b=OSS.pxOf({ wholesale:3000, amzLow:3000 },OPT);
  console.log('   '+JSON.stringify({ src:b.src, buy:b.buy, profit:b.profit, price:b.price, live:b.live }));
  ok(b.src==='amz'&&b.buy===3000&&b.ship===0&&b.profit===800&&b.price===Math.ceil((3000+50+800)/(1-0.036))&&b.live,
     '★★★Amazon の最安値（送料 0）のほうが安ければ Amazon を仕入れ値にして出す（目標利益は最安値×連動率）');
  const c=OSS.pxOf({ wholesale:3000, amzLow:3476 },OPT);
  ok(c.src==='mw','★同じ額なら MW');
  const d=OSS.pxOf({ wholesale:3000, amzLow:3600 },OPT);
  console.log('   '+JSON.stringify({ price:d.price, limit:d.limit, live:d.live, why:d.why }));
  ok(d.src==='mw'&&d.price===old&&d.limit===4320&&d.live===false&&/120%/.test(d.why),'★★★MW 仕入れで値段が Amazon の最安値の120%を超えたら下書き');
  const e=OSS.pxOf({ wholesale:3000, amzLow:3800 },OPT);
  ok(e.src==='mw'&&e.live===true&&e.limit===4560,'★★★120%以下なら出す');
  ok(OSS.pxOf({ wholesale:3000, amzLow:3600 },Object.assign({},OPT,{ amzPct:130 })).live===true,'★★◯%は⚙で変えられる');
  ok(OSS.pxOf({ amzLow:3000 },OPT).src==='amz'&&OSS.pxOf({},OPT).price===0,'★MW の卸値が無くても Amazon があれば出せる・どちらも無ければ値段なし');
  const o=OSS.optOf({ baseProfit:'800', linkRate:'12', osPayPct:'3.6', osShipFee:'176', osPackFee:'50', osAmzPct:'125' });
  ok(o.ebay&&o.profitBase===800&&o.profitRate===12&&o.amzPct===125&&OSS.optOf({}).amzPct===120
     &&OSS.optOf({ osProfitEbay:false, osProfitBase:'1000', osProfitRate:'15' }).profitBase===1000,'★★pj-sync も⚙を同じ読み方で読む（optOf）');
}

console.log('=== ② CSV の Status（書き出し・直し・値段だけ）===');
{
  const it={ jan:'4902370550467', titleEn:'Game', qty:2, pics:['https://img.example.com/a.jpg'], wholesale:3000, amzLow:3600 };
  const r=OSS.rowOf(it,OPT);
  ok(r['Variant Price']===String(OSS.pxOf(it,OPT).price)&&r['Status']==='draft','★★★書き出し（「Shopify にも出す」も同じ）：⚙が公開でも、MW 仕入れで120%を超える品は下書き');
  ok(OSS.rowOf(Object.assign({},it,{ amzLow:3800 }),OPT)['Status']==='active'&&OSS.rowOf(Object.assign({},it,{ amzLow:3000 }),OPT)['Status']==='active','★★出す品は⚙の状態（公開）');
  ok(OSS.updRowOf({ jan:it.jan, title:'Game', qty:2, price:4519, live:false },OPT)['Status']==='draft'
     &&OSS.updRowOf({ jan:it.jan, title:'Game', qty:2, price:4519 },OPT)['Status']==='active','★★直しCSV：live が false なら下書き');
  ok(/,4519,draft\n$/.test(OSS.pxCsv([{ jan:it.jan, title:'Game', price:4519, live:false }],OPT)),'★★値段だけの CSV も Status（下書きにする品）');
}

/* ---- Worker ---- */
let msg=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/discord/.test(url)){ const b=JSON.parse(String(o.body||'{}')); msg.push(String(b.content||'')); return new Response(null,{status:204}); }
  return new Response('{}',{status:200});
};
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/2/ops' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ osProfitEbay:false, osProfitBase:'500', osProfitRate:'10',
    osPayPct:'3.6', osShipFee:'176', osPackFee:'50' } }),new Date().toISOString()).run();
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const at=new Date().toISOString();
const J='4902370550467', K='4902370550474', L='4902370550481';
for(const j of [J,K,L]){
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,'NS','x',9,3000,'h',?2,?2,1)`).bind(j,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,low,checked_at) VALUES (?1,'B0D1GSZJ8T','x',3800,?2)`).bind(j,at).run();
}
const px=OSS.pxOf({ wholesale:3000, amzLow:3800 },{ profitBase:500, profitRate:10, pay:3.6, ship:176, pack:50 }).price;
const osRow=async(j)=>await env.DB.prepare(`SELECT * FROM os_item WHERE jan=?1`).bind(j).first();

console.log('=== ③ 控える（POST /os/put・/os/px）===');
{
  const r=await api('/os/put',{ items:[{ jan:J, name:'G1', price:px, qty:1, wholesale:3000, stock:9, amz_low:3800, src:'mw', live:1 },
    { jan:K, name:'G2', price:px, qty:1, wholesale:3000, stock:9 }] });
  const o=await osRow(J), o2=await osRow(K);
  ok(r.n===2&&o.amz_low===3800&&o.src==='mw'&&o.live===1&&o2.live===null,'★★★Amazon の最安値・仕入れの元・出すかを控える（送られないときは空）');
  const p=await api('/os/px',{ items:[{ jan:L, price:px, wholesale:3000, amz_low:3800, src:'mw', live:1 }] });
  ok(p.ok,'（/os/px は控えに無い行は何もしない）');
}

console.log('=== ④ 見回り（新しい式で比べる）===');
{
  msg=[];
  let c=await W.osCheck(env,W.newRun('t'),{});
  ok(c.n===0,'★★新しい式の値段と同じ・出すかも同じなら直さない');
  /* Amazon の最安値が下がって、MW の値段が 120% を超えた → 下書きにする直し。 */
  await env.DB.prepare(`UPDATE mw_amz SET low=3600 WHERE jan IN (?1,?2)`).bind(J,K).run();
  c=await W.osCheck(env,W.newRun('t'),{});
  const o=await osRow(J), o2=await osRow(K);
  console.log('   '+(msg[0]||'').split('\n').slice(0,3).join(' ／ '));
  ok(o.fix_why==='price'&&!o2.fix_why,'★★★値段が同じでも、出す → 下書きに変わったら直す（「出すか」を控えた行）・前の控えの行は今までどおり卸値で見る');
  ok(/下書き（Amazon の最安値を超える）/.test(msg.join('\n')),'★★知らせに「下書き」と出す');
  /* Amazon がもっと下がって Amazon 仕入れに変わった → 値段が変わる。 */
  await env.DB.prepare(`UPDATE os_item SET fix_at=NULL, fix_why=NULL WHERE jan=?1`).bind(J).run();
  await env.DB.prepare(`UPDATE mw_amz SET low=2500 WHERE jan=?1`).bind(J).run();
  msg=[];
  c=await W.osCheck(env,W.newRun('t'),{});
  ok((await osRow(J)).fix_why==='price'&&/（Amazon で仕入れる）/.test(msg.join('\n')),'★★★Amazon 仕入れに変わって値段が変わったら直す（知らせに「Amazon で仕入れる」）');
  const d=await api('/os/diff');
  const x=(d.rows||[]).filter((r)=>r.jan===J)[0]||{};
  ok(x.amz_low===2500,'★★直しCSV の元（/os/diff）にいまの Amazon の最安値を返す');
  /* 8.143 いちばん新しい Amazon の最安値を JAN ごとに返す（予定を見るの元）。 */
  const an=await api('/os/amz',{ jans:[J,'4999999999999','x'] });
  ok(an.ok&&an.asked===2&&an.n===1&&(an.rows[J]||{}).low===2500&&!an.rows['4999999999999'],'★★★POST /os/amz：いまの最安値（mw_amz.low）を返す・取れていない JAN は返さない');
  const pl=await api('/os/px');
  ok(((pl.rows||[]).filter((r)=>r.jan===J)[0]||{}).amz_low===2500,'★★値段だけの CSV の元（/os/px）にも返す');
}

console.log('=== ⑤ Shopify の os- の注文：どこで仕入れるか ===');
{
  msg=[];
  const o={ id:7001, name:'#2001', line_items:[{ sku:'W-'+J, quantity:1 },{ sku:'W-'+K, quantity:2 },{ sku:'SUB-4902370550001-20261201', quantity:1 }],
            customer:{ id:5, tags:'' } };
  let r=await W.osOrderHook(env,W.newRun('t'),o);
  console.log('   '+(msg[0]||'').replace(/\n/g,' ／ '));
  ok(r.told&&r.n===2&&r.amz===1&&/海外向け（Shopify）の注文\*\* #2001/.test(msg[0])&&/W-4902370550467 ×1：\*\*Amazon で仕入れる\*\*（最安値 ¥2500・MW ¥3476）/.test(msg[0])
     &&/W-4902370550474 ×2：MW で仕入れる（¥3476/.test(msg[0])&&!/SUB-/.test(msg[0]),'★★★Amazon で仕入れる品・MW で仕入れる品を1通で知らせる（会員用の商品は混ぜない）');
  r=await W.osOrderHook(env,W.newRun('t'),o);
  ok(r.skip==='seen','★★同じ注文は1回だけ');
  ok(!/氏名|住所|メール/.test(msg.join('')),'★お客さんの情報は出さない');
}
T.done();
