/* 画面：ゲームの Item specifics（Publisher・Genre・Release Year）を JAN から自動で入れる（8.193・カジの依頼）

   起きたこと：聖剣伝説2（JAN 4988601009973・PS4）で、スマホで出品・eBay タブとも Publisher・Genre・Release Year が空だった。
   ・スマホで出品：「引く」の返り（/direct/look の gspec）から入れる。入れた値に「自動（eBay カタログ など）」と出し、手で直せる
   ・出品CSVタブ：行を選んで「選んだゲームの行に Publisher・Genre・Release Year を JAN から入れる」（② の照合でもゲームの行は入れる）
   ・手で直した値は自動で上書きしない。取れなかった項目は今のまま（詳細では「空」）。Platform・Region Code はアプリの値のまま
   ・Amazon の Publisher が日本語なら、⚙「メーカーごとの原産国」の表の英語の名前にする（無ければ日本語のまま・注意を出す）
   **出品はしない**（/direct/add は呼ばない）。pj-sync への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：ゲームの Item specifics を JAN から自動で入れる（8.193）');
const ok = T.ok;
const JAN='4988601009973';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate((JAN)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k'; $('csvTitleApi').value='';
  window.__add=0; window.__cat=[];
  window.__gs={ vals:{ Publisher:'Square Enix', Genre:'Action RPG', 'Release Year':'2018', Rating:'CERO A (All Ages)' },
    src:{ Publisher:'catalog', Genre:'catalog', 'Release Year':'catalog', Rating:'catalog' }, steps:[], need_scope:'' };
  window.__look={ ok:true, jan:JAN, found:true, asin:'B0786QNSDK', name:'聖剣伝説2 SECRET of MANA - PS4', gram:120, rank:5000,
    low:{ new:{ low:3980, n:3 }, used:{ low:1500, n:6 } },
    plat_texts:[{ src:'attr', key:'platform', text:'PlayStation 4' },{ src:'name', text:'聖剣伝説2 SECRET of MANA - PS4' }],
    cls:{ group:'video_games_display_on_website', browse:'ゲームソフト', publisher:'スクウェア・エニックス', release_year:'2018' } };
  window.__catRes=null;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url))return res(Object.assign({},window.__look,{ gspec:window.__gs }));
    if(/\/direct\/add/.test(url)){ window.__add++; return res({ ok:false }); }
    if(/sync\.example\/catalog$/.test(url)){
      window.__cat.push(body);
      const g={};
      (body.gtins||[]).forEach((x)=>{ g[x]={ ok:true, from:'catalog', list:[], err:'' };
        if((body.gspec_gtins||[]).indexOf(x)>=0)g[x].gspec=(window.__catRes&&window.__catRes[x])||{ vals:{}, src:{}, steps:[] }; });
      return res({ gtins:g, from:'catalog', fallback_note:'', need_scope:window.__needScope||'' });
    }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
},JAN);
await p.waitForTimeout(100);
const dpSt=()=>p.evaluate(()=>{ const r=dpRow(); if(!r)return null; const o=dpCols(r);
  const lab=(nm)=>{ const el=[].slice.call($('dpEdit').querySelectorAll('[data-dpspec]')).filter((x)=>x.getAttribute('data-dpspec').replace(/^\*?C:/,'')===nm)[0];
    if(!el)return null; const l=$('dpEdit').querySelector('label[for="'+el.id+'"]'); return { label:l?l.textContent:'', val:el.value }; };
  const sum=$('dpEdit').querySelector('details.exp summary');
  return { o, sp:r.specs, pub:lab('Publisher'), genre:lab('Genre'), year:lab('Release Year'), rating:lab('Rating'), plat:o['*C:Platform'], region:o['C:Region Code'],
    sum:sum?sum.textContent:'', warn:$('dpEdit').textContent }; });

console.log('=== ① スマホで出品：引いたら Publisher・Genre・Release Year が自動で入る ===');
{
  await p.fill('#dpJan',JAN);
  await p.click('#dpJanGo');
  await p.waitForTimeout(400);
  await p.evaluate(()=>{
    $('dpCost').value='2500'; $('dpCond').value='N'; $('dpCond').dispatchEvent(new Event('change'));
    dpCatOpts('139973'); $('dpCat').value='139973';
    dp.pics=[{ url:'https://img.example/i/20261207/a.jpg', key:'a', w:1600, h:1600 }]; dpPicRender();
    $('dpTen').value='New PS4 Secret of Mana Japan Import'; $('dpTen').dispatchEvent(new Event('change'));
    dpMakeGo();
  });
  await p.waitForTimeout(300);
  const t=await dpSt();
  console.log('   '+JSON.stringify({ pub:t.o['C:Publisher'], genre:t.o['C:Genre'], year:t.o['C:Release Year'], rating:t.o['C:Rating'], plat:t.plat, region:t.region, sum:t.sum }));
  ok(t.o['C:Publisher']==='Square Enix'&&t.o['C:Genre']==='Action RPG'&&t.o['C:Release Year']==='2018','★★★JAN 4988601009973 → Publisher=Square Enix・Genre=Action RPG・Release Year=2018');
  ok(t.o['C:Rating']==='CERO A (All Ages)'&&t.o['C:Sub-Genre']===undefined&&t.o['C:Video Game Series']===undefined,'取れた Rating も入る（取れなかった Sub-Genre などの列は足さない）');
  ok(t.plat==='Sony PlayStation 4'&&t.region==='NTSC-J (Japan)','★Platform（Amazon の機種）と Region Code はアプリの値のまま');
  ok(/自動（eBay カタログ）/.test(t.pub.label)&&/自動（eBay カタログ）/.test(t.genre.label)&&/自動（eBay カタログ）/.test(t.year.label)&&/自動/.test(t.rating.label),'★★Item specifics の欄に「自動（eBay カタログ）」');
  ok(t.pub.val==='Square Enix','欄にも値が入る（手で直せる）');
  ok(/JAN から自動 4/.test(t.sum),'見出しに「JAN から自動 4」');
}

console.log('=== ② 出品待ちの詳細：自動の印・取れなかった項目は「空」 ===');
{
  const t=await p.evaluate(()=>{ const r=dpRow(); r.specs.genre=''; delete r.specs.gAuto.genre; csvSaveList(); dpQDetailOpen(r.id);
    const rows=[].slice.call(document.querySelectorAll('#dpQDSpecs tr')).map((tr)=>tr.textContent);
    const out={ rows }; pjLightClose&&pjLightClose(); return out; });
  console.log('   '+JSON.stringify(t.rows.filter((x)=>/Publisher|Genre|Release Year/.test(x))));
  ok(t.rows.some((x)=>/^PublisherSquare Enix 自動（eBay カタログ）/.test(x))&&t.rows.some((x)=>/^Release Year2018 自動/.test(x)),'★詳細の Item specifics にも「自動」');
  ok(t.rows.some((x)=>/^Genre空$/.test(x)),'★取れなかった項目は今のまま「空」');
}

console.log('=== ③ 手で直したら自動の印が消え、引き直しても上書きしない ===');
{
  await p.evaluate(()=>{
    const el=[].slice.call($('dpEdit').querySelectorAll('[data-dpspec]')).filter((x)=>/Publisher/.test(x.getAttribute('data-dpspec')))[0];
    el.value='Square Enix Holdings'; el.dispatchEvent(new Event('change'));
  });
  await p.waitForTimeout(100);
  let t=await dpSt();
  ok(t.o['C:Publisher']==='Square Enix Holdings'&&!/自動/.test(t.pub.label)&&t.sp.gManual&&t.sp.gManual.publisher,'★手で直した値を使い「自動」を外す');
  await p.evaluate(()=>{ window.__gs={ vals:{ Publisher:'Square Enix', Genre:'Action RPG', 'Release Year':'2018' }, src:{ Publisher:'browse', Genre:'browse', 'Release Year':'browse' } }; });
  await p.evaluate((JAN)=>{ dpLookGo(JAN); },JAN);
  await p.waitForTimeout(400);
  await p.evaluate(()=>{ dpMakeGo(); });
  await p.waitForTimeout(300);
  t=await dpSt();
  ok(t.o['C:Publisher']==='Square Enix Holdings','★★引き直しても手で直した Publisher は上書きしない');
  ok(t.o['C:Genre']==='Action RPG'&&/自動（eBay の出品）/.test(t.genre.label),'空だった Genre は入る（取った先は eBay の出品）');
  ok(t.o['C:Release Year']==='2018'&&/自動（eBay の出品）/.test(t.year.label),'自動で入れた値は新しい取った先に入れ替わる');
}

console.log('=== ④ Amazon の Publisher が日本語：⚙の表に英語の名前があればそれに・無ければ注意 ===');
{
  const t=await p.evaluate(()=>{
    const mk=()=>({ id:'g'+Math.random().toString(36).slice(2,7), cat:'139973', jan:'4988601009980', specs:{ platform:'Sony PlayStation 4', publisher:'', genre:'', year:'' }, titleEn:'New PS4 Test Japan', pics:[] });
    const gs={ vals:{ Publisher:'スクウェア・エニックス', 'Release Year':'2018' }, src:{ Publisher:'amazon', 'Release Year':'amazon' } };
    $('csvMakerOrigin').value='スクウェア・エニックス,Japan,Square Enix';
    const a=mk(); gspecApply(a,gs);
    $('csvMakerOrigin').value='';
    const b=mk(); gspecApply(b,gs);
    return { a:a.specs.publisher, aSrc:gspecAutoOf(a,'Publisher'), b:b.specs.publisher, genre:b.specs.genre };
  });
  ok(t.a==='Square Enix'&&t.aSrc==='amazon','★⚙「メーカーごとの原産国」の表の英語の名前（Square Enix）にする');
  ok(t.b==='スクウェア・エニックス'&&t.genre==='','表に無ければ日本語のまま（Genre は Amazon からは入れない）');
  /* スマホで出品の行で日本語のまま → 止めない注意（△）。 */
  await p.evaluate(()=>{ const r=dpRow(); r.specs.gManual={}; r.dpSpec={}; r.specs.publisher=''; delete r.specs.gAuto.publisher;
    gspecApply(r,{ vals:{ Publisher:'スクウェア・エニックス' }, src:{ Publisher:'amazon' } }); csvSaveList(); dpEditRender(); });
  const w=await dpSt();
  ok(/Publisher（スクウェア・エニックス）が日本語のままです/.test(w.warn)&&/自動（Amazon）/.test(w.pub.label),'★日本語のままなら「英語に直してください」の注意（止めはしない）');
}

