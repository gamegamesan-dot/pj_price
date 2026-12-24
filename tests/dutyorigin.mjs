/* Worker＋決まり：関税を原産国で分ける（8.225・カジの決定・12/14）

   ・出品の Item specifics「Country of Origin」が Japan の品：米国あての関税 0%・Zonos 手数料 ¥799（割引は見込まない）
   ・China の品：今までの計算（12.5%＋通関手数料＝13.74%＋¥562）
   ・原産国が入っていない品：ゲームソフトのカテゴリ（139973）は Japan、それ以外は今までの計算
   ・関税の高い種類（ポーチなど）の決まりは今までのまま
   ・「duty look」：出ている品の原産国を読み、推奨売値が下がる品の一覧を社内の Discord に（eBay の売値は変えない）
   ・発送記録（/ship/done）の払った額と見込みを比べて、ずれた注文を社内の Discord に
   ・「compete prio」：作業 PC の無在庫出品で先に出す品（mw.prio）
   **eBay・Discord に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import PR from '../shared/pricing.js';
import { competePrioOf, competePrioSql, competeArg, MW_PRIO_KEY } from '../proxy-sync/compete-diag.mjs';
const T=harness('Worker＋決まり：関税を原産国で分ける（8.225）');
const ok=T.ok;
const { T:W }=await loadWorker('dutyorigin');

const ST={ fx:160.36, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:'6', feeTax:10, fixed:0.40, pack:100, shipCharge:15, usTaxRate:8,
  baseProfit:600, linkRate:9, saleRate:9, targetMode:'auto', taxRefund:true, stampDisc:true, dutyShip:false, mwShipFee:176 };
const S=W.pricingS(ST,160.36);

console.log('=== ① 決まり（shared/pricing.js）===');
ok(PR.originCode('Japan')==='JP'&&PR.originCode(' japan ')==='JP'&&PR.originCode('China')==='CN'&&PR.originCode('Taiwan')==='OT'&&PR.originCode('')==='','★原産国の値 → JP／CN／OT／空');
ok(PR.originOf('','139973')==='JP'&&PR.originOf('','261068')===''&&PR.originOf('China','139973')==='CN','★★原産国なし：ゲームソフトのカテゴリ（139973）は Japan・ほかは今までの計算・入っていればその国');
const SJ=PR.forOrigin(S,'JP',true);
ok(SJ.usDutyRate===0&&SJ.usDutyFixed===799&&S.usDutyRate===undefined,'★★★Japan：関税 0%・Zonos 手数料 ¥799（元の設定は変えない）');
ok(PR.forOrigin(S,'CN')===S&&PR.forOrigin(S,'')===S,'★★China・原産国なしは今までの計算のまま（同じ設定）');
const pOld=PR.priceFor(S,10000,150,0), pJ=PR.priceFor(SJ,10000,150,0), pC=PR.priceFor(PR.forOrigin(S,'CN'),10000,150,0);
console.log('   仕入れ ¥10,000：今まで $'+pOld.price+'・Japan $'+pJ.price+'・China $'+pC.price);
ok(pJ.price<pOld.price&&pC.price===pOld.price,'★★★推奨売値：Japan は下がる・China は変わらない');
const mJ=PR.model(SJ,{ cost:10000, weight:150, flat:0 });
ok(Math.round(mJ.zoneProfit(pJ.price,4).duty)===799,'★米国あての関税は手数料 ¥799 だけ');
const e1=PR.usDutyEst(S,30149,'CN'), e2=PR.usDutyEst(S,30149,'JP',true), e3=PR.usDutyEst(S,30149,'');
ok(e1.duty===3769&&e1.total===Math.round(30149*0.1374+562)&&e1.fee===e1.total-e1.duty,'★★見込み（China）：関税 12.5%＋手数料（合わせて 13.74%＋¥562）');
ok(e2.duty===0&&e2.fee===799&&e2.total===799&&e3.total===e1.total,'★★見込み（Japan）：関税 0・手数料 ¥799／原産国なしは今までの計算');
ok(PR.forOrigin(Object.assign({},S,{ zonosJpFee:257 }),'JP',true).usDutyFixed===257,'⚙ zonosJpFee があればその額（既定 ¥799・割引は見込まない）');

console.log('\n=== ② Worker：原産国の決め方 ===');
ok(W.originOfRow({ cat:'139973', origin:'' },null)==='JP'&&W.originOfRow({ cat:'139973', origin:'China' },null)==='CN','★★ship_cat の控え：ゲームソフトで空なら Japan・入っていればその国');
ok(W.originOfRow(null,{ kishu:'NS' })==='JP'&&W.originOfRow(null,{ kishu:'HD' })===''&&W.originOfRow({ cat:'261068', origin:'' },{ kishu:'NS' })==='','★カテゴリがまだ分からない W- は MW の機種（ソフト）で Japan・カテゴリが分かっていればそれ');
ok(W.originS(S,{ dutyOrigin:'off' },{ cat:'139973' },null)===S&&W.originS(S,ST,{ cat:'139973' },null).usDutyRate===0,'★⚙「原産国で関税を分ける」切なら今までの計算');

console.log('\n=== ③ duty look：原産国を読んで、推奨売値が下がる品を社内の Discord に ===');
let posts=[], calls=[];
const listings=[
  { id:'300000000001', cat:'139973', origin:'Japan', title:'Game JP' },
  { id:'300000000002', cat:'139973', origin:'', title:'Game NoOrigin' },
  { id:'300000000003', cat:'261068', origin:'China', title:'Figure CN' },
  { id:'300000000004', cat:'139973', origin:'Japan', title:'Game Held' },
  { id:'300000000005', cat:'171831', origin:'Japan', title:'Pouch' },
];
const esc=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const itemX=(x)=>'<Item><ItemID>'+x.id+'</ItemID><ListingType>FixedPriceItem</ListingType><PrimaryCategory><CategoryID>'+x.cat+'</CategoryID><CategoryName>x</CategoryName></PrimaryCategory>'
  +'<SellingStatus><ListingStatus>Active</ListingStatus></SellingStatus><SKU>E-'+x.id+'</SKU><Title>'+esc(x.title)+'</Title><ItemSpecifics>'
  +(x.origin?'<NameValueList><Name>Country of Origin</Name><Value>'+x.origin+'</Value></NameValueList>':'')+'</ItemSpecifics></Item>';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{}, body=String(o.body||'');
  if(/discord/.test(url)){ posts.push(body); return new Response(null,{status:204}); }
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const name=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    calls.push(name);
    if(name==='GetSellerList'){
      const pg=Number((/<PageNumber>(\d+)/.exec(body)||[])[1]||1);
      return new Response('<GetSellerListResponse><Ack>Success</Ack><PaginationResult><TotalNumberOfPages>1</TotalNumberOfPages><TotalNumberOfEntries>'+listings.length+'</TotalNumberOfEntries></PaginationResult>'
        +'<HasMoreItems>false</HasMoreItems><ItemArray>'+(pg===1?listings.map(itemX).join(''):'')+'</ItemArray><PageNumber>'+pg+'</PageNumber></GetSellerListResponse>',{ status:200 });
    }
    throw new Error('書き込みの呼び出しはしない: '+name);
  }
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},ST,{ dutyKinds:'171831 pouch 0.25 W2000-MW-POUCH 25' }) })).run();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('fx.usdjpy',?1,'x')`).bind(JSON.stringify({ rate:160.36, at:new Date().toISOString() })).run().catch(()=>{});
for(const [n,x] of listings.entries()){
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,cost_yen,updated_at)
    VALUES (?1,'new','ebay',?2,?3,?4,1,99.99,150,10000,'x')`).bind('B0DUTY000'+n,x.title,x.id,'E-'+x.id).run();
}
await env.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES ('300000000004','手で直した','x','x')`).run();
let r=await W.jobDutyLookTick(env,false,Date.now());
ok(r.phase==='scanned'&&posts.length===0,'★★印が無い回（20時間ごと）は原産国を読むだけ・知らせない');
const sc=await env.DB.prepare(`SELECT item_id,cat,origin,title FROM ship_cat ORDER BY item_id`).all();
ok(sc.results.length===5&&sc.results[0].origin==='Japan'&&sc.results[1].origin===''&&sc.results[2].origin==='China'&&sc.results[0].title==='Game JP','★★ship_cat に カテゴリ・原産国・英題 を控える');
r=await W.jobDutyLookTick(env,false,Date.now());
ok(r.skip==='fresh','★20時間たつまでは読み直さない');
posts=[];
r=await W.jobDutyLookTick(env,true,Date.now());
console.log('   '+JSON.stringify(r));
const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.DUTY_LOOK_LAST).first()).v);
console.log('   '+JSON.stringify({ n:last.n, jp:last.jp, cn:last.cn, none:last.none, down:last.down, rule:last.rule, held:last.held, ids:last.rows.map((x)=>x.item_id.slice(-4)) }));
ok(r.phase==='done'&&last.down===2&&last.rows.map((x)=>x.item_id).sort().join()==='300000000001,300000000002','★★★推奨売値が下がるのは Japan（原産国なしのゲームソフトを含む）だけ');
ok(last.rule===1&&last.held===1,'★★関税の高い種類と手で直した出品は一覧に入れない');
ok(last.rows.every((x)=>x.rec<x.old&&x.now===99.99),'★新しい推奨売値＜今の推奨・今の売値も出す');
const txt=posts.join('\n');
ok(posts.length>=1&&/300000000001/.test(txt)&&/Game JP/.test(txt)&&/\$99\.99/.test(txt),'★★社内の Discord に ItemID・英題・今の売値・新しい推奨売値');
ok(calls.every((c)=>c==='GetSellerList'),'★★★eBay には読むだけ（売値は変えない）');
{
  const { dutyLookText }=await import('../proxy-sync/d1-diag.mjs');
  const lv=(await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.DUTY_LOOK_LAST).first()).v;
  const dt=dutyLookText('',lv).join('\n');
  console.log('   '+dt);
  ok(/下がる品 2件/.test(dt)&&!/3000000000|Game JP|99\.99/.test(dt),'★★Actions のログには件数だけ（ItemID・英題・売値は出さない）');
}

console.log('\n=== ④ 発送記録の実際の関税と見込みの突き合わせ ===');
const dj=W.dutyRealJudge(PR.usDutyEst(S,16036,'JP',true),2800);
ok(dj.bad&&dj.kind==='jp_duty','★★★Japan 扱いの品に関税がかかった（¥799 の見込みに ¥2,800）→ 知らせる');
ok(!W.dutyRealJudge(PR.usDutyEst(S,16036,'JP',true),799).bad&&!W.dutyRealJudge(PR.usDutyEst(S,16036,'JP',true),850).bad,'★Japan：手数料だけ（¥799 前後）は知らせない');
const ec=PR.usDutyEst(S,16036,'CN');
ok(!W.dutyRealJudge(ec,ec.total+100).bad&&W.dutyRealJudge(ec,ec.total+1500).bad&&W.dutyRealJudge(ec,799).kind==='low','★★China：見込みに近ければ知らせない・大きくずれたら知らせる');
await env.DB.prepare(`INSERT INTO ship (order_id,state,tracking,duty,usd,country,done_at,at,created_at) VALUES ('11-00001-00001','done','EZ1',2800,100,'US',?1,?1,?1)`).bind(new Date().toISOString()).run();
await env.DB.prepare(`INSERT INTO ship (order_id,state,tracking,duty,usd,country,done_at,at,created_at) VALUES ('11-00002-00002','done','EZ2',799,100,'US',?1,?1,?1)`).bind(new Date().toISOString()).run();
await env.DB.prepare(`INSERT INTO ship (order_id,state,tracking,duty,usd,country,done_at,at,created_at) VALUES ('11-00003-00003','done','EZ3',900,100,'DE',?1,?1,?1)`).bind(new Date().toISOString()).run();
for(const [oid,id] of [['11-00001-00001','300000000001'],['11-00002-00002','300000000002']])
  await env.DB.prepare(`INSERT INTO orders (channel,order_id,line_id,sku,qty,amount,currency,ordered_at,status,created_at) VALUES ('ebay',?1,'1',?2,1,100,'USD','x','x','x')`).bind(oid,'E-'+id).run();
posts=[];
r=await W.jobDutyRealTick(env,Date.now());
console.log('   '+JSON.stringify({ n:r.n, bad:r.bad, rows:(r.rows||[]).map((x)=>x.order+':'+x.kind+':'+x.origin+':'+x.est) }));
ok(r.n===2&&r.bad===1&&r.rows[0].order==='11-00001-00001'&&r.rows[0].kind==='jp_duty'&&r.rows[0].origin==='JP','★★★米国あてだけ見る・Japan 扱いなのに関税がかかった注文を知らせる');
ok(posts.length===1&&/Japan 扱いなのに関税がかかった/.test(posts[0])&&/300000000001/.test(posts[0]),'★★社内の Discord に注文・ItemID・払った額・見込み');
posts=[];
r=await W.jobDutyRealTick(env,Date.now());
ok(r.n===0&&posts.length===0,'★★同じ注文は二度知らせない');

console.log('\n=== ⑤ 作業 PC で先に出す品（compete prio → mw.prio → /mw/list）===');
ok(competeArg('compete prio AbC_-=').op==='prio','★「compete prio <暗号文>」を受け付ける');
const pv=competePrioOf({ prio:[{ jan:'4560221911548', total:74.06 },{ jan:'bad', total:5 },{ jan:'4902370554380', total:0 },{ jan:'4902370554410', total:80 }] },'2026-12-14T00:00:00.000Z');
ok(pv.rows.length===2&&pv.rows[0].jan==='4560221911548'&&pv.rows[0].total===74.06&&pv.until==='2026-12-28T00:00:00.000Z','★★JAN（8桁か13桁）と相手の売値（総額$）だけ・既定は14日');
await env.DB.prepare(competePrioSql(pv)).run();
const g=await W.mwPrioGet(env,Date.parse('2026-12-20T00:00:00.000Z'));
ok(g&&g.n===2&&g.by['4902370554410']===80,'★★pj-sync が mw.prio を読む');
ok((await W.mwPrioGet(env,Date.parse('2026-12-29T00:00:00.000Z')))===null,'★★期限を過ぎたら使わない（古い相手の売値で出さない）');
ok(MW_PRIO_KEY===W.MW_PRIO_KEY,'D1 の鍵の名前はそろえる');

console.log('\n=== ⑥ 古い画面には出品用の写真を渡さない（8.226）===');
{
  const J='4902370550467';
  await env.DB.prepare(`INSERT INTO mw_img (jan,pos,mw_id,src,url,w,h,long_px,bytes,ct,ok,err,at) VALUES (?1,0,'1','s','https://img/1.jpg',600,600,600,1,'image/jpeg',1,'','x')`).bind(J).run();
  const u=(q)=>new URL('https://x/mw/img?jan='+J+q);
  const o=await W.mwImgGet(env,u('')), o2=await W.mwImgGet(env,u('&app=473')), n=await W.mwImgGet(env,u('&app='+W.MW_IMG_APP_MIN));
  ok(o.error==='old_app'&&o.rows.length===0&&o2.error==='old_app','★★★版の印が無い・古い版（直しの前）の画面には写真を渡さない（出品リストに入らない）');
  ok(n.ok&&n.rows.length===1&&W.MW_IMG_APP_MIN===474,'★★新しい版（v474）なら今までどおり');
}

T.done();
