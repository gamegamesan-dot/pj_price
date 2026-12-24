/* 決まり＋Worker：米国関税の「Japan は0%」をゲームソフトだけにする（12/24・カジの依頼）

   Zonos の実績：日本製のプラモデル（HS 9503.00）にも 12.5% かかった（申告 6,897円→関税 862円・16,477円→2,060円）。
   0% だったのはゲームソフト（HS 8523）だけ。手数料は関税 2,020円のとき通常 1,004円（＝799円＋関税の約10%）。
   ① 「0%＋¥799」は原産国が Japan で、かつゲームソフト（139973）のときだけ。ほかの種類は Japan でも通常の式
   ② 通常の式（13.74%＋¥562）を 2027-01-21（日本時間）から「関税 12.5%＋手数料（¥799＋関税の10.15%）」に。⚙ で率・金額・日付を変えられる
   ③ pj-sync：段取り D の原産国の計算・発送記録の見込み・duty look も同じ決まり
   ④ 今の0%の計算で値付けした出品中の W- は、カジの OK（duty.jpfix.ok）まで段取り D が今までの計算のまま（eBay の売値を変えない）
   ⑤ 一覧（jpfix look）：今の売値と直した売値（今日〜1/20・1/21 から）。eBay には書かない・Actions のログは件数だけ
   **eBay・Discord に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import PR from '../shared/pricing.js';
import fs from 'node:fs';
const T=harness('決まり＋Worker：米国関税の Japan 0% はゲームソフトだけ（12/24）');
/* tests/lib.mjs は切り替えの日を遠い先にずらす（今までの試験のため）。ここは本当の既定の日付で見る。 */
delete process.env.PJ_US_DUTY_AT;
const ok=T.ok;
const { T:W }=await loadWorker('jpgameonly');

const BEFORE=Date.parse('2027-01-20T14:59:59Z'), AFTER=Date.parse('2027-01-20T15:00:00Z');   // 2027-01-21 0:00 JST の前後
const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176 };

console.log('=== ① Japan の 0% はゲームソフトだけ ===');
{
  const S=PR.settings(Object.assign({},ST,{ nowMs:BEFORE }));
  const g=PR.forOrigin(S,'JP','139973'), g2=PR.forOrigin(S,'JP',true);
  ok(g.usDutyRate===0&&g.usDutyFixed===799&&g2.usDutyRate===0&&g!==S,'★★★Japan のゲームソフト（139973）：関税 0%・手数料 ¥799');
  ok(PR.forOrigin(S,'JP','261068')===S&&PR.forOrigin(S,'JP',false)===S&&PR.forOrigin(S,'JP')===S,'★★★Japan でもゲームソフトでない（プラモデルなど）・種類が分からない：通常の式（同じ設定）');
  ok(PR.forOrigin(S,'CN','139973')===S&&PR.forOrigin(S,'','139973')===S,'★China・原産国なしのゲームソフトも通常の式（原産国なしのゲームソフトを Japan とみなすのは originOf）');
  const pG=PR.priceFor(g,3000,150,0).price, pN=PR.priceFor(PR.forOrigin(S,'JP','2618'),3000,400,0).price, pO=PR.priceFor(S,3000,400,0).price;
  ok(pG<PR.priceFor(S,3000,150,0).price&&pN===pO,'★★推奨売値：ゲームソフトだけ下がる・Japan のプラモデルは通常と同じ（$'+pN+'）');
  const e1=PR.usDutyEst(S,6897,'JP','2618'), e2=PR.usDutyEst(S,16036,'JP','139973');
  console.log('   見込み：プラモデル（申告 6,897円）'+JSON.stringify(e1)+'・ゲームソフト '+JSON.stringify(e2));
  ok(e1.duty===862&&e1.total===Math.round(6897*0.1374+562)&&e2.duty===0&&e2.total===799,'★★★発送の見込み：Japan のプラモデルに関税 862円（実績と同じ）・ゲームソフトは ¥799 だけ');
  ok(PR.isGameSoft('139973')&&PR.isGameSoft(139973)&&PR.isGameSoft(true)&&!PR.isGameSoft('2618')&&!PR.isGameSoft('')&&!PR.isGameSoft(undefined),'ゲームソフトの見分け（カテゴリか true）');
  ok(PR.rowS(S,{ duty_o:'JP' }).usDutyRate===0,'★8.227 の印（duty_o＝JP・ゲームソフトの値下げ）の出品は今までどおり Japan の計算');
}

