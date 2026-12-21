/* 8.245 d1-diag：届け先が D1 に残っていないかを件数だけ数える（中身は出さない）。 */
import { harness } from './lib.mjs';
import { shipPiiCount, shipPiiText, shipKeyMask, SHIP_PII_RE } from '../proxy-sync/d1-diag.mjs';
const T=harness('d1-diag：届け先が D1 に残っていないか（8.245）');
const ok=T.ok;
const runs=[
  { kind:'ship_track_check', note:'ship track check …6890 lines=1 tracking=0' },
  { kind:'ship_track_check', note:'eBay のトークンを取り直しました / ship track check …6890 lines=2 tracking=1' },
  { kind:'ship_track_send', note:'ship track send …6890 JapanPost …785J -> Success' },
  { kind:'other', note:'fullName Jane' },
];
const state=[
  { k:'ship.track.26-15545-73482', v:JSON.stringify({ order_id:'26-15545-73482', carrier:'JapanPost', tracking:'EX123456785JP', at:'x', at_jst:'y', result:'sent', ack:'Success', force:false, err:'', confirmed:true }) },
  { k:'ship.track.log', v:JSON.stringify([{ order_id:'26-15545-73482', carrier:'JapanPost', tracking:'EX123456785JP', at:'x', at_jst:'y', result:'sent', force:false, err:'' }]) },
];
let c=shipPiiCount(runs,state,[],500);
ok(c.check===2&&c.send===1,'ship_track_check / send の回数（他の種類は数えない）');
ok(c.note_ok===3&&c.note_odd===0&&c.note_pii===0,'★決まった形の note は「それ以外 0」');
ok(c.last4['6890']===3,'下4桁ごとの回数');
ok(c.state_n===500&&c.state_pii===0&&c.track_n===2&&c.track_odd_keys.length===0&&c.track_bad===0,'★控えは決まった項目だけ');
const bad=shipPiiCount([{ kind:'ship_track_check', note:'ship track check 6890 lines=1 tracking=0 shipTo={"fullName":"Jane"}' }],
  [{ k:'ship.track.26-15545-73482', v:JSON.stringify({ order_id:'26-15545-73482', ship_to:{ full_name:'Jane' } }) }],
  [{ k:'ship.track.26-15545-73482' }], 10);
ok(bad.note_odd===1&&bad.note_pii===1,'★届け先が note に入れば見つける');
ok(bad.track_odd_keys.join()==='ship_to'&&bad.state_pii===1,'★控えに ship_to が入れば見つける（同じ行は2回数えない）');
const txt=shipPiiText(bad,'2026-12-21T00:00:00Z').join('\n');
console.log(txt);
ok(!/Jane|15545-73482/.test(txt)&&/…3482/.test(txt),'★出力に中身・注文番号の全部を出さない（下4桁だけ）');
ok(shipKeyMask('ship.track.18-15574-66890')==='ship.track.…6890','キーの注文番号は下4桁');
const kw=shipPiiCount([],[],[{ k:'price.check.last', updated_at:'2026-12-21T15:00:00Z', w:1, w0:0, w8:1 }],1);
ok(kw.state_pii_keys[0]==='price.check.last［shipTo・2026-12-21T15:00:00］','引っかかったキーは、どの項目名か・いつ書いたかだけ出す（'+kw.state_pii_keys[0]+'）');
ok(SHIP_PII_RE.test('"addressLine1"')&&!SHIP_PII_RE.test('ship track check 6890 lines=1 tracking=0'),'項目名で見分ける');
T.done();
