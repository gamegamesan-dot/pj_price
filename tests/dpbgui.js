/* 画面：スマホで出品の写真を撮って、背景を白にしてから使う（8.182・カジの依頼）

   ・⚙「背景を白にする」（dpBgWhiteOn）は既定 切。切なら今までどおり（欄も出さない・写真はそのまま上げる）
   ・入：「📸 写真を撮る」→ 画面の中のカメラで続けて撮れる／「端末のカメラで撮る」（capture）
   ・撮った写真ごとに、端末の中で背景を切り抜いて白（#FFFFFF）にし、余白つきの正方形（1600px）にそろえる
     （モデルは U²-Netp・Apache 2.0／onnxruntime-web 1.20.1・MIT。この試験では作り物の ORT とモデルで動かす）
   ・周りの小物は外して商品だけ残す
   ・加工前と加工後を並べる・1枚ずつ「加工後を使う／元の写真を使う」・失敗したら元の写真
   ・「明るさと白の補正だけ（切り抜きなし）」も選べる
   ・崩れていそうなとき（輪郭がぼやける・白っぽく光る所が多い・周りの物が残る）は元の写真を勧める
   ・モデルと本体（.wasm）は初回だけ取って端末の控え（pj-bg-v1）に入れ、2回目からは控えから読む
   ・選んだ写真を pj-img に上げる。元の写真も残す（行の picsOrig）。出品前に消した写真は元の写真も消す
   **出品はしない**。外への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の写真の背景を白に（8.182）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='t';
  window.__net=[]; window.__up=[]; window.__del=[]; window.__runs=0; window.__created=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/models\/u2netp\.onnx$/.test(url)){ window.__net.push('model'); return new Response(new Uint8Array(4096),{status:200}); }
    if(/onnxruntime-web@1\.20\.1\/dist\/ort-wasm-simd-threaded\.wasm$/.test(url)){ window.__net.push('wasm'); return new Response(new Uint8Array(8192),{status:200}); }
    if(/img\.example\/upload/.test(url)){
      const bm=await createImageBitmap(o.body); const n=window.__up.length+1;
      window.__up.push({ w:bm.width, h:bm.height, type:o.body.type });
      return res({ url:'https://img.example/i/20261207/0123abcd-4567-89ab-cdef-0123456789'+String(10+n)+'.jpg', key:'20261207/k'+n+'.jpg' }); }
    if(/img\.example\/i\//.test(url)&&String(o.method)==='DELETE'){ window.__del.push(url.split('/i/')[1]); return res({ ok:true }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    if(/frankfurter/.test(url))return real(u,i);
    window.__net.push('外：'+url);
    return res({});
  };
  /* 作り物の端末の控え（Cache Storage）。 */
  window.__store=new Map();
  Object.defineProperty(window,'caches',{ configurable:true, value:{ open:async(name)=>{ window.__cacheName=name; return {
    match:async(u)=>window.__store.has(u)?new Response(window.__store.get(u)):undefined,
    put:async(u,r)=>{ window.__store.set(u,await r.arrayBuffer()); } }; } } });
  /* 作り物の ORT：前景の濃さは、入ってきた絵の色で決める（青い箱・赤い小物＝前景、灰色＝背景）。
     2回目（商品の周りを切り出した範囲）でも同じ物を同じように見分ける。
     window.__mask(x,y) を入れたときだけ、正規化した座標で決める（崩れる形を作るため）。 */
  window.__mask=null;
  window.ort={ env:{ wasm:{} },
    Tensor:function(type,data,dims){ this.type=type; this.data=data; this.dims=dims; },
    InferenceSession:{ create:async(bytes,opt)=>{ window.__created++; window.__sessOpt=opt; window.__sessBytes=bytes.length;
      return { inputNames:['input.1'], outputNames:['d0'], run:async(feeds)=>{
        window.__runs++; const S=320, a=new Float32Array(S*S), t=feeds['input.1'];
        window.__dims=t.dims.join('x');
        const n=S*S, d=t.data;
        for(let y=0;y<S;y++)for(let x=0;x<S;x++){ const i=y*S+x;
          let v;
          if(window.__mask)v=window.__mask((x+0.5)/S,(y+0.5)/S);
          else{ const r=d[i]*0.229+0.485, b=d[2*n+i]*0.225+0.406; v=(Math.abs(b-r)>0.3)?1:0; }
          a[i]=v*8-4; }   // ロジットらしく（あとで 0〜1 にそろえる）
        window.__inRect=window.__inRect||[];
        return { d0:{ data:a } }; } }; } } };
  /* 作り物のカメラ（動く絵の映像）。 */
  window.__gum=[];
  Object.defineProperty(navigator,'mediaDevices',{ configurable:true, value:{ getUserMedia:(c)=>{ window.__gum.push(c);
    const cv=document.createElement('canvas'); cv.width=1920; cv.height=1080; const g=cv.getContext('2d');
    let f=0; const draw=()=>{ g.fillStyle='#c8c4bc'; g.fillRect(0,0,1920,1080); g.fillStyle='#2050a0'; g.fillRect(700+(f%5),200,520,680); f++; };
    draw(); const tm=setInterval(draw,100);
    const st=cv.captureStream(10); st.getTracks().forEach((t)=>{ const s0=t.stop.bind(t); t.stop=()=>{ window.__stopped=(window.__stopped||0)+1; clearInterval(tm); s0(); }; });
    return Promise.resolve(st); } } });
  Object.defineProperty(HTMLMediaElement.prototype,'readyState',{ configurable:true, get(){ return 4; } });
  /* 試験の写真：明るい灰色の机に、真ん中に青い箱・左下に赤い小物。 */
  window.__photo=async(w,h,opt)=>{ const cv=document.createElement('canvas'); cv.width=w||2000; cv.height=h||1500; const g=cv.getContext('2d');
    g.fillStyle=(opt&&opt.bg)||'#b4aea4'; g.fillRect(0,0,cv.width,cv.height);
    g.fillStyle='#2050a0'; g.fillRect(cv.width*0.3,cv.height*0.2,cv.width*0.4,cv.height*0.6);
    g.fillStyle='#c02020'; g.fillRect(cv.width*0.03,cv.height*0.82,cv.width*0.09,cv.height*0.13);
    return await new Promise((r)=>cv.toBlob(r,'image/jpeg',0.92)); };
  window.__pix=async(blob,pts)=>{ const bm=await createImageBitmap(blob); const cv=document.createElement('canvas'); cv.width=bm.width; cv.height=bm.height;
    const g=cv.getContext('2d'); g.drawImage(bm,0,0); return { w:bm.width, h:bm.height, px:pts.map(([x,y])=>Array.from(g.getImageData(Math.round(x*(bm.width-1)),Math.round(y*(bm.height-1)),1,1).data).slice(0,3)) }; };
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
});
await p.waitForTimeout(150);
const wait=async(f,ms)=>{ const t0=Date.now(); while(Date.now()-t0<(ms||8000)){ if(await p.evaluate(f))return true; await p.waitForTimeout(80); } return false; };

