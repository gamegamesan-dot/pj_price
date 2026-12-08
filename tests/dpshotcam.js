/* 画面：撮影の画面のカメラの設定（8.199・カジの依頼）

   ・カメラを開いたら track.getCapabilities() を読み、この端末で変えられる設定を注意書き（dpShotNote）に1行で出す
   ・くっきり優先（⚙ dpShotSharp・この端末だけ・既定 切）：exposureMode（manual）と exposureTime があれば 1/250 秒（40×100µs・端末の範囲に合わせる）
   ・focusMode と pointsOfInterest があれば、映像をタップした所にピントを合わせる
   ・torch があれば「ライト」ボタン（押すたびに点ける・消す）
   ・どれも無い端末（iPhone の Safari など）では何もしない
   カメラは作り物（canvas の映像に getCapabilities・applyConstraints を足したもの）。 */
const { harness }=require('./lib');
const T=harness('画面：撮影の画面のカメラの設定（8.199）');
const ok=T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
await p.evaluate(()=>{
  window.__caps=null; window.__applied=[];
  Object.defineProperty(navigator,'mediaDevices',{ configurable:true, value:{
    getSupportedConstraints:()=>({ pointsOfInterest:!!window.__poi, torch:true, focusMode:true }),
    getUserMedia:()=>{
      const cv=document.createElement('canvas'); cv.width=1600; cv.height=1200; const g=cv.getContext('2d');
      const draw=()=>{ g.fillStyle='#c8c4bc'; g.fillRect(0,0,1600,1200); }; draw(); const tm=setInterval(draw,100);
      const st=cv.captureStream(10);
      st.getVideoTracks().forEach((t)=>{
        const s0=t.stop.bind(t); t.stop=()=>{ clearInterval(tm); s0(); };
        t.getCapabilities=window.__caps?()=>JSON.parse(JSON.stringify(window.__caps)):undefined;
        if(!window.__caps)delete t.getCapabilities;
        t.applyConstraints=(c)=>{ window.__applied.push(JSON.parse(JSON.stringify(c))); return Promise.resolve(); };
      });
      return Promise.resolve(st); } } });
  Object.defineProperty(HTMLMediaElement.prototype,'readyState',{ configurable:true, get(){ return 4; } });
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  $('dpBgWhiteOn').checked=true; $('dpBgWhiteOn').dispatchEvent(new Event('change'));
});
const open=async(caps,poi)=>{ await p.evaluate(({caps,poi})=>{ try{ dpShotStop(); }catch(e){} window.__caps=caps; window.__poi=!!poi; window.__applied=[]; dpShotStart(); },{caps,poi}); await p.waitForTimeout(600); };
const st=()=>p.evaluate(()=>({ note:$('dpShotNote').textContent, torch:$('dpShotTorch').style.display!=='none', tl:$('dpShotTorch').textContent, applied:window.__applied }));

console.log('=== ① この端末で変えられる設定を1行で出す ===');
{
  await open({ zoom:{min:1,max:5}, torch:true, whiteBalanceMode:['continuous','manual'], exposureMode:['continuous','manual'], exposureTime:{min:2,max:3000},
    focusMode:['continuous','single-shot'] },true);
  const t=await st();
  console.log('   '+t.note);
  ok(/この端末で変えられる設定：ズーム・ライト・ホワイトバランス・露出・露出時間・ピント・タップでピント/.test(t.note),'★★★変えられる設定を注意書きに1行で出す');
  ok(t.torch&&t.tl==='ライト','★torch があれば「ライト」ボタン');
  ok(!t.applied.length,'くっきり優先が切（既定）なら露出は変えない');
  /* 注意書きを書き替えても1行は残る。 */
  await p.evaluate(()=>dpShotNote('撮った 1枚'));
  ok(/撮った 1枚/.test((await st()).note)&&/この端末で変えられる設定/.test((await st()).note),'注意書きを書き替えても残る');
}

