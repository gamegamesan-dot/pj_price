/* 画面：MW の小さい写真を拡大して使う・カテゴリ候補の上位3件（8.179）

   ・⚙「MWの小さい写真を拡大して使う」（mwPicUpOn）は既定 切・pj-sync に送る
   ・拡大：1回に2倍までの段に分けて高品質の補間で長辺 1000px にする（picUpBlob）
   ・取り込み：pj-sync が up を付けた写真だけ拡大して上げ、控え（saved）に up・w・h を付ける
   ・出品リストの行に「拡大」の印・絞り込み「写真を拡大した行」
   ・カテゴリ候補：上位3件を並べる（自動では使わない）。選んだら（未登録なら登録して）その行に使い、
     MW の行は「同じ機種＋同じ言葉」の既定カテゴリ（⚙ mwCatRules）にも足せる。⚙が空なら今までどおり */
const { harness } = require('./lib');
const T = harness('画面：MW の小さい写真の拡大・カテゴリ候補の上位3件（8.179）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ if(d.type()==='prompt')await d.accept('microSD'); else await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='t';
  window.__mw=[]; window.__up=[]; window.__catAdd=[]; window.__cats=[{ code:'139973', name:'Video Games' },{ code:'261055', name:'Figures' },{ code:'261068', name:'Action Figures' }];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body&&typeof o.body==='string'?JSON.parse(o.body):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings$/.test(url)&&String(o.method||'GET')==='POST')return res({ ok:true, stored:true, at:body.at, settings:body.settings });
    if(/\/settings$/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/mw\/img$/.test(url)&&body&&body.saved){ window.__mw.push(body); return res({ ok:true, n:body.saved.length }); }
    if(/\/mw\/img$/.test(url)){ window.__mw.push(body); return res(window.__imgRes); }
    if(/img\.example\/upload/.test(url)){
      const bm=await createImageBitmap(o.body); window.__up.push({ w:bm.width, h:bm.height, type:o.body.type });
      return res({ url:'https://img.example/i/20261206/0123abcd-4567-89ab-cdef-0123456789a'+window.__up.length+'.jpg', key:'k'+window.__up.length }); }
    if(/\/ebay\/cat\/add/.test(url)){ window.__catAdd.push(body); window.__cats.push({ code:body.code, name:body.name, need:[], opt:[] }); return res({ ok:true, code:body.code, need:[] }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
});
await p.waitForTimeout(100);

console.log('=== ① ⚙ ===');
{
  const t=await p.evaluate(()=>({ on:$('mwPicUpOn').checked, chk:ADV_AMZCHK.indexOf('mwPicUpOn')>=0, rules:$('mwCatRules').value,
    sent:advCsvCfg().indexOf('mwCatRules')>=0, local:CSV_CFG_IDS.indexOf('mwCatRules')>=0 }));
  ok(t.on===false&&t.chk,'★★★⚙「MWの小さい写真を拡大して使う」は既定 切・pj-sync にも送る');
  ok(t.rules===''&&t.sent&&t.local,'「MW の種類ごとの既定カテゴリ」は既定 空・端末と pj-sync に控える');
}

console.log('=== ② 拡大（劣化の少ない方法）===');
{
  const t=await p.evaluate(async()=>{
    const cv=document.createElement('canvas'); cv.width=400; cv.height=300;
    const g=cv.getContext('2d'); g.fillStyle='#c00'; g.fillRect(0,0,400,300); g.fillStyle='#fff'; g.fillRect(100,100,200,100);
    const b=await new Promise((r)=>cv.toBlob(r,'image/png'));
    const u=await picUpBlob(b,1000);
    const bm=await createImageBitmap(u.blob);
    const src=String(picUpBlob);
    return { w:u.w, h:u.h, bw:bm.width, bh:bm.height, type:u.blob.type, hq:/imageSmoothingQuality='high'/.test(src), step:/cw\*2/.test(src) };
  });
  ok(t.w===1000&&t.h===750&&t.bw===1000&&t.bh===750&&t.type==='image/jpeg','★★長辺 400px → 長辺 1000px（縦横の比はそのまま・JPEG）');
  ok(t.hq&&t.step,'★高品質の補間で、1回に2倍までの段に分けて拡大する');
}

console.log('=== ③ 取り込み：up の写真だけ拡大して上げる ===');
{
  const t=await p.evaluate(async()=>{
    const mk=async(w,h)=>{ const cv=document.createElement('canvas'); cv.width=w; cv.height=h; cv.getContext('2d').fillRect(0,0,w,h);
      const b=await new Promise((r)=>cv.toBlob(r,'image/jpeg',0.9)); const a=new Uint8Array(await b.arrayBuffer());
      let s=''; for(let i=0;i<a.length;i++)s+=String.fromCharCode(a[i]); return btoa(s); };
    window.__imgRes={ ok:true, n:2, good:2, bad:0, up_n:1, rows:[
      { pos:0, mw_id:'1001', w:800, h:800, long:800, ok:true, up:0, ct:'image/jpeg', b64:await mk(800,800) },
      { pos:1, mw_id:'1002', w:400, h:400, long:400, ok:true, up:1, ct:'image/jpeg', b64:await mk(400,400) } ] };
    const div=document.createElement('div'); document.body.appendChild(div);
    await mwImgTake('4902370550467',['1001','1002'],div);
    return { up:window.__up.slice(), saved:(window.__mw.filter((x)=>x&&x.saved)[0]||{}).saved, html:div.textContent };
  });
  console.log('   '+JSON.stringify(t.up)+' '+JSON.stringify(t.saved));
  ok(t.up.length===2&&t.up[0].w===800&&t.up[1].w===1000&&t.up[1].h===1000,'★★★up の写真だけ長辺 1000px に拡大して上げる（ほかはそのまま）');
  ok(t.saved&&t.saved[0].up===undefined&&t.saved[1].up===1&&t.saved[1].w===1000&&t.saved[1].h===1000,'★控えに up と上げた大きさを付ける');
  ok(/拡大して使います/.test(t.html)&&/400px → 1000px/.test(t.html),'取り込みの表に「拡大して使います（400px → 1000px）」');
}

