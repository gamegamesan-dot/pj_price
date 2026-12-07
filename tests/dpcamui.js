/* 画面：スマホで出品の JAN を、カメラを向けるだけで読む（8.178）

   ・「📷 JANを撮る」（8.189 までは「📷 バーコードを撮る」）→ 画面の中に背面カメラの映像と読み取り枠
   ・BarcodeDetector（EAN-13／EAN-8／UPC-A に対応）→ 無ければ @zxing/browser（この端末の中で読む）
   ・同じ値を2回続けて読めたら確定・チェックデジットが合わない値は捨てる・UPC-A は EAN-13 に
   ・確定したら振動・短い音 → カメラを止める → JAN 欄に入れて「引く」
   ・ライト（対応端末だけ）・閉じる・10秒読めなければ案内・許可が無いときの案内と手入力
   ・読んだあと・閉じたとき・画面を離れたときにカメラを止める
   カメラ・読み取り・音・振動はすべて作り物（映像はどこにも送らない）。出品はしない。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の JAN をカメラを向けるだけで読む（8.178）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__look=[]; window.__net=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    window.__net.push(url);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings$/.test(url)&&String((i||{}).method||'GET')==='POST'){ const b=JSON.parse(i.body); return res({ ok:true, stored:true, at:b.at, settings:Object.assign({ ebayDirectOn:true },b.settings) }); }
    if(/\/settings$/.test(url))return res({ ok:true, at:'', settings:{ ebayDirectOn:true } });
    if(/\/direct\/look/.test(url)){ window.__look.push(new URL(url).searchParams.get('jan'));
      return res({ ok:true, jan:'x', found:true, asin:'B0CAM00001', name:'カメラで読んだ品', gram:100, low:{ new:{ low:3000, n:1 }, used:null } }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  /* 作り物のカメラ：止めたかを数える。ライトに対応しているかは __torchCap で決める。 */
  window.__stops=0; window.__torch=[]; window.__torchCap=true; window.__gum=[]; window.__gumErr=null;
  const mkStream=()=>{
    const cv=document.createElement('canvas'); cv.width=320; cv.height=240;
    const st=cv.captureStream(5);
    const tr=st.getVideoTracks()[0];
    const stop0=tr.stop.bind(tr);
    tr.stop=()=>{ window.__stops++; stop0(); };
    tr.getCapabilities=()=>(window.__torchCap?{ torch:true }:{});
    tr.applyConstraints=(c)=>{ window.__torch.push(JSON.stringify(c)); return Promise.resolve(); };
    return st;
  };
  Object.defineProperty(navigator,'mediaDevices',{ configurable:true, value:{ getUserMedia:(c)=>{ window.__gum.push(c);
    if(window.__gumErr){ const e=new Error('denied'); e.name=window.__gumErr; return Promise.reject(e); }
    return Promise.resolve(mkStream()); } } });
  /* 作り物の BarcodeDetector：__seq の順に1つずつ返す。 */
  window.__seq=[]; window.__fmt=null;
  window.BarcodeDetector=class{ static getSupportedFormats(){ return Promise.resolve(window.__bdFormats||['ean_13','ean_8','upc_a']); }
    constructor(o){ window.__fmt=o.formats; } detect(){ const v=window.__seq.shift(); return Promise.resolve(v?[{ rawValue:v }]:[]); } };
  window.__vib=[]; navigator.vibrate=(n)=>{ window.__vib.push(n); return true; };
  window.__beep=0; window.AudioContext=class{ constructor(){ this.currentTime=0; this.destination={}; }
    createOscillator(){ return { type:'', frequency:{ value:0 }, connect(){}, start(){ window.__beep++; }, stop(){} }; }
    createGain(){ return { gain:{ value:0 }, connect(){} }; } close(){} };
  /* 映像の準備ができたことにする（作り物の映像は readyState が上がりにくいので）。 */
  Object.defineProperty(HTMLMediaElement.prototype,'readyState',{ configurable:true, get(){ return 4; } });
  DP_CAM_TICK_MS=30;
  $('ebayDirectOn').checked=true;
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫 dpShow();
});
await p.waitForTimeout(150);

console.log('=== ① 読み取りの決まり ===');
{
  const t=await p.evaluate(()=>({ e13:dpCamJan('4589889290918'), bad:dpCamJan('4589889290919'), e8:dpCamJan('49123456'),
    upc:dpCamJan('012345678905'), upcBad:dpCamJan('012345678904'), junk:dpCamJan('abc') }));
  ok(t.e13==='4589889290918'&&t.bad==='','EAN-13 はチェックデジットで確かめる（合わない値は捨てる）');
  ok(t.e8==='49123456','EAN-8 も読む');
  ok(t.upc==='0012345678905'&&t.upcBad==='','UPC-A（12桁）は先頭に0を付けて EAN-13 として確かめる');
  ok(t.junk==='','数字でないものは捨てる');
}