console.log('=== ② ライト：押すたびに点ける・消す ===');
{
  await p.click('#dpShotTorch'); await p.waitForTimeout(100);
  let t=await st();
  ok(JSON.stringify(t.applied[t.applied.length-1])==='{"advanced":[{"torch":true}]}'&&t.tl==='ライト 消す','★★点ける');
  await p.click('#dpShotTorch'); await p.waitForTimeout(100);
  t=await st();
  ok(JSON.stringify(t.applied[t.applied.length-1])==='{"advanced":[{"torch":false}]}'&&t.tl==='ライト','★★もう一度押すと消す');
}

console.log('=== ③ タップでピント ===');
{
  const box=await p.$('#dpShotVideo'); const b=await box.boundingBox();
  await p.mouse.click(b.x+b.width*0.5,b.y+b.height*0.25); await p.waitForTimeout(100);
  const t=await st(), a=t.applied[t.applied.length-1].advanced[0];
  console.log('   '+JSON.stringify(a));
  ok(a.focusMode==='single-shot'&&a.pointsOfInterest&&Math.abs(a.pointsOfInterest[0].x-0.5)<0.02&&a.pointsOfInterest[0].y>0.1&&a.pointsOfInterest[0].y<0.4,'★★★タップした所（映像の 0〜1）にピントを合わせる');
  await open({ focusMode:['continuous'] },false);
  const n0=(await st()).applied.length;
  await p.mouse.click(b.x+b.width*0.5,b.y+b.height*0.5); await p.waitForTimeout(100);
  ok((await st()).applied.length===n0,'pointsOfInterest が無い端末ではタップしても何もしない');
}

console.log('=== ④ くっきり優先（⚙・この端末だけ）===');
{
  await p.evaluate(()=>{ $('dpShotSharp').checked=true; $('dpShotSharp').dispatchEvent(new Event('change')); });
  await open({ exposureMode:['continuous','manual'], exposureTime:{min:2,max:3000} },false);
  let t=await st();
  console.log('   '+t.note);
  ok(JSON.stringify(t.applied[0])==='{"advanced":[{"exposureMode":"manual","exposureTime":40}]}','★★★入：露出時間を 1/250 秒（40×100µs）にする');
  ok(/1\/250 秒/.test(t.note),'注意書きにも出す');
  await open({ exposureMode:['manual'], exposureTime:{min:100,max:3000} },false);
  t=await st();
  ok(t.applied[0].advanced[0].exposureTime===100,'端末の範囲に合わせる（最短が 1/100 秒の端末は 1/100 秒）');
  const ls=await p.evaluate(()=>localStorage.getItem('pj:dpShotSharp'));
  ok(ls==='1'&&(await p.evaluate(()=>advChecks().indexOf('dpShotSharp')<0)),'この端末だけに控える（pj-sync には送らない）');
  await p.evaluate(()=>{ $('dpShotSharp').checked=false; $('dpShotSharp').dispatchEvent(new Event('change')); });
}

console.log('=== ⑤ どれも無い端末（iPhone の Safari など）では何もしない ===');
{
  await open(null,false);
  const t=await st();
  ok(!/変えられる設定/.test(t.note)&&!t.torch&&!t.applied.length,'★★getCapabilities が無ければ何もしない（ライトも出さない）');
  await open({},false);
  ok(!/変えられる設定/.test((await st()).note),'中身が空でも何もしない');
  await p.evaluate(()=>dpShotStop());
  ok(await p.evaluate(()=>$('dpShotTorch').style.display==='none'&&!dpShot.caps),'閉じたら元に戻す');
}

console.log('=== ⑥ ⚙「くっきり優先」は開き直しても残る（この端末の控え）===');
{
  await p.evaluate(()=>{ $('dpShotSharp').checked=true; $('dpShotSharp').dispatchEvent(new Event('change')); });
  await p.reload(); await p.waitForTimeout(400);
  ok(await p.evaluate(()=>$('dpShotSharp').checked===true),'★★入にして開き直しても入のまま');
  await p.evaluate(()=>{ $('dpShotSharp').checked=false; $('dpShotSharp').dispatchEvent(new Event('change')); });
  await p.reload(); await p.waitForTimeout(400);
  ok(await p.evaluate(()=>$('dpShotSharp').checked===false),'切にして開き直すと切（既定）');
}
await T.done();
})();