console.log('=== ⑤ 出品CSVタブ：選んだゲームの行に JAN から入れる ===');
{
  const t=await p.evaluate((JAN)=>{
    dpReset();
    const mk=(jan,cat,ten)=>{ const r={ id:'t'+jan, src:'sedori', sku:'hobby-20261207-N-'+jan, jan, asin:'', titleJa:'テスト', titleEn:ten, cat, condId:1000, qty:1, cost:2000, weight:200,
      pics:[], specs:{ platform:cat==='139973'?'Sony PlayStation 4':'', publisher:'', genre:'', year:'', gameName:'Secret of Mana' }, descHtml:'<p>x</p>' };
      csvList.push(r); return r; };
    const g=mk(JAN,'139973','New PS4 Secret of Mana Japan Import');
    const g2=mk('4988601009990','139973','New PS4 Other Game Japan Import');
    const f=mk('4580590204099','261068','Nendoroid Test Figure Japan');
    window.__catRes={}; window.__catRes[JAN]={ vals:{ Publisher:'Square Enix', Genre:'Action RPG', 'Release Year':'2018', 'Sub-Genre':'Action', 'Video Game Series':'Mana' },
      src:{ Publisher:'catalog', Genre:'browse', 'Release Year':'catalog', 'Sub-Genre':'browse', 'Video Game Series':'catalog' } };
    window.__needScope='https://api.ebay.com/oauth/api_scope/commerce.catalog.readonly';
    csvSaveList(); switchTab('D'); $('csvListBox').open=true; $('csvFilter').value='all'; csvRender();
    csvPick={}; csvPick[g.id]=1; csvPick[g2.id]=1; csvPick[f.id]=1;
    return { g:g.id, f:f.id };
  },JAN);
  await p.click('#csvGspec');
  await p.waitForTimeout(500);
  const s=await p.evaluate((ids)=>{
    const g=csvRowById(ids.g), o=csvRowFor(g);
    const box=document.querySelector('[data-gspbox="'+ids.g+'"]');
    const fbox=document.querySelector('[data-gspbox="'+ids.f+'"]');
    return { body:window.__cat[window.__cat.length-1], note:$('csvGspecNote').textContent, o,
      box:box?box.textContent:'', boxSum:box?box.querySelector('summary').textContent:'', fbox:!!fbox,
      inputs:box?[].slice.call(box.querySelectorAll('input[data-gsp]')).map((x)=>x.getAttribute('data-gsp')+'='+x.value):[] };
  },t);
  console.log('   '+JSON.stringify({ body:s.body, note:s.note, sum:s.boxSum, inputs:s.inputs }));
  ok(s.body.gtins.length===2&&s.body.gspec_gtins.length===2&&s.body.gtins.indexOf('4580590204099')<0,'★ゲームの行の JAN だけ送る（フィギュアの行は入れない）');
  ok(s.o['C:Publisher']==='Square Enix'&&s.o['C:Genre']==='Action RPG'&&s.o['C:Release Year']==='2018','★★★CSV の列に Publisher・Genre・Release Year が入る');
  ok(s.o['C:Sub-Genre']==='Action'&&s.o['C:Video Game Series']==='Mana'&&s.o['C:Rating']===undefined,'取れた Sub-Genre・Video Game Series も（取れなかった Rating は空のまま）');
  ok(s.o['*C:Platform']==='Sony PlayStation 4'&&s.o['C:Region Code']==='NTSC-J (Japan)','Platform・Region Code はアプリの値のまま');
  ok(/自動 5/.test(s.boxSum)&&/自動（eBay カタログ）/.test(s.box)&&/自動（eBay の出品）/.test(s.box),'★★カードに「自動（取った先）」');
  ok(s.inputs.indexOf('Publisher=Square Enix')>=0&&s.inputs.length===5,'カードの欄で手で直せる');
  ok(!s.fbox,'ゲームでない行には出さない');
  ok(/取れた行 1／2行/.test(s.note)&&/まだ空の項目がある行 1行/.test(s.note)&&/ゲームでない行・JAN なしの 1行/.test(s.note),'知らせ：取れた行・まだ空の行・入れない行の数');
  ok(/必要なスコープ：https:\/\/api\.ebay\.com\/oauth\/api_scope\/commerce\.catalog\.readonly/.test(s.note),'★カタログが使えないときはスコープの名前を出す');
  const s2=await p.evaluate((ids)=>{
    const g2=csvRowById('t4988601009990'), box=document.querySelector('[data-gspbox="t4988601009990"]');
    return { sum:box?box.querySelector('summary').textContent:'', ph:box?box.querySelector('input[data-gsp]').getAttribute('placeholder'):'', pub:g2.specs.publisher };
  },t);
  ok(/空 3/.test(s2.sum)&&s2.ph==='空'&&s2.pub==='','取れなかった行は「空 3」のまま');
}

