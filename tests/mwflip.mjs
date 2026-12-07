/* Worker：MW 無在庫（W-）が「数量0 → 1に戻す予定」のまま1日止まる件（8.192・カジの報告）

   起きたこと：12/7 3:17 の日次で8件を「数量0（MWで欠品・赤字）」、4:09 から毎時「MWに在庫が戻った → 数量1に戻す」が出続け、
   eBay は1日数量0のまま。MW の在庫CSV の取り込みは止まっていた（データは同じなのに判定が逆）。
   原因：出品中の W- の Amazon の値段は「24時間を過ぎたら :37 の回で取り直す」ので、取り直す直前は毎日「古い」になる。
   日次（3時台）がそこに当たると仕入れ基準が Amazon → MW（高い）に入れ替わり「赤字 → 数量0」、取り直した直後の毎時では「戻せる」。
   ・48時間以内に取れていた Amazon の値段なら利益が出る行は、数量0・値上げ・売値を上げて戻す をしない（判断保留）
   ・知らせは数量0にした品を先に、品ごとの理由つき（全部）。戻す品は 0にした理由で分ける（MW に在庫が戻った／赤字が直った／売れたあと／記録なし）
   ・⚙ mwDropHourly（既定 切）：毎時の回でも「数量1に戻す（いまの売値のまま）」だけ実行する
   ・品ごとの記録（mw_drop_log：いつ・どの処理が・なぜ）。売れた W- も記録
   ・診断（d1-diag --mw-zero）の区分：MW で品切れ／本当に赤字／いまは戻してよい（揺れ・日次待ち）／理由が分からない
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import { zeroAll, zeroLogLines, zeroDiscordMsgs, mapsOf, Q_ZERO } from '../proxy-sync/mwzero-diag.mjs';
const T=harness('Worker：MW 無在庫の数量0と1の行き来（8.192）');
const ok=T.ok;
const { T:W }=await loadWorker('mwflip');
/* 8.195 ⚙「相場を見ずに出す」（mwNoGate・既定オン）。この試験は「切」＝今までどおり相場の115%で止める決まりを確かめる。 */
{ const _dp=W.mwDropPlan; W.mwDropPlan=(S,r,mw,mk,over,amz,st,duty,opt)=>_dp(S,r,mw,mk,over,amz,st,duty,Object.assign({ noGate:false },opt||{})); }

const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
let sent=[], notes=[], eOrders=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    /* 数量を戻す前にカテゴリを読む（GetItem・読むだけ）。ここの出品はゲーム（139973）＝関税の高い種類ではない。 */
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item>'
      +'<PrimaryCategory><CategoryID>139973</CategoryID></PrimaryCategory><SKU>W-X</SKU><Quantity>1</Quantity>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus><CurrentPrice currencyID="USD">10</CurrentPrice></SellingStatus></Item></GetItemResponse>',{status:200});
    sent.push({ call, body:String(o.body||'') });
    return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack></ReviseInventoryStatusResponse>',{status:200});
  }
  if(/sell\/fulfillment\/v1\/order\?/.test(url))return new Response(JSON.stringify({ orders:eOrders, total:eOrders.length }),{ status:200 });
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/orders\/v0\/orders/.test(url))return new Response(JSON.stringify({ payload:{ Orders:[] } }),{ status:200 });
  if(/discord/.test(url)){ notes.push(JSON.parse(o.body).content||''); return new Response(null,{status:204}); }
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  throw new Error('外へ出てはいけない: '+url);
};
const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176, mwNoGate:false };
const setSt=async(extra)=>{ await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},ST,extra||{}) })).run(); };
await setSt();
const S=W.pricingS(ST,160); S.mwShipFee=176;
const PR=(await import('file:///home/user/pj_price/shared/pricing.js')).default;
const hAgo=(h)=>new Date(Date.now()-h*3600000).toISOString();
/* 数字の作り方：MW は卸値 9000（仕入れ ¥10,076）、Amazon は ¥4,000。売値は Amazon 基準の下限より少し上、相場の上限は売値の少し上。 */
const fA=PR.priceFor(S,4000,150,0).floor, fM=PR.priceFor(S,10076,150,0);
const NOW=Math.ceil((fA+2)*100)/100;
const g=PR.model(S,{ cost:4000, weight:150, flat:0 }); const G=g.zoneShipCharge(g.basisZone);
const LOW=Math.round(((NOW+5+G)/1.15)*100)/100;
console.log('   売値 $'+NOW+'・下限 Amazon $'+fA.toFixed(2)+'／MW $'+fM.floor.toFixed(2)+'・MW の目標 $'+fM.price.toFixed(2)+'・相場 $'+LOW);
const mwRow={ jan:'4589584957130', wholesale:9000, stock:2, ship_days:0, gone_at:null };
const mkRow={ low:LOW, low_any:LOW, n:3 };
const row=(q)=>({ asin:'B0FLIP0001', cond:'new', prefix:'mwhobby', ebay_item_id:'1', ebay_sku:'W-4589584957130', ebay_qty:q, ebay_price:NOW, weight_g:150 });

