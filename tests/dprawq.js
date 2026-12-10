/* 画面：スマホで出品の「写真を足す」→「そのまま使う」を、加工の一覧の最後に入れる（8.207・カジの報告・12/10）

   「写真を撮る（背景を白に）」で撮った3枚が加工の一覧にある（まだ上げていない）ときに、「📷 写真を足す」→「そのまま使う」で1枚足すと、
   その1枚だけ下の出品の写真に直接入って「1 メイン」になり、あとで上げた白背景の3枚が2〜4枚目になっていた。
   ・加工の一覧にまだ上げていない写真があるあいだは、「そのまま使う」も加工の一覧の最後に入れる（「そのまま」の印・加工しない・加工後／元は出さない）
   ・←→で並べ替えられ、「選んだ写真を上げる」で一覧の順に上げる
   ・一覧が空のとき・⚙「背景を白にする」が切のときは、今までどおり出品の写真に直接足す
   ・見出し：上「加工の一覧（まだ出品の写真に入っていません）」・下「出品に使う写真（この順で出品します）」
   ・写真は 12枚まで・上げている途中は足さない・出品済みの行の写真は今までどおり
   画像サーバーへの通信は作り物。 */
const { harness }=require('./lib');
const T=harness('画面：「そのまま使う」写真を加工の一覧に入れる（8.207）');
const ok=T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(async()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='t';
  window.__up=0; window.__hold=null;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/img\.example\/upload/.test(url)){ if(window.__hold)await window.__hold; const n=++window.__up; return res({ url:'https://img.example/i/20261210/0123abcd-4567-89ab-cdef-0123456789'+String(10+n)+'.jpg', key:'20261210/k'+n+'.jpg' }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change'));
  window.__mkBlob=async(color)=>{ const cv=document.createElement('canvas'); cv.width=1200; cv.height=1200; const g=cv.getContext('2d'); g.fillStyle=color; g.fillRect(0,0,1200,1200);
    return await new Promise((r)=>cv.toBlob(r,'image/jpeg',0.9)); };
  /* 撮って加工が済んだ3枚（A・B・C）。 */
  const mk=async(id,color)=>{ const b=await window.__mkBlob(color);
    return { id, src:b, srcURL:URL.createObjectURL(b), mode:'cut', st:'done', out:b, outURL:URL.createObjectURL(b), ms:1200, warn:[], err:'', pick:'out', eng:'', prWhy:'' }; };
  dpBg.items=[await mk('A','#a00'),await mk('B','#0a0'),await mk('C','#00a')];
  dpBg.restored=true;
  for(const it of dpBg.items)await dpBgSaveIt(it);
  dpBgRender();
});
/* 「📷 写真を足す」で選んだことにする（n 枚）→「そのまま使う」。 */
const addRaw=async(n)=>{ await p.evaluate(async(n)=>{ const fs=[]; for(let k=0;k<n;k++){ const b=await window.__mkBlob('#'+['ccc','999','666'][k%3]); fs.push(new File([b],'raw'+k+'.jpg',{ type:'image/jpeg' })); }
  const dt=new DataTransfer(); fs.forEach((f)=>dt.items.add(f)); $('dpPicFile').files=dt.files; $('dpPicFile').dispatchEvent(new Event('change')); },n);
  await p.waitForFunction(()=>$('dpPicAsk').style.display!=='none',null,{ timeout:3000 });
  await p.evaluate(()=>$('dpPicAskRaw').click()); await p.waitForTimeout(200); };
const st=()=>p.evaluate(async()=>({ ids:dpBg.items.map((x)=>x.st==='raw'?'R':x.id).join(''), sts:dpBg.items.map((x)=>x.st).join(','), pics:dp.pics.length,
  saved:((await pjIdbGet('pj:bgq:ids'))||[]).length,
  caps:[].slice.call($('dpBgBox').querySelectorAll('.pcap')).map((x)=>x.textContent),
  btns:[].slice.call($('dpBgBox').querySelectorAll('.pcell')).map((c)=>[].slice.call(c.querySelectorAll('.pbtns')[0].children).map((b)=>b.textContent).join('|')),
  head:($('dpBgHead')||{}).textContent||'', phead:($('dpPicHead')||{}).textContent||'', pbox:$('dpPicBox').textContent, note:$('dpBgNote').textContent, up:window.__up }));

