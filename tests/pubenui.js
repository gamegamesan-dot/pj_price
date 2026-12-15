/* 画面：ゲームの Publisher の日本語の発売元名を英語に（8.232・カジの依頼）

   起きたこと：eBay タブで Item specifics の Publisher が Amazon の日本語の表記（例：テイクツー・インタラクティブ・ジャパン）のまま入り、
   「英語に直してください」の注意が出ていた。
   ・既定の表（15社）と⚙「発売元の英語名」で英語に置き換える（⚙が先・「株式会社」などのゆれは吸収）
   ・表に無い日本語名は今までどおり注意を出す。Item specifics の欄で英語に直すと⚙の表に自動で足し、次からは自動で直る
   ・出品待ちなど、まだ出していない行の日本語の Publisher も表で直す（出した行は触らない）
   **出品はしない**（/direct/add は呼ばない）。pj-sync への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：ゲームの Publisher の日本語の発売元名を英語に（8.232）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k'; $('csvTitleApi').value='';
  window.__add=0; window.__set=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url)){ if(o.method==='POST')window.__set.push(JSON.parse(String(o.body||'{}'))); return res({ ok:true, at:'x', settings:{} }); }
    if(/\/direct\/add/.test(url)){ window.__add++; return res({ ok:false }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
});
await p.waitForTimeout(100);

console.log('=== ① 既定の表（15社）で英語に置き換える ===');
{
  const t=await p.evaluate(()=>{
    $('csvPubEn').value=''; $('csvMakerOrigin').value='';
    const mk=()=>({ id:'g'+Math.random().toString(36).slice(2,7), cat:'139973', jan:'4988601009980', specs:{ platform:'Sony PlayStation 5', publisher:'', genre:'', year:'' }, titleEn:'New PS5 Test Japan', pics:[] });
    const one=(v)=>{ const r=mk(); gspecApply(r,{ vals:{ Publisher:v }, src:{ Publisher:'amazon' } }); return [r.specs.publisher, gspecAutoOf(r,'Publisher')]; };
    const all=['テイクツー・インタラクティブ・ジャパン','任天堂','スクウェア・エニックス','カプコン','バンダイナムコエンターテインメント','セガ','コナミデジタルエンタテインメント','コーエーテクモゲームス',
      'ソニー・インタラクティブエンタテインメント','アトラス','フロム・ソフトウェア','日本一ソフトウェア','スパイク・チュンソフト','マーベラス','アークシステムワークス'].map((v)=>one(v)[0]);
    return { all, t2:one('テイクツー・インタラクティブ・ジャパン'), corp:one('株式会社カプコン')[0], sp:one('テイクツー インタラクティブ ジャパン')[0], other:one('テストソフトウェア')[0], en:one('Capcom')[0] };
  });
  ok(JSON.stringify(t.all)===JSON.stringify(['Take-Two Interactive Japan','Nintendo','Square Enix','Capcom','Bandai Namco Entertainment','Sega','Konami','Koei Tecmo',
    'Sony Interactive Entertainment','Atlus','FromSoftware','Nippon Ichi Software','Spike Chunsoft','Marvelous','Arc System Works']),'★★★15社とも英語に置き換わる');
  ok(t.t2[0]==='Take-Two Interactive Japan'&&t.t2[1]==='amazon','★自動（Amazon）の印はそのまま');
  ok(t.corp==='Capcom'&&t.sp==='Take-Two Interactive Japan','★「株式会社」・空白・中黒のゆれも同じ名前として引く');
  ok(t.other==='テストソフトウェア'&&t.en==='Capcom','表に無い名前は日本語のまま・英語はそのまま');
}

console.log('=== ② 表に無い名前は注意 → Item specifics の欄で直すと⚙の表に足し、次からは自動で直る ===');
{
  await p.evaluate(()=>{ dpReset(); $('csvPubEn').value=''; window.__set=[];
    const r={ id:'q1', src:'direct', sku:'game-20261215-N-B0TEST0001-3000', jan:'4988601001234', asin:'B0TEST0001', titleJa:'テスト', titleEn:'New PS5 Test One Japan', cat:'139973', condId:1000, qty:1, cost:3000, weight:200,
      pics:[], specs:{ platform:'Sony PlayStation 5', publisher:'', genre:'', year:'', gameName:'Test One' }, descHtml:'<p>x</p>' };
    gspecApply(r,{ vals:{ Publisher:'テストソフトウェア' }, src:{ Publisher:'amazon' } });
    csvList.push(r); csvSaveList(); dp.rowId=r.id; dpEditRender(); });
  let w=await p.evaluate(()=>{ const r=dpRow(); const is=dpIssuesOf(r); return { warn:is.warn.join('／'), iss:is.iss.join('／') }; });
  ok(/Publisher（テストソフトウェア）が日本語のままです/.test(w.warn)&&/発売元の英語名/.test(w.warn)&&!/テストソフトウェア/.test(w.iss),'★★表に無い名前は今までどおり注意（止めはしない）');
  const t=await p.evaluate(()=>{
    /* 同じ発売元のまだ出していない品・出した品を用意しておく。 */
    const mk=(id,item)=>{ const r={ id, src:'direct', sku:'game-20261215-N-'+id, jan:'4988601009'+id.slice(-3), titleEn:'New PS5 '+id+' Japan', cat:'139973', condId:1000, qty:1, cost:3000, weight:200, pics:[],
      itemId:item||'', specs:{ platform:'Sony PlayStation 5', publisher:'テストソフトウェア', genre:'', year:'', gAuto:{ publisher:'amazon' } }, descHtml:'<p>x</p>' }; csvList.push(r); return r; };
    const other=mk('q2x002',''), done=mk('q3x003','110000000003');
    const inp=[].slice.call($('dpEdit').querySelectorAll('[data-dpspec]')).filter((x)=>x.getAttribute('data-dpspec').replace(/^\*?C:/,'')==='Publisher')[0];
    inp.value='Test Software'; inp.dispatchEvent(new Event('change'));
    const r=dpRow(); const is=dpIssuesOf(r);
    const n=mk('q4x004','');
    gspecApply(n,{ vals:{ Publisher:'株式会社テストソフトウェア' }, src:{ Publisher:'amazon' } });
    return { pub:dpCols(r)['C:Publisher'], warn:is.warn.join('／'), tbl:$('csvPubEn').value, saved:JSON.parse(lsGet(CSV_CFG_KEY)||'{}').csvPubEn||'',
      other:other.specs.publisher, done:done.specs.publisher, next:n.specs.publisher, nextSrc:gspecAutoOf(n,'Publisher') };
  });
  ok(t.pub==='Test Software'&&!/日本語のまま/.test(t.warn),'★直したら注意は消える');
  ok(t.tbl.split('\n').indexOf('テストソフトウェア,Test Software')>=0&&/Test Software/.test(t.saved),'★★★直した組（テストソフトウェア,Test Software）が⚙「発売元の英語名」に自動で足され、保存される');
  ok(t.next==='Test Software'&&t.nextSrc==='amazon','★★★次からは自動で直る（表記のゆれがあっても）');
  ok(t.other==='Test Software','★★まだ出していない同じ発売元の行も直る');
  ok(t.done==='テストソフトウェア','★★出した行（ItemID あり）は触らない');
  await p.waitForTimeout(1200);
  const sent=await p.evaluate(()=>window.__set.map((x)=>x.settings&&x.settings.csvPubEn).filter(Boolean));
  ok(sent.some((v)=>/テストソフトウェア,Test Software/.test(v)),'★表は pj-sync の設定にも送る（ほかの端末でも同じ表）');
  const t2=await p.evaluate(()=>{ const before=$('csvPubEn').value;
    const r=csvList.filter((x)=>x.id==='q4x004')[0]; gspecManual(r,'Publisher','Test Software Inc.');
    const r2={ id:'q5', specs:{ publisher:'Capcom' } }; gspecManual(r2,'Publisher','CAPCOM');
    return { after:$('csvPubEn').value, before }; });
  ok(t2.after===t2.before,'英語から英語に直したときは表に足さない');
}

