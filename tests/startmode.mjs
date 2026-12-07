/* Worker：⚙「出品時の開始価格」（csvStartMode）がまだ無ければ cost を入れて返す（8.196・カジの依頼）
   ・GET /settings：設定があって csvStartMode が無ければ cost を入れて保存し、返す（保存時刻 at は変えない・履歴に残す）
   ・すでに値があれば変えない。設定が1つも無いときは何もしない
   ・作業者のキーでは書き替えられない（管理者だけの項目） */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：出品時の開始価格の既定（8.196）');
const ok=T.ok;
const { worker }=await loadWorker('startmode');
const env=makeEnv({ STAFF_KEY:'staff-key-123' });
globalThis.fetch=async(u)=>{ if(/discord/.test(String(u)))return new Response(null,{status:204}); throw new Error('外へ出てはいけない: '+u); };
const call=async(path,init,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,Object.assign({ headers:{ 'X-PJ-Key':key||'k', 'content-type':'application/json' } },init||{})),env,{ waitUntil(){} }))).body;
const AT='2026-12-01T00:00:00.000Z';

let d=await call('/settings');
ok(d.ok&&!('csvStartMode' in (d.settings||{})),'設定が1つも無いときは何もしない');

await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`).bind(JSON.stringify({ at:AT, settings:{ baseProfit:'1000' } })).run();
d=await call('/settings');
ok(d.settings.csvStartMode==='cost'&&d.settings.baseProfit==='1000','★★★まだ無ければ cost を入れて返す（ほかの項目はそのまま）');
ok(d.at===AT,'★保存時刻は変えない（端末の突き合わせに影響しない）');
const row=await env.DB.prepare(`SELECT v FROM sync_state WHERE k='ui.settings'`).first();
ok(JSON.parse(row.v).settings.csvStartMode==='cost','★pj-sync に保存する');
const lg=await env.DB.prepare(`SELECT keys, role FROM settings_log ORDER BY id DESC LIMIT 1`).first();
ok(lg&&lg.keys==='csvStartMode'&&lg.role==='pj-sync','設定の履歴に残す');

await call('/settings',{ method:'POST', body:JSON.stringify({ at:'2026-12-02T00:00:00.000Z', settings:{ csvStartMode:'amz' }, user:true }) });
d=await call('/settings');
ok(d.settings.csvStartMode==='amz','★管理者が amz にしたら amz のまま（上書きしない）');
const s2=await call('/settings',{ method:'POST', body:JSON.stringify({ at:'2026-12-03T00:00:00.000Z', settings:{ csvStartMode:'cost' }, user:true }) },'staff-key-123');
ok((s2.denied||[]).indexOf('csvStartMode')>=0||s2.error,'★作業者のキーでは書き替えられない（管理者だけの項目）');
d=await call('/settings');
ok(d.settings.csvStartMode==='amz','作業者が送っても変わらない');
T.done();