console.log('=== ⑥ カードで手で直す → 次に入れても上書きしない ===');
{
  await p.evaluate((JAN)=>{
    const el=document.querySelector('[data-gspbox="t'+JAN+'"] input[data-gsp="Genre"]');
    el.value='Role Playing'; el.dispatchEvent(new Event('input',{ bubbles:true }));
  },JAN);
  await p.click('#csvGspec');
  await p.waitForTimeout(500);
  const s=await p.evaluate((JAN)=>{ const g=csvRowById('t'+JAN); const box=document.querySelector('[data-gspbox="t'+JAN+'"]');
    return { genre:g.specs.genre, man:!!(g.specs.gManual||{}).genre, auto:gspecAutoOf(g,'Genre'), sum:box.querySelector('summary').textContent, csv:csvRowFor(g)['C:Genre'] }; },JAN);
  ok(s.genre==='Role Playing'&&s.csv==='Role Playing'&&s.man&&!s.auto,'★★手で直した Genre は、もう一度入れても上書きしない');
  ok(/自動 4/.test(s.sum),'自動の数も減る');
}

console.log('=== ⑦ ② eBay カタログの照合でも、ゲームの行は一緒に入れる ===');
{
  const s=await p.evaluate(()=>{
    const g2=csvRowById('t4988601009990');
    window.__catRes={ '4988601009990':{ vals:{ Publisher:'Capcom', Genre:'Action', 'Release Year':'2017' }, src:{ Publisher:'catalog', Genre:'catalog', 'Release Year':'catalog' } } };
    window.__needScope='';
    csvPick={}; csvPick['t4988601009990']=1; csvPick['t4580590204099']=1;
    csvNewCatRun();
    return new Promise((ok)=>setTimeout(()=>ok({ body:window.__cat[window.__cat.length-1], pub:g2.specs.publisher, note:$('csvNewCatNote').textContent }),400));
  });
  ok(s.body.gtins.length===2&&s.body.gspec_gtins.length===1&&s.body.gspec_gtins[0]==='4988601009990','② はフィギュアも照合するが、Item specifics はゲームの行だけ頼む');
  ok(s.pub==='Capcom'&&/Publisher・Genre・Release Year：取れた 1件／1件/.test(s.note),'★② の照合でもゲームの行に入れる');
}

