/* d1-diag：本のカテゴリの点検「cat books [SKU]」（8.217・カジの報告・読むだけ）

   ・登録したカテゴリのうち本（道筋・名前に Books）・スマホで出品が覚えた対応のうち本・下書き／出品のうち本・出品中の本
   ・ログは番号・カテゴリ名・Amazon の分類・SKU と ItemID の下4桁・件数だけ。英題と SKU の全部は社内の Discord にだけ
   ・pj-sync に印を置かない（読むだけ） */
import { harness } from './lib.mjs';
const T=harness('d1-diag：本のカテゴリの点検（cat books・8.217）');
const ok=T.ok;
const S=await import('../proxy-sync/storecat-diag.mjs');
const D=await import('../proxy-sync/d1-diag.mjs');
const SKU='D-B0G1LLD3LH-N-2612131423';
const cats=[{ code:'261186', name:'Books', path:'Books & Magazines > Books', created_at:'2026-12-13T05:00:00Z' },
            { code:'261055', name:'Figures', path:'Collectibles > Animation Art & Merchandise > Figures' },
            { code:'99997', name:'Bookends', path:'Home > Bookends' }];
const map=JSON.stringify({ 'ABIS_BOOK|本':{ code:'261186', name:'Books', src:'sugg', at:'2026-12-13T05:00:00Z' }, 'TOY_FIGURE|フィギュア':{ code:'261055', name:'Figures', src:'gtin', n:5, m:4 } });
const direct=[{ sku:SKU, cat:'261186', state:'verified', title:'Square Enix Dragon Quest Metal Drakky', item_id:'', made_at:'2026-12-13T05:23:00Z' },
              { sku:'D-B0AAAAAAAA-N-2612120000', cat:'261055', state:'added', title:'Figure', item_id:'123456789012', made_at:'2026-12-12T00:00:00Z' }];
const store=[{ item_id:'987654321098', title:'Some Book', sku:'W-1', cat:'261186', cat_path:'Books & Magazines:Books' }];
const r=S.catBooksReport(cats,map,direct,store,SKU);
const log=r.lines.join('\n'), dis=r.discord.join('\n');
console.log(log.split('\n').map((x)=>'   '+x).join('\n'));
ok(r.codes.join()==='261186','★★★本のカテゴリは道筋・名前の Books（Bookends は本ではない）');
ok(/ABIS_BOOK\|本 → 261186/.test(log)&&!/TOY_FIGURE\|フィギュア →/.test(log),'★★★覚えた対応のうち本のカテゴリになっているもの（Amazon の分類 → 番号）');
ok(/SKU …1423　カテゴリ 261186　verified/.test(log)&&/指定の SKU …1423：カテゴリ 261186（本）・verified/.test(log),'★★★下書きのうち本・指定の SKU のカテゴリ');
ok(/Books が入る出品 1 件/.test(log)&&/261186/.test(log),'★★出品中の本のカテゴリの件数');
ok(!/B0G1LLD3LH/.test(log)&&!/Metal Drakky/.test(log)&&!/987654321098/.test(log)&&!/Some Book/.test(log),'★★★ログに SKU の全部・ASIN・英題・ItemID の全部を出さない');
ok(dis.indexOf(SKU)>=0&&/Metal Drakky/.test(dis)&&/987654321098/.test(dis),'★★英題と SKU・ItemID の全部は社内の Discord にだけ');
ok(D.catFindKickSql('cat books','2026-12-13T00:00:00Z')===''&&D.catFindKickSql('cat books '+SKU,'2026-12-13T00:00:00Z')==='','★★★pj-sync に印を置かない（読むだけ）');
const r2=S.catBooksReport(cats,'{}',[],[],'D-X-N-1');
ok(/pj-sync に下書きがありません/.test(r2.lines.join('\n'))&&/ありませんでした/.test(r2.discord.join('\n')),'下書きが無い SKU・本の出品が無いとき');

/* 8.219 ItemID を指定した点検（cat books [SKU] 960306152428 880202054561 …）。 */
console.log('=== 8.219 ItemID を指定 ===');
const ids=S.bookIdsOf(' 960306152428 880202054561 abc 12 960306152428 168924147053');
ok(ids.join()==='960306152428,880202054561,168924147053','★★数字の ItemID だけ・重ねない');
const sq=S.bookItemsSql(ids.concat(["1' OR 1=1"]));
ok(/IN \('960306152428','880202054561','168924147053'\)/.test(sq.direct)&&sq.direct.indexOf('OR 1=1')<0&&sq.direct.indexOf('?')<0&&/store_cat/.test(sq.store),'★★SQL は数字の ItemID だけ（? を使わない）');
ok(S.bookItemsSql([]).direct==='','ItemID が無ければ読まない');
const xmlB='<ItemSpecifics><NameValueList><Name>Book Title</Name><Value>Dragon Quest</Value></NameValueList><NameValueList><Name>Author</Name><Value>X</Value></NameValueList></ItemSpecifics>';
const xmlF='<ItemSpecifics><NameValueList><Name>Brand</Name><Value>Square Enix</Value></NameValueList><NameValueList><Name>Type</Name><Value>Figure</Value></NameValueList></ItemSpecifics>';
const dir2=[{ sku:'D-B0AAAAAAA1-N-2612131446', cat:'261186', state:'added', item_id:'960306152428', item_xml:xmlB, made_at:'2026-12-13T05:46:00Z' },
            { sku:'D-B0AAAAAAA2-N-2612131446', cat:'261055', state:'added', item_id:'880202054561', item_xml:xmlF, made_at:'2026-12-13T05:46:00Z' }];
const st2=[{ item_id:'168924147053', cat:'261186', cat_path:'Books & Magazines:Books', scan:'s1' }];
const it=S.catBooksItems(cats,dir2,st2,['960306152428','880202054561','168924147053','111111111111']);
const il=it.lines.join('\n'), idis=it.discord.join('\n');
console.log(il.split('\n').map((x)=>'   '+x).join('\n'));
ok(it.books.join()==='960306152428,168924147053','★★★本のカテゴリだった ItemID（下書きの記録・store look のどちらからでも）');
ok(/ItemID …2428：カテゴリ 261186　Books & Magazines > Books　← 本のカテゴリ/.test(il)&&/本の項目：Book Title・Author/.test(il),'★★★カテゴリの番号と名前・本の Item specifics の名前');
ok(/ItemID …4561：カテゴリ 261055　Collectibles > Animation Art & Merchandise > Figures　（本ではない）/.test(il),'★★フィギュアのカテゴリは「本ではない」');
ok(/…1111：pj-sync に記録がありません/.test(il),'記録の無い ItemID');
ok(!/960306152428|Dragon Quest|Square Enix|B0AAAAAAA1/.test(il)&&/960306152428/.test(idis),'★★★ログは ItemID の下4桁だけ・Item specifics の値は出さない（ItemID の全部は社内の Discord にだけ）');
T.done();