console.log('=== ④ 出品リストの「拡大」の印・絞り込み ===');
{
  const t=await p.evaluate(()=>{
    const a=mwListRow({ jan:'4902370550467', kishu:'NS', mw_name:'テストの品' },[{ url:'u0', w:800, h:800, key:'' },{ url:'u1', w:1000, h:1000, key:'', up:1, upFrom:400 }],0);
    const b=mwListRow({ jan:'4902370550468', kishu:'NS', mw_name:'ふつうの品' },[{ url:'u2', w:800, h:800, key:'' }],1);
    csvList.push(a); csvList.push(b); csvSaveList(); csvRender(); csvFilterOpts();
    const opt=[].slice.call($('csvFilter').options).filter((o)=>o.value==='picup')[0];
    return { a:a.picUp, b:b.picUp, ba:csvBadgeHtml(a), bb:csvBadgeHtml(b), opt:opt&&opt.textContent, small:csvPicSmall(a) };
  });
  ok(t.a===true&&t.b===false&&/拡大/.test(t.ba)&&!/拡大/.test(t.bb),'★★拡大した写真を使った行に「拡大」の印（ほかの行には付かない）');
  ok(/写真を拡大した行/.test(t.opt)&&/（1）/.test(t.opt),'★絞り込み「写真を拡大した行（MW の小さい写真）」');
  ok(t.small===0,'拡大した写真は上げた大きさ（1000px）で数える（「写真が小さい」にならない）');
}

console.log('=== ⑤ カテゴリ：種類ごとの既定（⚙が空なら今までどおり）===');
{
  const t=await p.evaluate(()=>{
    ebCats=window.__cats.map((c)=>Object.assign({ need:[], opt:[] },c));
    const r={ kishu:'NS', mw_name:'Switch 用 microSDXC カード 256GB' };
    const before=mwCatOf(r);
    $('mwCatRules').value='NS|microSD|96991';
    const noReg=mwCatOf(r);
    ebCats.push({ code:'96991', name:'Memory Cards', need:[], opt:[] });
    const reg=mwCatOf(r), other=mwCatOf({ kishu:'PS5', mw_name:'microSD' });
    $('mwCatRules').value='|保護フィルム|171833';
    const any=mwCatOf({ kishu:'NS2', mw_name:'液晶保護フィルム' });
    $('mwCatRules').value='';
    return { before, noReg, reg, other, any };
  });
  ok(t.before===t.noReg,'★★⚙が空・登録していないカテゴリなら今までどおり');
  ok(t.reg==='96991'&&t.other!=='96991','★機種＋言葉が合う MW の品だけ既定カテゴリ（ほかの機種は今までどおり）');
  ok(t.any===t.before||t.any!=='171833','未登録のカテゴリの規則は使わない');
}

console.log('=== ⑥ カテゴリ候補の上位3件・選んだら登録して使う・種類の既定に足す ===');
{
  const t=await p.evaluate(async()=>{
    const r=csvList.filter((x)=>x.jan==='4902370550467')[0];
    r.titleEn='Nintendo Switch microSDXC Card 256GB'; r.titleJa='Switch 用 microSDXC カード 256GB'; r.mwKishu='NS';
    r.catSug={ code:'96991', name:'Memory Cards', path:'Video Games & Consoles > Memory Cards', t:r.titleEn };
    r.catSugs=[{ code:'96991', name:'Memory Cards', path:'A > Memory Cards' },{ code:'171831', name:'Other Video Game Accessories', path:'' },{ code:'182172', name:'Memory Cards & Adapters', path:'' }];
    ebCats=ebCats.filter((c)=>c.code!=='96991');
    const html=csvCatSugHtml(r);
    const block=csvCatSugBlock(r), cat0=r.cat;
    await csvCatPick(r.id,0);
    await new Promise((x)=>setTimeout(x,200));
    return { html, block, cat0, cat:r.cat, add:window.__catAdd.slice(), rules:$('mwCatRules').value, known:ebCatKnown('96991') };
  });
  console.log('   '+JSON.stringify({ cat0:t.cat0, cat:t.cat, add:t.add, rules:t.rules }));
  ok(/上位3件/.test(t.html)&&/1\. Memory Cards（96991）/.test(t.html)&&/2\. Other Video Game Accessories（171831）/.test(t.html)&&/3\. Memory Cards &amp; Adapters（182172）/.test(t.html),'★★★英題からのカテゴリ候補の上位3件を行に並べる');
  ok(/自動では使いません/.test(t.html)&&t.block&&t.cat0!=='96991','★★1件目を自動では使わない（未登録の1件目は今までどおり書き出しを止める）');
  ok(t.add[0]&&t.add[0].code==='96991'&&t.known&&t.cat==='96991','★★選んだら（未登録なら pj-sync に登録して）その行に使う');
  ok(t.rules==='NS|microSD|96991','★★MW の行は「同じ機種＋同じ言葉」の既定カテゴリにも足せる（言葉は確かめてから）');
}
await T.done();
})();