console.log('=== ① 原因の再現：同じデータで、Amazon の値段の古さだけが違う ===');
{
  const fresh=W.mwDropPlan(S,row(1),mwRow,mkRow,1.15,{ amz_low:4000, amz_at:hAgo(1) },{});
  const fresh0=W.mwDropPlan(S,row(0),mwRow,mkRow,1.15,{ amz_low:4000, amz_at:hAgo(1) },{});
  ok(fresh.act===''&&fresh0.act==='relist','前提：Amazon の値段が新しい（1時間前）なら、数量1は何もしない・数量0は戻す');
  const st25=W.mwDropPlan(S,row(1),mwRow,mkRow,1.15,{ amz_low:4000, amz_at:hAgo(25) },{});
  console.log('   25時間前：'+JSON.stringify({ act:st25.act, kind:st25.kind, why:st25.why.slice(0,60) }));
  ok(st25.act===''&&st25.kind==='hold'&&/判断保留：Amazon の値段が古い（25時間前）/.test(st25.why),
    '★★★取り直す直前（25時間前）でも数量0にしない（判断保留）＝前は「MW 基準で赤字 → 数量0」になっていた');
  const st25z=W.mwDropPlan(S,row(0),mwRow,mkRow,1.15,{ amz_low:4000, amz_at:hAgo(25) },{});
  ok(st25z.act===''&&st25z.kind==='hold','★★数量0の行も、古いだけなら「売値を上げて戻す」をしない（取り直してから戻す）');
  const st49=W.mwDropPlan(S,row(1),mwRow,mkRow,1.15,{ amz_low:4000, amz_at:hAgo(49) },{});
  ok(st49.act==='zero'&&st49.kind==='loss','★★48時間を過ぎた値段は使わない（今までどおり数量0）');
  const noAmz=W.mwDropPlan(S,row(1),mwRow,mkRow,1.15,null,{});
  ok(noAmz.act==='zero'&&noAmz.kind==='loss','Amazon の値段が無い行は今までどおり（MW 基準で赤字なら数量0）');
  /* 行き来しない：同じデータ（25時間前）で数量1 → そのまま、数量0 → そのまま。 */
  ok(st25.act===''&&st25z.act==='','★★★同じデータで 0 と 1 を行き来しない（どちらの向きにも動かさない）');
}

console.log('=== ② 戻すときの文言を 0にした理由で分ける ===');
{
  const t=(last)=>W.mwDropPlan(S,row(0),mwRow,mkRow,1.15,{ amz_low:4000, amz_at:hAgo(1) },{},null,{ last }).why;
  ok(/^MWに在庫が戻った（在庫 2点）/.test(t('gone'))&&/^MWに在庫が戻った/.test(t('stock0')),'★★MW の欠品で0にした品：「MWに在庫が戻った」');
  ok(/^赤字が直ったので戻す（仕入れ基準：Amazon/.test(t('loss')),'★★★赤字で0にした品：「赤字が直ったので戻す」（MW の在庫は関係ない）');
  ok(/^売れたあと、MW に在庫があり利益も出るので戻す/.test(t('sold')),'売れて0になった品：「売れたあと…」');
  ok(/0にした理由の記録なし/.test(t('')),'記録が無い品は「記録なし」と書く（「在庫が戻った」とは書かない）');
}

