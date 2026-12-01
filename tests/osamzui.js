/* 画面：海外向け（os-）の仕入れ値は MW と Amazon の安い方（8.140・カジの決定）

   ① ⚙「MW 仕入れの品を出すのは、値段が Amazon の最安値の ◯% 以下のとき」（既定 120・pj-sync にも送る）
   ② 書き出し（Shopify 用CSV だけ・「Shopify にも出す」）：Amazon の最安値（出品リストに入れたときの値）で決め、
      MW 仕入れで◯%を超える品は下書き。pj-sync に Amazon の最安値・仕入れの元・出すかを控える
   ③ 値段だけの CSV（/os/px）：Amazon の最安値と比べる・下書きにする品は Status＝draft
   ④ 12/1 に入れた CSV の控え（localStorage __osfix_20261201）と照合し、pj-sync に控える
   ⑤ 発送待ちの明細に「Amazon で仕入れる」 */
const { harness, openCsvBoxes } = require('./lib');
const OSN = require('../shared/osscsv.js');
const T = harness('画面：os- の仕入れ値は MW と Amazon の安い方（8.140）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('osProfitEbay').checked=false; $('osProfitBase').value='500'; $('osProfitRate').value='10';
  $('osPayPct').value='3.6'; $('osShipFee').value='176'; $('osPackFee').value='50'; $('osStatus').value='active';
  window.__dl=[]; window.__q=[];
  window.csvDownload=(name,text)=>{ window.__dl.push({ name:name, text:text }); return true; };
  window.fetch=async(u,i)=>{
    const url=String(u), b=(i||{}).body, m=String((i||{}).method||'GET');
    const res=(x)=>new Response(JSON.stringify(x),{status:200});
    if(/\/os\/px/.test(url)){ window.__q.push({ u:'ospx', m:m, b:b?JSON.parse(String(b)):null }); return m==='POST'?res({ ok:true, n:(JSON.parse(String(b||'{}')).items||[]).length }):res(window.__px||{ ok:true, rows:[] }); }
    if(/\/os\/put/.test(url)){ const bb=JSON.parse(String(b||'{}')); window.__q.push({ u:'osput', b:bb }); return res({ ok:true, n:(bb.items||[]).length }); }
    if(/\/whoami/.test(url))return res({ok:true,role:'admin',staff_key_set:true});
    return res({ ok:true });
  };
  syncRole='admin'; roleApply();
  const mk=(i,x)=>Object.assign({
    id:'w'+i, src:'mw', sku:'', jan:'490237055000'+i, asin:'B0OS0000'+i,
    titleJa:'商品'+i, titleEn:'Game Title '+i, cat:'139973', catFixed:true,
    condId:1000, condSrc:'MW（新品）', descHtml:'<div><p>x</p></div>', qty:1,
    cost:3476, wRaw:150, weight:210, wManual:true, rows:1,
    dropship:true, buySource:'mw', mwSha:'いろは商会', mwKishu:'NS',
    mwStock:12, mwWholesale:3000, mwShipDays:0, osOn:true, osAt:'', expAt:'',
    cartOnly:false, looseOnly:false, forceEbay:false, oneOff:false, oneOffSet:true,
    pics:[{url:'https://img.example.jp/'+i+'-a.jpg'}], itemId:'', price:49.99, floor:30,
    titleStatus:'', titleCands:[], titleNote:'', titleManual:false,
    specs:{ gameName:'Game Title '+i, platform:'Nintendo Switch', publisher:'Nintendo' } },x||{});
  csvList=[mk(1,{ amzLowAmz:3000 }),        // Amazon 仕入れ
           mk(2,{ amzLowAmz:3600 }),        // MW 仕入れ・120% 超え → 下書き
           mk(3,{ amzLowAmz:3800 }),        // MW 仕入れ・120% 以下 → 出す
           mk(4,{})];                       // Amazon が分からない → 今の式
  csvSaveList();
  switchTab('D'); csvRender();
});
await openCsvBoxes(p);

console.log('=== ① ⚙ ===');
{
  const t=await p.evaluate(()=>({ v:$('osAmzPct').value, o:osOpt().amzPct,
    saved:ADV_SUB.indexOf('osAmzPct')>=0&&CSV_CFG_IDS.indexOf('osAmzPct')>=0, note:$('osAmzPctNote').textContent }));
  ok(t.v==='120'&&t.o===120&&t.saved,'★★★⚙「Amazon の最安値の ◯% 以下」（既定 120・⚙の控えと pj-sync の両方）');
  ok(/MW と Amazon の安い方/.test(t.note)&&/下書き/.test(t.note)&&/今の式のまま/.test(t.note),'★★決め方の説明');
}

