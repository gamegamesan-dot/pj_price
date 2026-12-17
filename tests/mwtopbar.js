/* 画面：在庫CSVの帯を「そのタブのいちばん下」に移す（6.163・【R】）
   自動の取り込み（【P】）になってほぼ押さないので、タブの上から下へ移した。
   ・そのタブの中身の**いちばん下**に出る
     8.237（カジの依頼）：出すのは **MW を扱うタブ（eBay → 無在庫・仕入れ）だけ**。ほかのタブでは、手を入れる必要が
     あるとき（催促・自動が止まっている／オフ／取得先なし・取り込みの知らせ）だけ出す。しまうときも帯そのものは残す
   ・ファイル選択（csvMwFile）は**畳まれるタブの中に入れない**（v210）
     display:none の親の中にあると iPhone でファイルを選べない
   ・帯の文は⚙と同じ（最後に確かめた時刻・次に確かめる時刻） */
const { harness } = require('./lib');
const T = harness('画面：在庫CSVの帯をいちばん下へ（6.163）');
const ok = T.ok;
(async()=>{
const p=await T.open();

const CSV={ on:true, stop:false, url_set:true, every_h:1, body_h:3,
  checked_at:'2026-11-09T04:08:00Z', checked_jst:'2026-11-09 13:08',
  body_at:'2026-11-09T04:08:00Z',
  next_at:'2026-11-09T05:08:00Z', next_jst:'2026-11-09 14:08', auto_off:'' };
const LAST={ at:'2026-11-09T01:35:00Z', at_jst:'2026-11-09 10:35',
  rows_in:12062, added:3, changed:12, gone:5, src:'hand' };
const setup=async(o)=>await p.evaluate((o)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u);
    const res=(x)=>new Response(JSON.stringify(x),{status:200});
    if(/\/whoami/.test(url))return res({ok:true,role:'admin',staff_key_set:true});
    if(/\/mw\/list/.test(url))
      return res({ ok:true, n:0, rows:[], alive:3, picked:0, stale_h:24,
        mkt:{}, limit:1, last:o.last, csv:o.csv });
    if(/\/mw\/csv/.test(url))
      return res(Object.assign({ ok:true, rows:[], n:0, limit:50, full:true,
        fail:0, fail_stop:3, ua:'pj-sync（…）' },o.csv||{}));
    if(/\/mw\/(amz|buy|nt|auto)/.test(url))
      return res({ ok:true, n:0, rows:[], seen:0, priced:0, left:0, fee:{} });
    if(/\/settings/.test(url))return res({ok:true,at:'',settings:{}});
    return real(u,i);
  };
  syncRole='admin'; roleApply();
},o||{});

console.log('=== 置き場所：タブの外・中身のいちばん下 ===');
await setup({ last:LAST, csv:CSV });
let pos=await p.evaluate(()=>{
  const bar=$('mwTopWrap'), file=$('csvMwFile');
  /* 畳まれるタブの箱（#tabCsv など）の中に入っていないこと。 */
  const panes=['tabEb','tabCsv','tabSync','tabBuy','tabCfg','tabDrop'];
  let inPane='';
  panes.forEach(function(id){
    const el=$(id);
    if(el&&el.contains(bar))inPane=id;
  });
  /* 中身（footer）より前で、タブの箱より後ろにあること。 */
  const foot=document.querySelector('footer');
  const after=!!(foot&&(bar.compareDocumentPosition(foot)&4));
  let afterPanes=true;
  panes.forEach(function(id){
    const el=$(id);
    if(el&&!(el.compareDocumentPosition(bar)&4))afterPanes=false;
  });
  return { inPane:inPane, before_footer:after, after_panes:afterPanes,
    file_in_bar:bar.contains(file),
    tabs_before:!!(document.querySelector('.tabs')
      &&(document.querySelector('.tabs').compareDocumentPosition(bar)&4)) };
});
console.log('   '+JSON.stringify(pos));
ok(pos.inPane==='','★★★畳まれるタブの箱の中に入っていない（v210 の再発防止）');
ok(pos.file_in_bar===true,
   '★★★ファイル選択は帯の中（＝タブの外）にある＝iPhone でも開ける');