/* D1 に出品と MW を入れる。 */
const mwPut=async(jan,x)=>env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,pick,seen_at,gone_at,created_at)
  VALUES (?1,'M200',0,'NS',?2,5000,'2025/01/01','新品',9000,?3,'','即日出荷',0,'h',1,'x',?4,'x')
  ON CONFLICT DO NOTHING`).bind(jan,jan+'の商品',x.stock,x.gone||null).run();
const mkPut=async(jan)=>env.DB.prepare(`INSERT INTO mw_market (jan,n,n_new,low,low_any,checked_at,created_at) VALUES (?1,3,3,?2,?2,'x','x')`).bind(jan,LOW).run();
const azPut=async(jan,h)=>env.DB.prepare(`INSERT INTO mw_amz (jan,asin,low,price_at,size_g,checked_at) VALUES (?1,?2,4000,?3,150,'x')
  ON CONFLICT(jan) DO UPDATE SET price_at=excluded.price_at`).bind(jan,'B0'+jan.slice(-8),hAgo(h)).run();
const itPut=async(asin,jan,qty,n)=>env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,dropship,updated_at)
  VALUES (?1,'new','ebay',?2,?3,?4,?5,?6,150,1,'x')`).bind(asin,'TEST '+jan.slice(-4),'1800'+n,'W-'+jan,qty,NOW).run();
const J1='4589584957130', J2='4573102640727', J3='6974911410118', J4='4570101051127';
await mwPut(J1,{ stock:2 }); await mkPut(J1); await azPut(J1,25); await itPut('B0FLIP0001',J1,1,1);     // 古いだけ（保留）
await mwPut(J2,{ stock:0, gone:'2026-12-06T00:00:00Z' }); await mkPut(J2); await azPut(J2,1); await itPut('B0FLIP0002',J2,1,2);   // 欠品
await mwPut(J3,{ stock:3 }); await mkPut(J3); await azPut(J3,60); await itPut('B0FLIP0003',J3,1,3);    // 本当に古い → 赤字で0
await mwPut(J4,{ stock:4 }); await mkPut(J4); await azPut(J4,1); await itPut('B0FLIP0004',J4,0,4);     // 数量0・戻せる

console.log('=== ③ 日次（実行）：判断保留・数量0にした品を先に・品ごとの理由・記録 ===');
{
  sent=[]; notes=[];
  const r=await W.jobMwDrop(env,{ approve:true, src:'daily' });
  console.log('   '+JSON.stringify({ zero:r.zero, relist:r.relist, held:r.held_stale, failed:r.failed, rows:(r.rows||[]).map((x)=>x.jan.slice(-4)+':'+x.act), plan:(r.plan||[]).map((x)=>x.jan.slice(-4)+':'+String(x.why).slice(0,40)) }));
  const txt=notes.join('\n');
  ok(r.zero===2&&r.relist===1&&r.held_stale===1,'★★日次：欠品と本当の赤字は数量0・戻せる品は数量1・古いだけの品は判断保留');
  ok(sent.length>=1&&!sent.some((x)=>/<ItemID>18001</.test(x.body)),'★★★古いだけの品（…7130）には eBay に何も送らない');
  const iZ=txt.indexOf('🛑 数量を0にした'), iB=txt.indexOf('↩ 数量を1に戻す');
  ok(iZ>=0&&iB>iZ,'★★★知らせは数量0にした品を先に');
  ok(txt.indexOf('JAN '+J2)>iZ&&/MWで欠品/.test(txt)&&txt.indexOf('JAN '+J3)>iZ&&/相場の115%以内では利益が出ない/.test(txt),'★★★0にした品は品ごとの理由つき（欠品／赤字）');
  ok(/⏸ 判断保留（Amazon の値段が古いだけ/.test(txt)&&txt.indexOf('JAN '+J1)>0,'★★判断保留も知らせる（品と理由）');
  ok(/↩ 数量を1に戻す（0にした理由の記録なし/.test(txt),'戻した品（記録が無い）は「記録なし」の見出し');
  const lg=await env.DB.prepare(`SELECT jan, act, why_kind, src, ok FROM mw_drop_log ORDER BY id`).all();
  const L=(lg.results||[]).map((x)=>x.jan.slice(-4)+':'+x.act+':'+x.why_kind+':'+x.src);
  console.log('   記録：'+L.join(' '));
  ok(L.indexOf('0727:zero:gone:daily')>=0&&L.indexOf('0118:zero:loss:daily')>=0&&L.indexOf('1127:relist:none:daily')>=0,'★★★品ごとの記録（いつ・どの処理が・なぜ）を残す');
}

