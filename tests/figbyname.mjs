/* 英題のWorker（proxy-title）：JAN の無い品を、手で入れた日本語名から作る（8.215・カジの依頼）

   箱の写真で探した品（JAN なし）で、人が商品名（日本語）を手で入れたときは by_name:true で /figure-titles に送る。
   ・Amazon・eBay は引けないので呼ばない。日本語名だけから AI に5項目を作らせる。結果は必ず review（人が確かめる）
   ・キャッシュは日本語名のハッシュごと（全角・半角・空白の違いは同じ名前）
   ・by_name が無いとき・JAN／ASIN があるときは今までどおり
   ・作品名は海外の正式な英語名（怪獣8号 → Kaiju No. 8。No. 8 だけにしない）と AI への指示文に書く（/photo-id も）
   **Claude・Amazon・eBay には本当には問い合わせない**（応答はすべて作り物）。 */
import { harness, makeKV, asJson } from './lib.mjs';
const T=harness('英題のWorker：JAN なしの品を日本語名から（8.215）');
const ok=T.ok;
const W=await import('file://'+process.cwd()+'/proxy-title/worker.js?byname=1');
const worker=W.default;
/* 本物の KV は get(k,'json') で JSON を返す（共通の makeKV は文字のまま返すので、ここで読み替える）。 */
const kv=makeKV(); const kvGet=kv.get.bind(kv);
kv.get=async(k,t)=>{ const v=await kvGet(k); return (t==='json'&&typeof v==='string')?JSON.parse(v):v; };
const env={ PJ_ACCESS_KEY:'k', ANTHROPIC_API_KEY:'sk-test', TITLE_CACHE:kv };
const ORIGIN='https://gamegamesan-dot.github.io';
let calls=[];
const AI={ brand:'', series:'Kaiju No. 8', series_short:'Kaiju No. 8', chara:'Kafka Hibino', chara_short:'Kafka Hibino', chara_alias:'',
  item_name:'Night Light', variant:'', line:'', item_type:'other', confidence:'medium', same_item:false };
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, body:o.body?String(o.body):'' });
  if(/api\.anthropic\.com\/v1\/messages/.test(url))
    return new Response(JSON.stringify({ content:[{ type:'text', text:JSON.stringify(AI) }], stop_reason:'end_turn' }),{status:200});
  throw new Error('外へ出てはいけない: '+url);
};
const req=(body)=>new Request('https://pj-title.example/figure-titles',{ method:'POST',
  headers:{ 'content-type':'application/json', 'X-PJ-Key':'k', 'Origin':ORIGIN }, body:JSON.stringify(body) });
const call=async(items)=>asJson(await worker.fetch(req({ items }),env));
const NAME='サンライズポップ 怪獣8号 ナイトライト 8号 フィギュア';

console.log('=== ① 日本語名だけから5項目を作る ===');
{
  calls=[];
  const r=await call([{ jan:'', asin:'', ja_title:NAME, condition:'new', by_name:true, maker:'', hint:'' }]);
  const x=r.body.results[0];
  console.log('   '+JSON.stringify({ status:x.status, key:x.key, series:x.fields.series, src:x.sources, note:x.note }));
  ok(r.status===200&&x.fields.series==='Kaiju No. 8'&&x.fields.item_name==='Night Light','★★★JAN も ASIN も無くても、日本語名から5項目を返す');
  ok(x.status==='review'&&x.sources.join()==='translation'&&/手で入れた日本語名/.test(x.note),'★★結果は必ず review・どこから作ったか（translation）');
  ok(/^ja:[0-9a-f]{32}$/.test(x.key),'キャッシュのキーは日本語名のハッシュ（名前そのものは入れない）');
  ok(calls.length===1&&/anthropic/.test(calls[0].url),'★★★Amazon・eBay は呼ばない（Claude だけ）');
  const m=JSON.parse(calls[0].body).messages[0].content;
  ok(m.indexOf(NAME)>=0&&/Amazon Japan name: \(none\)/.test(m)&&/eBay candidate titles:\n- \(none\)/.test(m),'★AI には日本語名だけを渡す');
}

console.log('=== ② キャッシュ（全角・半角・空白の違いは同じ名前）===');
{
  calls=[];
  const r=await call([{ jan:'', asin:'', ja_title:'サンライズポップ　怪獣８号 ナイトライト ８号 フィギュア', by_name:true }]);
  const x=r.body.results[0];
  console.log('   '+JSON.stringify({c:x.cached,n:calls.length,k:x.key}));
  ok(x.cached===true&&calls.length===0&&x.fields.series==='Kaiju No. 8','★★同じ名前はキャッシュから（Claude を呼ばない）');
  calls=[];
  const r2=await call([{ jan:'', asin:'', ja_title:'怪獣8号 ナイトライト', by_name:true }]);
  ok(!r2.body.results[0].cached&&calls.length===1,'別の名前は作り直す');
}

console.log('=== ③ 今までどおりのとき ===');
{
  calls=[];
  const r=await call([{ jan:'', asin:'', ja_title:NAME }]);
  ok(r.body.results[0].status==='invalid_id'&&calls.length===0,'★★★by_name が無いときは今までどおり invalid_id（JAN もASIN も無い行は作らない）');
  const r2=await call([{ jan:'', asin:'', ja_title:'  ', by_name:true }]);
  ok(r2.body.results[0].status==='invalid_id','★日本語名が空なら by_name でも作らない');
  calls=[];
  const r3=await call([{ jan:'4902370550467', asin:'', ja_title:NAME, by_name:true }]);
  ok(/^jan:/.test(r3.body.results[0].key)||r3.body.results[0].status==='invalid_id','JAN があるときは JAN の作り方（by_name は使わない）');
}

console.log('=== ④ AI への指示文：作品名は海外の正式な英語名 ===');
{
  const F=W.__test.FIG_SYSTEM, P=W.__test.PHOTO_SYSTEM;
  ok(/怪獣8号 -> "Kaiju No\. 8"/.test(F)&&/never "No\. 8"/.test(F),'★★★/figure-titles：怪獣8号 → Kaiju No. 8（No. 8 だけにしない）');
  ok(/official English release/.test(F)&&/series must not be empty/.test(F),'★★作品名は海外の正式な英語名・日本語名にあれば必ず入れる');
  ok(/怪獣8号 -> "Kaiju No\. 8"/.test(P),'★★/photo-id（箱の写真）も同じ');
  const h1=await W.__test.figNameHash('怪獣8号 ナイトライト'), h2=await W.__test.figNameHash('怪獣８号　ナイトライト');
  ok(h1===h2&&h1.length===32,'名前のハッシュは全角・半角・空白の違いを同じにする');
}

T.done();
