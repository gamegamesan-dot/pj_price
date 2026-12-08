/* 画面：スマホから eBay に直接出品（8.174）

   ・⚙「スマホから eBay に直接出品」（ebayDirectOn）は既定 切。切のあいだは欄を出さない・作業者には出さない
   ・① JAN：写真から読む（BarcodeDetector → 無ければ zxing）・チェックデジット（13桁／8桁）・手で入れる・大きく出す
     → GET /direct/look で商品名・重さ・Amazon の最安値
   ・② 仕入れ値・状態・数量・カテゴリ ③ 写真（並べ替え・消す）
   ・④ 出品リストにせどりすとと同じ形の行（src:'direct'・SKU は D-…）を作る。英題・売値・最低売値・送り方・Item specifics を直せる
   ・⑤ 「確認」→ POST /direct/verify（写真の URL・列・仕入れ値）→ 確認の画面（写真・英題・値段・送り方・カテゴリ・手数料・警告）
     → 8.190 から1品ごとの確認はやめた：「出品待ちに入れる」でそのまま待ちへ。中身は ⑤ のカードの詳細。確かめはまとめて出品のとき
   ・⑥ 8.188 1品ずつは出品しない：「出品待ちに入れる」→「⑤ 出品待ち」の「まとめて出品する」で確かめ直して POST /direct/add（1回だけ）→ ItemID と eBay のリンク・行に ItemID
   ・うまくいかないときは日本語の理由を出し、入力は残す
   **eBay には何も送らない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：スマホから eBay に直接出品（8.174）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__look=[]; window.__verify=[]; window.__add=[]; window.__titles=[];
  window.__vmode='ok'; window.__amode='ok';
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url)){ window.__look.push(url);
      return res({ ok:true, jan:'4902370550467', found:true, asin:'B0DIRECT01', name:'テストのゲーム Switch', gram:150,
        rank:1200, low:{ new:{ low:5480, n:3 }, used:{ low:3980, n:5 } } }); }
    if(/title\.example\/titles/.test(url)){ window.__titles.push(body);
      return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:'Test Game', candidates:[] })) }); }
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body);
      if(window.__vmode==='ng')return res({ ok:false, error:'verify_ng', detail:'Item specifics に足りない・合わない項目があります',
        errors:[{ code:'21919303', short:'Item specific Platform is missing.', ja:'Item specifics に足りない・合わない項目があります' }], warnings:[] });
      return res({ ok:true, draft:'0123456789ABCDEF0123456789ABCDEF', state:'verified', sku:body.sku,
        eps:['https://i.ebayimg.com/00/s/a/z/1/$_57.JPG','https://i.ebayimg.com/00/s/a/z/2/$_57.JPG'],
        fee_total:0.35, fee_list:[{ name:'InsertionFee', usd:0.35 }],
        errors:[], warnings:[{ code:'21917091', short:'Best Offer may be adjusted.', ja:'ベストオファーの自動拒否額が売値以上です（最低売値を売値より下にしてください）' }] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body);
      await new Promise((r)=>setTimeout(r,80));
      if(window.__amode==='ng')return res({ ok:false, error:'add_ng', detail:'ビジネスポリシー（配送・返品・支払い）の名前が eBay と合いません（⚙の名前を確かめてください）',
        errors:[{ code:'21916835', short:'Invalid shipping profile.', ja:'ビジネスポリシー（配送・返品・支払い）の名前が eBay と合いません（⚙の名前を確かめてください）' }] });
      return res({ ok:true, draft:body.draft, state:'added', item_id:'256789012345', url:'https://www.ebay.com/itm/256789012345', warnings:[] }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫
});
await p.waitForTimeout(100);

console.log('=== ① ⚙（既定 切）===');
{
  const t=await p.evaluate(()=>({ on:$('ebayDirectOn').checked, shown:$('dpBox').style.display, chk:ADV_SUBCHK.indexOf('ebayDirectOn')>=0,
    toc:$('dpBox').getAttribute('data-toc'), box:!!$('ebayDirectOn').closest('#cfgListBox') }));
  ok(t.on===false&&t.shown==='none','★★★既定は切・切のあいだは「スマホで出品」の欄を出さない');
  ok(t.chk,'★⚙は pj-sync にも送る（pj-sync も切のあいだは何もしない）');
  ok(t.box&&t.toc==='スマホで出品','⚙は「4. 出品の既定値 → 原産国・eBayカテゴリ・出品の既定値」・欄は目次に「スマホで出品」');
  await p.evaluate(()=>{ $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  const s=await p.evaluate(()=>({ shown:$('dpBox').style.display, date:$('dpDate').value, cats:$('dpCat').options.length, imp:!!$('csvImportBtn') }));
  ok(s.shown===''&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&s.cats>=3,'入にすると欄が出る（仕入日は今日・カテゴリは出品リストと同じ選択肢）');
  ok(s.imp,'★せどりすとの取り込みのボタンはそのまま');
  const st=await p.evaluate(()=>{ syncRole='staff'; dpShow(); const v=$('dpBox').style.display; syncRole='admin'; dpShow(); return v; });
  ok(st==='none','作業者の画面には出さない（管理者だけ）');
}

console.log('=== ② JAN ===');
{
  const t=await p.evaluate(()=>({ a:dpJanOk('4902370550467'), b:dpJanOk('4902370550468'), c:dpJanOk('49123456'), d:dpJanOk('49123457'), e:dpJanOk('123') }));
  ok(t.a&&!t.b,'13桁はチェックデジットで読み間違いを弾く');
  ok(t.c&&!t.d&&!t.e,'8桁（EAN-8）も確かめる');
  const r=await p.evaluate(async()=>{
    window.BarcodeDetector=class{ constructor(o){ window.__fmt=o.formats; } detect(){ return Promise.resolve([{ rawValue:'4902370550467' }]); } };
    const keep=window.createImageBitmap;
    window.createImageBitmap=async()=>({ width:10, height:10, close(){} });
    const code=await dpJanFromFile(new Blob(['x'],{ type:'image/jpeg' }));
    window.createImageBitmap=keep;
    return { code, fmt:window.__fmt };
  });
  ok(r.code==='4902370550467'&&r.fmt.join()==='ean_13,ean_8','写真から読む（BarcodeDetector があれば使う・JAN の形だけ）');
  const src=await p.evaluate(()=>String(dpJanFromFile));
  ok(/findZxLoad/.test(src)&&/decodeFromImageUrl/.test(src),'BarcodeDetector が無い端末（iPhone）は zxing（版を固定した部品）で写真から読む');
  const cap=await p.evaluate(()=>({ cap:$('dpJanFile').getAttribute('capture'), acc:$('dpJanFile').getAttribute('accept') }));
  ok(cap.cap==='environment'&&cap.acc==='image/*','📷は背面のカメラで撮る（写真から選ぶこともできる）');
  await p.evaluate(()=>{ $('dpJan').value='4902370550468'; dpLookGo(); });
  const bad=await p.evaluate(()=>({ note:$('dpJanNote').textContent, n:window.__look.length }));
  ok(/読めませんでした/.test(bad.note)&&bad.n===0,'チェックデジットが合わない JAN では引かない（撮り直すか手で入れる案内）');
  await p.evaluate(()=>{ $('dpJan').value='4902370550467'; dpLookGo(); });
  await p.waitForTimeout(150);
  const g=await p.evaluate(()=>({ big:!!$('dpJanBig'), jan:$('dpJan').value, name:$('dpName').value, gram:$('dpGram').value, look:$('dpLook').textContent, n:window.__look.length }));
  ok(!g.big&&g.jan===''&&/JAN 4902370550467　ASIN B0DIRECT01/.test(g.look),'JAN は大きく出さず、引けたら入力欄を空にして ASIN の左に出す（8.189）');
  ok(g.n===1&&g.name==='テストのゲーム Switch'&&g.gram==='150','JAN → ASIN・商品名・重さ（空の欄だけ埋める）');
  ok(/B0DIRECT01/.test(g.look)&&/新品 ¥5,480/.test(g.look)&&/中古 ¥3,980/.test(g.look),'Amazon の最安値（新品／中古）を出す');
}

console.log('=== ③ 仕入れ・写真 ===');
{
  await p.evaluate(()=>{
    $('dpCost').value='2980'; $('dpCond').value='UVG'; $('dpQty').value='1'; $('dpCat').value='139973';
    dp.pics=[{ url:'https://img.example/i/20261206/a.jpg', key:'20261206/a.jpg', w:1600, h:1600 },
             { url:'https://img.example/i/20261206/b.jpg', key:'20261206/b.jpg', w:1600, h:1600 },
             { url:'https://img.example/i/20261206/c.jpg', key:'20261206/c.jpg', w:400, h:300 }];
    dpPicRender();
  });
  let t=await p.evaluate(()=>({ n:$('dpPicCount').textContent, main:$('dpPicBox').textContent, small:/長辺 400px/.test($('dpPicBox').textContent) }));
  ok(t.n==='3'&&/1 メイン/.test(t.main)&&t.small,'写真を並べる（1枚目がメイン・長辺 500px 未満は赤で）');
  await p.evaluate(()=>{ dpPicMove(1,-1); dpPicDel(2); });
  t=await p.evaluate(()=>({ urls:dp.pics.map((x)=>x.url.slice(-5)) }));
  ok(t.urls.join()==='b.jpg,a.jpg','並べ替え（←）と消す（×）');
  const multi=await p.evaluate(()=>$('dpPicFile').hasAttribute('multiple'));
  ok(multi,'写真はまとめて選べる');
}

console.log('=== ④ 行を作る（英題・値段）===');
{
  const before=await p.evaluate(()=>csvList.length);
  await p.evaluate(()=>dpMakeGo());
  await p.waitForTimeout(250);
  const t=await p.evaluate(()=>{ const r=dpRow(); return { n:csvList.length, r:r&&{ src:r.src, sku:r.sku, cl:csvCustomLabel(r), cost:r.cost, cond:r.condId, base:r.baseYen,
    cat:r.cat, title:r.titleEn, desc:!!r.descHtml, price:r.price, pics:r.pics.length, force:r.forceEbay }, sent:window.__titles[0], note:$('dpMakeNote').textContent }; });
  console.log('   '+JSON.stringify(t.r));
  ok(t.n===before+1&&t.r.src==='direct','★出品リストに行を1つ作る（せどりすとの行と同じ形・src:direct）');
  ok(/^D-B0DIRECT01-U-\d{10}$/.test(t.r.sku)&&t.r.cl===t.r.sku,'★★SKU（CustomLabel）は D-<ASIN>-U-<日時10桁>（せどりすとの SKU・E-／M-／W- とぶつからない）');
  ok(t.r.cost===2980&&t.r.cond===4000&&t.r.base===3980&&t.r.cat==='139973','仕入れ値・状態（非常に良い＝Very Good）・Amazon の中古の最安値');
  ok(t.sent&&t.sent.items[0].jan==='4902370550467'&&t.sent.items[0].asin==='B0DIRECT01','英題は今までの英題の API で作る');
  ok(t.r.price>0&&t.r.pics===2&&t.r.force,'値段は今までの計算（csvRecalc）・写真・Amazon優先で止めない');
  const e=await p.evaluate(()=>({ html:$('dpEdit').textContent, title:$('dpTitle')&&$('dpTitle').value, spec:$('dpEdit').querySelectorAll('[data-dpspec]').length,
    ship:$('dpShip')&&$('dpShip').value, verify:$('dpVerify').style.display }));
  ok(e.spec>=3&&e.ship==='slow'&&/推奨売値/.test(e.html),'英題・売値・最低売値・送り方・Item specifics を直せる');
  await p.evaluate(()=>{ const el=$('dpTitle'); el.value='Used Nintendo Switch Test Game Japan'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change'));
    $('dpPrice').value='48.50'; $('dpPrice').dispatchEvent(new Event('change'));
    $('dpFloor').value='39.20'; $('dpFloor').dispatchEvent(new Event('change')); });
  const s=await p.evaluate(()=>{ const r=dpRow(), o=dpCols(r); return { t:r.titleEn, m:r.titleManual, p:o['*StartPrice'], bo:o.MinimumBestOfferPrice, pic:('PicURL' in o), v:$('dpVerify').style.display, iss:csvIssues(r) }; });
  console.log('   '+JSON.stringify(s));
  ok(s.t==='Used Nintendo Switch Test Game Japan'&&s.m,'英題を直すと手で直した印（作り直しで上書きしない）');
  ok(s.p==='48.50'&&s.bo==='39.20'&&!s.pic,'売値・最低売値（ベストオファー）を直せる・PicURL は送らない（写真は別に送る）');
  ok(s.v==='','そろったら「出品待ちに入れる」を出す');
}

console.log('=== ⑤ 出品待ちに入れる（8.190 確認は挟まない）→ カードの詳細 ===');
{
  await p.evaluate(()=>{ window.__qid=dpRow().id; $('dpVerify').click(); });
  const q=await p.evaluate(()=>({ row:dp.rowId, jan:$('dpJan').value, res:$('dpResult').textContent, n:dpQueueRows().length, conf:$('dpConfirm').innerHTML, add:window.__add.length, ver:window.__verify.length, v:$('dpVerify').style.display }));
  ok(/出品待ちに入れました/.test(q.res)&&q.n===1&&q.conf===''&&q.add===0&&q.ver===0&&q.v==='none','★★「出品待ちに入れる」：確認を挟まず待ちに1件（まだ eBay に送らない）');
  ok(!(await p.evaluate(()=>!!$('dpAddBtn'))),'★★★1品ずつの「出品する」は無い');
  ok(q.row===''&&q.jan===''&&/入力を空にしました。次の品の JAN を読んでください/.test(q.res),'★★8.202 入れたら入力を空にする（知らせは出したまま）');
  await p.evaluate(()=>{ $('dpQueue').querySelector('[data-dpqopen]').click(); });
  const t=await p.evaluate(()=>({ d:$('dpQD').textContent, imgs:$('dpQD').querySelectorAll('[data-dpqpic]').length }));
  ok(t.imgs===2&&/Used Nintendo Switch Test Game Japan/.test(t.d)&&/\$48\.50/.test(t.d),'★詳細：写真・英題・売値');
  ok(/送り方/.test(t.d)&&/カテゴリ ゲーム/.test(t.d)&&/出品手数料の見込み/.test(t.d)&&/売れたときの手数料/.test(t.d),'送り方・カテゴリ・手数料の見込み（売れたときの手数料とは別と書く）');
  await p.evaluate(()=>pjLightClose());
  /* 8.202 入力欄に開いている品を出品したときに空にするのを確かめるため、待ちの品を開き直す。 */
  ok(await p.evaluate(()=>dpOpenRow(window.__qid)&&dp.rowId===window.__qid),'待ちの品を「直す」で開き直せる');
}

