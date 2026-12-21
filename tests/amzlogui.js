/* 画面：仕入れタブの「Amazon 取得の記録」（8.246・12/22 カジの依頼）
   ・/amz/log?date= の回（時刻・種類・件数・失敗数）を新しい順に並べ、CSV／JSON のダウンロードボタン
   ・キーは見出し（X-PJ-Key）で送る（URL に入れない）・作業者キーでも見られる
   ・スマホの幅（390px）で横にはみ出さない
   **pj-sync には本当には聞かない**（通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：Amazon 取得の記録（8.246）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='staff-key-123';
  window.__req=[]; window.__dl=[];
  const res=(v,st)=>new Response(JSON.stringify(v),{status:st||200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    if(/\/amz\/log/.test(url))window.__req.push({ url, key:(o.headers||{})['X-PJ-Key']||'' });
    if(/\/whoami/.test(url))return res({ ok:true, role:'staff', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/amz\/log\?/.test(url)){
      const d=new URL(url).searchParams.get('date');
      if(d==='2026-12-20')return res({ ok:true, date:d, today:'2026-12-22', days:30, runs:[] });
      return res({ ok:true, date:d, today:'2026-12-22', days:30, runs:[
        { id:'0237_mw-auto-cron', hhmm:'0237', kind:'mw-auto-cron', csv:'amz/'+d+'/0237_mw-auto-cron.csv', json:'amz/'+d+'/0237_mw-auto-cron.json.gz',
          csv_size:24000, json_size:310000, rows:120, ok:70, none:12, fail:38, offer:80, cat:40, calls:6, raw_cut:0 },
        { id:'0207_mw-auto7', hhmm:'0207', kind:'mw-auto7', csv:'amz/'+d+'/0207_mw-auto7.csv', json:'amz/'+d+'/0207_mw-auto7.json.gz',
          csv_size:9000, json_size:120000, rows:80, ok:80, none:0, fail:0, offer:80, cat:0, calls:4, raw_cut:0 } ] });
    }
    if(/\/amz\/log\/file\?/.test(url))return new Response('\ufeffa,b\r\n1,2\r\n',{ status:200, headers:{ 'content-type':'text/csv' } });
    return real(u,i);
  };
  URL.createObjectURL=()=>'blob:x';
  const ac=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){ if(/^blob:/.test(this.href)){ window.__dl.push(this.download); return; } return ac.call(this); };
  switchTab('F'); syncRole='staff'; roleApply();
});
console.log('=== ① 置き場所 ===');
{
  const t=await p.evaluate(()=>({ inTab:!!document.querySelector('#tabAmz #amzLogSec'), vis:getComputedStyle($('amzLogSec')).display!=='none'&&$('amzLogSec').offsetHeight>0,
    date:$('amzLogDate').value, today:amzLogToday() }));
  ok(t.inTab&&t.vis,'★★★仕入れタブに「Amazon 取得の記録」（作業者キーでも見える）');
  ok(t.date===t.today,'日付は今日（日本時間）から');
}
console.log('=== ② 回の一覧 ===');
await p.fill('#amzLogDate','2026-12-22');
await p.click('#amzLogLoad');
await p.waitForFunction(()=>document.querySelectorAll('#amzLogList .amzLogRow').length===2,null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ req:window.__req.slice(), rows:[...document.querySelectorAll('#amzLogList .amzLogRow')].map((x)=>x.textContent.replace(/\s+/g,' ')),
    btn:[...document.querySelectorAll('#amzLogList .amzLogDl')].map((b)=>b.textContent), note:$('amzLogNote').textContent }));
  console.log('   '+t.rows[0]);
  ok(t.req.some((r)=>/\/amz\/log\?date=2026-12-22$/.test(r.url)&&r.key==='staff-key-123'),'★★★/amz/log に日付で聞く（キーは見出しで送る）');
  ok(/02:37/.test(t.rows[0])&&/自動（毎時37分）/.test(t.rows[0])&&/件数 120/.test(t.rows[0])&&/失敗 38/.test(t.rows[0])&&/取れた 70/.test(t.rows[0]),'★★★回ごとの時刻・種類・件数・失敗数');
  ok(/02:07/.test(t.rows[1])&&/毎時7分・値段だけ/.test(t.rows[1])&&/失敗 0/.test(t.rows[1]),'7分の回も並ぶ（新しい順）');
  ok(t.btn.length===4&&/CSV（23 KB）/.test(t.btn[0])&&/JSON（303 KB）/.test(t.btn[1]),'★★★CSV／JSON のダウンロードボタン（大きさつき）');
  ok(/2026-12-22 の記録 2回/.test(t.note)&&/30日より前は自動で消えます/.test(t.note),'何日分残るかも出す');
}
console.log('=== ③ ダウンロード ===');
await p.click('#amzLogList .amzLogDl >> nth=0');
await p.waitForFunction(()=>window.__dl.length===1,null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ dl:window.__dl.slice(), req:window.__req.filter((r)=>/\/file\?/.test(r.url)) }));
  ok(t.req.length===1&&t.req[0].key==='staff-key-123'&&/key=amz%2F2026-12-22%2F0237_mw-auto-cron\.csv$/.test(t.req[0].url)&&!/staff-key/.test(t.req[0].url),'★★★ファイルはキーを見出しで送って取る（URL にキーを入れない）');
  ok(t.dl[0]==='2026-12-22_0237_mw-auto-cron.csv','★★保存する名前は 日付_時刻_種類.csv');
}
console.log('=== ④ 記録の無い日・読めないとき ===');
await p.fill('#amzLogDate','2026-12-20');
await p.dispatchEvent('#amzLogDate','change');
await p.waitForFunction(()=>/この日の記録はありません/.test($('amzLogList').textContent),null,{timeout:5000});
ok(true,'記録の無い日は「ありません」');
await p.evaluate(()=>{ $('syncKey').value=''; try{ localStorage.removeItem('pj.sync.key'); }catch(e){} });
await p.evaluate(()=>{ window.syncApiKey=()=>''; });
await p.click('#amzLogLoad');
ok(await p.evaluate(()=>/キーを⚙設定に入れてください/.test($('amzLogNote').textContent)),'★★キーが無ければ聞かない（入れてくださいと出す）');
console.log('=== ⑤ スマホの幅 ===');
{
  const t=await p.evaluate(()=>{ const b=$('amzLogSec').getBoundingClientRect();
    return { w:document.documentElement.clientWidth, r:b.right, sw:$('amzLogSec').scrollWidth, cw:$('amzLogSec').clientWidth }; });
  ok(t.r<=t.w+1&&t.sw<=t.cw+1,'★★★390px の幅で横にはみ出さない');
}
await T.done();
})();
