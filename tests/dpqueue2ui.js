/* 画面：スマホで出品の出品待ちの流れ（8.190・カジの依頼）

   依頼：
   ・1品ごとの確認をやめる。「出品待ちに入れる」で、確認を挟まずにそのまま ⑤ 出品待ちに入れる。
     足りないもの（写真なし・英題なし・Platform の食い違いなど）があるときだけ、入れる前にその場で知らせる
   ・⑤ 出品待ちのカード：1枚目の写真・英題・売値・利益・形式（固定／オークション）を小さく。タップで詳細
     （写真全部・英題・説明文・Item specifics・送り方・売値・最低売値・利益の内訳・出品手数料の見込み）。「直す」「待ちから外す」
   ・確かめ直し（エラーと手数料）は「まとめて出品する（N件）」のときに1件ずつ（今までどおり）
   ・API で出品したら Item ID を行に控え、出品済みのカードに「Item ID …」と eBay の出品ページへのリンク
   ・（確かめたこと）API で出した行は、アップロード結果を取り込まなくても販売連携・在庫の連携が動く。名簿を送るときに
     まだ出品していない品・オークションは送らず、出品した品の手元在庫の印を下ろさない
   **実際の出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の出品待ちの流れ（8.190）');
const ok = T.ok;
const A='4580590204010', B='4580590204027', C='4580590204034', D='4580590204041', P='4580590204058';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='';
  window.__verify=[]; window.__add=[]; window.__lists=[]; window.__n=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body); window.__n++;
      return res({ ok:true, draft:('D'+body.jan+'N'+window.__n).padEnd(32,'0').slice(0,32), eps:[], fee_total:0.35,
        fee_list:[{ name:'InsertionFee', usd:0.35 },{ name:'ListingFee', usd:0 }], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body);
      const id='2567'+String(1000000+window.__add.length).slice(1)+body.draft.slice(11,14);
      return res({ ok:true, draft:body.draft, item_id:id, url:'https://www.ebay.com/itm/'+id, warnings:[] }); }
    if(/\/listings/.test(url)){ window.__lists.push(body); return res({ ok:true, accepted:(body.items||[]).length, rejected:0 }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  /* 1品を作る（引けた品は look に ASIN）。 */
  window.__mk=(jan,o)=>{
    o=o||{};
    dpReset(); dp.jan=jan; dp.look=o.look||{ ok:true, found:false }; $('dpJan').value=dp.look.found?'':jan;
    $('dpName').value=o.name||('テストの品 '+jan); $('dpCost').value=String(o.cost||1500); $('dpCond').value='N';
    dpCatOpts(o.cat||'261055'); $('dpCat').value=o.cat||'261055'; $('dpGram').value='200';
    $('dpTen').value=o.ten||('Test Figure '+jan+' Japan');
    dp.pics=(o.pics||[]).map(window.__pic); dpPicRender(); dpMakeGo();
    const r=dpRow(); r.specs.origin='China'; r.descHtml=csvDescFor(r); if(o.fmt==='auction'){ r.dpFmt='auction'; r.dpBin=0; } csvSaveList(); dpEditRender();
    return r.id;
  };
  window.__pic=(k)=>({ url:'https://img.example/i/20261207/'+k+'.jpg', key:k, w:1600, h:1600 });
});
await p.waitForTimeout(100);
const qd=()=>p.evaluate(()=>{ const d=$('pjLight'); return d&&d.style.display==='block'?d:null; }).then((x)=>!!x);

