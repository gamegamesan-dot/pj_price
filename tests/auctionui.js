/* 画面：スマホで出品のオークション形式（8.181・カジの依頼）

   ・「売値」の上に「出品形式」（固定価格／オークション）
   ・オークション：開始価格（初期値＝最低売値）・即決価格（任意・初期値＝売値・開始価格の30%増し以上でないと止める）・
     期間（3・5・7・10日・初期値7日）・数量は1・売値と最低売値（ベストオファーの自動拒否）の欄は隠す・最低落札価格は付けない
   ・送り方・Item specifics・写真は固定価格と同じ
   ・確認の画面：形式・開始価格・即決価格・期間・終わる日時（日本時間）
     → 8.190 から1品ごとの確認はやめた。同じものを ⑤ 出品待ちのカードの詳細に出す
   ・出品リスト：「オークション（終わる …）」「落札」「終了・未落札」の印と絞り込み（GET /direct/auc）
   **「出品する」は押さない**（/direct/add は呼ばない）。pj-sync への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品のオークション形式（8.181）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__verify=[]; window.__add=[]; window.__auc=0; window.__aucRows=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url))return res({ ok:true, jan:'4582224495559', found:true, asin:'B00BHAF688',
      name:'ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3', gram:180, rank:21000, low:{ new:{ low:2980, n:4 }, used:{ low:900, n:9 } },
      cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ソフト', ptype:'VIDEO_GAME' } });   // 8.206 分類が無いとカテゴリは空（③）になるので、ゲームの分類を付ける
    if(/title\.example\/titles/.test(url))
      return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:"JoJo's Bizarre Adventure All Star Battle", sources:['amazon_us'], candidates:[] })) });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body);
      const auc=body.cols['*Format']==='Auction', days=+body.cols['*Duration']||0;
      return res({ ok:true, draft:'0123456789ABCDEF0123456789ABCDEF', state:'verified', sku:body.sku,
        eps:['https://i.ebayimg.com/00/s/a/z/1/$_57.JPG'], fee_total:0.1, fee_list:[{ name:'BuyItNowFee', usd:0.1 }], errors:[], warnings:[],
        fmt:auc?'auction':'fixed', days:auc?days:0, start:auc?+body.cols['*StartPrice']:undefined,
        end_est:auc?'2026-12-14T04:20:00.000Z':undefined }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body); return res({ ok:false, error:'test' }); }
    if(/\/direct\/auc/.test(url)){ window.__auc++; return res({ ok:true, rows:window.__aucRows }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
});
await p.waitForTimeout(100);

console.log('=== ① 行を作る（固定価格のまま）===');
{
  await p.fill('#dpJan','4582224495559');
  await p.waitForTimeout(300);
  await p.evaluate(()=>{
    $('dpCost').value='900'; $('dpCond').value='UVG'; $('dpCond').dispatchEvent(new Event('change')); $('dpQty').value='3';
    dp.pics=[{ url:'https://img.example/i/20261207/a.jpg', key:'20261207/a.jpg', w:1600, h:1600 },{ url:'https://img.example/i/20261207/b.jpg', key:'20261207/b.jpg', w:1600, h:1600 }];
    dpPicRender(); dpMakeGo();
  });
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>{ const r=dpRow(), o=dpCols(r);
    return { fmt:$('dpFmt')&&$('dpFmt').value, opts:[].slice.call($('dpFmt').options).map((x)=>x.textContent).join('/'),
      order:$('dpEdit').innerHTML.indexOf('id="dpFmt"')<$('dpEdit').innerHTML.indexOf('id="dpPrice"'),
      price:$('dpPrice')&&$('dpPrice').value, floor:$('dpFloor')&&$('dpFloor').value, f:o['*Format'], q:o['*Quantity'], bo:o.BestOfferEnabled }; });
  console.log('   '+JSON.stringify(t));
  ok(t.fmt==='fixed'&&t.opts==='固定価格/オークション'&&t.order,'★★「売値」の上に「出品形式」（固定価格／オークション）・初期値は固定価格（今まで）');
  ok(t.f==='FixedPrice'&&String(t.q)==='3'&&t.bo==='1'&&+t.price>0&&+t.floor>0,'固定価格は今までどおり（数量・ベストオファー）');
  global.__base={ price:+t.price, floor:+t.floor };
}

console.log('=== ② オークションを選ぶ ===');
{
  await p.selectOption('#dpFmt','auction');
  const t=await p.evaluate(()=>({ start:$('dpAucStart')&&$('dpAucStart').value, bin:$('dpBin')&&$('dpBin').value, days:$('dpDays')&&$('dpDays').value,
    dopts:$('dpDays')&&[].slice.call($('dpDays').options).map((x)=>x.value).join(','),
    price:!!$('dpPrice'), floor:!!$('dpFloor'), html:$('dpEdit').textContent, ship:!!$('dpShip'), spec:$('dpEdit').querySelectorAll('[data-dpspec]').length,
    fmt:dpRow().dpFmt }));
  console.log('   '+JSON.stringify({ start:t.start, bin:t.bin, days:t.days, base:global.__base }));
  ok(t.fmt==='auction','行に形式を控える');
  ok(+t.start===global.__base.floor,'★★★開始価格の初期値は最低売値（赤字にならない額）');
  ok(+t.bin===global.__base.price,'★★即決価格の初期値は売値');
  ok(t.days==='7'&&t.dopts==='3,5,7,10','★★期間は 3・5・7・10日（初期値 7日）');
  ok(!t.price&&!t.floor,'★★売値・最低売値（ベストオファーの自動拒否）の欄は隠す');
  ok(/数量は 1/.test(t.html)&&/入力の数量 3 → 1/.test(t.html)&&/ベストオファーと最低売値の自動拒否は使いません/.test(t.html)&&/最低落札価格（リザーブ）は付けません/.test(t.html),'★数量は1（3 → 1）・ベストオファー／リザーブは使わないと書く');
  ok(t.ship&&t.spec>=3,'送り方（配送ポリシー）・Item specifics は固定価格と同じ欄');
  const o=await p.evaluate(()=>dpCols(dpRow()));
  ok(o['*Format']==='Auction'&&o['*Duration']==='7'&&o['*Quantity']==='1'&&o.BestOfferEnabled===''&&o.MinimumBestOfferPrice===''&&!('ReservePrice' in o)&&+o['*StartPrice']===global.__base.floor,'★★送る中身：Auction・7日・数量1・開始価格・ベストオファーなし・リザーブなし');
}

console.log('=== ③ 即決価格が eBay の決まりに合わないとき ===');
{
  const start=await p.evaluate(()=>+$('dpAucStart').value);
  await p.fill('#dpAucStart','20'); await p.dispatchEvent('#dpAucStart','change');
  await p.fill('#dpBin','25'); await p.dispatchEvent('#dpBin','change');
  const t=await p.evaluate(()=>({ warn:($('dpEdit').querySelector('.warn')||{}).textContent||'', ng:$('dpVerify').getAttribute('data-ng'), min:$('dpEdit').textContent }));
  console.log('   '+t.warn);
  ok(/即決価格は開始価格の30%増し（\$26\.00）以上/.test(t.warn),'★★★即決価格が開始価格の30%増しに届かないと画面で知らせる');
  ok(t.ng==='1','★★★出品待ちに入れられない（出品させない）');
  const n0=await p.evaluate(()=>window.__verify.length);
  await p.evaluate(()=>{ $('dpVerify').click(); });
  ok((await p.evaluate(()=>window.__verify.length))===n0&&/30%増し/.test(await p.evaluate(()=>$('dpConfirm').textContent))&&(await p.evaluate(()=>dpQueueRows().length))===0,'押しても待ちに入れない・その場で知らせる');
  await p.fill('#dpBin','26'); await p.dispatchEvent('#dpBin','change');
  ok((await p.evaluate(()=>$('dpVerify').getAttribute('data-ng')))==='0','ちょうど 30%増し（$26.00）なら入れられる');
  await p.fill('#dpBin',''); await p.dispatchEvent('#dpBin','change');
  const u=await p.evaluate(()=>({ bin:$('dpBin').value, ph:$('dpBin').placeholder, ng:$('dpVerify').getAttribute('data-ng'), o:dpCols(dpRow()).BuyItNowPrice }));
  ok(u.bin===''&&u.ph==='なし'&&u.ng==='0'&&u.o==='','★即決価格は任意（空にすると付けない）');
  await p.fill('#dpAucStart',String(start)); await p.dispatchEvent('#dpAucStart','change');
  await p.fill('#dpBin','29.80'); await p.dispatchEvent('#dpBin','change');
  await p.selectOption('#dpDays','5');
  await p.fill('#dpAucStart','0'); await p.dispatchEvent('#dpAucStart','change');
  ok(/開始価格/.test(await p.evaluate(()=>($('dpEdit').querySelector('.warn')||{}).textContent||''))||(+await p.evaluate(()=>$('dpAucStart').value))>0,'開始価格が 0 なら止める（最低売値に戻る）');
  await p.fill('#dpAucStart','16.54'); await p.dispatchEvent('#dpAucStart','change');
}

console.log('=== ④ 出品待ちのカードの詳細（形式・開始価格・即決価格・期間・終わる日時）===');
{
  /* 8.202 入れたら入力は空になるので、待ちの品を開き直して（「直す」と同じ）続ける。 */
  await p.evaluate(()=>{ const id=dpRow().id; $('dpVerify').click(); dpOpenRow(id); $('dpQueue').querySelector('[data-dpqopen]').click(); });
  const v0=await p.evaluate(()=>window.__verify.length);
  await p.evaluate(()=>{ $('dpQDVerify').click(); });             // 任意の「eBay で確かめる」（出品はしない）
  await p.waitForTimeout(200);
  const t=await p.evaluate(()=>({ b:window.__verify[window.__verify.length-1], html:$('dpQD').textContent, btn:dpQueueRows().length===1 }));
  ok((await p.evaluate(()=>window.__verify.length))===v0+1,'確かめは押したときだけ');
  console.log('   '+JSON.stringify({ f:t.b.cols['*Format'], d:t.b.cols['*Duration'], s:t.b.cols['*StartPrice'], bin:t.b.cols.BuyItNowPrice, q:t.b.cols['*Quantity'], qty:t.b.qty }));
  console.log('   '+t.html.replace(/\s+/g,' ').slice(0,400));
  ok(t.b.cols['*Format']==='Auction'&&t.b.cols['*Duration']==='5'&&t.b.cols['*StartPrice']==='16.54'&&t.b.cols.BuyItNowPrice==='29.80'&&t.b.cols['*Quantity']==='1'&&t.b.qty===1,'★★確かめに送る：オークション・5日・開始価格 $16.54・即決価格 $29.80・数量1');
  ok(t.b.cols.ShippingProfileName&&t.b.pics.length===2,'送り方・写真は固定価格と同じ');
  ok(/形式 オークション/.test(t.html)&&/期間 5日/.test(t.html)&&/数量 1/.test(t.html),'★★★確認の画面に 形式・期間・数量');
  ok(/開始価格 \$16\.54/.test(t.html)&&/即決価格 \$29\.80/.test(t.html),'★★★開始価格・即決価格');
  ok(/終わる日時（日本時間）\d+\/\d+（.）\d+:\d+ ごろ/.test(t.html)&&/いま出品した場合/.test(t.html),'★★★終わる日時（日本時間・いま出品した場合）');
  ok(/日本語名：ジョジョ/.test(t.html)&&/英題JoJo|JoJo/.test(t.html),'日本語名と英題も出す');
  ok(t.btn&&(await p.evaluate(()=>window.__add.length))===0,'★★★出品待ちに入れるだけ（/direct/add は呼ばない・8.188 出品はまとめて）');
  await p.evaluate(()=>pjLightClose());
  await p.selectOption('#dpDays','7');
  await p.evaluate(()=>{ $('dpQueue').querySelector('[data-dpqopen]').click(); });
  ok(/期間 7日/.test(await p.evaluate(()=>$('dpQD').textContent)),'期間を変えたら詳細もいまの中身（7日）');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ⑤ 固定価格に戻す ===');
{
  await p.selectOption('#dpFmt','fixed');
  const t=await p.evaluate(()=>{ const o=dpCols(dpRow()); return { price:!!$('dpPrice'), floor:!!$('dpFloor'), start:!!$('dpAucStart'), f:o['*Format'], d:o['*Duration'], q:o['*Quantity'], bo:o.BestOfferEnabled, bin:o.BuyItNowPrice }; });
  ok(t.price&&t.floor&&!t.start&&t.f==='FixedPrice'&&t.d==='GTC'&&String(t.q)==='3'&&t.bo==='1'&&!t.bin,'★固定価格に戻せば今までどおり（売値・最低売値・GTC・数量3・ベストオファー）');
  await p.evaluate(()=>{ $('dpQueue').querySelector('[data-dpqopen]').click(); });
  ok(/形式 固定価格・売値/.test(await p.evaluate(()=>$('dpQD').textContent)),'詳細に「形式 固定価格」');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ⑥ 出品リストの印（オークション・落札・終了・未落札）===');
{
  const t=await p.evaluate(async()=>{
    const r=dpRow();
    const mk=(id,end,extra)=>{ const x=Object.assign(JSON.parse(JSON.stringify(r)),{ id:'auc'+id, itemId:id, dpFmt:'auction', aucEnd:end, aucResult:'', aucState:'' },extra||{}); csvList.push(x); return x; };
    const live=mk('256700000001','2099-12-14T04:20:00.000Z');
    const ended=mk('256700000002','2026-01-01T00:00:00.000Z');
    const sold=mk('256700000003','2026-01-01T00:00:00.000Z');
    csvSaveList();
    const b1={ live:csvBadgeHtml(live), ended:csvBadgeHtml(ended), fixed:csvBadgeHtml(r) };
    window.__aucRows=[{ item_id:'256700000002', end_at:'2026-01-01T00:00:00.000Z', result:'unsold', auc_state:'unsold', bids:0, final:null },
                      { item_id:'256700000003', end_at:'2026-01-01T00:00:00.000Z', result:'sold', auc_state:'sold', bids:4, final:31.5 },
                      { item_id:'256700000001', end_at:'2099-12-14T04:20:00.000Z', result:'', auc_state:'live', bids:1, final:null }];
    const n=await dpAucSync(true);
    const n2=await dpAucSync(false);
    csvFilterOpts();
    const opts=[].slice.call($('csvFilter').options).map((o)=>o.value+':'+o.textContent);
    return { b1, n, n2, calls:window.__auc, live:csvBadgeHtml(live), ended:csvBadgeHtml(ended), sold:csvBadgeHtml(sold),
      opts:opts.filter((x)=>/^auc/.test(x)), st:[dpAucStateOf(live),dpAucStateOf(ended),dpAucStateOf(sold)] };
  });
  console.log('   '+JSON.stringify({ n:t.n, calls:t.calls, st:t.st, opts:t.opts }));
  ok(/オークション（終わる 12\/14（月）13:20）/.test(t.b1.live)&&!/オークション/.test(t.b1.fixed),'★★★オークションで出品した行に「オークション（終わる日時）」の印（固定価格の行には付かない）');
  ok(/オークション・終了（結果を確かめ中）/.test(t.b1.ended),'時間を過ぎて結果が来るまでは「終了（結果を確かめ中）」');
  ok(t.n===3&&t.calls===1&&t.n2===0,'GET /direct/auc で結果を取る（5分に1回まで）');
  ok(/オークション・終了・未落札/.test(t.ended),'★★★売れずに終わった品は「オークション・終了・未落札」');
  ok(/オークション・落札 \$31\.50/.test(t.sold),'★★落札した品は「落札」と落札額');
  ok(t.opts.some((x)=>/^auction:オークションの出品（スマホで出品）/.test(x))&&t.opts.some((x)=>/^aucunsold:オークション：終了・未落札（再出品は手で）/.test(x)),'★絞り込み「オークションの出品」「終了・未落札（再出品は手で）」');
}

console.log('=== ⑦ 出品したオークションの行 ===');
{
  const t=await p.evaluate(()=>{ dp.rowId='auc256700000001'; dpEditRender(); return { html:$('dpEdit').textContent, dis:$('dpFmt').disabled, v:$('dpVerify').style.display }; });
  ok(/オークションで出品しました/.test(t.html)&&/終わったら出品リストに「落札」か「終了・未落札」/.test(t.html)&&/再出品は手で/.test(t.html),'出品済みの行：オークションで出したこと・終わったら印が出ること（再出品は手で）');
  ok(t.dis&&t.v==='none','出品済みの行は形式を変えられない・「確認」も出さない');
}
ok((await p.evaluate(()=>window.__add.length))===0,'★★★最後まで /direct/add（出品）は1回も呼ばない');
await T.done();
})();
