/* Worker：⚙「相場を見ずに出す」（mwNoGate・既定オン）の段取り D（8.195・カジの決定 2026-12-08）

   eBay の安い出品には海賊版も多く、MW の日本国内正規品は多少高くても売れるので、相場の上限（115%）で止めない。
   ・卸値・Amazon の値段が上がったら、相場に関係なく売値を上げる（相場を理由に数量0にしない）
   ・欠品から戻ったら、相場に関係なく戻す（今の売値で利益が出ればそのまま・出なければ目標利益の売値で数量1）
   ・MW の欠品・在庫0・関税の高い種類の決まりで数量0にするのは今までどおり
   ・⚙を切にすれば今までどおり（115%で止める）
   **eBay には本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
const T=harness('Worker：相場を見ずに出す（8.195）');
const ok=T.ok;
const { T:W }=await loadWorker('mwnogate');
const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
let sent=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item>'
      +'<PrimaryCategory><CategoryID>139973</CategoryID></PrimaryCategory><SKU>W-X</SKU><Quantity>1</Quantity>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus><CurrentPrice currencyID="USD">10</CurrentPrice></SellingStatus></Item></GetItemResponse>',{status:200});
    sent.push({ call, body:String(o.body||'') });
    return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack></ReviseInventoryStatusResponse>',{status:200});
  }
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  return new Response('{}',{status:200});
};
const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176,
  /* 8.225 原産国で関税を分けるのは tests/dutyorigin.mjs で見る（ここは相場の判定だけ）。 */
  dutyOrigin:'off' };
const setSt=async(extra)=>{ await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},ST,extra||{}) })).run(); };
await setSt();                                    // mwNoGate は入れない＝既定（オン）
const S=W.pricingS(ST,160); S.mwShipFee=176;
const PR=(await import('file:///home/user/pj_price/shared/pricing.js')).default;
const P=PR.priceFor(S,10076,150,0);               // 卸値 9000 → 仕入れ ¥10,076 の目標・下限
const g=PR.model(S,{ cost:10076, weight:150, flat:0 }); const G=g.zoneShipCharge(g.basisZone);
const LOW=Math.round(((P.floor*0.7+G)/1.15)*100)/100;          // 相場は安い（目標利益の売値は相場の115%を大きく超える）
console.log('   目標 $'+P.price.toFixed(2)+'・下限 $'+P.floor.toFixed(2)+'・相場 $'+LOW);
const mw={ jan:'4589584957130', wholesale:9000, stock:3, ship_days:0, gone_at:null };
const mk={ low:LOW, low_any:LOW, n:3 };
const row=(q,price)=>({ asin:'B0NOGATE01', cond:'new', prefix:'mwhobby', ebay_item_id:'1', ebay_sku:'W-4589584957130', ebay_qty:q, ebay_price:price, weight_g:150 });

console.log('=== ① 判定：入（既定）と切 ===');
{
  const upOn=W.mwDropPlan(S,row(1,P.floor-5),mw,mk,1.15,null,{});
  const upOff=W.mwDropPlan(S,row(1,P.floor-5),mw,mk,1.15,null,{ mwNoGate:false });
  console.log('   出品中・下限割れ：入 '+upOn.act+' $'+upOn.to+'／切 '+upOff.act);
  ok(upOn.act==='up'&&Math.abs(upOn.to-P.price)<0.01&&upOn.no_gate===true&&upOn.cap===0,'★★★入（既定）：卸値が上がったら相場に関係なく目標利益の売値に上げる（数量0にしない）');
  ok(upOff.act==='zero'&&/115%/.test(upOff.why),'切：今までどおり相場の115%を超えるので数量0');
  const rsOn=W.mwDropPlan(S,row(0,P.floor-5),mw,mk,1.15,null,{});
  const rsOff=W.mwDropPlan(S,row(0,P.floor-5),mw,mk,1.15,null,{ mwNoGate:false });
  ok(rsOn.act==='restock'&&Math.abs(rsOn.to-P.price)<0.01&&rsOn.qty===1,'★★★入：欠品から戻ったら相場に関係なく目標利益の売値で数量1');
  ok(rsOff.act===''&&/戻せません/.test(rsOff.why),'切：今までどおり「戻せません（相場の115%を超える）」');
  const rl=W.mwDropPlan(S,row(0,P.price+3),mw,mk,1.15,null,{});
  ok(rl.act==='relist'&&rl.qty===1,'入：今の売値で利益が出るなら売値はそのまま数量1（相場より高くても）');
  const keep=W.mwDropPlan(S,row(1,P.price+50),mw,mk,1.15,null,{});
  ok(keep.act==='','入：相場に合わせて売値を下げることはしない');
  const gone=W.mwDropPlan(S,row(1,P.price),Object.assign({},mw,{ gone_at:'2026-12-07T00:00:00Z' }),mk,1.15,null,{});
  const st0=W.mwDropPlan(S,row(1,P.price),Object.assign({},mw,{ stock:0 }),mk,1.15,null,{});
  ok(gone.act==='zero'&&st0.act==='zero','★入でも MW の欠品・在庫0は今までどおり数量0');
  const rule={ cat:'261055', policy:'W2000-MW-POUCH', ship:30, rate:0.9 };
  const dn=W.mwDropPlan(S,row(1,P.price),mw,mk,1.15,null,{},{ rule, prof:'W2000-MW-POUCH' });
  ok(dn.act===''||dn.act==='zero'||dn.act==='up','関税の高い種類の決まりは今までどおりの道（相場の上限だけ外す）');
  const opt=W.mwDropPlan(S,row(1,P.floor-5),mw,mk,1.15,null,{ mwNoGate:false },null,{ noGate:true });
  ok(opt.act==='up','opt.noGate で入・切を見比べられる（診断用）');
}