console.log('=== ⑥ まとめて出品（確かめ直して1回だけ）===');
{
  await p.evaluate(()=>{ $('dpQAll').click(); });
  await p.evaluate(()=>{ $('dpQGo').click(); $('dpQAll')&&$('dpQAll').click(); dpBatchGo(); dpBatchGo(); });
  const mid=await p.evaluate(()=>({ dis:$('dpQAll')&&$('dpQAll').disabled, txt:($('dpQAll')||{}).textContent }));
  ok(mid.dis&&/まとめて出品しています/.test(mid.txt),'押したらボタンを止める');
  await p.waitForTimeout(500);
  const t=await p.evaluate(()=>{ const r=csvRowById(window.__qid); return { n:window.__add.length, d:window.__add[0], res:$('dpQueue').innerHTML, item:r.itemId,
    cl:csvCustomLabel(r), verify:$('dpVerify').style.display, open:dp.rowId, jan:$('dpJan').value, q:dpQueueRows().length, vn:window.__verify.length }; });
  ok(t.n===1&&t.d.draft==='0123456789ABCDEF0123456789ABCDEF'&&t.vn===1,'★★★何度押しても /direct/add は1回だけ（まとめて出品のときに確かめた下書きの番号を送る）');
  const b=await p.evaluate(()=>window.__verify[0]);
  ok(b&&/^D-B0DIRECT01-U-/.test(b.sku)&&b.cols.CustomLabel===b.sku&&b.cost_yen===2980&&b.cond==='used'&&b.jan==='4902370550467','確かめに送る：SKU・列・仕入れ値・状態・JAN');
  ok(b.pics.length===2&&b.pics[0].slice(-5)==='b.jpg'&&/^\d{4}-\d{2}-\d{2}$/.test(b.bought_on),'写真は並べた順（1枚目がメイン）・仕入日');
  ok(/出品した <b>1件<\/b>/.test(t.res)&&/256789012345/.test(t.res)&&/href="https:\/\/www\.ebay\.com\/itm\/256789012345"/.test(t.res),'ItemID と eBay のリンクを出す');
  ok(t.item==='256789012345'&&/^D-/.test(t.cl)&&t.q===0,'行に ItemID を入れる（今までの Revise にそのまま乗る）・待ちから外れる');
  ok(t.verify==='none'&&t.open===''&&t.jan==='','★★8.202 できなかった品が0件で、開いていた品を出品できたら入力を空にする');
  const re=await p.evaluate(()=>{ dpBatchGo(); return window.__add.length; });
  ok(re===1,'出品したあとに押しても送らない');
  const again=await p.evaluate(()=>{ const r=csvRowById(window.__qid); dp.rowId=r.id; dp.jan=r.jan; $('dpName').value='x'; $('dpCost').value='1000'; $('dpQty').value='1'; dpCatOpts(String(r.cat)); $('dpCat').value=String(r.cat);
    const b=dpBuildRow(); return typeof b==='string'?b:''; });
  ok(/もう出品しました/.test(again),'同じ品で作り直そうとすると「もう出品しました」');
}

