/* Worker：年明けの広告料率の切り替え（8.224・カジの依頼・12/14）

   12月末までは eBay のキャンペーンで広告費が半額なので、自動処理の広告料率は 6%（12% の半額）。
   2027-01-01 0:00（日本時間）＝ 2026-12-31T15:00:00Z から 8% にする。
   ・時刻の前は 6% のまま（⚙ も変えない）
   ・時刻を過ぎて ⚙ が 6% のまま・印が無ければ、値付けは 8%（15分ごとの回の前でも）
   ・15分ごとの回（jobAdSwitch）が ⚙ を 8% に書き替えて印を付ける（1回だけ・履歴と Discord）
   ・印のあとに人が ⚙ を変えたら、その値を使う（6% に戻しても上書きしない）
   ・時刻のときに ⚙ が 6% 以外なら変えない（印だけ）
   **eBay・Discord に本当には行かない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
/* この試験だけは本当の切り替えの時刻で見る。 */
process.env.PJ_AD_SWITCH_AT = '2026-12-31T15:00:00.000Z';
const T=harness('Worker：年明けの広告料率の切り替え（8.224）');
const ok=T.ok;
const { T:W }=await loadWorker('adswitch');
let posts=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u);
  if(/discord/.test(url)){ posts.push(String((i&&i.body)||'')); return new Response(null,{status:204}); }
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv();
const BEFORE=Date.parse('2026-12-31T14:59:59.000Z'), AT=Date.parse('2026-12-31T15:00:00.000Z'), JAN5=Date.parse('2027-01-05T00:00:00.000Z');
const SET={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:'6', feeTax:10, fixed:0.40, pack:100, shipCharge:15, usTaxRate:8,
  baseProfit:600, linkRate:9, saleRate:9, targetMode:'auto', taxRefund:true, stampDisc:true, dutyShip:false };
const put=async(st,at)=>env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:at||'2026-12-10T00:00:00.000Z', settings:st }),at||'2026-12-10T00:00:00.000Z').run();

console.log('=== ① 時刻の決まり ===');
ok(W.AD_SWITCH.at==='2026-12-31T15:00:00.000Z'&&W.AD_SWITCH.to===8&&W.AD_SWITCH.from===6,'★★切り替えは 2026-12-31T15:00Z（＝2027-01-01 0:00 日本時間）・6% → 8%');
ok(W.autoAdOf(SET,BEFORE)==6,'★前の日の 23:59:59（日本時間）は 6%');
ok(W.autoAdOf(SET,AT)===8,'★★0:00 ちょうどから 8%（15分ごとの回の前でも値付けは 8%）');
ok(W.autoAdOf({ autoAdRate:'' },AT)===8&&W.autoAdOf({},AT)===8,'★⚙が空（既定の 6%）でも 8%');
ok(W.autoAdOf({ autoAdRate:'7' },AT)==7,'★⚙が 6% 以外（人が先に変えた）なら、その値のまま');
ok(W.autoAdOf({ autoAdRate:'6', autoAdSwitch:'20270101' },JAN5)==6,'★★切り替えの印のあとに人が 6% に戻したら 6%（上書きしない）');
ok(W.autoAdOf({ autoAdRate:'8', autoAdSwitch:'20270101' },JAN5)==8,'切り替えたあとは ⚙ の 8%');
const sB=W.pricingS(SET,160.36,BEFORE), sA=W.pricingS(SET,160.36,AT);
ok(sB.adRate===6&&sA.adRate===8,'★★値付けの設定（pricingS）の広告料率：前 6%・後 8%（ほかの値は同じ）');
ok(sB.fee===sA.fee&&sB.baseProfit===sA.baseProfit&&sB.shipCharge===sA.shipCharge,'広告料率のほかは変えない（配送の設定もそのまま）');
ok(W.pricingS(SET,160.36).adRate===(Date.now()>=AT?8:6),'★時刻を渡さないときは今の時刻で決める（12月のうちは 6% のまま・今は変えない）');

console.log('\n=== ② 15分ごとの回：時刻の前は何もしない ===');
await put(Object.assign({},SET));
let r=await W.jobAdSwitch(env,BEFORE);
let cur=await W.settingsGet(env);
ok(!r.done&&cur.settings.autoAdRate==='6'&&cur.settings.autoAdSwitch===undefined&&posts.length===0,'★★前は ⚙ を変えない・知らせない');

