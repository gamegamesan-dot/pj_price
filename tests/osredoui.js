/* 画面：入れ直しの予定は「いちばん新しい値」（8.143・v396・カジの報告）

   ② 予定を見る：Amazon の最安値は pj-sync（/os/latest）のいちばん新しい値。取れていない品だけ出品リストの値（件数を出す）
      卸値も pj-sync の取り込み。MW から消えた品は下書き。比べる元はいまの Shopify の値段・状態（読めなければ 12/1 の控え）
      ¥500 以上変わる件数（直す前の数え方の件数も）。出品リストに行が無い控えの品も pj-sync の値で入れる（/os/px）
      pj-sync が読めなければ CSV を作らせない（v395 の守り） */
const { harness, openCsvBoxes } = require('./lib');
const T = harness('画面：入れ直しの予定はいちばん新しい値（8.143・v396）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('osProfitEbay').checked=false; $('osProfitBase').value='600'; $('osProfitRate').value='9';
  $('osPayPct').value='3.6'; $('osShipFee').value='176'; $('osPackFee').value='50'; $('osStatus').value='active';
  window.__dl=[]; window.__q=[]; window.__lat=null;
  window.csvDownload=(name,text)=>{ window.__dl.push({ name:name, text:text }); return true; };
  window.fetch=async(u,i)=>{
    const url=String(u), b=(i||{}).body, m=String((i||{}).method||'GET');
    const res=(x)=>new Response(JSON.stringify(x),{status:200});
    const bb=b?JSON.parse(String(b)):null;
    if(/\/os\/latest/.test(url)){ window.__q.push({ u:'latest', b:bb }); if(!window.__lat)return new Response('{}',{status:500});
      return res({ ok:true, shop_ok:window.__lat.shop_ok!==false, rows:(bb.jans||[]).map((j)=>window.__lat.rows[j]||{ jan:j, wholesale:0, stock:0, mw_live:0, amz_low:0, shop:null }) }); }
    if(/\/os\/px/.test(url)){ window.__q.push({ u:'ospx', b:bb }); return res({ ok:true, n:(bb.items||[]).length }); }
    if(/\/os\/put/.test(url)){ window.__q.push({ u:'osput', b:bb }); return res({ ok:true, n:(bb.items||[]).length }); }
    if(/\/whoami/.test(url))return res({ok:true,role:'admin',staff_key_set:true});
    return res({ ok:true });
  };
  syncRole='admin'; roleApply();
  const mk=(i,x)=>Object.assign({
    id:'w'+i, src:'mw', sku:'', jan:'490237055010'+i, asin:'B0OS0010'+i,
    titleJa:'商品'+i, titleEn:'Game Title '+i, cat:'139973', catFixed:true,
    condId:1000, condSrc:'MW（新品）', descHtml:'<div><p>x</p></div>', qty:1,
    cost:3476, wRaw:150, weight:210, wManual:true, rows:1,
    dropship:true, buySource:'mw', mwSha:'いろは商会', mwKishu:'NS',
    mwStock:12, mwWholesale:3000, mwShipDays:0, osOn:true, osAt:'', expAt:'',
    cartOnly:false, looseOnly:false, forceEbay:false, oneOff:false, oneOffSet:true,
    pics:[{url:'https://img.example.jp/'+i+'-a.jpg'}], itemId:'', price:49.99, floor:30,
    titleStatus:'', titleCands:[], titleNote:'', titleManual:false,
    specs:{ gameName:'Game Title '+i, platform:'Nintendo Switch', publisher:'Nintendo' } },x||{});
  csvList=[mk(1,{ amzLowAmz:8000 }),        // 出品リストは古い Amazon（高い）→ 新しい最安値で Amazon 仕入れ
           mk(2,{ amzLowAmz:3600 }),        // 新しい値が取れていない → 出品リストの値（MW・120%超えで下書き）
           mk(3,{ amzLowAmz:3800 }),        // 卸値が pj-sync で変わった
           mk(4,{}),                        // MW から消えた → 下書き
           mk(5,{})];                       // 控えに無い（Shopify にまだ無い）
  csvSaveList();
  switchTab('D'); csvRender();
});
await openCsvBoxes(p);

const FIX=async(rows)=>p.evaluate((rows)=>{
  localStorage.setItem('__osfix_20261201','Handle,Title,Variant Price,Status\n'+rows.join('\n')+'\n'); },rows);

