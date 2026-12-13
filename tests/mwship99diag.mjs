/* d1-diag：MW 99営業日の品の点検「mw ship99 [JAN …]」（8.220・読むだけ）

   ・出品中（数量1以上）の W- で MW の代表の行が 99 の品を、出荷日の書き方の種類（予約・入荷未定・日付など）ごとに数える
   ・指定の JAN ごとに、出品中か・数量・MW の行の出荷日数と種類
   ・ログは JAN と ItemID の下4桁・数量・日数・種類だけ。英題・出荷日の文字・社のコードは社内の Discord にだけ
   ・pj-sync に印を置かない（読むだけ） */
import { harness } from './lib.mjs';
const T=harness('d1-diag：MW 99営業日の品の点検（mw ship99・8.220）');
const ok=T.ok;
const M=await import('../proxy-sync/mwship-diag.mjs');
const D=await import('../proxy-sync/d1-diag.mjs');
ok(M.janList('W-4988601012218 4996802260581,abc 123 W-4988601012218').join()==='4988601012218,4996802260581','★★JAN は13桁の数字だけ（W- は外す・重ねない）');
const sq=M.janSql(['4988601012218',"1' OR 1=1"]);
ok(/IN \('W-4988601012218'\)/.test(sq.items)&&/IN \('4988601012218'\)/.test(sq.mw)&&sq.items.indexOf('OR 1=1')<0&&sq.mw.indexOf('?')<0,'★★SQL は数字の JAN だけ（? を使わない）');
ok(M.SHIP99_SQL.indexOf('?')<0&&/ship_days,99\) >= 99/.test(M.SHIP99_SQL),'出品中で 99 の品を引く SQL');
const rows=[{ sku:'W-4988601012218', item_id:'257000012218', qty:1, title:'Dragon Game A', ship_text:'予約受付中', ship_days:99 },
            { sku:'W-4996802260581', item_id:'257000060581', qty:2, title:'Dragon Game B', ship_text:'入荷未定', ship_days:99 },
            { sku:'W-4984995905563', item_id:'257000005563', qty:1, title:'Game C', ship_text:'', ship_days:99 }];
const items=[{ sku:'W-4988601012218', item_id:'257000012218', qty:1, title:'Dragon Game A', prof:'W2000-MW', scope:'ebay' }];
const mw=[{ jan:'4988601012218', sha:'M200', pick:1, ship_text:'予約受付中', ship_days:99, stock:3, gone_at:null, rel_txt:'2027/02/26' },
          { jan:'4988601012218', sha:'ST00', pick:0, ship_text:'', ship_days:99, stock:0, gone_at:'2026-12-01', rel_txt:'' }];
const r=M.ship99Report(rows,['4988601012218','4573685185424'],items,mw);
const log=r.lines.join('\n'), dis=r.discord.join('\n');
console.log(log.split('\n').map((x)=>'   '+x).join('\n'));
ok(/99 の品 3 件（うち予約・入荷未定など 2 件）/.test(log)&&/予約：1件/.test(log)&&/入荷未定：1件/.test(log)&&/空欄：1件/.test(log),'★★★種類ごとの件数');
ok(/JAN …2218：出品中 ItemID …2218・数量 1　MW の行 2（欠品でない 1）・代表の行 99営業日（予約）・MW在庫 3・ほかの行 欠品/.test(log),'★★★指定の JAN：出品中か・数量・代表の行の日数と種類');
ok(/JAN …5424：pj に行がありません/.test(log),'行の無い JAN');
ok(!/Dragon|予約受付中|M200|ST00|257000012218|4988601012218/.test(log),'★★★ログに英題・出荷日の文字・社のコード・ItemID と JAN の全部を出さない');
ok(/Dragon Game A/.test(dis)&&/予約受付中/.test(dis)&&/M200（代表）/.test(dis)&&/257000012218/.test(dis)&&/発売日 2027\/02\/26/.test(dis),'★★英題・出荷日の文字・社・ItemID は社内の Discord にだけ');
ok(D.catFindKickSql('mw ship99','2026-12-13T00:00:00Z')===''&&D.catFindKickSql('mw ship99 4988601012218','x')==='','★★★pj-sync に印を置かない（読むだけ）');
ok(/JAN …2218　ItemID …2218　数量 1　予約/.test(log)&&/JAN …5563　ItemID …5563　数量 1　空欄/.test(log),'★★品ごとに JAN と ItemID の下4桁・数量・種類');
ok(M.maskNums('no such column near W-4988601012218 item 257000012218')==='no such column near W-…2218 item …2218','★★エラーの文の長い数字は下4桁だけ');
{ const e=M.maskNums('"text": "A request to the Cloudflare API (/accounts/d6dd29a1220e1234567890abcdef4299/d1/database/b12c9007-181f-48a1-8ade-c5aa37ea6f45/query) failed." abcdef0123456789 b12c9007-181f-48a1-8ade-c5aa37ea6f45');
  console.log('   '+e);
  ok(!/d6dd29a1|b12c9007|accounts\/|database\/|abcdef0123/.test(e)&&/Cloudflare API/.test(e),'★★★エラーの文に Cloudflare のアカウント・データベースの ID を出さない'); }
T.done();
