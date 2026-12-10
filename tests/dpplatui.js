/* 画面：スマホで出品の Item specifics の Platform（8.183・カジの報告）

   起きたこと：英題を手で「PS5 …」→「PS3 …」に直して「作る」を押し直しても、Platform が「Sony PlayStation 5」のまま残り、
   「英題と Platform が食い違う」で出品できなかった（B00BHAF688 は Amazon 上 PS3）。
   ・Platform は英題ではなく Amazon の商品情報（機種）から入れる（/direct/look の plat_texts：属性 → 分類 → 商品名）
   ・英題を直したとき・「作る」を押し直したときは Item specifics を作り直す（手で直した項目は残す）
   ・食い違うときは今の警告に加えて「Platform を ○○ に直す」ボタン
   ・「最低売値」の「$」は入力欄の横（狭い画面でも下の行に落ちない）
   **出品はしない**（/direct/add は呼ばない）。通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の Platform は Amazon の機種から（8.183）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__add=0; window.__titles=0;
  window.__look={ ok:true, jan:'4582224495559', found:true, asin:'B00BHAF688', name:'ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3', gram:180, rank:21000,
    low:{ new:{ low:2980, n:4 }, used:{ low:900, n:9 } },
    cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ソフト', ptype:'VIDEO_GAME' },  // 8.206 分類が無いとカテゴリは空（③）になるので、ゲームの分類を付ける
    plat_texts:[{ src:'attr', key:'platform', text:'PlayStation 3' },{ src:'browse', text:'ゲームソフト' },{ src:'name', text:'ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3' }] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url))return res(window.__look);
    if(/title\.example\/titles/.test(url)){ window.__titles++;
      return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:"JoJo's Bizarre Adventure All Star Battle", sources:['amazon_us'], candidates:[] })) }); }
    if(/\/direct\/add/.test(url)){ window.__add++; return res({ ok:false }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
});
await p.waitForTimeout(100);
const st=()=>p.evaluate(()=>{ const r=dpRow(); if(!r)return null; const o=dpCols(r), pc=dpPlatCol(o);
  const w=$('dpEdit').querySelector('.warn');
  return { title:r.titleEn, plat:o[pc], spPlat:(r.specs||{}).platform, game:(r.specs||{}).gameName, src:r.platSrc, manual:r.platManual||'',
    warn:w?w.textContent:'', btns:[].slice.call($('dpEdit').querySelectorAll('[data-dpplat]')).map((b)=>b.textContent),
    /* 8.190 「出品待ちに入れる」は押せるが、直すところがあれば入れない（data-ng）。 */
    verify:($('dpVerify').style.display==='none'||$('dpVerify').getAttribute('data-ng')==='1')?'none':'', spec:(()=>{ const el=[].slice.call($('dpEdit').querySelectorAll('[data-dpspec]')).filter((x)=>/Platform/.test(x.getAttribute('data-dpspec')))[0]; return el?el.value:''; })(),
    note:$('dpEdit').textContent }; });

console.log('=== ① Amazon の機種を読む ===');
{
  const t=await p.evaluate(()=>({ a:dpAmzPlat(window.__look), n:dpAmzPlat({ found:true, name:'テスト - Nintendo Switch' }), v:dpPlatOfText('プレイステーション・ヴィータ'), p4:dpPlatOfText('PlayStation®4'), none:dpAmzPlat({ found:true, name:'ねんどろいど テスト' }) }));
  ok(t.a.spec==='Sony PlayStation 3'&&t.a.src==='attr','★★Amazon の属性「PlayStation 3」→ Sony PlayStation 3');
  ok(t.n.spec==='Nintendo Switch'&&t.n.src==='name','属性が無ければ Amazon の商品名から（- Nintendo Switch）');
  ok(t.p4==='Sony PlayStation 4','「PlayStation®4」のような書き方も読む');
  ok(t.none===null,'機種の無い品（フィギュアなど）は何もしない');
}

