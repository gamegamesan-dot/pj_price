/* 会員配信の並び：同点のときは JAN の小さい順（8.216・カジの依頼）

   起きていたこと：tests/planlim.mjs の「試しで見せた順のまま、上から上限まで出す」が 12/13 の日付だけ落ちた。
   2品の会員価格・手残りがたまたま同じ（同点）になり、案（JAN 順の行から作る）と本番のカード（並べる前の順が違う）で
   同点の品の順が入れ替わった。sortPick の最後に JAN の小さい順を足す。
   ・同点でないときの並びは変わらない（速さ → 手残り → 点数、上のプランは手残り → 点数、全件は粗利 → 点数）
   ・同点のときは、並べる前の順に関係なく JAN の小さい順 */
import { createRequire } from 'node:module';
import { harness } from './lib.mjs';
const T=harness('会員配信の並び：同点のときは JAN の順（8.216）');
const ok=T.ok;
const P=createRequire(import.meta.url)('../shared/subplan.js');
const o=P.pickOpt({});
const jans=(a)=>a.map((c)=>(c.x?c.x.jan:c.jan).slice(-2)).join(',');
const mk=(rows,wrap)=>rows.map(([j,speed,net,score,gross])=>wrap
  ?{ x:{ jan:'49000000000'+j, gross }, speed, net, score, slow:!(speed>0) }
  :{ jan:'49000000000'+j, speed, net, score, gross, slow:!(speed>0) });

console.log('=== ① 同点でないときは今までどおり ===');
{
  const rows=[['10',1,100,5,900],['11',3,100,5,800],['12',2,300,5,700],['13',2,200,9,950]];
  ok(jans(P.sortPick(mk(rows),'light',o))==='11,12,13,10','★★★ライト：速い順 → 手残り（JAN は使わない）');
  ok(jans(P.sortPick(mk(rows),'standard',o))==='12,13,10,11','★★上のプラン：手残り → 点数');
  ok(jans(P.sortPick(mk(rows,true),'all',o))==='13,10,11,12','★★全件：粗利の大きい順');
}
console.log('=== ② 同点のときは JAN の小さい順（並べる前の順に関係なく）===');
{
  const a=[['16',1,3442,5,500],['12',1,3442,5,500],['11',1,3422,5,500]];
  const b=[['12',1,3442,5,500],['16',1,3442,5,500],['11',1,3422,5,500]];
  ok(jans(P.sortPick(mk(a),'light',o))==='12,16,11'&&jans(P.sortPick(mk(b),'light',o))==='12,16,11','★★★ライト：同点の2品は JAN の順（並べる前の順が違っても同じ）');
  ok(jans(P.sortPick(mk(a),'premium',o))==='12,16,11','★★上のプランも同じ');
  ok(jans(P.sortPick(mk(a,true),'all',o))===jans(P.sortPick(mk(b,true),'all',o)),'★★全件も同じ');
  ok(jans(P.sortPick(mk(a,true),'light',o))==='12,16,11','★pj-sync のカードの形（{ x:{ jan } }）でも JAN で比べる');
  const n1=[['16',1,0,5,null],['12',1,0,5,null]];
  ok(jans(P.sortPick(mk(n1,true),'all_goods',o))==='16,12','★★全件：粗利が分からない品どうしは今までどおり並べる前の順（ジャンルの最低件数がこの順を使う）');
  const o2=P.pickOpt({ subSortNet:false });
  ok(jans(P.sortPick(mk(a),'light',o2))==='11,12,16','点数だけで並べる設定でも、同点は JAN の順');
}
T.done();
