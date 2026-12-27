/* Worker・共通：出荷日が日付1つの品を今日からの営業日数で数える（8.252・カジの依頼・12/27）
   ・「12/29」「1/7(木)」のように日付が1つに決まる書き方だけ。「頃」「予定」「中旬」「入荷」などは 99 のまま
   ・4営業日を超えるあいだは 99 のまま持つ（段取り D・配送の知らせ・Amazon の取り直しは今までと同じ）
   ・毎日数え直し、代表の行も選び直す。ハッシュは毎日変わらない
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, post, asJson } from './lib.mjs';
const T=harness('出荷日が日付の品を営業日数で数える（8.252）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('shipdate');
const M=(await import('../shared/mwcsv.js')).default;
const env=makeEnv({ STAFF_KEY:'staff-key-123' });
globalThis.fetch=async()=>new Response('{}',{status:200});
const D='2026-12-27', n=(t,d)=>M.shipDateDays(t,d||D);

console.log('=== ① 読み方と数え方 ===');
ok(n('12/28')===1&&n('12/29')===2&&n('12/29（火）')===2&&n('１２／２９')===2,'★★★12/28＝1日・12/29＝2日（全角・曜日つきも）');
ok(n('1/7(木)')===9&&n('1/8（金）')===10&&n('1/12')===12,'★★★年またぎ：日本の営業日（6・7・8日）と eBay の平日（9・10・12日）の多いほう');
ok(n('1/7(木)','2026-12-29')===7&&n('1/7(木)','2026-12-31')===5&&n('1/7(木)','2027-01-01')===4,'★★★年末年始は eBay の平日で数える（12/29 の「1/7」は日本の営業日なら4日でも、eBay では7日）');
ok(n('1/12','2027-01-05')===5&&n('1/12','2027-01-06')===4,'★★成人の日（1/11）も eBay は休みに数えない');
ok(n('1/8（金）','2027-01-04')===4&&n('1/15（金）','2027-01-08')===5&&n('1/15（金）','2027-01-11')===4,'祝日を挟まないときは今までと同じ');
ok(n('12/27')===0&&n('12/29出荷')===2&&n('12/29 発送')===2,'当日は0・「出荷」「発送」付きも読む');
ok(n('12/30')===3&&n('1/2')===6,'★書いてある日そのものは、休みでも出荷する日として数える（12/28・12/29・その日）');
for(const t of ['12/29頃','12/29 予定','12/29予定','12/29以降','12/29入荷','12/29~1/7','12/28・12/29','12/29 再販','1月中旬','入荷次第','未定','予約','1週間','','0716 出荷','29日（木）','即日','2~3営業日','12/29 1/7'])
  ok(n(t)===99&&!M.isShipDate(t),'日付1つに決まらない「'+t+'」は 99');
ok(n('12/20')===99&&n('12/26')===99&&n('2026/12/20')===99,'★★過ぎた日付は 99');
ok(n('1/7(金)')===99,'★曜日が合わない日付は 99');
ok(n('2/30')===99&&n('13/1')===99&&n('2029/1/10','2028-12-20')===99,'無い日付・祝日の表を越える日付は 99');
ok(n('1/5','2027-01-05')===0&&n('12/28','2027-01-05')===99,'年が明けたら前の年の日付は過ぎた日付');
ok(M.jstToday(Date.parse('2026-12-27T15:00:00Z'))==='2026-12-28','今日は日本時間');
ok(M.shipDays('12/29')===99&&M.shipKind('12/29')==='日付','CSV の読み方（shipDays）は今までどおり 99');

console.log('=== ② 1行の形：ハッシュは変わらず、4日以内だけ数字 ===');
const row=(jan,sha,txt,wh,st)=>({ jan, sha, idx:0, kishu:'NS', name:jan+'の商品', list_price:5000, release:'2025/01/01', cond:'新品', wholesale:wh||3000, stock:st||5, note:'', ship_text:txt, ship_days:M.shipDays(txt)===null?99:M.shipDays(txt) });
{
  const a=W.mwRow(row('4988601012218','M200','12/29'),'2026-12-27'), b=W.mwRow(row('4988601012218','M200','12/29'),'2026-12-28');
  ok(a.ship_days===2&&b.ship_days===1&&a.row_hash===b.row_hash,'★★★日が変わると日数だけ変わり、ハッシュは同じ（毎日「変わった」にならない）');
  ok(W.mwRow(row('4988601012218','M200','1/7(木)'),'2026-12-27').ship_days===99,'★★★4営業日を超える日付は 99 で持つ');
  ok(W.mwRow(row('4988601012218','M200','1/7(木)'),'2026-12-29').ship_days===99&&W.mwRow(row('4988601012218','M200','1/7(木)'),'2027-01-01').ship_days===4,'eBay の平日でも4日になったら 4');
  ok(W.mwRow(row('4988601012218','M200','2~3営業日'),'2026-12-27').ship_days===3,'日付でない行は今までどおり');
}

console.log('=== ③ 毎日の数え直し・代表の行 ===');
{
  const J='4988601012218', J2='4996802260581', J3='4984995905563';
  const put=async(r,days,pick)=>env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,cond,wholesale,stock,ship_text,ship_days,row_hash,pick,seen_at,created_at)
    VALUES (?1,?2,0,'NS','x','新品',?3,?4,?5,?6,'h',?7,'x','x')`).bind(r.jan,r.sha,r.wholesale,r.stock,r.ship_text,days,pick).run();
  await put(row(J,'A','1/7(木)',2000),99,0);        // 安いが日付
  await put(row(J,'B','2~3営業日',3000),3,1);       // 今の代表
  await put(row(J2,'A','12/29頃'),99,1);
  await put(row(J3,'A','1/12'),99,1);
  const days=async()=>{ const q=await env.DB.prepare(`SELECT jan,sha,ship_days,pick FROM mw_stock ORDER BY jan,sha`).all(); return q.results.map((x)=>x.jan.slice(-4)+x.sha+':'+x.ship_days+(x.pick?'*':'')).join(' '); };
  const at=(d)=>Date.parse(d+'T00:10:00+09:00');
  let r=await W.jobMwShipDate(env,at('2026-12-28'));
  ok(r.ok&&r.n===0,'まだどの行も4日を超えるので変わらない');
  ok((await days()).indexOf('2218A:99 2218B:3*')>=0,'★★4日を超えるあいだは代表にならない');
  r=await W.jobMwShipDate(env,at('2026-12-28')+3600000);
  ok(r.skip==='done','同じ日は1回だけ');
  r=await W.jobMwShipDate(env,at('2026-12-29'));
  ok(r.ok&&r.n===0,'★★日本の営業日だけ4日の日は、まだ 99 のまま');
  r=await W.jobMwShipDate(env,at('2027-01-01'));
  ok(r.n===1&&(await days()).indexOf('2218A:4* 2218B:3')>=0,'★★★4日以内になった日に数字になり、安い行が代表に変わる');
  ok((await days()).indexOf('0581A:99')>=0,'「12/29頃」は 99 のまま');
  r=await W.jobMwShipDate(env,at('2027-01-06'));
  ok((await days()).indexOf('5563A:4')>=0&&(await days()).indexOf('2218A:1')>=0,'1/12 の品は 1/6 に4日になる');
  r=await W.jobMwShipDate(env,at('2027-01-08'));
  ok((await days()).indexOf('2218A:99 2218B:3*')>=0,'★★★過ぎた日付（1/7）は 99 に戻り、代表もほかの行に戻る');
  await env.DB.prepare(`UPDATE mw_stock SET gone_at='x'`).run();
}

console.log('=== ④ CSV の取り込み（前と同じ中身でも、その日の日数になる）===');
{
  const real=Date.now; const J='4995506003944';
  const imp=async(d)=>{ Date.now=()=>Date.parse(d+'T10:00:00+09:00'); try{ return (await asJson(await worker.fetch(post('/mw/stock',{ at:d+'T01:00:00.000Z', part:1, parts:1, rows:[row(J,'M200','1/7(木)')] }),env))).body; } finally{ Date.now=real; } };
  const sd=async()=>(await env.DB.prepare(`SELECT ship_days,pick FROM mw_stock WHERE jan=?1`).bind(J).first());
  let r=await imp('2026-12-28'); ok((await sd()).ship_days===99,'12/28 の取り込み：99');
  r=await imp('2027-01-05');
  const s=await sd(); ok(r.changed===0&&r.same===1&&s.ship_days===2&&s.pick===1,'★★★1/5 の取り込み：中身は「同じ」のまま、日数だけ2に');
}

console.log('=== ⑤ 段取り D：日付の行 ===');
{
  ok(W.mwNgOf({ stock:5, ship_days:99, ship_text:'1/12' })==='ship99','★★4日を超える日付は数量0のまま（ship99）');
  ok(W.mwNgOf({ stock:5, ship_days:2, ship_text:'12/29' })==='','4日以内なら MW で買える');
}
T.done();