console.log('=== ② 「📷 JANを撮る」→ 画面の中にカメラ・同じ値を2回で確定 → 知らせて止めて「引く」===');
{
  await p.evaluate(()=>{ window.__net=[]; window.__seq=['4589889290919','4589889290918','4902370550467','4589889290918','4589889290918']; $('dpJanCam').click(); });
  await p.waitForTimeout(80);
  const mid=await p.evaluate(()=>({ box:$('dpCamBox').style.display, frame:!!$('dpCamFrame'), gum:window.__gum[0], pl:$('dpVideo').hasAttribute('playsinline') }));
  ok(mid.box===''&&mid.frame&&mid.pl,'★画面の中に映像と読み取り枠を出す（iPhone 用に playsinline）');
  ok(mid.gum&&mid.gum.video.facingMode.ideal==='environment'&&mid.gum.audio===false,'背面カメラ・音は取らない');
  await p.waitForTimeout(600);
  const t=await p.evaluate(()=>({ jan:$('dpJan').value, dj:dp.jan, lk:$('dpLook').textContent, look:window.__look.slice(), stops:window.__stops, box:$('dpCamBox').style.display,
    src:$('dpVideo').srcObject, vib:window.__vib.slice(), beep:window.__beep, fmt:window.__fmt, on:dpCam.on, name:$('dpName').value }));
  console.log('   '+JSON.stringify({ jan:t.jan, look:t.look, stops:t.stops, vib:t.vib, beep:t.beep }));
  ok(t.fmt.join()==='ean_13,ean_8,upc_a','BarcodeDetector は EAN-13・EAN-8・UPC-A');
  ok(t.dj==='4589889290918'&&t.look.length===1&&t.look[0]==='4589889290918','★★★同じ値を2回続けて読めたら確定して引く（誤読・別の値1回では決めない）');
  ok(t.jan===''&&/JAN 4589889290918/.test(t.lk),'★★読み取った JAN は入力欄に入れず（空のまま）、引けた欄に出す（8.189）');
  ok(t.vib[0]===80&&t.beep===1,'★振動（対応端末だけ）と短い音で知らせる');
  ok(t.stops>=1&&t.box==='none'&&t.src===null&&!t.on,'★★★読んだらカメラを止めて閉じる');
  ok(t.name==='カメラで読んだ品','そのまま引けて、商品名が入る');
  /* 読み取りのあいだの通信（起動時の為替の取得は別・ここでは数えない）。 */
  const net=await p.evaluate(()=>window.__net.filter((u)=>!/sync\.example/.test(u)&&!/frankfurter/.test(u)));
  ok(net.length===0,'★★映像・読んだ値を外へ送らない（通信は pj-sync の「引く」だけ）');
}

