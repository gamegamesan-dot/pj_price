/* 画面：⚙ 欠品のお知らせ（会員向け・8.147）

   ・⚙「会員」→「配信」に「欠品を『欠品のお知らせ』のチャンネルに流す」（既定 入）・チャンネルID（既定 #欠品のお知らせ）・
     「在庫が戻ったら【再入荷】を1行流す」（既定 切）
   ・どれも⚙の控えと pj-sync に渡す一覧の両方に入れる（チェック欄は ADV_SUBCHK） */
const { harness } = require('./lib');
const T = harness('画面：⚙ 欠品のお知らせ（8.147）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{ switchTab('G'); syncRole='admin'; roleApply(); });
await p.waitForTimeout(100);
{
  const t=await p.evaluate(()=>{
    const src=document.documentElement.outerHTML;
    return { on:$('subGoneOn').checked, back:$('subGoneBack').checked, ch:$('subChGone').value,
      grp:$('subGoneOn').closest('details[data-cfgg]').getAttribute('data-cfgg'),
      chk:ADV_SUBCHK.indexOf('subGoneOn')>=0&&ADV_SUBCHK.indexOf('subGoneBack')>=0,
      vals:(src.match(/'subChGone',/g)||[]).length,
      a:['subGoneOn','subChGone','subGoneBack'].map((id)=>$(id).closest('[data-cfgu]').__a).join(),
      note:$('subGoneNote').textContent };
  });
  ok(t.on===true&&t.back===false&&t.ch==='1569350940765454346','★★★既定：流す 入・再入荷 切・チャンネルは #欠品のお知らせ');
  ok(t.grp==='memsend','★⚙「会員」→「配信」に入れる');
  ok(t.chk&&t.vals>=2,'★★★⚙の控えと pj-sync に渡す一覧の両方に入れる');
  ok(t.a==='false,false,false','★ぜんぶ「固定の設定」');
  ok(/配信済み/.test(t.note)&&/注文者の名前・数量・注文番号は書きません/.test(t.note)&&/同じ JAN は1回/.test(t.note)&&/売り切れ/.test(t.note),'★★何をするかの説明（配信済みの品だけ・注文の情報は書かない・1回だけ・カードは売り切れ）');
}
await T.done();
})();
