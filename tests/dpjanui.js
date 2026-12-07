/* 画面：スマホで出品の ① JAN まわりの見た目（8.189・カジの依頼）

   起きたこと：JAN が入力欄と、その下の大きな「4 570232 588059」の2か所に出て重なって見えた。「引く」ボタンが1行下にあった。
   ・1行に［📷 JANを撮る］［JANを手で入れる（入力欄）］［🔍］。🔍 の読み上げ名は「引く」。押せる大きさは今と同じくらい
   ・大きな JAN の表示はやめる
   ・バーコードで読み取ったときは入力欄に入れない（空のまま・薄い字で「JANを手で入れる」）
   ・引けたら ASIN の左に JAN を同じ大きさで出す（例：JAN 4570232588059　ASIN B0H68HLR6J　重さ 170g）
   ・手で入れて 🔍 のときも、引けたら入力欄を空に戻し、同じく ASIN の左に JAN を出す
   ・引けなかったときは入力欄の JAN をそのまま残し、「見つかりませんでした」の下に入れた JAN を出す
   **出品はしない**（/direct/add は呼ばない）。通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の JAN まわりの見た目（8.189）');
const ok = T.ok;
const NENDO='4570232588059', NONE='4902370550467';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(({ NENDO })=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__add=0; window.__looks=[]; window.__fail=false;
  window.__found={ ok:true, jan:NENDO, found:true, asin:'B0H68HLR6J', name:'ねんどろいど テストの品', gram:170, rank:5200,
    low:{ new:{ low:7800, n:6 }, used:null },
    cls:{ group:'toy_display_on_website', groupName:'おもちゃ', browse:'フィギュア・人形', ptype:'TOY_FIGURE', brand:'テスト' },
    plat_texts:[] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body&&typeof o.body==='string'?JSON.parse(o.body):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url)){
      const j=new URL(url).searchParams.get('jan'); window.__looks.push(j);
      if(window.__fail)throw new Error('ネットにつながりません');
      return res(j===NENDO?window.__found:{ ok:true, jan:j, found:false, why:'カタログに無い' });
    }
    if(/title\.example\/figure-titles/.test(url))return res({ results:(body.items||[]).map(()=>({ status:'ok', sources:['amazon_jp'], candidates:[],
      fields:{ brand:'', series:'Test', chara:'Test', variant:'', line:'Nendoroid', item_name:'Nendoroid Test', scale:'', item_type:'figure', origin:'China' } })) });
    if(/title\.example\/titles/.test(url))return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:'Nendoroid Test', sources:['amazon_us'], candidates:[] })) });
    if(/\/direct\/add/.test(url)){ window.__add++; return res({ ok:false }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
},{ NENDO });
await p.waitForTimeout(100);
/* ① JAN の欄（入力欄の値・引けた欄の文字・大きな JAN が無いこと）。 */
const st=()=>p.evaluate(()=>{
  const L=$('dpLook'), fs=parseFloat(getComputedStyle(L).fontSize);
  const big=[...L.querySelectorAll('*')].some((e)=>parseFloat(getComputedStyle(e).fontSize)>fs+0.5);
  return { inp:$('dpJan').value, ph:$('dpJan').placeholder, look:L.textContent, html:L.innerHTML, jan:dp.jan,
    bigEl:!!$('dpJanBig'), big, note:$('dpJanNote').textContent };
});

