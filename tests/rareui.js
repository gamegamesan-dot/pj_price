/* 画面：ふだん使わない道具を隠す・出品済みの直しの道具を畳む・無在庫の上限は既定 0（8.237・カジの依頼）

   「開発の途中で使わなくなった項目を非表示にして、読み込まないように」の続き（8.235 の候補 2〜5・11）。
   ・ふだん使わない道具（.rare）は既定で出さない。⚙「画面」の「ふだん使わない道具も出す」（uiShowRare）で戻せる
       販売連携「写真を eBay 保管に切り替え」／仕入れ「出すプランを積み上げ型に直す」／スマホで出品「英語タイトルを作る」
     消してはいない（id・処理はそのまま）。目次からも消える。隠しているあいだは件数も数えない
   ・「英語タイトルを作る」を隠しても行き止まりにしない：Amazon に無い JAN は、商品名を手で入れて④で英題ができる。
     作り直しは、英語タイトルの欄を空にして④
   ・出品CSVの、出品済みの直し用の道具3つ（発送の文・英題の作り直し・横長の写真）は「そのほかの操作」に畳む。
     カードの「英題を作り直す」を押したら自動で開く。一覧が残っていれば見出しに件数を出す
   ・「無在庫の上限」の既定は 0（上限なし）。前の既定 20 を控えていた端末は1回だけ 0 に直す（自分で入れた値は変えない）
   ・定期の出品（eBay無在庫 15件出品）が使う部品は、隠した欄・畳んだ欄の中に入っていない
   **出品はしない**。通信はすべて作り物。 */
const { harness, openCsvBoxes } = require('./lib');
const T = harness('画面：ふだん使わない道具を隠す・直しの道具を畳む・無在庫の上限は既定 0（8.237）');
const ok = T.ok;
const NONE='4901234567894';
const CFG='pj:csvcfg:v1';
(async()=>{
const p=await T.open();                    // 既定（隠した状態）のまま開く
p.on('dialog',async d=>{ await d.accept(); });
const fresh0=await p.evaluate((CFG)=>({ saved:localStorage.getItem(CFG), max:$('syncDropMax').value }),CFG);

/* 通信の作り物（開き直すたびに入れ直す）。 */
const stub=()=>p.evaluate((NONE)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__titles=[]; window.__look=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    let body=null; try{ body=o.body?JSON.parse(String(o.body)):null; }catch(e){}
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url)){
      const j=new URL(url).searchParams.get('jan'); window.__look.push(j);
      return res({ ok:true, jan:j, found:false }); }
    if(/title\.example\/titles/.test(url)){ window.__titles.push(body);
      return res({ results:((body&&body.items)||[]).map(()=>({ status:'review', english_name:'Test Puzzle Game',
        sources:['translation'], candidates:[], note:'翻訳' })) }); }
    if(/figure-titles$/.test(url))
      return res({ results:((body&&body.items)||[]).map(()=>({ status:'ok', candidates:[], note:'',
        fields:{ brand:'Banpresto', series:'Hazbin Hotel', series_short:'Hazbin Hotel', chara:'Alastor',
                 chara_short:'Alastor', chara_alias:'Radio Demon', item_name:'', variant:'', line:'',
                 item_type:'figure', origin:'China' } })) });
    return res({ ok:true });
  };
  syncRole='admin'; roleApply();
},NONE);
await stub();
const disp=(id)=>p.evaluate((id)=>{ const el=document.getElementById(id); return el?getComputedStyle(el).display:'(無い)'; },id);
const seen=(id)=>p.evaluate((id)=>{ const el=document.getElementById(id);
  return !!el&&el.getClientRects().length>0&&(!el.checkVisibility||el.checkVisibility()); },id);
const toc=(tab,nav)=>p.evaluate(({tab,nav})=>{ switchTab(tab);
  return Array.prototype.map.call($(nav).querySelectorAll('button'),(b)=>b.textContent); },{tab,nav});
const setRare=(on)=>p.evaluate((on)=>{ const el=$('uiShowRare'); el.checked=on;
  el.dispatchEvent(new Event('change',{bubbles:true})); },on);