console.log('=== ① ⚙（既定 切）・切なら今までどおり ===');
{
  const t=await p.evaluate(()=>({ on:$('dpBgWhiteOn').checked, area:$('dpBgArea').style.display, sent:ADV_SUBCHK.indexOf('dpBgWhiteOn')>=0, box:!!$('dpBgWhiteOn').closest('#cfgListBox') }));
  ok(t.on===false&&t.area==='none','★★★⚙「背景を白にする」は既定 切・切のあいだは「写真を撮る」の欄を出さない');
  ok(t.sent&&t.box,'⚙は「スマホから eBay に直接出品」のすぐ下（端末どうしでそろえるために送る）');
  await p.evaluate(async()=>{ await dpPicAdd([await window.__photo(1200,900)]); });
  const u=await p.evaluate(()=>({ up:window.__up.slice(), pics:dp.pics.length, q:dpBg.items.length, runs:window.__runs, net:window.__net.slice(), bg:dp.pics[0].bg, orig:!!dp.pics[0].orig }));
  ok(u.up.length===1&&u.pics===1&&u.q===0&&u.runs===0&&!u.net.length&&!u.bg&&!u.orig,'★★★切なら写真は今までどおり（そのまま1枚上げる・切り抜きもモデルの取得もしない）');
  await p.evaluate(()=>{ dp.pics=[]; window.__up=[]; dpPicRender(); });
}