console.log('\n=== ② 通常の式は 2027-01-21（日本時間）から 12.5%＋（¥799＋関税の10.15%） ===');
{
  const a=PR.settings(Object.assign({},ST,{ nowMs:BEFORE })), b=PR.settings(Object.assign({},ST,{ nowMs:AFTER }));
  ok(!a.dutyNew&&a.usDutyRate===undefined&&b.dutyNew&&Math.abs(b.usDutyRate-0.125*1.1015)<1e-12&&b.usDutyFixed===799,'★★★1/20 23:59:59 までは今までの式・1/21 0:00 から 申告額×12.5%×1.1015＋¥799');
  const e=PR.usDutyEst(b,16160,'CN'), ej=PR.usDutyEst(b,16160,'JP','2618'), eg=PR.usDutyEst(b,16160,'JP','139973');
  console.log('   1/21 から：申告 16,160円 → '+JSON.stringify(e));
  ok(e.duty===2020&&e.fee===1004&&e.total===3024,'★★★実績と同じ：関税 2,020円のとき手数料 1,004円');
  ok(ej.total===3024&&eg.duty===0&&eg.fee===799,'★★1/21 からも Japan のプラモデルは通常の式・ゲームソフトは ¥799 だけ');
  const ea=PR.usDutyEst(a,16160,'CN');
  ok(ea.duty===2020&&ea.total===Math.round(16160*0.1374+562),'★1/20 までは今までの見込み（13.74%＋¥562）');
  const pA=PR.priceFor(a,3000,400,0).price, pB=PR.priceFor(b,3000,400,0).price;
  console.log('   仕入れ ¥3,000・400g の推奨：1/20 まで $'+pA+'・1/21 から $'+pB);
  ok(pB>pA,'★1/21 からは固定分が ¥562→¥799 になるぶん推奨売値が上がる');
  /* ⚙ で変える（割引が延びたとき）。 */
  const c=PR.settings(Object.assign({},ST,{ nowMs:AFTER, dutyNewAt:'2027-02-21' }));
  ok(!c.dutyNew&&c.dutyNewAt==='2027-02-21'&&PR.settings(Object.assign({},ST,{ nowMs:Date.parse('2027-02-20T15:00:00Z'), dutyNewAt:'2027-02-21' })).dutyNew,'★★⚙ の日付を延ばせば、その日（日本時間 0:00）まで今までの式');
  const d=PR.settings(Object.assign({},ST,{ nowMs:AFTER, dutyNewRate:'10', dutyNewFee:'700', dutyNewFeePct:'20' }));
  ok(Math.abs(d.usDutyRate-0.12)<1e-12&&d.usDutyFixed===700&&PR.usDutyEst(d,10000,'').total===1000+700+200,'★★⚙ の率・金額を変えればその式（10%＋¥700＋関税の20%）');
  ok(PR.forOrigin(d,'JP','139973').usDutyFixed===700,'★ゲームソフトの手数料も ⚙ の手数料の固定分');
  const e2=PR.settings(Object.assign({},ST,{ nowMs:AFTER, dutyNewAt:'1/21', dutyNewRate:'', dutyNewFee:'abc' }));
  ok(e2.dutyNewAt==='2027-01-21'||e2.dutyNewAt===process.env.PJ_US_DUTY_AT,'形の違う日付・空の欄は既定');
  ok(e2.dutyNewFee===799&&e2.dutyNewRate===12.5&&e2.dutyNewFeePct===10.15,'空・数でない欄は既定（12.5%・¥799・10.15%）');
}