console.log('=== ② 英題を手で「PS5 …」にして作る → Platform は Amazon の PS3 ===');
{
  await p.fill('#dpJan','4582224495559');
  await p.waitForTimeout(400);
  await p.evaluate(()=>{
    $('dpCost').value='900'; $('dpCond').value='UVG'; $('dpCond').dispatchEvent(new Event('change'));
    dp.pics=[{ url:'https://img.example/i/20261207/a.jpg', key:'a', w:1600, h:1600 }]; dpPicRender();
    $('dpTen').value="Used PS5 JoJo's Bizarre Adventure All Star Battle Japan Import"; $('dpTen').dispatchEvent(new Event('change'));
    dpMakeGo();
  });
  await p.waitForTimeout(300);
  const t=await st();
  console.log('   '+JSON.stringify({ title:t.title, plat:t.plat, src:t.src, warn:t.warn, btns:t.btns }));
  ok(t.plat==='Sony PlayStation 3'&&t.src==='amazon_attr','★★★Platform は英題（PS5）ではなく Amazon の機種（PS3）から入れる');
  ok(/Amazon の商品情報から/.test(t.note),'Item specifics の Platform に「Amazon の商品情報から」と出す');
  ok(/英題と Platform が食い違う/.test(t.warn)&&/英題の機種（Sony PlayStation 5）が Amazon の機種（Sony PlayStation 3）と違います/.test(t.warn),'★英題と食い違えば今の警告に加えて「Amazon の機種と違う」と出す');
  ok(t.btns.length===1&&/Platform を Sony PlayStation 5 に直す（英題に合わせる）/.test(t.btns[0])&&t.verify==='none','★「Platform を ○○ に直す」ボタン・出品待ちに入れられない');
}