console.log('\n=== ③ 時刻を過ぎた最初の回：⚙ を 8% に書き替えて印 ===');
r=await W.jobAdSwitch(env,AT+60000);
cur=await W.settingsGet(env);
console.log('   '+JSON.stringify({ r, ad:cur.settings.autoAdRate, mark:cur.settings.autoAdSwitch, at:cur.at }));
ok(r.done&&r.changed&&cur.settings.autoAdRate==='8'&&cur.settings.autoAdSwitch==='20270101','★★⚙（D1）を 8% に・切り替え済みの印');
ok(cur.at==='2026-12-31T15:01:00.000Z','★保存の時刻は切り替えた時刻（画面がほかの端末の設定として取り込む）');
ok(cur.settings.fee===13.6&&cur.settings.shipCharge===15&&cur.settings.baseProfit===600,'★ほかの⚙の値は消さない・変えない');
const lg=await env.DB.prepare(`SELECT role,keys,before_json,after_json FROM settings_log ORDER BY id DESC LIMIT 1`).first();
ok(lg&&lg.role==='pj-sync'&&/autoAdRate/.test(lg.keys)&&JSON.parse(lg.before_json).autoAdRate==='6'&&JSON.parse(lg.after_json).autoAdRate==='8','★設定の履歴に残す（前 6・後 8・pj-sync）');
ok(posts.length===1&&/6% → 8%/.test(posts[0]),'★内部の Discord に「6% → 8%」を1回だけ知らせる');
ok(W.pricingS(cur.settings,160.36,JAN5).adRate===8,'切り替えたあとの値付けは 8%');

console.log('\n=== ④ 2回目からは何もしない・人が戻したら上書きしない ===');
r=await W.jobAdSwitch(env,AT+900000);
ok(!r.done&&posts.length===1,'★★2回目の回は何もしない（知らせも出さない）');
await put(Object.assign({},cur.settings,{ autoAdRate:'6' }),'2027-01-03T00:00:00.000Z');
r=await W.jobAdSwitch(env,JAN5);
cur=await W.settingsGet(env);
ok(!r.done&&cur.settings.autoAdRate==='6'&&W.pricingS(cur.settings,160.36,JAN5).adRate==6,'★★印のあとに人が 6% に戻したら、6% のまま（自動で 8% にしない）');

console.log('\n=== ⑤ 時刻のときに ⚙ が 6% 以外なら変えない ===');
posts=[];
await put(Object.assign({},SET,{ autoAdRate:'7' }));
r=await W.jobAdSwitch(env,AT);
cur=await W.settingsGet(env);
ok(r.done&&!r.changed&&cur.settings.autoAdRate==='7'&&cur.settings.autoAdSwitch==='20270101','★⚙が 7% なら 7% のまま（印だけ付ける）');
ok(posts.length===1&&/変えていません/.test(posts[0]),'その旨を内部の Discord に知らせる');

console.log('\n=== ⑥ ⚙がまだ無い（D1 が空）でも止まらない ===');
await env.DB.prepare(`DELETE FROM sync_state WHERE k='ui.settings'`).run();
r=await W.jobAdSwitch(env,AT);
cur=await W.settingsGet(env);
ok(r.done&&cur.settings.autoAdRate==='8'&&cur.settings.autoAdSwitch==='20270101','空の ⚙ は既定の 6% として 8% に');

console.log('\n=== ⑦ 15分ごとの回の最初に呼ぶ・ほかの試験は遠い先にずらす ===');
const fs=await import('node:fs');
const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
const i15=src.indexOf('if (cron.indexOf("*/15") === 0)');
const iA=src.indexOf('await jobAdSwitch(env)',i15);
ok(i15>0&&iA>i15&&iA<src.indexOf('await jobMwAmzNow(env)',i15)&&iA<src.indexOf('mwAmzApplyTick(env, false)',i15)&&iA<src.indexOf('await jobOrders(env, 0)',i15)&&iA<src.indexOf('return;',i15),'★★15分ごとの回で、値付けの処理（Amazon の値段・適用・注文・段取り）より先に切り替えを見る');
const lib=fs.readFileSync(new URL('./lib.mjs',import.meta.url),'utf8'), run=fs.readFileSync(new URL('./run.sh',import.meta.url),'utf8');
ok(/PJ_AD_SWITCH_AT='9999/.test(lib)&&/PJ_AD_SWITCH_AT='9999/.test(run),'★年が明けても今までの試験は 6% のまま通る（試験だけ時刻を遠い先に）');
await T.done();