console.log('=== ② 書き出し（Shopify 用CSV だけ）===');
{
  await p.evaluate(()=>{ window.__dl=[]; window.__q=[]; csvOsOnlyRun(); });
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>{
    const csv=(window.__dl[0]||{}).text||'';
    const a=csvParse(csv), h=a[0]||[], ix=(k)=>h.indexOf(k);
    const rows=a.slice(1).filter((r)=>r[ix('Variant Price')]);
    return { rows:rows.map((r)=>r[ix('Handle')].slice(-1)+':'+r[ix('Variant Price')]+':'+r[ix('Status')]),
             put:(window.__q.filter((x)=>x.u==='osput')[0]||{}).b };
  });
  console.log('   '+t.rows.join(' '));
  const P=(w,a,o)=>OSN.pxOf({ wholesale:w, amzLow:a },o);
  const o=await p.evaluate(()=>osOpt());
  const want=[ '1:'+P(3000,3000,o).price+':active', '2:'+P(3000,3600,o).price+':draft', '3:'+P(3000,3800,o).price+':active', '4:'+P(3000,0,o).price+':active' ];
  ok(JSON.stringify(t.rows)===JSON.stringify(want),'★★★Amazon 仕入れ・MW 仕入れ（120%超えは下書き）・Amazon が分からない品の値段と状態');
  const it=((t.put||{}).items||[]).map((x)=>x.src+':'+x.live+':'+x.amz_low).join();
  ok(it==='amz:1:3000,mw:0:3600,mw:1:3800,mw:1:0','★★pj-sync に Amazon の最安値・仕入れの元・出すかを控える');
}

console.log('=== ③ 値段だけの CSV ===');
{
  await p.evaluate(()=>{ window.__dl=[]; window.__q=[];
    const sh=(t)=>({ live:true, status:'ACTIVE', on:true, title:t });
    window.__px={ ok:true, shop_ok:true, rows:[
      { jan:'4902370550001', handle:'os-4902370550001', name:'G1', price:4519, wholesale:3000, now_px:3000, amz_low:3000, shop:sh('G1') },
      { jan:'4902370550002', handle:'os-4902370550002', name:'G2', price:4519, wholesale:3000, now_px:3000, amz_low:3600, shop:sh('G2') },
      { jan:'4902370550003', handle:'os-4902370550003', name:'G3', price:4519, wholesale:3000, now_px:3000, amz_low:3800, shop:sh('G3') } ] };
    try{ osPxPendSet(null); }catch(e){} });
  await p.evaluate(()=>csvOsPxGo());
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>({ csv:(window.__dl[0]||{}).text||'', note:$('csvOsPxNote').textContent }));
  console.log('   '+t.csv.replace(/\n/g,' | '));
  ok(/os-4902370550001,G1,[^\n]*,3994,active/.test(t.csv),'★★★Amazon の最安値のほうが安ければ Amazon で値段を出し直す（元の式に戻さない）');
  ok(/os-4902370550002,G2,[^\n]*,4519,draft/.test(t.csv)&&!/os-4902370550003/.test(t.csv),'★★★値段が同じでも下書きにする品は入れる（Status＝draft）・変わらない品は入れない');
  ok(/下書き/.test(t.note),'★下書きにする件数を出す');
}

console.log('=== ④ 12/1 の控えと照合 ===');
{
  const t=await p.evaluate(async()=>{
    const P=(w,a)=>PJ_OSSCSV.pxOf({ wholesale:w, amzLow:a },osOpt()).price;
    const csv='Handle,Title,Variant Price,Status\n'
      +'os-4902370550001,G1,'+P(3000,3000)+',active\n'
      +'os-4902370550002,G2,'+P(3000,3600)+',draft\n'
      +'os-4902370550003,G3,'+(P(3000,3800)+10)+',active\n'
      +'os-4902370550004,G4,'+P(3000,0)+',draft\n'
      +'os-4902370550004,,,\n'
      +'os-4902370559999,G9,5000,active\n';
    localStorage.setItem('__osfix_20261201',csv);
    window.__q=[];
    const r=csvOsChkGo();
    await csvOsChkSave();
    return { fix:r.fix, act:r.act, draft:r.draft, seen:r.seen, same:r.same, px:r.pxNg.length, st:r.stNg.length, src:r.src,
             note:$('csvOsChkNote').textContent, post:(window.__q.filter((x)=>x.u==='ospx'&&x.m==='POST')[0]||{}).b };
  });
  console.log('   '+t.note.replace(/\s+/g,' ').slice(0,260));
  ok(t.fix===5&&t.act===3&&t.draft===2&&t.seen===4&&t.same===2&&t.px===1&&t.st===1,'★★★控え（出す／下書き）と新しい式を突き合わせる（同じ・値段が違う・状態が違う・リストに無い）');
  ok(t.src.amz===1&&t.src.mw===1&&t.src.none===1,'★★新しい式で出す品の内訳（MW・Amazon 仕入れ・Amazon データなし）');
  const it=((t.post||{}).items||[]);
  ok(it.length===4&&it.filter((x)=>x.jan==='4902370550002')[0].live===0&&it.filter((x)=>x.jan==='4902370550003')[0].price===((await p.evaluate(()=>PJ_OSSCSV.pxOf({ wholesale:3000, amzLow:3800 },osOpt()).price))+10),
     '★★★「pj-sync に控える」は控えの値段と状態（ストアに入れた値）を送る');
}