console.log('=== ① ボタンの並び：［📷 JANを撮る］［JANを手で入れる］［🔍］を1行に ===');
{
  const r=await p.evaluate(()=>{
    const row=$('dpJanRow'), cam=$('dpJanCam'), inp=$('dpJan'), go=$('dpJanGo');
    const R=(e)=>e.getBoundingClientRect();
    const rr=R(row), a=R(cam), b=R(inp), c=R(go);
    return { kids:[...row.children].map((e)=>e.id), cam:cam.textContent.trim(), ph:inp.placeholder, go:go.textContent.trim(),
      aria:go.getAttribute('aria-label'), title:go.getAttribute('title'),
      oneLine:Math.abs(a.top-b.top)<2&&Math.abs(b.top-c.top)<2, order:a.right<=b.left+1&&b.right<=c.left+1,
      inRow:c.right<=rr.right+0.5&&a.left>=rr.left-0.5, over:row.scrollWidth>row.clientWidth+1,
      goW:c.width, goH:c.height, inpW:b.width, camH:a.height,
      oldBtn:[...document.querySelectorAll('#dpBox button')].some((e)=>e.textContent.trim()==='引く'),
      oldCam:/バーコードを撮る/.test($('dpBox').textContent) };
  });
  console.log('   '+JSON.stringify({ kids:r.kids, goW:Math.round(r.goW), goH:Math.round(r.goH), inpW:Math.round(r.inpW), camH:Math.round(r.camH) }));
  ok(r.kids.join()==='dpJanCam,dpJan,dpJanGo','★★★1行に［📷 JANを撮る］［入力欄］［🔍］の順');
  ok(r.oneLine&&r.order&&r.inRow&&!r.over,'★★★幅 375px でも3つが同じ行に収まる（はみ出さない）');
  ok(r.cam==='📷 JANを撮る'&&!r.oldCam,'★★「📷 バーコードを撮る」→「📷 JANを撮る」');
  ok(r.ph==='JANを手で入れる','入力欄の薄い字は「JANを手で入れる」');
  ok(r.go==='🔍'&&!r.oldBtn,'★★「引く」は虫めがね（🔍）に');
  ok(r.aria==='引く'&&r.title==='引く','★★🔍 の読み上げ用の名前は「引く」のまま');
  ok(r.goW>=44&&r.goH>=36,'★押せる大きさ（幅 44px 以上・高さは今と同じくらい）');
  ok(r.inpW>=110,'入力欄に13桁が入る幅がある');
  ok((await p.getByRole('button',{ name:'引く', exact:true }).count())===1,'読み上げ（役割と名前）で「引く」ボタンが1つ見つかる');
  ok((await st()).bigEl===false,'★★★大きな JAN の表示（4 570232 588059）は無い');
}

console.log('=== ② 4570232588059 をカメラで読み取る → 入力欄は空・ASIN の左に JAN ===');
{
  await p.evaluate(()=>{ window.__looks=[]; dpCam.on=true; dpCamDone('4570232588059'); });
  const mid=await st();
  ok(mid.inp===''&&/JAN 4570232588059/.test(mid.look),'読み取った直後（引いているあいだ）：入力欄は空、JAN は下の欄に1か所だけ');
  await p.waitForTimeout(200);
  const s=await st();
  console.log('   '+JSON.stringify({ inp:s.inp, look:s.look }));
  ok((await p.evaluate(()=>window.__looks.slice())).join()===NENDO,'★読み取った JAN で引く');
  ok(s.inp===''&&s.ph==='JANを手で入れる','★★★読み取ったときは入力欄に入れない（空のまま・薄い字で「JANを手で入れる」）');
  ok(/JAN 4570232588059　ASIN B0H68HLR6J　重さ 170g/.test(s.look),'★★★引けたら ASIN の左に JAN（JAN 4570232588059　ASIN B0H68HLR6J　重さ 170g）');
  ok(!s.bigEl&&!s.big,'★★JAN は ASIN と同じ大きさ（大きな表示は無い）');
  ok((s.look.match(/4570232588059/g)||[]).length===1&&s.inp.indexOf(NENDO)<0,'★★JAN は画面に1か所だけ（重ならない）');
  ok(/見つかりました/.test(s.note)&&s.jan===NENDO,'見つかりました・この品の JAN は覚えている');
  /* 開き直したとき（控えから戻す）も入力欄は空のまま。 */
  const re=await p.evaluate(()=>{ dpLoad(); dpLookShow(); return { inp:$('dpJan').value, look:$('dpLook').textContent }; });
  ok(re.inp===''&&/JAN 4570232588059　ASIN/.test(re.look),'★開き直しても入力欄は空・JAN は ASIN の左');
}

console.log('=== ③ 写真からバーコードを読んでも同じ ===');
{
  await p.evaluate(()=>{ dpReset(); window.__looks=[]; window.dpJanFromFile=()=>Promise.resolve('4570232588059'); });
  await p.setInputFiles('#dpJanFile',{ name:'bar.jpg', mimeType:'image/jpeg', buffer:Buffer.from([0xff,0xd8,0xff,0xd9]) });
  await p.waitForTimeout(250);
  const s=await st();
  ok(s.inp===''&&/JAN 4570232588059　ASIN B0H68HLR6J/.test(s.look)&&!s.bigEl,'★★写真から読んだときも入力欄は空・ASIN の左に JAN');
}