console.log('=== ② 入にすると「写真を撮る」 ===');
{
  await p.evaluate(()=>{ $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change')); });
  const t=await p.evaluate(()=>({ area:$('dpBgArea').style.display, btn:$('dpShotBtn').textContent, cap:$('dpShotFile').getAttribute('capture'), acc:$('dpShotFile').accept, net:window.__net.length }));
  ok(t.area===''&&/写真を撮る/.test(t.btn),'★入にすると「📸 写真を撮る（背景を白に）」が出る');
  ok(t.cap==='environment'&&t.acc==='image/*','「端末のカメラで撮る」は背面カメラを直接起動する（capture）');
  ok(t.net===0,'入にしただけではモデルを取りに行かない（撮ってから）');
}

console.log('=== ③ 画面の中のカメラで続けて撮る（撮っているあいだは加工しない・閉じたら止めて畳む）===');
{
  await p.evaluate(()=>dpShotStart());
  await wait(()=>dpShot.on&&$('dpShotVideo').videoWidth>0);
  const g=await p.evaluate(()=>{ const v=$('dpShotVideo'), f=$('dpShotFrame'), cs=getComputedStyle(v), fr=f.getBoundingClientRect(), vr=v.getBoundingClientRect();
    return { box:$('dpShotBox').style.display, c:window.__gum[0], fit:cs.objectFit, fill:Math.abs(fr.width-vr.width)<2&&Math.abs(fr.height-vr.height)<2, ar:fr.height/fr.width, close:$('dpShotClose').textContent }; });
  ok(g.box===''&&g.c.video.facingMode.ideal==='environment'&&g.c.video.width.ideal===3840&&g.c.audio===false,'★背面カメラ・できるだけ大きい解像度で起動（音は使わない）');
  ok(g.fit==='cover'&&g.fill&&Math.abs(g.ar-4/3)<0.02,'★★★映像は枠いっぱい（object-fit:cover・縦長 3:4）');
  const r0=await p.evaluate(()=>window.__runs);
  await p.evaluate(async()=>{ await dpShotTake(); await dpShotTake(); });
  await p.waitForTimeout(300);
  const t=await p.evaluate(async()=>({ n:dpBg.items.length, on:dpShot.on, note:$('dpShotNote').textContent, st:dpBg.items.map((x)=>x.st), runs:window.__runs,
    cnt:$('dpShotCount').textContent, dim:await window.__pix(dpBg.items[0].src,[[0.5,0.5]]) }));
  console.log('   撮った写真 '+t.dim.w+'×'+t.dim.h);
  console.log('   '+JSON.stringify({ n:t.n, on:t.on, note:t.note, cnt:t.cnt }));
  ok(t.n===2&&t.on&&/撮った 2枚/.test(t.note)&&t.cnt==='2枚（あと10枚）','★★★続けて何枚も撮れる（2枚撮ってもカメラは開いたまま・枠に枚数）');
  ok(Math.abs(t.dim.w-810)<=2&&t.dim.h===1080,'★★撮れるのは枠に映っている範囲だけ（1920×1080 の映像から、3:4 の 810×1080）');
  ok(t.st.join()==='wait,wait'&&t.runs===r0,'★★撮っているあいだは加工しない（重い処理でカメラが止まらなくなるのを防ぐ）');
  const tr=await p.evaluate(()=>dpShot.stream.getTracks().length);
  await p.click('#dpShotClose');
  const c=await p.evaluate(()=>({ on:dpShot.on, box:$('dpShotBox').style.display, src:$('dpShotVideo').srcObject, stopped:window.__stopped||0, live:(window.__lastStream?window.__lastStream.getTracks().filter((x)=>x.readyState==='live').length:-1) }));
  ok(!c.on&&c.box==='none'&&c.src===null&&c.stopped>=tr,'★★★「閉じる」で track をぜんぶ止め、映像を外して、撮影の枠を畳む');
  await wait(()=>dpBg.items.length===2&&dpBg.items.every((x)=>x.st==='done')&&!dpBg.busy);
  ok((await p.evaluate(()=>dpBg.items.map((x)=>x.st).join()))==='done,done','★閉じたら加工を始める（撮った写真ごとに）');
  /* 加工が始まるときもカメラを止める（撮っている途中に「端末のカメラで撮る」などで写真が入ったとき）。 */
  await p.evaluate(()=>{ dpBgClear(); window.__stopped=0; });
  await p.evaluate(()=>dpShotStart());
  await wait(()=>dpShot.on&&$('dpShotVideo').videoWidth>0);
  await p.evaluate(async()=>{ await dpShotTake(); dpShot.on&&dpBgRun(); });
  await wait(()=>!dpShot.on,3000);
  const d=await p.evaluate(()=>({ on:dpShot.on, box:$('dpShotBox').style.display, stopped:window.__stopped||0 }));
  ok(!d.on&&d.box==='none'&&d.stopped>=1,'★加工が始まるときも、カメラを止めて枠を畳む');
  await wait(()=>dpBg.items.length===1&&dpBg.items[0].st==='done'&&!dpBg.busy);
  await p.evaluate(()=>dpShotStart());
  await wait(()=>dpShot.on&&$('dpShotVideo').videoWidth>0);
  await p.evaluate(()=>switchTab('E'));
  await wait(()=>!dpShot.on,3000);
  const s2=await p.evaluate(()=>({ on:dpShot.on, stopped:window.__stopped||0 }));
  ok(!s2.on&&s2.stopped>=2,'★タブを変えたらカメラを止める');
  await p.evaluate(()=>{ switchTab('P'); dpBgClear(); });
}

console.log('=== ④ 背景を白に（ゲームは箱もの）・余白つきの正方形 1600px・周りの物は外す・2回目で細かく ===');
{
  await p.evaluate(()=>{ window.__runs0=window.__runs; });
  await p.evaluate(async()=>{ await dpBgQueue([await window.__photo(2000,1500)]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='done'&&!dpBg.busy);
  const t=await p.evaluate(async()=>{ const it=dpBg.items[0];
    const px=await window.__pix(it.out,[[0,0],[0.5,0.5],[0.02,0.98],[0.5,0.03],[0.04,0.5],[0.96,0.5]]);
    return { px, warn:it.warn, pick:it.pick, ms:it.ms, dims:window.__dims, created:window.__created, opt:window.__sessOpt, mode:it.mode, runs:window.__runs-window.__runs0,
      two:it.judge&&it.judge.two, hull:it.judge&&it.judge.hull, zoom:(it.zoom||[]).map((z)=>z.n),
      /* 8.187 縁の拡大は、写真をタップして大きく見る画面の中。 */
      zsel:(dpBgZoomOpen(0),$('pjLight').querySelectorAll('details img').length), zsum:(($('pjLight').querySelector('details summary')||{}).textContent||'')+(pjLightClose(),''),
      threads:ort.env.wasm.numThreads, wasmBin:ort.env.wasm.wasmBinary&&ort.env.wasm.wasmBinary.byteLength, paths:ort.env.wasm.wasmPaths, net:window.__net.slice(), cname:window.__cacheName }; });
  console.log('   '+JSON.stringify({ px:t.px, ms:t.ms }));
  ok(t.dims==='1x3x320x320'&&t.opt.executionProviders.join()==='wasm'&&t.threads===1,'モデルの入力は 320×320・WebAssembly（1スレッド）で端末の中で動かす');
  ok(t.paths==='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/'&&t.wasmBin===8192,'onnxruntime-web は版を固定（1.20.1）・本体（.wasm）は控えから渡す');
  ok(t.px.w===1600&&t.px.h===1600,'★★★正方形 1600×1600 にそろえる');
  ok(t.px.px[0].every((v)=>v>=250)&&t.px.px[3].every((v)=>v>=250)&&t.px.px[4].every((v)=>v>=250)&&t.px.px[5].every((v)=>v>=250),'★★★背景（角・上下左右の余白）は白（#FFFFFF）');
  ok(t.px.px[1][2]>120&&t.px.px[1][0]<80,'★★商品（青い箱）は真ん中に残る');
  ok(t.px.px[2].every((v)=>v>=250),'★★周りの小物（左下の赤い物）は外す');
  ok(!t.warn.length&&t.pick==='out'&&t.ms>=0,'崩れていなければ「加工後を使う」を選んでおく');
  ok(t.net.join()==='wasm,model'&&t.cname==='pj-bg-v1','★初回だけモデルと本体を取る（端末の控え pj-bg-v1 に入れる）');
  ok(t.mode==='box'&&t.hull>0.95&&t.hull<1.2,'★★★ゲームのやり方の初期値は「箱もの（四角に整える）」（外側の四角で埋める）');
  ok(t.runs===2&&t.two===true,'★★1回目で商品の位置を見つけ、その周りを切り出して2回目を細かく切り抜く（モデルを2回）');
  ok(t.zoom.join()==='左上の角,右下の角'&&t.zsel===4&&/縁を拡大して見比べる/.test(t.zsum),'★★縁の拡大（左上・右下の角を、加工前と加工後で並べる）');
}

console.log('=== ⑤ 加工前と加工後を並べる・選ぶ（8.187：一覧は1列に3枚・タップで大きく見る）===');
{
  /* 一覧：小さい写真（加工後）と、下に「加工後／元」と ×。 */
  const g=await p.evaluate(()=>{ const b=$('dpBgBox'), c=b.querySelector('[data-dpbg="0"]'); return { grid:!!b.querySelector('.pgrid'), cap:c.textContent, btn:[].slice.call(c.querySelectorAll('button')).map((x)=>x.textContent).join('|'),
    out:c.querySelector('[data-dpbgpick="out"]').getAttribute('aria-pressed'), orig:c.querySelector('[data-dpbgpick="orig"]').getAttribute('aria-pressed'), txt:b.textContent, up:$('dpBgUp').textContent }; });
  ok(g.grid&&/1\. 加工後・\d+\.\d秒/.test(g.cap)&&g.btn==='加工後|元|×|←|→','★★★一覧は小さい写真（1列に3枚）・下に小さいボタン「加工後／元」と ×（処理の時間も）。8.200 その下に ← →');
  ok(g.out==='true'&&g.orig==='false','★★1枚ずつ「加工後／元の写真」');
  ok(/選んだ写真を上げる（1枚）/.test(g.up)&&/元の写真も画像サーバーに残します/.test(g.txt),'「選んだ写真を上げる」・元の写真も残すと書く');
  /* タップすると大きく見る：加工前と加工後・やり方。 */
  await p.click('[data-dpbgzoom="0"]');
  const t=await p.evaluate(()=>{ const b=$('pjLight'); return { shown:b.style.display, imgs:b.querySelectorAll('img').length, txt:b.textContent,
    mode:b.querySelector('[data-dpbgmode]').value, opts:[].slice.call(b.querySelector('[data-dpbgmode]').options).map((o)=>o.textContent).join('／') }; });
  ok(t.shown==='block'&&t.imgs>=2&&/加工前（元の写真）/.test(t.txt)&&/加工後（箱もの・背景を白）/.test(t.txt)&&/\d+\.\d秒/.test(t.txt),'★★★タップすると加工前と加工後を大きく並べる（処理の時間も）');
  ok(t.opts==='箱もの（四角に整える）／背景を白（切り抜き）／明るさと白の補正だけ（切り抜きなし）'&&t.mode==='box','★やり方：箱もの（四角に整える）／背景を白（切り抜き）／明るさと白の補正だけ（切り抜きなし）');
  const en=await p.evaluate(()=>({ dis:$('dpBgUp').disabled, sel:(()=>{ const L=$('pjLight').firstElementChild, r=L.querySelector('[data-dpbgmode]').getBoundingClientRect(), b=L.getBoundingClientRect(); return r.right<=b.right+1; })() }));
  ok(!en.dis,'★加工が終わったら「選んだ写真を上げる」を押せる');
  ok(en.sel,'「やり方」の欄が枠からはみ出さない');
  await p.click('#pjLight [data-dpbgpick="orig"]');
  ok((await p.evaluate(()=>dpBg.items[0].pick+'|'+$('dpBgBox').querySelector('[data-dpbgpick="orig"]').getAttribute('aria-pressed')))==='orig|true','大きく見る画面でも選べる（一覧にもすぐ出る）');
  await p.click('#pjLight [data-lclose]');
  await p.click('[data-dpbgpick="out"]');
  await p.click('[data-dpbgpick="orig"]');
  ok((await p.evaluate(()=>dpBg.items[0].pick))==='orig','元の写真を選べる');
  await p.click('[data-dpbgpick="out"]');
  ok((await p.evaluate(()=>dpBg.items[0].pick))==='out','加工後に戻せる');
  const note=await p.evaluate(()=>$('dpBgNote').textContent);
  ok(/1\/1枚を加工しました/.test(note)&&/モデルの用意 .*秒（初回の取得）/.test(note),'★1枚あたりの時間・モデルの用意の時間（初回の取得）を出す');
}

console.log('=== ⑥ 明るさと白の補正だけ（切り抜きなし）===');
{
  const r0=await p.evaluate(()=>window.__runs);
  await p.evaluate(async()=>{ dpBgClear(); await dpBgQueue([await window.__photo(2000,1500,{ bg:'#a8a090' })]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='done'&&!dpBg.busy);
  await p.click('[data-dpbgzoom="0"]');            // 8.187 やり方は大きく見る画面で選ぶ
  await p.selectOption('#pjLight [data-dpbgmode="0"]','light');
  await wait(()=>dpBg.items[0].mode==='light'&&dpBg.items[0].st==='done'&&!dpBg.busy);
  const t=await p.evaluate(async()=>{ const it=dpBg.items[0]; return { runs:window.__runs, px:await window.__pix(it.out,[[0.5,0.15],[0.06,0.8],[0.5,0.5],[0.5,0.02]]), cap:$('pjLight').textContent+(pjLightClose(),'') }; });
  console.log('   '+JSON.stringify(t.px));
  ok(t.runs===r0+2,'★切り抜きなし（モデルは使わない。最初の箱ものの2回だけ）');
  ok(t.px.w===1600&&t.px.h===1600&&t.px.px[3].every((v)=>v>=250),'正方形 1600px（足りない所は白）');
  ok(t.px.px[0][0]>=225&&t.px.px[0][1]>=225&&t.px.px[0][2]>=220,'★★背景（机）は明るく白に近くなる（元は #a8a090）');
  ok(t.px.px[1][0]>170&&t.px.px[1][1]<120,'小物も残る（切り抜かない）');
  ok(/加工後（明るさと白の補正）/.test(t.cap),'加工後の見出し');
}

console.log('=== ⑦ 崩れていそうなとき・失敗したとき（フィギュア＝背景を白（切り抜き））===');
{
  await p.evaluate(()=>{ $('dpCat').value='261055'; });
  ok((await p.evaluate(()=>dpBgDefMode()))==='cut','★フィギュアなどゲーム以外のやり方の初期値は「背景を白（切り抜き）」');
  await p.evaluate(async()=>{ dpBgClear();
    window.__mask=(x,y)=>(x>0.35&&x<0.65&&y>0.25&&y<0.75)?1:((x>0.2&&x<0.8&&y>0.1&&y<0.9)?0.45:0);   // 輪郭がはっきりしない（ぼやけた縁が広い）
    await dpBgQueue([await window.__photo(1600,1200)]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='done'&&!dpBg.busy);
  const t=await p.evaluate(()=>({ warn:dpBg.items[0].warn, pick:dpBg.items[0].pick, txt:$('dpBgBox').textContent }));
  console.log('   '+JSON.stringify(t.warn));
  ok(t.warn.some((x)=>/輪郭がはっきりしません/.test(x))&&t.pick==='orig','★★★輪郭がぼやけていたら知らせて、元の写真を選んでおく');
  ok(/元の写真か「明るさと白の補正だけ」をおすすめします/.test(t.txt),'★★「元の写真か明るさと白の補正だけをおすすめします」と出す');
  await p.evaluate(async()=>{ dpBgClear();
    window.__mask=(x,y)=>((x>0.3&&x<0.6&&y>0.2&&y<0.8)||(x>0.62&&x<0.75&&y>0.3&&y<0.7))?1:0;   // 商品の横の物も一緒に残る
    await dpBgQueue([await window.__photo(1600,1200)]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='done'&&!dpBg.busy);
  const u=await p.evaluate(()=>({ warn:dpBg.items[0].warn, pick:dpBg.items[0].pick }));
  ok(u.warn.some((x)=>/周りの物や背景の一部が一緒に残っている/.test(x))&&u.pick==='orig','★周りの物が一緒に残っていそうなときも知らせる');
  await p.evaluate(async()=>{ dpBgClear(); window.__mask=()=>0; await dpBgQueue([await window.__photo(1600,1200)]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='fail'&&!dpBg.busy);
  const f=await p.evaluate(()=>({ st:dpBg.items[0].st, err:dpBg.items[0].err, pick:dpBg.items[0].pick, txt:$('dpBgBox').textContent, dis:$('dpBgBox').querySelector('[data-dpbgpick="out"]').disabled }));
  ok(f.st==='fail'&&/商品を見つけられませんでした/.test(f.err)&&f.pick==='orig'&&/元の写真を使います/.test(f.txt)&&f.dis,'★★★切り抜きに失敗したら元の写真に戻る（加工後は選べない）');
  await p.click('[data-dpbgzoom="0"]');
  await p.selectOption('#pjLight [data-dpbgmode="0"]','light');
  await wait(()=>dpBg.items[0].st==='done'&&!dpBg.busy);
  ok((await p.evaluate(()=>dpBg.items[0].pick))==='out','失敗しても「明るさと白の補正だけ」に切り替えられる');
  await p.evaluate(()=>pjLightClose());
  await p.evaluate(()=>{ window.__mask=null; $('dpCat').value='139973'; });
}

console.log('=== ⑧ 2回目からは端末の控えから読む ===');
{
  await p.evaluate(()=>{ window.__net=[]; dpBg.m=null; dpBg.loadMs=0; dpBg.from=''; });   // 開き直したのと同じ
  await p.evaluate(async()=>{ dpBgClear(); await dpBgQueue([await window.__photo(1600,1200)]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='done'&&!dpBg.busy);
  const t=await p.evaluate(()=>({ net:window.__net.slice(), from:dpBg.from, created:window.__created, note:$('dpBgNote').textContent }));
  ok(t.net.length===0&&t.from==='cache','★★★2回目はモデルも本体も取りに行かない（端末の控えから）');
  ok(/この端末の控えから/.test(t.note),'控えから読んだと出す'+(/この端末の控えから/.test(t.note)?'':('（いまの文：'+t.note+'）')));
}

console.log('=== ⑨ 選んだ写真を上げる（元の写真も残す）===');
{
  await p.evaluate(async()=>{ dpBgClear(); window.__up=[];
    await dpBgQueue([await window.__photo(3000,2250),await window.__photo(2000,1500)]); });
  await wait(()=>dpBg.items.length===2&&dpBg.items.every((x)=>x.st==='done')&&!dpBg.busy);
  await p.evaluate(()=>{ dpBg.items[1].pick='orig'; dpBgRender(); });
  await p.evaluate(()=>dpBgUpload());
  const t=await p.evaluate(()=>({ up:window.__up.slice(), pics:dp.pics.map((x)=>({ url:x.url.slice(-8), bg:x.bg, o:x.orig&&x.orig.url.slice(-8), ow:x.orig&&x.orig.w, w:x.w })), q:dpBg.items.length, note:$('dpBgNote').textContent, strip:$('dpPicBox').textContent }));
  console.log('   '+JSON.stringify(t));
  ok(t.pics.length===2&&t.q===0,'★★選んだ写真を出品の写真に足す（加工の欄は空になる）');
  ok(t.pics[0].bg==='box'&&t.pics[0].w===1600&&t.pics[0].o&&t.pics[0].o!==t.pics[0].url,'★★★加工後を選んだ写真：白の正方形を上げ、元の写真も別に残す');
  ok(t.pics[1].bg===''&&t.pics[1].o,'元の写真を選んだ写真：元の写真を今までどおり（縮めて正方形）上げ、元の写真も残す');
  ok(t.up.length===4&&t.up.filter((u)=>u.w===2400).length===1&&t.up.filter((u)=>u.w===1600&&u.h===1600).length===2,'★元の写真は長辺 2400px まで（中古品の状態の確認用）・加工後は 1600×1600');
  ok(/2枚を出品の写真に足しました（いま 2\/12枚・元の写真も残しました）/.test(t.note)&&/背景を白（箱）/.test(t.strip)&&/元/.test(t.strip),'写真の欄に「背景を白（箱）」と元の写真へのリンク');
  await p.evaluate(()=>{ $('dpJan').value='4902370550467'; dp.jan='4902370550467'; $('dpName').value='テストの箱'; $('dpCost').value='1000'; dpBuildRow(); });
  const r=await p.evaluate(()=>{ const r=dpRow(); return { po:r.picsOrig.map((x)=>x&&x.bg), pics:r.pics.length, has:r.picsOrig.every((x)=>x&&/img\.example/.test(x.url)) }; });
  ok(r.pics===2&&r.has&&r.po.join()==='box,','★行に元の写真（picsOrig）を控える（出品には使わない）');
  await p.evaluate(()=>{ window.__del=[]; dpPicDel(0); });
  const d=await p.evaluate(()=>window.__del.slice());
  ok(d.length===2,'出品前に消した写真は、元の写真も一緒に消す');
}

console.log('=== ⑩ ⚙を切ると今までどおり ===');
{
  await p.evaluate(()=>{ $('dpBgWhiteOn').checked=false; $('dpBgWhiteOn').dispatchEvent(new Event('change')); window.__up=[]; });
  await p.evaluate(async()=>{ await dpPicAdd([await window.__photo(1200,900)]); });
  const t=await p.evaluate(()=>({ area:$('dpBgArea').style.display, q:dpBg.items.length, up:window.__up.length, last:dp.pics[dp.pics.length-1] }));
  ok(t.area==='none'&&t.q===0&&t.up===1&&!t.last.bg&&!t.last.orig,'★★★切に戻すと欄を隠し、写真はそのまま上げる（今までどおり）');
  const ext=await p.evaluate(()=>window.__net.filter((x)=>/^外/.test(x)));
  ok(!ext.length,'★写真は外の API に送らない（画像サーバーの作り物だけ）');
}
console.log('=== ⑪ 穴を埋める・外側の四角（凸包）===');
{
  const t=await p.evaluate(()=>{
    const S=320, m=new Float32Array(S*S);
    for(let y=100;y<220;y++)for(let x=80;x<240;x++)m[y*S+x]=1;
    for(let k=0;k<12;k++){ const x=84+k*12; for(let y=100;y<103;y++)m[y*S+x]=0; for(let y=217;y<220;y++)m[y*S+x+3]=0; }   // 縁のぎざぎざ
    for(let y=195;y<198;y++)for(let x=200;x<203;x++)m[y*S+x]=0;          // 小さな穴（9目）
    for(let y=120;y<170;y++)for(let x=100;x<150;x++)m[y*S+x]=0;          // 大きな穴（2500目＝商品の 13%）
    const f=dpBgFill(m,false), h=dpBgHull(f);
    return { small:f[196*S+201], big:f[140*S+120], pts:h.pts.length, ratio:h.ratio, corner:h.pts.some((q)=>q.x===80&&q.y===100)&&h.pts.some((q)=>q.x===240&&q.y===220) };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.small===1&&t.big===0,'★小さな穴（商品の 2% まで）は埋め、大きな穴（本当の背景かもしれない）は埋めない');
  ok(t.pts<=8&&t.corner,'★★外側の四角は、縁のぎざぎざを無視して角までまっすぐ（ケースの縁・角を残す）');
  const u=await p.evaluate(()=>{
    const S=320, box=new Float32Array(S*S), disc=new Float32Array(S*S), par=new Float32Array(S*S);
    for(let y=100;y<220;y++)for(let x=80;x<240;x++)box[y*S+x]=1;
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){ if(Math.hypot(x-120,y-160)<50||Math.hypot(x-200,y-160)<50)disc[y*S+x]=1;
      if(y>=90&&y<230&&x>=70+(y-90)*0.3&&x<220+(y-90)*0.3)par[y*S+x]=1; }   // ななめに写った箱（平行四辺形）
    return { box:dpBgHull(box).corner, disc:dpBgHull(disc).corner, par:dpBgHull(par).corner };
  });
  console.log('   '+JSON.stringify(u));
  ok(u.box>0.9&&u.par>0.9,'箱の形（四角・ななめに写った四角）は「箱の形」');
  ok(u.disc<0.75,'★★丸い形（表紙の絵だけを拾ったとき など）は「箱の形に見えない」');
  await p.evaluate(async()=>{ dpBgClear(); $('dpCat').value='139973';
    window.__mask=(x,y)=>(Math.hypot(x-0.4,y-0.5)<0.15||Math.hypot(x-0.6,y-0.5)<0.15)?1:0;
    await dpBgQueue([await window.__photo(1600,1200)]); });
  await wait(()=>dpBg.items[0]&&dpBg.items[0].st==='done'&&!dpBg.busy);
  const w=await p.evaluate(()=>({ mode:dpBg.items[0].mode, warn:dpBg.items[0].warn, pick:dpBg.items[0].pick }));
  ok(w.mode==='box'&&w.warn.some((x)=>/箱の形に見えません/.test(x))&&w.pick==='orig','★★★箱ものなのに箱の形に見えないとき（枠いっぱいに撮って絵だけを拾った など）は知らせて元の写真を選んでおく');
  await p.evaluate(()=>{ window.__mask=null; dpBgClear(); });
}
console.log('=== ⑫ まとめて撮る・まとめて加工・まとめて上げる（8.185）===');
{
  await p.evaluate(()=>{ $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change')); dpBgClear(); dp.pics=[]; dpPicRender(); window.__up=[]; window.__stopped=0; $('dpCat').value='139973'; });
  ok((await p.evaluate(()=>{ $('dpBgWhiteOn').checked=false; dpShotStart(); const on=dpShot.on; $('dpBgWhiteOn').checked=true; return on; }))===false,'⚙が切ならカメラを起動しない');
  await p.evaluate(()=>dpShotStart());
  await wait(()=>dpShot.on&&$('dpShotVideo').videoWidth>0);
  for(let k=0;k<7;k++)await p.evaluate(()=>dpShotTake());
  await p.waitForTimeout(200);
  const a=await p.evaluate(()=>({ thumbs:$('dpShotStrip').querySelectorAll('img').length, dels:$('dpShotStrip').querySelectorAll('[data-dpshotdel]').length,
    cnt:$('dpShotCount').textContent, list:$('dpBgBox').innerHTML, st:dpBg.items.map((x)=>x.st).join() }));
  ok(a.thumbs===7&&a.dels===7&&a.cnt==='7枚（あと5枚）','★★★撮った写真を撮影の枠の下に小さく並べる（× 付き）・あと何枚撮れるか');
  ok(a.list===''&&a.st.split(',').every((x)=>x==='wait'),'撮っているあいだは大きな一覧を出さない・加工もしない');
  await p.evaluate(()=>{ $('dpShotStrip').querySelectorAll('[data-dpshotdel]')[6].click(); });
  const b=await p.evaluate(()=>({ thumbs:$('dpShotStrip').querySelectorAll('img').length, n:dpBg.items.length, ids:dpBg.items.map((x)=>x.id) }));
  ok(b.thumbs===6&&b.n===6,'★いらない写真は × で消せる（7 → 6枚）');
  /* 進み具合を控える。 */
  await p.evaluate(()=>{ window.__notes=[]; const keep=dpBgNote; dpBgNote=function(t,bad){ window.__notes.push(String(t||'')); return keep(t,bad); }; });
  await p.click('#dpShotClose');
  await wait(()=>dpBg.items.length===6&&dpBg.items.every((x)=>x.st==='done')&&!dpBg.busy,20000);
  const c=await p.evaluate(()=>({ notes:window.__notes.filter((x)=>/枚を加工中/.test(x)), cards:$('dpBgBox').querySelectorAll('[data-dpbg]').length, up:($('dpBgUp')||{}).textContent,
    all:($('dpBgAllOut')||{}).textContent, on:dpShot.on, done:dpBg.items.filter((x)=>x.st==='done').length, sum:$('dpBgNote').textContent }));
  console.log('   '+c.notes.join(' / '));
  ok(!c.on&&c.done===6&&c.cards===6,'★★★「閉じて加工」で、撮った6枚をまとめて加工して一覧に並べる（1/1枚にならない）');
  ok(c.notes.some((x)=>/^3\/6枚を加工中/.test(x))&&c.notes.some((x)=>/^6\/6枚を加工中/.test(x)),'★★進み具合（「3/6枚を加工中」）');
  ok(/6\/6枚を加工しました/.test(c.sum)&&/全部 加工後を使う（6枚）/.test(c.all)&&/選んだ写真を上げる（6枚）/.test(c.up),'★★「全部 加工後を使う」・「選んだ写真を上げる（6枚）」');
  await p.evaluate(()=>{ dpBg.items[1].pick='orig'; dpBg.items[4].pick='orig'; dpBgRender(); });
  await p.click('#dpBgAllOut');
  ok((await p.evaluate(()=>dpBg.items.every((x)=>x.pick==='out'))),'★「全部 加工後を使う」で6枚とも加工後に');
  const order=await p.evaluate(()=>dpBg.items.map((x)=>x.id));
  await p.evaluate(()=>dpBgUpload());
  const d=await p.evaluate(async()=>({ n:dp.pics.length, cnt:$('dpPicCount').textContent, ids:dp.pics.map((x)=>x.bgId), main:$('dpPicBox').querySelector('[data-dppic="0"]').textContent,
    q:dpBg.items.length, ids0:await pjIdbGet('pj:bgq:ids'), note:$('dpBgNote').textContent }));
  ok(d.n===6&&d.cnt==='6'&&d.q===0&&/いま 6\/12枚/.test(d.note),'★★★まとめて上げると 6/12枚になる');
  ok(JSON.stringify(d.ids)===JSON.stringify(order)&&/1 メイン/.test(d.main),'★★並び順は撮った順・1枚目がメイン');
  ok(Array.isArray(d.ids0)&&d.ids0.length===0,'★上げ終わったら端末の一時保存から消す');
}

console.log('=== ⑬ 写真アプリから4枚まとめて選ぶ・途中でアプリが閉じても消えない・12枚まで ===');
{
  await p.evaluate(async()=>{ dp.pics=[]; dpPicRender();
    const fs=[]; for(let k=0;k<4;k++)fs.push(new File([await window.__photo(1600,1200)],'IMG_00'+k+'.JPG',{ type:'image/jpeg' }));
    const dt=new DataTransfer(); fs.forEach((f)=>dt.items.add(f)); $('dpPicFile').files=dt.files; $('dpPicFile').dispatchEvent(new Event('change')); });
  const multi=await p.evaluate(()=>$('dpPicFile').multiple);
  /* 8.186 先に「背景を白くする／加工済み（そのまま使う）」を聞く（4枚とも同じ）。 */
  const ask=await p.evaluate(()=>({ shown:$('dpPicAsk').style.display!=='none', txt:$('dpPicAskTxt').textContent, n:dpBg.items.length }));
  ok(ask.shown&&/4枚/.test(ask.txt)&&/4枚とも同じ/.test(ask.txt)&&ask.n===0,'★8.186 選んだら先に「背景を白くする／加工済み」を聞く（まだ加工しない）');
  await p.evaluate(()=>$('dpPicAskBg').click());
  await wait(()=>dpBg.items.length===4&&dpBg.items.every((x)=>x.st==='done')&&!dpBg.busy,20000);
  const a=await p.evaluate(()=>({ n:dpBg.items.length, cards:$('dpBgBox').querySelectorAll('[data-dpbg]').length, modes:dpBg.items.map((x)=>x.mode).join() }));
  ok(multi&&a.n===4&&a.cards===4&&a.modes==='box,box,box,box','★★★「写真を足す」で写真アプリから4枚まとめて選んでも、同じように加工して並ぶ');
  /* 途中でアプリが閉じた：画面の中の一覧は消えるが、端末の一時保存から戻る。 */
  await p.evaluate(async()=>{ await new Promise((r)=>setTimeout(r,300));
    dpBg.items=[]; dpBg.restored=false; dpBgRender(); });
  await p.evaluate(()=>dpBgShow());
  await wait(()=>dpBg.items.length===4&&!dpBg.busy,8000);
  const b=await p.evaluate(()=>({ n:dpBg.items.length, st:dpBg.items.map((x)=>x.st).join(), restored:dpBg.items.every((x)=>x.restored), note:$('dpBgNote').textContent, cards:$('dpBgBox').querySelectorAll('[data-dpbg]').length }));
  ok(b.n===4&&b.st==='done,done,done,done'&&b.restored&&b.cards===4&&/前に撮った写真 4枚を戻しました/.test(b.note),'★★★途中でアプリが閉じても、撮った写真（と加工後）は端末に一時保存してあって戻る');
  await p.evaluate(()=>dpBgRemove(dpBg.items[0].id));
  const c=await p.evaluate(async()=>({ ids:await pjIdbGet('pj:bgq:ids') }));
  ok(c.ids.length===3,'× で消した写真は一時保存からも消す');
  /* 12枚まで：出品の写真が 11枚あると、撮れるのはあと1枚（黙って捨てずに知らせる）。 */
  await p.evaluate(()=>{ dpBgClear(); dp.pics=[]; for(let k=0;k<11;k++)dp.pics.push({ url:'https://img.example/i/x'+k+'.jpg', key:'x'+k, w:1600, h:1600 }); dpPicRender(); });
  await p.evaluate(()=>dpShotStart());
  await wait(()=>dpShot.on&&$('dpShotVideo').videoWidth>0);
  await p.evaluate(async()=>{ await dpShotTake(); await dpShotTake(); });
  const d=await p.evaluate(()=>({ n:dpBg.items.length, note:$('dpShotNote').textContent, dis:$('dpShotTake').disabled, cnt:$('dpShotCount').textContent }));
  ok(d.n===1&&d.dis&&d.cnt==='1枚（あと0枚）'&&/写真は 12枚までです（出品の写真 11枚・撮った写真 1枚）/.test(d.note),'★★12枚を超えるときは撮らずに知らせる（「撮る」を押せなくする）');
  await p.evaluate(()=>{ dpShotStop(); });
  await wait(()=>!dpBg.busy&&dpBg.items.every((x)=>x.st!=='wait'),8000);
  await p.evaluate(()=>{ dpBgClear(); dp.pics=[]; dpPicRender(); });
}
await T.done();
})();
