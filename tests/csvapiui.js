/* 画面：API で出品した行が「出品CSV」タブで出品前と同じ扱いのまま（8.191・カジの報告）

   起きたこと：Red Pyramid Thing（SKU D-B0H68HLR6J-N-2612071903）を「スマホで出品」から API で出品し、eBay に出ている
   （Item ID 168911038740・$84.81）のに、出品CSVタブの行に「相場未確認」「写真の切り替え待ち（アップロード結果を取り込むで切り替え）」が
   付いたままだった。API の出品には結果ファイルが無いので、切り替え待ちが消えない。
   ・API で出品した行は「出品済み（API）」・Item ID と eBay へのリンク。CSV 用の印・やることの件数から外す
   ・写真：出品の前に eBay（EPS）に上げた写真で出している。その URL（i.ebayimg.com）を行に入れ、切り替え待ちを出さない
   ・CSV の書き出しに絶対に入れない（まだ出品していないスマホで出品の行も）
   ・同じ ASIN・同じ状態で出品していない行（…2612071746 のような作りかけ）を知らせる。消すかはカジが選ぶ
   ・「すべての行を表示」では畳み、絞り込み「出品済み（API・スマホで出品）」で見る
   **実際の出品・編集はしない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：API で出品した行の出品CSVタブでの扱い（8.191）');
const ok = T.ok;
const ITEM='168911038740', SKU_API='D-B0H68HLR6J-N-2612071903', SKU_OLD='D-B0H68HLR6J-N-2612071746';
const EPS=['https://i.ebayimg.com/00/s/MTYwMFgxNjAw/z/AAA1/$_57.JPG','https://i.ebayimg.com/00/s/MTYwMFgxNjAw/z/AAA2/$_57.JPG'];
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(({ ITEM, SKU_API, SKU_OLD, EPS })=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k'; $('csvTitleApi').value='';
  window.__listed=0; window.__edits=[]; window.__dl=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/listed/.test(url)){ window.__listed++;
      return res({ ok:true, rows:[{ sku:SKU_API, item_id:ITEM, url:'https://www.ebay.com/itm/'+ITEM, eps:EPS, added_at:'2026-12-07T10:05:00.000Z', fmt:'fixed', price:84.81 }] }); }
    if(/ebay\/pics\/switch|\/direct\/add|\/revise|\/ebay\/revise/.test(url)){ window.__edits.push(url); return res({ ok:false }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  csvDownload=function(name,text){ window.__dl.push({ name, text:String(text) }); return true; };
  csvDownloadBlob=function(name,blob){ window.__dl.push({ name, text:'(zip)' }); return true; };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  const pic=(k)=>({ url:'https://img.example/i/20261207/0123abcd-4567-89ab-cdef-0123456789'+k+'.jpg', key:k, w:1600, h:1600 });
  const mk=(jan,sku,pics)=>{
    dpReset(); dp.jan=jan; dp.look={ ok:true, found:true, asin:'B0H68HLR6J', name:'ねんどろいど サイレントヒル2 レッドピラミッドシング', gram:320 };
    $('dpName').value='ねんどろいど サイレントヒル2 レッドピラミッドシング'; $('dpCost').value='6800'; $('dpCond').value='N';
    dpCatOpts('261068'); $('dpCat').value='261068'; $('dpGram').value='320'; $('dpTen').value='Nendoroid Silent Hill 2 Red Pyramid Thing Good Smile Japan';
    dp.pics=pics; dpPicRender(); dpMakeGo();
    const r=dpRow(); r.sku=sku; r.specs.origin='China'; r.descHtml=csvDescFor(r); csvSaveList(); return r.id;
  };
  /* 作りかけの行（17:46 に作って出品しなかった）と、出品した行（19:03・API）。 */
  window.__old=mk('4580590204010',SKU_OLD,[pic('01')]);
  window.__api=mk('4580590204010',SKU_API,[pic('11'),pic('12')]);
  const r=csvRowById(window.__api); r.itemId=ITEM; r.listedAt='2026-12-07T10:05:00.000Z'; r.dpPrice=0; csvSaveList();
  dpReset();
  /* せどりすとの普通の行（比べる用）。 */
  window.__norm=mk('4580590204027','',[pic('21')]);
  const n=csvRowById(window.__norm); n.src='sedori'; n.sku='hobby-20261201-N-B0NORMAL01-1200'; n.asin='B0NORMAL01'; n.titleEn='Nendoroid Another Test Figure Japan'; csvSaveList();   // 8.254 別の品なので英題も別
  dpReset();
  switchTab('D'); $('csvListBox').open=true; $('csvFilter').value='all'; csvRender();
},{ ITEM, SKU_API, SKU_OLD, EPS });
await p.waitForTimeout(300);

