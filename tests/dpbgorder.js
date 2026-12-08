/* 画面：スマホで出品の写真の加工の一覧（dpBgBox）で順番を入れ替える（8.200・カジの依頼）

   ・各写真に ← →（「加工後／元／×」の下の2段目）。押すと隣の写真と入れ替わる。1枚目の ← と最後の → は押せない
   ・上げている途中・加工の途中（dpBg.up・dpBg.busy）は押せない
   ・「選んだ写真を上げる」は並べ替えた順で出品の写真に足す
   ・並べ替えた順は端末の控え（pj:bgq:ids）にも残す（開き直しても同じ順）
   ・大きく見ている最中（pjLight）は「何枚目」も新しい順に合わせる
   ・上げたあとの③の一覧の「← × →」は今のまま
   画像サーバーへの通信は作り物。 */
const { harness }=require('./lib');
const T=harness('画面：写真の加工の一覧で順番を入れ替える（8.200）');
const ok=T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(async()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='t';
  window.__up=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/img\.example\/upload/.test(url)){ const n=++window.__up; return res({ url:'https://img.example/i/20261208/0123abcd-4567-89ab-cdef-0123456789'+String(10+n)+'.jpg', key:'20261208/k'+n+'.jpg' }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change'));
  /* 加工済みの写真4枚（A・B・C・D）を一覧に置く。 */
  const mk=async(id,color)=>{ const cv=document.createElement('canvas'); cv.width=1200; cv.height=1200; const g=cv.getContext('2d'); g.fillStyle=color; g.fillRect(0,0,1200,1200);
    const b=await new Promise((r)=>cv.toBlob(r,'image/jpeg',0.9));
    return { id, src:b, srcURL:URL.createObjectURL(b), mode:'cut', st:'done', out:b, outURL:URL.createObjectURL(b), ms:1200, warn:[], err:'', pick:'orig', eng:'', prWhy:'' }; };
  dpBg.items=[await mk('A','#a00'),await mk('B','#0a0'),await mk('C','#00a'),await mk('D','#aa0')];
  dpBg.restored=true;
  for(const it of dpBg.items)await dpBgSaveIt(it);
  dpBgRender();
});
const st=()=>p.evaluate(async()=>({ ids:dpBg.items.map((x)=>x.id).join(''), saved:((await pjIdbGet('pj:bgq:ids'))||[]).join(''),
  caps:[].slice.call($('dpBgBox').querySelectorAll('.pcap')).map((x)=>x.textContent.slice(0,2)).join(''),
  mv:[].slice.call($('dpBgBox').querySelectorAll('[data-dpbgmv]')).map((b)=>(b.disabled?'x':'o')).join(''),
  rows:[].slice.call($('dpBgBox').querySelectorAll('[data-dpbg="0"] .pbtns')).map((r)=>[].slice.call(r.querySelectorAll('button')).map((b)=>b.textContent).join('|')) }));

console.log('=== ① 各写真に ← →（2段目）===');
{
  const t=await st();
  console.log('   '+JSON.stringify(t));
  ok(t.rows.length===2&&t.rows[0]==='加工後|元|×'&&t.rows[1]==='←|→','★★「加工後／元／×」の下に2段目として ← →');
  ok(t.mv==='xoooooox','★1枚目の ← と最後の → は押せない');
  const wide=await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth);
  ok(wide,'375px で右にはみ出さない');
}

console.log('=== ② 押すと隣の写真と入れ替わる・控えにも残す ===');
{
  await p.click('#dpBgBox [data-dpbg="0"] [data-dpbgmv="1"]');
  await p.waitForTimeout(150);
  let t=await st();
  ok(t.ids==='BACD','★★★1枚目の → で2枚目と入れ替わる');
  ok(t.saved==='BACD','★★並べ替えた順を端末の控えにも残す');
  await p.click('#dpBgBox [data-dpbg="3"] [data-dpbgmv="-1"]');
  await p.waitForTimeout(150);
  t=await st();
  ok(t.ids==='BADC'&&t.saved==='BADC'&&t.caps==='1.2.3.4.','最後の ← で3枚目と入れ替わる（番号は並びどおり）');
  ok(await p.evaluate(()=>dpBgMove(0,-1)===false&&dpBgMove(3,1)===false&&dpBg.items.map((x)=>x.id).join('')==='BADC'),'端では動かない');
}

