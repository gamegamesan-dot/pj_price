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
T.done();
