/* Worker：FBA で売り切れた eBay の出品を、数量0で寝かせず無在庫で続ける（8.256・カジの依頼 12/31）
   ・⚙「FBA で売り切れたとき」（pbSoldOut）… zero＝今までどおり（既定）／drop＝MW と Amazon の安いほうの仕入れ値で数量1のまま続ける
   ・売り切れ → MW 基準／Amazon 基準／MW が1点で Amazon に無い → 数量0／どちらも無い → 数量0 → 買えるようになって1／中古／
     一点物は0のまま／一時的な0では動かない／FBA に在庫が戻ったとき／W- と D- に触らない
   ・売値と数量1は1回の Revise・30%を超えて下がるときは売値を変えない・書く前に GetItem で確かめる・1日60件
   ・追従・在庫補充・「どこで買うか」・読むだけの一覧（so look） */
import { harness, loadWorker, makeEnv, post, get, asJson } from './lib.mjs';
import PRICING from '../shared/pricing.js';
import { catFindKickSql, soLookLines } from '../proxy-sync/d1-diag.mjs';
import { competeArg, competeRunsSql } from '../proxy-sync/compete-diag.mjs';
const T=harness('Worker：FBA で売り切れた出品を無在庫で続ける（8.256）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('soldout');
W.SP_GAP.getItemOffersBatch=1;      // 本物は 0.1回/秒。テストでは待たせない
const env=makeEnv({ STAFF_KEY:'s', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c', DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/1/x' });
const db=env.DB._db;
const NOW=()=>new Date().toISOString(), hAgo=(h)=>new Date(Date.now()-h*3600000).toISOString();

let calls=[], listing={}, failIds={}, notes=[], spLow={}, spBad={}, spN=0, ebayOrders={}, catJ={}, catN=0;
const X=(b)=>new Response(b,{status:200,headers:{'content-type':'text/xml'}});
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/discord/.test(url)){ notes.push(JSON.parse(String(o.body||'{}')).content||''); return new Response(null,{status:204}); }
  if(/identity\/v1\/oauth2\/token|o2\/token/.test(url))return new Response(JSON.stringify({access_token:'t',expires_in:7200}),{status:200});
  if(/sell\/fulfillment\/v1\/order\?/.test(url)){
    const ids=(new URL(url).searchParams.get('orderIds')||'').split(',');
    return new Response(JSON.stringify({ orders:ids.filter((x)=>ebayOrders[x]).map((x)=>ebayOrders[x]), total:1 }),{status:200});
  }
  if(/catalog\/2022-04-01\/items\?/.test(url)){
    catN++; const ids=(new URL(url).searchParams.get('identifiers')||'').split(',');
    return new Response(JSON.stringify({ items:ids.filter((a)=>catJ[a]).map((a)=>({ asin:a, summaries:[{ itemName:catJ[a].n }], identifiers:[{ identifiers:catJ[a].j.map((x)=>({ identifierType:'EAN', identifier:x })) }] })) }),{status:200});
  }
  if(/itemOffers/.test(url)){
    spN++;
    const body=JSON.parse(String(o.body||'{}'));
    return new Response(JSON.stringify({ responses:body.requests.map((q)=>{
      const a=(/\/items\/([A-Z0-9]{10})\/offers/.exec(String(q.uri||''))||[])[1], c=q.ItemCondition==='New'?'new':'used';
      if(spBad[a])return { request:q, status:{ statusCode:429 }, body:{ errors:[] } };
      const v=spLow[a+'|'+c]||[];
      return { request:q, status:{ statusCode:200 }, body:{ payload:{ ASIN:a, ItemCondition:q.ItemCondition, Summary:{ TotalOfferCount:v.length },
        Offers:v.map((x,ix)=>({ SellerId:x.k||('S'+ix), SubCondition:x.c||(c==='new'?'new':'good'), ListingPrice:{ Amount:x.p||x }, Shipping:{ Amount:0 } })) } } };
    })}),{status:200});
  }
  if(/ws\/api\.dll/.test(url)){
    const name=(o.headers||{})['X-EBAY-API-CALL-NAME']||'', body=String(o.body||''), id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1]||'';
    calls.push({ name, body, id });
    const l=listing[id];
    if(name==='GetItem')return X('<GetItemResponse><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID><Quantity>'+l.qty+'</Quantity><PictureDetails><GalleryType>Gallery</GalleryType><PictureURL>https://i.ebayimg.com/a.jpg</PictureURL></PictureDetails>'
      +'<SellerProfiles><SellerShippingProfile><ShippingProfileID>'+(l.prof==='W2000-MW'?'222':'111')+'</ShippingProfileID><ShippingProfileName>'+l.prof+'</ShippingProfileName></SellerShippingProfile></SellerProfiles>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><CurrentPrice currencyID="USD">'+l.price.toFixed(2)+'</CurrentPrice><ListingStatus>'+l.status+'</ListingStatus></SellingStatus></Item></GetItemResponse>');
    const apply=(l1,t)=>{ const q=/<Quantity>(\d+)</.exec(t), p=/<StartPrice[^>]*>([0-9.]+)</.exec(t), s=/<ShippingProfileName>([^<]+)</.exec(t);
      if(q)l1.qty=Number(q[1]); if(p)l1.price=Number(p[1]); if(s)l1.prof=s[1]; };
    if(name==='ReviseInventoryStatus'){
      const good=[], bad=[];
      for(const m of body.matchAll(/<InventoryStatus><ItemID>(\d+)<\/ItemID>([\s\S]*?)<\/InventoryStatus>/g)){
        if(failIds[m[1]]){ bad.push(m[1]); continue; } apply(listing[m[1]],m[2]); good.push(m[1]); }
      return X('<R><Ack>'+(bad.length?'Failure':'Success')+'</Ack>'+good.map((x)=>'<InventoryStatus><ItemID>'+x+'</ItemID></InventoryStatus>').join('')+'</R>');
    }
    if(name==='ReviseFixedPriceItem'){
      if(failIds[id])return X('<R><Ack>Failure</Ack><Errors><ErrorCode>1</ErrorCode><ShortMessage>だめ</ShortMessage></Errors></R>');
      apply(l,body); return X('<R><Ack>Success</Ack></R>');
    }
    throw new Error('想定外の呼び出し: '+name);
  }
  throw new Error('想定外の通信: '+url);
};

let seq=0, atSeq=0;
const setCfg=async(o)=>asJson(await worker.fetch(post('/settings',{ at:new Date(Date.now()+(++atSeq)*1000).toISOString(),
  settings:Object.assign({ pbMode:'on', pbRestock:'confirm', pbSoldOut:'drop', autoRkMode:'auto', autoSkMode:'auto', autoRkDrop:true, autoMdMode:'off', autoRvMode:'off',
    fx:'155', mwShipFee:'176', mwPreDays:'2', baseProfit:'1000', linkRate:'30', targetMode:'auto', saleRate:'15', usTaxRate:'8', fee:'13.6', intlFee:'1.35',
    feeTax:'10', fixed:'0.4', pack:'220', autoAdRate:'6', csvShipProfile:'W1000', csvShipProfileRe:'W2000', csvShipProfileMw:'W2000',
    csvShipProfileMw2:'W2000-MW', csvShipDaysMw2:'6' },o||{}) }),env));