ok(pos.after_panes===true,'★★★タブの中身より**後ろ**にある（いちばん下）');
ok(pos.before_footer===true,'★★footer より前にある');
ok(pos.tabs_before===true,'★★★タブの切り替えより後ろ（もう上には無い）');
/* 8.237 帯は MW を扱うタブ（仕入れ・eBay → 無在庫）だけに出す。ほかのタブではしまう。
   しまっても帯そのものは残す（ファイル選択の親に display:none を作らない＝iPhone でも開ける）。 */
const look=()=>p.evaluate(()=>{
  const out={};
  ['D','E','F','A','G','W','P'].forEach(function(t){
    try{ switchTab(t); }catch(e){}
    let fileOk=true, el=$('csvMwFile').parentElement;
    while(el){ if(getComputedStyle(el).display==='none')fileOk=false; el=el.parentElement; }
    out[t]={ wrap:getComputedStyle($('mwTopWrap')).display!=='none',
      btn:getComputedStyle($('mwTopImport')).display!=='none',
      note:getComputedStyle($('mwTopNote')).display!=='none',
      fileOk:fileOk, h:Math.round($('mwTopWrap').getBoundingClientRect().height) };
  });
  return out;
});
let vis=await look();
console.log('   '+JSON.stringify(vis));
ok(vis.F.btn&&vis.F.note&&vis.W.btn&&vis.W.note,
   '★★★MW を扱うタブ（仕入れ・eBay → 無在庫）では帯が出る');
ok(['D','E','A','G','P'].every((k)=>vis[k].btn===false&&vis[k].note===false&&vis[k].h<=2),
   '★★★ほかのタブではしまう（8.237・ボタンも文も出さない・高さも取らない）');
ok(Object.keys(vis).every((k)=>vis[k].wrap&&vis[k].fileOk),
   '★★★しまっても帯そのものは残る＝ファイル選択の親は隠れない（iPhone でも開ける）');