console.log('=== ① 168911038740 の行：出品済み（API）・Item ID・CSV 用の印は出さない ===');
{
  await p.evaluate(()=>{ $('csvFilter').value='apidone'; csvRender(); });
  const a=await p.evaluate((ITEM)=>{
    const card=document.querySelector('[data-row="'+window.__api+'"]'); const r=csvRowById(window.__api);
    return { card:!!card, badge:(card.querySelector('[data-badge]')||{}).textContent||'', api:(card.querySelector('[data-apirow]')||{}).textContent||'',
      href:(card.querySelector('[data-apirow] a')||{}).href||'', tg:(card.querySelector('[data-apirow] a')||{}).target||'', txt:card.textContent,
      wait:csvPicsWait(r), notes:csvNotes(r), opt:[].slice.call($('csvFilter').options).filter((o)=>o.value==='apidone').map((o)=>o.textContent)[0] };
  },ITEM);
  console.log('   '+JSON.stringify({ badge:a.badge, api:a.api.slice(0,90), opt:a.opt }));
  ok(a.card&&/出品済み（API）/.test(a.badge),'★★★「出品済み（API）」の印');
  ok(a.api.indexOf('Item ID '+ITEM)>=0&&a.href==='https://www.ebay.com/itm/'+ITEM&&a.tg==='_blank','★★★Item ID 168911038740 と eBay へのリンク');
  ok(!/相場未確認/.test(a.badge)&&!/相場未確認/.test(a.txt.split('相場（総額$）')[0]),'★★「相場未確認」は出さない');
  ok(!a.wait&&!/写真の切り替え待ち/.test(a.txt),'★★★「写真の切り替え待ち」は出さない');
  ok(a.notes.length===0&&/出品済み（API）/.test(a.txt),'CSV の注意は出さない・次にやることは「出品済み（API）」だけ');
  ok(/出品済み（API・スマホで出品）（1）/.test(a.opt),'絞り込み「出品済み（API・スマホで出品）」（1件）');
}

