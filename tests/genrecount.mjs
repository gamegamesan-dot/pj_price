/* 決まり：全件の候補をジャンルで分けたときの件数（8.139・設計のための診断・読むだけ）

   ・会員に配れる品（印あり・読み込み済み）を、MW の機種の記号・Amazon の大分類・商品の種類・商品名の言葉で数える
   ・案：機種の記号（ゲーム／フィギュア）→ 商品名の言葉（フィギュア／グッズ）→ Amazon の商品の種類
   ・出さない種類（ポスター・タペストリー）は数えない。新しく出せるか（粗利・送料・在庫）も数える
   ・ログに商品名・JAN を出さない／Actions の診断で毎回出す */
import fs from 'node:fs';
import { harness, makeEnv, ROOT } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('決まり：全件の候補をジャンルで分けたときの件数（8.139）');
const ok=T.ok;
const env=makeEnv({});
const at='2026-11-20T03:00:00Z';
let n=0;
const add=async(kishu,name,o)=>{
  const jan='49023705'+String(10000+(++n));
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,?4,'h',?5,?5,1)`)
    .bind(jan,kishu,name,(o||{}).stock===undefined?9:o.stock,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank_cat,ptype,checked_at)
    VALUES (?1,'B0D1GSZJ8T',?2,?3,1200,'s',100,17,13,1.5,?4,?5,?6)`).bind(jan,name,(o||{}).amz||9000,(o||{}).cat||'ゲーム',(o||{}).pt||'',at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,at).run();
};
await add('NS','秘密のゲームA');
await add('ns','秘密のゲームB');                                  // 小文字の記号も同じ
await add('P5','秘密のゲームC',{ amz:4000 });                     // 粗利が足りない
await add('b2cchara_figure','秘密のフィギュア',{ cat:'ホビー' });
await add('goods','秘密の 缶バッジ',{ cat:'ホビー' });
await add('goods','秘密の ねんどろいど',{ cat:'ホビー' });         // 機種で分からなくても、名前でフィギュア
await add('goods','秘密の品',{ cat:'おもちゃ', pt:'TOY_FIGURE' }); // 名前で分からなければ商品の種類
await add('goods','謎の品',{ cat:'', pt:'' });                     // どれにも当たらない
await add('goods','秘密の B2タペストリー',{ cat:'ホビー' });         // 出さない種類（数えない）

console.log('=== ① 数える ===');
{
  const q=await env.DB.prepare(DIAG.Q_GENRE_ROWS).all();
  const j1=(await env.DB.prepare(`SELECT jan FROM mw_sub ORDER BY jan LIMIT 1`).first()).jan;
  await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,at,price,qty,created_at) VALUES (?1,'5550001','all','m1',?2,3645,3,?2)`).bind(j1,at).run();
  const pw=await env.DB.prepare(DIAG.genrePostedSql('5550001')).all();
  const x=DIAG.genreCount(q.results,{},pw.results);
  const txt=DIAG.genreText(x).join('\n');
  console.log(txt.split('\n').map((l)=>'   '+l).join('\n'));
  ok(x.n===8,'★★出さない種類（タペストリー）は数えない');
  ok(x.prop.game.all===3&&x.prop.game.ok===2&&x.prop.game.low===1,'★★★ゲーム：機種の記号（小文字も）・粗利が足りない品の数');
  ok(x.prop.figure.all===3&&x.prop.goods.all===1&&x.prop.other.all===1,'★★★フィギュア：機種・商品名・商品の種類／グッズ：商品名の言葉／どれにも当たらない品');
  ok(/MW の機種の記号：/.test(txt)&&/Amazon の大分類：/.test(txt)&&/Amazon の商品の種類：/.test(txt),'★分け方の元ごとの件数');
  ok(!/秘密|謎の品|4902370/.test(txt),'★★★商品名・JAN はログに出さない');
  ok(/いま全件のチャンネルに出ているカード 1件：ゲーム 1／フィギュア 0／グッズ 0／どれにも当たらない 0/.test(txt),'★★いま全件のチャンネルに出ているカードのジャンル');
}
console.log('=== ② 作り ===');
{
  const wf=fs.readFileSync(ROOT+'/.github/workflows/deploy-pj-sync.yml','utf8');
  ok(/d1-diag\.mjs [^\n]*--genre-count/.test(wf),'★Actions の診断（読むだけ）で出す');
}
T.done();