console.log('=== ① 既定では出さない（消してはいない） ===');
{
  const t=await p.evaluate(()=>({
    sw:!!$('uiShowRare'), on:$('uiShowRare').checked, body:document.body.classList.contains('rare-on'),
    inCfg:!!$('uiShowRare').closest('#tabCfg'),
    lab:(document.querySelector('label[for="uiShowRare"]')||{}).textContent||'',
    ids:['syncPicsBox','syncPicsId','syncPicsOne','syncPicsBulk','subStackBox','subStackBtn','subStackNote','dpTenGo']
      .filter((id)=>!$(id)),
    fn:typeof $('dpTenGo').onclick==='function'&&typeof subStackGo==='function'&&typeof syncPicsRun==='function',
    gate:$('syncPicsGate').textContent
  }));
  ok(t.sw&&t.inCfg&&/ふだん使わない道具も出す/.test(t.lab),'★★⚙に「ふだん使わない道具も出す」がある');
  ok(t.on===false&&t.body===false,'★★★既定は切（隠した状態）');
  ok((await disp('syncPicsBox'))==='none','★★★販売連携「写真を eBay 保管に切り替え」は出さない');
  ok((await disp('subStackBox'))==='none','★★★仕入れ「出すプランを積み上げ型に直す」は出さない');
  ok((await disp('dpTenGo'))==='none','★★★スマホで出品「英語タイトルを作る」は出さない');
  ok(t.ids.length===0&&t.fn,'★★消してはいない（部品と処理は残っている）'+(t.ids.length?('：'+t.ids.join('／')):''));
  ok(t.gate==='','★★隠しているあいだは、切り替えが必要な件数を数えない（読み込まない）');
  const c=await toc('E','tocSync');
  console.log('   販売連携の目次：'+c.join('｜'));
  ok(c.length>1&&c.indexOf('写真の切り替え')<0,'★★目次からも消える（写真の切り替え）');
}