console.log('=== ② 日次（実行）：⚙ 既定（入）なら相場で止めない ===');
{
  const NOW=Math.round((P.floor-5)*100)/100;
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,pick,seen_at,created_at)
    VALUES ('4589584957130','M200',0,'NS','x',5000,'2025/01/01','新品',9000,3,'','即日出荷',0,'h',1,'x','x')`).run();
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,pick,seen_at,created_at)
    VALUES ('4573102640727','M200',0,'NS','y',5000,'2025/01/01','新品',9000,3,'','即日出荷',0,'h',1,'x','x')`).run();
  for(const j of ['4589584957130','4573102640727'])
    await env.DB.prepare(`INSERT INTO mw_market (jan,n,n_new,low,low_any,checked_at,created_at) VALUES (?1,3,3,?2,?2,'x','x')`).bind(j,LOW).run();
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,dropship,updated_at)
    VALUES ('B0NOGATE01','new','ebay','T1','18101','W-4589584957130',1,?1,150,1,'x')`).bind(NOW).run();
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,dropship,updated_at)
    VALUES ('B0NOGATE02','new','ebay','T2','18102','W-4573102640727',0,?1,150,1,'x')`).bind(NOW).run();
  sent=[];
  const r=await W.jobMwDrop(env,{ approve:true, src:'daily' });
  console.log('   '+JSON.stringify({ no_gate:r.no_gate, zero:r.zero, up:r.up, restock:r.restock, relist:r.relist, rows:(r.rows||[]).map((x)=>x.jan.slice(-4)+':'+x.act) }));
  ok(r.no_gate===true&&r.zero===0,'★★★日次：⚙が無い（既定オン）なら相場を理由に数量0にしない');
  ok(r.up===1&&r.restock===1,'★★値上げ1件・目標利益の売値で数量1に戻す1件');
  ok(sent.some((x)=>x.body.indexOf('<ItemID>18101</ItemID><StartPrice currencyID="USD">'+P.price.toFixed(2)+'<')>=0),'eBay に送るのは目標利益の売値（作り物の通信）');
  /* 切に戻すと今までどおり。 */
  await setSt({ mwNoGate:false });
  await env.DB.prepare(`UPDATE items SET ebay_qty=1, ebay_price=?1 WHERE ebay_item_id='18101'`).bind(NOW).run();
  await env.DB.prepare(`UPDATE items SET ebay_qty=0, ebay_price=?1 WHERE ebay_item_id='18102'`).bind(NOW).run();
  sent=[];
  const r2=await W.jobMwDrop(env,{ src:'hourly' });
  console.log('   切：'+JSON.stringify({ no_gate:r2.no_gate, plan:(r2.plan||[]).map((x)=>String(x.why).slice(0,30)), rows:(r2.rows||[]).map((x)=>x.jan.slice(-4)+':'+x.act) }));
  ok(r2.no_gate===false&&(r2.rows||[]).some((x)=>x.act==='zero'),'★切：今までどおり相場の115%で数量0にする予定');
  await setSt();
}

console.log('=== ③ 診断：115%超だけが理由で数量0の品を数える ===');
{
  const D=await import('../proxy-sync/mwzero-diag.mjs');
  const rows=[ { ebay_sku:'W-4573102640727', ebay_item_id:'18102', ebay_qty:0, ebay_price:P.floor-5, weight_g:150, prefix:'mwhobby', title:'T2' },
               { ebay_sku:'W-4589584957130', ebay_item_id:'18101', ebay_qty:1, ebay_price:P.floor-5, weight_g:150, prefix:'mwhobby', title:'T1' } ];
  const mwm={ '4573102640727':Object.assign({},mw,{ jan:'4573102640727' }), '4589584957130':mw };
  const res=D.zeroAll(W,S,{},rows,{ mw:mwm, mk:{ '4573102640727':mk, '4589584957130':mk }, amz:{}, ord:{}, mv:{}, log:{}, held:{} },Date.now());
  console.log('   '+JSON.stringify({ gate_only:res.sum.gate_only, restock:res.sum.gate_only_restock, live_up:res.sum.live_up, cls:res.list.map((x)=>x.cls) }));
  ok(res.sum.gate_only===1&&res.sum.gate_only_restock===1,'★★数量0で、115%超だけが理由の品（入なら次の日次で戻す）');
  ok(res.sum.live_up===1,'出品中で、115%の決まりなら数量0・入なら値上げになる品');
  ok(res.list[0].cls==='loss','区分は今までどおり（115%の決まりで「本当に赤字」）');
  const lines=D.zeroLogLines(res,[]).join('\n');
  ok(/115%超だけが理由で数量0の品（⚙「相場を見ずに出す」入なら次の日次で戻す）：1件/.test(lines)&&/…0727/.test(lines),'ログに件数と JAN の下4桁');
}

T.done();
