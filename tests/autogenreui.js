/* 画面：⚙ 全件：1回に先に選ぶ件数（ゲーム／フィギュア／グッズ・8.148）

   ・既定 8／4／0（ゲームとフィギュアを優先）・固定の設定・⚙の控えと pj-sync に渡す一覧の両方
   ・画面の案（subPickCfg）も同じ値で選ぶ */
const { harness } = require('./lib');
const T = harness('画面：⚙ 全件のジャンルの最低件数（8.148）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{ switchTab('G'); syncRole='admin'; roleApply(); });
await p.waitForTimeout(100);
{
  const t=await p.evaluate(()=>{
    const ids=['subGenreMinGame','subGenreMinFigure','subGenreMinGoods'];
    const src=document.documentElement.outerHTML;
    $('subGenreMinGame').value='3';
    const po=SUBPLAN.pickOpt(subPickCfg());
    $('subGenreMinGame').value='8';
    return { v:ids.map((id)=>$(id).value).join(), a:ids.map((id)=>$(id).closest('[data-cfgu]').__a).join(),
      grp:$('subGenreMinGame').closest('details[data-cfgg]').getAttribute('data-cfgg'),
      saved:(src.match(/'subGenreMinGame','subGenreMinFigure','subGenreMinGoods',/g)||[]).length,
      po:JSON.stringify(po.genreMin), note:$('subGenreMinNote').textContent };
  });
  ok(t.v==='8,4,0','★★★既定はゲーム 8・フィギュア 4・グッズ 0');
  ok(t.a==='false,false,false'&&t.grp==='memsend','★固定の設定・⚙「会員」→「配信」');
  ok(t.saved>=2,'★★★⚙の控えと pj-sync に渡す一覧の両方');
  ok(t.po==='{"game":3,"figure":4,"acce":0,"goods":0,"other":0}','★★画面の案も⚙の値で選ぶ');
  ok(/ゲーム → フィギュア → 周辺機器 → グッズ → その他の順/.test(t.note)&&/粗利の大きい順/.test(t.note)&&/足りなければ/.test(t.note),'★★説明（先に取る順・残りは粗利の大きい順・足りないとき）');
}
await T.done();
})();