console.log('=== ③ 上げている途中・加工の途中は押せない ===');
{
  const t=await p.evaluate(()=>{ const o={};
    dpBg.up=true; dpBgRender(); o.up=[].slice.call($('dpBgBox').querySelectorAll('[data-dpbgmv]')).every((b)=>b.disabled); o.upMove=dpBgMove(1,1); dpBg.up=false;
    dpBg.busy=true; dpBgRender(); o.busy=[].slice.call($('dpBgBox').querySelectorAll('[data-dpbgmv]')).every((b)=>b.disabled); o.busyMove=dpBgMove(1,1); dpBg.busy=false;
    dpBgRender(); o.ids=dpBg.items.map((x)=>x.id).join(''); return o; });
  ok(t.up&&t.upMove===false,'★★上げている途中（dpBg.up）は押せない');
  ok(t.busy&&t.busyMove===false&&t.ids==='BADC','★★加工の途中（dpBg.busy）は押せない');
}

console.log('=== ④ 大きく見ている最中は「何枚目」も新しい順に ===');
{
  const t=await p.evaluate(()=>{ dpBgZoomOpen(1);      // A（2枚目）
    const a=$('pjLight').textContent.slice(0,12), id=$('pjLight').getAttribute('data-item');
    dpBgMove(1,1);                                      // A を3枚目へ
    const b=$('pjLight').textContent.slice(0,12), id2=$('pjLight').getAttribute('data-item'), open=$('pjLight').style.display==='block';
    dpBgMove(2,-1); dpBgMove(1,-1);                     // A を1枚目へ
    const c=$('pjLight').textContent.slice(0,22);
    pjLightClose();
    return { a, b, c, id, id2, open, ids:dpBg.items.map((x)=>x.id).join('') }; });
  console.log('   '+JSON.stringify(t));
  ok(/閉じる2枚目/.test(t.a)&&/閉じる3枚目/.test(t.b)&&t.id==='A'&&t.id2==='A'&&t.open,'★★★同じ写真のまま「2枚目」→「3枚目」に変わる');
  ok(/閉じる1枚目（メインになる写真）/.test(t.c)&&t.ids==='ABDC','1枚目に来たら「メインになる写真」');
}

console.log('=== ⑤ 開き直しても同じ順 ===');
{
  await p.evaluate(async()=>{ await dpBgSaveIds(); await new Promise((r)=>setTimeout(r,200)); dpBg.items=[]; dpBg.restored=false; dpBgRender(); dpBgShow(); });
  await p.waitForFunction(()=>dpBg.items.length===4&&!dpBg.busy,null,{ timeout:8000 });
  const t=await st();
  ok(t.ids==='ABDC'&&/前に撮った写真 4枚を戻しました/.test(await p.evaluate(()=>$('dpBgNote').textContent)),'★★★端末の控えから、並べ替えた順で戻る');
}

console.log('=== ⑥ 「選んだ写真を上げる」は並べ替えた順で出品の写真に足す ===');
{
  await p.evaluate(()=>{ dpBgMove(0,1); });             // B A D C
  await p.click('#dpBgUp');
  await p.waitForFunction(()=>!dpBg.up&&dp.pics.length===4,null,{ timeout:20000 });
  const t=await p.evaluate(async()=>({ pics:dp.pics.map((x)=>x.bgId).join(''), left:dpBg.items.length, saved:((await pjIdbGet('pj:bgq:ids'))||[]).length,
    btns:[].slice.call($('dpPicBox').querySelectorAll('[data-dppic="0"] .pbtns button')).map((b)=>b.textContent).join('|'),
    rows:$('dpPicBox').querySelectorAll('[data-dppic="0"] .pbtns').length, main:$('dpPicBox').querySelector('.pcell.main .pcap').textContent.slice(0,5) }));
  console.log('   '+JSON.stringify(t));
  ok(t.pics==='BADC','★★★並べ替えた順（B・A・D・C）で出品の写真に足す（1枚目がメイン）');
  ok(t.left===0&&t.saved===0,'上げ終わったら一覧と控えから消す（今までどおり）');
  ok(t.btns==='←|×|→'&&t.rows===1,'★③の一覧の「← × →」は今のまま');
}
await T.done();
})();