console.log('=== ① 2品を出品待ちに入れる：確認の画面は出ない ===');
const ids={};
{
  ids.A=await p.evaluate(({A})=>window.__mk(A,{ look:{ ok:true, found:true, asin:'B0TESTA001', name:'テストの品 A', gram:200 }, pics:['a1','a2','a3'] }),{ A });
  const b0=await p.evaluate(()=>({ lbl:$('dpVerify').textContent, v:$('dpVerify').style.display }));
  ok(b0.lbl==='出品待ちに入れる'&&b0.v==='','★★ボタンは「出品待ちに入れる」');
  await p.click('#dpVerify');
  const a=await p.evaluate(()=>({ q:dpQueueRows().length, ver:window.__verify.length, conf:$('dpConfirm').innerHTML, res:$('dpResult').textContent, v:$('dpVerify').style.display,
    row:dp.rowId, jan:$('dpJan').value, name:$('dpName').value }));
  ok(a.q===1&&a.ver===0&&a.conf===''&&/出品待ちに入れました（いま 1件/.test(a.res),'★★★確認を挟まずにそのまま出品待ちに入る（eBay の確かめ＝Verify は呼ばない・確認の画面は出ない）');
  ok(a.v==='none'&&a.row===''&&a.jan===''&&a.name===''&&/入力を空にしました/.test(a.res),'8.202 入れたら入力を空にする（ボタンは消え、知らせは出したまま）');
  ids.C=await p.evaluate(({C})=>window.__mk(C,{ look:{ ok:true, found:true, asin:'B0TESTC003', name:'テストの品 C', gram:200 }, pics:['c1','c2'], fmt:'auction' }),{ C });
  await p.click('#dpVerify');
  ids.B=await p.evaluate(({B})=>window.__mk(B,{ pics:['b1'] }),{ B });
  await p.click('#dpVerify');
  const b=await p.evaluate(()=>({ q:dpQueueRows().length, ver:window.__verify.length, add:window.__add.length, top:$('dpQTop').textContent, all:($('dpQAll')||{}).textContent }));
  ok(b.q===3&&b.ver===0&&b.add===0&&/出品待ち 3件/.test(b.top)&&b.all==='まとめて出品する（3件）','★★3品（固定・オークション・JAN だけの品）を待ちに入れても確認は1回も出ない・まだ出品しない');
}

console.log('=== ② 出品待ちのカード（1枚目の写真・英題・形式・売値・利益）===');
{
  const c=await p.evaluate(({A,C})=>{
    const card=(id)=>$('dpQueue').querySelector('[data-dpqopen="'+id+'"]');
    const ra=csvRowById(window.__ids.A), rc=csvRowById(window.__ids.C);
    const ca=card(ra.id), cc=card(rc.id);
    const pa=dpProfitAt(ra,dpBase(ra).price), pc=dpProfitAt(rc,dpAucOf(rc,dpBase(rc)).start);
    return { n:$('dpQueue').querySelectorAll('[data-dpqopen]').length, imgA:ca.querySelector('img').getAttribute('src'), txtA:ca.textContent, txtC:cc.textContent,
      fmtA:ca.querySelector('[data-dpqfmt]').textContent, fmtC:cc.querySelector('[data-dpqfmt]').textContent,
      profA:+ca.querySelector('[data-dpqprof]').getAttribute('data-dpqprof'), pa:pa.yen, profC:+cc.querySelector('[data-dpqprof]').getAttribute('data-dpqprof'), pc:pc.yen,
      priceA:dpBase(ra).price.toFixed(2), startC:dpAucOf(rc,dpBase(rc)).start.toFixed(2), role:ca.getAttribute('role'), aria:ca.getAttribute('aria-label'),
      btn:ca.querySelectorAll('button').length, h:Math.round(ca.getBoundingClientRect().height) };
  },{ A, C }).catch(async()=>{ await p.evaluate((ids)=>{ window.__ids=ids; },ids); return null; });
  let r=c;
  if(!r){ r=await p.evaluate(()=>{
    const card=(id)=>$('dpQueue').querySelector('[data-dpqopen="'+id+'"]');
    const ra=csvRowById(window.__ids.A), rc=csvRowById(window.__ids.C);
    const ca=card(ra.id), cc=card(rc.id);
    const pa=dpProfitAt(ra,dpBase(ra).price), pc=dpProfitAt(rc,dpAucOf(rc,dpBase(rc)).start);
    return { n:$('dpQueue').querySelectorAll('[data-dpqopen]').length, imgA:ca.querySelector('img').getAttribute('src'), txtA:ca.textContent, txtC:cc.textContent,
      fmtA:ca.querySelector('[data-dpqfmt]').textContent, fmtC:cc.querySelector('[data-dpqfmt]').textContent,
      profA:+ca.querySelector('[data-dpqprof]').getAttribute('data-dpqprof'), pa:pa.yen, profC:+cc.querySelector('[data-dpqprof]').getAttribute('data-dpqprof'), pc:pc.yen,
      priceA:dpBase(ra).price.toFixed(2), startC:dpAucOf(rc,dpBase(rc)).start.toFixed(2), role:ca.getAttribute('role'), aria:ca.getAttribute('aria-label'),
      btn:ca.querySelectorAll('button').length, h:Math.round(ca.getBoundingClientRect().height) };
  }); }
  console.log('   '+JSON.stringify({ txtA:r.txtA, txtC:r.txtC, h:r.h }));
  ok(r.n===3&&/a1\.jpg$/.test(r.imgA),'★★カードに1枚目の写真');
  ok(/Test Figure 4580590204010 Japan/.test(r.txtA),'★英題');
  ok(r.fmtA==='固定'&&r.fmtC==='オークション','★★形式（固定／オークション）');
  ok(r.txtA.indexOf('売値 $'+r.priceA)>=0&&r.txtC.indexOf('開始 $'+r.startC)>=0,'★★売値（オークションは開始価格）');
  ok(r.profA===r.pa&&r.profC===r.pc&&/利益 ¥/.test(r.txtA),'★★利益（売値のとき・オークションは開始価格で落札したとき。eBay タブと同じ式）');
  ok(r.role==='button'&&/詳細を開く/.test(r.aria)&&r.btn===0&&r.h<=110,'カードは小さく、全体がボタン（タップで詳細・読み上げ「詳細を開く」）');
}

