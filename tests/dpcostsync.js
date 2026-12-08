/* 画面：スマホで出品で仕入れ値を変えたら売値もその場で変わる（8.201・カジの報告）

   起きたこと：値段を作ったあとに仕入れ値（dpCost）を直しても、change では dpChanged・dpSave しか動かず、
   行の r.cost は「英題・出品文・値段を作る」を押し直すまで古いまま＝売値・最低売値が前の仕入れ値のままだった。
   ・まだ出品していない行は、仕入れ値・重さ・数量を変えたらその場で行に入れ、csvRecalc → 売値・最低売値・利益を描き直す
   ・英題・出品文は作り直さない
   ・手で入れた売値・最低売値は残す。「売値は手で入れた値のままです」と「仕入れ値から計算し直す」
   ・確かめ済みの下書きは無効にする（dpChanged）
   ・出品待ちの品は、直した中身で出品される
   **出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness }=require('./lib');
const T=harness('画面：仕入れ値を変えたら売値もその場で変わる（8.201）');
const ok=T.ok;
const J='4580590204201';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k'; $('csvTitleApi').value='';
  window.__verify=[]; window.__add=[]; window.__n=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body); window.__n++;
      return res({ ok:true, draft:('D'+body.jan+'N'+window.__n).padEnd(32,'0').slice(0,32), eps:[], fee_total:0.35, fee_list:[], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body); return res({ ok:true, draft:body.draft, item_id:'256799990001', url:'https://www.ebay.com/itm/256799990001', warnings:[] }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
});
await p.evaluate((J)=>{
  dpReset(); dp.jan=J; dp.look={ ok:true, found:false }; $('dpJan').value=J;
  $('dpName').value='テストの品'; $('dpCost').value='1500'; $('dpCond').value='N'; $('dpQty').value='1';
  dpCatOpts('261055'); $('dpCat').value='261055'; $('dpGram').value='200';
  $('dpTen').value='Test Figure Cost Sync Japan';
  dp.pics=[{ url:'https://img.example/i/20261208/a.jpg', key:'a', w:1600, h:1600 }]; dpPicRender(); dpMakeGo();
  const r=dpRow(); r.specs.origin='China'; r.descHtml=csvDescFor(r); csvSaveList(); dpEditRender();
},J);
const st=()=>p.evaluate(()=>{ const r=dpRow(), o=dpCols(r);
  return { cost:r.cost, qty:r.qty, w:r.weight, wRaw:r.wRaw, price:+r.price, floor:+r.floor, title:r.titleEn, desc:r.descHtml.length,
    fPrice:+$('dpPrice').value, fFloor:+$('dpFloor').value, send:+o['*StartPrice'], sendQty:+o['*Quantity'],
    prof:($('dpProfit')||{}).textContent||'', note:($('dpManualNote')||{}).textContent||'', reset:!!$('dpPriceReset') }; });
const set=async(id,v)=>{ await p.evaluate(({id,v})=>{ $(id).value=v; $(id).dispatchEvent(new Event('change')); },{id,v}); await p.waitForTimeout(80); };

console.log('=== ① 仕入れ値を変えたら、その場で売値・最低売値・利益が変わる ===');
const a0=await st();
{
  const t0=a0.title, d0=a0.desc;
  await set('dpCost','4500');
  const a=await st();
  console.log('   1500円 → 4500円：売値 $'+a0.price+' → $'+a.price+'・最低売値 $'+a0.floor+' → $'+a.floor);
  ok(a.cost===4500&&a.price>a0.price&&a.floor>a0.floor,'★★★仕入れ値を変えたら、その場で行の仕入れ値・売値・最低売値が変わる');
  ok(Math.abs(a.fPrice-a.price)<0.01&&Math.abs(a.fFloor-a.floor)<0.01&&Math.abs(a.send-a.price)<0.01,'★★欄（売値・最低売値）と eBay に送る売値も新しい値');
  ok(/¥4,500|4500/.test(await p.evaluate(()=>$('dpEdit').textContent))&&a.prof!==a0.prof,'★利益の表示も描き直す');
  ok(a.title===t0&&a.desc===d0,'★英題・出品文は作り直さない');
}

console.log('=== ② 重さ・数量も同じように ===');
{
  const b0=await st();
  await set('dpGram','900');
  const b=await st();
  ok(b.wRaw===900&&b.w>b0.w&&b.price>b0.price,'★★重さを変えたら送料の重さ・売値が変わる');
  await set('dpQty','3');
  const c=await st();
  ok(c.qty===3&&c.sendQty===3,'★数量を変えたら eBay に送る数量も変わる');
}

console.log('=== ③ 手で入れた売値・最低売値は残す ===');
{
  await p.evaluate(()=>{ $('dpPrice').value='199.00'; $('dpPrice').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(80);
  await set('dpCost','2000');
  let t=await st();
  console.log('   '+t.note.slice(0,90));
  ok(t.cost===2000&&t.fPrice===199&&t.send===199,'★★★手で入れた売値はそのまま（仕入れ値は入る）');
  ok(/売値は手で入れた値のままです/.test(t.note)&&t.reset,'★★「売値は手で入れた値のままです」と「仕入れ値から計算し直す」');
  await p.click('#dpPriceReset'); await p.waitForTimeout(80);
  t=await st();
  ok(Math.abs(t.fPrice-t.price)<0.01&&t.send!==199&&!t.reset,'★★「仕入れ値から計算し直す」で手の値を消す');
  await p.evaluate(()=>{ $('dpFloor').value='50.00'; $('dpFloor').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(80);
  t=await st();
  ok(/最低売値は手で入れた値のままです/.test(t.note),'最低売値だけ手で入れたときも出す');
  await p.click('#dpPriceReset'); await p.waitForTimeout(80);
}

console.log('=== ④ 確かめ済みの下書きは無効にする ===');
{
  const t=await p.evaluate(()=>{ dp.draft='DRAFT000000000000000000000000001'; dp.ver={ ok:true }; $('dpCost').value='2100'; $('dpCost').dispatchEvent(new Event('change'));
    return { draft:dp.draft, ver:dp.ver, cost:dpRow().cost }; });
  ok(t.draft===null&&t.ver===null&&t.cost===2100,'★下書きを無効にする（dpChanged）');
}

let qid='';
console.log('=== ⑤ 出品待ちの品は、直した中身で出品される ===');
{
  qid=await p.evaluate(()=>dpRow().id);
  await p.click('#dpVerify'); await p.waitForTimeout(150);
  /* 8.202 入れたら入力は空になるので、「直す」と同じく開き直して仕入れ値を直す。 */
  ok(await p.evaluate((id)=>csvRowById(id).dpQueued===true&&!dp.rowId&&dpOpenRow(id)&&dpRow().dpQueued===true,qid),'出品待ちに入れた（入力は空になる）→ 開き直す');
  await set('dpCost','6000');
  const want=await p.evaluate(()=>({ price:+dpRow().price, cost:dpRow().cost }));
  await p.click('#dpQAll'); await p.waitForTimeout(100);
  await p.click('#dpQGo');
  await p.waitForFunction(()=>window.__add.length>=1,null,{ timeout:10000 });
  const t=await p.evaluate(()=>({ v:window.__verify[window.__verify.length-1], a:window.__add[0] }));
  const sent=+((t.v&&t.v.cols)||{})['*StartPrice'];
  console.log('   送った売値 $'+sent+'（仕入れ値 ¥'+want.cost+' の売値 $'+want.price+'）');
  ok(want.cost===6000&&Math.abs(sent-want.price)<0.01,'★★★出品待ちの品は、直した仕入れ値の売値で出品される');
}

console.log('=== ⑥ 出品済みの行は変えない ===');
{
  /* 8.202 出品できて失敗が0件なら入力は空になる。出品済みの行を入力欄に置いて確かめる。 */
  await p.waitForFunction(()=>!dpQ.busy,null,{ timeout:10000 });
  ok(await p.evaluate(()=>!dp.rowId),'出品できたら入力は空（8.202）');
  const t=await p.evaluate((id)=>{ dp.rowId=id; const r=dpRow(); r.itemId=r.itemId||'256799990001'; const c0=r.cost, p0=r.price;
    $('dpCost').value='9999'; $('dpCost').dispatchEvent(new Event('change')); return { same:r.cost===c0&&r.price===p0 }; },qid);
  ok(t.same,'出品済みの行は仕入れ値を変えても触らない');
}
await T.done();
})();