console.log('=== ④ 手で入れて 🔍 → 引けたら入力欄を空に戻し、ASIN の左に JAN ===');
{
  await p.evaluate(()=>{ dpReset(); window.__looks=[]; $('dpJan').value='4570232588059'; });
  const before=await st();
  ok(before.inp===NENDO&&!/4570232588059/.test(before.look),'押す前：JAN は入力欄だけ（下の欄には出さない）');
  await p.click('#dpJanGo');
  await p.waitForTimeout(200);
  const s=await st();
  console.log('   '+JSON.stringify({ inp:s.inp, look:s.look }));
  ok((await p.evaluate(()=>window.__looks.slice())).join()===NENDO,'★🔍 を押すと引く');
  ok(s.inp==='','★★★引けたら入力欄を空に戻す');
  ok(/JAN 4570232588059　ASIN B0H68HLR6J　重さ 170g/.test(s.look)&&!s.bigEl,'★★★読み取りと同じく ASIN の左に JAN（大きな表示は無い）');
  /* 13桁そろったら自動で引く（8.180）も同じ。 */
  await p.evaluate(()=>{ dpReset(); window.__looks=[]; });
  await p.fill('#dpJan',NENDO);
  await p.waitForTimeout(200);
  const a=await st();
  ok(a.inp===''&&/JAN 4570232588059　ASIN/.test(a.look),'★13桁そろって自動で引いたときも入力欄を空にして ASIN の左に JAN');
  /* 入力欄が空のまま 🔍：いまの JAN を引き直す（読み取ったあとに押しても困らない）。 */
  await p.evaluate(()=>{ window.__looks=[]; });
  await p.click('#dpJanGo');
  await p.waitForTimeout(200);
  const b=await st();
  ok((await p.evaluate(()=>window.__looks.slice())).join()===NENDO&&b.inp===''&&/JAN 4570232588059　ASIN/.test(b.look),'入力欄が空で 🔍：いまの JAN を引き直す（欄は空のまま）');
  /* Enter でも同じ。 */
  await p.evaluate(()=>{ dpReset(); window.__looks=[]; $('dpJan').value='4570232588059'; });
  await p.press('#dpJan','Enter');
  await p.waitForTimeout(200);
  const e=await st();
  ok(e.inp===''&&/JAN 4570232588059　ASIN/.test(e.look),'Enter で引いたときも同じ');
}

console.log('=== ⑤ 引けなかったとき：入力欄の JAN は残し、「見つかりませんでした」の下に JAN ===');
{
  await p.evaluate(({ NONE })=>{ dpReset(); window.__looks=[]; $('dpJan').value=NONE; },{ NONE });
  await p.click('#dpJanGo');
  await p.waitForTimeout(200);
  const s=await st();
  console.log('   '+JSON.stringify({ inp:s.inp, look:s.look }));
  ok(s.inp===NONE,'★★★引けなかったときは入力欄の JAN をそのまま残す');
  ok(/見つかりませんでした[\s\S]*<br>JAN 4902370550467$/.test(s.html),'★★★「見つかりませんでした」の下に入れた JAN を出す');
  ok(!s.bigEl&&!s.big,'大きな表示は無い');
  const re=await p.evaluate(()=>{ dpLoad(); dpLookShow(); return $('dpJan').value; });
  ok(re===NONE,'開き直しても入力欄の JAN は残る');
  /* 読み取った JAN が見つからなかったとき：入力欄は空のまま、下に JAN。 */
  await p.evaluate(()=>{ dpReset(); dpCam.on=true; dpCamDone('4902370550467'); });
  await p.waitForTimeout(200);
  const c=await st();
  ok(c.inp===''&&/見つかりませんでした[\s\S]*<br>JAN 4902370550467$/.test(c.html),'読み取った JAN が見つからないとき：入力欄は空のまま・「見つかりませんでした」の下に JAN');
}

console.log('=== ⑥ 通信できなかったとき：読み取った JAN が見えなくならない ===');
{
  await p.evaluate(()=>{ dpReset(); window.__fail=true; dpCam.on=true; dpCamDone('4570232588059'); });
  await p.waitForTimeout(200);
  const s=await st();
  ok(s.inp===''&&s.look==='JAN 4570232588059'&&/通信できませんでした/.test(s.note),'★通信できなくても JAN は下の欄に1か所出ている（入力欄は空）');
  await p.evaluate(()=>{ window.__fail=false; window.__looks=[]; });
  await p.click('#dpJanGo');
  await p.waitForTimeout(200);
  const b=await st();
  ok((await p.evaluate(()=>window.__looks.slice())).join()===NENDO&&/JAN 4570232588059　ASIN/.test(b.look),'つながったら 🔍 で引き直せる');
  ok((await p.evaluate(()=>window.__add))===0,'★★★実際の出品はしない（/direct/add を呼ばない）');
}
await T.done();
})();