console.log('=== ③ カードをタップ → 詳細（写真・英題・説明文・Item specifics・送り方・値段・利益の内訳・手数料）===');
{
  await p.click('#dpQueue [data-dpqopen="'+ids.A+'"]');
  for(let k=0;k<30&&!(await p.evaluate(()=>{ const f=$('dpQDDesc'); return !!(f&&f.contentDocument&&f.contentDocument.body&&f.contentDocument.body.textContent.trim()); }));k++)await p.waitForTimeout(50);
  const d=await p.evaluate(()=>{
    const r=csvRowById(window.__ids.A), o=dpCols(r), keys=Object.keys(o).filter((k)=>/^\*?C:/.test(k));
    const f=$('dpQDDesc'), body=f&&f.contentDocument&&f.contentDocument.body;
    const bk={}; [].slice.call(document.querySelectorAll('#dpProfBreak [data-dpbk]')).forEach((tr)=>{ const m=/(−?)¥([\d,]+)/.exec(tr.lastElementChild.textContent); bk[tr.getAttribute('data-dpbk')]=m?((m[1]?-1:1)*+m[2].replace(/,/g,'')):null; });
    return { shown:$('pjLight').style.display, kind:$('dpQD').getAttribute('data-kind'), pics:document.querySelectorAll('#dpQD [data-dpqpic]').length,
      title:$('dpQDTitle').textContent, en:r.titleEn, desc:body?body.textContent:'', descSrc:!!(f&&f.getAttribute('srcdoc')), sandbox:f&&f.getAttribute('sandbox'),
      specRows:$('dpQDSpecs').querySelectorAll('tr').length, keys:keys.length, spec0:$('dpQDSpecs').textContent,
      ship:$('dpQDShip').textContent, pol:String(o.ShippingProfileName||''), price:$('dpQDPrice').textContent, p:dpBase(r).price.toFixed(2), fl:dpBase(r).fl.toFixed(2),
      bk, prof:dpProfitAt(r,dpBase(r).price).yen, fee:$('dpFee').textContent, edit:!!$('dpQDEdit'), off:!!$('dpQDOff'), all:$('dpQD').textContent };
  });
  console.log('   '+JSON.stringify({ bk:d.bk, fee:d.fee.slice(0,60), ship:d.ship, desc:d.desc.slice(0,160) }));
  ok(d.shown==='block'&&d.kind==='q','★★★カードをタップすると詳細が開く');
  ok(d.pics===3,'★★写真は全部（3枚）');
  ok(d.title===d.en,'★英題');
  ok(d.descSrc&&d.sandbox==='allow-same-origin'&&/Test Figure 4580590204010 Japan/.test(d.desc),'★★★説明文（eBay に出す本文）が見える（作り物の中で・スクリプトは動かさない）');
  ok(d.specRows===d.keys&&d.keys>=3&&/Origin|Country/.test(d.spec0),'★★Item specifics（全項目）');
  ok(d.ship.indexOf(d.pol)>=0&&/送料の重さ/.test(d.ship),'★送り方（配送ポリシー）');
  ok(d.price.indexOf('売値 $'+d.p)>=0&&d.price.indexOf('最低売値 $'+d.fl)>=0,'★★売値・最低売値');
  const sum=d.bk.gross+d.bk.fee+(d.bk.fx||0)+(d.bk.duty||0)+d.bk.ship+(d.bk.pack||0)+d.bk.cost;
  ok(d.bk.profit===d.prof&&Math.abs(sum-d.bk.profit)<=3,'★★★利益の内訳（売値 − 手数料・広告費 − 送料 − 仕入れ値 … ＝ 利益。カードと同じ額）');
  ok(/まだ eBay で確かめていません/.test(d.fee),'★出品手数料の見込み（まだ確かめていないときはそう出す・まとめて出品のときに確かめる）');
  ok(d.edit&&d.off,'★★「直す」「待ちから外す」');
  ok(!/卸値|仕入先/.test(d.all),'詳細に仕入れ元の情報は出さない');
  /* 写真を大きく → 戻る。 */
  await p.click('#dpQD [data-dpqpic="2"]');
  const z=await p.evaluate(()=>({ img:$('pjLight').querySelector('img').getAttribute('src'), back:!!$('dpQPicBack'), t:$('pjLight').textContent }));
  ok(/a3\.jpg$/.test(z.img)&&z.back&&/3枚目/.test(z.t),'写真をタップすると大きく見られる');
  await p.click('#dpQPicBack');
  ok(await p.evaluate(()=>!!$('dpQD')&&$('dpQD').getAttribute('data-id')===window.__ids.A),'「← 詳細にもどる」で詳細に戻る');
}