console.log('=== ① 加工の一覧に3枚あるとき「そのまま使う」→ 一覧の4枚目 ===');
{
  await addRaw(1);
  const t=await st();
  console.log('   '+JSON.stringify(Object.assign({},t,{ caps:t.caps.join(' / ') })));
  ok(t.ids==='ABCR'&&t.pics===0&&t.up===0,'★★★「そのまま使う」の写真は加工の一覧の最後（4枚目）に入る（出品の写真には入れない・まだ上げない）');
  ok(/^4\. そのまま（加工しない）/.test(t.caps[3]),'★★「そのまま」の印');
  ok(t.btns[3]==='そのまま|×'&&t.btns[0]==='加工後|元|×','★★加工後／元の切り替えは出さない（ほかの写真は今までどおり）');
  ok(t.saved===4,'端末の控えにも入れる（開き直しても残る）');
  ok(/1枚を加工の一覧の最後に入れました/.test(t.note),'入れたことを知らせる');
  await p.waitForTimeout(300);
  ok((await p.evaluate(()=>dpBg.items[3].st==='raw'&&!dpBg.busy)),'★加工はしない（待ちにならない）');
}

console.log('=== ② 見出し ===');
{
  const t=await st();
  ok(t.head==='加工の一覧（まだ出品の写真に入っていません）','★★★上の見出し「加工の一覧（まだ出品の写真に入っていません）」');
  ok(t.phead==='出品に使う写真（この順で出品します）'&&/まだありません/.test(t.pbox),'★★★下の見出し「出品に使う写真（この順で出品します）」（まだ無いときもそう出す）');
}

console.log('=== ③ 大きく見る・並べ替え ===');
{
  const z=await p.evaluate(()=>{ dpBgZoomOpen(3); const o={ txt:$('pjLight').textContent, sel:!!$('pjLight').querySelector('select'), pick:$('pjLight').querySelectorAll('[data-dpbgpick]').length, imgs:$('pjLight').querySelectorAll('img').length }; pjLightClose(); return o; });
  ok(/4枚目・そのまま使う（加工しない）/.test(z.txt)&&!z.sel&&z.pick===0&&z.imgs===1,'★大きく見ると、その写真だけ（加工前・加工後・やり方は出さない）');
  await p.click('#dpBgBox [data-dpbg="3"] [data-dpbgmv="-1"]');
  await p.waitForTimeout(100);
  await p.click('#dpBgBox [data-dpbg="2"] [data-dpbgmv="-1"]');
  await p.waitForTimeout(100);
  await p.click('#dpBgBox [data-dpbg="1"] [data-dpbgmv="-1"]');
  await p.waitForTimeout(100);
  const t=await st();
  ok(t.ids==='RABC'&&/^1\. そのまま/.test(t.caps[0]),'★★★←→で並べ替えられる（そのまま使う写真を1枚目に）');
  ok(await p.evaluate(()=>{ const it=dpBg.items[0]; const b=document.createElement('button'); b.setAttribute('data-dpbgpick','out'); b.setAttribute('data-i','0'); const d=document.createElement('div'); d.appendChild(b); dpBgBind(d,false); b.click(); return it.pick==='orig'&&it.st==='raw'; }),'切り替えを押しても変わらない（そのまま）');
}

console.log('=== ④ 4枚まとめて一覧の順に上げる ===');
{
  await p.click('#dpBgUp');
  await p.waitForFunction(()=>!dpBg.up&&dp.pics.length===4,null,{ timeout:20000 });
  const t=await p.evaluate(async()=>({ ids:dp.pics.map((x)=>x.bgId?(dpBg.items.length,x.bgId):'?'), raw0:dp.pics[0], left:dpBg.items.length, saved:((await pjIdbGet('pj:bgq:ids'))||[]).length,
    main:$('dpPicBox').querySelector('.pcell.main .pcap').textContent.slice(0,5), up:window.__up, head:!!$('dpBgHead'), phead:($('dpPicHead')||{}).textContent||'' }));
  console.log('   '+JSON.stringify({ ids:t.ids, bg0:t.raw0.bg, orig0:!!t.raw0.orig, left:t.left, up:t.up }));
  ok(t.ids.slice(1).join('')==='ABC'&&t.raw0.bgId&&!/^[ABC]$/.test(t.raw0.bgId),'★★★一覧の順（そのまま・A・B・C）で出品の写真に足す（1枚目がメイン）');
  ok(t.raw0.bg===''&&!t.raw0.orig,'★そのまま使う写真は加工の印なし・元の写真を別に残さない（同じ写真）');
  ok(t.up===4+3,'上げた数：そのまま1枚＋加工した3枚（元の写真も3枚）');
  ok(t.left===0&&t.saved===0&&!t.head,'上げ終わったら一覧と控えから消す・上の見出しも消える');
  ok(t.phead==='出品に使う写真（この順で出品します）'&&/1 メイン/.test(t.main),'下の見出しと 1 メイン');
}

