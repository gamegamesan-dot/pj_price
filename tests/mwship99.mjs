/* Worker：MW の出荷日数 99（予約・入荷未定など）の無在庫は数量0にする（8.220・カジの報告・12/13）

   起きたこと：「🚚 無在庫の配送ポリシーが足りません（9件）」が取り込みのたびに届いた。9件とも「MW 99営業日＋2日＝101日 > W2000-MW の6日」。
   99 は MW の文字ではなく、出荷日が営業日数で書かれていない（予約・入荷未定・日付など）ときの「無在庫に使わない」印（shared/mwcsv.js）。
   ・出荷日数 99 の品は、配送ポリシーを切り替えるのではなく eBay の数量を0にする（出品は終了しない）
   ・出荷日が数字に戻ったら、今までどおり数量1に戻す（日次）
   ・「配送ポリシーが足りません」は 99 の品を見ない。ほかの品も、同じ品は1回だけ（新しく足りなくなった・中身が変わったときだけ）
   ・数量0にした品は、その回だけ「📦 … 数量0にしました」で ItemID と英題を知らせる
   配送ポリシーそのものは変えない（ReviseInventoryStatus で数量だけ）。**eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, post, asJson } from './lib.mjs';
const T=harness('Worker：MW の出荷日数 99 の無在庫は数量0（8.220）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwship99');
const MWCSV=(await import('../shared/mwcsv.js')).default;
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt' });
let sent=[], notes=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    /* 数量を戻す前にカテゴリを読む（GetItem・読むだけ）。ゲーム（139973）＝関税の高い種類ではない。 */
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item>'
      +'<PrimaryCategory><CategoryID>139973</CategoryID></PrimaryCategory><SKU>W-X</SKU><Quantity>0</Quantity>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus><CurrentPrice currencyID="USD">80</CurrentPrice></SellingStatus></Item></GetItemResponse>',{status:200});
    sent.push({ call, body:String(o.body||'') });
    return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack></ReviseInventoryStatusResponse>',{status:200});
  }
  if(/discord/.test(url)){ notes.push(JSON.parse(String(o.body||'{}')).content||''); return new Response(null,{status:204}); }
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  return new Response('{}',{status:200});
};
const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176,
  csvShipProfile:'W1000', csvShipProfileRe:'W2000', csvShipProfileMw:'W2000', csvShipDaysMw:3, csvShipProfileMw2:'W2000-MW', csvShipDaysMw2:6 };
await asJson(await worker.fetch(post('/settings',{ at:new Date(Date.now()+5000).toISOString(), settings:ST }),env));

console.log('=== ① 99 は「無在庫に使わない」印（予約・入荷未定・日付など）===');
{
  const t=(x)=>MWCSV.shipDays(x);
  ok(t('予約受付中')===99&&t('入荷未定')===99&&t('12月下旬入荷予定')===99&&t('0716 出荷')===99&&t('')===99,'★★★予約・入荷未定・入荷予定・日付だけ・空欄は 99');
  ok(t('即日出荷')===0&&t('2~3営業日')===3&&t('翌営業日')===1,'数字で書かれた出荷日は営業日数（今までどおり）');
  ok(MWCSV.shipKind('予約受付中')==='予約'&&MWCSV.shipKind('入荷未定')==='入荷未定'&&MWCSV.shipKind('1月入荷予定')==='入荷待ち'
     &&MWCSV.shipKind('0716 出荷')==='日付'&&MWCSV.shipKind('')==='空欄','★★99 の種類（知らせと記録に添える）');
}

/* 9件（報告と同じ数）＋ふつうの品。 */
const J99=['4988601012218','4996802260581','4984995905563','4988601012232','4595120538343','4938833024893','4995506003944','4573685185424','4961818039032'];
const JOK='4902370554922', JSLOW='4902370554923';
const TXT=['予約受付中','入荷未定','予約受付中','入荷未定','12月下旬入荷予定','予約受付中','入荷未定','予約受付中','入荷未定'];
const mwRow=(jan,txt)=>({ jan, sha:'M200', idx:0, kishu:'NS', name:jan+'の商品', list_price:5000, release:'2025/01/01', cond:'新品',
  wholesale:3000, stock:5, note:'', ship_text:txt, ship_days:MWCSV.shipDays(txt) });
