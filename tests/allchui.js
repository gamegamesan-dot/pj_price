/* 画面：全件のチャンネル1本（8.136・段C・カジの決定）

   ・⚙「会員」→「配信」に「全件のチャンネルに1本化する」（既定 切）・全件のチャンネルID・1回に新しく出す件数（既定20）
   ・欄は⚙の控えと pj-sync に渡す一覧の両方に入れる（チェック欄は ADV_SUBCHK）
   ・プランの表（SUBPLAN.list(subCfgAll())）も⚙の値で「全件」が足される
   ・Shopify 用 CSV のタグも、入のあいだは grade-◯ を付けない（pj-sync と同じ） */
const { harness } = require('./lib');
const T = harness('画面：全件のチャンネル1本（8.136）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{ switchTab('G'); syncRole='admin'; roleApply(); });
await p.waitForTimeout(100);

console.log('=== ① ⚙の欄 ===');
{
  const t=await p.evaluate(()=>{ const g=$('subAllOn').closest('details[data-cfgg]');
    return { on:$('subAllOn').checked, ch:$('subChAll').value, n:$('subLimNAll').value, grp:g.getAttribute('data-cfgg'),
      note:$('subAllChNote').textContent,
      a:['subAllOn','subChAll','subLimNAll'].map((id)=>$(id).closest('[data-cfgu]').__a).join(),
      chk:ADV_SUBCHK.indexOf('subAllOn')>=0 }; });
  ok(t.on===false&&t.ch===''&&t.n==='20','★★★既定は 切・チャンネルID は空・1回に新しく20件');
  ok(t.grp==='memsend','★⚙「会員」→「配信」に入れる');
  ok(/全件のチャンネルだけ/.test(t.note)&&/新しく出しません/.test(t.note)&&/お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り◯点/.test(t.note)
     &&/#目玉商品-先行/.test(t.note)&&/grade-◯ を外します/.test(t.note),'★★何をするかの説明（ほかのチャンネルには出さない・上限の書き方・1点もの・grade を外す）');
  ok(t.a==='false,false,false','★ぜんぶ「固定の設定」');
  const src=await p.evaluate(()=>document.documentElement.outerHTML);
  ok((src.match(/'subChAll','subLimNAll',/g)||[]).length>=2&&t.chk,'★★★⚙の控えと pj-sync に渡す一覧の両方に入れる');
}

{
  /* 8.137 粗利の目安の下限（既定 ¥300・固定の設定・保存の一覧）。 */
  const t=await p.evaluate(()=>({ v:$('subAllGrossMin').value, a:$('subAllGrossMin').closest('[data-cfgu]').__a,
    note:$('subAllGrossNote').textContent, src:document.documentElement.outerHTML }));
  ok(t.v==='300'&&t.a===false&&/この額以上/.test(t.note)&&/粗利の大きい順/.test(t.note)&&/粗利が分からない品も新しくは出しません/.test(t.note)
     &&(t.src.match(/'subChAll','subLimNAll','subAllGrossMin',/g)||[]).length>=2,
     '★★★8.137「全件：新しく出す品の粗利の目安」（既定 ¥300・粗利の大きい順の説明・保存の一覧）');
}

{
  /* 8.139 ジャンル別のチャンネルの欄（既定は空・固定の設定・保存の一覧）と 0＝全部。 */
  const t=await p.evaluate(()=>{
    const ids=['subChAllGame','subChAllFigure','subChAllGoods','subChAllOther','subGenreMap'];
    const src=document.documentElement.outerHTML;
    $('subAllOn').checked=true; $('subChAllGame').value='1'; $('subChAllGoods').value='3'; $('subLimNAll').value='0';
    const keys=SUBPLAN.list(subCfgAll()).filter((x)=>x.on).map((x)=>x.key+':'+x.n).join();
    const tabHit=subTabHit('all_game','allch')&&subTabHit('all_goods','allch')&&!subTabHit('monitor','allch');
    const lim=subLimHtml({ plans:[{ key:'all_game', name:'ゲーム', n:9999, n_all:true, q_text:'お一人 ライト1点まで', on:true }] }).replace(/<[^>]+>/g,'');
    $('subAllOn').checked=false; $('subChAllGame').value=''; $('subChAllGoods').value=''; $('subLimNAll').value='20';
    return { empty:ids.every((id)=>$(id).value===''), a:ids.map((id)=>$(id).closest('[data-cfgu]').__a).join(),
      min:$('subLimNAll').min, note:$('subGenreNote').textContent,
      saved:(src.match(/'subChAllGame','subChAllFigure','subChAllGoods','subChAllOther','subGenreMap',/g)||[]).length, keys, tabHit, lim };
  });
  console.log('   '+JSON.stringify({ keys:t.keys, lim:t.lim }));
  ok(t.empty&&t.a==='false,false,false,false,false'&&t.saved>=2,'★★★8.139 ジャンルのチャンネルID・記号の表の欄（既定は空・固定の設定・保存の一覧）');
  ok(t.min==='0'&&/その他/.test(t.note)&&/全件のチャンネル/.test(t.note)&&/商品名の言葉/.test(t.note)&&/1点もの/.test(t.note),'★★0＝全部を入れられる・何をするかの説明');
  /* 8.151 チャンネルID が空のジャンル（フィギュア・周辺機器・その他）は #リスト-全件（all）へ。 */
  ok(t.keys==='all_game:9999,all_goods:9999,all:9999','★★★画面のプランの表もジャンル別（0＝全部）・空のジャンルは全件');
  ok(t.tabHit&&/ゲーム：新しい品は全部・お一人 ライト1点まで/.test(t.lim),'★★「全件」のタブにジャンルの行・上限の行は「新しい品は全部」');
}

console.log('=== ② プランの表・CSV のタグ ===');
{
  const t=await p.evaluate(()=>{
    const off=SUBPLAN.list(subCfgAll()).map((x)=>x.key).join();
    $('subAllOn').checked=true; $('subChAll').value='5550001'; $('subLimNAll').value='30';
    const l=SUBPLAN.list(subCfgAll());
    const a=l.filter((x)=>x.key==='all')[0]||{};
    const opt=mwSubOpt();
    $('subAllOn').checked=false;
    return { off, keys:l.map((x)=>x.key).join(), ch:a.ch, n:a.n, noGrade:opt.noGrade, noGradeOff:mwSubOpt().noGrade };
  });
  ok(t.off==='monitor,light,standard,premium'&&t.keys==='monitor,light,standard,premium,all'&&t.ch==='5550001'&&t.n===30,
     '★★★⚙の値でプランの表に「全件」が足される（切なら今までの4つ）');
  ok(t.noGrade===true&&t.noGradeOff===false,'★★入のあいだは Shopify 用 CSV にも grade-◯ を付けない');
}
console.log('=== ③ 予定のタブ（v387・カジの報告：「全件」の行が出なかった）===');
{
  const t=await p.evaluate(()=>{
    try{ localStorage.setItem('pj:sub:tab:v1','monitor'); }catch(e){}
    const before=subTabs().map((x)=>x.key).join()+'|'+subTab();
    $('subAllOn').checked=true; $('subChAll').value='5550001';
    const tabs=subTabs().map((x)=>x.name+':'+x.key).join();
    const now=subTab();
    const plans=[{ key:'all', name:'全件', on:true, ch:'5550001', gross_min:300, low_gross:3, items:[{ jan:'1' },{ jan:'2' }] },
                 { key:'monitor', name:'モニター', on:false, ch:'1', items:[{ jan:'3' }] }];
    const cells=subTabCells(plans).map((c)=>c.key+':'+c.n).join();
    subPlanData={ ok:true, plans:plans, auto:{}, rows:2 };
    subPlanRender();
    const html=($('subPlanList')||{}).innerHTML||'';
    subTabPick('monitor');
    const picked=subTab();
    $('subAllOn').checked=false;
    const after=subTab();
    return { before, tabs, now, cells, hasAll:/<b>全件<\/b>　2件/.test(html), low:/粗利の目安が ¥300 未満・分からない品 3件は出しません（粗利の大きい順）/.test(html.replace(/<[^>]+>/g,'')), hasMon:/<b>モニター<\/b>/.test(html), picked, after };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.before.indexOf('allch')<0&&/\|monitor$/.test(t.before),'★切のあいだはタブは今までどおり（覚えたタブ＝モニター）');
  ok(/すべて:all,全件:allch,モニター:monitor/.test(t.tabs)&&t.now==='allch','★★★1本化しているあいだは「全件」のタブが出て、既定で開く（前に覚えた「モニター」で隠れない）');
  ok(/allch:2/.test(t.cells)&&/^all:3/.test(t.cells),'★★タブの件数（全件 2・すべて 3）');
  ok(t.hasAll&&!t.hasMon,'★★★予定に「全件」の行が出る');
  ok(t.low,'★★8.137 予定の「全件」の行に、粗利が下限に満たなくて出さない件数');
  ok(t.picked==='monitor'&&t.after==='monitor','★ほかのタブも選べる（覚える控えは入／切で別）');
}
await T.done();
})();