const wipe=async()=>{
  for(const t of ['items','orders','pb_log','pb_runs','sold_out','jan_map','mw_amz','mw_stock','mw_runs','fba_watch','auto_hold','buy_note','rk_log','sk_log','amz_drop','direct_list','mw_same','events','ship_cat','skus'])
    try{ db.exec('DELETE FROM '+t); }catch(e){ /* 無い表 */ }
  calls=[]; listing={}; failIds={}; notes=[]; spLow={}; spBad={}; spN=0; ebayOrders={}; catJ={}; catN=0; db.exec("DELETE FROM sync_state WHERE k='so.jan'");
  db.prepare(`INSERT INTO mw_runs (at,created_at) VALUES (?,?)`).run(hAgo(1),NOW());
  /* 長いほうのポリシーの番号を引くための出品（W-）。 */
  await seed('W4900000000001',{ sku:'W-4900000000001', dropship:1, prof:'W2000-MW', fba_available:null, sale:0 });
};
const asinOf=()=>'B0SO'+String(++seq).padStart(6,'0');
async function seed(asin,x){
  const id=String(400000000000+(++seq));
  const d=Object.assign({ cond:'new', sku:'E-'+asin+'-N', qty:1, price:60, prof:'W1000', mode:'hold', on_hand:0, one_off:0, known:0, dropship:0, sale_on:0, skip:0, bo:0,
    weight:300, fba_available:0, fba_inbound:0, sale:1, cost:null, title:'ゼルダの伝説 '+asin },x||{});
  listing[id]={ qty:d.qty, price:d.price, status:'Active', prof:d.prof };
  db.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,ebay_seen_at,fba_available,fba_inbound,fba_reserved,fba_seen_at,
     on_hand,one_off,one_off_known,dropship,restocking,ebay_sale,mode,pb_skip,pb_fail,ebay_bo,weight_g,ebay_ship_profile,cost_yen,updated_at)
     VALUES (?,?,'ebay',?,?,?,?,?,?,?,?,0,?,?,?,?,?,0,?,?,?,0,?,?,?,?,?)`)
    .run(asin,d.cond,d.title,d.sku,id,d.qty,d.price,NOW(),d.fba_available,d.fba_inbound,NOW(),d.on_hand,d.one_off,d.known,d.dropship,d.sale_on,d.mode,d.skip,d.bo,d.weight,d.prof,d.cost,NOW());
  if(d.sale)db.prepare(`INSERT INTO orders (channel,order_id,line_id,sku,asin,cond,qty,ordered_at,created_at) VALUES ('amazon',?,'1','x',?,?,1,?,?)`).run('o'+id,asin,d.cond,NOW(),NOW());
  if(d.cat||d.cond==='used')db.prepare(`INSERT INTO ship_cat (item_id,cat,at) VALUES (?,?,?)`).run(id,d.cat||'139973',NOW());
  return id;
}
const mw=(asin,jan,wh,stock,o)=>{ const d=Object.assign({ days:2, name:'ゼルダの伝説 '+asin, aname:'ゼルダの伝説 '+asin, note:'', rel:null, cond:'新品', cand:1 },o||{});
  db.prepare(`INSERT INTO jan_map (jan,asin,name,cand_n,at,created_at) VALUES (?,?,?,?,?,?)`).run(jan,asin,d.aname,d.cand,NOW(),NOW());
  db.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,cond,wholesale,stock,ship_days,note,rel_ymd,row_hash,pick,seen_at,created_at) VALUES (?,'社',0,'NS',?,?,?,?,?,?,?,'h',1,?,?)`)
    .run(jan,d.name,d.cond,wh,stock,d.days,d.note,d.rel,NOW(),NOW()); };
const item=(a)=>env.DB.prepare(`SELECT * FROM items WHERE asin=?1`).bind(a).first();
const so=(a)=>env.DB.prepare(`SELECT * FROM sold_out WHERE asin=?1`).bind(a).first();
const drop=(a)=>env.DB.prepare(`SELECT * FROM amz_drop WHERE asin=?1`).bind(a).first();
const pb=async()=>W.jobPhaseB(env,{});
const wr=(id)=>calls.filter((c)=>/^Revise/.test(c.name)&&c.body.indexOf('<ItemID>'+id+'</ItemID>')>=0);
const J=(n)=>'490000000'+String(1000+n);
/* 期待する推奨売値（画面と同じ式）。 */
const want=async(cost,w)=>{ const ps=await W.pricingSettings(env,{notes:[]}); return PRICING.priceFor(Object.assign({},ps.S),cost,w,0).price; };

