/* Worker：自動配信の候補の「相場が取れていない」「採寸がない」を減らす（8.152・カジの依頼・その2）

   ① 値段：自動の取り直しで、まだ一度も値段を取っていない行を毎回 20件（getItemOffersBatch 1回ぶん）先に回す
   ② 手数料：FBA の見積もりが出せない品（fee_kind 'fba_ng'）は「自分で発送」の実額（販売手数料＋消費税）を会員向けに使う
   ③ 採寸：採寸が足りない行を、毎時 60件ずつ Amazon（SP-API の Catalog）に聞き直す（前は⚙から押したときだけ） */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv } from './lib.mjs';
const T=harness('Worker：自動配信の候補を増やす（値段・手数料・採寸・8.152）');
const ok=T.ok;
const { T:W }=await loadWorker('subfill');
globalThis.fetch=async()=>new Response('{}',{status:200});
const jan=(i)=>'49023714'+String(10000+i).slice(-5);
const hrs=(h)=>new Date(Date.now()-h*3600000).toISOString();

console.log('=== ① まだ値段の無い行を先に ===');
{
  const env=makeEnv({ STAFF_KEY:'s' });
  const put=(j,w)=>env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,pick,seen_at,gone_at,created_at)
    VALUES (?1,'い',0,'NS2','x',7678,'','新品',?2,9,'','即日',0,'h',1,?3,NULL,?3)`).bind(j,w||3000,'2026-11-10T00:00:00Z').run();
  /* 30件は値段があって古い（4日前・取り直しの対象）。3件はまだ値段が無い。 */
  for(let i=0;i<30;i++){ await put(jan(i)); await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,basis,new_n,checked_at,fee_total,price_at) VALUES (?1,?2,'n',9000,'カート',3,?3,1500,?3)`).bind(jan(i),'B0OLD'+String(10000+i),hrs(96)).run(); }
  for(let i=30;i<33;i++){ await put(jan(i),1000); await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,checked_at) VALUES (?1,?2,'n',?3)`).bind(jan(i),'B0NEW'+String(10000+i),hrs(1)).run(); }
  const opt={ kishu:'', new_only:1, ship_max:3, stock_min:1, limit:0 };
  const a=await W.mwScanPrice(env,W.newRun('t'),Object.assign({ order:'auto' },opt),Date.now()-1);
  console.log('   '+JSON.stringify({ asked:a.asked, new_first:a.new_first, head:a.head }));
  ok(a.asked===33&&a.new_first===3&&a.head.slice(0,3).sort().join()===[jan(30),jan(31),jan(32)].join(),'★★★自動の回は、まだ値段の無い行を先に（枠の20件まで）');
  const b=await W.mwScanPrice(env,W.newRun('t'),opt,Date.now()-1);
  ok(!b.new_first&&b.head.slice(0,3).sort().join()===[jan(30),jan(31),jan(32)].join()&&b.head[3]===jan(0),'★手で押した回（auto でない）の並びは今までどおり（値段の時刻の古い順・まだ無い行が先）');
}

console.log('=== ② FBA 不可の品は「自分で発送」の手数料 ===');
{
  const env=makeEnv({ STAFF_KEY:'s' });
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{} }),at).run();
  const mk=async(j,fee)=>{
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note) VALUES (?1,'い',0,'ACCE','缶バッジ',9,500,'h',?2,?2,1,'新品',0,'即日','')`).bind(j,at).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total,fee_ref,fee_tax,fee_kind,fee_mfn) VALUES (?1,?2,'缶バッジ',2000,?3,?3,?4,?5,?6,?7,?8)`)
      .bind(j,'B0FEE'+j.slice(-5),at,fee.total,fee.ref,fee.tax,fee.kind,fee.mfn).run();
    await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,900,'',?2,?2,?2,?2)`).bind(j,at).run();
  };
  await mk(jan(50),{ total:null, ref:200, tax:20, kind:'fba_ng', mfn:1 });     // FBA 不可・自分で発送の実額あり
  await mk(jan(51),{ total:null, ref:null, tax:null, kind:'other', mfn:0 });   // 原因が別（埋めない）
  await mk(jan(52),{ total:700, ref:200, tax:20, kind:'', mfn:0 });            // FBA の見積もりあり（今までどおり）
  const cfg=await W.subSettings(env);
  const rows=await W.subRows(env,cfg);
  const by={}; rows.forEach((r)=>{ by[r.jan]=r; });
  console.log('   '+JSON.stringify(rows.map((r)=>({ j:r.jan.slice(-2), fee:r.fee_total, gross:r.gross }))));
  ok(by[jan(50)].fee_total===220&&by[jan(50)].gross===2000-220-900,'★★★FBA 不可の品は、自分で発送の実額（販売手数料＋消費税）で粗利を出す');
  ok(!(by[jan(51)].fee_total>0)&&by[jan(51)].gross===null,'★★原因が別の品は埋めない（当てずっぽうは出さない）');
  ok(by[jan(52)].fee_total===700,'★FBA の見積もりがある品は今までどおり');
  const c=await W.subAutoCands(env,cfg,{});
  const cb={}; c.forEach((r)=>{ cb[r.jan]=r; });
  ok(Number(cb[jan(50)].fee_total)===220,'★★★自動配信の候補でも同じ（相場が取れていない、にならない）');
}

console.log('=== ③ 採寸を毎時聞き直す ===');
{
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  const a=src.indexOf('async scheduled('), hourly=src.indexOf('await jobHourly(env);',a);
  ok(hourly>0&&/jobMwDim\(env, \{ go: true, limit: MW_DIM_AUTO \}\)/.test(src.slice(hourly,hourly+600))&&W.MW_DIM_AUTO===60,'★★★毎時（jobHourly のあと）に採寸の足りない行を60件ずつ聞き直す');
}
await T.done();
