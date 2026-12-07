/* 画面：スマホで出品のカテゴリ・利益・写真の並べ方（8.187・カジの依頼）

   起きたこと：ねんどろいど（Red Pyramid Thing・B0H68HLR6J）で「Platform なし」が出た（前の品のゲームのカテゴリのままだった）。
   ・カテゴリの初期値は Amazon の商品の分類（/direct/look の cls：売り場・ブラウズ分類・商品タイプ）から選ぶ。フィギュアならフィギュアのカテゴリ
   ・Platform の確かめはゲームのカテゴリ（139973）のときだけ
   ・フィギュアのカテゴリでは Item specifics をフィギュア用（Type・Franchise・Character・Brand）で入れる
   ・「売値」「最低売値」の下に見込みの利益（円）と利益率（出品リスト・eBay タブと同じ式 csvProfitAt）。オークションは開始価格で落札したときも。
     赤字は赤い字。確認画面にも出す
   ・加工の一覧と ③ 写真の並びは 1列に3枚・タップで大きく・各写真の下に小さいボタン
   **出品はしない**（/direct/add は呼ばない）。通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品のカテゴリ・利益・写真の並べ方（8.187）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__add=0; window.__titles=0; window.__figs=0;
  const NAME='ねんどろいど サイレントヒル2 レッドピラミッドシング ノンスケール プラスチック製 塗装済みフィギュア';
  window.__nendo={ ok:true, jan:'4580590204010', found:true, asin:'B0H68HLR6J', name:NAME, gram:320, rank:5200,
    low:{ new:{ low:7800, n:6 }, used:null },
    cls:{ group:'toy_display_on_website', groupName:'おもちゃ', browse:'フィギュア・人形', browseId:'2189356051', ptype:'TOY_FIGURE',
      brand:'グッドスマイルカンパニー(GOOD SMILE COMPANY)', manufacturer:'グッドスマイルカンパニー' },
    plat_texts:[{ src:'browse', text:'フィギュア・人形' },{ src:'name', text:NAME }] };
  window.__game={ ok:true, jan:'4582224495559', found:true, asin:'B00BHAF688', name:'ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3', gram:180, rank:21000,
    low:{ new:{ low:2980, n:4 }, used:{ low:900, n:9 } },
    cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ゲームソフト', ptype:'VIDEO_GAME', brand:'バンダイナムコエンターテインメント' },
    plat_texts:[{ src:'attr', key:'platform', text:'PlayStation 3' },{ src:'browse', text:'ゲームソフト' }] };
  window.__look=window.__nendo;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body&&typeof o.body==='string'?JSON.parse(o.body):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url))return res(window.__look);
    if(/title\.example\/figure-titles/.test(url)){ window.__figs++;
      return res({ results:(body.items||[]).map(()=>({ status:'ok', sources:['amazon_jp'], candidates:[],
        fields:{ brand:'', series:'Silent Hill 2', chara:'Red Pyramid Thing', variant:'', line:'Nendoroid', item_name:'Nendoroid Red Pyramid Thing', scale:'', item_type:'figure', origin:'China' } })) }); }
    if(/title\.example\/titles/.test(url)){ window.__titles++;
      return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:"JoJo's Bizarre Adventure All Star Battle", sources:['amazon_us'], candidates:[] })) }); }
    if(/\/direct\/verify/.test(url))return res({ ok:true, draft:'d'.repeat(32), fee_total:0.35, fee_list:[{ name:'InsertionFee', usd:0.35 }], eps:['https://i.ebayimg.com/x.jpg'], warnings:[] });
    if(/\/direct\/add/.test(url)){ window.__add++; return res({ ok:false }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  /* 前の品がゲームだった（カテゴリがゲームのまま残っている）。 */
  $('dpCat').value='139973';
});
await p.waitForTimeout(100);
const st=()=>p.evaluate(()=>{ const r=dpRow(); if(!r)return null; const o=dpCols(r);
  const w=$('dpEdit').querySelector('.warn');
  return { cat:r.cat, keys:Object.keys(o).filter((k)=>/^\*?C:/.test(k)), type:o['*C:Type'], fr:o['C:Franchise'], ch:o['C:Character'], br:o['C:Brand'],
    warn:w?w.textContent:'', verify:$('dpVerify').style.display, edit:$('dpEdit').textContent, title:r.titleEn }; });