console.log('=== ② ⚙で出す → 今までの場所に出る・端末に控える・切で戻る ===');
{
  await setRare(true);
  const t=await p.evaluate((CFG)=>({ body:document.body.classList.contains('rare-on'),
    saved:(JSON.parse(localStorage.getItem(CFG)||'{}')||{}).uiShowRare, gate:$('syncPicsGate').textContent }),CFG);
  ok(t.body&&t.saved===true,'★★★入れると出る・この端末に控える');
  ok((await disp('syncPicsBox'))!=='none'&&(await disp('subStackBox'))!=='none'&&(await disp('dpTenGo'))!=='none',
     '★★★3つとも出る');
  ok(/1件お試し|まとめての切り替え/.test(t.gate),'★出したときに、まとめての可否を出し直す');
  const c=await toc('E','tocSync');
  ok(c.indexOf('写真の切り替え')>=0,'★★目次にも戻る');
  await p.evaluate(()=>{ switchTab('P'); $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(120);
  ok(await seen('dpTenGo'),'★★スマホで出品に「英語タイトルを作る」が見える');
  await p.reload(); await p.waitForTimeout(250); await stub();
  const u=await p.evaluate(()=>({ on:$('uiShowRare').checked, body:document.body.classList.contains('rare-on') }));
  ok(u.on&&u.body&&(await disp('syncPicsBox'))!=='none','★★★開き直しても出たまま');
  await setRare(false);
  const v=await p.evaluate((CFG)=>({ body:document.body.classList.contains('rare-on'),
    saved:(JSON.parse(localStorage.getItem(CFG)||'{}')||{}).uiShowRare }),CFG);
  ok(!v.body&&v.saved===false&&(await disp('syncPicsBox'))==='none'&&(await disp('dpTenGo'))==='none','★★切にすると隠れる');
}

console.log('=== ③ 「英語タイトルを作る」を隠しても行き止まりにしない ===');
{
  await p.evaluate(()=>{ switchTab('P'); $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(120);
  ok(!(await seen('dpTenGo')),'★★ボタンは見えない');
  await p.fill('#dpJan',NONE);
  await p.waitForTimeout(350);
  const t=await p.evaluate(()=>({ note:$('dpJanNote').textContent, look:window.__look.slice() }));
  console.log('   案内：'+t.note);
  ok(t.look.indexOf(NONE)>=0&&/見つかりませんでした/.test(t.note),'Amazon に無い JAN を引いた');
  ok(/商品名（日本語）を手で入れてください/.test(t.note)&&/④/.test(t.note)&&!/「英語タイトルを作る」/.test(t.note),
     '★★★案内は、隠したボタンを指さない（商品名を手で入れる → ④で作る）');
  /* 商品名・仕入れ値・カテゴリを入れて④。英題が空なら商品名から作る。 */
  await p.evaluate(()=>{
    $('dpName').value='テスト パズル 限定版 Switch'; $('dpName').dispatchEvent(new Event('input',{bubbles:true}));
    $('dpCost').value='1000'; $('dpCost').dispatchEvent(new Event('input',{bubbles:true}));
    const c=$('dpCat'); if(!String(c.value||'').trim()){
      const o=Array.prototype.filter.call(c.options,(x)=>x.value==='139973')[0]||Array.prototype.filter.call(c.options,(x)=>x.value)[0];
      if(o){ c.value=o.value; c.dispatchEvent(new Event('change',{bubbles:true})); } }
  });
  await p.click('#dpMake');
  await p.waitForFunction(()=>!dp.busy&&/作りました|作れませんでした|入れてください|⚠/.test($('dpMakeNote').textContent),null,{timeout:8000});
  const u=await p.evaluate(()=>({ ten:$('dpTen').value, n:window.__titles.length, note:$('dpMakeNote').textContent, cat:$('dpCat').value }));
  console.log('   '+JSON.stringify(u));
  ok(u.n===1&&/Test Puzzle Game/.test(u.ten)&&/作りました/.test(u.note),'★★★④「英題・出品文・値段を作る」で英題ができる（ボタンなしで）');
  /* 作り直し：英語タイトルの欄を空にして④。 */
  await p.fill('#dpTen','');
  await p.click('#dpMake');
  await p.waitForFunction(()=>!dp.busy&&window.__titles.length>=2,null,{timeout:8000});
  await p.waitForTimeout(150);
  const w=await p.evaluate(()=>({ ten:$('dpTen').value, n:window.__titles.length }));
  ok(w.n===2&&/Test Puzzle Game/.test(w.ten),'★★★作り直しは、英語タイトルの欄を空にして④');
  const how=await p.evaluate(()=>{ const d=document.querySelector('details[data-exp="dpHow"]'); return d?d.textContent:''; });
  ok(/欄を空にして④/.test(how),'★作り直し方は「説明」に書いてある');
  /* 出しているときは、今までどおりボタンを案内する。 */
  await setRare(true);
  await p.evaluate(()=>{ dpReset&&dpReset(); });
  await p.waitForTimeout(80);
  await p.fill('#dpJan',NONE);
  await p.waitForTimeout(350);
  const x=await p.evaluate(()=>$('dpJanNote').textContent);
  ok(/「英語タイトルを作る」/.test(x),'★出しているときは、今までどおり「英語タイトルを作る」を案内');
  await setRare(false);
}

console.log('=== ④ 出品CSV：出品済みの直しの道具は「そのほかの操作」に畳む ===');
{
  await p.evaluate(()=>{
    try{ localStorage.removeItem(TF_KEY); }catch(e){} tfRows=[];
    $('csvTitleKey').value='T';
    csvList=[{ id:'own1', src:'mw', sku:'', jan:'4900000000001', asin:'', titleJa:'ハズビン・ホテル アラスター フィギュア',
      titleEn:'Banpresto Hazbin Hotel Alastor Figure', cat:'261055', catFixed:true, condId:1000,
      specs:{ brand:'Banpresto', franchise:'Hazbin Hotel', character:'Alastor', origin:'China', originManual:true },
      buySource:'mw', dropship:true, itemId:'111', pics:[], qty:1 }];
    csvSaveList(); switchTab('D'); csvRender(); tfRender();
    const d=$('csvFixBox'); if(d.open)d.open=false;
  });
  await openCsvBoxes(p);
  await p.waitForTimeout(120);
  const t=await p.evaluate(()=>{ const d=$('csvFixBox');
    return { is:!!d&&d.tagName==='DETAILS'&&d.classList.contains('exp')&&d.classList.contains('grp')&&d.classList.contains('admcfg'),
      open:d.open, sum:d.querySelector('summary').textContent, h:Math.round(d.getBoundingClientRect().height),
      has:['csvPackBox','tfBox','csvPicSqBox'].every((id)=>d.contains($(id))),
      btn:['csvPackFind','csvPackRun','tfPick','tfCsv','csvPicSqFind','csvPicSqRun'].filter((id)=>!$(id)),
      n:$('csvFixN').textContent }; });
  console.log('   '+JSON.stringify({ open:t.open, h:t.h, sum:t.sum }));
  ok(t.is&&t.has&&/そのほかの操作/.test(t.sum),'★★★3つの道具（発送の文・英題の作り直し・横長の写真）を「そのほかの操作」にまとめた');
  ok(t.open===false&&t.h<70,'★★★既定は畳んである（見出しの1行だけ）');
  ok(t.btn.length===0,'★★中のボタンは残っている'+(t.btn.length?('：'+t.btn.join('／')):''));
  ok(!(await seen('tfPick'))&&!(await seen('csvPackFind'))&&!(await seen('csvPicSqFind')),'★★畳んでいるあいだ、中のボタンは見えない');
  ok(t.n==='','一覧が空なら、見出しに件数は出さない');
  await p.click('#csvFixBox > summary');
  await p.waitForTimeout(200);
  const u=await p.evaluate(()=>({ open:$('csvFixBox').open, st:(JSON.parse(localStorage.getItem('pj:exp:v1')||'{}')||{}).csvFixTools }));
  ok(u.open&&(await seen('tfPick'))&&(await seen('csvPackFind'))&&(await seen('csvPicSqFind')),'★★★見出しを押すと開いて、3つとも使える');
  ok(u.st===1,'開いたことは端末が覚える（今までの「説明」と同じ仕組み）');
  await p.click('#csvFixBox > summary');
  await p.waitForTimeout(200);
  ok(!(await p.evaluate(()=>$('csvFixBox').open)),'もう一度押すと畳む');
  /* カードの「英題を作り直す」→ 自動で開く。 */
  await p.evaluate(()=>{ tfAddRow('own1'); });
  await p.waitForFunction(()=>tfRows.length===1&&tfRows[0].st!=='wait',null,{timeout:8000});
  await p.waitForTimeout(150);
  const v=await p.evaluate(()=>({ open:$('csvFixBox').open, n:$('csvFixN').textContent, list:$('tfList').textContent.length }));
  ok(v.open&&(await seen('tfList')),'★★★行のカードの「英題を作り直す」を押すと、自動で開いて一覧が見える');
  ok(/英題の作り直しの一覧 1件/.test(v.n),'★★一覧が残っていれば、見出しに件数を出す（畳んでも気づける）');
  /* 作業者の端末では出さない（管理者だけ＝今までどおり）。 */
  const s=await p.evaluate(()=>{ syncRole='staff'; roleApply(); const r=getComputedStyle($('csvFixBox')).display;
    syncRole='admin'; roleApply(); return { staff:r, admin:getComputedStyle($('csvFixBox')).display }; });
  ok(s.staff==='none'&&s.admin!=='none','★★作業者の端末では出さない（管理者だけ・今までどおり）');
  await p.evaluate(()=>{ tfRows=[]; tfSave(); tfRender(); });
  ok((await p.evaluate(()=>$('csvFixN').textContent))==='','一覧を消すと件数も消える');
}

console.log('=== ⑤ 定期の出品が使う部品は、隠した欄・畳んだ欄の中に無い ===');
{
  const t=await p.evaluate(()=>{
    const names=['csvMwLoad','mwPicIn','mwPicTake','csvMwPush','csvMwCatNote','csvGenAll','csvExport','csvExportPick','csvMwMkt',
                 'csvOsAll','csvOsOnly','csvMwFile','mwTopImport'];
    const miss=[], hid=[];
    names.forEach((n)=>{
      const el=document.getElementById(n);
      let fn=false; try{ fn=(typeof (0,eval)(n)==='function'); }catch(e){}
      if(!el&&!fn)miss.push(n);
      if(el&&(el.closest('.rare')||el.closest('#csvFixBox')))hid.push(n);
    });
    const fns=['mwNoGateOn','mwMktJudge','mwRec','mwPicNgOf','csvDeleteRows','csvPageGo','csvSaveList','ebCatOf','syncUrl','syncApiKey','mwPost','mwGet']
      .filter((n)=>{ try{ return typeof (0,eval)(n)!=='function'; }catch(e){ return true; } });
    return { miss, hid, fns, rare:document.querySelectorAll('.rare').length };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.miss.length===0&&t.fns.length===0,'★★★定期の出品・毎日のまとめが使う部品と関数は残っている');
  ok(t.hid.length===0,'★★★それらは、隠した欄・畳んだ欄の中に入っていない');
  ok(t.rare===3,'★隠す印（.rare）を付けたのは3か所だけ');
}

console.log('=== ⑥ 「無在庫の上限」の既定は 0（上限なし）・前の既定 20 は1回だけ 0 に直す ===');
{
  ok(fresh0.max==='0','★★★何も控えていない端末：既定は 0（上限なし）');
  ok(fresh0.saved===null,'★何も控えていない端末には、開いただけでは書かない');
  const z=await p.evaluate(()=>({ n:syncDropMax(), over:syncDropOver(),
    note:($('syncDropMax').closest('.row').nextElementSibling||{}).textContent||'' }));
  ok(z.n===0&&z.over===false,'★★0 のときは上限なし（警告を出さない・出品リストに入れるのも止めない）');
  ok(/0 で上限なし（既定）/.test(z.note)&&/この端末だけ/.test(z.note),'★欄の説明（0 で上限なし・この端末だけの設定）');
  const reopen=async(o)=>{
    await p.evaluate(({CFG,o})=>{ if(o===null)localStorage.removeItem(CFG); else localStorage.setItem(CFG,JSON.stringify(o)); },{CFG,o});
    await p.reload(); await p.waitForTimeout(250);
    return p.evaluate((CFG)=>({ max:$('syncDropMax').value, o:JSON.parse(localStorage.getItem(CFG)||'null') }),CFG);
  };
  /* iPhone：前の既定 20 を控えている。 */
  const a=await reopen({ syncDropMax:'20', csvDispatch:'3' });
  console.log('   20 を控えていた端末 → '+JSON.stringify({ max:a.max, saved:a.o&&a.o.syncDropMax, mark:a.o&&a.o.dropMax0, other:a.o&&a.o.csvDispatch }));
  ok(a.max==='0'&&a.o.syncDropMax==='0','★★★前の既定 20 を控えていた端末は 0 に直る');
  ok(a.o.dropMax0===1&&a.o.csvDispatch==='3','★★直した印を付ける・ほかの設定は変えない');
  const over=await p.evaluate(()=>({ n:syncDropMax(), over:syncDropOver() }));
  ok(over.n===0&&over.over===false,'★★★「上限 20件を超えています」は出なくなる');
  /* 直したあとに自分で 20 を入れたら、そのまま。 */
  await p.evaluate(()=>{ $('syncDropMax').value='20'; csvSaveCfg(); });
  await p.reload(); await p.waitForTimeout(250);
  const b=await p.evaluate((CFG)=>({ max:$('syncDropMax').value, o:JSON.parse(localStorage.getItem(CFG)||'null') }),CFG);
  ok(b.max==='20'&&b.o.syncDropMax==='20','★★★直したあとに自分で入れた 20 は変えない（1回だけ）');
  /* 作業用PC：200 を入れてある。 */
  const c=await reopen({ syncDropMax:'200' });
  ok(c.max==='200'&&c.o.syncDropMax==='200'&&c.o.dropMax0===1,'★★★ほかの値（作業用PCの 200）は変えない（印だけ付ける）');
  await p.evaluate(()=>{ $('syncDropMax').value='20'; csvSaveCfg(); });
  await p.reload(); await p.waitForTimeout(250);
  const d=await p.evaluate(()=>$('syncDropMax').value);
  ok(d==='20','★★その端末であとから 20 にしても、0 に戻さない');
  /* 新しい端末で、最初に自分で 20 を入れた場合。 */
  await reopen(null);
  await p.evaluate(()=>{ $('syncDropMax').value='20'; csvSaveCfg(); });
  await p.reload(); await p.waitForTimeout(250);
  const e=await p.evaluate(()=>$('syncDropMax').value);
  ok(e==='20','★★新しい端末で最初に入れた 20 も、そのまま');
  /* 上限を入れてあれば、今までどおり警告の判定は働く。 */
  const f=await p.evaluate(()=>{ $('syncDropMax').value='5'; return { n:syncDropMax(), fn:typeof syncDropOver==='function' }; });
  ok(f.n===5&&f.fn,'上限を入れれば、今までどおり働く');
}
await T.done();
})();
