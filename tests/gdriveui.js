/* 画面：⚙「Drive への最後の書き出し」（8.247・12/22 カジの依頼）
   ・/amz/drive の最後の書き出し（時刻・件数・成功/失敗・大きさ KB）を1行
   **pj-sync には本当には聞かない**（通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：⚙ Drive への最後の書き出し（8.247）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__mode='ok'; window.__n=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/amz\/drive$/.test(url)){ window.__n++;
      if(window.__mode==='none')return res({ ok:true, last:null, key_set:false, file_set:false });
      if(window.__mode==='ng')return res({ ok:true, last:{ at:'2026-12-21T18:37:40Z', ok:false, count:9812, bytes:2048000, run_type:'mw-auto-cron', http:403,
        why:'書く権限がありません（HTTP 403・フォルダをサービスアカウントに「編集者」で共有したか、Drive API を有効にしたか）' }, key_set:true, file_set:true });
      return res({ ok:true, last:{ at:'2026-12-21T18:37:40Z', ok:true, count:9812, bytes:3194880, run_type:'mw-auto-cron', http:200, why:'' }, key_set:true, file_set:true }); }
    return real(u,i);
  };
  switchTab('G'); syncRole='admin'; roleApply();
});
await p.evaluate(()=>{ const d=$('cfgAmzBox'); d.open=false; d.open=true; });
await p.waitForFunction(()=>/成功/.test($('gdriveLast').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ txt:$('gdriveLast').textContent, inBox:!!document.querySelector('#cfgAmzBox #gdriveLast'), n:window.__n }));
  console.log('   '+t.txt);
  ok(t.inBox&&t.n>=1,'★★⚙（Amazon の箱）を開くと読む');
  ok(t.txt==='Drive への最後の書き出し：2026-12-22 03:37・9,812件・3,120 KB・成功（自動（毎時37分））','★★★時刻（日本時間）・件数・大きさ（KB）・成功/失敗を1行');
}
await p.evaluate(()=>{ window.__mode='ng'; });
await p.click('#gdriveLastBtn');
await p.waitForFunction(()=>/失敗/.test($('gdriveLast').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ txt:$('gdriveLast').textContent, col:$('gdriveLast').style.color }));
  console.log('   '+t.txt);
  ok(/失敗（書く権限がありません（HTTP 403/.test(t.txt)&&/2,000 KB/.test(t.txt)&&t.col==='var(--bad)','★★★失敗は理由つきで赤く');
}
await p.evaluate(()=>{ window.__mode='none'; });
await p.click('#gdriveLastBtn');
await p.waitForFunction(()=>/まだありません/.test($('gdriveLast').textContent),null,{timeout:5000});
ok(await p.evaluate(()=>/GOOGLE_SA_KEY・GDRIVE_AMZ_FILE_ID がまだ入っていません/.test($('gdriveLast').textContent)),'★鍵がまだ無いときはそう出す');
{
  const t=await p.evaluate(()=>{ const b=$('cfgAmzBox').getBoundingClientRect(); return { w:document.documentElement.clientWidth, r:b.right, sw:$('cfgAmzBox').scrollWidth, cw:$('cfgAmzBox').clientWidth }; });
  ok(t.r<=t.w+1&&t.sw<=t.cw+1,'390px の幅で横にはみ出さない');
}
await T.done();
})();