console.log('=== ④ 詳細の「直す」：その品の入力に戻る（待ちに入ったまま）===');
{
  /* いま上で開いているのは B（JAN だけの品）。A の詳細から「直す」。 */
  await p.click('#dpQDEdit');
  await p.waitForTimeout(100);
  const e=await p.evaluate(()=>{ const r=csvRowById(window.__ids.A);
    return { open:dp.rowId===r.id, shown:$('pjLight').style.display, name:$('dpName').value, cost:$('dpCost').value, ten:$('dpTen').value, en:r.titleEn,
      pics:dp.pics.map((x)=>x.key).join(), jan:dp.jan, inp:$('dpJan').value, look:$('dpLook').textContent, q:!!r.dpQueued, note:($('dpQueuedNote')||{}).textContent||'',
      jn:$('dpJanNote').textContent, sku:r.sku, v:$('dpVerify').style.display, edit:!!$('dpPrice') }; });
  console.log('   '+JSON.stringify({ name:e.name, pics:e.pics, inp:e.inp, look:e.look.slice(0,60), jn:e.jn }));
  ok(e.open&&e.shown==='none','★★★「直す」で詳細を閉じて、その品を上の入力に開く');
  ok(e.name==='テストの品 '+A&&e.cost==='1500'&&e.ten===e.en&&e.pics==='a1,a2,a3'&&e.jan===A,'★★入力（商品名・仕入れ値・英語タイトル・写真・JAN）がその品になる');
  ok(e.inp===''&&/JAN 4580590204010　ASIN B0TESTA001/.test(e.look),'JAN は ASIN の左に（8.189 と同じ）');
  ok(e.q&&/出品待ち/.test(e.note)&&e.v==='none'&&e.edit,'★待ちに入ったまま直せる（④ の値段の欄が使える）');
  /* 売値を直す → カードにも出る。「作る」を押し直しても SKU は同じ（ASIN を行に控えてある）。 */
  await p.evaluate(()=>{ $('dpPrice').value='59.00'; $('dpPrice').dispatchEvent(new Event('change')); });
  const c=await p.evaluate(()=>$('dpQueue').querySelector('[data-dpqopen="'+window.__ids.A+'"]').textContent);
  ok(/売値 \$59\.00/.test(c),'★★直した売値がカードに出る（直した中身で出品する）');
  const sku0=e.sku;
  await p.evaluate(()=>{ dpMakeGo(); });
  await p.waitForTimeout(100);
  const s=await p.evaluate(()=>({ sku:csvRowById(window.__ids.A).sku, asin:csvRowById(window.__ids.A).asin, n:csvList.filter((r)=>r.src==='direct').length }));
  ok(s.sku===sku0&&s.asin==='B0TESTA001'&&s.n===3,'★★開き直して「作る」を押しても同じ行・同じ SKU（ASIN を取り違えない・行が増えない）');
}