console.log('\n=== ③ pj-sync も同じ式 ===');
{
  const S=W.pricingS(Object.assign({},ST,{ dutyNewAt:'2027-02-01', dutyNewRate:'12', dutyNewFee:'800', dutyNewFeePct:'10' }),160,Date.parse('2027-02-01T00:00:00Z'));
  ok(S.dutyNew&&S.dutyNewAt==='2027-02-01'&&S.usDutyFixed===800&&Math.abs(S.usDutyRate-0.132)<1e-12,'★★★pricingS：⚙ の日付・率・金額と時刻を shared/pricing.js に渡す');
  const S0=W.pricingS(ST,160,BEFORE), S1=W.pricingS(ST,160,AFTER);
  /* 画面と同じく、自動処理の広告料率（6%）を adRate に入れて比べる。 */
  const u0=PR.settings(Object.assign({},ST,{ adRate:6, nowMs:BEFORE })), u1=PR.settings(Object.assign({},ST,{ adRate:6, nowMs:AFTER }));
  ok(PR.priceFor(S0,3000,400,0).price===PR.priceFor(u0,3000,400,0).price&&PR.priceFor(S1,3000,400,0).price===PR.priceFor(u1,3000,400,0).price,'★★★pj（画面）と pj-sync の推奨売値が同じ（1/20 まで・1/21 から）');
  ok(W.dutyGameRow({ cat:'139973' },null)&&!W.dutyGameRow({ cat:'2618' },{ kishu:'NS' })&&W.dutyGameRow(null,{ kishu:'NS' })&&!W.dutyGameRow(null,{ kishu:'HD' }),'★★ゲームソフトか：カテゴリが分かればカテゴリ・分からなければ MW の機種');
  ok(W.originS(S0,ST,{ cat:'2618', origin:'Japan' },null)===S0,'★★★段取り D：Japan のプラモデルは通常の式');
  ok(W.originS(S0,ST,{ cat:'139973', origin:'Japan' },null).usDutyRate===0&&W.originS(S0,ST,null,{ kishu:'NS' }).usDutyRate===0,'★★段取り D：Japan のゲームソフト（カテゴリ・MW の機種）は 0%');
  ok(W.originS(S0,ST,{ cat:'2618', origin:'Japan' },null,true).usDutyRate===0,'★カジの OK 前は今までの計算（legacyJp）も選べる');
  ok(W.originS(S0,ST,{ cat:'2618', origin:'China' },null,true)===S0,'★OK 前でも China は通常の式（今までどおり）');
  /* 発送記録の見込みと実額：Japan のプラモデルに関税がかかっても「Japan 扱いなのに関税」とは言わない。 */
  const est=PR.usDutyEst(S0,16477,'JP',false);
  const jd=W.dutyRealJudge(est,2060+762);
  ok(!jd.bad,'★★発送記録：Japan のプラモデル（申告 16,477円・関税 2,060円）は通常の見込みと合う＝知らせない');
  ok(W.dutyRealJudge(PR.usDutyEst(S0,16036,'JP',true),2800).kind==='jp_duty','★ゲームソフトに関税がかかったら今までどおり知らせる');
}

