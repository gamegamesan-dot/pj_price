/* 画面：アメリカの関税が高い種類（ポーチ類）の出品（8.128・カジの依頼）

   ポーチ類（eBay カテゴリ 171831・中国製の布製ケース）は、アメリカの関税が約55%。
   ・新しく出品するポーチ（MW 無在庫の行）は、配送ポリシー「W2000-MW-POUCH」（US $25／$45）で出す
   ・値付けは「送料25ドル＋値上げ分 ≧ 売値×55%＋3ドル」を満たす売値にする（値上げ分＝いつもの売値に足すぶん）
   ・満たせない商品は出品しない（決まりの売値が相場の115%を超える・相場に合わせると満たせない）
   ・ほかのカテゴリの行・MW 無在庫でない行は、今までどおり
   決まりは shared/dutyrule.js（pj-sync と同じ）。表は⚙ dutyKinds。 */
const { harness, openCsvBoxes } = require('./lib');
const T = harness('画面：関税の高い種類（ポーチ類）の出品（8.128）');
const ok = T.ok;
(async()=>{
const p=await T.open();
/* 8.256 見本がポーチ・カードケースなので「新しい出品を止める」は切って試す（止まることは caseholdui.js）。 */
await p.evaluate(()=>{ $('dutyCaseHold').value='off'; });
/* 8.195 ⚙「相場を見ずに出す」（既定オン）。この試験は「切」＝相場の115%で止める今までの決まりを確かめる。 */
await p.evaluate(()=>{ const el=$('mwNoGate'); if(el)el.checked=false; });
p.on('dialog',async d=>await d.accept());
const setup=async(opt)=>await p.evaluate((opt)=>{
  $('syncApi').value='https://s.example'; $('syncKey').value='k';
  $('fx').value='160'; $('baseProfit').value='1000'; $('linkRate').value='30';
  $('shipCharge').value='15.00';
  $('csvShipProfileMw').value='W2000'; $('csvShipDaysMw').value='';
  $('csvShipProfileMw2').value='W2000-MW'; $('csvShipDaysMw2').value='6';
  $('mwShipFee').value='176'; $('syncWeight').value='400'; $('csvPackFig').value='250';
  $('dutyKinds').value=(opt&&opt.kinds)||'';
  const r={ jan:'4961818036444', sha:'M200', kishu:'ns', cond:'新品',
    name:'ホリ ポーチ for Nintendo Switch', mw_name:'ホリ ポーチ for Nintendo Switch',
    wholesale:2300, stock:5, ship_days:1, ship_text:'即日', list_price:3500,
    pics_ok:1, pics_n:1, mkt_low:(opt&&opt.mkt)||120, mkt_n:3, mkt_ship:0, mkt_at:new Date().toISOString(), asin:'' };
  mwRows=[r];
  const row=mwListRow(r,[{ url:'https://x/i/1.jpg', w:600, h:600 }],0);
  const game=mwListRow(Object.assign({},r,{ jan:'4902370550467', name:'ゲームソフト', mw_name:'ゲームソフト' }),[{ url:'https://x/i/2.jpg', w:600, h:600 }],1);
  csvList=[row,game];
  if(!row.wManual)row.weight=csvWeightFor(row);
  csvRecalc(row); csvRecalc(game);
  const before={ cat:row.cat, price:row.price, floor:row.floor, prof:csvShipProfileFor(row), start:csvStartPrice(row) };
  /* ポーチのカテゴリ（171831）に確定する。 */
  csvCatApply(row,(opt&&opt.cat)||'171831',true);
  if(opt&&opt.sold)row.sold=opt.sold;
  csvSaveList&&csvSaveList();
  return { before, row:{ cat:row.cat, price:row.price, floor:row.floor, p0:row.dutyP0, f0:row.dutyF0, dutyCat:row.dutyCat,
      prof:csvShipProfileFor(row), start:csvStartPrice(row), issues:csvIssues(row).filter((x)=>/関税/.test(x)), html:csvDutyHtml(row) },
    game:{ cat:game.cat, price:game.price, p0:game.dutyP0, prof:csvShipProfileFor(game), start:csvStartPrice(game), html:csvDutyHtml(game),
      issues:csvIssues(game).filter((x)=>/関税/.test(x)) },
    chk:csvDutyCheck(row) };
},opt||{});

console.log('=== ① ポーチ（171831）の MW 無在庫の行 ===');
let g=await setup();
console.log('   前：'+JSON.stringify(g.before));
console.log('   後：'+JSON.stringify({ price:g.row.price, floor:g.row.floor, p0:g.row.p0, f0:g.row.f0, prof:g.row.prof, start:g.row.start }));
{
  const p0=g.before.price, need=await p.evaluate((p0)=>PJ_DUTYRULE.priceOf(PJ_DUTYRULE.parse('')['171831'],p0,(13.6+1.35)/100),p0);
  ok(g.row.cat==='171831'&&g.row.dutyCat==='171831','★カテゴリを 171831 にした行');
  ok(g.row.prof==='W2000-MW-POUCH'&&g.before.prof!=='W2000-MW-POUCH','★★★配送ポリシーは「W2000-MW-POUCH」（カテゴリを変える前は MW 用のポリシー）');
  ok(g.row.p0===p0&&g.row.price===need&&g.row.price>p0,'★★★推奨売値は、いつもの売値（$'+p0+'）に値上げ分を足した額（$'+need+'）');
  ok(g.row.start===need,'★★★書き出す売値も同じ');
  const c=g.chk;
  ok(c.ok&&Math.abs(c.up-(need-p0))<0.011&&(25+c.up)*(1-0.1495)+0.005>=need*0.55+3&&Math.abs(c.fee-0.1495)<1e-9,'★★★「（送料25ドル＋値上げ分）×（1−eBay の手数料 14.95%）≧ 売値×55%＋3ドル」を満たす（値上げ分 $'+c.up+'）');
  ok(g.row.floor>g.before.floor&&g.row.f0===g.before.floor,'★★最低売値も同じ決まりで上げる（値下げ・Best Offer で決まりを割らない）');
  ok(g.row.issues.length===0,'★満たしている行は書き出せる');
  ok(/関税の高い種類/.test(g.row.html)&&/W2000-MW-POUCH/.test(g.row.html)&&/値上げ分/.test(g.row.html)&&/55%/.test(g.row.html)&&!/書き出しません/.test(g.row.html),
     '★★行に、関税の率・配送ポリシー・いつもの売値・値上げ分・売値を出す');
  ok(g.game.cat!=='171831'&&g.game.p0===undefined&&g.game.prof!=='W2000-MW-POUCH'&&g.game.html===''&&g.game.start===g.game.price&&g.game.issues.length===0,
     '★★★ほかのカテゴリの行は今までどおり（ポリシーも売値も変わらない・案内も出ない）');
}

console.log('=== ② 書き出した CSV ===');
{
  const t=await p.evaluate(()=>{
    const rows=csvList.slice(0,1).map((r)=>csvRowOut?csvRowOut(r):null);
    const o=(typeof csvEbayRow==='function')?csvEbayRow(csvList[0]):null;
    const txt=JSON.stringify(rows)+JSON.stringify(o);
    return { has:/W2000-MW-POUCH/.test(txt), fn:[typeof csvRowOut,typeof csvEbayRow].join() };
  }).catch(()=>({ has:null }));
  /* 書き出しの関数の名前に頼らず、行の値で確かめる（配送ポリシーと売値は①のとおり）。 */
  const v=await p.evaluate(()=>({ prof:csvShipProfileFor(csvList[0]), st:csvStartPrice(csvList[0]), md:csvMdPlanOf(csvList[0]) }));
  ok(v.prof==='W2000-MW-POUCH'&&v.st===g.row.start,'★★★書き出しに使う配送ポリシーと売値が、決まりのもの');
  ok(!v.md||(v.md.md_floor===g.row.floor&&v.md.md_start===g.row.start),'★自動値下げの下限も、決まりの最低売値');
}

console.log('=== ③ 満たせない商品は出品しない ===');
{
  /* 相場が安い：決まりの売値＋送料 $25 が、相場の115%を超える。 */
  const need=g.row.start;
  const sold=Math.floor((need+25)/1.15)-2;
  let h=await setup({ sold:sold });
  console.log('   相場 $'+sold+'：'+h.row.issues.join(' ／ '));
  ok(h.chk.over===true&&h.row.issues.some((x)=>/相場の115%を超えるので出品しません/.test(x)),'★★★決まりの売値が相場の115%を超える行は、書き出さない');
  ok(/出品しません/.test(h.row.html)&&/color:var\(--bad\)/.test(h.row.html),'★★行に赤で理由を出す');
  h=await setup({ sold:Math.ceil((need+25)/1.15)+5 });
  ok(h.chk.over===false&&h.row.issues.length===0,'★相場の115%以内なら出せる');
  /* 相場に合わせて出す行（売値をいつもの売値より下げる）：値上げ分が無いので、$33 より高い売値は満たせない（手数料 14.95% を入れたとき）。 */
  const t=await p.evaluate(()=>{ const r=csvList[0]; r.sold=75; r.priceMode='sold'; r.mktAuto=true;
    const st=csvStartPrice(r), c=csvDutyCheck(r);
    return { st, ok:c.ok, need:c.need, have:c.have, issues:csvIssues(r).filter((x)=>/関税/.test(x)), html:csvDutyHtml(r) }; });
  console.log('   相場で出す：売値 $'+t.st+'（送料＋値上げ分 $'+t.have+'／要る額 $'+t.need+'）');
  ok(t.st===50,'★★★相場に合わせるときに引く送料は、専用のポリシーのアメリカの送料（$75 − $25 ＝ $50）');
  ok(t.ok===false&&t.issues.some((x)=>/売値が決まりを満たしません/.test(x))&&/書き出しません/.test(t.html),'★★★相場に合わせて下げた売値が決まりを満たさない行は、書き出さない（$50：送料 $25 ＜ $50×55%＋$3）');
  const t2=await p.evaluate(()=>{ const r=csvList[0]; r.sold=64; const st=csvStartPrice(r), c=csvDutyCheck(r);
    return { st, ok:c.ok, issues:csvIssues(r).filter((x)=>/関税/.test(x)).length }; });
  ok(t2.st>=39&&t2.st<=g.row.floor+0.001&&(t2.ok?t2.issues===0:t2.issues>0),'★売値が $40 以下に収まる相場なら満たす／最低売値で止まった行は、満たさなければ止める（$'+t2.st+'）');
  /* すでに出品済みの行（ItemID あり）は、書き出しを止める理由にはしない（手で直した出品の見直しは別）。 */
  const d=await p.evaluate(()=>{ const r=csvList[0]; r.itemId='236000000001'; return csvIssues(r).filter((x)=>/関税/.test(x)).length; });
  ok(d===0,'★出品済みの行は、この理由では止めない');
}

console.log('=== ④ ⚙の表 ===');
{
  /* 率を変える：⚙の行が初期値に勝つ。 */
  let h=await setup({ kinds:'171831|W2000-MW-POUCH|25|30|3' });
  ok(h.row.price<g.row.price&&h.row.price>=h.row.p0&&/30%/.test(h.row.html),'★★⚙で率を変えると、売値が変わる（55% → 30%）');
  /* ほかの種類を足す：初期値（171831）は消えない。 */
  h=await setup({ kinds:'999999|W2000-X|20|40|2' });
  ok(h.row.prof==='W2000-MW-POUCH'&&h.row.price===g.row.price,'★★★⚙にほかの種類の行を足しても、ポーチの初期値は消えない');
  /* 決まりを止める（率0）：今までどおり。 */
  h=await setup({ kinds:'171831|||0|' });
  ok(h.row.p0===undefined&&h.row.price===h.before.price&&h.row.prof===h.before.prof&&h.row.html==='','★★率を0にすると、今までどおり（ポリシーも売値も変わらない）');
  /* ⚙を書き換えたら、出品リストを計算し直す。 */
  await setup({ kinds:'171831|||0|' });
  const t=await p.evaluate(()=>{ const a=csvList[0].price; $('dutyKinds').value=''; $('dutyKinds').dispatchEvent(new Event('change',{ bubbles:true }));
    return { a, b:csvList[0].price, p0:csvList[0].dutyP0 }; });
  ok(t.b>t.a&&t.p0===t.a,'★★★⚙の表を変えると、出品リストの売値をその場で計算し直す');
  /* MW 無在庫でない行（仕入れ済みの品など）は対象外。 */
  const n=await p.evaluate(()=>{ const r=csvList[0]; r.buySource=''; r.dropship=false; csvRecalc(r);
    return { p0:r.dutyP0, prof:csvShipProfileFor(r), html:csvDutyHtml(r) }; });
  ok(n.p0===undefined&&n.prof!=='W2000-MW-POUCH'&&n.html==='','★MW 無在庫でない行は対象にしない（配送ポリシーが MW 用のため）');
}

console.log('=== ⑤ 行の表示 ===');
{
  await setup();
  await p.evaluate(()=>{ switchTab('D'); csvRender(); });
  await openCsvBoxes(p);
  await p.waitForTimeout(200);
  const t=await p.evaluate(()=>{ const el=document.querySelector('#csvList [data-duty]'); return { has:!!el, n:document.querySelectorAll('#csvList [data-duty]').length, text:el?el.textContent:'' }; });
  console.log('   '+t.text.replace(/\s+/g,' ').slice(0,170));
  ok(t.has&&t.n===1&&/関税の高い種類/.test(t.text)&&/W2000-MW-POUCH/.test(t.text),'★★★出品リストのカードに案内が出る（ポーチの行だけ）');
}
await T.done();
})();
