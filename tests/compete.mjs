/* 点検：よそのセラーの販売済み一覧との突き合わせ用の読み出し（8.223・カジの依頼・12/13）

   ・cat_find「compete dump <公開鍵>」… こちらの出品・MW・Amazon・売値の設定を、公開鍵で暗号化してログに出す
   ・cat_find「compete send <暗号文>」… 共通鍵で開いて社内の Discord に送る
   ログに英題・値段が出ないこと、鍵の往復で中身が戻ること、D1 に書かない（kick の SQL が空）ことを確かめる。 */
import { harness } from './lib.mjs';
import crypto from 'node:crypto';
const T=harness('よそのセラーとの突き合わせ用の読み出し（8.223）');
const ok=T.ok;
const C=await import('../proxy-sync/compete-diag.mjs');
const D=await import('../proxy-sync/d1-diag.mjs');

const { publicKey, privateKey }=crypto.generateKeyPairSync('rsa',{ modulusLength:2048 });
const pub=publicKey.export({ type:'spki', format:'der' }).toString('base64');
const priv=privateKey.export({ type:'pkcs8', format:'pem' });

/* 1. 指示の読み取り */
ok(C.competeArg('compete dump '+pub).op==='dump','dump を読む');
ok(C.competeArg('compete dump '+pub).arg===pub,'公開鍵をそのまま渡す');
ok(C.competeArg('  compete send abc_DEF-123=  ').op==='send','send を読む（URL 用の base64 も通す）');
ok(C.competeArg('compete dump')===null,'鍵が無ければ何もしない');
ok(C.competeArg('compete dump abc def')===null,'余計な文字があれば何もしない');
ok(C.competeArg('mw zero why')===null,'ほかの指示は拾わない');

/* 2. 公開鍵での暗号化と、秘密の鍵での復号 */
const obj={ items:[{ title:'Pokemon Legends Z-A Nintendo Switch 2 Japan', price:65.5 }], n:1, note:'日本語もそのまま' };
const box=C.competeSeal(obj,pub);
ok(typeof box==='string' && /^[A-Za-z0-9+\/=]+$/.test(box),'暗号文は base64 だけ');
ok(!box.includes('Pokemon') && !Buffer.from(box,'base64').toString('latin1').includes('Pokemon'),'暗号文に英題が出ない');
const back=C.competeUnseal(box,priv);
ok(back.items[0].title===obj.items[0].title && back.note==='日本語もそのまま','秘密の鍵で中身が戻る');
ok(C.competeSeal(obj,pub)!==box,'毎回ちがう暗号文（鍵・IV を毎回作る）');
let bad=false; try { C.competeUnseal(box.slice(0,-8)+'AAAAAAAA',priv); } catch(e){ bad=true; }
ok(bad,'書き換えられた暗号文は開かない');

/* 3. 共通鍵（秘密の値から一方向に作る） */
const k1=C.competeKey('secret-a'), k2=C.competeKey('secret-a'), k3=C.competeKey('secret-b');
ok(k1.length===32 && k1.equals(k2),'同じ秘密の値なら同じ鍵');
ok(!k1.equals(k3),'ちがう秘密の値ならちがう鍵');
ok(!k1.toString('hex').includes(Buffer.from('secret-a').toString('hex')),'鍵に秘密の値そのものは入らない');
ok(C.competeKey('')===null,'秘密の値が無ければ鍵を作らない');
const msgs={ msgs:['**よその販売済みで、こちらが出していない品** 1/2\nPokemon … $65.50','2/2 @everyone テスト'] };
const sb=C.competeBox(msgs,k1);
ok(!sb.includes('Pokemon'),'送る文の暗号文に英題が出ない');
const op=C.competeOpen(sb,k1);
ok(op.msgs.length===2 && op.msgs[0].includes('Pokemon'),'共通鍵で開ける');
const urlSafe=sb.replace(/\+/g,'-').replace(/\//g,'_');
ok(C.competeOpen(urlSafe,k1).msgs[1]==='2/2 @everyone テスト','URL 用の base64 でも開ける');
let bad2=false; try { C.competeOpen(sb,k3); } catch(e){ bad2=true; }
ok(bad2,'ちがう鍵では開かない');
const ms=C.competeMsgs(op);
ok(ms.length===2 && !ms[1].includes('@everyone'),'@everyone を鳴らさない形にする');
ok(C.competeMsgs({ msgs:['x'.repeat(5000)] })[0].length<=1990,'長すぎる文は切る');
ok(C.competeMsgs({ msgs:Array(100).fill('a') }).length===60,'多すぎる文は60通まで');
ok(C.competeMsgs(null).length===0,'中身が無ければ送らない');

/* 4. ログに出す形 */
const ls=C.competeLines('A'.repeat(9001));
ok(ls[0]==='COMPETE-BEGIN 9001' && ls[ls.length-1]==='COMPETE-END','始まりと終わりの印');
ok(ls.length===5 && ls[1].length==='COMPETE '.length+4000,'4000字ずつ');
ok(ls.slice(1,-1).map((x)=>x.slice(8)).join('')==='A'.repeat(9001),'つなぐと元に戻る');

/* 5. 読むだけ：kick の SQL を作らない・SQL に ? を使わない */
ok(D.catFindKickSql('compete dump '+pub,'2026-12-13T00:00:00Z')==='','dump は D1 に印を置かない');
ok(D.catFindKickSql('compete send '+sb,'2026-12-13T00:00:00Z')==='','send も D1 に印を置かない');
for (const k of ['COMPETE_ITEMS_SQL','COMPETE_MW_SQL','COMPETE_AMZ_SQL','COMPETE_SET_SQL']) {
  ok(!C[k].includes('?'),k+' に ? が無い');
  ok(/^SELECT /.test(C[k]) && !/\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/i.test(C[k]),k+' は読むだけ');
}
/* 6. 8.222 の続き「compete apply <公開鍵>」（適用の失敗・残り・手で直した出品の材料・読むだけ） */
ok(C.competeArg('compete apply '+pub).op==='apply','apply を読む');
ok(C.competeArg('compete apply')===null,'apply も鍵が無ければ何もしない');
ok(D.catFindKickSql('compete apply '+pub,'2026-12-14T00:00:00Z')==='','apply も D1 に印を置かない');
const asq=C.competeApplySql('2026-12-12T00:00:00.000Z');
ok(['log','items','hold','state','now'].every((k)=>typeof asq[k]==='string'),'5つの表を読む');
for (const k of Object.keys(asq)) {
  ok(/^SELECT /.test(asq[k]) && !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|REPLACE)\b/i.test(asq[k]) && !asq[k].includes('?'),'apply の '+k+' は読むだけ');
}
ok(asq.log.includes("at >= '2026-12-12T00:00:00.000Z'"),'記録は指定の時刻から');
const evil=C.competeApplySql("2026-12-12'; DROP TABLE items; --");
ok(!evil.log.includes("'; DROP") && !/;/.test(evil.log),'時刻に変な字が入っても SQL を壊さない');
ok(asq.items.includes("LIKE 'W-%'") && asq.items.includes('revise_err'),'W- の出品と eBay のエラーの控え');
ok(asq.state.includes('mw.amz.plan') && asq.state.includes('mw.amz.apply.last'),'下見と適用の控え');
const abox=C.competeSeal({ items:[{ item_id:'123456789012', title:'Zelda Ocarina', revise_err:'Error 21919' }] },pub);
ok(!abox.includes('Zelda') && C.competeUnseal(abox,priv).items[0].revise_err==='Error 21919','apply の材料も暗号文の中だけ');
T.done();
