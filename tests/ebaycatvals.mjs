/* Worker：GET /ebay/cat が、必須の項目の eBay の候補（vals）も返す（8.209・カジの報告・12/10）

   スマホで出品の Item specifics の欄で、必須の項目を eBay の候補（getItemAspectsForCategory の値・D1 の ebay_cat.aspects）から選べるように、
   一覧に必須の項目だけ候補を足す（20個まで・1つ65文字まで）。必須でない項目は名前だけ（今までどおり）。eBay は呼ばない。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：カテゴリの一覧に必須の項目の候補（8.209）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('ebaycatvals');
globalThis.fetch=async(u)=>{ throw new Error('外へ出てはいけない: '+String(u)); };
const env=makeEnv({});
const many=Array.from({ length:25 },(_,i)=>'Value '+i);
const aspects=[{ name:'Type', need:true, vals:['Doll','Doll Playset','Fashion Doll'] },
  { name:'Brand', need:false, vals:['Takara Tomy'] },
  { name:'Character Family', need:true, vals:many.concat(['x'.repeat(80)]) },
  { name:'Material', need:true, vals:[] }];
await env.DB.prepare(`INSERT INTO ebay_cat (code,name,ja,path,need,aspects,tpl,at,created_at) VALUES (?1,?2,'',?3,?4,?5,'261055',?6,?6)`)
  .bind('262346','Dolls & Doll Playsets','Toys & Hobbies > Dolls','Type,Character Family,Material',JSON.stringify(aspects),new Date().toISOString()).run();
const r=(await asJson(await worker.fetch(new Request('https://x/ebay/cat',{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
console.log('=== 一覧 ===');
const row=(r.rows||[]).find((x)=>x.code==='262346')||{};
console.log('   '+JSON.stringify({ need:row.need, opt:row.opt, vals:Object.keys(row.vals||{}) }));
ok(r.ok&&row.need.join()==='Type,Character Family,Material'&&row.opt.join()==='Brand','名前の一覧は今までどおり');
ok((row.vals||{}).Type.join('|')==='Doll|Doll Playset|Fashion Doll','★★★必須の項目の候補を返す');
ok(!('Brand' in (row.vals||{})),'★必須でない項目の候補は返さない（重くしない）');
ok((row.vals||{})['Character Family'].length===20,'候補は20個まで');
ok(!('Material' in (row.vals||{})),'候補の無い項目は入れない');
ok(W.ebayCatNeedVals([{ name:'A', need:true, vals:['y'.repeat(80)] }]).A[0].length===65&&JSON.stringify(W.ebayCatNeedVals(null))==='{}','1つ65文字まで・壊れた値でも落ちない');
await T.done();