let n=0;
const itPut=async(jan,qty,prof)=>env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,ebay_ship_profile,weight_g,dropship,updated_at)
  VALUES (?1,'new','ebay',?2,?3,?4,?5,80,?6,150,1,'x')`).bind('B0MW99'+String(++n).padStart(4,'0'),'Test Game '+jan.slice(-4)+' Japan','W-'+jan,'2569'+jan.slice(-8),qty,prof).run();
for(const j of J99)await itPut(j,1,'W2000-MW');
await itPut(JOK,1,'W2000');         // 即日 → 足りている
await itPut(JSLOW,1,'W2000');       // 3営業日＋2＝5日 > W2000 の3日 → 足りない（99 ではない）
const rows=J99.map((j,k)=>mwRow(j,TXT[k])).concat([mwRow(JOK,'即日出荷'),mwRow(JSLOW,'2~3営業日')]);
const imp=async()=>{ notes=[]; sent=[]; return (await asJson(await worker.fetch(post('/mw/stock',{ at:new Date().toISOString(), part:1, parts:1, rows }),env))).body; };

console.log('=== ② 取り込み：99 の9件は数量0・配送ポリシーの知らせには出ない ===');
{
  const r=await imp();
  const q=await env.DB.prepare(`SELECT ebay_sku AS sku, ebay_qty AS qty, ebay_ship_profile AS prof, ebay_item_id AS id FROM items ORDER BY ebay_sku`).all();
  const by={}; for(const x of q.results||[])by[x.sku]=x;
  console.log('   '+JSON.stringify({ zeroed:r.zeroed, guard:r.zero_guard, over:r.ship_over, fresh:r.ship_fresh, sent:sent.map((x)=>x.call) }));
  ok(r.zeroed===9&&J99.every((j)=>by['W-'+j].qty===0),'★★★出荷日数 99 の9件は eBay の数量を0にした');
  ok(by['W-'+JOK].qty===1&&by['W-'+JSLOW].qty===1,'★★ふつうの出荷日の品は数量を変えない');
  const body=sent.map((x)=>x.body).join('\n');
  ok(sent.length>0&&sent.every((x)=>x.call==='ReviseInventoryStatus')&&J99.every((j)=>body.indexOf('<ItemID>2569'+j.slice(-8)+'</ItemID>')>=0)
     &&(body.match(/<Quantity>0<\/Quantity>/g)||[]).length===9,'★★★eBay へは数量0だけ（ReviseInventoryStatus・出品は終了しない）');
  ok(!/ShippingProfile|SellerProfiles|ReviseItem|EndItem|EndFixedPrice/.test(body)&&J99.every((j)=>by['W-'+j].prof==='W2000-MW'),'★★★配送ポリシーは変えない');
  const ship=notes.filter((x)=>/配送ポリシーが足りません/.test(x)).join('\n');
  ok(r.ship_over===1&&!J99.some((j)=>ship.indexOf(j)>=0),'★★★99 の品は「配送ポリシーが足りません」に出ない');
  ok(/W-4902370554923/.test(ship)&&/新しく 1件/.test(ship),'ふつうの品で足りないものは今までどおり知らせる');
  const z=notes.filter((x)=>/📦 MW の出荷日が予約・入荷未定などの品を数量0にしました（9件/.test(x)).join('\n');
  ok(z&&J99.every((j)=>z.indexOf('W-'+j)>=0&&z.indexOf('ItemID 2569'+j.slice(-8))>=0)&&/Test Game 2218 Japan/.test(z),'★★★数量0にした品の ItemID と英題を知らせる');
  ok(/「予約」/.test(z)&&/「入荷未定」/.test(z)&&/配送ポリシーは変えていません/.test(z),'★★理由（予約・入荷未定）を添える');
  const lg=await env.DB.prepare(`SELECT jan, act, why_kind, src FROM mw_drop_log ORDER BY id`).all().catch(()=>({ results:[] }));
  const L=(lg.results||[]).filter((x)=>x.why_kind==='ship99');
  ok(L.length===0||L.length===9,'記録（mw_drop_log がある版）は why_kind=ship99');
}

console.log('=== ③ 次の取り込み：同じ品は知らせない（1回だけ）===');
{
  const r=await imp();
  ok(r.zeroed===0&&sent.length===0,'★★もう数量0の品には何も送らない');
  ok(!notes.some((x)=>/配送ポリシーが足りません/.test(x)),'★★★同じ品（W-…4923）の「足りません」は2回目は出さない');
  ok(!notes.some((x)=>/📦 MW の出荷日/.test(x)),'★★「数量0にしました」も2回目は出さない');
  ok(r.ship_over===1&&r.ship_fresh===0,'数えはする（足りない1件・新しく0件）');
  /* 足りない日数が変わったら（3営業日 → 4営業日）もう一度知らせる。 */
  rows[rows.length-1]=mwRow(JSLOW,'4営業日');
  await imp();
  ok(notes.some((x)=>/配送ポリシーが足りません（新しく 1件/.test(x)&&/W-4902370554923/.test(x)),'★★中身が変わった（必要な日数が変わった）ときはまた知らせる');
  /* 直ったら控えから外し、また足りなくなったら知らせる。 */
  rows[rows.length-1]=mwRow(JSLOW,'即日出荷'); await imp();
  const w=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_SHIP_WARNED_KEY).first()||{v:'{}'}).v||'{}');
  ok(!w['W-'+JSLOW],'直った品は控えから外す');
  rows[rows.length-1]=mwRow(JSLOW,'2~3営業日'); await imp();
  ok(notes.some((x)=>/配送ポリシーが足りません（新しく 1件/.test(x)),'★また足りなくなったら知らせる');
}

console.log('=== ④ 出荷日が数字に戻ったら、日次で数量1に戻す ===');
{
  /* 1件だけ 2営業日に戻す。ほかは 99 のまま。 */
  const k=J99.indexOf('4988601012218');
  rows[k]=mwRow(J99[k],'1~2営業日');
  await imp();
  /* 相場・Amazon（数量1に戻すときの判定に使う）。 */
  await env.DB.prepare(`INSERT INTO mw_market (jan,n,n_new,low,low_any,checked_at,created_at) VALUES (?1,3,3,200,200,'x','x')`).bind(J99[k]).run();
  const plan=W.mwDropPlan(W.pricingS(ST,160),{ ebay_qty:0, ebay_price:80, weight_g:150, prefix:'mwgame' },
    { jan:J99[k], wholesale:3000, stock:5, ship_days:99, ship_text:'予約受付中', gone_at:null },null,1.15,null,{});
  ok(plan.act===''&&plan.kind==='ship99'&&/数量1に戻しません/.test(plan.why),'★★★99 のあいだは数量0のまま（戻さない）');
  const p1=W.mwDropPlan(W.pricingS(ST,160),{ ebay_qty:1, ebay_price:80, weight_g:150, prefix:'mwgame' },
    { jan:J99[k], wholesale:3000, stock:5, ship_days:99, ship_text:'入荷未定', gone_at:null },null,1.15,null,{});
  ok(p1.act==='zero'&&p1.kind==='ship99'&&/「入荷未定」/.test(p1.why),'★★数量1以上で 99 なら数量0（理由に種類）');
  const noTxt=W.mwDropPlan(W.pricingS(ST,160),{ ebay_qty:1, ebay_price:80, weight_g:150, prefix:'mwgame' },
    { jan:J99[k], wholesale:3000, stock:5, gone_at:null },null,1.15,null,{});
  ok(noTxt.kind!=='ship99','出荷日数が分からない（列が無い）行は見ない');
  notes=[]; sent=[];
  const d=await W.jobMwDrop(env,{ approve:true, src:'daily' });
  console.log('   '+JSON.stringify({ relist:d.relist, restock:d.restock, zero:d.zero, rows:(d.rows||[]).map((x)=>x.jan.slice(-4)+':'+x.act+':'+x.kind) }));
  const back=(d.rows||[]).filter((x)=>x.jan===J99[k]&&(x.act==='relist'||x.act==='restock'))[0];
  ok(!!back,'★★★出荷日が数字に戻った品は日次で数量1に戻す（今までどおり）');
  ok(!(d.rows||[]).some((x)=>J99.indexOf(x.jan)>=0&&x.jan!==J99[k]&&x.act!=='zero'),'★★まだ 99 の品は戻さない');
  const lg=await env.DB.prepare(`SELECT 1 AS x FROM sqlite_master WHERE name='mw_drop_log'`).first();
  if(lg)ok(back.kind==='ship99'&&/MW の出荷日が数字に戻った（2営業日/.test(back.why),'★★戻す理由は「MW の出荷日が数字に戻った」');
  ok(W.mwBackWhy('ship99',5,'',2)==='MW の出荷日が数字に戻った（2営業日・在庫 5点）','戻すときの文言');
}
console.log('=== ⑤ mw zero：CSV が変わらず取り込みが走らなくても、数量0にするだけを今すぐ ===');
{
  /* 取り込みを通さずに、出品中の 99 の品を数量1に戻しておく（本番で 304 のため取り込みが走らなかったのと同じ状態）。 */
  const J='4961818039032';
  await env.DB.prepare(`UPDATE items SET ebay_qty=1 WHERE ebay_sku=?1`).bind('W-'+J).run();
  notes=[]; sent=[];
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','mw zero','x')`).run();
  await W.jobCatFindKick(env);
  const q=await env.DB.prepare(`SELECT ebay_qty AS qty, ebay_ship_profile AS prof FROM items WHERE ebay_sku=?1`).bind('W-'+J).first();
  const v=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.MW_ZERO_LAST).first()).v);
  console.log('   '+JSON.stringify({ ok:v.ok, zero:v.zero, ship99:v.ship99.map((x)=>x.jan.slice(-4)), sent:sent.map((x)=>x.call) }));
  ok(v.ok&&q.qty===0&&v.ship99.some((x)=>x.jan===J&&x.item_id==='2569'+J.slice(-8)&&/Test Game 9032/.test(x.title)),'★★★「mw zero」で 99 の品を数量0にした（ItemID と英題を控える）');
  const body=sent.map((x)=>x.body).join('\n');
  ok(sent.every((x)=>x.call==='ReviseInventoryStatus')&&!/ShippingProfile|SellerProfiles|EndItem|StartPrice/.test(body)&&q.prof==='W2000-MW','★★★数量だけ（配送ポリシー・売値は変えない・出品は終了しない）');
  const { mwZeroReport }=await import('../proxy-sync/mwship-diag.mjs');
  const r=mwZeroReport(v), log=r.lines.join('\n'), dis=r.discord.join('\n');
  ok(/…9032/.test(log)&&log.indexOf('Test Game')<0&&log.indexOf('2569'+J.slice(-8))<0&&dis.indexOf('Test Game 9032')>=0&&dis.indexOf('2569'+J.slice(-8))>=0,'★★ログは下4桁だけ・英題と ItemID は社内の Discord にだけ');
  const { catFindKickSql }=await import('../proxy-sync/d1-diag.mjs');
  ok(/'mw zero'/.test(catFindKickSql('mw zero','2026-12-13T00:00:00Z'))&&catFindKickSql('mw zero show','2026-12-13T00:00:00Z')==='','mw zero は pj-sync に頼む・mw zero show は読むだけ');
}
T.done();
