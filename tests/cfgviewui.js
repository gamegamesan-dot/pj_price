/* ⚙設定を「ふだん使う」と「固定の設定」に分ける（8.124・カジの依頼）
   ・上に [ふだん使う][固定の設定][すべて] の切り替え。既定は「ふだん使う」。端末ごとに覚える
   ・欄は動かさない（出す・隠すだけ）。**欄の id・値・保存の名前は変わらない**
   ・会員まわりは「会員（Omakase Search）」の帯に分けた。発送待ちの決まりは自分のまとまりへ（固定）
   ・欄ごとに「ふだんへ出す／固定へ戻す」の印（ピン）。端末ごとに覚える
   ・「これから控える」＝変えた日を控えて、入れ替えの提案を出す（**自動では動かさない**）
   ・検索は今までどおり。固定の欄も見つかり、その場所が開く
   ・要対応（キーが空 など）のまとまりは、「ふだん使う」でも隠さない */
const { harness } = require('./lib');
const T = harness('画面：⚙を「ふだん使う／固定の設定」に分ける（8.124）');
const ok = T.ok;
(async()=>{
/* ここだけは試験の土台の既定（すべて）を使わず、アプリの既定（ふだん使う）で開く。 */
const p=await T.open({ cfgView:false });
await p.waitForTimeout(300);
await p.evaluate(()=>{ switchTab('G'); });
const VIS=`(id)=>{ const el=document.getElementById(id); return !!el&&!!(el.offsetWidth||el.offsetHeight); }`;
const openAll=async()=>{ await p.evaluate(()=>{
  [].forEach.call(document.querySelectorAll('#tabCfg details:not(.exp)'),(d)=>{
    if(!d.open){ d.setAttribute('data-cfgauto','1'); d.open=true; } }); }); await p.waitForTimeout(120); };
const state=async()=>await p.evaluate((VIS)=>{
  const vis=eval(VIS), pane=$('tabCfg');
  const us=[...pane.querySelectorAll('[data-cfgu]')];
  const v=(el)=>!!(el.offsetWidth||el.offsetHeight);
  return { view:pane.getAttribute('data-cfgview'), n:us.length, a:us.filter((u)=>u.__a).length,
    off:us.filter((u)=>u.classList.contains('cfgvoff')).length,
    aOff:us.filter((u)=>u.__a&&u.classList.contains('cfgvoff')).length,
    bOff:us.filter((u)=>!u.__a&&u.classList.contains('cfgvoff')).length,
    pressed:[...document.querySelectorAll('#cfgViewBar [data-cfgview]')].filter((b)=>b.getAttribute('aria-pressed')==='true').map((b)=>b.getAttribute('data-cfgview')).join(),
    note:$('cfgViewNote').textContent,
    bands:[...pane.querySelectorAll('.cfgband')].filter(v).map((b)=>b.getAttribute('data-toc')),
    toc:[...document.querySelectorAll('#cfgToc button')].map((b)=>b.textContent),
    A:['amzKishu','amzStockMin','amzShipMax','memLinkCust','memLinkBtn','subAutoOn','subLimWLight','autoRkDrop','syncPxMax','memOn','mwCsvAuto','gdIdxWeek'].map((id)=>id+':'+(vis(id)?1:0)).join(' '),
    B:['fx','fee','duty','baseProfit','csvShipProfile','shipKinds','shipWayUs','shipEmsUsd','syncLimit','memRefRate','csvPerPage'].map((id)=>id+':'+(vis(id)?1:0)).join(' '),
    ls:localStorage.getItem('pj:cfgview:v1'), grp:localStorage.getItem('pj:cfggrp:v1') };
},VIS);

console.log('=== 既定は「ふだん使う」 ===');
let s=await state();
console.log('   '+JSON.stringify({ view:s.view, n:s.n, a:s.a, note:s.note, bands:s.bands }));
ok(s.view==='a'&&s.pressed==='a','★★開いたときは「ふだん使う」（押してある印もそこ）');
ok(await p.evaluate(()=>[...document.querySelectorAll('#cfgViewBar [data-cfgview]')].map((b)=>b.textContent).join('|'))
   ==='ふだん使う|固定の設定|すべて','★切り替えは「ふだん使う／固定の設定／すべて」の3つ');
ok(s.a>=50&&s.a<=70&&s.n-s.a>=250,'★ふだん使う欄は50〜70、固定の設定は250以上（'+s.a+'／'+(s.n-s.a)+'）');
ok(s.note==='ふだん使う '+s.a+'・固定の設定 '+(s.n-s.a),'★数を出す（'+s.note+'）');
ok(!/:0/.test(s.A),'★★ふだん使う欄が出ている（機種・在庫・送料の上限・手でつなぐ・配信の入切・週の上限 など）');
ok(!/:1/.test(s.B),'★★固定の設定の欄は出ていない（為替・手数料・ポリシー名・内容品の表・紹介のお礼の率 など）');
ok(s.grp===null,'★★自動で開いたまとまりは、開閉の控え（pj:cfggrp:v1）に残さない');
ok(s.bands[0]==='会員'&&s.bands.indexOf('1. 値付け')<0&&s.toc.join()===s.bands.join(),
   '★ふだん使う欄の無い帯（1. 値付け）は出さない。目次も同じ並び');
/* 要対応（キーが空）の接続設定は、ふだんの表示でも隠さない。 */
let v=await p.evaluate((VIS)=>{ const vis=eval(VIS); const d=$('cfgConnBox');
  return { box:!!(d.offsetWidth||d.offsetHeight), open:d.open, bad:/cfggbad/.test(d.querySelector('summary').className),
           api:vis('syncApi'), key:vis('syncKey') }; },VIS);
ok(v.box&&v.open&&v.bad&&v.api&&v.key,'★★要対応（キーが空）の接続設定は、ふだんの表示でも中の欄ごと出す');

console.log('\n=== 欄の id と値は変わらない ===');
const ids=async()=>await p.evaluate(()=>[...document.querySelectorAll('#tabCfg input,#tabCfg select,#tabCfg textarea')]
  .map((x)=>x.id+'='+(x.type==='checkbox'?x.checked:x.value)).join('\n'));
const idsA=await ids();
await p.evaluate(()=>{ cfgViewSet('b'); });
const idsB=await ids();
await p.evaluate(()=>{ cfgViewSet('all'); });
const idsAll=await ids();
ok(idsA===idsB&&idsB===idsAll&&idsA.split('\n').length>=280,'★★★表示を切り替えても、欄の id と値はそのまま（'+idsA.split('\n').length+' 欄）');
v=await p.evaluate(()=>{
  const dup={}; [...document.querySelectorAll('#tabCfg [id]')].forEach((x)=>{ dup[x.id]=(dup[x.id]||0)+1; });
  const need=['mwKishu','mwStockMin','mwShipMax','csvMwLoad','csvMwMkt','mwPicIn','mwPicTake','csvOsAll','csvOsOnly',
    'shipKinds','shipWayUs','shipWayOther','shipEmsG','shipEmsCm','shipSvcEco','shipSvcStd','shipEmsUsd',
    'memLinkCust','memLinkDc','memLinkRef','memRefRate','memRefMonths','subMonSame','subLimWLight','subLimWStandard','subLimWPremium'];
  return { dup:Object.keys(dup).filter((k)=>dup[k]>1), miss:need.filter((id)=>!document.getElementById(id)) };
});
ok(v.dup.length===0&&v.miss.length===0,'★★★同じ id が2つ無い・予定の作業が触る id が残っている（'+JSON.stringify(v)+'）');
/* 8.187 MW 無在庫の設定（mwKishu など）は eBay タブ → 無在庫へ移したので、⚙のふだんの欄の見本は刈取の欄（amzKishu など）で見る。 */
/* 固定の欄の値を変えて保存 → 切り替えても、開き直しても残る（保存の鍵は今までどおり pj:csvcfg:v1）。 */
await openAll();
await p.fill('#syncLimit','2500'); await p.dispatchEvent('#syncLimit','change');
await p.fill('#shipEmsUsd','40'); await p.dispatchEvent('#shipEmsUsd','change');
await p.waitForTimeout(200);
v=await p.evaluate(()=>{ const o=JSON.parse(localStorage.getItem('pj:csvcfg:v1')||'{}');
  cfgViewSet('a'); cfgViewSet('b'); cfgViewSet('a');
  const o2=JSON.parse(localStorage.getItem('pj:csvcfg:v1')||'{}');
  return { lim:o.syncLimit, usd:o.shipEmsUsd, same:JSON.stringify(o)===JSON.stringify(o2), now:$('syncLimit').value+'/'+$('shipEmsUsd').value }; });
ok(String(v.lim)==='2500'&&String(v.usd)==='40'&&v.same&&v.now==='2500/40','★★固定の欄を変えた値は、今までと同じ鍵で保存され、切り替えても消えない');

console.log('\n=== 固定の設定・すべて ===');
await p.click('#cfgViewBar [data-cfgview="b"]'); await p.waitForTimeout(120); await openAll();
s=await state();
console.log('   '+JSON.stringify({ view:s.view, bands:s.bands, off:s.off }));
ok(s.view==='b'&&s.pressed==='b'&&s.ls==='b','★★「固定の設定」を押すと切り替わり、端末に覚える');
ok(!/:1/.test(s.A)&&!/:0/.test(s.B),'★★固定の設定の欄だけが出る（ふだん使う欄は出ない）');
ok(s.aOff===s.a&&s.bOff===0,'★隠れているのは、ふだん使う欄だけ');
ok(s.bands.indexOf('1. 値付け')>=0&&s.bands.indexOf('5. ほぼ触らない')>=0,'★固定の設定には「1. 値付け」も出る');
v=await p.evaluate(()=>{ const d=$('cfgShipBox');
  return { g:d.getAttribute('data-cfgg'), in:['shipKinds','shipWayUs','shipWayOther','shipEmsG','shipEmsCm','shipSvcEco','shipSvcStd','shipEmsUsd'].every((id)=>d.contains($(id))),
    sync:!!$('cfgSyncBox').querySelector('[id^="ship"]'), sum:d.querySelector('summary').textContent, a:[...d.querySelectorAll('[data-cfgu]')].filter((u)=>u.__a).length }; });
ok(v.g==='ship'&&v.in&&!v.sync&&/発送待ちの決まり/.test(v.sum)&&v.a===0,
   '★★発送待ちの決まり（内容品の表・送り方）は自分のまとまりに入り、ぜんぶ固定の設定');
v=await p.evaluate(()=>{ const q=(k)=>document.querySelector('#tabCfg details[data-cfgg="'+k+'"]');
  return { band:$('cfgBandmem').getAttribute('data-toc'), keys:['mem','memsend','memrule'].map((k)=>!!q(k)).join(),
    mem:q('mem').contains($('memLinkCust'))&&q('mem').contains($('memOn')), send:q('memsend').contains($('subAutoOn'))&&q('memsend').contains($('subLimWLight')),
    amz:!q('amz').contains($('memLinkCust'))&&!q('amz').contains($('subAutoOn'))&&q('amz').contains($('mwAmzFeeGame')) }; });
ok(v.band==='会員'&&v.keys==='true,true,true'&&v.mem&&v.send&&v.amz,
   '★★会員まわりは「会員（Omakase Search）」の帯（会員とロール／配信／決まり）。Amazon刈取には残っていない');
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
s=await state();
ok(s.view==='b'&&s.pressed==='b','★★開き直しても「固定の設定」のまま');
await p.click('#cfgViewBar [data-cfgview="all"]'); await p.waitForTimeout(120); await openAll();
s=await state();
ok(s.view==='all'&&s.off===0&&!/:0/.test(s.A)&&!/:0/.test(s.B)&&s.bands.length===6,'★★「すべて」は今までどおり全部の欄（帯は会員＋5つ）');

console.log('\n=== 出し入れ（ピン）===');
v=await p.evaluate(()=>({ n:document.querySelectorAll('#tabCfg .cfgpin[data-cfgpin]').length, pin:localStorage.getItem('pj:cfgpin:v1') }));
ok(v.n===0&&v.pin===null,'★ふだんは印（ピン）を出さない');
await p.click('#cfgPinEdit'); await p.waitForTimeout(150);
v=await p.evaluate(()=>{ const bs=[...document.querySelectorAll('#tabCfg .cfgpin[data-cfgpin]')];
  const of=(k)=>bs.filter((b)=>b.getAttribute('data-cfgpin')===k).map((b)=>b.textContent).join();
  return { n:bs.length, units:document.querySelectorAll('#tabCfg [data-cfgu]').length, fx:of('fx'), kishu:of('amzKishu'),
           on:$('cfgPinEdit').getAttribute('aria-pressed') }; });
console.log('   '+JSON.stringify(v));
ok(v.on==='true'&&v.n===v.units,'★★「出し入れする」を押すと、欄ごとに印が出る（'+v.n+'）');
ok(v.fx==='ふだんへ出す'&&v.kishu==='固定へ戻す','★★固定の欄は「ふだんへ出す」、ふだんの欄は「固定へ戻す」');
await p.click('#tabCfg .cfgpin[data-cfgpin="fx"]'); await p.waitForTimeout(120);
await p.click('#tabCfg .cfgpin[data-cfgpin="amzKishu"]'); await p.waitForTimeout(120);
v=await p.evaluate(()=>({ pin:localStorage.getItem('pj:cfgpin:v1'), fxVal:$('fx').value,
  fx:document.querySelector('#tabCfg .cfgpin[data-cfgpin="fx"]').textContent, cfg:Object.keys(JSON.parse(localStorage.getItem('pj:csvcfg:v1')||'{}')).filter((k)=>/cfgpin|cfgview/.test(k)).length }));
console.log('   控え: '+v.pin);
ok(v.pin==='{"fx":"a","amzKishu":"b"}'&&v.fx==='固定へ戻す','★★押すと入れ替わり、この端末に控える（pj:cfgpin:v1）');
ok(v.cfg===0,'★設定の保存（pj-sync に送るもの）には混ぜない');
await p.click('#cfgPinEdit'); await p.waitForTimeout(100);
await p.click('#cfgViewBar [data-cfgview="a"]'); await p.waitForTimeout(150);
v=await p.evaluate((VIS)=>{ const vis=eval(VIS); return { fx:vis('fx'), kishu:vis('amzKishu'), fee:vis('fee'), n:document.querySelectorAll('#tabCfg .cfgpin[data-cfgpin]').length }; },VIS);
ok(v.fx&&!v.kishu&&!v.fee&&v.n===0,'★★★ふだん使うに、出した欄（為替）が出て、戻した欄（機種）は出ない');
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
v=await p.evaluate((VIS)=>{ const vis=eval(VIS); return { view:$('tabCfg').getAttribute('data-cfgview'), fx:vis('fx'), kishu:vis('amzKishu') }; },VIS);
ok(v.view==='a'&&v.fx&&!v.kishu,'★★開き直しても、出し入れはそのまま');
/* もとに戻すと、控えからも消える（最初の仕分けと同じなら控えない）。 */
v=await p.evaluate(()=>{ cfgPinPut('fx','b'); cfgPinPut('amzKishu','a'); return localStorage.getItem('pj:cfgpin:v1'); });
ok(v==='{}','★もとの場所に戻すと、控えも消える');

console.log('\n=== これから控える（変えた日）と、入れ替えの提案 ===');
await p.evaluate(()=>{ cfgViewSet('all'); });
await openAll();
await p.fill('#fee','13.5'); await p.dispatchEvent('#fee','change');
await p.click('#memListBtn'); await p.waitForTimeout(150);
v=await p.evaluate(()=>{ const t=JSON.parse(localStorage.getItem('pj:cfgtouch:v1')||'{}');
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const u=(id)=>$(id).closest('[data-cfgu]').getAttribute('data-cfgu');
  return { since:t.since, today:today, fee:(t.by||{})[u('fee')], btn:(t.by||{})[u('memListBtn')], keys:Object.keys(t.by||{}).length,
           s:JSON.stringify(t) }; });
console.log('   '+v.s.slice(0,200));
ok(v.since===v.today,'★控えはじめた日を覚える');
ok(v.fee&&v.fee.n>=1&&v.fee.d.join()===v.today,'★★欄を変えると、その日を控える（値は控えない）');
ok(v.btn&&v.btn.n>=1,'★ボタンを押した日も控える');
ok(!/13\.5/.test(v.s),'★★控えるのは欄の名前と日付だけ（入れた値は入らない）');
/* 30日のうち2日 変えた固定の欄 → 「ふだんへ出す」の提案。自動では動かさない。 */
const dayOf=(n)=>new Date(Date.now()+9*3600000-n*86400000).toISOString().slice(0,10);
await p.evaluate((d)=>{
  localStorage.setItem('pj:cfgtouch:v1',JSON.stringify({ since:d.since, no:{},
    by:{ fee:{ n:3, d:[d.d10,d.d2] }, duty:{ n:1, d:[d.d1] }, baseProfit:{ n:2, d:[d.d50,d.d40] },
         amzKishu:{ n:4, d:[d.d3] } } }));
  localStorage.setItem('pj:cfgview:v1','a');
},{ since:dayOf(20), d10:dayOf(10), d2:dayOf(2), d1:dayOf(1), d50:dayOf(50), d40:dayOf(40), d3:dayOf(3) });
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
const sug=async()=>await p.evaluate((VIS)=>{ const vis=eval(VIS);
  return { rows:[...document.querySelectorAll('#cfgTouchBox > div')].map((x)=>x.textContent.replace(/\s+/g,' ').trim()),
           go:[...document.querySelectorAll('#cfgTouchBox [data-cfgsug]')].map((b)=>b.getAttribute('data-cfgsug')+'>'+b.getAttribute('data-to')),
           fee:vis('fee'), pin:localStorage.getItem('pj:cfgpin:v1') }; },VIS);
v=await sug();
console.log('   '+JSON.stringify(v));
ok(v.go.join()==='fee>a'&&/30日で2日 変えています/.test(v.rows[0]||''),'★★30日のうち2日 変えた固定の欄だけ、「ふだんへ出す」の提案が出る（1日だけ・古い日は出ない）');
ok(!v.fee&&(v.pin===null||v.pin==='{}'),'★★★提案が出ても、押すまでは動かさない（自動では入れ替えない）');
await p.click('#cfgTouchBox [data-cfgsug="fee"]'); await p.waitForTimeout(150);
v=await sug();
ok(v.fee&&v.pin==='{"fee":"a"}'&&v.go.length===0,'★★提案の「ふだんへ出す」を押すと入れ替わり、提案は消える');
/* 「出さない」を押した欄は、しばらく提案しない。 */
await p.evaluate((d)=>{ cfgPinPut('fee','b');
  const t=JSON.parse(localStorage.getItem('pj:cfgtouch:v1')); t.by.duty={ n:2, d:[d.d5,d.d1] };
  localStorage.setItem('pj:cfgtouch:v1',JSON.stringify(t)); },{ d5:dayOf(5), d1:dayOf(1) });
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
v=await sug();
ok(v.go.slice().sort().join()==='duty>a,fee>a','★提案は欄ごとに出る（2つ）');
await p.click('#cfgTouchBox [data-cfgsugno="fee"]'); await p.waitForTimeout(120);
v=await sug();
ok(v.go.join()==='duty>a'&&!v.fee,'★★「出さない」を押した欄は提案から消える（欄は動かない）');
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
v=await sug();
ok(v.go.join()==='duty>a','★開き直しても「出さない」は覚えている');
/* 90日 使っていない「ふだん使う」の欄 → 「固定へ戻す」の提案（一度に3つまで）。 */
await p.evaluate((d)=>{
  localStorage.setItem('pj:cfgtouch:v1',JSON.stringify({ since:d.since, no:{}, by:{ amzKishu:{ n:4, d:[d.d3] } } }));
},{ since:dayOf(120), d3:dayOf(3) });
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
v=await sug();
console.log('   '+JSON.stringify(v.rows.slice(0,3)));
ok(v.go.length===3&&v.go.every((x)=>/>b$/.test(x))&&v.go.indexOf('amzKishu>b')<0&&/90日 使っていません/.test(v.rows[0]),
   '★★90日 使っていない「ふだん使う」の欄は「固定へ戻す」を提案（3つまで・最近使った欄は出ない）');
v=await p.evaluate((VIS)=>{ const vis=eval(VIS); const k=document.querySelector('#cfgTouchBox [data-cfgsug]').getAttribute('data-cfgsug');
  const u=document.querySelector('#tabCfg [data-cfgu="'+k+'"]'); return { k:k, vis:!!(u.offsetWidth||u.offsetHeight), a:u.__a }; },VIS);
ok(v.vis&&v.a,'★★提案が出ているだけでは、その欄は「ふだん使う」のまま');
await p.evaluate(()=>{ cfgViewSet('b'); });
v=await sug();
ok(v.rows.length===0,'★提案は「ふだん使う」の表示のときだけ出す');

console.log('\n=== 検索は今までどおり（固定の欄も見つかり、その場所が開く）===');
await p.evaluate(()=>{ localStorage.removeItem('pj:cfgpin:v1'); localStorage.removeItem('pj:cfgtouch:v1'); localStorage.removeItem('pj:cfggrp:v1'); localStorage.setItem('pj:cfgview:v1','a'); });
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
v=await p.evaluate((VIS)=>{ const vis=eval(VIS);
  const before={ kinds:vis('shipKinds'), open:$('cfgShipBox').open, box:!!$('cfgShipBox').offsetWidth };
  $('cfgFind').value='内容品の表'; cfgFindGo();
  const hit={ kinds:vis('shipKinds'), open:$('cfgShipBox').open, view:$('tabCfg').getAttribute('data-cfgview'), note:$('cfgViewNote').textContent,
              pressed:document.querySelector('#cfgViewBar [aria-pressed="true"]').getAttribute('data-cfgview'), fx:vis('fx') };
  cfgFindClr();
  const after={ kinds:vis('shipKinds'), view:$('tabCfg').getAttribute('data-cfgview'), kishu:vis('amzKishu'), ls:localStorage.getItem('pj:cfgview:v1'),
                grp:localStorage.getItem('pj:cfggrp:v1') };
  return { before, hit, after }; },VIS);
console.log('   '+JSON.stringify(v));
ok(!v.before.kinds&&!v.before.box,'★ふだんの表示では、固定の欄（内容品の表）は見えない');
ok(v.hit.kinds&&v.hit.open&&v.hit.view==='all','★★★検索すると固定の欄も見つかり、その場所が開く');
ok(!v.hit.fx&&v.hit.pressed==='a'&&/検索中/.test(v.hit.note),'★当たらない欄は今までどおり隠れる。選んだ表示（ふだん使う）は変えない');
ok(!v.after.kinds&&v.after.view==='a'&&v.after.kishu&&v.after.ls==='a','★★検索を消すと、ふだんの表示に戻る');
await p.waitForTimeout(200);
/* 検索は今までも、開いて戻したまとまりを「閉じている」と控える（もとの状態のまま）。開いたままの控えは作らない。 */
v=await p.evaluate(()=>localStorage.getItem('pj:cfggrp:v1')||'{}');
ok(!/:1/.test(v),'★検索や表示の切り替えで開いたぶんを、「開いている」と控えない（'+v+'）');
/* 固定の設定の表示から、ふだんの欄も検索で見つかる。 */
v=await p.evaluate((VIS)=>{ const vis=eval(VIS); cfgViewSet('b');
  const b=vis('memLinkCust'); $('cfgFind').value='手でつなぐ'; cfgFindGo(); const h=vis('memLinkCust'); cfgFindClr();
  return { b, h, a:vis('memLinkCust') }; },VIS);
ok(!v.b&&v.h&&!v.a,'★固定の設定の表示からも、ふだんの欄を検索で見つけられる');

console.log('\n=== キーを入れたら、接続設定はふだんの表示から消える ===');
await p.evaluate(()=>{
  localStorage.setItem('pj:csvcfg:v1',JSON.stringify({ csvTitleApi:'https://pj-title.example.workers.dev',csvTitleKey:'k',
    csvImgBase:'https://pj-img.example.workers.dev',csvImgToken:'t', syncApi:'https://pj-sync.example.workers.dev',syncKey:'k' }));
  localStorage.setItem('pj:cfgview:v1','a'); });
await p.reload(); await p.waitForTimeout(400);
await p.evaluate(()=>{ switchTab('G'); });
v=await p.evaluate((VIS)=>{ const vis=eval(VIS); const d=$('cfgConnBox');
  return { box:!!(d.offsetWidth||d.offsetHeight), api:vis('syncApi'), val:$('syncApi').value }; },VIS);
ok(!v.box&&!v.api&&/pj-sync\.example/.test(v.val),'★★要対応が無くなれば、接続設定は固定の設定だけに出る（値はそのまま）');

console.log('\n=== 作りの確認 ===');
v=await p.evaluate(()=>{ const src=document.documentElement.outerHTML;
  return { keys:['pj:cfgview:v1','pj:cfgpin:v1','pj:cfgtouch:v1'].every((k)=>src.indexOf("'"+k+"'")>=0),
    adv:!/ADV_SUB[^;]{0,4000}cfg(view|pin|touch)/i.test(src),
    names:/'pj:cfgview:v1':'[^']+','pj:cfgpin:v1':'[^']+','pj:cfgtouch:v1':'[^']+'/.test(src) }; });
ok(v.keys&&v.names,'★控えは端末の中だけ（鍵の名前の一覧にも載せる）');
await T.done();
})();
