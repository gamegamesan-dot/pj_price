/* Worker：MW 無在庫の仕入値の取り方（8.236・カジの報告 12/16）

   MW の同じ JAN に掛率違いの行があり（在庫0の安い行と、在庫7の高い行）、安い行で値付けしていた。
   ① 同じ JAN の行は「在庫が1以上の行」の中で一番安い卸値を仕入値にする（pick）。
      在庫のある行がひとつも無ければ在庫0の行が残り、段取り D が「MW の在庫が0」で数量0にする
   ② 取り込みのたびに、仕入値が上がって下限の利益を割った出品を、今の値付けの式の売値に上げる
      （⚙ mwUpOnImport・既定オン。オフなら今までどおり日次）。手で直した出品は触らない
   ③ 数量0の歯止め（3割）は「数量0にする件数」で見る（値上げの件数は入れない） */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：MW 無在庫の仕入値の取り方（8.236）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwcostpick');
let sent=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u);
  if(/identity\/v1\/oauth2\/token/.test(url)) return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const body=String(i.body||''); sent.push(body);
    if(/GetItem/.test(String((i.headers||{})['X-EBAY-API-CALL-NAME']||''))) return new Response('<GetItemResponse><Ack>Failure</Ack></GetItemResponse>',{status:200});
    const ids=[...body.matchAll(/<ItemID>(\d+)<\/ItemID>/g)].map((m)=>m[1]);
    return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack>'
      +ids.map((x)=>'<InventoryStatus><ItemID>'+x+'</ItemID></InventoryStatus>').join('')+'</ReviseInventoryStatusResponse>',{status:200});
  }
  if(/discord/.test(url)) return new Response(null,{status:204});
  throw new Error('外へ出てはいけない: '+url);
};
const mkEnv=async(ui)=>{
  const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_REFRESH_TOKEN:'rt', DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/1/x' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('settings',?1,'x')`)
    .bind(JSON.stringify({ fx:160, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
      baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176 })).run();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
    .bind(JSON.stringify({ at:'x', settings:Object.assign({ mwAmzCost:false }, ui||{}) })).run();
  return env;
};
const J='4528272010344';
const row=(jan,sha,w,stock,ship)=>({ jan, sha, idx:0, kishu:'NS', name:jan+'の商品', list_price:3000, release:'2025/01/01', cond:'新品',
  wholesale:w, stock, note:'', ship_text:ship===0?'即日出荷':'2.3営業日', ship_days:ship });
const put=async(env,at,rows)=>(await asJson(await worker.fetch(new Request('https://x/mw/stock',
  {method:'POST',headers:{'X-PJ-Key':'k','content-type':'application/json'}, body:JSON.stringify({ at, part:1, parts:1, rows })}),env))).body;
