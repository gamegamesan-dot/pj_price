/* 画面：写真の背景加工を Photoroom でも・「写真を足す」で加工済み（そのまま使う）も（8.186・カジの依頼）

   ・⚙「背景加工の方法」（dpBgEngine）：端末で（無料・既定）／Photoroom（有料）
   ・⚙「Photoroom はメイン（1枚目）だけ」（dpBgPrMain）：既定 切＝全部の写真を Photoroom で
   ・API キーはスマホに置かない（pj-sync の秘密の値）。画面は pj-sync の /direct/photo/cutout に写真を送るだけ
   ・キーが未設定なら「端末で」に戻す。Photoroom で加工できなかった写真は端末で加工して理由を出す
   ・今月使った枚数を⚙と加工の欄に出す
   ・「写真を足す」で選んだ写真は「背景を白くする／加工済み（そのまま使う）」を選べる（選んだ全部に同じ選択）
   **出品はしない**。外への通信はすべて作り物（Photoroom も作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：背景加工を Photoroom でも・加工済みの写真（8.186）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='t';
  window.__net=[]; window.__up=[]; window.__pr=[]; window.__usage=0; window.__runs=0;
  window.__srv={ key:true, sandbox:false, used:5, sbx:0, cut:'ok' };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/models\/u2netp\.onnx$/.test(url)){ window.__net.push('model'); return new Response(new Uint8Array(4096),{status:200}); }
    if(/onnxruntime-web@1\.20\.1\/dist\/ort-wasm-simd-threaded\.wasm$/.test(url)){ window.__net.push('wasm'); return new Response(new Uint8Array(8192),{status:200}); }
    if(/sync\.example\/direct\/photo\/usage$/.test(url)){ window.__usage++; const s=window.__srv;
      return res({ ok:true, key:s.key, sandbox:s.sandbox, month:'2026-12', used:s.used, sbx:s.sbx }); }
    if(/sync\.example\/direct\/photo\/cutout$/.test(url)){
      const s=window.__srv, h=o.headers||{}, bm=await createImageBitmap(o.body);
      window.__pr.push({ method:o.method, type:h['content-type'], key:h['X-PJ-Key'], btype:o.body.type, w:bm.width, h:bm.height, hdrs:Object.keys(h).join(',') });
      if(!s.key)return res({ ok:false, error:'nokey', detail:'Photoroom の API キーが pj-sync に登録されていません（端末での加工に戻します）' });
      if(s.cut==='402')return res({ ok:false, error:'photoroom', status:402, detail:'Photoroom の残りの枚数（クレジット）がありません（プランを確かめてください）' });
      /* 作り物の Photoroom：青い所だけ残し、ほかは透明にした PNG（同じ大きさ）。 */
      const cv=document.createElement('canvas'); cv.width=bm.width; cv.height=bm.height; const g=cv.getContext('2d'); g.drawImage(bm,0,0);
      const d=g.getImageData(0,0,cv.width,cv.height); for(let k=0;k<d.data.length;k+=4){ const r=d.data[k], b=d.data[k+2]; if(!(b-r>60))d.data[k+3]=0; } g.putImageData(d,0,0);
      const png=await new Promise((r)=>cv.toBlob(r,'image/png'));
      if(s.sandbox)s.sbx++; else s.used++;
      return new Response(png,{ status:200, headers:{ 'content-type':'image/png', 'x-pr-used':String(s.sandbox?s.sbx:s.used), 'x-pr-sandbox':s.sandbox?'1':'0' } }); }
    if(/img\.example\/upload/.test(url)){
      const bm=await createImageBitmap(o.body); const n=window.__up.length+1;
      window.__up.push({ w:bm.width, h:bm.height, type:o.body.type, name:o.body.name||'' });
      return res({ url:'https://img.example/i/20261207/0123abcd-4567-89ab-cdef-0123456789'+String(10+n)+'.jpg', key:'20261207/k'+n+'.jpg' }); }
    if(/img\.example\/i\//.test(url)&&String(o.method)==='DELETE')return res({ ok:true });
    if(/sync\.example/.test(url))return res({ ok:true });
    if(/frankfurter/.test(url))return real(u,i);
    window.__net.push('外：'+url);
    return res({});
  };
  window.__store=new Map();
  Object.defineProperty(window,'caches',{ configurable:true, value:{ open:async(name)=>({
    match:async(u)=>window.__store.has(u)?new Response(window.__store.get(u)):undefined,
    put:async(u,r)=>{ window.__store.set(u,await r.arrayBuffer()); } }) } });
  /* 作り物の ORT（端末での加工）：青い所が前景。 */
  window.ort={ env:{ wasm:{} },
    Tensor:function(type,data,dims){ this.type=type; this.data=data; this.dims=dims; },
    InferenceSession:{ create:async()=>({ inputNames:['input.1'], outputNames:['d0'], run:async(feeds)=>{
      window.__runs++; const S=320, a=new Float32Array(S*S), t=feeds['input.1'], n=S*S, d=t.data;
      for(let i=0;i<n;i++){ const r=d[i]*0.229+0.485, b=d[2*n+i]*0.225+0.406; a[i]=((Math.abs(b-r)>0.3)?1:0)*8-4; }
      return { d0:{ data:a } }; } }) } };
  window.__photo=async(w,h)=>{ const cv=document.createElement('canvas'); cv.width=w||2000; cv.height=h||1500; const g=cv.getContext('2d');
    g.fillStyle='#b4aea4'; g.fillRect(0,0,cv.width,cv.height);
    g.fillStyle='#2050a0'; g.fillRect(cv.width*0.3,cv.height*0.2,cv.width*0.4,cv.height*0.6);
    return await new Promise((r)=>cv.toBlob(r,'image/jpeg',0.92)); };
  window.__pix=async(blob,pts)=>{ const bm=await createImageBitmap(blob); const cv=document.createElement('canvas'); cv.width=bm.width; cv.height=bm.height;
    const g=cv.getContext('2d'); g.drawImage(bm,0,0); return { w:bm.width, h:bm.height, px:pts.map(([x,y])=>Array.from(g.getImageData(Math.round(x*(bm.width-1)),Math.round(y*(bm.height-1)),1,1).data).slice(0,3)) }; };
  window.__pick=async(n)=>{ const fs=[]; for(let k=0;k<n;k++)fs.push(new File([await window.__photo(1600,1200)],'IMG_10'+k+'.JPG',{ type:'image/jpeg' }));
    const dt=new DataTransfer(); fs.forEach((f)=>dt.items.add(f)); $('dpPicFile').files=dt.files; $('dpPicFile').dispatchEvent(new Event('change')); };
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
});
await p.waitForTimeout(150);
const wait=async(f,ms)=>{ const t0=Date.now(); while(Date.now()-t0<(ms||8000)){ if(await p.evaluate(f))return true; await p.waitForTimeout(80); } return false; };
const queue=async(n)=>{ await p.evaluate(async(n)=>{ const fs=[]; for(let k=0;k<n;k++)fs.push(await window.__photo(1600,1200)); await dpBgQueue(fs); },n);
  await wait(()=>!dpBg.busy&&dpBg.items.length&&dpBg.items.every((x)=>x.st==='done'||x.st==='fail'),20000); };