console.log('=== ⑧ JAN から取っていない行の CSV の列は今までどおり ===');
{
  const s=await p.evaluate(()=>{
    const r={ id:'mw1', src:'mw', sku:'W-4988601001111-N', jan:'4988601001111', titleEn:'New PS5 Test Japan', cat:'139973', condId:1000, qty:1, cost:3000, weight:200, pics:[],
      specs:{ platform:'Sony PlayStation 5', publisher:'', genre:'', year:'', gameName:'Test' }, descHtml:'<p>x</p>' };
    const o=csvRowFor(r);
    return Object.keys(o).filter((k)=>/^\*?C:/.test(k));
  });
  ok(JSON.stringify(s)===JSON.stringify(['*C:Game Name','*C:Platform','C:Publisher','C:Genre','C:Region Code','C:Release Year','C:Country of Origin','C:MPN']),'★Item specifics の列の並びは今までどおり（取れた行だけ Sub-Genre・Rating・Video Game Series を足す）');
}

console.log('=== ⑨ 出品はしない・決まった部品はそのまま ===');
{
  const s=await p.evaluate(()=>({ add:window.__add,
    uniq:['csvMwLoad','csvMwMkt','mwPicIn','mwPicTake','csvMwPush','csvGenAll','csvExport','csvOsAll','csvOsOnly','csvGspec'].every((id)=>document.querySelectorAll('#'+id).length===1),
    fns:['csvDeleteRows','csvPageGo','csvSaveList','mwMktJudge','mwRec','mwPicNgOf'].every((f)=>typeof window[f]==='function'),
    aspk:document.querySelectorAll('input[data-gsp][data-aspk]').length }));
  ok(s.add===0,'★/direct/add は呼ばない（出品しない）');
  ok(s.uniq&&s.fns&&s.aspk===0,'外の作業が使う ID・関数はそのまま（新しい欄は data-aspk を使わない）');
}

await T.done();
})();