console.log('=== うまくいかないとき（日本語・入力は残す）===');
{
  await p.evaluate(()=>{ dpReset(); });
  const z=await p.evaluate(()=>({ jan:$('dpJan').value, row:dp.rowId, pics:dp.pics.length, n:csvList.filter((r)=>r.src==='direct').length }));
  ok(z.jan===''&&z.row===''&&z.pics===0&&z.n===1,'「新しい品を始める」で入力を空にする（出品した行は出品リストに残る）');
  await p.evaluate(()=>{ dp.jan='4902370550467'; $('dpJan').value=dp.jan;
    dp.look={ ok:true, found:false, why:'見つかりません' }; dpLookShow();
    $('dpName').value='手で入れた名前'; $('dpCost').value='1500'; $('dpCond').value='N'; $('dpCat').value='261055';
    dp.pics=[{ url:'https://img.example/i/20261206/d.jpg', key:'d', w:1600, h:1600 }]; $('csvTitleApi').value=''; dpMakeGo(); });
  await p.waitForTimeout(100);
  const m=await p.evaluate(()=>({ look:$('dpLook').textContent, sku:dpRow().sku, note:$('dpMakeNote').textContent }));
  ok(/見つかりませんでした/.test(m.look)&&/手で入れてください/.test(m.look),'Amazon で見つからなければ商品名を手で入れる案内');
  ok(/^D-4902370550467-N-\d{10}$/.test(m.sku),'ASIN が無い品は D-<JAN>-N-…');
  ok(/英題を手で入れてください/.test(m.note),'英題を作れないときは手で入れる案内');
  await p.evaluate(()=>{ const r=dpRow(); r.titleEn='Test Figure Japan'; r.titleManual=true; r.specs.origin='Japan'; r.descHtml=csvDescFor(r); csvSaveList(); dpEditRender();
    window.__vmode='ng'; const id=r.id; $('dpVerify').click(); dpOpenRow(id); dpBatchGo(); });
  await p.waitForTimeout(300);
  const v=await p.evaluate(()=>({ c:$('dpQueue').textContent, err:dpRow().dpBatchErr, q:dpQueueRows().length, name:$('dpName').value, cost:$('dpCost').value }));
  ok(/Item specifics/.test(v.err)&&/Item specifics/.test(v.c)&&v.q===1,'確かめが通らなければ日本語の理由（待ちに残す）');
  ok(v.name==='手で入れた名前'&&v.cost==='1500','入力はそのまま残る');
  await p.evaluate(()=>{ window.__vmode='ok'; window.__amode='ng'; dpBatchGo(); });
  await p.waitForTimeout(400);
  const a=await p.evaluate(()=>({ r:$('dpQueue').textContent, item:dpRow().itemId, q:dpQueueRows().length, err:dpRow().dpBatchErr, dis:$('dpQAll')&&$('dpQAll').disabled }));
  ok(/できなかった 1件/.test(a.r)&&/ビジネスポリシー/.test(a.r)&&/ビジネスポリシー/.test(a.err)&&a.item===''&&a.q===1&&a.dis===false,'出品できなければ日本語の理由・行に ItemID は入れない（待ちに残す）');
  const keep=await p.evaluate(()=>{ dpSave(); const o=JSON.parse(localStorage.getItem('pj:direct:v1')||'{}'); return { name:o.name, cost:o.cost, pics:(o.pics||[]).length }; });
  ok(keep.name==='手で入れた名前'&&keep.cost==='1500'&&keep.pics===1,'入力は端末に控える（開き直しても残る）');
  const ch=await p.evaluate(()=>{ $('dpCost').value='1600'; $('dpCost').dispatchEvent(new Event('change')); return { conf:$('dpConfirm').innerHTML, draft:dp.draft }; });
  ok(ch.conf===''&&ch.draft===null,'入力を変えたら確かめ直す（前の確認では出品しない）');
}
await T.done();
})();
