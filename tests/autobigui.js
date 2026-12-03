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
      { jan:'4902371700001', name:'カードゲーム ブースター BOX', genre:'goods', gross:5000, big_ship:1300, after:3700 },
      { jan:'4902371700002', name:'ぬいぐるみ M', genre:'figure', gross:2500, big_ship:1300, after:1200 }] };
    const h=subAxBigHtml(d);
    const box=document.createElement('div'); box.innerHTML=h;
    const tr=[...box.querySelectorAll('tr[data-axbig]')].map((r)=>[...r.querySelectorAll('td')].map((c)=>c.textContent.trim()));
    return { h, tr, none:subAxBigHtml({ big_if_n:0, big_if_rows:[] }), none2:subAxBigHtml({}) };
  });
  console.log('   '+JSON.stringify(t.tr));
  ok(/入にしたら通る品/.test(t.h)&&/3件/.test(t.h)&&/画面に出すのは 2件まで/.test(t.h),'★★★見出し（件数・画面に出す件数）');
  ok(t.tr.length===2&&/ブースター BOX/.test(t.tr[0][0])&&/4902371700001/.test(t.tr[0][0])&&t.tr[0][1]==='グッズ'&&/5,000/.test(t.tr[0][2])&&/1,300/.test(t.tr[0][3])&&/3,700/.test(t.tr[0][4]),'★★★商品名・JAN・ジャンル・粗利・80サイズの送料・送料を引いた粗利');
  ok(t.tr[1][1]==='フィギュア','★ジャンルは日本語');
  ok(t.none===''&&t.none2==='','★0件なら出さない');
}
await T.done();
})();
