/* Worker＋決まり：ゲームソフトだけ新しい推奨売値に下げる・終わっていた出品・商品違いの見比べ（8.227・カジの決定・12/14）

   ・「duty apply game」：出品を読み直して、ゲームソフト（カテゴリ 139973 の Switch／Switch 2／PS5／PS4・原産国 Japan）だけ
     新しい推奨売値に下げる（今の売値が新しい推奨売値以下・eBay のセール中は下げない）。終わったら件数を社内の Discord に
   ・ゲーム以外で原産国が Japan の品・ほかの機種のゲームソフトは下げない。カテゴリごとの件数と一覧（ItemID・英題・カテゴリ・原産国）を社内の Discord に
   ・適用した出品（duty_o='JP'）は、自動処理（売値の自動反映・再調達の追従）も Japan の計算（古い画面の目標で上げ戻さない）
   ・eBay で終わっていた出品：書き換えで「終わった出品」と返ったら終了扱い（ItemID を外す）・出品の一覧に無い出品は GetItem で確かめる
   ・MW の商品名が無い品は、eBay の題と Amazon の商品名で入り数だけを見比べる
   **eBay・Discord に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import PR from '../shared/pricing.js';
import { dutyApplyText, dutyLookText } from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker＋決まり：ゲームソフトだけ値下げ・終わっていた出品（8.227）');
const ok=T.ok;
const { T:W }=await loadWorker('dutyapply');

const ST={ fx:160.36, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:'6', feeTax:10, fixed:0.40, pack:100, shipCharge:15, usTaxRate:8,
  baseProfit:600, linkRate:9, saleRate:9, targetMode:'auto', taxRefund:true, stampDisc:true, dutyShip:false, mwShipFee:176 };
const S=W.pricingS(ST,160.36);

console.log('=== ① 機種の見分け・決まり ===');
ok(W.dutyGamePlat('Nintendo Switch','','')==='NS'&&W.dutyGamePlat('Nintendo Switch 2','','')==='NS2'&&W.dutyGamePlat('Sony PlayStation 5','','')==='P5'
  &&W.dutyGamePlat('Sony PlayStation 4','','')==='P4','★★Item specifics の Platform：Switch／Switch 2／PS5／PS4');
ok(W.dutyGamePlat('Nintendo 3DS','','')==='OT'&&W.dutyGamePlat('Sony PlayStation 3','','')==='OT'&&W.dutyGamePlat('','PV','')==='OT','★★ほかの機種（3DS・PS3・Vita）は下げない');
ok(W.dutyGamePlat('','NS2','')==='NS2'&&W.dutyGamePlat('','','空の軌跡 ［PS5版］')==='P5'&&W.dutyGamePlat('','','ゲーム［Switch2版］')==='NS2','★Platform が無ければ MW の機種 → 題');
const r0={ asin:'B0X', cond:'new', ebay_price:99.99, weight_g:150, cost_yen:10000 };
const rvOld=PR.rvTarget(S,r0), rvJ=PR.rvTarget(PR.forOrigin(S,'JP',true),r0), rvFlag=PR.rvTarget(S,Object.assign({},r0,{ duty_o:'JP' }));
console.log('   売値の目標：今まで $'+rvOld.rv_want+'・Japan $'+rvJ.rv_want+'・印あり $'+rvFlag.rv_want);
ok(rvFlag.rv_want===rvJ.rv_want&&rvFlag.rv_want<rvOld.rv_want&&rvFlag.rv_floor===rvJ.rv_floor,'★★★印（duty_o=JP）の出品は、自動反映の目標も Japan の計算');
ok(PR.recOf(S,Object.assign({},r0,{ duty_o:'JP' })).price===PR.recOf(PR.forOrigin(S,'JP',true),r0).price&&PR.recOf(S,r0).price===rvOld.rv_want,'★印の無い出品は今までの計算のまま');
const cap=W.dutyCapTargets(S,Object.assign({},r0,{ duty_o:'JP', rv_want:rvOld.rv_want, rv_floor:90 }));
ok(cap.rv_want===rvJ.rv_want&&cap.rv_floor===rvJ.rv_floor,'★★★古い画面から届いた目標（今までの計算）でも、印の出品は Japan の目標より上げない');
const cap2=W.dutyCapTargets(S,Object.assign({},r0,{ rv_want:rvOld.rv_want }));
ok(cap2.rv_want===rvOld.rv_want,'★印の無い出品の目標は変えない');
ok(W.dutyApplyBo({ ebay_bo:1 },90,70,80).min===0&&W.dutyApplyBo({ ebay_bo:1 },90,70,95).min===70&&W.dutyApplyBo({ ebay_bo:1 },90,70,0).min===70
  &&W.dutyApplyBo({ ebay_bo:1, ebay_bo_accept:98 },90,70,95).acc===89.99&&W.dutyApplyBo({ ebay_bo:0 },90,70,95).min===0,
  '★★ベストオファー：自動拒否額が新しい売値より下ならそのまま・上なら下限に・自動承諾額も売値の下に');

console.log('\n=== ② duty apply game：読み直し → 予定 → 少しずつ下げる ===');
let posts=[], calls=[], revised=[];
const listings=[
  { id:'400000000001', cat:'139973', origin:'Japan', plat:'Nintendo Switch', title:'Game Switch JP', price:99.99 },
  { id:'400000000002', cat:'139973', origin:'', plat:'Sony PlayStation 5', title:'Game PS5 NoOrigin', price:99.99, bo:1, dec:99 },
  { id:'400000000003', cat:'139973', origin:'Japan', plat:'Nintendo 3DS', title:'Game 3DS', price:99.99 },
  { id:'400000000004', cat:'261068', origin:'Japan', plat:'', title:'Figure Japan', price:99.99, path:'Toys & Hobbies:Action Figures' },
  { id:'400000000005', cat:'139973', origin:'Japan', plat:'Nintendo Switch 2', title:'Game Cheap', price:10.00 },
  { id:'400000000006', cat:'139973', origin:'Japan', plat:'Nintendo Switch', title:'Game On Sale', price:99.99, sale:1 },
  { id:'400000000007', cat:'139973', origin:'Japan', plat:'Nintendo Switch', title:'Game Ended', price:99.99 },
  { id:'400000000008', cat:'139973', origin:'Japan', plat:'Sony PlayStation 4', title:'Game Fails', price:99.99 },
  { id:'400000000011', cat:'261068', origin:'China', plat:'', title:'Figure China', price:99.99 },
];
const notListed=[ { id:'400000000009', title:'Old Ended', status:'Completed' }, { id:'400000000010', title:'New Live', status:'Active' } ];
const esc=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const nv=(n,v)=>v?'<NameValueList><Name>'+n+'</Name><Value>'+esc(v)+'</Value></NameValueList>':'';
const itemX=(x)=>'<Item><ItemID>'+x.id+'</ItemID><ListingType>FixedPriceItem</ListingType><PrimaryCategory><CategoryID>'+x.cat+'</CategoryID><CategoryName>'+esc(x.path||'Video Games')+'</CategoryName></PrimaryCategory>'
  +'<SellingStatus><ListingStatus>Active</ListingStatus></SellingStatus><SKU>E-'+x.id+'</SKU><Title>'+esc(x.title)+'</Title><ItemSpecifics>'
  +nv('Country of Origin',x.origin)+nv('Platform',x.plat)+'</ItemSpecifics></Item>';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{}, body=String(o.body||'');
  if(/discord/.test(url)){ posts.push(body); return new Response(null,{status:204}); }
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const name=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    calls.push(name);
    const id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1]||'';
    if(name==='GetSellerList'){
      const pg=Number((/<PageNumber>(\d+)/.exec(body)||[])[1]||1);
      return new Response('<GetSellerListResponse><Ack>Success</Ack><PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages><TotalNumberOfEntries>'+listings.length+'</TotalNumberOfEntries></PaginationResult>'
        +'<HasMoreItems>false</HasMoreItems><ItemArray>'+(pg===1?listings.map(itemX).join(''):'')+'</ItemArray><PageNumber>'+pg+'</PageNumber></GetSellerListResponse>',{ status:200 });
    }
    if(name==='ReviseFixedPriceItem'){
      revised.push({ id, body });
      if(id==='400000000007')return new Response('<R><Ack>Failure</Ack><Errors><ErrorCode>21916750</ErrorCode><ShortMessage>FixedPrice item ended.</ShortMessage><LongMessage>You are not allowed to revise an ended item &quot;'+id+'&quot;.</LongMessage></Errors></R>',{ status:200 });
      if(id==='400000000008')return new Response('<R><Ack>Failure</Ack><Errors><ErrorCode>21919999</ErrorCode><ShortMessage>Something else.</ShortMessage></Errors></R>',{ status:200 });
      return new Response('<R><Ack>Success</Ack><ItemID>'+id+'</ItemID></R>',{ status:200 });
    }
    if(name==='GetItem'){
      const x=notListed.find((z)=>z.id===id);
      if(!x)return new Response('<R><Ack>Failure</Ack><Errors><ErrorCode>17</ErrorCode><ShortMessage>Item not found</ShortMessage></Errors></R>',{ status:200 });
      return new Response('<R><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID><SKU>E-'+id+'</SKU><Title>'+x.title+'</Title><Quantity>1</Quantity><SellingStatus><ListingStatus>'+x.status+'</ListingStatus><QuantitySold>0</QuantitySold><CurrentPrice currencyID="USD">20</CurrentPrice></SellingStatus></Item></R>',{ status:200 });
    }
    throw new Error('ほかの呼び出しはしない: '+name);
  }
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt'});
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:ST })).run();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('fx.usdjpy',?1,'x')`).bind(JSON.stringify({ rate:160.36, at:new Date().toISOString() })).run().catch(()=>{});
const allRows=listings.concat(notListed.map((x)=>({ id:x.id, title:x.title, price:20, qty:0 })));
for(const [n,x] of allRows.entries()){
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,cost_yen,ebay_bo,ebay_bo_decline,ebay_sale,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,?5,?6,150,10000,?7,?8,?9,'x')`).bind('B0APPLY'+String(n).padStart(3,'0'),x.title,x.id,'E-'+x.id,x.qty===0?0:1,x.price,x.bo||null,x.dec||null,x.sale||0).run();
}
const item=async(id)=>await env.DB.prepare(`SELECT * FROM items WHERE ebay_sku=?1`).bind('E-'+id).first();
const st=async(k)=>{ const r=await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(k).first(); return r?JSON.parse(r.v):null; };

let r=await W.jobDutyLookTick(env,true,Date.now(),{ apply:true });
console.log('   '+JSON.stringify(r));
const plan=await st(W.DUTY_APPLY_KICK);
console.log('   予定：'+JSON.stringify({ todo:plan.todo.map((x)=>x.item_id.slice(-2)), keep:plan.keep.map((x)=>x.item_id.slice(-2)), jp_other:plan.jp_other, game_other:plan.game_other }));
ok(r.phase==='apply_plan'&&plan.todo.map((x)=>x.item_id.slice(-2)).sort().join()==='01,02,06,07,08','★★★下げる予定：ゲームソフト（Switch・PS5〈原産国なし〉・PS4）で今の売値が新しい推奨売値より高い品だけ');
ok(plan.keep.map((x)=>x.item_id.slice(-2)).join()==='05','★★今の売値が新しい推奨売値以下の品は下げない（上げもしない）');
ok(plan.todo.every((x)=>x.to<x.from)&&!plan.todo.some((x)=>/03|04|11/.test(x.item_id.slice(-2))),'★★★3DS（ほかの機種）・フィギュア（ゲーム以外）・China は下げない');
ok(calls.every((c)=>c==='GetSellerList'),'★★予定を作るまでは eBay に書かない');
let txt=posts.join('\n');
ok(/ゲーム以外で原産国が Japan の品/.test(txt)&&/261068/.test(txt)&&/Toys &amp; Hobbies:Action Figures|Toys & Hobbies:Action Figures/.test(txt)&&/400000000004/.test(txt)&&/Figure Japan/.test(txt)&&/原産国 Japan/.test(txt),
  '★★★社内の Discord：ゲーム以外の Japan の品をカテゴリごとに（件数・ItemID・英題・カテゴリ・原産国）');
ok(!/400000000011/.test(txt)&&/ほかの機種のゲームソフト/.test(txt)&&/400000000003/.test(txt)&&/Nintendo 3DS/.test(txt),'★★China の品は入れない・ほかの機種のゲームソフトも一覧に');
const q0=await st(W.ITEM_END_KICK);
ok(q0&&q0.ids.slice().sort().join()==='400000000009,400000000010','★★出品の一覧に無かった出品を、GetItem で確かめる順番に入れる');

posts=[]; calls=[];
r=await W.jobDutyApplyTick(env,Date.now());
console.log('   '+JSON.stringify(r));
const last=await st(W.DUTY_APPLY_LAST);
console.log('   結果：'+JSON.stringify({ lowered:last.lowered, low_by:last.low_by, keep:last.keep, sale:last.sale, ended:last.ended, failed:last.failed, flagged:last.flagged }));
ok(r.phase==='done'&&last.lowered===2&&last.low_by.NS===1&&last.low_by.P5===1&&last.sale===1&&last.ended===1&&last.failed===1&&last.keep===1,'★★★下げた 2件（Switch 1・PS5 1）・セール中 1・終わっていた 1・失敗 1・下げない 1');
const i1=await item('400000000001'), i2=await item('400000000002'), p1=plan.todo.find((x)=>x.item_id==='400000000001'), p2=plan.todo.find((x)=>x.item_id==='400000000002');
ok(Math.abs(i1.ebay_price-p1.to)<0.001&&Math.abs(i2.ebay_price-p2.to)<0.001&&i1.rv_at===null,'★★pj の売値も新しい推奨売値に（自動反映の目標は作り直す）');
const b2=revised.find((x)=>x.id==='400000000002').body;
const minBo=Number((/<MinimumBestOfferPrice[^>]*>([\d.]+)</.exec(b2)||[])[1]||0);
ok(minBo>0&&minBo<p2.to,'★★ベストオファーの自動拒否額は新しい売値より下に（22003 を避ける）');
ok(!revised.some((x)=>/0000000(03|04|05|06|11)$/.test(x.id)),'★★★下げない品（ほかの機種・ゲーム以外・推奨以下・セール中）には書き込まない');
const dO=(await env.DB.prepare(`SELECT item_id FROM duty_o WHERE origin='JP' ORDER BY item_id`).all()).results.map((x)=>x.item_id.slice(-2));
ok(dO.join()==='01,02,05,06','★★★印（duty_o）は下げた品・推奨以下の品・セール中の品（失敗・終わった品・ゲーム以外には付けない）');
const i7=await item('400000000007'), e7=await env.DB.prepare(`SELECT * FROM item_end WHERE item_id='400000000007'`).first();
ok(i7.ebay_item_id===null&&Number(i7.ebay_qty)===0&&e7&&e7.src==='revise'&&e7.sku==='E-400000000007','★★★書き換えで「終わった出品」と返ったら、pj でも終了扱い（ItemID を外して控える）');
ok(/ItemID を外し|終了扱い/.test((await item('400000000008')).revise_err||'')===false&&/関税の直しの値下げ/.test((await item('400000000008')).revise_err||''),'失敗した品は理由を残す');
txt=posts.join('\n');
ok(/下げた 2件/.test(txt)&&/Switch 1・Switch 2 0・PS5 1・PS4 0/.test(txt)&&/400000000001/.test(txt)&&/400000000008/.test(txt)&&/終了扱い/.test(txt),'★★★終わったら件数（機種ごと）・下げた品・失敗を社内の Discord に');
ok(await st(W.DUTY_APPLY_KICK)===null,'予定は消す（二度下げない）');

console.log('\n=== ③ 出品の一覧に無かった出品を GetItem で確かめる ===');
posts=[]; calls=[];
r=await W.jobItemEndTick(env);
const el=await st(W.ITEM_END_LAST);
console.log('   '+JSON.stringify({ r, ended:el.ended, live:el.live }));
const i9=await item('400000000009'), i10=await item('400000000010');
ok(el.ended===1&&el.live===1&&i9.ebay_item_id===null&&i10.ebay_item_id==='400000000010','★★★終わっていた（Completed）出品だけ終了扱い・出品中（Active）はそのまま');
ok(calls.every((c)=>c==='GetItem')&&posts.length>=1&&/400000000009/.test(posts.join('\n'))&&/Old Ended/.test(posts.join('\n')),'★★eBay には読むだけ・終了扱いにした出品を社内の Discord に');

console.log('\n=== ④ 適用のあと：自動処理は Japan の計算・duty look に出ない ===');
posts=[];
r=await W.jobDutyLookTick(env,true,Date.now());
const lk=await st(W.DUTY_LOOK_LAST);
console.log('   '+JSON.stringify({ game_n:lk.game_n, jp_other_n:lk.jp_other_n, down:lk.down }));
ok(lk.game_n===1&&lk.jp_other_n===1,'★★印の付いた出品は適用の候補に戻らない（残りは失敗した1件）');
const S2=W.pricingS(ST,160.36);
const row1=Object.assign({},i1,{ duty_o:'JP' });
ok(W.dutyCapTargets(S2,Object.assign({},row1,{ rv_want:999 })).rv_want<999,'★★印の出品は、目標を高く送られても上げない');
const dtxt=dutyApplyText({ 'duty.apply.last':JSON.stringify(last), 'item.end.last':JSON.stringify(el) }).join('\n');
console.log('   '+dtxt.replace(/\n/g,'\n   '));
ok(/下げた 2件/.test(dtxt)&&/終了扱い 1件/.test(dtxt)&&!/4000000000|Game |Old Ended/.test(dtxt),'★★Actions のログには件数だけ（ItemID・題は出さない）');
ok(Array.isArray(dutyLookText('',JSON.stringify(lk))),'duty look の件数の表示はそのまま');

console.log('\n=== ⑤ 新しく出たゲームソフトには印だけ（売値は変えない）===');
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,cost_yen,updated_at)
  VALUES ('B0APPLYNEW','new','ebay','Game New','400000000012','E-400000000012',1,40,150,10000,'x')`).run();
listings.push({ id:'400000000012', cat:'139973', origin:'Japan', plat:'Nintendo Switch', title:'Game New', price:40 });
await env.DB.prepare(`DELETE FROM sync_state WHERE k='duty.scan.at'`).run();
revised=[];
r=await W.jobDutyLookTick(env,false,Date.now());
const n12=await env.DB.prepare(`SELECT * FROM duty_o WHERE item_id='400000000012'`).first();
ok(r.phase==='scanned'&&n12&&n12.from_price===40&&n12.to_price===40&&!revised.length,'★★20時間ごとの読み直しで、新しいゲームソフトに印（eBay には書かない）');

console.log('\n=== ⑥ 商品違いの見比べ：MW の商品名が無い品は eBay の題で入り数だけ ===');
const amzBox={ amz_name:'空の軌跡 the 2nd ウロボロスBOX -PS5', asin:'B0TEST0001', amz_price:30000 };
ok(W.mwAmzMis({ title:'空の軌跡 the 2nd ウロボロスBOX ［PS5版］' },null,amzBox,{})===false,'★★★BOX 同士なら商品違いにしない（MW の商品名が無くても）');
ok(W.mwAmzMis({ title:'Sora no Kiseki the 2nd PS5' },null,amzBox,{})===true,'★★eBay の題に入り数が無く Amazon だけ BOX なら疑う');
ok(W.mwAmzMis({ title:'CYBER スティックカバー 8個セット' },null,{ amz_name:'CYBER ・ アナログスティックカバー 8個セット (Switch2 Joy-Con2 用)', asin:'B0TEST0002', amz_price:1500 },{})===false,'★8個 同士も同じ');
ok(W.mwAmzMis({ title:'Totally different english title words' },null,{ amz_name:'まったく別の日本語の商品名 ソフト', asin:'B0TEST0003', amz_price:5000 },{})===false,'★★英題と日本語の名前は言葉が重ならないので、名前の一致では疑わない');
ok(W.mwAmzMis({ title:'x' },{ name:'ゲームソフト 通常版' },{ amz_name:'ゲームソフト 通常版 BOX', asin:'B0TEST0004', amz_price:5000 },{})===true,'MW の商品名があるときは今までどおり');

console.log('\n=== ⑦ 書き換えの答えで終了扱い（ReviseInventoryStatus でも）===');
ok(W.ENDED_ERR.test('21916750 / FixedPrice item ended. / You are not allowed to revise an ended item')&&!W.ENDED_ERR.test('21916750 / Store category is not valid'),'★★「終わった出品」の答えだけを見る（同じ番号のほかの答えは見ない）');
{
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,updated_at)
    VALUES ('B0INV00001','new','ebay','薔薇と椿','168800003098','W-4570101051127',0,50.76,'x'),('B0INV00002','new','ebay','ほか','168800001111','W-4570101050000',0,30,'x')`).run();
  const save=globalThis.fetch; posts=[];
  globalThis.fetch=async(u,i)=>{
    const url=String(u&&u.url?u.url:u);
    if(/discord/.test(url)){ posts.push(String((i||{}).body||'')); return new Response(null,{status:204}); }
    if(/ws\/api\.dll/.test(url)&&((i||{}).headers||{})['X-EBAY-API-CALL-NAME']==='ReviseInventoryStatus')
      return new Response('<R><Ack>Failure</Ack><InventoryStatus><ItemID>168800001111</ItemID></InventoryStatus><Errors><ErrorCode>21916750</ErrorCode><ShortMessage>FixedPrice item ended.</ShortMessage><LongMessage>You are not allowed to revise an ended item &quot;168800003098&quot;.</LongMessage></Errors></R>',{ status:200 });
    return save(u,i);
  };
  const run={ notes:[], errors:0 };
  const v=await W.ebayReviseInv(env,run,'tok',[{ item_id:'168800003098', kind:'relist', to:0, qty:1 },{ item_id:'168800001111', kind:'relist', to:0, qty:1 }]);
  globalThis.fetch=save;
  const a=await env.DB.prepare(`SELECT ebay_item_id FROM items WHERE asin='B0INV00001'`).first(), b=await env.DB.prepare(`SELECT ebay_item_id FROM items WHERE asin='B0INV00002'`).first();
  ok(!v.ok('168800003098')&&a.ebay_item_id===null&&b.ebay_item_id==='168800001111','★★★4件まとめて送る書き換え（数量1に戻す）でも、終わった出品だけ終了扱い（文の中の ItemID で見分ける）');
  ok(posts.length===1&&/168800003098/.test(posts[0])&&/薔薇と椿/.test(posts[0]),'★★終了扱いにしたことを社内の Discord に');
}

T.done();
