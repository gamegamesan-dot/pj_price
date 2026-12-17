/* 通し：部品（shared/*.js）がその回だけ落ちても、自分で読み込み直して直る（8.237・カジの報告 12/17）

   tests/partguard.js は備え（pjPartGuard）の判断を作り物で確かめる。こちらは**本当に落として**通しで確かめる。
   ・手元にサーバーを立て、shared/shopcsv.js だけを決めた回数だけ 503 にする（ほかのファイルはそのまま返す）
   ・A 1回だけ落ちる → 落ちた部品を取り直してから1回だけ読み込み直し、部品がそろう（仕入れタブも開ける）
   ・B ずっと落ちる → 読み込み直しは1回だけで止まり、赤い帯で部品の名前を出す。通信が戻って「読み込み直す」を押すと直る
   ・C サービスワーカーあり（本番と同じ）でも、最後は部品がそろう
   **出品はしない**。外への通信はしない（手元のサーバーだけ）。 */
const http=require('http'), fs=require('fs'), path=require('path');
const { harness, loadPlaywright, chromePath, ROOT } = require('./lib');
const T = harness('通し：部品が落ちても自分で読み込み直して直る（8.237）');
const ok = T.ok;
const MIME={ '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8', '.json':'application/json',
  '.png':'image/png', '.webmanifest':'application/manifest+json', '.css':'text/css' };
let failLeft=0, hits=0;
const srv=http.createServer((req,res)=>{
  let u=decodeURIComponent(String(req.url).split('?')[0]); if(u==='/')u='/index.html';
  if(u==='/shared/shopcsv.js'){ hits++; if(failLeft>0){ failLeft--; res.writeHead(503,{ 'cache-control':'no-store' }); res.end('x'); return; } }
  const f=path.join(ROOT,u);
  if(f.indexOf(ROOT)!==0||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ res.writeHead(404); res.end(); return; }
  res.writeHead(200,{ 'content-type':MIME[path.extname(f)]||'application/octet-stream', 'cache-control':'no-store' });
  fs.createReadStream(f).pipe(res);
});
(async()=>{
await new Promise((r)=>srv.listen(0,'127.0.0.1',r));
const URL='http://127.0.0.1:'+srv.address().port+'/index.html';
const {chromium}=loadPlaywright();
const browser=await chromium.launch({ executablePath:chromePath() });
const state=(p)=>p.evaluate(()=>({ has:typeof window.PJ_SHOPCSV, part:window.PJ_PART||null,
  v:(typeof APP_V!=='undefined')?APP_V:'(本体が止まった)',
  bar:(document.getElementById('partMissBar')||{}).textContent||'',
  flag:(()=>{ try{ return sessionStorage.getItem('pj:partretry')||''; }catch(e){ return '?'; } })() }));
const open=async(sw)=>{
  const ctx=await browser.newContext({ viewport:{ width:390, height:844 }, serviceWorkers:sw?'allow':'block' });
  const p=await ctx.newPage(); const st={ nav:0, errs:[] };
  p.on('framenavigated',(f)=>{ if(f===p.mainFrame())st.nav++; });
  p.on('pageerror',(e)=>st.errs.push(String(e.message).slice(0,80)));
  return { ctx, p, st };
};
/* 読み込み直しが落ち着くまで待つ（開き直しの途中で evaluate すると止まるので、時間で待ってから見る）。 */
const calm=(p,ms)=>p.waitForTimeout(ms);

console.log('=== A 1回だけ落ちる → 自分で読み込み直して直る ===');
{
  const { ctx, p, st }=await open(false);
  failLeft=1; hits=0;
  await p.goto(URL); await calm(p,3500);
  const s=await state(p);
  console.log('   '+JSON.stringify({ nav:st.nav, hits, has:s.has, miss:s.part&&s.part.miss, v:s.v, flag:s.flag }));
  ok(st.nav===2,'★★★開いたのは2回（自分で1回だけ読み込み直した）');
  ok(hits===3,'★★落ちた部品を取りに行ったのは3回（落ちた回・取り直し・読み込み直し）');
  ok(s.has==='object'&&s.part&&s.part.miss.length===0&&s.bar==='','★★★読み込み直したあとは部品がそろい、帯も出ない');
  ok(s.flag==='','★★読み込み直した印は消える（次に落ちたときも1回試せる）');
  const e0=st.errs.length;
  await p.evaluate(()=>{ switchTab('F'); }); await calm(p,600);
  ok(st.errs.slice(e0).filter((x)=>/PJ_SHOPCSV/.test(x)).length===0,'★★★仕入れタブを開いても「PJ_SHOPCSV が無い」にならない');
  await ctx.close();
}

console.log('=== B ずっと落ちる → 読み込み直しは1回だけ・赤い帯で知らせる ===');
{
  const { ctx, p, st }=await open(false);
  failLeft=999; hits=0;
  await p.goto(URL); await calm(p,6500);
  const s=await state(p);
  console.log('   '+JSON.stringify({ nav:st.nav, hits, bar:s.bar.slice(0,60), flag:s.flag, v:s.v }));
  ok(st.nav===2&&hits===3,'★★★開いたのは2回で止まる（読み込み直しを繰り返さない）');
  ok(/アプリの部品を読み込めませんでした/.test(s.bar)&&/shopcsv\.js/.test(s.bar),'★★★赤い帯で、読めなかった部品の名前を出す');
  ok(s.v!=='(本体が止まった)','★本体は動いている（ほかのタブは使える）');
  failLeft=0;
  await p.click('#partMissGo'); await calm(p,3000);
  const t=await state(p);
  ok(t.has==='object'&&t.bar===''&&t.flag==='','★★★通信が戻ってから「読み込み直す」を押すと直る（帯も消える）');
  await ctx.close();
}

console.log('=== C サービスワーカーあり（本番と同じ）：入ったあとに1回だけ落ちる ===');
{
  const { ctx, p, st }=await open(true);
  failLeft=0; hits=0;
  await p.goto(URL);
  await p.evaluate(()=>navigator.serviceWorker?navigator.serviceWorker.ready.then(()=>1):0).catch(()=>0);
  await calm(p,2500);
  const ctl=await p.evaluate(()=>!!(navigator.serviceWorker&&navigator.serviceWorker.controller)).catch(()=>false);
  failLeft=1; const n0=st.nav;
  await p.reload(); await calm(p,4000);
  const s=await state(p);
  console.log('   '+JSON.stringify({ sw:ctl, nav:st.nav-n0, has:s.has, miss:s.part&&s.part.miss, flag:s.flag }));
  ok(ctl,'サービスワーカーが入っている');
  ok(s.has==='object'&&s.part&&s.part.miss.length===0&&s.bar===''&&s.flag==='','★★★最後は部品がそろう（帯なし・印なし）');
  ok(st.nav-n0<=2,'★読み込み直しは多くても1回');
  await ctx.close();
}
await browser.close();
await new Promise((r)=>srv.close(r));
await T.done();
})().catch(async(e)=>{ console.log('止まりました：'+e.message); try{ srv.close(); }catch(x){} process.exit(1); });