console.log('\n=== ④ 段取り D：カジの OK まで、今の 0% の計算で値付けした W- の売値は変えない ===');
let sent=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u);
  if(/ws\/api\.dll/.test(url)){ sent.push(String((i||{}).body||'')); return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack></ReviseInventoryStatusResponse>',{status:200}); }
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  return new Response('{}',{status:200});
};
const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_REFRESH_TOKEN:'rt', DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/1/x' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:ST })).run();
const JP='4900000000101', GM='4900000000118', CN='4900000000125';
const S=W.pricingS(ST,160); S.mwShipFee=176;
const mwRow={ jan:JP, wholesale:3000, stock:3, ship_days:0, gone_at:null };
const rowOf=(jan,price)=>({ ebay_qty:1, ebay_price:price, weight_g:400, ebay_sku:'W-'+jan });
const leg=W.mwDropPlan(PR.forOrigin(S,'JP',true),rowOf(JP,1),mwRow,null,undefined,null,ST,null,{});
const nu=W.mwDropPlan(S,rowOf(JP,1),mwRow,null,undefined,null,ST,null,{});
const NOW=Math.round((leg.pf+0.5)*100)/100;     // 今の 0% の計算では下限を割らない・通常の式では割る売値
console.log('   今の 0% の計算：下限 $'+leg.pf+'・推奨 $'+leg.p0+'／通常の式：下限 $'+nu.pf+'・推奨 $'+nu.p0+'／今の売値 $'+NOW);
ok(nu.pf>NOW,'（前提）通常の式の下限は今の売値より上');
for(const [jan,kishu] of [[JP,'PM'],[GM,'NS'],[CN,'PM']])
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,pick,seen_at,created_at)
    VALUES (?1,'M200',0,?2,'x',5000,'2025/01/01','新品',3000,3,'','即日出荷',0,'h',1,'x','x')`).bind(jan,kishu).run();
const ids={ [JP]:'960000000101', [GM]:'960000000118', [CN]:'960000000125' };
for(const jan of [JP,GM,CN])
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,dropship,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,1,?5,400,1,'x')`).bind('B0'+jan.slice(-8),'T'+jan.slice(-3),ids[jan],'W-'+jan,NOW).run();
await env.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at,origin,title) VALUES ('960000000101','2618','x','Japan','Model Kit JP'),('960000000118','139973','x','Japan','Game JP'),('960000000125','2618','x','China','Model Kit CN')`).run();
sent=[];
let r=await W.jobMwDrop(env,{ approve:true, src:'daily' });
const acts=(r.rows||[]).map((x)=>x.jan.slice(-3)+':'+x.act);
console.log('   OK 前：'+JSON.stringify({ jpfix_ok:r.jpfix_ok, origin_jp:r.origin_jp, rows:acts }));
ok(r.jpfix_ok===0&&!acts.some((a)=>/^101:/.test(a)),'★★★OK 前：Japan のプラモデル（今の 0% の計算で値付け）は売値も数量も変えない');
ok(acts.some((a)=>a==='125:up'),'★★China のプラモデルは今までどおり通常の式で値上げ（この直しで変わらない）');
ok(!sent.some((b)=>b.indexOf('<ItemID>960000000101</ItemID>')>=0),'★★★OK 前：Japan のプラモデルの出品には eBay に何も送らない');
const it0=await env.DB.prepare(`SELECT ebay_price AS p, ebay_qty AS q FROM items WHERE ebay_item_id='960000000101'`).first();
ok(it0.p===NOW&&it0.q===1,'★pj の売値・数量もそのまま');

console.log('\n=== ⑤ 一覧（jpfix look）：今の売値と直した売値（eBay には書かない） ===');
sent=[];
ok((await W.jobJpFixTick(env)).skip==='none','印が無ければ何もしない');
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,'1','x')`).bind(W.DUTY_JPFIX_KICK).run();
r=await W.jobJpFixTick(env,BEFORE);
const L=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.DUTY_JPFIX_LAST).first()).v);
const x=(L.rows||[])[0]||{};
console.log('   '+JSON.stringify({ n:L.n, jp:L.jp, game:L.game, rows:(L.rows||[]).map((y)=>y.item_id.slice(-3)), now:x.now, old:x.old&&x.old.act, fix:x.fix&&[x.fix.act,x.fix.to,x.fix.p0], fix121:x.fix121&&[x.fix121.act,x.fix121.to,x.fix121.p0] }));
ok(r.ok&&r.n===1&&L.rows.length===1&&x.item_id==='960000000101','★★★一覧に入るのは Japan でゲームソフトでない W-（ゲームソフト・China は入らない）');
ok(L.jp===2&&L.game===1,'★件数：Japan 2件のうちゲームソフト 1件');
ok(x.now===NOW&&x.old.act===''&&x.fix.act==='up'&&x.fix.to===nu.pr&&x.fix.p0===nu.p0,'★★★今の売値・今までの計算では変えない・直した式では推奨売値に上げる（段取り D と同じ判断）');
ok(x.fix121&&x.fix121.p0>x.fix.p0,'★★1/21 からの式の売値も出す（固定分が上がるぶん高い）');
ok(x.title==='Model Kit JP'&&x.sku==='W-'+JP,'英題・SKU も控える（D1 の中だけ）');
ok(!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.DUTY_JPFIX_KICK).first()),'★印は1回で消す');
ok(sent.length===0,'★★★一覧を作るあいだ eBay には何も送らない');
const it1=await env.DB.prepare(`SELECT ebay_price AS p FROM items WHERE ebay_item_id='960000000101'`).first();
ok(it1.p===NOW,'★pj の売値も変えない');