console.log('=== ④b 照合：リストに無い控えの品を出す（8.142）===');
{
  const t=await p.evaluate(()=>{ csvOsChkGo(); return $('csvOsChkNote').textContent; });
  ok(/照合できない控え 1件：os-4902370559999（G9） ¥5,000・active/.test(t),'★★★出品リストに行が無い控えの品（Handle・題名・値段・状態）を出す');
}

console.log('=== ④c 新しい式で入れ直す（8.142）===');
{
  const t=await p.evaluate(async()=>{
    const P=(w,a)=>PJ_OSSCSV.pxOf({ wholesale:w, amzLow:a },osOpt()).price;
    localStorage.setItem('__osfix_20261201','Handle,Title,Variant Price,Status\n'
      +'os-4902370550001,Shop G1,1000,active\n'
      +'os-4902370550002,Shop G2,'+P(3000,3600)+',active\n'
      +'os-4902370550003,Shop G3,'+P(3000,3800)+',active\n');
    window.__q=[]; window.__dl=[];
    const r=csvOsRedoPlanGo();
    const plan=$('csvOsRedoNote').textContent;
    csvOsRedoCsvGo();
    await csvOsRedoDoneGo();
    return { n:r.go.length, act:r.act, draft:r.draft, amz:r.why.amz, big:r.big.map((x)=>x.h+':'+x.was+'>'+x.now), miss:r.miss, pxCh:r.pxCh, stCh:r.stCh, plan,
             csv:(window.__dl[0]||{}).text||'', put:(window.__q.filter((x)=>x.u==='osput')[0]||{}).b, note:$('csvOsRedoNote').textContent };
  });
  console.log('   '+t.plan.replace(/\s+/g,' ').slice(0,220));
  ok(t.n===3&&t.act===2&&t.draft===1&&t.amz===1&&t.miss===1,'★★★入れ直すのは控えにある品だけ・出す／下書きの件数（下書きの理由）・Shopify にまだ無い品は入れない');
  ok(t.big.length===1&&/^os-4902370550001:1000>\d+$/.test(t.big[0])&&t.pxCh===1&&t.stCh===1,'★★★値段が ¥500 以上変わる品の一覧・値段と状態が変わる件数');
  ok(/os-4902370550001,Shop G1,[^\n]*,active/.test(t.csv)&&/os-4902370550002,Shop G2,[^\n]*,draft/.test(t.csv),'★★入れ直す CSV（題名は控えのまま・状態は新しい式）');
  const it=((t.put||{}).items||[]);
  ok(it.length===3&&it.every((x)=>x.src&&(x.live===0||x.live===1))&&/3件控えました/.test(t.note),'★★★読み込んだら pj-sync に値段・出すか・仕入れの元を控える');
}

console.log('=== ⑤ 発送待ちの「Amazon で仕入れる」===');
{
  const h=await p.evaluate(()=>shipRowHtml({ order_id:'1-1', lines:[
    { title:'A', qty:1, sku:'W-4902370550001', drop:true, jan:'4902370550001', item_id:'1', buy_pick:'amz', buy_amz:3000, buy_mw:3476, buy_from:'note' },
    { title:'B', qty:1, sku:'W-4902370550002', drop:true, jan:'4902370550002', item_id:'2', buy_pick:'mw', buy_mw:3476, buy_from:'now' }],
    state:'todo' }).replace(/<[^>]+>/g,''));
  ok(/Amazon で仕入れる（最安値 ¥3,000・MW ¥3,476）/.test(h)&&/MW で仕入れる（¥3,476）/.test(h),'★★★発送待ちの明細に「Amazon で仕入れる」・MW で仕入れる');
}
await T.done();
})();
