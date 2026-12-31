/* 画面：eBay タブを「有在庫｜無在庫」に分ける（8.187・カジの依頼）

   ・「スマホで出品（eBay に直接）」を出品CSVタブから eBay タブ → 有在庫 へ移す（固定価格・オークションとも）
   ・有在庫の中は「スマホで出品｜バリエーション（8.260）｜値付け｜出品文」（値付けの計算は今までどおり使える）
   ・無在庫：今日の自動出品の状況・MW の無在庫の候補（仕入れタブから）・在庫CSVに無い品の手動追加（仕入れタブから）・
     無在庫の設定（⚙から・写真の拡大・種類ごとの既定カテゴリなど）。元の場所には「eBay タブ → 無在庫へ移しました」の1行
   ・出品CSVタブは、せどりすと CSV の取り込みと書き出しだけ。⚙の値は変えない（置き場所だけ）
   ・最後に開いた「有在庫／無在庫」を覚える・切り替えのボタンは押しやすい大きさ
   ・定期タスク（eBay無在庫 15件出品・Shopify のまとめ）が押す部品の ID はそのまま
   **出品はしない**。通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：eBay タブを有在庫｜無在庫に分ける（8.187）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
const setup=async()=>{ await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__status=null;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/status\?/.test(url))return res(window.__status||{ items:[], counts:{} });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
}); };
await setup();

console.log('=== ① eBay タブ：上に「有在庫｜無在庫」 ===');
{
  await p.click('#tabA');
  const a=await p.evaluate(()=>{ const b1=$('ebTopStock').getBoundingClientRect(), b2=$('ebTopMw').getBoundingClientRect();
    return { bar:$('ebTopBar').style.display, t1:$('ebTopStock').textContent, t2:$('ebTopMw').textContent, h1:b1.height, w1:b1.width, h2:b2.height,
      sub:[].slice.call($('ebSubBar').querySelectorAll('button')).filter((x)=>getComputedStyle(x).display!=='none').map((x)=>x.textContent).join('｜'), subShown:$('ebSubBar').style.display }; });
  console.log('   '+JSON.stringify(a));
  ok(a.bar==='flex'&&a.t1==='有在庫'&&/無在庫/.test(a.t2),'★★★eBay タブの上に「有在庫｜無在庫」の切り替え');
  ok(a.h1>=48&&a.h2>=48&&a.w1>=150,'★★スマホの幅でも押しやすい大きさ（高さ 48px 以上）');
  ok(a.subShown==='flex'&&a.sub==='スマホで出品｜バリエーション｜値付け｜出品文','★★有在庫の中は「スマホで出品｜バリエーション（8.260）｜値付け｜出品文」');
}

console.log('=== ② 有在庫：スマホで出品（出品CSVタブから移した）・値付けは今までどおり ===');
{
  await p.click('#ebSubDirect');
  const a=await p.evaluate(()=>({ cur:CUR_TAB, direct:$('tabDirect').style.display, box:$('dpBox').style.display, inDirect:!!$('dpBox').closest('#tabDirect'), item:$('itemBox').style.display,
    jan:$('dpJan').getBoundingClientRect().height>0, fmt:!!$('dpBox').querySelector('#dpEdit'), csvHas:!!$('tabCsv').querySelector('#dpBox'), moved:$('csvDpMoved').textContent }));
  ok(a.cur==='P'&&a.direct==='block'&&a.box===''&&a.inDirect&&a.jan,'★★★スマホで出品は eBay タブ → 有在庫 →「スマホで出品」に出る（JAN の欄が見える）');
  ok(a.item==='none','値付けの「商品」欄は出さない（スマホで出品は自分の欄を使う）');
  ok(!a.csvHas&&/スマホで出品は eBay タブ → 有在庫 →「スマホで出品」へ移しました/.test(a.moved),'★★出品CSVタブには残さない（「移しました」の1行）');
  await p.click('#ebSubPrice');
  const b=await p.evaluate(()=>({ cur:CUR_TAB, pr:$('tabPricing').style.display, item:$('itemBox').style.display, direct:$('tabDirect').style.display }));
  ok(b.cur==='A'&&b.pr==='block'&&b.item==='block'&&b.direct==='none','★★値付け（計算）は今までどおり有在庫の中で使える');
  await p.click('#ebSubList');
  ok((await p.evaluate(()=>$('tabListing').style.display))==='block','出品文も今までどおり');
  /* ⚙が切なら、スマホで出品は理由を1行。 */
  await p.evaluate(()=>{ $('ebayDirectOn').checked=false; $('ebayDirectOn').dispatchEvent(new Event('change')); switchTab('P'); });
  const c=await p.evaluate(()=>({ box:$('dpBox').style.display, note:$('dpOffNote').style.display, txt:$('dpOffNote').textContent }));
  ok(c.box==='none'&&c.note===''&&/スマホから eBay に直接出品/.test(c.txt),'⚙「スマホから eBay に直接出品」が切なら、使えるようにする方法を1行');
  await p.evaluate(()=>{ $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
}

console.log('=== ③ 無在庫：今日の自動出品・MW の無在庫・手動追加・無在庫の設定 ===');
{
  await p.click('#ebTopMw');
  const a=await p.evaluate(()=>{ const w=$('tabEbMw'); const has=(id)=>!!w.querySelector('#'+id);
    return { cur:CUR_TAB, shown:w.style.display, buy:$('tabBuyMw').style.display, sub:$('ebSubBar').style.display, item:$('itemBox').style.display,
      today:!!$('ebMwToday').textContent, ids:['csvMwImport','csvMwMkt','csvMwLoad','csvMwPush','csvMwList','mwManBox','mwManJan','mwManAdd','ebMwCfgBox','mwPicUpOn','mwCatRules','mwKishu','mwShipMax','mwStockMin','mwNewOnly','mwAmzCost','csvShipProfileMw','mwUnder','mwMktOkMin','mwNoteNg'].filter((x)=>!has(x)),
      toc:[].slice.call($('tocEbMw').querySelectorAll('button')).map((b)=>b.textContent).join('｜') }; });
  console.log('   '+JSON.stringify(a));
  ok(a.cur==='W'&&a.shown==='block'&&a.buy==='block'&&a.sub==='none'&&a.item==='none','★★★無在庫を押すと、MW の無在庫の画面（有在庫の切り替えは出さない）');
  ok(a.ids.length===0,'★★★MW の無在庫の候補・手動追加・無在庫の設定（写真の拡大・種類ごとの既定カテゴリ・機種・出荷の上限など）がここにある'+(a.ids.length?('（無い：'+a.ids.join('・')+'）'):''));
  ok(/今日の自動出品/.test(a.toc)&&/手動追加（MW）/.test(a.toc)&&/無在庫の設定/.test(a.toc),'目次から飛べる');
  /* 手動追加を開ける。 */
  await p.click('#mwManBox summary');
  ok(await p.evaluate(()=>$('mwManBox').open&&$('mwManJan').getBoundingClientRect().height>0),'★★手動追加（在庫CSVに無い MW の品）が開ける');
  await p.click('#ebMwCfgBox summary');
  ok(await p.evaluate(()=>$('ebMwCfgBox').open&&$('mwPicUpOn').getBoundingClientRect().height>0&&$('mwCatRules').getBoundingClientRect().height>0),'★無在庫の設定が開ける');
}

console.log('=== ④ 元の場所には「移しました」の1行・⚙の値はそのまま ===');
{
  const a=await p.evaluate(()=>({ cfgHas:['mwKishu','mwPicUpOn','mwCatRules','mwStockMin','mwAmzCost'].filter((id)=>!!$('tabCfg').querySelector('#'+id)),
    cfgNote:$('cfgMwMoved').textContent, cfgIn:!!$('cfgMwMoved').closest('#cfgListBox'), keep:['mwShipFee','ebayDirectOn','dpBgWhiteOn','csvShowNew','mwManualOn'].filter((id)=>!$('tabCfg').querySelector('#'+id)),
    amzNote:$('buyMwMoved').textContent, manNote:$('mwManMoved').textContent, manIn:!!$('mwManMoved').closest('#tabAmz'), buyBtn:getComputedStyle($('buySubMw')).display }));
  ok(a.cfgHas.length===0&&a.cfgIn&&/eBay タブ → 無在庫へ移しました/.test(a.cfgNote),'★★⚙からは無在庫の設定を移し、「eBay タブ → 無在庫へ移しました」の1行');
  ok(a.keep.length===0,'⚙に残すもの（MW の仕入れ送料・スマホで出品の⚙・配信の手動追加の⚙など）は残す');
  ok(/無在庫（eBay）は eBay タブ → 無在庫へ移しました/.test(a.amzNote)&&/手動追加は eBay タブ → 無在庫へ移しました/.test(a.manNote)&&a.manIn&&a.buyBtn==='none','★★仕入れタブにも「移しました」の1行（無在庫（eBay）・手動追加）');
  /* 値はそのまま：無在庫の欄で直すと、端末に保存されて開き直しても同じ。 */
  await p.evaluate(()=>{ switchTab('W'); $('ebMwCfgBox').open=true; });
  await p.fill('#mwStockMin','7');
  await p.evaluate(()=>{ $('mwStockMin').dispatchEvent(new Event('change')); });
  const b=await p.evaluate(()=>({ adv:['mwStockMin','mwKishu','mwCatRules','mwUnder','mwMktOkMin'].every((k)=>CSV_CFG_IDS.indexOf(k)>=0)&&ADV_AMZCHK.indexOf('mwPicUpOn')>=0&&ADV_CATRULE.indexOf('mwCatRules')>=0 }));
  ok(b.adv,'⚙の値の持ち方（端末と pj-sync に送る一覧）は変えていない');
}

console.log('=== ⑤ 最後に開いた「有在庫／無在庫」を覚える ===');
{
  await p.evaluate(()=>{ switchTab('W'); switchTab('D'); });
  await p.click('#tabA');
  ok((await p.evaluate(()=>CUR_TAB))==='W','★★無在庫を見ていたら、eBay タブは無在庫で開く');
  await p.evaluate(()=>{ switchTab('P'); switchTab('E'); });
  await p.click('#tabA');
  ok((await p.evaluate(()=>CUR_TAB))==='P','★有在庫（スマホで出品）を見ていたら、そちらで開く');
  await p.evaluate(()=>switchTab('W'));
  await p.reload(); await p.waitForTimeout(300);
  await setup();
  const r=await p.evaluate(()=>({ top:EB_TOP, cur:CUR_TAB, saved:lsGet('pj:ebtop:v1') }));
  ok(r.top==='W'&&r.saved==='W'&&r.cur==='W','★★★開き直しても、最後に開いた無在庫から出す');
  ok((await p.evaluate(()=>$('mwStockMin').value))==='7','★無在庫の欄で直した値（在庫の下限 7）は端末に保存され、開き直しても同じ');
  await p.click('#tabD'); await p.click('#tabA');
  ok((await p.evaluate(()=>CUR_TAB))==='W','開き直したあとも eBay タブは無在庫で開く');
  ok((await p.evaluate(()=>{ switchTab('M'); return CUR_TAB; }))==='W','前の呼び方（仕入れ → 無在庫）でも無在庫が開く');
}

console.log('=== ⑥ 今日の自動出品の状況 ===');
{
  await p.evaluate(()=>{
    const now=new Date().toISOString(), y=new Date(Date.now()-86400000*2).toISOString(), today=jstToday();
    window.__status={ items:[
      { asin:'W4580000000011', cond:'new', ebay_sku:'W-4580000000011', ebay_item_id:'111111111111', ebay_start:now, ebay_price:31.5, title:'今日出た品A', dropship:1 },
      { asin:'W4580000000028', cond:'new', ebay_sku:'W-4580000000028', ebay_item_id:'111111111112', ebay_start:now, ebay_price:22.0, title:'今日出た品B', dropship:1 },
      { asin:'W4580000000035', cond:'new', ebay_sku:'W-4580000000035', ebay_item_id:'111111111113', ebay_start:y, ebay_price:18.0, title:'前に出た品', dropship:1 },
      { asin:'B00GAME001', cond:'new', ebay_sku:'E-B00GAME001', ebay_item_id:'111111111114', ebay_start:now, ebay_price:40, title:'有在庫の品' } ], counts:{} };
    /* この端末の出品リスト：書き出した W- の行・弾かれた行・外した行。 */
    const mk=(jan,x)=>Object.assign({ id:'t'+jan, src:'mw', buySource:'mw', jan:jan, asin:'', titleJa:'MW の品 '+jan, titleEn:'Item '+jan, cat:'261055', specs:{}, pics:[], itemId:'', uploadErr:'' },x||{});
    csvList.push(mk('4580000000042',{ expAt:today }), mk('4580000000059',{ expAt:today, uploadErr:'21919137 写真の長辺が500px未満' }), mk('4580000000066'), mk('4580000000073'));
    csvLog.push({ sku:'W-4580000000042', at:today, itemId:'' },{ sku:'W-4580000000011', at:today, itemId:'111111111111' },{ sku:'E-B00X', at:today, itemId:'' });
    csvDeleteRows([csvList.filter((r)=>r.jan==='4580000000066')[0]],'eBayに出品済み',true);
    csvDeleteRows([csvList.filter((r)=>r.jan==='4580000000073')[0]],'今回の上限を超えたため',true);
    switchTab('W');
  });
  await p.click('#ebMwTodayLoad');
  await p.waitForTimeout(400);
  const a=await p.evaluate(()=>({ txt:$('ebMwToday').textContent, note:$('ebMwTodayNote').textContent }));
  console.log('   '+a.txt.slice(0,260));
  ok(/今日 eBay に出た MW 無在庫：2件/.test(a.txt)&&/出品中の W- 3件/.test(a.txt),'★★★今日 eBay に出た件数（pj-sync の出品中の W- で、出品の開始が今日のもの）');
  ok(/今日書き出した W-：2件（ItemID が付いた 1件）/.test(a.txt)&&/ItemID 待ち：1件/.test(a.txt),'★書き出した件数・ItemID 待ち（この端末）');
  ok(/アップロードで弾かれた：1件/.test(a.txt)&&/写真の長辺が500px未満/.test(a.txt),'★★弾かれた理由（アップロードの結果）');
  ok(/出品リストから外した（今日）：2件/.test(a.txt)&&/eBayに出品済み：1件/.test(a.txt)&&/今回の上限を超えたため：1件/.test(a.txt),'★★外した理由（ゴミ箱に控えた理由）');
  ok(/取り込みました/.test(a.note),'「取り込み直す」で pj-sync の出品中を読み直す（読むだけ）');
}

console.log('=== ⑦ 定期タスクが押す部品はそのまま（ID・関数） ===');
{
  const a=await p.evaluate(()=>{
    const ids=['csvMwLoad','csvMwMkt','mwPicIn','mwPicTake','csvMwPush','csvGenAll','csvExport','csvOsAll','csvOsOnly'];
    return { ids:ids.filter((id)=>document.querySelectorAll('#'+id).length!==1),
      fns:['csvDeleteRows','csvPageGo','csvSaveList','mwMktJudge','mwRec','mwPicNgOf'].filter((f)=>typeof window[f]!=='function'),
      push:$('csvMwPush').textContent, exp:$('csvExport').textContent, gen:$('csvGenAll').textContent };
  });
  ok(a.ids.length===0&&a.fns.length===0,'★★★定期タスク（eBay無在庫 15件出品・Shopify のまとめ）が使う ID と関数は1つずつ残っている');
  ok(/写真が付いた出品候補を出品リストに入れる/.test(a.push)&&/CSVを書き出す（カテゴリごと）/.test(a.exp)&&/英題と出品文を一括作成/.test(a.gen),'ボタンの文もそのまま');
}

console.log('=== ⑧ 作業者の端末 ===');
{
  await p.evaluate(()=>{ syncRole='staff'; roleApply(); switchTab('F'); });
  const a=await p.evaluate(()=>({ direct:getComputedStyle($('ebSubDirect')).display, link:!!$('buyMwMoved').querySelector('a') }));
  ok(a.direct==='none'&&a.link,'作業者の端末では「スマホで出品」は出さない・仕入れタブから無在庫を開ける');
  await p.click('#buyMwMoved a');
  ok((await p.evaluate(()=>CUR_TAB+'|'+$('tabEbMw').style.display))==='W|block','★作業者の端末でも、仕入れタブの1行から無在庫を開ける（eBay タブを隠していても）');
  await p.evaluate(()=>{ syncRole='admin'; roleApply(); });
}
await T.done();
})();
