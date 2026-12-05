/* 画面：会員に出す販売数の上限の「手入れ」の印と、印を付けるときの数（8.168・カジの依頼）

   ・「会員に出す」の印は、配信する品を選んだ印（数を決めた印ではない）。印を付けるだけでは手入れにならない
   ・数の欄（◯点まで）を手で直したときだけ、手入れの印（qty_hand:1）を送る → ⚙の計算し直し（8.167）で変えない
   ・「⚙の計算に戻す」で印を外す（qty_hand:0）
   ・印を付けるときの数（おすすめ値）は⚙の計算（案・自動配信と同じ式）。v419 までは「MW在庫と10点の小さいほう」 */
const { harness, openCsvBoxes } = require('./lib');
const T = harness('画面：販売数の上限の手入れの印と、印を付けるときの数（8.168）');
const ok = T.ok;
(async()=>{
const p=await T.open();
const row=(jan,stock)=>({ jan:jan, sha:'いろは商会', kishu:'NS', cond:'新品',
  mw_name:'【新品】テストのゲーム', amz_name:'テストのゲーム', asin:'B0D1GSZJ8T',
  wholesale:2000, list_price:7678, price:6000, rank:2124, rank_cat:'ゲーム',
  stock:stock, note:'', ship_text:'即日', ship_days:0, new_n:3, amz:0,
  basis:'カート', rst:'ok', fee_total:900, fee_ref:600, fee_fba:200,
  fee_tax:100, fee_fba_ship:200, fee_fba_store:16, size_tier:'s', size_g:110,
  fee_base:6000, pics_ok:1, pics_n:1, buy_qty:0,
  price_at:'2026-11-13T00:00:00Z', amz_at:'2026-11-13T00:00:00Z', fee_at:'2026-11-13T00:00:00Z' });
const A='4571442047947', B='4571442047954', C='4571442047961';
const AMZ={ ok:true, n:3, seen:3, priced:3, left:0, per_run:120, ttl_days:3, limit:3000,
  rows:[row(A,50),row(B,8),row(C,2)] };
const setup=async(o)=>{
  await p.evaluate((x)=>{
    const o=x.o, AMZ=x.AMZ;
    $('syncApi').value='https://sync.example'; $('syncKey').value='k';
    $('subStockPct').value=String(o.pct||40); $('subWantQty').value=String(o.want||20); $('subQtyDays').value='2';
    $('csvMwAmzWin').checked=false;
    if($('csvMwAmzFbaNg'))$('csvMwAmzFbaNg').checked=false;
    window.__sub=o.sub||{}; window.__q=[];
    const real=window.fetch;
    const res=(v)=>new Response(JSON.stringify(v),{status:200});
    window.fetch=async(u,i)=>{
      const url=String(u), op=i||{};
      if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
      if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
      if(/\/mw\/sub/.test(url)){
        if(String(op.method||'')==='POST'){
          const b=JSON.parse(String(op.body||'{}')), j=String(b.jan||'');
          const r=window.__sub[j]||(window.__sub[j]={ on:0, max_qty:0, price:0, px_hand:0, qty_hand:0, loaded_at:'' });
          window.__q.push(b);
          r.on=+b.on?1:0;
          if(+b.max_qty)r.max_qty=+b.max_qty;
          if(+b.price)r.price=+b.price;
          if(b.qty_hand===1||b.qty_hand===0)r.qty_hand=b.qty_hand;
          return res({ ok:true, n:1, table_ok:true });
        }
        const rows=Object.keys(window.__sub).map((j)=>Object.assign({ jan:j, grades:'', put_at:'' },window.__sub[j]));
        return res({ ok:true, table_ok:true, n:rows.length, rows:rows });
      }
      if(/\/mw\/buy/.test(url))return res({ ok:true, rows:[], n:0 });
      if(/\/mw\/amz/.test(url))return res(AMZ);
      return real(u,i);
    };
    switchTab('F'); syncRole='admin'; roleApply();
  },{ o:o||{}, AMZ:AMZ });
  await openCsvBoxes(p);
  await p.evaluate(()=>{ $('csvMwAmzLoad').click(); });
  await p.waitForTimeout(500);
};
const qtyOf=(j)=>p.evaluate((j)=>{
  const el=document.getElementById('mwSubQty_'+j), h=document.getElementById('mwSubQHand_'+j);
  return { qty:el?el.value:null, note:h?h.textContent:null };
},j);

console.log('=== ① 印を付けるときの数は⚙の計算（40%・20点）===');
await setup({});
{
  const a=await qtyOf(A), b=await qtyOf(B), c=await qtyOf(C);
  console.log('   '+JSON.stringify({ a, b, c }));
  ok(a.qty==='20','★★★MW在庫 50 → 40% で 20（想定購入数 20点まで）。v419 までは 10');
  ok(b.qty==='3','★★★MW在庫 8 → 40% で 3。v419 までは 8');
  ok(c.qty==='1','★★式で 0 になる品も、手で印を付けるときは 1点から');
  ok(a.note===''&&b.note==='','★おすすめ値のままなら手入れの印は出ない');
}

console.log('=== ② 「会員に出す」の印を付けるだけでは、手入れにならない ===');
{
  const q=await p.evaluate(async(j)=>{
    window.__q=[];
    const c=document.getElementById('mwSubChk_'+j); c.checked=true;
    await mwSubToggle(j);
    await new Promise((x)=>setTimeout(x,200));
    return { q:window.__q, sub:window.__sub[j] };
  },A);
  console.log('   '+JSON.stringify(q));
  ok(q.q.length===1&&q.q[0].on===1&&q.q[0].max_qty===20,'★★★印を付けると、⚙の計算の数（20点）で保存する');
  ok(q.q[0].qty_hand===undefined&&!q.sub.qty_hand,'★★★手入れの印（qty_hand）は送らない＝数は⚙の計算に従う');
}

console.log('=== ③ 数の欄を手で直すと、手入れの印を送る ===');
{
  const q=await p.evaluate(async(j)=>{
    window.__q=[];
    const el=document.getElementById('mwSubQty_'+j); el.value='7';
    el.dispatchEvent(new Event('change'));
    await new Promise((x)=>setTimeout(x,300));
    return { q:window.__q, sub:window.__sub[j], note:(document.getElementById('mwSubQHand_'+j)||{}).textContent };
  },A);
  console.log('   '+JSON.stringify(q));
  ok(q.q.length===1&&q.q[0].qty_hand===1&&q.q[0].max_qty===7,'★★★数の欄の onchange は qty_hand:1 と直した数を送る');
  ok(q.q[0].hand===undefined,'★★値段の手入れの印（hand）は触らない');
  ok(/数は手入れ/.test(String(q.note||''))&&/⚙の計算に戻す/.test(String(q.note||'')),'★★画面に「数は手入れ」と「⚙の計算に戻す」を出す');
  const q2=await p.evaluate(async(j)=>{
    window.__q=[];
    const el=document.getElementById('mwSubPx_'+j); el.value='2600';
    await mwSubPxChange(j);
    await new Promise((x)=>setTimeout(x,200));
    return { q:window.__q, sub:window.__sub[j] };
  },A);
  ok(q2.q[0].hand===1&&q2.q[0].qty_hand===undefined&&q2.sub.qty_hand===1,'★★値段を直しても、数の印は今のまま');
}

console.log('=== ④ 「⚙の計算に戻す」で印を外す ===');
{
  const q=await p.evaluate(async(j)=>{
    window.__q=[];
    await mwSubQtyFree(j);
    await new Promise((x)=>setTimeout(x,200));
    return { q:window.__q, sub:window.__sub[j], note:(document.getElementById('mwSubQHand_'+j)||{}).textContent };
  },A);
  console.log('   '+JSON.stringify(q));
  ok(q.q.length===1&&q.q[0].qty_hand===0&&q.sub.qty_hand===0,'★★★qty_hand:0 を送る');
  ok(q.q[0].max_qty===7&&q.note==='','★★数はそのまま（次に計算し直したとき、式のほうが多ければ増える）・印の文は消える');
}

console.log('=== ⑤ 開き直しても、手入れの行には印が出る ===');
await setup({ sub:{ [B]:{ on:1, max_qty:2, price:2528, px_hand:0, qty_hand:1, loaded_at:'' },
                    [A]:{ on:1, max_qty:5, price:2528, px_hand:0, qty_hand:0, loaded_at:'' } } });
{
  const a=await qtyOf(A), b=await qtyOf(B);
  console.log('   '+JSON.stringify({ a, b }));
  ok(b.qty==='2'&&/数は手入れ/.test(String(b.note||'')),'★★★控えた数と「数は手入れ」を出す');
  ok(a.qty==='5'&&a.note==='','★★印の無い行は控えた数だけ（増やすのは⚙のボタン）');
}
await T.done();
})();