const pickOf=async(env,jan)=>(await env.DB.prepare(`SELECT sha, wholesale, stock FROM mw_stock WHERE jan=?1 AND pick=1`).bind(jan).first());
const item=async(env,jan,id,price)=>env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,updated_at)
  VALUES (?1,'new','ebay','t',?2,?3,1,?4,150,'x')`).bind('B0'+jan.slice(-8),id,'W-'+jan,price).run();
const itemOf=async(env,jan)=>(await env.DB.prepare(`SELECT ebay_qty AS q, ebay_price AS p FROM items WHERE ebay_sku=?1`).bind('W-'+jan).first());
/* その卸値での、今の値付けの式の売値（段取り D と同じ関数で出す）。 */
const priceAt=async(env,jan,w)=>{
  const ps=await W.pricingSettings(env); const S0=ps.S; S0.mwShipFee=176;
  /* 段取り D と同じく、原産国（機種 NS）で分けた関税の設定にする。 */
  const S=W.originS(S0,ps.st,null,{ kishu:'NS' });
  const mw={ jan, wholesale:w, stock:7, ship_days:3, name:'x', list_price:3000 };
  return W.mwDropPlan(S,{ ebay_qty:1, ebay_price:1, weight_g:150, ebay_sku:'W-'+jan },mw,null,undefined,null,ps.st,null,{});
};

console.log('=== ① 在庫が1以上の行の中で一番安い卸値 ===');
{
  const env=await mkEnv();
  await put(env,'2026-12-16T00:00:00Z',[row(J,'M200',1443,0,0), row(J,'N010',2521,7,3), row('4900000000017','M200',1000,3,0)]);
  const p=await pickOf(env,J);
  ok(p&&p.sha==='N010'&&p.wholesale===2521&&p.stock===7,'★★★在庫0の安い行（¥1,443）ではなく、在庫7の行（¥2,521）を選ぶ');
  await put(env,'2026-12-16T03:00:00Z',[row(J,'M200',1443,0,0), row(J,'N010',2400,0,3), row(J,'K001',2600,2,0), row('4900000000017','M200',1000,3,0)]);
  const p2=await pickOf(env,J);
  ok(p2&&p2.sha==='K001','★★在庫のある行が変わったら、その中で一番安い行に移る');
  await put(env,'2026-12-16T06:00:00Z',[row(J,'M200',1300,2,0), row(J,'N010',2400,0,3), row(J,'K001',2600,2,0), row('4900000000017','M200',1000,3,0)]);
  ok((await pickOf(env,J)).sha==='M200','★★在庫が戻った安い行があれば、その行（今までどおり安い方）');
}

console.log('\n=== ①の続き 在庫のある行がひとつも無い → 出品中なら数量0 ===');
{
  const env=await mkEnv();
  await put(env,'2026-12-16T00:00:00Z',[row(J,'M200',1443,5,0), row('4900000000017','M200',1000,3,0)]);
  await item(env,J,'960000000001',60);
  sent=[];
  const r=await put(env,'2026-12-16T03:00:00Z',[row(J,'M200',1443,0,0), row(J,'N010',2521,0,3), row('4900000000017','M200',1000,3,0)]);
  const p=await pickOf(env,J);
  ok(p&&!(p.stock>0),'★★在庫のある行が無ければ在庫0の行が残る（仕入れ候補にはならない）');
  ok(r.zeroed===1&&(await itemOf(env,J)).q===0,'★★★出品中なら、その取り込みで eBay の数量を0にする');
}

console.log('\n=== ② 取り込みのたびに、仕入値が上がった出品の売値を直す ===');
{
  const env=await mkEnv();
  const low=await priceAt(env,J,1443), high=await priceAt(env,J,2521);
  console.log('   ¥1,443 の売値 $'+low.p0+'・¥2,521 の売値 $'+high.p0+'（下限 $'+high.f0+'）');
  await put(env,'2026-12-16T00:00:00Z',[row(J,'M200',1443,1,0), row(J,'N010',2521,7,3), row('4900000000017','M200',1000,3,0)]);
  await item(env,J,'960000000002',low.p0);
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,updated_at) VALUES ('B0HELD0001','new','ebay','t','960000000003','W-4900000000017',1,1,150,'x')`).run();
  await env.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES ('960000000003','手','x','x')`).run();
  sent=[];
  const r=await put(env,'2026-12-16T03:00:00Z',[row(J,'M200',1443,0,0), row(J,'N010',2521,7,3), row('4900000000017','M200',1000,3,0)]);
  const it=await itemOf(env,J);
  console.log('   '+JSON.stringify({ zeroed:r.zeroed, upped:r.upped, price:it.p, qty:it.q }));
  ok(r.up_on===true&&r.upped===1&&it.q===1&&Math.abs(it.p-high.p0)<0.005,'★★★安い行が在庫切れ → 今買える ¥2,521 で今の式の売値（$'+high.p0+'）に直す（数量は1のまま）');
  ok(sent.some((b)=>/960000000002/.test(b)&&/StartPrice/.test(b)),'★★eBay に売値を送る');
  ok(!sent.some((b)=>/960000000003/.test(b))&&(await itemOf(env,'4900000000017')).p===1,'★★★手で直した出品は触らない');
  const lg=await env.DB.prepare(`SELECT act, src FROM mw_drop_log WHERE jan=?1 ORDER BY id DESC LIMIT 1`).bind(J).first();
  ok(lg&&lg.act==='up'&&lg.src==='import','★記録（mw_drop_log）は「up・import」');
  sent=[];
  const r2=await put(env,'2026-12-16T06:00:00Z',[row(J,'M200',1443,0,0), row(J,'N010',2521,7,3), row('4900000000017','M200',1000,3,0)]);
  ok(r2.upped===0&&!sent.some((b)=>/960000000002/.test(b)),'★★もう下限を割っていなければ何もしない');
}

console.log('\n=== ② ⚙ オフなら取り込みでは値上げしない ===');
{
  const env=await mkEnv({ mwUpOnImport:false });
  const low=await priceAt(env,J,1443);
  await put(env,'2026-12-16T00:00:00Z',[row(J,'M200',1443,1,0), row(J,'N010',2521,7,3)]);
  await item(env,J,'960000000004',low.p0);
  sent=[];
  const r=await put(env,'2026-12-16T03:00:00Z',[row(J,'M200',1443,0,0), row(J,'N010',2521,7,3)]);
  ok(r.up_on===false&&!r.upped&&(await itemOf(env,J)).p===low.p0&&!sent.some((b)=>/960000000004/.test(b)),'★★オフなら今までどおり（値上げは日次）');
}

console.log('\n=== ③ 数量0の歯止めは「数量0にする件数」で見る ===');
{
  const env=await mkEnv();
  const rows=[], low=await priceAt(env,'4900000000100',1443);
  for(let i=0;i<20;i++){ const j=String(4900000000100+i); rows.push(row(j,'M200',1443,1,0), row(j,'N010',2521,7,3)); }
  await put(env,'2026-12-16T00:00:00Z',rows);
  for(let i=0;i<20;i++) await item(env,String(4900000000100+i),String(970000000000+i),low.p0);
  sent=[];
  const rows2=[]; for(let i=0;i<20;i++){ const j=String(4900000000100+i); rows2.push(row(j,'M200',1443,0,0), row(j,'N010',2521,7,3)); }
  const r=await put(env,'2026-12-16T03:00:00Z',rows2);
  ok(!r.zero_guard&&r.upped===20,'★★★20件の値上げだけなら歯止めに当たらない（数量0は0件）');
}
T.done();
