/* 8.246 d1-diag：Amazon 取得の記録（R2 の CSV）と D1（mw_amz）の突き合わせ（件数だけ・中身は出さない）。 */
import { harness } from './lib.mjs';
import { amzCsvParse, amzCheckKeys, amzCheckCompare, amzCheckLines } from '../proxy-sync/d1-diag.mjs';
const T=harness('d1-diag：Amazon 取得の記録と D1 の突き合わせ（8.246）');
const ok=T.ok;
ok(amzCheckKeys('2026-12-21T17:37:02Z','mw-auto-cron').join('|')==='amz/2026-12-22/0237_mw-auto-cron.csv|amz/2026-12-22/0236_mw-auto-cron.csv','★ファイルの名前の候補（日本時間・その分と1分前）');
const csv='\ufeff取得時刻,回の種類,API,JAN,ASIN,状態,結果,最安値,失敗した理由\r\n'
  +'2026-12-22 02:37:10,mw-auto-cron,searchCatalogItems,4900000000001,B0AAAAAAA1,,取れた,,\r\n'
  +'2026-12-22 02:37:20,mw-auto-cron,getItemOffersBatch,4900000000001,B0AAAAAAA1,新品,取れた,8950,\r\n'
  +'2026-12-22 02:37:20,mw-auto-cron,getItemOffersBatch,4900000000002,B0AAAAAAA2,新品,取れた,7000,\r\n'
  +'2026-12-22 02:37:20,mw-auto-cron,getItemOffersBatch,4900000000003,B0AAAAAAA3,新品,取れた,6000,\r\n'
  +'2026-12-22 02:37:20,mw-auto-cron,getItemOffersBatch,4900000000004,B0AAAAAAA4,新品,出品なし,,\r\n'
  +'2026-12-22 02:37:20,mw-auto-cron,getItemOffersBatch,4900000000005,B0AAAAAAA5,新品,失敗,,"HTTP 500 x, y"\r\n';
const rows=amzCsvParse(csv);
ok(rows.length===6&&rows[5]['失敗した理由']==='HTTP 500 x, y'&&rows[0]['取得時刻']==='2026-12-22 02:37:10','CSV を読む（BOM・囲み）');
const db={ '4900000000001':{ low:8950, price_at:'2026-12-21T17:37:20Z' }, '4900000000002':{ low:6900, price_at:'2026-12-21T18:07:30Z' }, '4900000000003':{ low:5000, price_at:'2026-12-21T17:37:20Z' } };
const c=amzCheckCompare(rows,db,'2026-12-21T17:39:00Z');
ok(c.rows===6&&c.offer===5&&c.cat===1&&c.by['offer:取れた']===3&&c.by['offer:出品なし']===1&&c.by['offer:失敗']===1,'★★行数を API と結果ごとに数える');
ok(c.cmp===3&&c.same===1&&c.later===1&&c.diff===1&&c.nodb===0,'★★★最安値と mw_amz.low：同じ・後の回で取り直し済み・違う を分ける');
const L=amzCheckLines(c,{ at:'2026-12-21T17:37:02Z', kind:'cron', price_n:5, asin_n:1, calls:3 },'amz/2026-12-22/0237_mw-auto-cron.csv').join('\n');
console.log(L);
ok(/値段の行数と mw_auto_runs の値段の件数：合う（5 と 5）/.test(L),'★★★値段の行数と、その回の件数が合うか');
ok(!/49000000|8950|7000|6000|B0AAAA/.test(L),'★★★出力に JAN・ASIN・値段を出さない');
T.done();
