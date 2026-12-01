/* 決まり：送料が足りないまま売れた注文を数える（8.138・カジの依頼）

   ・会員用の商品の注文（sub_order＝注文CSV・sub_buy＝webhook）の品ごとに、いまの⚙で
     会員から受け取る額（会員便の段・1点）と実際の送料（売り方ごとの送料）を比べる
   ・同じ注文が両方に入っていても1行にまとめる。取り消した行（sub_buy）は数えない
   ・ログに出すのは 注文番号・日付・送り方・額だけ（商品名・JAN は出さない）
   ・Actions の診断（mw_csv_diag）で毎回出す（読むだけ） */
import fs from 'node:fs';
import { harness, makeEnv, ROOT } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('決まり：送料が足りないまま売れた注文（8.138）');
const ok=T.ok;
const env=makeEnv({});
const at='2026-11-20T03:00:00Z';
const amz=async(jan,o)=>env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,checked_at)
  VALUES (?1,'B0D1GSZJ8T','秘密の商品名',9000,1200,?2,?3,?4,?5,?6,?7)`).bind(jan,o.tier||'s',o.g||0,o.l||null,o.w||null,o.h||null,at).run();
await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at) VALUES ('4902370550901','い',0,'NS','x',9,'h',?1,?1)`).bind(at).run();
await amz('4902370550901',{ g:100, l:17, w:13, h:1.5 });                 // ゲーム（クリックポスト）
await amz('4902370550902',{ tier:'m', g:900, l:30, w:20, h:15 });        // 箱（宅配便60）
await amz('4902370550903',{ tier:'m', g:1500, l:40, w:30, h:20 });       // 箱（宅配便80）
const ord=async(no,jan,qty)=>env.DB.prepare(`INSERT INTO sub_order (order_no,sku,jan,qty,price,at,src,created_at) VALUES (?1,?2,?3,?4,3000,?5,'csv',?5)`)
  .bind(no,'SUB-'+jan+'-20261120',jan,qty,at).run();
await ord('#1001','4902370550901',2);
await ord('#1002','4902370550902',1);
await ord('#1003','4902370550901',1); await ord('#1003','4902370550903',1);
/* webhook の控え（同じ注文 #1002 も入っている・取り消した #1004 は数えない）。 */
const buy=async(oid,no,jan,qty,cx)=>env.DB.prepare(`INSERT INTO sub_buy (order_id,line_id,order_no,cust,plan,jan,qty,back,at,week,created_at,canceled_at)
  VALUES (?1,?2,?3,'7000001234','premium',?4,?5,0,?6,'2026-11-18',?6,?7)`).bind(oid,oid+'1',no,jan,qty,at,cx||null).run();
await buy('9002','#1002','4902370550902',1);
await buy('9004','#1004','4902370550902',1,'2026-11-21T00:00:00Z');

console.log('=== ① 数える（いまの⚙・箱ものの送料用の重さ 切）===');
{
  const q=await env.DB.prepare(DIAG.Q_SHIP_SHORT_ORDERS).all();
  const x=DIAG.shipShortRows(q.results,{});
  const txt=DIAG.shipShortText(x);
  console.log(txt.map((l)=>'   '+l).join('\n'));
  ok(x.orders===3&&x.lines===4,'★★注文CSV と webhook の同じ注文は1行・取り消した注文は数えない（注文 3件・4行）');
  ok(x.short.map((r)=>r.order_no).join()==='#1002,#1003','★★★送料が足りない品を含む注文（宅配便の品）を見つける・クリックポストの品は足りている');
  ok(/送料が足りないまま売れた注文：2件/.test(txt.join('\n'))&&/#1002（2026-11-20）宅配便（\d+サイズ） 1点：会員から ¥600／実際 ¥1,000・不足 ¥400/.test(txt.join('\n')),
     '★★注文番号・日付・送り方・会員から受け取った額・実際・不足');
  ok(!/秘密の商品名|4902370550/.test(txt.join('\n')),'★★★商品名・JAN はログに出さない');
}

console.log('=== ② 箱ものの送料用の重さ（入）なら足りる ===');
{
  const q=await env.DB.prepare(DIAG.Q_SHIP_SHORT_ORDERS).all();
  const x=DIAG.shipShortRows(q.results,{ subBoxOn:true });
  ok(x.box_on&&x.short.length===0&&/送料が足りないまま売れた注文：0件/.test(DIAG.shipShortText(x).join('\n')),'★★⚙「箱ものは送料用の重さで実額を取る」が入なら、会員から実額を受け取るので足りない注文は0件');
}

console.log('=== ③ 作り ===');
{
  const wf=fs.readFileSync(ROOT+'/.github/workflows/deploy-pj-sync.yml','utf8');
  ok(/d1-diag\.mjs [^\n]*--ship-short/.test(wf),'★Actions の診断（読むだけ）で毎回出す');
}
T.done();