console.log('=== 手を入れる必要があるときは、どのタブでも出す（8.237）===');
{
  const NOW=Date.now(), iso=(ms)=>new Date(ms).toISOString();
  const state=async(last,csv)=>{ await p.evaluate((o)=>{ mwLast=null; mwStaleLast=o.last; mwStaleAt=(o.last&&o.last.at)||''; mwCsvState=o.csv; MW_STALE_H=6; mwStaleRender(); },{ last, csv }); return await look(); };
  const all=(v)=>['D','E','F','A','G','W','P'].every((k)=>v[k].btn===true);
  const off=(v)=>['D','E','A','G','P'].every((k)=>v[k].btn===false)&&v.F.btn&&v.W.btn;
  const oldLast={ at:iso(NOW-11*3600000), rows_in:12417, src:'auto' };
  const live=Object.assign({},CSV,{ checked_at:iso(NOW-30*60000), checked_jst:'10:16', next_jst:'11:16' });
  /* 最後の取り込みは11時間前だが、30分前に確かめている＝自動は動いている → 催促なし・ほかのタブではしまう。 */
  let v=await state(oldLast,live);
  const st1=await p.evaluate(()=>({ top:$('mwTopStale').style.display, sync:$('syncMwStale').style.display, note:$('mwTopNote').textContent }));
  ok(st1.top==='none'&&st1.sync==='none','★★★最後の取り込みが古くても、自動の確かめが動いていれば催促しない（MW 側が変わっていないだけ）');
  ok(off(v)&&!/時間前/.test(st1.note),'★★★そのときは、ほかのタブでは帯をしまう（赤い「◯時間前」も出さない）');
  /* 確かめが止まっている（最後に確かめたのが5時間前）→ 催促を出し、どのタブでも帯を出す。 */
  v=await state(oldLast,Object.assign({},live,{ checked_at:iso(NOW-5*3600000) }));
  const st2=await p.evaluate(()=>({ top:$('mwTopStale').style.display, txt:$('mwTopStale').textContent, sync:$('syncMwStale').style.display }));
  ok(st2.top===''&&st2.sync===''&&/MW の在庫CSVを取り込んでください/.test(st2.txt)&&/11時間前/.test(st2.txt),'★★★確かめが止まっていて古いときは、今までどおり催促する');
  ok(/このタブのいちばん下の「MWの在庫CSVを取り込む」/.test(st2.txt)&&/「いますぐ確かめる」/.test(st2.txt)&&!/画面の上の/.test(st2.txt),'★★案内は今の置き場所（タブのいちばん下・⚙）で書く（「画面の上の」は使わない）');
  ok(all(v),'★★★催促が出ているときは、どのタブでも帯を出す');
  /* 自動がオフ・止めた・続けて失敗して止まった・取得先なし → どのタブでも出す（古くなくても）。 */
  const fresh={ at:iso(NOW-3600000), rows_in:12417, src:'auto' };
  ok(all(await state(fresh,Object.assign({},live,{ on:false }))),'★★自動がオフなら、どのタブでも帯を出す');
  ok(all(await state(fresh,Object.assign({},live,{ stop:true }))),'★★「すぐ止める」が入っていても出す');
  ok(all(await state(fresh,Object.assign({},live,{ auto_off:'2026-12-17 404' }))),'★★★続けて失敗して止まっていたら出す');
  ok(all(await state(fresh,Object.assign({},live,{ url_set:false }))),'★★取得先が未設定でも出す');
  /* 取り込みの知らせ（帯の中）が出たら出す・消えたらしまう。 */
  await state(fresh,live);
  const m=await p.evaluate(async()=>{ switchTab('D'); const a=getComputedStyle($('mwTopImport')).display!=='none';
    $('mwTopMsg').textContent='取り込みました：12,417行'; $('mwTopMsg').style.display='';
    await new Promise((r)=>setTimeout(r,60));
    const b=getComputedStyle($('mwTopImport')).display!=='none';
    $('mwTopMsg').textContent=''; $('mwTopMsg').style.display='none';
    await new Promise((r)=>setTimeout(r,60));
    return { a, b, c:getComputedStyle($('mwTopImport')).display!=='none' }; });
  ok(m.a===false&&m.b===true&&m.c===false,'★★取り込みの知らせが帯に出たら帯を出し、消えたらしまう');
  /* 自動の確かめが動いているかの判定そのもの。 */
  const al=await p.evaluate((o)=>({ ok:mwCsvAlive(o.live), old:mwCsvAlive(Object.assign({},o.live,{ checked_at:new Date(Date.now()-3*3600000).toISOString() })),
    every3:mwCsvAlive(Object.assign({},o.live,{ every_h:3, checked_at:new Date(Date.now()-4*3600000).toISOString() })),
    none:mwCsvAlive(null), noAt:mwCsvAlive(Object.assign({},o.live,{ checked_at:'' })) }),{ live });
  ok(al.ok===true&&al.old===false&&al.every3===true&&al.none===false&&al.noAt===false,'★「動いている」＝最後に確かめてから「確かめる間隔＋1.5時間」以内（様子が分からないときは動いていない扱い）');
  await p.evaluate(()=>{ MW_STALE_H=24; });
}

console.log('=== 帯の文（⚙と同じ）===');
let txt=await p.evaluate(async()=>{
  switchTab('F');
  mwLast=null; mwStaleLast=null; mwStaleAt=''; mwCsvState=null;
  mwStaleLoad();
  await new Promise(function(r){ setTimeout(r,300); });
  return { note:($('mwTopNote').textContent||'').replace(/\s+/g,' '),
    wrap:($('mwTopWrap').textContent||'').replace(/\s+/g,' ') };
});
console.log('   '+txt.note);
ok(/前回の取り込み 11-09 10:35/.test(txt.note),'★前回の取り込みを出す');
ok(/手で取り込み/.test(txt.note),'★自動か手かを出す');
ok(/最後に確かめたのは 2026-11-09 13:08/.test(txt.note),
   '★★★最後に確かめた時刻を出す（変わっていなかった回も・⚙と同じ）');