console.log('=== ④ 次の日：赤字が直った・在庫が戻った → 文言を分ける ===');
{
  await azPut(J3,1);                                          // Amazon を取り直した
  await env.DB.prepare(`UPDATE mw_stock SET stock=5, gone_at=NULL WHERE jan=?1`).bind(J2).run();   // MW に戻った
  await env.DB.prepare(`UPDATE items SET ebay_qty=0 WHERE ebay_sku IN (?1,?2)`).bind('W-'+J2,'W-'+J3).run();
  notes=[]; sent=[];
  const r=await W.jobMwDrop(env,{ src:'hourly' });              // 毎時（確認だけ）
  const txt=notes.join('\n');
  console.log('   '+txt.split('\n').filter((x)=>/↩|JAN/.test(x)).join(' / ').slice(0,300));
  ok(sent.length===0,'★★⚙が切なら毎時は確認だけ（eBay に送らない）');
  ok(/↩ 数量を1に戻す（MW に在庫が戻った）（予定）/.test(txt)&&/MWに在庫が戻った（在庫 5点）/.test(txt),'★★★欠品で0にした品：「MW に在庫が戻った」');
  ok(/↩ 数量を1に戻す（赤字が直った）（予定）/.test(txt)&&/赤字が直ったので戻す（仕入れ基準：Amazon/.test(txt),'★★★赤字で0にした品：「赤字が直った」（在庫が戻ったとは書かない）');
  /* 同じ中身の確認は12時間は出し直さない。 */
  notes=[];
  await W.jobMwDrop(env,{ src:'hourly' });
  ok(notes.length===0,'★★毎時の確認は、前と同じ中身なら出し直さない（同じ8件を毎時出し続けていた）');
}

console.log('=== ⑤ ⚙ mwDropHourly（既定 切）：毎時でも「数量1に戻す」だけ実行 ===');
{
  /* 数量0にする予定の品も1つ置く（毎時では実行しない）。 */
  const J5='4570232588059';
  await mwPut(J5,{ stock:0, gone:'2026-12-07T00:00:00Z' }); await mkPut(J5); await azPut(J5,1); await itPut('B0FLIP0005',J5,1,5);
  ok(W.mwNtOn?true:true,'');
  sent=[]; notes=[];
  const r=await W.jobMwDrop(env,{ src:'hourly', exec:'relist' });
  const ids=sent.map((x)=>(/<ItemID>(\d+)<\/ItemID>/g.exec(x.body)||[])[1]).filter(Boolean);
  const bodies=sent.map((x)=>x.body).join('\n');
  console.log('   '+JSON.stringify({ relist:r.relist, zero:r.zero, rest:(r.plan_rest||[]).length, sent:sent.length }));
  ok(r.relist===2&&!/<ItemID>18005</.test(bodies)&&/<ItemID>18002</.test(bodies)&&/<ItemID>18003</.test(bodies),'★★★毎時でも数量1に戻す（いまの売値のまま）だけ実行する・数量0にする品は日次まで送らない');
  ok(!/<StartPrice>/.test(bodies),'★★売値は変えない（数量だけ）');
  ok((r.plan_rest||[]).some((x)=>x.act==='zero'&&x.jan===J5)&&/毎時は数量1に戻すだけ/.test(notes.join('\n')),'残り（数量0など）は日次で、と知らせる');
  const lg=await env.DB.prepare(`SELECT jan, act, why_kind, src FROM mw_drop_log WHERE src='hourly'`).all();
  ok((lg.results||[]).length===2&&(lg.results||[]).every((x)=>x.act==='relist'),'毎時に戻した品も記録（src hourly）');
  /* 画面の⚙の名前と既定。 */
  const fs=await import('node:fs');
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="mwDropHourly"(?![^>]*checked)/.test(html)&&/'mwDropHourly'/.test(html),'★★⚙「毎時の回でも、MW の在庫があり利益も出る行は数量1に戻す」は既定 切・pj-sync に送る');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/mwNtOn\(stD, "mwDropHourly", false\) \? "relist" : ""/.test(src),'毎時の回は⚙が入のときだけ exec:relist');
}