console.log('=== ③ 出品待ちの品の日本語の Publisher を表で直す ===');
{
  const t=await p.evaluate(()=>{
    dpReset(); $('csvPubEn').value='';
    const mk=(id,pub,o)=>{ const r=Object.assign({ id, src:'direct', dpQueued:true, sku:'game-20261215-N-'+id, jan:'49886010'+id.slice(-5), titleEn:'New PS5 '+id+' Japan', cat:'139973', condId:1000, qty:1, cost:3000, weight:200, pics:[],
      specs:{ platform:'Sony PlayStation 5', publisher:pub, genre:'', year:'', gAuto:{ publisher:'amazon' } }, descHtml:'<p>x</p>' },o||{}); csvList.push(r); return r; };
    const a=mk('qa00001','テイクツー・インタラクティブ・ジャパン');
    const b=mk('qb00002','任天堂',{ dpSpec:{ 'C:Publisher':'任天堂' } });
    const c=mk('qc00003','ミステリーソフト');
    const d=mk('qd00004','カプコン',{ itemId:'110000000009', dpQueued:false });
    csvSaveList(); dpQueueRender();
    const w1=dpIssuesOf(a).warn.join('／'), w3=dpIssuesOf(c).warn.join('／');
    $('csvPubEn').value='ミステリーソフト,Mystery Soft'; $('csvPubEn').dispatchEvent(new Event('change'));
    const saved=JSON.parse(lsGet(CSV_LIST_KEY)||'[]');
    return { a:a.specs.publisher, aCol:dpCols(a)['C:Publisher'], b:b.specs.publisher, bCol:dpCols(b)['C:Publisher'], c:c.specs.publisher, d:d.specs.publisher, w1, w3,
      savedA:(saved.filter((x)=>x.id==='qa00001')[0]||{}).specs.publisher };
  });
  ok(t.a==='Take-Two Interactive Japan'&&t.aCol==='Take-Two Interactive Japan'&&t.savedA==='Take-Two Interactive Japan'&&!/日本語のまま/.test(t.w1),'★★★出品待ちの品（テイクツー）は英語に直り、保存され、注意も出ない');
  ok(t.b==='Nintendo'&&t.bCol==='Nintendo','★★欄で日本語が入っていた品も直る（任天堂 → Nintendo）');
  ok(/Publisher（ミステリーソフト）が日本語のままです/.test(t.w3),'表に無い名前は注意のまま');
  ok(t.c==='Mystery Soft','★⚙の表に足したら、まだ出していない行も直る');
  ok(t.d==='カプコン','★★出した行は触らない');
  /* 開き直したときも直す（読み込みのとき）。 */
  const t2=await p.evaluate(()=>{ const r=csvList.filter((x)=>x.id==='qc00003')[0]; r.specs.publisher='セガ'; csvSaveList();
    csvLoad(); const r2=csvList.filter((x)=>x.id==='qc00003')[0]; return r2&&r2.specs.publisher; });
  ok(t2==='Sega','★読み込んだときも直す（セガ → Sega）');
}

console.log('=== ④ 出品はしない ===');
{
  const s=await p.evaluate(()=>({ add:window.__add, ids:document.querySelectorAll('#csvPubEn').length }));
  ok(s.add===0,'★/direct/add は呼ばない（出品しない）');
  ok(s.ids===1,'⚙の欄は1つ');
}
await T.done();
})();
