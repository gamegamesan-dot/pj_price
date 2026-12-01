/* 画面：短い会員カード（8.141・カジの依頼）
   ① ⚙「カードの共通の説明文を外す」の説明が短いカードに変わった
   ② 「読み方の固定メッセージの文を作る」：オンなら前提の説明と会員便の重さ別の送料表を入れる（オフなら今までの文）
   ③ 予定の画面の「書き換わる枚数」の文 */
const { harness } = require('./lib');
const T = harness('画面：短い会員カード（8.141）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{ switchTab('G'); syncRole='admin'; roleApply(); });
const t=await p.evaluate(()=>{
  const lab=$('subCardSlim').closest('.chk').textContent, note=$('subCardSlimShort').textContent;
  $('subCardSlim').checked=false;
  const off=gdPinList()[0].text;
  $('subCardSlim').checked=true;
  const on=gdPinList()[0].text;
  $('subCardSlim').checked=false;
  const sl=subSlimHtml({ slim:{ on:false, total:7, plans:[{ key:'all_game', name:'ゲーム', n:7 }] } }).replace(/<[^>]+>/g,'');
  return { lab, note, off, on, sl };
});
ok(/短いカード/.test(t.lab)&&/1項目1行/.test(t.note)&&/ジャンル/.test(t.note)&&/送料（1点の会員便の額だけ）/.test(t.note),'★★⚙の説明は短いカード');
ok(!/会員便の送料（まとめて買うときの目安）/.test(t.off)&&/会員便の送料（まとめて買うときの目安）/.test(t.on)&&/重さで ¥/.test(t.on)
   &&/手数料・発送の送料・梱包材と、こちらにお支払いの送料/.test(t.on),'★★★オンなら読み方の文に前提の説明と会員便の重さ別の送料表');
ok(/短いカードに 7枚 書き換わります（次の配信で・通知は鳴りません）/.test(t.sl),'★★予定の画面に書き換わる枚数');
await T.done();
})();