console.log('=== ⑥ 売れた W- も記録する（数量0になった理由が分かる）===');
{
  const now=new Date().toISOString();
  eOrders=[{ orderId:'27-55555-00001', creationDate:now, lastModifiedDate:now, orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID',
    buyer:{ username:'secret' }, lineItems:[{ lineItemId:'900101', sku:'W-'+J4, legacyItemId:'18004', soldFormat:'FIXED_PRICE', title:'T', quantity:1, total:{ value:String(NOW), currency:'USD' } }] }];
  const run=W.newRun('orders');
  await W.syncOrders(env,run,0,10);
  const lg=await env.DB.prepare(`SELECT act, why_kind, src, why FROM mw_drop_log WHERE jan=?1 ORDER BY id DESC LIMIT 1`).bind(J4).first();
  ok(lg&&lg.act==='sold'&&lg.why_kind==='sold'&&lg.src==='order'&&!/secret/.test(lg.why),'★★W- が売れたら記録（src order・買った人の名前は入れない）');
  const k=await W.mwDropLastKinds(env,[J4,J2,J3]);
  ok(k[J4]==='sold'&&k[J2]==='gone'&&k[J3]==='loss','★0にした最後の理由を引ける（売れた・欠品・赤字）');
}

console.log('=== ⑦ 診断（d1-diag --mw-zero）の区分（読むだけ）===');
{
  const nowMs=Date.now();
  const mk=(jan,q,extra)=>Object.assign({ asin:'B0'+jan.slice(-8), cond:'new', title:'商品 '+jan.slice(-4), ebay_item_id:'9'+jan.slice(-6), ebay_sku:'W-'+jan, ebay_qty:q, ebay_price:NOW, weight_g:150 },extra||{});
  const rows=[mk('4900000000017',0), mk('4900000000024',0), mk('4900000000031',0), mk('4900000000048',0), mk('4900000000055',1), mk('4900000000062',0), mk('4900000000079',1)];
  const q={
    mw:[{ jan:'4900000000017', sha:'M1', wholesale:9000, stock:0, gone_at:'2026-11-01T00:00:00Z', pick:1 },
        { jan:'4900000000024', sha:'M1', wholesale:9000, stock:2, gone_at:null, pick:1 },
        { jan:'4900000000031', sha:'M1', wholesale:9000, stock:2, gone_at:null, pick:1 },
        { jan:'4900000000048', sha:'M1', wholesale:9000, stock:2, gone_at:null, pick:1 },
        { jan:'4900000000062', sha:'M1', wholesale:0, stock:2, gone_at:null, pick:1 },
        { jan:'4900000000079', sha:'M1', wholesale:9000, stock:2, gone_at:null, pick:1 }],
    market:[{ jan:'4900000000024', low:LOW, low_any:LOW }, { jan:'4900000000031', low:LOW, low_any:LOW }, { jan:'4900000000048', low:LOW/3, low_any:LOW/3 }, { jan:'4900000000079', low:LOW, low_any:LOW }],
    amz:[{ jan:'4900000000024', amz_low:4000, amz_at:hAgo(26) }, { jan:'4900000000031', amz_low:4000, amz_at:hAgo(2) }, { jan:'4900000000048', amz_low:4000, amz_at:hAgo(2) }, { jan:'4900000000079', amz_low:4000, amz_at:hAgo(2) }],
    orders:[{ sku:'W-4900000000031', last_at:hAgo(24*20), n:1 }],
    moves:[{ jan:'4900000000017', kind:'gone', at:'2026-11-01T00:00:00Z' }], log:[] };
  const res=zeroAll(W,S,{},rows,mapsOf(q,[]),nowMs);
  const c=(j)=>res.list.filter((x)=>x.jan===j)[0];
  console.log('   '+JSON.stringify(res.sum));
  ok(res.sum.zero===5&&res.sum.live===2,'数量0の出品だけを区分する');
  ok(c('4900000000024').actMW1==='zero'&&c('4900000000024').actA1===''&&res.sum.stale_loss0>=1,'★★★MW だけの基準なら数量0・Amazon の基準なら何もしない（揺れの正体）を品ごとに出す');
  ok(res.sum.risk===1,'★★いま出品中で、Amazon の値段が古くなると数量0になる候補を数える');
  ok(c('4900000000017').cls==='gone'&&/取り扱い終了/.test(c('4900000000017').why)&&/MW で欠品/.test(c('4900000000017').by),'★★MW で本当に品切れ（日時は欠品の記録から・推定）');
  ok(c('4900000000024').cls==='back'&&c('4900000000024').sub==='stale','★★★いまは戻してよい：判定の揺れ（Amazon の値段が古いだけ）');
  ok(c('4900000000031').cls==='back'&&c('4900000000031').sub==='daily'&&/売れた/.test(c('4900000000031').by)&&c('4900000000031').days>=19,'★★いまは戻してよい：日次待ち（売れて0・20日前）');
  ok(c('4900000000048').cls==='loss','★★本当に赤字（MW でも Amazon でも相場の115%以内で利益が出ない）');
  ok(c('4900000000062').cls==='unknown','理由が分からない（仕入れ値が分からない など）');
  ok(res.sum.old14>=2,'14日以上の件数');
  const lines=zeroLogLines(res,['4900000000024']).join('\n');
  ok(!/4900000000024/.test(lines)&&/…0024/.test(lines)&&!/¥|\$\d/.test(lines)&&!/商品 /.test(lines),'★★★公開のログは JAN の下4桁だけ（JAN 全部・金額・商品名は出さない）');
  ok(/MW だけの基準（Amazon の値段が古いとき）→ 数量0/.test(lines)&&/Amazon の基準（新しいとき）→ 何もしない/.test(lines),'★★報告の JAN は「MW だけ」と「Amazon」の両方の判定を出す（割合だけ）');
  const msgs=zeroDiscordMsgs(res);
  ok(msgs.length>=1&&msgs.every((m)=>m.length<=1900)&&msgs.join('\n').indexOf('4900000000024')>=0&&/判定の揺れ/.test(msgs.join('\n')),'★★社内用の Discord には JAN を全部（2000字を超えないように分ける）');
}
console.log('=== ⑧ 診断の SQL は今の表の作りで通る（読むだけ）===');
{
  const bad=[];
  for(const k of Object.keys(Q_ZERO)){
    const sql=Q_ZERO[k];
    if(!/^SELECT /.test(sql))bad.push(k+':SELECT でない');
    try{ await env.DB.prepare(sql).all(); }catch(e){ bad.push(k+':'+String(e.message).slice(0,80)); }
  }
  console.log('   '+(bad.join(' / ')||'すべて通った'));
  ok(bad.length===0,'★★診断の SQL はどれも SELECT だけで、今の表（migrate-0092 まで）で通る');
  const r=await env.DB.prepare(Q_ZERO.items).all();
  ok((r.results||[]).length>=5&&(r.results||[]).every((x)=>/^W-/.test(x.ebay_sku)),'W- の出品だけを読む');
}
ok(!sent.some((x)=>/<StartPrice>/.test(x.body)),'（売値は最後まで変えていない）');
await T.done();