const reset=async()=>{ await p.evaluate(()=>{ dpBgClear(); dp.pics=[]; dpPicRender(); window.__pr=[]; window.__up=[]; window.__net=[]; window.__runs=0; }); };

console.log('=== ① ⚙の既定 ===');
{
  const t=await p.evaluate(()=>({ eng:$('dpBgEngine').value, opts:[...$('dpBgEngine').options].map((o)=>o.value+':'+o.textContent).join('|'), main:$('dpBgPrMain').checked,
    sentE:ADV_SUB.indexOf('dpBgEngine')>=0, sentM:ADV_SUBCHK.indexOf('dpBgPrMain')>=0, box:!!$('dpBgEngine').closest('#cfgListBox')&&!!$('dpBgPrMain').closest('#cfgListBox'),
    note:$('dpBgEngNote').textContent }));
  ok(t.eng==='device'&&t.opts==='device:端末で（無料）|photoroom:Photoroom（有料）','★★★「背景加工の方法：端末で（無料）／Photoroom（有料）」・既定は「端末で」');
  ok(t.main===false,'★★★「Photoroom はメイン（1枚目）だけ」の既定は 切（＝全部の写真を Photoroom で）');
  ok(t.sentE&&t.sentM&&t.box,'どちらも⚙の中・端末どうしでそろえるために送る');
  ok(/端末で加工します（外へは送りません）/.test(t.note),'端末でのときの説明');
  /* 端末での加工は今までどおり（Photoroom を呼ばない）。 */
  await p.evaluate(()=>{ $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change')); });
  await queue(1);
  const a=await p.evaluate(()=>({ eng:dpBg.items[0].eng, st:dpBg.items[0].st, pr:window.__pr.length, usage:window.__usage }));
  ok(a.st==='done'&&a.eng==='dev'&&a.pr===0&&a.usage===0,'★★既定（端末で）なら Photoroom も pj-sync の枚数も呼ばない');
  await reset();
}
console.log('=== ② キーが未設定なら「端末で」に戻す ===');
{
  await p.evaluate(()=>{ window.__srv.key=false; $('dpBgEngine').value='photoroom'; $('dpBgEngine').dispatchEvent(new Event('change')); });
  await wait(()=>$('dpBgEngine').value==='device'&&window.__usage>0);
  const t=await p.evaluate(()=>({ eng:$('dpBgEngine').value, note:$('dpBgEngNote').textContent, area:$('dpPrNote').textContent, saved:(function(){ try{ return JSON.parse(localStorage.getItem('pj-csv-cfg')||'{}').dpBgEngine; }catch(e){ return '?'; } })() }));
  ok(t.eng==='device'&&/登録されていないので「端末で」に戻しました/.test(t.note),'★★★キーが未設定なら⚙を「端末で」に戻して知らせる');
  ok(/登録されていない/.test(t.area),'加工の欄にも出す');
  /* 加工の途中で nokey が返ったとき（⚙は Photoroom のまま残っていた）も、その写真は端末で加工して⚙を戻す。 */
  await p.evaluate(()=>{ dpPr.key=null; $('dpBgEngine').value='photoroom'; });
  await queue(1);
  const b=await p.evaluate(()=>({ eng:$('dpBgEngine').value, it:dpBg.items[0].eng, st:dpBg.items[0].st, pr:window.__pr.length, why:dpBg.items[0].prWhy }));
  ok(b.pr===1&&b.st==='done'&&b.it==='dev'&&b.eng==='device'&&/登録されていません/.test(b.why),'★★加工中に「キーが無い」と返ったら、その写真は端末で加工し、⚙を「端末で」に戻す');
  await reset(); await p.evaluate(()=>{ window.__srv.key=true; dpPr.why=''; });
}
console.log('=== ③ Photoroom（全部の写真）・今月の枚数 ===');
{
  await p.evaluate(()=>{ $('dpBgEngine').value='photoroom'; $('dpBgEngine').dispatchEvent(new Event('change')); });
  await wait(()=>dpPr.key===true);
  const t=await p.evaluate(()=>({ note:$('dpBgEngNote').textContent, area:$('dpPrNote').textContent }));
  ok(/Photoroom で加工します（全部の写真）/.test(t.note)&&/今月の枚数：5枚（2026-12・日本時間）/.test(t.note),'★★★⚙に今月使った枚数を出す');
  ok(/背景加工：Photoroom/.test(t.area)&&/5枚/.test(t.area),'★加工の欄にも出す');
  await queue(3);
  const a=await p.evaluate(()=>({ engs:dpBg.items.map((x)=>x.eng).join(), st:dpBg.items.map((x)=>x.st).join(), pr:window.__pr, net:window.__net, runs:window.__runs,
    cap:$('dpBgBox').textContent, area:$('dpPrNote').textContent, say:$('dpBgNote').textContent, zoom:dpBg.items[0].zoom&&dpBg.items[0].zoom.length }));
  ok(a.pr.length===3&&a.engs==='pr,pr,pr'&&a.st==='done,done,done','★★★⚙が切（既定）なら3枚とも Photoroom で加工');
  ok(a.pr.every((x)=>x.method==='POST'&&x.type==='image/jpeg'&&x.btype==='image/jpeg'&&x.key==='k'&&Math.max(x.w,x.h)<=2400)&&a.pr[0].hdrs==='content-type,X-PJ-Key','★★送るのは pj-sync（写真の JPEG と pj-sync のキーだけ）。Photoroom のキーは画面に無い');
  ok(a.net.indexOf('model')<0&&a.runs===0,'★Photoroom のときは端末のモデルを読まない・動かさない');
  ok(/加工後・Photoroom/.test(a.cap),'加工後の写真に「Photoroom」と出す（8.187 一覧は小さい写真の下に）');
  ok(/8枚/.test(a.area)&&/8枚/.test(a.say),'★★★使った枚数がふえる（5 → 8枚）');
  ok(a.zoom===2,'縁の拡大（加工前と加工後）も出す');
  const px=await p.evaluate(async()=>window.__pix(dpBg.items[0].out,[[0.02,0.02],[0.5,0.5],[0.98,0.98]]));
  ok(px.w===1600&&px.h===1600&&px.px[0].every((v)=>v>=250)&&px.px[2].every((v)=>v>=250)&&px.px[1][2]>px.px[1][0]+60,'★★仕上がりは端末と同じ白い正方形（1600px）・商品が真ん中');
  /* 上げる：今までどおり pj-img に（元の写真も残す）。 */
  await p.evaluate(()=>dpBgUpload());
  await wait(()=>dp.pics.length===3&&!dpBg.up,15000);
  const u=await p.evaluate(()=>({ n:dp.pics.length, up:window.__up.length }));
  ok(u.n===3&&u.up===6,'上げるのは今までどおり（加工後3枚＋元の写真3枚）');
  await reset();
}
console.log('=== ④ Photoroom はメイン（1枚目）だけ ===');
{
  await p.evaluate(()=>{ $('dpBgPrMain').checked=true; $('dpBgPrMain').dispatchEvent(new Event('change')); });
  const n=await p.evaluate(()=>$('dpBgEngNote').textContent);
  ok(/メイン＝1枚目だけ。2枚目からは端末で/.test(n),'⚙の説明が変わる');
  await queue(3);
  const a=await p.evaluate(()=>({ engs:dpBg.items.map((x)=>x.eng).join(), pr:window.__pr.length, runs:window.__runs>0 }));
  ok(a.engs==='pr,dev,dev'&&a.pr===1&&a.runs,'★★★入なら1枚目だけ Photoroom・2枚目からは端末で');
  await reset();
  /* 出品の写真がもうあるとき（メインは決まっている）は、どれも端末で。 */
  await p.evaluate(()=>{ dp.pics=[{ url:'https://img.example/i/x0.jpg', key:'x0', w:1600, h:1600 }]; dpPicRender(); });
  await queue(2);
  const b=await p.evaluate(()=>({ engs:dpBg.items.map((x)=>x.eng).join(), pr:window.__pr.length }));
  ok(b.engs==='dev,dev'&&b.pr===0,'★出品の写真がもうある（メインは決まっている）ときは端末で');
  await reset();
  await p.evaluate(()=>{ $('dpBgPrMain').checked=false; $('dpBgPrMain').dispatchEvent(new Event('change')); });
}
console.log('=== ⑤ Photoroom で加工できないとき・明るさ補正だけ ===');
{
  await p.evaluate(()=>{ window.__srv.cut='402'; });
  await queue(1);
  const a=await p.evaluate(()=>({ it:dpBg.items[0], eng:$('dpBgEngine').value, card:$('dpBgBox').textContent }));
  ok(a.it.st==='done'&&a.it.eng==='dev'&&a.it.pick==='out'&&a.eng==='photoroom','★★Photoroom で加工できなかった写真は端末で加工する（⚙は Photoroom のまま）');
  ok(/Photoroom で加工できなかったので、端末で加工しました（Photoroom の残りの枚数（クレジット）がありません/.test(a.card),'★★理由を写真のそばに出す');
  await reset(); await p.evaluate(()=>{ window.__srv.cut='ok'; });
  await p.evaluate(async()=>{ const f=await window.__photo(1600,1200); const keep=dpBgRun; dpBgRun=()=>Promise.resolve(); await dpBgQueue([f]); dpBg.items[0].mode='light'; dpBgRun=keep; await dpBgRun(); });
  await wait(()=>!dpBg.busy&&dpBg.items[0].st==='done');
  const b=await p.evaluate(()=>({ eng:dpBg.items[0].eng, pr:window.__pr.length }));
  ok(b.eng==='dev'&&b.pr===0,'「明るさと白の補正だけ」は Photoroom を使わない');
  /* 一時保存にも Photoroom の印を残す（アプリが閉じても戻る）。 */
  await reset(); await queue(1);
  await wait(async()=>{ const v=await pjIdbGet('pj:bgq:'+dpBg.items[0].id); return v&&v.eng==='pr'; });
  const c=await p.evaluate(async()=>{ const v=await pjIdbGet('pj:bgq:'+dpBg.items[0].id); dpBg.items=[]; dpBg.restored=false; dpBgRender(); await dpBgRestore(); return { saved:v.eng, back:dpBg.items[0]&&dpBg.items[0].eng, cap:$('dpBgBox').textContent }; });
  ok(c.saved==='pr'&&c.back==='pr'&&/Photoroom/.test(c.cap),'一時保存から戻しても「Photoroom」の印は残る');
  await reset();
}
console.log('=== ⑥ 「写真を足す」：背景を白くする／加工済み（そのまま使う） ===');
{
  await p.evaluate(()=>window.__pick(3));
  const a=await p.evaluate(()=>({ shown:$('dpPicAsk').style.display!=='none', txt:$('dpPicAskTxt').textContent, b1:$('dpPicAskBg').textContent, b2:$('dpPicAskRaw').textContent, n:dpBg.items.length, up:window.__up.length }));
  ok(a.shown&&a.b1==='背景を白くする'&&a.b2==='加工済み（そのまま使う）'&&/3枚/.test(a.txt)&&/3枚とも同じ/.test(a.txt)&&a.n===0&&a.up===0,'★★★⚙「背景を白にする」が入なら、選んだら「背景を白くする／加工済み（そのまま使う）」を聞く');
  await p.evaluate(()=>$('dpPicAskRaw').click());
  await wait(()=>dp.pics.length===3&&!dp.picBusy,10000);
  const b=await p.evaluate(()=>({ n:dp.pics.length, items:dpBg.items.length, up:window.__up, pr:window.__pr.length, runs:window.__runs, shown:$('dpPicAsk').style.display!=='none' }));
  ok(b.n===3&&b.items===0&&b.pr===0&&b.runs===0&&!b.shown,'★★★「加工済み」なら3枚とも加工せずにそのまま上げる（二重に加工しない）');
  ok(b.up.length===3,'★今までの「写真を足す」と同じ上げ方（1枚に1回・加工前の写真を別に残す上げ方はしない）');
  await reset();
  await p.evaluate(()=>window.__pick(2));
  await p.evaluate(()=>$('dpPicAskBg').click());
  await wait(()=>!dpBg.busy&&dpBg.items.length===2&&dpBg.items.every((x)=>x.st==='done'),20000);
  const c=await p.evaluate(()=>({ n:dpBg.items.length, engs:dpBg.items.map((x)=>x.eng).join(), up:window.__up.length }));
  ok(c.n===2&&c.engs==='pr,pr'&&c.up===0,'★★「背景を白くする」なら2枚とも加工の欄へ（⚙が Photoroom なら Photoroom で）');
  await reset();
  await p.evaluate(()=>window.__pick(2));
  await p.evaluate(()=>$('dpPicAskNo').click());
  const d=await p.evaluate(()=>({ n:dpBg.items.length+dp.pics.length, shown:$('dpPicAsk').style.display!=='none' }));
  ok(d.n===0&&!d.shown,'「やめる」なら何もしない');
  /* ⚙「背景を白にする」が切なら聞かずに今までどおり上げる。 */
  await p.evaluate(()=>{ $('dpBgWhiteOn').checked=false; $('dpBgWhiteOn').dispatchEvent(new Event('change')); });
  await p.evaluate(()=>window.__pick(1));
  await wait(()=>dp.pics.length===1&&!dp.picBusy,10000);
  const e=await p.evaluate(()=>({ shown:$('dpPicAsk').style.display!=='none', n:dp.pics.length }));
  ok(!e.shown&&e.n===1,'★⚙「背景を白にする」が切なら今までどおり（聞かずにそのまま上げる）');
  await reset();
}
await T.done();
})();