console.log('\n=== ⑥ カジの OK（duty.jpfix.ok）のあとは、段取り D も通常の式 ===');
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,'1','x')`).bind(W.DUTY_JPFIX_OK).run();
sent=[];
r=await W.jobMwDrop(env,{ approve:true, src:'daily' });
const acts2=(r.rows||[]).map((y)=>y.jan.slice(-3)+':'+y.act);
console.log('   OK 後：'+JSON.stringify({ jpfix_ok:r.jpfix_ok, rows:acts2 }));
ok(r.jpfix_ok===1&&acts2.indexOf('101:up')>=0,'★★★OK 後：Japan のプラモデルも通常の式の売値に上げる');
ok(sent.some((b)=>b.indexOf('<ItemID>960000000101</ItemID>')>=0),'★eBay に送る（作り物の通信）');

console.log('\n=== ⑦ Actions（d1-diag）・画面 ===');
{
  const { catFindKickSql }=await import('../proxy-sync/d1-diag.mjs');
  ok(catFindKickSql('jpfix look '+'A'.repeat(120),'x')===''&&catFindKickSql('jpfix ok','x')==='','★「jpfix look」「jpfix ok」はカテゴリ候補の印を置かない');
  const d=fs.readFileSync(new URL('../proxy-sync/d1-diag.mjs',import.meta.url),'utf8');
  const i0=d.indexOf('const jfa ='), sec=d.slice(i0,d.indexOf('/* 8.249「sold test」：売れた',i0));
  const logs=(sec.match(/console\.log\([^\n]*/g)||[]).join('\n');
  ok(/competeSeal\(L, jfa\[2\]\)/.test(sec)&&/competeSeal\(Object\.assign/.test(sec)&&logs.length>0&&!/title|\.now\b|item_id|ebay_price|wholesale|\.sku/.test(logs),'★★Actions のログには件数だけ（英題・ItemID・売値・卸値は暗号文の中だけ）');
  ok(/duty\.jpfix\.ok/.test(sec)&&/CAT_KICK === "false"/.test(sec),'★OK の印は dry_run では置かない');
  const h=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="dutyNewAt"/.test(h)&&/id="dutyNewRate"/.test(h)&&/id="dutyNewFee"/.test(h)&&/id="dutyNewFeePct"/.test(h),'★★⚙ に日付・関税・手数料（固定・関税に対して）の欄');
  ok((h.match(/'dutyNewAt','dutyNewRate','dutyNewFee','dutyNewFeePct'/g)||[]).length===2,'★⚙ の値を端末に控え・pj-sync にも送る');
  ok(/dutyNewAt:\(\(\$\('dutyNewAt'\)/.test(h),'★画面の値付けにも ⚙ の値を渡す');
  ok(/Japan のゲームソフトは関税0%＋Zonos ¥799/.test(h)&&/ほかの種類は Japan でも通常の式/.test(h),'★★⚙ dutyOrigin の説明：ゲームソフトだけ');
  ok(/PJP\.forOrigin\(S,'JP',true\)/.test(h)&&/12\/24 ゲームソフトでない品は Japan でも通常の式/.test(h),'★★画面：出品リストの原産国はゲームソフトのときだけ Japan の計算');
}
T.done();