console.log('=== ② 写真：eBay 側の写真の URL（i.ebayimg.com）を行に入れる ===');
{
  const a=await p.evaluate(async()=>{ await csvApiSync(true); const r=csvRowById(window.__api);
    return { n:window.__listed, eps:r.picsEbay, e:r.picsEps, pics:r.pics.length, edits:window.__edits.length,
      api:(document.querySelector('[data-row="'+window.__api+'"] [data-apirow]')||{}).textContent||'' }; });
  console.log('   '+JSON.stringify(a));
  ok(a.n>=1&&a.eps.length===2&&a.eps.every((u)=>/^https:\/\/i\.ebayimg\.com\//.test(u))&&a.e===1,'★★★GET /direct/listed で eBay 保管の写真の URL を行に入れる（切り替え済みの印）');
  ok(/写真は eBay 保管（2枚）/.test(a.api),'カードに「写真は eBay 保管（2枚）」');
  ok(a.edits===0,'★★★出品を編集しない（写真の切り替え・Revise は呼ばない）');
  const pr=await p.evaluate(()=>{ const card=document.querySelector('[data-row="'+window.__api+'"]'); const r=csvRowById(window.__api);
    return { usd:r.listedUsd, api:(card.querySelector('[data-apirow]')||{}).textContent||'', bar:card.textContent }; });
  ok(pr.usd===84.81&&/売値 \$84\.81/.test(pr.api)&&/\$84\.81/.test(pr.bar),'★★売値は eBay に出している $84.81（推奨売値ではなく）');
  /* 出品したとき（dpAddApply）も同じ。 */
  const b=await p.evaluate(()=>{ const r={ id:'x', src:'direct', sku:'D-B0TESTXXXX-N-2612071999', pics:[{ url:'https://img.example/a.jpg' }] };
    dpAddApply(r,{ item_id:'256700000001', eps:['https://i.ebayimg.com/00/s/x/z/B1/$_57.JPG','https://evil.example/x.jpg'] });
    return { eps:r.picsEbay, e:r.picsEps, wait:csvPicsWait(r) }; });
  ok(b.eps.length===1&&b.e===1&&!b.wait,'★★出品したとき（API の返り）に eBay の写真の URL を控える（i.ebayimg.com のものだけ）');
  /* 販売連携タブ：D- の出品は切り替え待ちにしない・自動で切り替え直さない。 */
  const c=await p.evaluate(()=>{ const it={ ebay_item_id:'168911038740', ebay_sku:'D-B0H68HLR6J-N-2612071903', pics_eps:0, ebay_qty:1, fba_available:0, ebay_start:new Date().toISOString() };
    const old=syncData; syncData={ items:[it] }; const r={ need:syncPicsNeed(it), auto:syncPicsAutoRows().length, wait:syncPicsWaitHtml(it) }; syncData=old; return r; });
  ok(!c.need&&c.auto===0&&c.wait==='','★★販売連携タブ：D- の出品は「切り替え待ち」にせず、状況を取り込んでも切り替え直さない');
}

console.log('=== ③ CSV の書き出しに絶対に入れない ===');
{
  const a=await p.evaluate(()=>{ const sp=csvExportSplit(), ids=(x)=>x.map((y)=>y.r.id);
    const all=[].concat(sp.rows,sp.bad.map((x)=>x.r),sp.amz.map((x)=>x.r),sp.done.map((x)=>x.r),sp.live.map((x)=>x.r));
    const pick=csvExportSplit([window.__api]);
    return { inRows:sp.rows.some((r)=>r.id===window.__api), inSkip:all.some((r)=>r.id===window.__api), apiId:window.__api,
      apiIds:ids(sp.api), old:sp.api.filter((x)=>x.r.id===window.__old).map((x)=>x.why)[0]||'', norm:sp.rows.some((r)=>r.id===window.__norm),
      pickRows:pick.rows.length, pickWhy:(pick.api[0]||{}).why||'' }; });
  console.log('   '+JSON.stringify(a));
  ok(!a.inRows&&!a.inSkip&&a.apiIds.indexOf(a.apiId)<0,'★★★API で出品済みの行は書き出す行に入らない（除外の一覧にも出さず、黙って外す）');
  ok(a.apiIds.length===1&&/スマホで出品の行（アプリから API で出品します。CSV には入れません）/.test(a.old),'★★まだ出品していないスマホで出品の行も入れない（理由を出す）');
  ok(a.pickRows===0&&/API）で出品済み（ItemID 168911038740）/.test(a.pickWhy),'★選んで書き出そうとしても入れない（理由：API で出品済み）');
  await p.evaluate(()=>{ window.__dl=[]; csvExportRun(null); });
  await p.waitForTimeout(200);
  const d=await p.evaluate(()=>window.__dl.map((x)=>x.text).join('\n'));
  ok(d.length>0&&d.indexOf('2612071903')<0&&d.indexOf('2612071746')<0&&d.indexOf('168911038740')<0,'★★★実際に書き出した CSV に 168911038740 の行（とスマホで出品の行）が無い');
  ok(/hobby-20261201|B0NORMAL01/.test(d),'（ふつうの行は今までどおり書き出す）');
}

console.log('=== ④ やることの件数から外す・「すべての行を表示」では畳む ===');
{
  await p.evaluate(()=>{ $('csvFilter').value='all'; csvRender(); });
  const a=await p.evaluate(()=>({ card:!!document.querySelector('[data-row="'+window.__api+'"]'), old:!!document.querySelector('[data-row="'+window.__old+'"]'),
    fold:($('csvApiFold')||{}).textContent||'', sum:$('csvSummary').textContent, steps:$('csvSteps').textContent }));
  console.log('   '+JSON.stringify({ fold:a.fold, sum:a.sum }));
  ok(!a.card&&a.old&&/出品済み（API・スマホで出品）1件は畳んでいます/.test(a.fold),'★★★「すべての行を表示」では API 出品済みの行を畳む（作業中の行と混ぜない）');
  ok(/相場未確認 2件/.test(a.sum)&&/出品済み（API）1件（数えません）/.test(a.sum),'★★一覧の上の件数（相場未確認など）に API 出品済みの行を数えない');
  await p.click('#csvApiFold [data-apishow]');
  const b=await p.evaluate(()=>({ v:$('csvFilter').value, card:!!document.querySelector('[data-row="'+window.__api+'"]'), n:document.querySelectorAll('#csvList [data-row]').length }));
  ok(b.v==='apidone'&&b.card&&b.n===1,'「見る」で絞り込み「出品済み（API）」に切り替わる');
  const c=await p.evaluate(()=>({ ng:csvFilterBy('ng').f(csvRowById(window.__api)), st2:CSV_STEPS[1].n(), st3:CSV_STEPS[2].n() }));
  ok(!c.ng,'「不備がある行だけ」にも入れない');
}

console.log('=== ⑤ 同じ ASIN で出品していない行（作りかけ）を知らせる・消すかは選ぶ ===');
{
  await p.evaluate(()=>{ $('csvFilter').value='all'; csvRender(); });
  const a=await p.evaluate((SKU_OLD)=>({ box:$('csvApiTwin').textContent, btns:$('csvApiTwin').querySelectorAll('button').length,
    badge:(document.querySelector('[data-row="'+window.__old+'"] [data-badge]')||{}).textContent||'', dp:$('dpApiTwin').textContent }),SKU_OLD);
  console.log('   '+a.box.slice(0,160));
  ok(/API で出品済みの品と同じ商品で、まだ出品していない行があります（1件）/.test(a.box)&&a.box.indexOf('D-B0H68HLR6J-N-2612071746')>=0&&a.box.indexOf('168911038740')>=0,'★★★作りかけの行（…2612071746）を知らせる（出品済みの SKU と Item ID も）');
  ok(a.btns===3&&/ゴミ箱へ移す/.test(a.box)&&/このままでよい/.test(a.box),'★★消すかどうかは選ぶ（ゴミ箱へ移す・このままでよい・この行を見る）');
  ok(/API で出品済みの品と同じ（作りかけ？）/.test(a.badge),'その行のカードにも印');
  ok(/まだ出品していない行があります/.test(a.dp),'スマホで出品の ⑤ の下にも同じ知らせ');
  /* 「このままでよい」→ 知らせない。 */
  await p.click('#csvApiTwin [data-apitwin-ok]');
  ok((await p.evaluate(()=>$('csvApiTwin').textContent))===''&&(await p.evaluate(()=>!!csvRowById(window.__old))),'「このままでよい」で知らせない（行は残る）');
  /* もう一度知らせる状態に戻して「ゴミ箱へ移す」。 */
  await p.evaluate(()=>{ csvRowById(window.__old).apiTwinOk=''; csvRender(); });
  await p.click('#csvApiTwin [data-apitwin-del]');
  const b=await p.evaluate(()=>({ row:!!csvRowById(window.__old), trash:!!csvTrashOf(window.__old), box:$('csvApiTwin').textContent, api:!!csvRowById(window.__api) }));
  ok(!b.row&&b.trash&&b.box===''&&b.api,'★★「ゴミ箱へ移す」（確かめてから・ゴミ箱から戻せる）。出品済みの行はそのまま');
}
ok((await p.evaluate(()=>window.__edits.length))===0,'★★★最後まで出品・編集はしない');
await T.done();
})();