console.log('=== ⑤ 待ちから外す・出品待ちに戻す ===');
{
  await p.click('#dpQueue [data-dpqopen="'+ids.B+'"]');
  await p.click('#dpQDOff');
  const a=await p.evaluate(()=>({ q:dpQueueRows().length, kind:$('dpQD').getAttribute('data-kind'), back:!!$('dpQDBack'), off:$('dpQOff').querySelectorAll('[data-dpqopen]').length, row:!!csvRowById(window.__ids.B) }));
  ok(a.q===2&&a.kind==='off'&&a.back&&a.off===1&&a.row,'★★「待ちから外す」で待ちから外れる（行は出品リストに残る・「待ちから外した品」に出る）');
  await p.click('#dpQDBack');
  const b=await p.evaluate(()=>({ q:dpQueueRows().length, kind:$('dpQD').getAttribute('data-kind'), off:$('dpQOff').querySelectorAll('[data-dpqopen]').length }));
  ok(b.q===3&&b.kind==='q'&&b.off===0,'★「出品待ちに戻す」で戻せる');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ⑥ 足りないものがあるときだけ、入れる前にその場で知らせる ===');
{
  await p.evaluate(({D})=>window.__mk(D,{ pics:[] }),{ D });
  const a0=await p.evaluate(()=>({ v:$('dpVerify').style.display, ng:$('dpVerify').getAttribute('data-ng') }));
  await p.click('#dpVerify');
  const a=await p.evaluate(()=>({ q:dpQueueRows().length, ng:($('dpQAddNg')||{}).textContent||'', ver:window.__verify.length }));
  ok(a0.v===''&&a0.ng==='1'&&a.q===3&&/出品待ちに入れられません/.test(a.ng)&&/写真なし/.test(a.ng)&&a.ver===0,'★★★写真なし：入れずにボタンの下に知らせる');
  await p.evaluate(()=>{ const r=dpRow(); r.titleEn=''; r.descHtml=''; dp.pics=[window.__pic('d1')]; dpPicRender(); csvSaveList(); dpEditRender(); });
  await p.click('#dpVerify');
  const b=await p.evaluate(()=>({ q:dpQueueRows().length, ng:($('dpQAddNg')||{}).textContent||'' }));
  ok(b.q===3&&/英題なし/.test(b.ng)&&!/写真なし/.test(b.ng),'★★英題なし：入れずに知らせる');
  /* Platform が Amazon の機種と違う（止めはしない）：知らせて「このまま出品待ちに入れる」。 */
  await p.evaluate(({P})=>{ window.__mk(P,{ cat:'139973', look:{ ok:true, found:true, asin:'B0GAMEP005', name:'テストのゲーム', gram:150, plat_texts:[{ src:'attr', key:'platform', text:'PlayStation 3' }] },
    pics:['p1'], ten:'Test Game Japan Import', name:'テストのゲーム' });
    const r=dpRow(); r.specs.gameName='Test Game'; r.descHtml=csvDescFor(r); const o=dpCols(r), pc=dpPlatCol(o); r.dpSpec=r.dpSpec||{}; r.dpSpec[pc]='Sony PlayStation 4'; csvSaveList(); dpEditRender(); },{ P });
  const c0=await p.evaluate(()=>({ iss:dpIssuesOf(dpRow()), plat:dpCols(dpRow())[dpPlatCol(dpCols(dpRow()))] }));
  console.log('   '+JSON.stringify(c0));
  await p.click('#dpVerify');
  const c=await p.evaluate(()=>({ q:dpQueueRows().length, w:($('dpQAddWarn')||{}).textContent||'' }));
  ok(c.q===3&&/Amazon の機種（Sony PlayStation 3）と違います/.test(c.w)&&/このまま出品待ちに入れる/.test(c.w),'★★Platform の食い違い（Amazon の機種と違う）：入れる前に知らせる');
  await p.click('#dpQAddForce');
  ok((await p.evaluate(()=>dpQueueRows().length))===4,'「このまま出品待ちに入れる」で入れられる');
  ok((await p.evaluate(()=>window.__verify.length))===0,'★★★ここまで eBay の確かめ（Verify）は1回も呼んでいない');
}

console.log('=== ⑦ 詳細の「手数料とエラーを eBay で確かめる」（任意・出品はしない）===');
{
  await p.click('#dpQueue [data-dpqopen="'+ids.C+'"]');
  await p.click('#dpQDVerify');
  await p.waitForTimeout(150);
  const a=await p.evaluate(()=>({ ver:window.__verify.map((b)=>b.jan), add:window.__add.length, fee:$('dpFee').textContent, chk:$('dpQDChk').textContent, draft:csvRowById(window.__ids.C).dpDraft||'' }));
  console.log('   '+JSON.stringify(a));
  ok(a.ver.join()==='4580590204034'&&a.add===0,'★押したときだけ1件確かめる（出品はしない）');
  ok(/\$0\.35/.test(a.fee)&&/InsertionFee \$0\.35/.test(a.fee)&&/eBay で確かめた額/.test(a.fee)&&/出品できます/.test(a.chk),'★★出品手数料の見込み（eBay で確かめた額）');
  ok(a.draft==='','その下書きはまとめて出品には使わない（まとめて出品のときに作り直す）');
  await p.evaluate(()=>pjLightClose());
  await p.evaluate(()=>{ const r=csvRowById(window.__ids.B); const d=$('dpQueue'); window.__x=r.id; });
  await p.click('#dpQueue [data-dpqopen="'+ids.B+'"]');
  const b=await p.evaluate(()=>$('dpFee').textContent);
  ok(/まだ eBay で確かめていません/.test(b)&&/参考：直近に確かめた品の出品手数料 \$0\.35/.test(b),'まだの品は「参考：直近に確かめた品」の額');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ⑧ まとめて出品 → Item ID を行に控え、出品済みのカードに Item ID とリンク ===');
{
  const v0=await p.evaluate(()=>window.__verify.length);
  await p.click('#dpQAll');
  await p.click('#dpQGo');
  for(let k=0;k<60&&await p.evaluate(()=>dpQ.busy);k++)await p.waitForTimeout(100);
  const a=await p.evaluate((v0)=>({ ver:window.__verify.length-v0, add:window.__add.length, q:dpQueueRows().length,
    rows:csvList.filter((r)=>r.src==='direct'&&r.itemId).map((r)=>({ jan:r.jan, id:r.itemId, fee:r.dpFee&&r.dpFee.usd })),
    cards:[].slice.call($('dpDone').querySelectorAll('[data-dpqopen]')).map((c)=>({ id:c.getAttribute('data-dpqopen'), t:c.textContent, a:(c.querySelector('a')||{}).href||'', tg:(c.querySelector('a')||{}).target||'' })),
    title:$('dpDoneTitle').style.display }),v0);
  console.log('   '+JSON.stringify({ ver:a.ver, add:a.add, rows:a.rows, card0:a.cards[0]&&a.cards[0].t }));
  ok(a.ver===4&&a.add===4&&a.q===0,'★★★まとめて出品のときに1件ずつ確かめ直して（エラーと手数料）出品（今までどおり）');
  ok(a.rows.length===4&&a.rows.every((x)=>/^2567\d+$/.test(x.id)&&x.fee===0.35),'★★返ってきた Item ID を行（SKU の行）に控える・確かめた手数料も');
  ok(a.title===''&&a.cards.length===4,'★出品済みのカード');
  const c=a.cards.filter((x)=>x.id===ids.A)[0], ra=a.rows.filter((x)=>x.jan===A)[0];
  ok(c&&c.t.indexOf('Item ID '+ra.id)>=0&&c.a==='https://www.ebay.com/itm/'+ra.id&&c.tg==='_blank','★★★出品済みのカードに「Item ID …」と eBay の出品ページへのリンク');
  /* リンクを押してもカードの詳細は開かない（リンクだけ）。 */
  const l=await p.evaluate((id)=>{ const a=$('dpDone').querySelector('[data-dpqopen="'+id+'"] a'); a.addEventListener('click',(e)=>e.preventDefault()); a.click();
    const d=$('pjLight'); return !d||d.style.display!=='block'; },ids.A);
  ok(l,'リンクを押したときは詳細を開かない');
  /* 8.219 カードの真ん中が Item ID のリンクに重なることがある（リンクは詳細を開かない）ので、左上の余白を押す。 */
  await p.click('#dpDone [data-dpqopen="'+ids.A+'"]',{ position:{ x:6, y:6 } });
  const d=await p.evaluate(()=>({ kind:$('dpQD').getAttribute('data-kind'), item:$('dpQDItem').textContent, href:$('dpQDItem').querySelector('a').href, edit:!!$('dpQDEdit'), off:!!$('dpQDOff'), fee:$('dpFee').textContent }));
  ok(d.kind==='done'&&d.item.indexOf('Item ID '+ra.id)>=0&&d.href==='https://www.ebay.com/itm/'+ra.id&&!d.edit&&!d.off,'★出品済みの詳細にも Item ID とリンク（直す・外すは無い）');
  ok(/\$0\.35/.test(d.fee),'出品手数料（まとめて出品のときに確かめた額）');
  await p.evaluate(()=>pjLightClose());
}

console.log('=== ⑨ 名簿（アップロード結果の取り込みで送るもの）：API で出した品の手元在庫の印を下ろさない ===');
{
  /* まだ出品していない品（D）と、ほかの行。「手元在庫の印」の⚙は切にしておく。 */
  await p.evaluate(()=>{ $('syncOnHand').checked=false; window.__lists=[]; syncPushRun(null,true); });
  await p.waitForTimeout(300);
  const a=await p.evaluate(()=>{ const items=[].concat(...window.__lists.map((b)=>b.items||[]));
    const by=(jan)=>items.filter((x)=>String(x.sku||'').indexOf(jan)>=0)[0]||null;
    return { n:items.length, a:by('B0TESTA001'), b:by('D-4580590204027'), c:by('B0TESTC003'), d:by('D-4580590204041'), note:$('syncPushNote').textContent,
      keyB:syncKeyOf(csvRowById(window.__ids.B)) }; });
  console.log('   '+JSON.stringify({ n:a.n, a:a.a&&{ on:a.a.on_hand, id:a.a.item_id }, b:a.b&&{ on:a.b.on_hand }, c:!!a.c, d:!!a.d, keyB:a.keyB }));
  ok(a.a&&a.a.on_hand===true&&/^2567/.test(a.a.item_id)&&a.a.custom_label===a.a.sku,'★★★出品した固定価格の品は手元在庫のまま送る（⚙が切でも印を下ろさない・ItemID つき）');
  ok(a.b&&a.b.on_hand===true&&a.keyB==='J4580590204027|new','★★JAN だけの品も pj-sync と同じ見かけの ASIN（J<JAN>）で手元在庫のまま');
  ok(!a.c,'★★オークションは名簿に入れない（価格の元データに入れない決まり・8.181）');
  ok(!a.d&&/まだ出品していない品・オークション 2件は送っていません/.test(a.note),'★まだ出品していない品は送らない（記録に件数）');
}
ok((await p.evaluate(()=>window.__add.length))===4,'（作り物の pj-sync だけ。実際の eBay には何も送っていない）');
await T.done();
})();