console.log('=== ③ ライト・閉じる・10秒の案内・画面を離れたら止める ===');
{
  await p.evaluate(()=>{ window.__stops=0; window.__seq=[]; DP_CAM_HINT_MS=200; $('dpJanCam').click(); });
  await p.waitForTimeout(100);
  let t=await p.evaluate(()=>({ torch:$('dpTorch').style.display }));
  ok(t.torch==='','ライトに対応している端末はライトのボタンを出す');
  await p.evaluate(()=>$('dpTorch').click());
  await p.waitForTimeout(50);
  t=await p.evaluate(()=>({ c:window.__torch.slice(), txt:$('dpTorch').textContent }));
  ok(t.c[0]==='{"advanced":[{"torch":true}]}'&&/消す/.test(t.txt),'ライトを点ける（もう一度押すと消す）');
  await p.waitForTimeout(250);
  t=await p.evaluate(()=>({ note:$('dpCamNote').textContent }));
  ok(/手で入れて/.test(t.note),'★読めないまま時間がたったら「手で入れる」案内');
  await p.evaluate(()=>$('dpCamClose').click());
  t=await p.evaluate(()=>({ stops:window.__stops, box:$('dpCamBox').style.display, note:$('dpJanNote').textContent, on:dpCam.on }));
  ok(t.stops>=1&&t.box==='none'&&!t.on&&/手で入れて/.test(t.note),'★「閉じる」でカメラを止め、手入力の案内');
  /* 画面を離れた（ほかのタブ） */
  await p.evaluate(()=>{ window.__stops=0; window.__torchCap=false; $('dpJanCam').click(); });
  await p.waitForTimeout(100);
  t=await p.evaluate(()=>({ torch:$('dpTorch').style.display }));
  ok(t.torch==='none','ライトに対応していない端末（iPhone の Safari）はライトのボタンを出さない');
  await p.evaluate(()=>switchTab('E'));
  await p.waitForTimeout(150);
  t=await p.evaluate(()=>({ stops:window.__stops, on:dpCam.on }));
  ok(t.stops>=1&&!t.on,'★★ほかのタブに移ったらカメラを止める');
  await p.evaluate(()=>{ switchTab('P'); window.__stops=0; $('dpJanCam').click(); });
  await p.waitForTimeout(100);
  await p.evaluate(()=>{ Object.defineProperty(document,'hidden',{ configurable:true, get(){ return true; } }); document.dispatchEvent(new Event('visibilitychange')); });
  t=await p.evaluate(()=>({ stops:window.__stops, on:dpCam.on }));
  ok(t.stops>=1&&!t.on,'★★ほかのアプリに切り替えた（画面が隠れた）らカメラを止める');
  await p.evaluate(()=>{ Object.defineProperty(document,'hidden',{ configurable:true, get(){ return false; } }); });
  await p.evaluate(()=>{ window.__stops=0; $('dpJanCam').click(); });
  await p.waitForTimeout(100);
  await p.evaluate(()=>{ $('ebayDirectOn').checked=false; dpShow(); });
  t=await p.evaluate(()=>({ stops:window.__stops, on:dpCam.on, box:$('dpBox').style.display }));
  ok(t.stops>=1&&!t.on&&t.box==='none','⚙を切にしたら欄を隠し、カメラも止める');
  await p.evaluate(()=>{ $('ebayDirectOn').checked=true; dpShow(); });
}

console.log('=== ④ 許可が無いとき ===');
{
  await p.evaluate(()=>{ window.__gumErr='NotAllowedError'; $('dpJanCam').click(); });
  await p.waitForTimeout(100);
  const t=await p.evaluate(()=>({ note:$('dpJanNote').textContent, box:$('dpCamBox').style.display, on:dpCam.on, focus:document.activeElement&&document.activeElement.id }));
  ok(/カメラを使えませんでした/.test(t.note)&&/Webサイトの設定/.test(t.note)&&/「カメラ」を「許可」/.test(t.note)&&/手で入れて/.test(t.note),'★★許可が無いときは、許可のしかた（iPhone の設定）を日本語で出す');
  ok(t.box==='none'&&!t.on&&t.focus==='dpJan','手入力の欄に戻す');
  await p.evaluate(()=>{ window.__gumErr=null; window.__look=[]; $('dpJan').value='4589889290918'; dpLookGo(); });
  await p.waitForTimeout(200);
  const m=await p.evaluate(()=>window.__look.slice());
  ok(m.length===1&&m[0]==='4589889290918','★手入力＋🔍（引く）は今までどおり');
}

console.log('=== ⑤ BarcodeDetector が無い端末（iPhone）は @zxing/browser で映像から読む ===');
{
  await p.evaluate(()=>{
    window.__look=[]; window.__stops=0; delete window.BarcodeDetector;
    window.__zxStop=0; window.__zxSeq=['4589889290918','4589889290918'];
    /* 作り物の zxing（版を固定した部品の代わり）。映像から読めた値を順に返す。 */
    window.ZXingBrowser={ BrowserMultiFormatOneDReader:class{
      decodeFromVideoElement(v,cb){ window.__zxV=v; const t=setInterval(()=>{ const x=window.__zxSeq.shift(); if(x)cb({ getText:()=>x }); else clearInterval(t); },30);
        return Promise.resolve({ stop(){ window.__zxStop++; clearInterval(t); } }); } } };
    $('dpJanCam').click();
  });
  await p.waitForTimeout(400);
  const t=await p.evaluate(()=>({ look:window.__look.slice(), zxStop:window.__zxStop, stops:window.__stops, v:window.__zxV===$('dpVideo'), on:dpCam.on }));
  ok(t.v,'★zxing は画面の中の映像（video）から読む');
  ok(t.look.length===1&&t.look[0]==='4589889290918'&&t.zxStop>=1&&t.stops>=1&&!t.on,'★★2回続けて読めたら確定・zxing もカメラも止める');
  const src=await p.evaluate(()=>ZXING_URL);
  ok(/@zxing\/browser@0\.2\.1/.test(src),'部品は版を固定（jsdelivr・押したときだけ読み込む）');
}
await T.done();
})();