console.log('=== ⑤ 一覧が空なら今までどおり出品の写真に直接 ===');
{
  const n0=await p.evaluate(()=>dp.pics.length);
  await addRaw(1);
  await p.waitForFunction((n0)=>dp.pics.length===n0+1&&!dp.picBusy,n0,{ timeout:8000 });
  ok((await p.evaluate(()=>dpBg.items.length))===0,'★★★加工の一覧が空なら、出品の写真に直接足す（今までどおり）');
  /* ⚙ 背景を白にするが切なら、一覧に写真が残っていても直接（聞かない）。 */
  await p.evaluate(async()=>{ const b=await window.__mkBlob('#0aa'); dpBg.items=[{ id:'Z', src:b, srcURL:URL.createObjectURL(b), mode:'cut', st:'done', out:b, outURL:URL.createObjectURL(b), ms:1, warn:[], err:'', pick:'out' }]; dpBgRender();
    $('dpBgWhiteOn').checked=false; $('dpBgWhiteOn').dispatchEvent(new Event('change')); });
  const n1=await p.evaluate(()=>dp.pics.length);
  await p.evaluate(async()=>{ const b=await window.__mkBlob('#555'); const dt=new DataTransfer(); dt.items.add(new File([b],'x.jpg',{ type:'image/jpeg' })); $('dpPicFile').files=dt.files; $('dpPicFile').dispatchEvent(new Event('change')); });
  await p.waitForFunction((n1)=>dp.pics.length===n1+1&&!dp.picBusy,n1,{ timeout:8000 });
  ok((await p.evaluate(()=>dpBg.items.length===1&&$('dpPicAsk').style.display==='none')),'★⚙「背景を白にする」が切なら今までどおり直接足す');
  await p.evaluate(()=>{ $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change')); });
}

console.log('=== ⑥ 12枚まで・上げている途中 ===');
{
  /* いま出品の写真 6枚＋一覧 1枚（Z）。あと5枚まで。 */
  const n=await p.evaluate(()=>dp.pics.length+dpBg.items.length);
  await addRaw(3); await addRaw(3);
  const t=await p.evaluate(()=>({ tot:dp.pics.length+dpBg.items.length, raw:dpBg.items.filter((x)=>x.st==='raw').length, note:$('dpBgNote').textContent }));
  ok(n===7&&t.tot===12&&t.raw===5&&/1枚は入れていません/.test(t.note)&&/12枚まで/.test(t.note),'★★写真は 12枚まで（出品の写真＋加工の一覧・超えた分は入れない）');
  await addRaw(1);
  ok(/12枚まで/.test(await p.evaluate(()=>$('dpBgNote').textContent))&&(await p.evaluate(()=>dp.pics.length+dpBg.items.length))===12,'満杯なら入れない');
  /* 上げている途中は足さない。 */
  await p.evaluate(()=>{ dpBgRemove(dpBg.items[dpBg.items.length-1].id); dpBg.up=true; dp.picBusy=true; });
  await addRaw(1);
  const u=await p.evaluate(()=>({ tot:dp.pics.length+dpBg.items.length, note:$('dpBgNote').textContent }));
  ok(u.tot===11&&/いま写真を上げています/.test(u.note),'★★上げている途中は足さない（今までどおり）');
  await p.evaluate(()=>{ dpBg.up=false; dp.picBusy=false; dpBgRender(); });
}

console.log('=== ⑦ 開き直しても「そのまま」のまま ===');
{
  await p.evaluate(async()=>{ await dpBgSaveIds(); await new Promise((r)=>setTimeout(r,200)); dpBg.items=[]; dpBg.restored=false; dpBgRender(); dpBgShow(); });
  /* Z は控えずに置いたので、戻るのは「そのまま」の4枚。 */
  await p.waitForFunction(()=>dpBg.items.length===4&&!dpBg.busy,null,{ timeout:8000 });
  const t=await st();
  ok(t.sts==='raw,raw,raw,raw'&&t.btns[0]==='そのまま|×','★★端末の控えから「そのまま」のまま戻る（加工しない）');
}
await T.done();
})();