console.log('=== ② 予定を見る（いちばん新しい値）===');
{
  const t=await p.evaluate(async()=>{
    const o=osOpt(), P=(w,a)=>PJ_OSSCSV.pxOf({ wholesale:w, amzLow:a },o).price;
    localStorage.setItem('__osfix_20261201','Handle,Title,Variant Price,Status\n'
      +'os-4902370550101,Shop G1,'+P(3000,8000)+',active\n'
      +'os-4902370550102,Shop G2,'+P(3000,3600)+',draft\n'
      +'os-4902370550103,Shop G3,'+P(3000,3800)+',active\n'
      +'os-4902370550104,Shop G4,'+P(3000,0)+',active\n'
      +'os-4570101051127,Shop Lux,4961,active\n'
      +'os-4902370550109,Shop Gone,3000,active\n');
    const sh=(pr,st)=>({ status:st||'ACTIVE', title:'', on:true, price:pr });
    window.__lat={ rows:{
      '4902370550101':{ jan:'4902370550101', wholesale:3000, stock:5, mw_live:1, amz_low:2787, amz_at:'2026-12-01', shop:sh(P(3000,8000)+1) },
      '4902370550102':{ jan:'4902370550102', wholesale:3000, stock:5, mw_live:1, amz_low:0, shop:sh(P(3000,3600),'DRAFT') },
      '4902370550103':{ jan:'4902370550103', wholesale:2000, stock:5, mw_live:1, amz_low:3800, shop:null },
      '4902370550104':{ jan:'4902370550104', wholesale:0, stock:0, mw_live:0, amz_low:0, shop:sh(P(3000,0)) },
      '4570101051127':{ jan:'4570101051127', wholesale:2600, stock:2, mw_live:1, amz_low:0, shop:sh(4961) },
      '4902370550109':{ jan:'4902370550109', wholesale:0, stock:0, mw_live:0, amz_low:0, shop:{ status:'MISSING', title:'', on:false, price:0 } } } };
    window.__q=[]; window.__dl=[];
    const r=await csvOsRedoPlanGo();
    const plan=$('csvOsRedoNote').textContent;
    const lat=(window.__q.filter((x)=>x.u==='latest')[0]||{}).b;
    csvOsRedoCsvGo();
    await csvOsRedoDoneGo();
    const go={}; r.go.forEach((x)=>{ go[x.jan]=x; });
    return { r:{ n:r.go.length, act:r.act, draft:r.draft, why:r.why, amzNew:r.amzNew, amzOld:r.amzOld, amzNone:r.amzNone,
                 mwNew:r.mwNew, mwGone:r.mwGone, base:r.base, noRow:r.noRow, shopMissing:r.shopMissing, miss:r.miss, big:r.big, bigOld:r.bigOld },
             g1:go['4902370550101'], g3:go['4902370550103'], g4:go['4902370550104'], lux:go['4570101051127'],
             want:{ g1:P(3000,2787), g3:P(2000,3800), lux:P(2600,0) }, plan, lat,
             csv:(window.__dl[0]||{}).text||'', put:(window.__q.filter((x)=>x.u==='osput')[0]||{}).b,
             px:(window.__q.filter((x)=>x.u==='ospx')[0]||{}).b, note:$('csvOsRedoNote').textContent };
  });
  console.log('   '+t.plan.replace(/\s+/g,' ').slice(0,420));
  ok(t.lat&&t.lat.jans.length===6&&t.lat.jans.indexOf('4570101051127')>=0,'★★控えの JAN をぜんぶ pj-sync（/os/latest）に聞く');
  ok(t.g1.price===t.want.g1&&t.g1.live&&t.g1.put.src==='amz'&&t.g1.put.amz_low===2787,'★★★Amazon の判定と値段は、いちばん新しい最安値（出品リストの古い値でない）');
  ok(t.r.amzNew===2&&t.r.amzOld===1&&t.r.amzNone===2&&/新しい値が取れず出品リストの値で代えた 1件/.test(t.plan),'★★★新しい値が取れていない品だけ出品リストの値を使い、その件数を出す');
  ok(t.g3.price===t.want.g3&&t.g3.put.wholesale===2000&&t.r.mwNew===4,'★★卸値も pj-sync の取り込み（いちばん新しい値）');
  ok(t.g4.live===false&&t.r.mwGone===1&&t.r.why.stock===1,'★★MW から消えた品は在庫なし（下書き）');
  ok(t.r.base.shop===4&&t.r.base.fix===1&&/いまの Shopify の値段 4件/.test(t.plan),'★★比べる元はいまの Shopify の値段（読めなければ 12/1 の控え）');
  ok(t.r.shopMissing===1&&!t.r.big.some((x)=>/550109/.test(x.h))&&t.r.n===5,'★Shopify から消えている品は入れない');
  ok(t.r.miss===1,'★Shopify にまだ無い品（控えに無い）は入れない');
  ok(t.r.noRow===1&&t.lux&&t.lux.price===t.want.lux&&t.lux.live&&!t.lux.put&&t.lux.px&&t.lux.px.price===t.want.lux,'★★★出品リストに行が無い控えの品（os-4570101051127）も pj-sync の値で出す');
  ok(t.r.big.some((x)=>/550101/.test(x.h))&&t.r.bigOld>=0&&/¥500 以上変わる品 \d+件（直す前の数え方では \d+件）/.test(t.plan),'★★★¥500 以上変わる件数と、直す前の数え方の件数');
  ok(/os-4570101051127,Shop Lux,[^\n]*,active/.test(t.csv)&&/os-4902370550104,Shop G4,[^\n]*,draft/.test(t.csv)&&!/550109/.test(t.csv),'★★入れ直す CSV（行が無い品も入る・消えた品は入れない）');
  const it=((t.put||{}).items||[]), px=((t.px||{}).items||[]);
  ok(it.length===4&&px.length===1&&px[0].jan==='4570101051127'&&px[0].live===1&&!('qty' in px[0])&&/5件控えました/.test(t.note),'★★★控える：行がある品は /os/put・無い品は /os/px（数量は推測しない）');
}

console.log('=== ② b pj-sync が読めないとき ===');
{
  const t=await p.evaluate(async()=>{ window.__lat=null; window.__dl=[]; const r=await csvOsRedoPlanGo(); const dis=$('csvOsRedoCsv').disabled; csvOsRedoCsvGo();
    return { latOk:r.latOk, n:r.go.length, amzOld:r.amzOld, dis, dl:window.__dl.length, note:$('csvOsRedoNote').textContent }; });
  ok(!t.latOk&&t.n===6&&t.amzOld===3&&/pj-sync から新しい値を読めませんでした/.test(t.note),'★★pj-sync が読めなければ、出品リストの値と控えで出す（そう書く）');
  ok(t.dis&&t.dl===0&&/CSV を作りません/.test(t.note),'★★★そのときは古い値のまま CSV を作らせない（v395 の守り）');
}

await T.done();
})();
