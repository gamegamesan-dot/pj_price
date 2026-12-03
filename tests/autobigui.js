/* 画面：自動配信の試しの結果に「⚙ BOX・大型の目安を入にしたら通る品」の表（8.157）

   ・試しの返り（big_if_rows・big_if_n）を、粗利の大きい順の表で出す（商品名・JAN・ジャンル・粗利・80サイズの送料・送料を引いた粗利）
   ・0件なら出さない */
const { harness } = require('./lib');
const T = harness('画面：BOX・大型を入にしたら通る品の表（8.157）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{ switchTab('G'); syncRole='admin'; roleApply(); });
await p.waitForTimeout(100);
{
  const t=await p.evaluate(()=>{
    const d={ big_if_n:3, big_if_rows:[
      { jan:'4902371700001', name:'カードゲーム ブースター BOX', genre:'goods', gross:5000, big_ship:1300, after:3700, q3:45, sell_src:'amz', rank:1200, sell_kind:'amz' },
      { jan:'4902371700002', name:'ぬいぐるみ M', genre:'figure', gross:2500, big_ship:1300, after:1200, q3:0, sell_src:'', rank:0, sell_kind:'mw_flat', mw_days:30 }] };
    const h=subAxBigHtml(d);
    const box=document.createElement('div'); box.innerHTML=h;
    const tr=[...box.querySelectorAll('tr[data-axbig]')].map((r)=>[...r.querySelectorAll('td')].map((c)=>c.textContent.trim()));
    return { h, tr, none:subAxBigHtml({ big_if_n:0, big_if_rows:[] }), none2:subAxBigHtml({}) };
  });
  console.log('   '+JSON.stringify(t.tr));
  ok(/入にしたら通る品/.test(t.h)&&/3件/.test(t.h)&&/画面に出すのは 2件まで/.test(t.h),'★★★見出し（件数・画面に出す件数）');
  ok(t.tr.length===2&&/ブースター BOX/.test(t.tr[0][0])&&/4902371700001/.test(t.tr[0][0])&&t.tr[0][1]==='グッズ'&&/5,000/.test(t.tr[0][2])&&/1,300/.test(t.tr[0][3])&&/3,700/.test(t.tr[0][4]),'★★★商品名・JAN・ジャンル・粗利・80サイズの送料・送料を引いた粗利');
  ok(t.tr[1][1]==='フィギュア','★ジャンルは日本語');
  ok(/^約45個/.test(t.tr[0][5])&&/Amazon の順位から/.test(t.tr[0][5])&&t.tr[0][6]==='1,200位'&&/^分からない/.test(t.tr[1][5])&&t.tr[1][6]==='—','★★★8.158 売れ行き（3か月の販売数の目安）と Amazon の順位の列');
  /* 8.159 出どころ（MW の在庫の減りは Amazon の販売数ではないと分かるように）と「分からない」のわけ。 */
  const s=await p.evaluate(()=>{
    const c=(x)=>{ const d=document.createElement('div'); d.innerHTML=subAxSellHtml(x); return d.textContent; };
    return { mw:c({ q3:99, sell_src:'mw', sell_kind:'mw_only', mw_speed:1.1, mw_win:'week', amz_est:0 }),
      mw2:c({ q3:90, sell_src:'mw', sell_kind:'mw_amz', mw_speed:1, mw_win:'all', amz_est:12 }),
      out:c({ q3:0, sell_src:'', sell_kind:'rank_out', rank:1351107 }), flat:c({ q3:0, sell_src:'', sell_kind:'mw_flat', mw_days:30 }),
      nw:c({ q3:0, sell_src:'', sell_kind:'mw_new', mw_days:3 }), none:c({ q3:0, sell_src:'', sell_kind:'none' }) };
  });
  console.log('   '+JSON.stringify(s));
  ok(/約99個/.test(s.mw)&&/MW の在庫の減り 1日1.1点・直近7日/.test(s.mw)&&/Amazon の販売数ではありません/.test(s.mw)&&/Amazon の順位からは出せません/.test(s.mw),'★★★8.159 MW の在庫の減りの数字は、そうと分かるように（Amazon の販売数ではない・順位からは出せない）');
  ok(/全期間/.test(s.mw2)&&/Amazon の順位からは 約12個/.test(s.mw2),'★★8.159 Amazon の順位からも出せるときは並べて出す');
  ok(/順位が表より下（0個に近い）/.test(s.out)&&/30日減っていない（0個に近い）/.test(s.flat)&&/3日分だけ（まだ分からない）/.test(s.nw)&&/順位も MW の記録もない/.test(s.none),'★★★8.159「分からない」のわけ（0個に近い・まだ分からない）');
  ok(t.none===''&&t.none2==='','★0件なら出さない');
}
await T.done();
})();