console.log('=== ① ねんどろいど（B0H68HLR6J）：カテゴリはフィギュア・Platform の警告なし ===');
{
  await p.fill('#dpJan','4580590204010');
  await p.waitForTimeout(500);
  const a=await p.evaluate(()=>({ cat:$('dpCat').value, note:$('dpCatNote').textContent, figs:window.__figs, titles:window.__titles }));
  console.log('   '+JSON.stringify(a));
  ok(a.cat==='261055'||a.cat==='261068','★★★Amazon の分類（おもちゃ ＞ フィギュア・人形・TOY_FIGURE）からフィギュアのカテゴリになる（ゲームのまま残らない）');
  ok(/Amazon の分類「おもちゃ ＞ フィギュア・人形（TOY_FIGURE）」からフィギュア（26106?8?|2610(55|68)）にしました/.test(a.note)||(/Amazon の分類「おもちゃ ＞ フィギュア・人形（TOY_FIGURE）」から/.test(a.note)&&/フィギュア/.test(a.note)),'★どの分類からそのカテゴリにしたかを出す');
  ok(a.figs>=1&&a.titles===0,'英題はフィギュアの作り方（/figure-titles）で作る（ゲームの /titles は呼ばない）');
  await p.evaluate(()=>{
    $('dpCost').value='4500'; $('dpCost').dispatchEvent(new Event('change'));
    dp.pics=[{ url:'https://img.example/i/20261207/a.jpg', key:'a', w:1600, h:1600 }]; dpPicRender();
    dpMakeGo();
  });
  await p.waitForTimeout(400);
  const t=await st();
  console.log('   '+JSON.stringify({ cat:t.cat, type:t.type, fr:t.fr, ch:t.ch, br:t.br, warn:t.warn, keys:t.keys.slice(0,6) }));
  ok(!/Platform/.test(t.warn)&&!t.keys.some((k)=>/Platform/.test(k)),'★★★Platform の警告が出ない（Item specifics に Platform も無い）');
  ok(/Figure/.test(t.type)&&t.fr==='Silent Hill 2'&&t.ch==='Red Pyramid Thing','★★フィギュア用の Item specifics（Type・Franchise・Character）');
  ok(t.br==='Good Smile Company','★Brand は Amazon のブランドの英語の部分（グッドスマイルカンパニー(GOOD SMILE COMPANY) → Good Smile Company）');
  ok(t.verify!=='none','確認へ進める（止める理由が無い）');
}

console.log('=== ② 見込みの利益（eBay タブ・出品リストと同じ式） ===');
{
  const a=await p.evaluate(()=>{ const r=dpRow(), B=dpBase(r), el=$('dpProfit');
    const want=csvProfitAt(csvCostOf(r),r.weight,B.price,csvFlatOf(r)), wantFl=csvProfitAt(csvCostOf(r),r.weight,B.fl,csvFlatOf(r));
    const sp=[].slice.call(el.querySelectorAll('[data-dpprof]')).map((x)=>({ l:x.getAttribute('data-dpprof'), y:+x.getAttribute('data-yen'), t:x.textContent, bad:x.classList.contains('dpProfBad') }));
    const fx=+$('fx').value;
    return { txt:el.textContent, sp, want, wantFl, rate:(want/(B.price*fx)*100).toFixed(1), below:!!(el.compareDocumentPosition($('dpFloor'))&Node.DOCUMENT_POSITION_PRECEDING) }; });
  console.log('   '+a.txt);
  ok(a.sp.length===2&&a.sp[0].l==='売値のとき'&&a.sp[1].l==='最低売値のとき','★★★「売値のとき」「最低売値のとき」の2つを並べる');
  ok(a.sp[0].y===Math.round(a.want)&&a.sp[1].y===Math.round(a.wantFl),'★★★金額は出品リストの帯と同じ式（csvProfitAt・基準の地帯・為替は⚙の値）');
  ok(a.sp[0].t.indexOf('（'+a.rate+'%）')>=0,'★利益率（利益 ÷ 売値×為替）も出す');
  ok(a.below,'「最低売値」の欄の下に出す');
  ok(!a.sp[0].bad&&a.sp[0].y>0,'黒字は普通の色');
  /* 赤字：売値をとても安くする。 */
  await p.evaluate(()=>{ $('dpPrice').value='5'; $('dpPrice').dispatchEvent(new Event('change')); });
  const b=await p.evaluate(()=>{ const x=$('dpProfit').querySelector('[data-dpprof="売値のとき"]'); return { bad:x.classList.contains('dpProfBad'), col:getComputedStyle(x).color, t:x.textContent, y:+x.getAttribute('data-yen') }; });
  ok(b.bad&&b.y<0&&/赤字/.test(b.t)&&b.col==='rgb(192, 57, 43)','★★赤字は赤い字（「赤字」とも書く）');
  /* オークション：開始価格で落札したときも。 */
  await p.evaluate(()=>{ $('dpPrice').value=''; const r=dpRow(); r.dpPrice=0; $('dpFmt').value='auction'; $('dpFmt').dispatchEvent(new Event('change')); });
  const c=await p.evaluate(()=>({ ls:[].slice.call($('dpProfit').querySelectorAll('[data-dpprof]')).map((x)=>x.getAttribute('data-dpprof')), st:(()=>{ const r=dpRow(); return csvProfitAt(csvCostOf(r),r.weight,dpAucOf(r).start,csvFlatOf(r)); })(), y:+$('dpProfit').querySelector('[data-dpprof="開始価格で落札したとき"]').getAttribute('data-yen') }));
  ok(c.ls.join()==='売値のとき,最低売値のとき,開始価格で落札したとき'&&c.y===Math.round(c.st),'★★オークションは「開始価格で落札したとき」も出す');
  await p.evaluate(()=>{ $('dpFmt').value='fixed'; $('dpFmt').dispatchEvent(new Event('change')); });
  /* 8.190 確認画面はやめた：出品待ちのカードの詳細にも出す。 */
  await p.evaluate(()=>{ $('dpVerify').click(); const c=$('dpQueue').querySelector('[data-dpqopen]'); if(c)c.click(); });
  await p.waitForTimeout(100);
  const d=await p.evaluate(()=>({ conf:!!$('dpProfitQD'), txt:($('dpProfitQD')||{}).textContent||'', add:window.__add }));
  ok(d.conf&&/売値のとき/.test(d.txt)&&/最低売値のとき/.test(d.txt)&&d.add===0,'★★出品待ちの詳細にも見込みの利益を出す（出品はしない）');
  await p.evaluate(()=>{ pjLightClose(); const r=dpRow(); if(r){ r.dpQueued=false; csvSaveList(); dpEditRender(); } });
}