ok(/次に確かめるのは 2026-11-09 14:08ごろ/.test(txt.note),
   '★★★次に確かめる時刻を出す（⚙と同じ文）');
ok(!/次に取りに行くのは/.test(txt.note),
   '★★古い言い方（次に取りに行くのは）は使わない');
ok(/pj-sync が自動で取り込みます/.test(txt.wrap),
   '★★★自動で取り込むこと・ボタンは自動が止まったとき用だと書いてある');

console.log('=== オフ・止まっているとき ===');
const note=async(csv)=>{
  await setup({ last:LAST, csv:csv });
  return await p.evaluate(async()=>{
    switchTab('F');
    mwLast=null; mwStaleLast=null; mwStaleAt=''; mwCsvState=null;
    mwStaleLoad();
    await new Promise(function(r){ setTimeout(r,300); });
    return ($('mwTopNote').textContent||'').replace(/\s+/g,' ');
  });
};
ok(/自動取り込みはオフ/.test(await note(
  Object.assign({},CSV,{ on:false }))),'★★オフならそう出す');
ok(/「すぐ止める」が入っています/.test(await note(
  Object.assign({},CSV,{ stop:true }))),'★★「すぐ止める」も出す');
ok(/自動取り込みは止まっています/.test(await note(
  Object.assign({},CSV,{ auto_off:'2026-11-09 404' }))),
  '★★★続けて失敗して止まっていたら出す');
ok(/取得先の URL が未設定/.test(await note(
  Object.assign({},CSV,{ url_set:false }))),'★★URL 未設定も出す');

console.log('=== ⚙を見ると帯も新しくなる ===');
await setup({ last:LAST, csv:Object.assign({},CSV,
  { checked_jst:'2026-11-09 13:08', next_jst:'2026-11-09 14:08' }) });
let sync=await p.evaluate(async()=>{
  switchTab('F');
  mwCsvState=null; mwLast=null; mwStaleLast=null;
  mwStaleAt='2026-11-09T01:35:00Z';
  mwStaleRender();
  const before=($('mwTopNote').textContent||'').replace(/\s+/g,' ');
  /* ⚙の「最近の取得を見る」を押すと、同じ値で帯も出し直す。 */
  switchTab('G');
  Array.prototype.forEach.call(document.querySelectorAll('#tabCfg details'),
    function(d){ d.open=true; });
  mwCsvRunsShow();
  await new Promise(function(r){ setTimeout(r,350); });
  return { before:before,
    after:($('mwTopNote').textContent||'').replace(/\s+/g,' '),
    cfg:($('mwCsvNote').textContent||'').replace(/\s+/g,' ') };
});
console.log('   前：'+sync.before);
console.log('   後：'+sync.after);
ok(!/最後に確かめたのは/.test(sync.before),'★はじめは確かめた時刻が無い');
ok(/最後に確かめたのは 2026-11-09 13:08/.test(sync.after),
   '★★★⚙を見ると帯も新しくなる（⚙と食い違わない）');
ok(/最後に確かめたのは 2026-11-09 13:08/.test(sync.cfg)
   &&/次に確かめるのは 2026-11-09 14:08/.test(sync.cfg),
   '★★★⚙と帯がまったく同じ時刻を出す');

console.log('=== 仕入れタブの中のボタンも残っている ===');
let both=await p.evaluate(()=>{
  switchTab('D');
  return { top:!!$('mwTopImport'), inTab:!!$('csvMwImport'),
    file:!!$('csvMwFile') };
});
ok(both.top&&both.inTab&&both.file,
   '★★手で取り込む道は2つとも残してある（自動が止まったとき用）');

await T.done();
})();