console.log('=== ⚙ の既定は zero（今までどおり数量0）===');
{
  await wipe(); await setCfg({ pbSoldOut:undefined });
  ok((await W.pbSettings(env)).soldOut==='zero','★★★⚙の既定は「数量0にする」');
  const a=asinOf(), id=await seed(a,{}); mw(a,J(1),3000,10); spLow[a+'|new']=[5000,5000];
  await pb();
  const r=await item(a);
  ok(listing[id].qty===0&&listing[id].price===60&&r.ebay_qty===0&&!r.restocking&&!(await so(a))&&!(await drop(a)),'★★★zero：今までどおり数量0だけ（売値は変えない・新しい表にも書かない）');
  ok(spN===0,'★zero：Amazon に余計に聞かない');
  await pb();
  ok(listing[id].qty===0&&!(await so(a)),'★★★zero のあいだは、数量0の行を数量1に戻さない');
}
console.log('\n=== 売り切れ → MW 基準 ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ bo:1 }); mw(a,J(2),3000,10); spLow[a+'|new']=[5000,5000];
  await pb();
  const r=await item(a), s=await so(a), w=wr(id), p=await want(3000*1.1+176,300);
  console.log('   $60 → $'+listing[id].price+'・'+JSON.stringify({ src:s&&s.src, cost:s&&s.cost, mw:s&&s.mw_cost, amz:s&&s.amz_cost, prof:s&&s.prof, prof0:s&&s.prof0 }));
  ok(s&&s.state==='on'&&s.src==='mw'&&s.cost===3476&&s.amz_cost===5000,'★★★安いほうの MW（卸値×1.1＋送料＝¥3,476）を仕入れ値にする');
  ok(listing[id].qty===1&&Math.abs(listing[id].price-p)<0.011&&Math.abs(r.ebay_price-p)<0.011,'★★★売値はその仕入れ値での推奨売値・数量は1のまま');
  ok(w.length===1&&w[0].name==='ReviseFixedPriceItem'&&/<Quantity>1</.test(w[0].body)&&/<StartPrice/.test(w[0].body),'★★★売値と数量1を1回の Revise で送る（先に数量0にしない）');
  ok(/MinimumBestOfferPrice/.test(w[0].body),'★★ベストオファーの自動拒否額も同じ回で直す');
  ok(/<ShippingProfileID>222<\/ShippingProfileID><ShippingProfileName>W2000-MW</.test(w[0].body)&&r.ebay_ship_profile==='W2000-MW'&&s.prof0==='W1000','★★配送ポリシーは W- と同じ決まり（短いほうの日数が未設定 → 長いほう）・元のポリシーを控える');
  ok(r.restocking===1&&r.restock_price===r.ebay_price&&!!(await drop(a)),'★★無在庫の印（restocking・amz_drop）が付く');
  ok(!/ItemRevise.*Title|<Title>|PictureDetails|EndItem/.test(calls.map((c)=>c.body).join('')),'★題名・写真・終了には触らない');
  ok(notes.some((n)=>n.indexOf(id)>=0&&/MW 基準/.test(n)),'★社内の Discord に出す');
}
console.log('\n=== 売り切れ → Amazon 基準（上がる場合も）===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ price:40 }); mw(a,J(3),6000,10); spLow[a+'|new']=[5000,5000];
  const b=asinOf(), idb=await seed(b,{ price:60 }); spLow[b+'|new']=[5000,5000];
  await pb();
  const p=await want(5000,300);
  ok((await so(a)).src==='amz'&&(await so(a)).cost===5000&&Math.abs(listing[id].price-p)<0.011&&listing[id].price>40&&listing[id].qty===1,'★★★Amazon が安ければ Amazon 基準（売値は上がる：$40 → $'+listing[id].price+'）');
  ok((await so(b)).src==='amz'&&listing[idb].qty===1,'★★JAN が分からない品（MW に無い品）は Amazon だけで決める');
}
console.log('\n=== MW を使ってよい条件 ===');
{
  await wipe(); await setCfg({});
  const c1=asinOf(), i1=await seed(c1,{}); mw(c1,J(10),3000,1);                                  // 1点・Amazon に無い
  const c2=asinOf(), i2=await seed(c2,{}); mw(c2,J(11),3000,1); spLow[c2+'|new']=[5000,5000];     // 1点・Amazon に新品あり
  const c3=asinOf(), i3=await seed(c3,{}); mw(c3,J(12),3000,9,{ days:5 });                        // 出荷5日
  const c4=asinOf(), i4=await seed(c4,{}); mw(c4,J(13),3000,9,{ rel:'2099-01-01' });              // 予約品
  const c5=asinOf(), i5=await seed(c5,{}); mw(c5,J(14),3000,9,{ name:'マリオカート ワールド' });    // 商品違い
  const c6=asinOf(), i6=await seed(c6,{}); mw(c6,J(15),3000,9,{ note:'外箱不良' });
  const c7=asinOf(), i7=await seed(c7,{}); mw(c7,J(16),3000,9,{ cand:3 });
  const c8=asinOf(), i8=await seed(c8,{});                                                        // どちらも無い
  const c9=asinOf(), i9=await seed(c9,{}); mw(c9,J(17),3000,2);                                   // 2点
  await pb();
  const q=(i)=>listing[i].qty, why=async(a)=>String((await so(a)).why);
  console.log('   '+(await Promise.all([c1,c3,c4,c5,c6,c7,c8].map(why))).join('\n   '));
  ok(q(i1)===0&&/在庫1点/.test(await why(c1)),'★★★MW が1点で Amazon に無い → 数量0');
  ok(q(i2)===1&&(await so(c2)).src==='mw','★★MW が1点でも Amazon に新品があれば MW 基準');
  ok(q(i3)===0&&/営業日/.test(await why(c3)),'★★出荷が4営業日より長い行は使わない');
  ok(q(i4)===0&&/予約品/.test(await why(c4)),'★★予約品は使わない');
  ok(q(i5)===0&&/商品違い/.test(await why(c5)),'★★商品違いの疑いは使わない');
  ok(q(i6)===0&&q(i7)===0&&/備考/.test(await why(c6))&&/未選択/.test(await why(c7)),'★備考に注意の言葉・JAN の候補が未選択の行も使わない');
  ok(q(i8)===0&&/JAN/.test(await why(c8))&&/出品なし/.test(await why(c8)),'★★★どちらも無い → 数量0（理由を残す）');
  ok(q(i9)===1,'★★MW が2点あれば使う');
  /* jan_map に無く、MW の商品情報（mw_amz）だけが ASIN を持っている品。 */
  const x1=asinOf(), ix1=await seed(x1,{}), x2=asinOf(), ix2=await seed(x2,{});
  mw(x1,J(18),3000,44); mw(x2,J(19),3000,44);
  db.prepare(`DELETE FROM jan_map WHERE jan=?`).run(J(18)); db.prepare(`UPDATE jan_map SET asin='B0OTHER001' WHERE jan=?`).run(J(19));
  for(const [a,j] of [[x1,J(18)],[x2,J(19)]])db.prepare(`INSERT INTO mw_amz (jan,asin,name,price,created_at) VALUES (?,?,?,5000,?)`).run(j,a,'ゼルダの伝説 '+a,NOW());
  await pb();
  ok(q(ix1)===1&&(await so(x1)).src==='mw','★★★JAN が jan_map に無くても、MW の商品情報（mw_amz）の対応で MW の在庫44点を見つける');
  ok(q(ix2)===0,'★★別の ASIN につながっている JAN は使わない');
  const r1=await item(c1);
  ok(!r1.restocking&&!(await drop(c1))&&listing[i1].price===60&&(await so(c1)).state==='wait','★数量0の行には無在庫の印を付けない・売値は変えない・待ちとして控える');
}
console.log('\n=== どちらも無い → 数量0 → 買えるようになって数量1 ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{});
  await pb();
  ok(listing[id].qty===0&&(await so(a)).state==='wait','★★買える先が無いので数量0・待ち');
  const n0=spN; calls=[];
  await pb();
  ok(listing[id].qty===0&&!wr(id).length,'★まだ買えなければ何もしない（eBay に書かない）');
  ok(spN===n0,'★取ったばかりの値段は取り直さない（3時間ごと）');
  /* MW に入荷した。 */
  mw(a,J(20),3000,44); calls=[];
  await pb();
  const p=await want(3476,300), w=wr(id), s=await so(a);
  ok(listing[id].qty===1&&Math.abs(listing[id].price-p)<0.011&&w.length===1&&s.state==='on'&&s.src==='mw','★★★MW に入荷したら、同じ計算の売値で数量1に戻す（1回の Revise）');
  ok(calls.filter((c)=>c.name==='GetItem'&&c.id===id).length>=1,'★★書く前に GetItem で確かめる');
  /* 最安値の取り直しの対象（待っている行も）。 */
  const b=asinOf(); await seed(b,{}); await pb();
  const hot=(await env.DB.prepare(`SELECT asin FROM items WHERE ${W.pricingHotWhere()}`).all()).results.map((x)=>x.asin);
  ok(hot.indexOf(b)>=0&&(await item(b)).ebay_qty===0,'★★待っている数量0の行も、最安値の取り直しの対象に入る');
}
console.log('\n=== 値段が古い・答えが返らない ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{}); spBad[a]=1;
  db.prepare(`UPDATE items SET amazon_lowest=5000, amazon_offers=2, amazon_lowest_at=? WHERE asin=?`).run(hAgo(30),a);
  const b=asinOf(), idb=await seed(b,{}); spBad[b]=1;
  db.prepare(`UPDATE items SET amazon_lowest=5000, amazon_offers=2, amazon_offers_json='[{"p":5000,"c":"new"},{"p":5000,"c":"new"}]', amazon_lowest_at=? WHERE asin=?`).run(hAgo(5),b);
  const c=asinOf(), idc=await seed(c,{});                       // 前の値は新しいが、いま見たら出品なし
  db.prepare(`UPDATE items SET amazon_lowest=5000, amazon_offers=2, amazon_lowest_at=? WHERE asin=?`).run(hAgo(5),c);
  await pb();
  ok(listing[id].qty===0&&/24時間より古い/.test((await so(a)).why),'★★★値段が24時間より古い → 数量0');
  ok(listing[idb].qty===1&&(await so(b)).cost===5000,'★★取り直しの答えが返らなくても、24時間以内の値段があればそれで続ける');
  ok(listing[idc].qty===0&&/出品なし/.test((await so(c)).why),'★★★いま見て出品が無ければ、前の値段で続けない');
}
console.log('\n=== 中古：Amazon の中古最安値（「可」を除く）===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ cond:'used', known:1, sku:'E-'+a+'-U' }); mw(a,J(30),1000,50);
  spLow[a+'|used']=[{p:2000,c:'acceptable'},{p:4000,c:'good'},{p:4000,c:'good'}];
  const b=asinOf(), idb=await seed(b,{ cond:'used', known:0, sku:'E-'+b+'-U' }); spLow[b+'|used']=[4000,4000];
  const c=asinOf(), idc=await seed(c,{ cond:'used', known:1, sku:'E-'+c+'-U' });
  await pb();
  ok(listing[id].qty===1&&(await so(a)).src==='amz'&&(await so(a)).cost===4000,'★★★中古は Amazon の中古最安値（「可」の ¥2,000 は使わない・MW の新品も使わない）');
  ok(listing[idb].qty===0&&!(await so(b)),'★★中古で一点物か未確認の行は数量0のまま（待ちにもしない）');
  ok(listing[idc].qty===0&&(await so(c)).state==='wait','★中古で Amazon に無ければ数量0');
}
console.log('\n=== 対象外（今までどおり数量0・触らない）===');
{
  await wipe(); await setCfg({});
  const L={};
  for(const [k,x] of Object.entries({ one:{ one_off:1, known:1 }, end:{ mode:'end' }, zero:{ mode:'zero' } })){ const a=asinOf(); L[k]=[a,await seed(a,x)]; mw(a,J(40+Object.keys(L).length),3000,10); }
  const N={};
  for(const [k,x] of Object.entries({ w:{ sku:'W-4900000000500', dropship:1 }, d:{ sku:'D-B0SOXXXXXX-N-2612311200', on_hand:1 }, hand:{ on_hand:1 }, cart:{ cond:'cart', sku:'E-X-C' },
    sale:{ sale_on:1 }, skip:{ skip:1 }, inb:{ fba_inbound:3 }, nosale:{ sale:0 } })){ const a=asinOf(); N[k]=[a,await seed(a,x)]; mw(a,J(50+Object.keys(N).length),3000,10); }
  const h=asinOf(), idh=await seed(h,{}); mw(h,J(60),3000,10);
  db.prepare(`INSERT INTO auto_hold (item_id,created_at) VALUES (?,?)`).run(idh,NOW());
  await pb(); await pb();
  for(const k of Object.keys(L))ok(listing[L[k][1]].qty===0&&listing[L[k][1]].price===60&&!(await so(L[k][0])),'★★★'+({ one:'一点物', end:'在庫0時「終了」', zero:'在庫0時「0のまま」' })[k]+'は数量0のまま（無在庫で続けない）');
  for(const k of Object.keys(N))ok(listing[N[k][1]].qty===1&&listing[N[k][1]].price===60&&!wr(N[k][1]).length&&!(await so(N[k][0])),
    '★★★触らない：'+({ w:'W-（MW 無在庫）', d:'D-（スマホで出品）', hand:'手元在庫の印', cart:'-C', sale:'eBay のセール中', skip:'今回は動かさない', inb:'納品待ち', nosale:'売れた記録の無い0（一時的な0・24時間待つ）' })[k]);
  ok(!wr(idh).some((c)=>c.name==='ReviseFixedPriceItem')&&!(await so(h)),'★★手で直した出品（auto_hold）は無在庫に切り替えない');
  /* 数量0の W-・一点物なども戻さない。 */
  const z=asinOf(), idz=await seed(z,{ qty:0, sku:'W-4900000000600', dropship:1 }), z2=asinOf(), idz2=await seed(z2,{ qty:0, one_off:1, known:1 }), z3=asinOf(), idz3=await seed(z3,{ qty:0, sku:'D-'+z3+'-N-2612311200', on_hand:1 });
  for(const x of [z,z2,z3])spLow[x+'|new']=[5000,5000];
  await pb();
  ok([idz,idz2,idz3].every((x)=>listing[x].qty===0&&!wr(x).length),'★★★数量0の W-・D-・一点物を数量1にしない');
}
console.log('\n=== いま数量0の出品：15分ごとに10件・売れた記録か24時間 ===');
{
  await wipe(); await setCfg({});
  const ids=[];
  for(let i=0;i<13;i++){ const a=asinOf(); ids.push(await seed(a,{ qty:0 })); mw(a,J(100+i),3000,10); }
  const t=asinOf(), idt=await seed(t,{ qty:0, sale:0 }); mw(t,J(120),3000,10);                 // 売れた記録が無い
  const inb=asinOf(), idi=await seed(inb,{ qty:0, fba_inbound:2 }); mw(inb,J(121),3000,10);     // 納品待ち
  const n1=()=>ids.filter((x)=>listing[x].qty===1).length;
  await pb(); const a1=n1(); await pb(); const a2=n1();
  ok(a1===10&&a2===10,'★★★数量0 → 1 は15分ごとに10件まで（同じ15分のうちに回っても増えない）');
  db.prepare(`UPDATE pb_log SET at=? WHERE kind='sodrop'`).run(new Date(Date.now()-15*60000).toISOString());
  await pb();
  ok(n1()===13,'★次の15分で残り');
  ok(listing[idt].qty===0&&listing[idi].qty===0,'★★★売れた記録の無い0・納品待ちは数量1にしない（一時的な0）');
  db.prepare(`UPDATE fba_watch SET zero_at=? WHERE asin=?`).run(hAgo(25),t);
  db.prepare(`UPDATE pb_log SET at=? WHERE kind='sodrop'`).run(new Date(Date.now()-16*60000).toISOString());
  await pb();
  ok(listing[idt].qty===1,'★★0が24時間続いたら売り切れとみなす');
  /* 1日60件。 */
  for(let i=0;i<60;i++)db.prepare(`INSERT INTO pb_log (at,asin,cond,item_id,kind,from_qty,to_qty,ok) VALUES (?,?,'new','1','sodrop',1,1,1)`).run(new Date(Date.now()-1000).toISOString(),'X'+i);
  const c=asinOf(), idc=await seed(c,{}); mw(c,J(130),3000,10);
  await pb();
  ok(listing[idc].qty===0&&listing[idc].price===60&&/上限/.test((await so(c)).why),'★★1日60件を超えたら、売り越さないように数量0（翌日に見直す）');
  const used=await env.DB.prepare(`SELECT COUNT(*) AS n FROM pb_log WHERE kind='restock'`).first();
  ok(used.n===0,'★再調達の上限とは別に数える');
}
console.log('\n=== 30%を超えて下がる・書く前の確かめ・失敗 ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ price:200 }); mw(a,J(140),3000,10);
  const b=asinOf(), idb=await seed(b,{}); mw(b,J(141),3000,10); listing[idb].price=61;            // eBay 側が変わっている
  const c=asinOf(), idc=await seed(c,{}); mw(c,J(142),3000,10); failIds[idc]=1;
  await pb();
  const s=await so(a);
  ok(listing[id].qty===1&&listing[id].price===200&&s.big===1&&s.state==='on','★★★30%を超えて下がる行は売値を変えずに数量1');
  ok(notes.some((n)=>n.indexOf(id)>=0&&/⚠/.test(n)&&/30%/.test(n)),'★★★一覧に印を付けて出す');
  ok(!wr(idb).length&&!(await so(b)),'★★★判定のときと売値が違えば書かずに次の回');
  ok(listing[idc].qty===1&&(await item(c)).pb_fail>=1,'★★切り替えも数量0もできなければ失敗を残す');
  delete failIds[idc]; await pb();
  ok((await so(c)).state==='on','★次の回にやり直す');
  /* 追従でも下げない。 */
  calls=[]; await W.jobRkPrice(env);
  ok(listing[id].price===200&&!wr(id).length,'★★追従でも、30%を超えて下がる行の売値は変えない');
}
console.log('\n=== 切り替えた行の追従（MW と Amazon の安いほう）===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{}); mw(a,J(150),3000,10); spLow[a+'|new']=[5000,5000];
  await pb();
  const p1=listing[id].price;
  db.prepare(`UPDATE mw_stock SET wholesale=3600 WHERE jan=?`).run(J(150)); calls=[];
  await W.jobRkPrice(env);
  const p2=await want(3600*1.1+176,300);
  ok(Math.abs(listing[id].price-p2)<0.011&&p2>p1&&(await so(a)).cost===Math.round(3600*1.1)+176,'★★★MW の卸値が上がったら売値も上げる（$'+p1+' → $'+listing[id].price+'）');
  ok((await item(a)).restock_price===listing[id].price,'★再調達の控え（restock_price）もそろえる');
  db.prepare(`UPDATE mw_stock SET gone_at=? WHERE jan=?`).run(NOW(),J(150)); calls=[];
  await W.jobRkPrice(env);
  ok(Math.abs(listing[id].price-(await want(5000,300)))<0.011&&(await so(a)).src==='amz'&&listing[id].qty===1,'★★★MW が欠品したら Amazon 基準に替わる');
  /* どちらでも買えない。 */
  delete spLow[a+'|new']; db.prepare(`UPDATE items SET amazon_lowest_at=? WHERE asin=?`).run(hAgo(3),a); db.prepare(`UPDATE sold_out SET low_at=? WHERE asin=?`).run(hAgo(3),a);
  await W.jobRkPrice(env);
  const s=await so(a), r=await item(a);
  ok(listing[id].qty===0&&s.state==='wait'&&!r.restocking&&!(await drop(a)),'★★★どちらでも買えなくなったら数量0（待ちに回す）');
  ok(!notes.some((n)=>/再調達で赤字/.test(n)),'★再調達の異変の知らせは出さない');
}
console.log('\n=== FBA に在庫が戻った ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ cost:2500 }); mw(a,J(160),3000,10);
  const b=asinOf(), idb=await seed(b,{ cost:2500 });                       // 数量0で待っている行
  await pb();
  ok(listing[id].qty===1&&listing[idb].qty===0,'  （切り替えた行と、待っている行）');
  const back=(t)=>db.prepare(`UPDATE items SET fba_available=3, fba_seen_at=? WHERE asin IN (?,?)`).run(t,a,b);
  back(hAgo(0.5)); calls=[]; await pb();
  ok((await so(a)).back_n===1&&!wr(id).length&&!wr(idb).length,'★★★1回目では戻さない');
  await pb();
  ok((await so(a)).back_n===1,'★同じ時刻の数は二度数えない');
  back(hAgo(0.1)); await pb();
  const r=await item(a), rb=await item(b), S=(await W.pricingSettings(env,{notes:[]})).S;
  const own=PRICING.recCost(S,Object.assign({},r,{ restocking:0 })).price;
  console.log('   自分の仕入れ値 ¥2,500 の推奨 $'+own+'・いま $'+listing[id].price);
  ok(!r.restocking&&!(await drop(a))&&!(await so(a))&&Math.abs(listing[id].price-own)<0.011,'★★★2回続いたら印を外し、自分の仕入れ値の推奨売値に戻す');
  ok(listing[id].prof==='W1000'&&r.ebay_ship_profile==='W1000','★★変えた配送ポリシーも元に戻す');
  ok(listing[idb].qty===1&&rb.ebay_qty===1&&Math.abs(listing[idb].price-own)<0.011&&!(await so(b)),'★★★数量0で待っていた行は数量1に戻す（在庫0時「寝かせる」でも）');
  /* ⚙を zero に戻しても後始末は続く。 */
  const c=asinOf(), idc=await seed(c,{ cost:2500 }); mw(c,J(161),3000,10); await pb();
  await setCfg({ pbSoldOut:'zero' });
  db.prepare(`UPDATE items SET fba_available=2, fba_seen_at=? WHERE asin=?`).run(hAgo(0.4),c); await pb();
  db.prepare(`UPDATE items SET fba_seen_at=? WHERE asin=?`).run(hAgo(0.2),c); await pb();
  ok(!(await item(c)).restocking&&!(await so(c)),'★★⚙を zero に戻しても、切り替え済みの行は在庫が戻れば元に戻る');
}
console.log('\n=== eBay で売れた：「どこで買うか」と在庫補充 ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{}); mw(a,J(170),3000,10); spLow[a+'|new']=[5000,5000];
  const u=asinOf(), idu=await seed(u,{ cond:'used', known:1, sku:'E-'+u+'-U' }); spLow[u+'|used']=[4000,4000];
  await pb();
  const eo=(no,asin,cond,at)=>db.prepare(`INSERT INTO orders (channel,order_id,line_id,sku,asin,cond,qty,ordered_at,created_at) VALUES ('ebay',?,'1',?,?,?,1,?,?)`).run(no,'E-'+asin,asin,cond,at,NOW());
  eo('10-00001-00001',a,'new',new Date(Date.now()+1000).toISOString()); eo('10-00001-00002',u,'used',new Date(Date.now()+1000).toISOString()); eo('10-00001-00003',a,'new',hAgo(3));
  for(const n of [1,2,3])ebayOrders['10-00001-0000'+n]={ orderId:'10-00001-0000'+n, cancelStatus:{ cancelState:'NONE_REQUESTED' }, orderPaymentStatus:'PAID', buyer:{ username:'secret_buyer' },
    lineItems:[{ lineItemId:'1', sku:'x', quantity:1, lineItemCost:{ value:'55' } }] };
  notes=[];
  const run={ kind:'t', subrequests:0, pages:0, errors:0, notes:[], rows:0 };
  const r=await W.jobSoBuyNote(env,run), r2=await W.jobSoBuyNote(env,run);
  console.log(notes.join('\n---\n').split('\n').map((x)=>'   | '+x).join('\n'));
  const n1=notes.find((x)=>/00001-00001/.test(x))||'', n2=notes.find((x)=>/00001-00002/.test(x))||'';
  ok(r.sent===2&&r2.sent===0&&notes.length===2,'★★★切り替えた行が売れたら1明細1通（二度出さない）');
  ok(/おすすめ：\*\*MW\*\*/.test(n1)&&/3,476/.test(n1)&&/5,000/.test(n1)&&/FBA 売り切れ/.test(n1),'★★★MW と Amazon を比べて安いほうを出す');
  ok(/おすすめ：\*\*Amazon\*\*/.test(n2)&&/中古/.test(n2)&&/4,000/.test(n2),'★★中古は Amazon の中古最安値');
  ok(!notes.some((x)=>/00001-00003/.test(x))&&!/secret_buyer/.test(notes.join('')),'★★切り替える前の注文（FBA から送る）は出さない・買い手の情報を入れない');
  ok(/どこで買うか/.test(W.EV_TEXT?W.EV_TEXT.EBAY_SOLD({ so:1, title:'x' }):'どこで買うか'),'★「要仕入れ」の知らせは「どこで買うか」を案内する');
  /* 在庫補充：数量0になった。同じ仕入れ値で判断して、数量だけ1に戻す。 */
  const sold=(x)=>{ const i=x===a?id:idu; listing[i].qty=0; db.prepare(`UPDATE items SET ebay_qty=0, sold_keep=1, sold_price=ebay_price, sold_kept_at=? WHERE asin=?`).run(NOW(),x); };
  sold(a); sold(u); calls=[];
  const pa=listing[id].price;
  await W.jobSoldKeep(env);
  ok(listing[id].qty===1&&listing[id].price===pa&&(await so(a)).state==='on','★★★売れたあと、同じ仕入れ値で利益が残れば数量1に戻す（売値は売れた値段のまま）');
  ok(listing[idu].qty===1,'★★中古も戻す');
  /* 仕入れ値が上がって売れた値段では足りない → 売値を付け直して戻す。 */
  sold(a); db.prepare(`UPDATE mw_stock SET wholesale=4400 WHERE jan=?`).run(J(170));
  await W.jobSoldKeep(env);
  ok(listing[id].qty===0&&(await so(a)).state==='wait','★★売れた値段では利益が足りない → そのまま戻さない');
  await pb();
  ok(listing[id].qty===1&&listing[id].price>pa,'★★★次の回に、いまの仕入れ値の売値で数量1に戻す（$'+pa+' → $'+listing[id].price+'）');
}
console.log('\n=== 読むだけの一覧（so look）===');
{
  await wipe(); await setCfg({ pbSoldOut:'zero' });
  const a=asinOf(), id=await seed(a,{ qty:0, price:40, title:'秘密の商品名ゼルダの伝説 '+a }); mw(a,J(180),3000,10,{ name:'ゼルダの伝説 '+a });
  const b=asinOf(); await seed(b,{ qty:0, price:200 }); spLow[b+'|new']=[5000,5000];
  const c=asinOf(); await seed(c,{ qty:0 });
  const d=asinOf(); await seed(d,{ qty:0, one_off:1, known:1 });
  const e=asinOf(); await seed(e,{ qty:0, on_hand:1 });
  const f=asinOf(), idf=await seed(f,{ qty:0, price:60 }); mw(f,J(181),3000,10); await seed('W'+J(181),{ sku:'W-'+J(181), dropship:1, sale:0 });   // 同じ商品を W- でも出品中
  const g=asinOf(), idg=await seed(g,{ qty:0, cond:'used', known:1, cat:'261055' }); spLow[g+'|used']=[4000,4000];                                 // 中古フィギュア
  const h=asinOf(), idh=await seed(h,{ qty:0 }); spLow[h+'|new']=[5000];                                                                          // 出品者が1人
  const k=asinOf(), idk=await seed(k,{ qty:0 }); spLow[k+'|new']=[5000,20000];                                                                    // 2番目だと赤字
  const m1=asinOf(), idm=await seed(m1,{ qty:0, fba_available:1 }); db.prepare(`INSERT INTO pb_log (at,asin,cond,item_id,kind,from_qty,to_qty,ok) VALUES (?,?,'new',?,'zero',1,0,1)`).run(hAgo(100),m1,idm);
  const m2=asinOf(), idn=await seed(m2,{ qty:0, fba_available:1 });
  const before=JSON.stringify(listing);
  ok(!(await W.jobSoLookTick(env)).at,'★印が無ければ何もしない');
  db.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('so.kick','1',?)`).run(NOW());
  calls=[]; notes=[];
  const L=await W.jobSoLookTick(env);
  console.log('   '+JSON.stringify(L)); console.log(soLookLines(L).join('\n'));
  ok(L.n===11&&L.target===6&&L.ok===3&&L.mw===1&&L.amz===2&&L.ng_n===3&&L.skip['一点物']===1&&L.skip['手元在庫の印']===1,'★★★数量0の件数・対象・数量1にできる件数（MW／Amazon）・できない理由');
  ok(L.up+L.down+L.same+L.big===3&&L.big===1,'★★★売値の変わり方（30%を超えて下がる件数）');
  ok(L.mw_ng['JAN が分からない']===2&&/MW 基準にしなかった理由：JAN が分からない 2件/.test(soLookLines(L).join('\n')),'★MW 基準にしなかった理由も数える');
const t4=(x)=>'…'+x.slice(-4), one=(a,x)=>a.length===1&&a[0]===t4(x);
  ok(one(L.dup_ids,idf)&&one(L.used_ng,idg)&&one(L.one_ids,idh)&&one(L.two_ids,idk),'★★★W- と二重・中古フィギュア・出品者が1人・2番目の値段にした行を下4桁で出す');
  ok(one(L.back,idm)&&one(L.back_no,idn),'★★★FBA に在庫がある数量0：戻す行と、記録が無いので戻さない行（⚙が zero のうちに下見できる）');
  ok(!calls.length&&JSON.stringify(listing)===before,'★★★eBay には何も送らない');
  ok(notes.join('\n').indexOf(id)>=0&&/MW 基準/.test(notes.join('\n')),'★★ItemID・商品名・売値・仕入れ基準の一覧は社内の Discord');
  const log=soLookLines(L).join('\n')+JSON.stringify(L);
  ok(!/秘密の商品名|ゼルダ/.test(log)&&log.indexOf(id)<0&&!/3,?476|3000|B0SO/.test(log),'★★★公開のログ（件数だけ）に商品名・ItemID・卸値を出さない');
  ok(!(await env.DB.prepare(`SELECT 1 AS x FROM sync_state WHERE k='so.kick'`).first()),'★印は1回で消える');
  ok(catFindKickSql('so look','x')==='','★「so look」はカテゴリ候補の印を置かない');
}
console.log('\n=== 8.257 中古はゲームソフトだけ ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ cond:'used', known:1, cat:'261055' }), b=asinOf(), idb=await seed(b,{ cond:'used', known:1, cat:'139973' }), c=asinOf(), idc=await seed(c,{ cond:'used', known:1, cat:'261055', qty:0 });
  for(const x of [a,b,c])spLow[x+'|used']=[4000,4000];
  await pb(); await pb();
  ok(listing[id].qty===0&&!(await so(a))&&listing[idc].qty===0&&!wr(idc).length,'★★★中古フィギュアは one_off=0・known=1 でも数量0（待ちにも入れない）');
  ok(listing[idb].qty===1&&(await so(b)).state==='on','★★中古のゲームソフトは今までどおり続ける');
  /* 在庫補充（仕入れ直して補充）でも戻さない。 */
  for(const x of [a,b])db.prepare(`UPDATE items SET sold_keep=1, sold_price=200, ebay_price=200, sold_kept_at=?, ebay_qty=0 WHERE asin=?`).run(NOW(),x);
  db.prepare(`UPDATE items SET amazon_lowest=4000, amazon_lowest_n=2, amazon_offers=2, amazon_offers_json='[{"p":4000,"c":"good"},{"p":4000,"c":"good"}]', amazon_lowest_at=? WHERE asin=?`).run(NOW(),a);
  ok(PRICING.skRelist((await W.pricingSettings(env,{notes:[]})).S,await item(a)).act==='relist','  （今までの決まりなら補充する行）');
  listing[id].price=200; calls=[]; await W.jobSoldKeep(env);
  ok(listing[id].qty===0&&!wr(id).length&&/ゲームソフトではない/.test((await item(a)).sk_why),'★★★売れたあとの在庫補充でも、中古フィギュアは戻さない');
}
console.log('\n=== 8.257 Amazon の最安の出品者が1人だけ ===');
{
  await wipe(); await setCfg({});
  const p5=await want(5000,300), r={ item:null };
  const mk=async(o,low,x)=>{ const a=asinOf(), id=await seed(a,o||{}); spLow[a+'|'+((o&&o.cond)||'new')]=low; if(x)mw(a,x[0],x[1],10); return [a,id]; };
  const near=await mk({},[5000,5600]), far=await mk({},[5000,20000],null), solo=await mk({},[5000]), same=await mk({},[{p:5000,k:'Z'},{p:5600,k:'Z'}]),
        two=await mk({},[5000,5100,20000]), withMw=await mk({ price:60 },[4000],[J(200),6000]), used=await mk({ cond:'used', known:1 },[{p:3000,c:'acceptable'},{p:4000,c:'good'},{p:15000,c:'good'}]);
  await pb();
  const pr=(x)=>listing[x[1]].price, q=(x)=>listing[x[1]].qty, J2=async(x)=>so(x[0]);
  console.log('   2番目 ¥5,600 → $'+pr(near)+'／2番目 ¥20,000 → $'+pr(far)+'／1人 → '+(await J2(solo)).why);
  ok(q(near)===1&&Math.abs(pr(near)-p5)<0.011&&(await J2(near)).cost===5000,'★★★2番目の値段でも赤字にならない → そのまま');
  ok(q(far)===1&&Math.abs(pr(far)-(await want(20000,300)))<0.011&&(await J2(far)).cost===20000&&(await J2(far)).amz_cost===5000,'★★★赤字になる → 2番目の値段を仕入れ値とみなして売値を付ける');
  ok(q(solo)===0&&/1人しかいない/.test((await J2(solo)).why),'★★★2番目の出品者がいない → 数量0');
  ok(q(same)===0,'★★同じ出品者の2件目は「2番目の出品者」に数えない');
  ok(q(two)===1&&Math.abs(pr(two)-p5)<0.011,'★★最安グループ（許容差額の中）が2人なら、今までどおり');
  ok(q(withMw)===1&&(await J2(withMw)).cost===4000,'★★★MW でも買える行には当てはめない');
  ok(q(used)===1&&(await J2(used)).cost===15000,'★★中古も同じ（「可」は数えない）');
  /* 待ちの見直し：2番目が出てきたら数量1に。 */
  spLow[solo[0]+'|new']=[5000,5300]; db.prepare(`UPDATE sold_out SET low_at=? WHERE asin=?`).run(hAgo(4),solo[0]); db.prepare(`UPDATE items SET amazon_lowest_at=? WHERE asin=?`).run(hAgo(4),solo[0]);
  await pb(); ok(q(solo)===1,'★★★待っている行：2番目の出品者が出てきたら数量1に戻す');
  /* 追従：2番目の値段が上がった・1人になった。 */
  const old=(x)=>{ db.prepare(`UPDATE sold_out SET low_at=? WHERE asin=?`).run(hAgo(3),x[0]); db.prepare(`UPDATE items SET amazon_lowest_at=? WHERE asin=?`).run(hAgo(3),x[0]); };
  spLow[near[0]+'|new']=[5000,18000]; spLow[two[0]+'|new']=[5000]; old(near); old(two);
  await W.jobRkPrice(env);
  ok(Math.abs(pr(near)-(await want(18000,300)))<0.011,'★★★追従：2番目の値段だと赤字になったら、2番目の値段の売値に直す');
  ok(q(two)===0&&(await J2(two)).state==='wait','★★★追従：出品者が1人になったら数量0（待ち）');
  /* 在庫補充：売れた値段では2番目の値段だと赤字。 */
  spLow[solo[0]+'|new']=[5000,17000]; old(solo); listing[solo[1]].qty=0; db.prepare(`UPDATE items SET ebay_qty=0, sold_keep=1, sold_price=ebay_price, sold_kept_at=? WHERE asin=?`).run(NOW(),solo[0]);
  await W.jobSoldKeep(env); ok(q(solo)===0&&(await J2(solo)).state==='wait','★★★在庫補充：2番目の値段で赤字になる売値のままでは戻さない');
  await pb(); ok(q(solo)===1&&Math.abs(pr(solo)-(await want(17000,300)))<0.011,'★★次の回に、2番目の値段の売値で戻す');
}
console.log('\n=== 8.257 同じ商品の W- が出品中 ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{}); mw(a,J(210),3000,10); await seed('W'+J(210),{ sku:'W-'+J(210), dropship:1, sale:0 });
  const b=asinOf(), idb=await seed(b,{ qty:0 }); mw(b,J(211),3000,10); const wb=await seed('W'+J(211),{ sku:'W-'+J(211), dropship:1, sale:0, qty:0 });
  db.prepare(`UPDATE items SET sold_keep=1 WHERE ebay_item_id=?`).run(wb);
  const c=asinOf(), idc=await seed(c,{}); mw(c,J(212),3000,10);
  await pb();
  ok(listing[id].qty===0&&/W- を出品中/.test((await so(a)).why),'★★★W- が出品中なら数量0（二重の出品にしない）');
  ok(listing[idb].qty===0,'★★売れて補充を待っている W- も出品中とみなす');
  ok(listing[idc].qty===1,'  （W- の無い品は続ける）');
  await seed('W'+J(212),{ sku:'W-'+J(212), dropship:1, sale:0 }); await pb();
  ok(listing[idc].qty===0&&(await so(c)).state==='wait'&&!(await drop(c)),'★★★切り替えたあとに W- が出たら数量0にする');
  db.prepare(`UPDATE items SET ebay_qty=0 WHERE asin=?`).run('W'+J(212));
  db.prepare(`UPDATE pb_log SET at=? WHERE kind='sodrop'`).run(hAgo(1)); await pb();
  ok(listing[idc].qty===1,'★W- が無くなれば、待っている行を戻す');
}
console.log('\n=== 8.257 FBA に在庫がある「寝かせる」の行 ===');
{
  await wipe(); await setCfg({ pbSoldOut:'zero' });
  const lg=(a,id,k)=>db.prepare(`INSERT INTO pb_log (at,asin,cond,item_id,kind,from_qty,to_qty,ok,why) VALUES (?,?,'new',?,?,2,0,1,'寝かせる')`).run(hAgo(100),a,id,k||'zero');
  const mk=async(o)=>{ const a=asinOf(), id=await seed(a,Object.assign({ qty:0, fba_available:2 },o||{})); return [a,id]; };
  const A=await mk(), B=await mk(), C=await mk(), D=await mk({ one_off:1, known:1 }), E=await mk({ mode:'end' });
  lg(...A); lg(...D); lg(...E);
  db.prepare(`INSERT INTO orders (channel,order_id,line_id,sku,asin,cond,qty,ordered_at,created_at) VALUES ('ebay','20-1','1','x',?,'new',1,?,?)`).run(B[0],hAgo(50),NOW());
  const seen=(h)=>db.prepare(`UPDATE items SET fba_seen_at=? WHERE fba_available>0`).run(hAgo(h));
  seen(3); await pb(); seen(2); await pb(); seen(1); await pb();
  ok([A,B,C,D,E].every((x)=>listing[x[1]].qty===0)&&(await W.pbBackRows(env,null,300)).length===0,'★★★⚙が zero のあいだは「寝かせる」を戻さない（今までどおり）');
  await setCfg({}); notes=[]; calls=[];
  seen(0.9); await pb(); ok(listing[A[1]].qty===0,'★★1回目では戻さない');
  seen(0.5); await pb();
  ok(listing[A[1]].qty===1&&listing[A[1]].price===60&&!/StartPrice/.test(calls.map((c)=>c.body).join('')),'★★★2回続いたら、売値を変えずに数量1に戻す');
  ok(listing[B[1]].qty===1,'★★eBay で売れた記録がある行も戻す');
  ok(listing[C[1]].qty===0&&notes.filter((n)=>n.indexOf(C[1])>=0&&/記録も無い|記録も、/.test(n)).length===1,'★★★記録が無い行は戻さずに、1回だけ知らせる');
  ok(listing[D[1]].qty===0&&listing[E[1]].qty===0,'★★★一点物・「終了」は戻さない');
  ok(!(await so(A[0]))&&!(await item(A[0])).restocking,'★無在庫の印は付けない');
}
console.log('\n=== 8.257 /status ===');
{
  await wipe(); const a=asinOf(); await seed(a,{ cond:'used', known:1, cat:'139973' }); const b=asinOf(); await seed(b,{});
  const d=(await asJson(await worker.fetch(get('/status'),env))).body, f=(x)=>(d.items||[]).find((r)=>r.asin===x)||{};
  ok(f(a).ebay_cat==='139973'&&f(b).ebay_cat===undefined,'★画面に、中古の行だけ eBay のカテゴリを渡す');
}
console.log('\n=== 8.257 ⚙だけを切り替える口 ===');
{
  await wipe(); await setCfg({ pbSoldOut:'zero', baseProfit:'1234' });
  const go=async(q)=>{ db.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?,?)`).run(q,NOW()); await W.jobCatFindKick(env); return JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='cat.find.last'`).first()).v); };
  const r=await go('so set drop');
  const st=(await W.settingsGet(env)).settings;
  ok(st.pbSoldOut==='drop'&&st.baseProfit==='1234'&&r.rows[0].ok===true,'★★★「so set drop」は⚙「FBA で売り切れたとき」だけを変える');
  await go('so set zero'); ok((await W.pbSettings(env)).soldOut==='zero','★「so set zero」で戻せる');
}
console.log('\n=== 8.257 実行の記録を読む口（compete runs）===');
{
  ok(competeArg('compete runs AAAA').op==='runs'&&catFindKickSql('compete runs AAAA','x')==='','★読むだけ（印を置かない）');
  const q=competeRunsSql(Date.now()); ok(db.prepare(q.runs).all().length>0&&db.prepare(q.days).all().length>0&&!!db.prepare(q.so).all()&&!!db.prepare(q.jan).all()&&!/\b(UPDATE|INSERT|DELETE)\b/.test(q.runs+q.days+q.so+q.jan),'★SQL が動く');
}
console.log('\n=== 8.257 15分ごとの回の順番 ===');
{
  const { readFileSync }=await import('node:fs'); const src=readFileSync('proxy-sync/worker.js','utf8'), i=src.indexOf('if (cron.indexOf("*/15") === 0)'), e=src.indexOf('      return;',i), at=(x)=>src.indexOf(x,i);
  const o=['await jobAdSwitch(env)','await jobOrders(env, 0)','await jobPhaseB(env, {})','await jobSoldKeep(env, {})','await jobMwCsv(env, {','await jobPicsKickTick(env)','await jobTtbxMkt(env)','await jobMwAmzNow(env)'].map(at);
  ok(o.every((x,n)=>x>i&&x<e&&(!n||x>o[n-1])),'★★★注文 → フェイズB → 在庫補充 → MW の在庫CSV を、細かい仕事より先に回す（途中で切られても届くように）');
}
console.log('\n=== 8.258 JAN が分からない新品：Amazon のカタログから引く ===');
{
  await wipe(); await setCfg({});
  const a=asinOf(), id=await seed(a,{ price:60 }), b=asinOf(), idb=await seed(b,{ qty:0 }), c=asinOf(), idc=await seed(c,{}), d=asinOf(), idd=await seed(d,{});
  const stock=(x,j,name)=>{ mw(x,j,3000,10,name?{ name }:{}); db.prepare(`UPDATE jan_map SET asin='B0OTHER009' WHERE jan=?`).run(j); };   // jan_map は別の ASIN のまま
  stock(a,J(300)); stock(b,J(301)); stock(c,J(302)); stock(d,J(303),'マリオカート ワールド');
  for(const [x,j] of [[a,J(300)],[b,J(301)],[c,J(302)],[d,J(303)]])catJ[x]={ n:'ゼルダの伝説 '+x, j:[j,'0045496000000'] };
  await seed('W'+J(302),{ sku:'W-'+J(302), dropship:1, sale:0 });
  for(const x of [a,b,c])spLow[x+'|new']=[5000,5000];
  await pb();
  ok(listing[id].qty===1&&(await so(a)).src==='mw'&&(await so(a)).jan===J(300),'★★★カタログの JAN で MW の在庫とつながり、安い MW 基準になる');
  ok(listing[idb].qty===1&&(await so(b)).src==='mw','★★待っている数量0の行も同じ');
  ok(listing[idc].qty===0&&/W- を出品中/.test((await so(c)).why),'★★★JAN が分かって W- が出品中と分かれば数量0（二重にしない）');
  ok(listing[idd].qty===0,'★★商品名が違うときは使わない（商品違いの見落としを防ぐ）');
  ok(db.prepare(`SELECT COUNT(*) AS n FROM jan_map WHERE asin='B0OTHER009'`).get().n===4,'★★★JAN の対応表（jan_map）は書き換えない');
  const n=catN; await pb(); await pb(); ok(catN===n,'★聞いた ASIN は聞き直さない');
}
T.done();