console.log('=== ③ 手で選び直したカテゴリは、引き直しても変えない・ゲームはゲーム・分からないときは変えない ===');
{
  await p.evaluate(()=>{ $('dpCat').value='261055'; $('dpCat').dispatchEvent(new Event('change')); dpLookGo(); });
  await p.waitForTimeout(300);
  ok((await p.evaluate(()=>$('dpCat').value))==='261055','★手で選んだカテゴリは引き直しても変えない');
  await p.evaluate(()=>{ dpReset&&0; window.__look=window.__game; $('dpJan').value='4582224495559'; $('dpJan').dispatchEvent(new Event('input')); });
  await p.waitForTimeout(500);
  const g=await p.evaluate(()=>({ cat:$('dpCat').value, note:$('dpCatNote').textContent }));
  ok(g.cat==='139973'&&/ゲームソフト（139973）にしました/.test(g.note),'★ゲームソフトの分類ならゲームのカテゴリ（Platform の確かめはこれまでどおり）');
  const u=await p.evaluate(()=>{ const a=dpCatGuess({ found:true, cls:{} },'なにかの品'), b=dpCatGuess({ found:true, cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ゲーム機本体', ptype:'VIDEO_GAME_CONSOLE' } },'Nintendo Switch 本体');
    return { a, b, br1:dpAmzBrand({ cls:{ brand:'メディコム・トイ' } }), br2:dpAmzBrand({ cls:{ brand:'Good Smile Company' } }) }; });
  ok(!u.a.cat&&/Amazon の分類が取れませんでした/.test(u.a.why),'分類が取れないときは変えずに「確かめてください」');
  ok(!u.b.cat&&/本体/.test(u.b.why),'ゲーム機の本体はゲームソフトにしない（確かめてもらう）');
  ok(u.br1===''&&u.br2==='Good Smile Company','Brand は英語が無ければ空（推して入れない）');
}

console.log('=== ④ 写真を1列に3枚・タップで大きく ===');
{
  await p.evaluate(()=>{ dp.pics=[1,2,3,4,5].map((k)=>({ url:'data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#'+['c00','0c0','00c','cc0','0cc'][k-1]+'"/></svg>'), key:'k'+k, w:1600, h:1600 })); dpPicRender(); $('dpPicBox').scrollIntoView(); });
  const a=await p.evaluate(()=>{ const cells=[].slice.call($('dpPicBox').querySelectorAll('.pcell')), r=cells.map((c)=>c.getBoundingClientRect());
    const b=cells[0].querySelectorAll('button'); return { n:cells.length, row1:r.slice(0,3).every((x)=>Math.abs(x.top-r[0].top)<1), row2:r[3].top>r[0].top+10, w:Math.round(r[0].width), bw:Math.round(b[1].getBoundingClientRect().width), bh:Math.round(b[1].getBoundingClientRect().height), btn:[].slice.call(b).map((x)=>x.textContent).join(''), main:cells[0].textContent, page:document.documentElement.scrollWidth }; });
  console.log('   '+JSON.stringify(a));
  ok(a.n===5&&a.row1&&a.row2&&a.w>=90&&a.w<=125,'★★★③ 写真の並びは iPhone の幅で1列に3枚（小さめ）');
  ok(a.btn==='←×→'&&a.bh>=28&&a.bh<=40,'★各写真の下に小さいボタン（← × →）');
  ok(/1 メイン/.test(a.main)&&a.page<=375,'1枚目はメイン・横にはみ出さない');
  await p.click('[data-dppiczoom="1"]');
  const b=await p.evaluate(()=>({ shown:$('pjLight').style.display, img:$('pjLight').querySelectorAll('img').length, w:Math.round($('pjLight').querySelector('img').getBoundingClientRect().width), txt:$('pjLight').textContent }));
  ok(b.shown==='block'&&b.img===1&&b.w>=300&&/2枚目/.test(b.txt),'★★タップすると大きく見られる');
  await p.click('#pjLight [data-lclose]');
  ok((await p.evaluate(()=>$('pjLight').style.display))==='none','閉じられる');
  await p.evaluate(()=>{ dp.pics=[]; dpPicRender(); });
}
await T.done();
})();