console.log('=== ③ 前の Platform（PS5）が残っていても、英題を PS3 に直したら Platform も PS3 ===');
{
  /* 前の流れで Platform が PS5 になっていた行（出品リストの「specs を英題に合わせる」などで）。 */
  await p.evaluate(()=>{ const r=dpRow(); r.specs.platform='Sony PlayStation 5'; csvSaveList(); dpEditRender(); });
  const b=await st();
  ok(b.plat==='Sony PlayStation 5'&&b.btns.some((x)=>/Platform を Sony PlayStation 3 に直す（Amazon の機種）/.test(x)),'Platform が Amazon と違えば「Platform を Sony PlayStation 3 に直す（Amazon の機種）」');
  /* 英題を PS3 に直す（下の英題の欄）。 */
  await p.evaluate(()=>{ const el=$('dpTitle'); el.value="Used PS3 JoJo's Bizarre Adventure All Star Battle Japan Import"; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
  const t=await st();
  console.log('   '+JSON.stringify({ title:t.title, plat:t.plat, game:t.game, warn:t.warn, btns:t.btns, verify:t.verify }));
  ok(t.plat==='Sony PlayStation 3'&&t.spec==='Sony PlayStation 3','★★★英題を PS5 → PS3 に直したら Platform も PS3 になる');
  ok(t.game==="JoJo's Bizarre Adventure All Star Battle",'Game Name も英題から作り直す');
  ok(!t.warn&&!t.btns.length&&t.verify==='','★★食い違いが消えて出品待ちに入れられる');
  /* 「作る」を押し直しても同じ。 */
  await p.evaluate(()=>{ const r=dpRow(); r.specs.platform='Sony PlayStation 5'; csvSaveList(); dpMakeGo(); });
  await p.waitForTimeout(200);
  const u=await st();
  ok(u.plat==='Sony PlayStation 3'&&!u.warn,'★★「作る」を押し直したら Item specifics を作り直す（Platform は Amazon の PS3）');
}

console.log('=== ④ 手で直した項目は残す ===');
{
  await p.evaluate(()=>{
    const ins=[].slice.call($('dpEdit').querySelectorAll('[data-dpspec]'));
    const pub=ins.filter((x)=>/Publisher/.test(x.getAttribute('data-dpspec')))[0];
    pub.value='Bandai Namco Games'; pub.dispatchEvent(new Event('change'));
  });
  await p.evaluate(()=>{ const pl=[].slice.call($('dpEdit').querySelectorAll('[data-dpspec]')).filter((x)=>/Platform/.test(x.getAttribute('data-dpspec')))[0];
    pl.value='Sony PlayStation 5'; pl.dispatchEvent(new Event('change')); });
  const a=await st();
  ok(a.plat==='Sony PlayStation 5'&&/英題と Platform が食い違う（英題：Sony PlayStation 3／Platform：Sony PlayStation 5）/.test(a.warn),'★Item specifics の欄で手で直した Platform が英題と違えば止める');
  ok(a.btns.some((x)=>/Platform を Sony PlayStation 3 に直す（Amazon の機種）/.test(x))&&a.verify==='none','★「Platform を Sony PlayStation 3 に直す（Amazon の機種）」');
  await p.evaluate(()=>{ dpMakeGo(); });
  await p.waitForTimeout(200);
  const b=await p.evaluate(()=>{ const o=dpCols(dpRow()); return { plat:o[dpPlatCol(o)], pub:o['C:Publisher'] }; });
  ok(b.plat==='Sony PlayStation 5'&&b.pub==='Bandai Namco Games','★★「作る」を押し直しても、手で直した項目（Platform・Publisher）は残す');
  await p.click('[data-dpplatamz="1"]');
  const c=await st();
  const pub=await p.evaluate(()=>dpCols(dpRow())['C:Publisher']);
  ok(c.plat==='Sony PlayStation 3'&&!c.warn&&c.verify===''&&pub==='Bandai Namco Games','★★★ボタンで Platform を Amazon の機種に直す（ほかの手で直した項目はそのまま）');
}

console.log('=== ⑤ 英題に合わせるボタン（Amazon が違うと思うとき）===');
{
  await p.evaluate(()=>{ $('dpTen').value="Used PS5 JoJo's Bizarre Adventure All Star Battle Japan Import"; $('dpTen').dispatchEvent(new Event('change')); });
  const a=await st();
  ok(a.plat==='Sony PlayStation 3'&&a.btns.some((x)=>/英題に合わせる/.test(x)),'英題を PS5 にしても Platform は Amazon の PS3 のまま（ボタンで選べる）');
  await p.click('[data-dpplat="Sony PlayStation 5"]');
  const b=await st();
  ok(b.plat==='Sony PlayStation 5'&&b.manual==='Sony PlayStation 5'&&/手で選んだ値/.test(b.note),'★英題に合わせる：手で選んだ値として控える');
  await p.evaluate(()=>{ dpMakeGo(); });
  await p.waitForTimeout(200);
  ok((await st()).plat==='Sony PlayStation 5','手で選んだ値は「作る」を押し直しても残す');
  await p.evaluate(()=>{ $('dpTen').value="Used PS3 JoJo's Bizarre Adventure All Star Battle Japan Import"; $('dpTen').dispatchEvent(new Event('change')); });
  const c=await st();
  ok(c.btns.some((x)=>/Amazon の機種/.test(x))&&/食い違う/.test(c.warn),'英題を PS3 に戻すと、また「Amazon の機種に直す」ボタン');
  await p.click('[data-dpplatamz="1"]');
  const d=await st();
  ok(d.plat==='Sony PlayStation 3'&&d.manual===''&&!d.warn,'Amazon の機種に戻す（手で選んだ値を消す）');
}

console.log('=== ⑥ 「最低売値」の「$」は入力欄の横 ===');
{
  const t=await p.evaluate(()=>{
    const f=$('dpFloor'), u=f.parentElement.querySelector('.unit'), pr=$('dpPrice'), pu=pr.parentElement.querySelector('.unit');
    const a=f.getBoundingClientRect(), b=u.getBoundingClientRect(), c=pr.getBoundingClientRect(), d=pu.getBoundingClientRect(), box=$('dpEdit').getBoundingClientRect();
    return { same:Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<4&&b.left>=a.right-1, same2:Math.abs((c.top+c.bottom)/2-(d.top+d.bottom)/2)<4, inside:b.right<=box.right+1, w:window.innerWidth,
      label:f.closest('.row').querySelector('label').textContent };
  });
  ok(t.w===375&&t.same&&t.inside,'★★★幅 375px でも「最低売値」の「$」は入力欄のすぐ横（下の行に落ちない）');
  ok(t.same2&&/最低売値/.test(t.label)&&/オファーの自動拒否/.test(t.label),'売値も同じ・ラベルは「最低売値（オファーの自動拒否）」のまま');
  await p.selectOption('#dpFmt','auction');
  const a=await p.evaluate(()=>{ const ok2=(id)=>{ const f=$(id), u=f.parentElement.querySelector('.unit'); const a=f.getBoundingClientRect(), b=u.getBoundingClientRect(); return Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<4; }; return ok2('dpAucStart')&&ok2('dpBin'); });
  ok(a,'オークションの開始価格・即決価格も「$」は横');
  await p.selectOption('#dpFmt','fixed');
}
ok((await p.evaluate(()=>window.__add))===0,'★★★最後まで出品（/direct/add）はしない');
await T.done();
})();
