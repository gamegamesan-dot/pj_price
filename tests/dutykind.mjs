/* ポーチ・ケース類の関税の見込み（8.257・12/28 カジの依頼）。 */
import { createRequire } from 'module';
import { harness } from './lib.mjs';
const P=createRequire(import.meta.url)('../shared/pricing.js');
const T=harness('ポーチ・ケース類の関税の見込み（8.257）'), ok=T.ok;
const near=(a,b)=>Math.abs(a-b)<1e-9;
const A=P.settings({ fx:160, dutyNewAt:'9999-01-01' }), B=P.settings({ fx:160, dutyNewAt:'2020-01-01' });
ok(P.usDutyEst(A,10000,'','','pouch').duty===5510&&P.usDutyEst(A,10000,'CN','','case').duty===4050,'★★★布 55.1%・カードケース 40.5%');
ok(P.usDutyEst(A,10000,'JP','','pouch').duty===1760&&P.usDutyEst(A,10000,'JP','','case').duty===1250,'★★★日本製と確かめた品は 17.6%・12.5%');
ok(P.usDutyEst(A,10000,'','','pouch').fee===P.usDutyEst(A,10000,'','').fee&&P.usDutyEst(A,10000,'','').duty===1250,'★★手数料（申告額の1.24%＋562円）は今のまま。区分の無い品は 12.5%');
const b=P.usDutyEst(B,10000,'','','pouch'); ok(b.duty===5510&&b.fee===Math.round(799+5510*0.1015),'★★切り替え後は 799円＋関税の 10.15%');
ok(near(P.forDutyKind(A,'pouch','').usDutyRate,0.551+0.0124)&&P.forDutyKind(A,'pouch','').usDutyFixed===562&&near(P.forDutyKind(B,'case','').usDutyRate,0.405*1.1015)&&P.forDutyKind(B,'case','').usDutyFixed===799,'★★値付けの設定にも同じ率と手数料が入る');
ok(P.forDutyKind(A,'','')===A&&P.forDutyKind(A,undefined)===A,'当たらない品の設定はそのまま');
ok(P.usDutyEst(P.settings({ dutyPouchRate:'60', dutyNewAt:'9999-01-01' }),10000,'','','pouch').duty===6000,'⚙の率で変えられる');
ok(P.priceFor(P.forDutyKind(A,'pouch',''),2000,300).price>P.priceFor(A,2000,300).price,'売値は上がる');
T.done();
