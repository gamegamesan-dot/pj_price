/* Worker：MW 候補の相場の「未調査」が減らない件（8.194・カジの報告）と、英題の言語の診断

   起きたこと：MW 候補の mwMktJudge が 'none'（未調査）の行が74件あり、「eBayの相場を調べる」を2回押しても減らなかった。
   ・前は「写真がある行」を先に拾っていたので、写真があって7日より古い行が1回の件数より多いと、一度も調べていない行に届かなかった
     → 一度も調べていない行をいちばん先に
   ・1件で例外が出ると、その回に調べた分を全部書かずに終わっていた → その行を err（理由つき）にして次へ・20件ごとに書く
   ・同じ JAN の代表が2行あっても1回だけ調べる
   **eBay には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：相場の未調査が減らない件・英題の言語の診断（8.194）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwmkt2');
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec' });

let calls=[], boom={};
globalThis.fetch=async(u,i)=>{
  const url=String(u);
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/item_summary\/search/.test(url)){
    const g=new URL(url).searchParams.get('gtin'); calls.push(g);
    if(boom[g])throw new Error('network lost');
    return new Response(JSON.stringify({ total:1, itemSummaries:[{ itemId:'v1|1|0', title:'x', condition:'New', price:{ value:'30.00', currency:'USD' }, shippingOptions:[{ shippingCost:{ value:'5.00' } }] }] }),{status:200});
  }
  if(/discord/.test(url))return new Response(null,{status:204});
  throw new Error('外へ出てはいけない: '+url);
};
const put=async(path,body)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  {method:'POST',headers:{'X-PJ-Key':'k','content-type':'application/json'},body:JSON.stringify(body)}),env,{ waitUntil(){} }))).body;
const jan=(n)=>'49'+String(10000000000+n);           // 13桁
const row=(j,x)=>Object.assign({ jan:j, sha:'M200', idx:0, kishu:'NS', name:j+'の商品', list_price:5000, release:'2025/01/01', cond:'新品',
  wholesale:3000, stock:5, note:'', ship_text:'即日出荷', ship_days:0 },x||{});

/* 写真があって7日より古い行 8件（相場の控えあり）・一度も調べていない行 4件（写真なし）。 */
const STALE=[...Array(8)].map((_,i)=>jan(i+1)), NEVER=[...Array(4)].map((_,i)=>jan(i+101));
let r=await put('/mw/stock',{ at:'2026-12-01T00:00:00Z', part:1, parts:1, rows:STALE.concat(NEVER).map((j)=>row(j)) });
ok(r.ok===true,'候補12件');
const old=new Date(Date.now()-9*86400000).toISOString();
for(const j of STALE){
  await env.DB.prepare(`INSERT INTO mw_market (jan,n,n_new,low,err,checked_at,created_at) VALUES (?1,1,1,30,'',?2,?2)`).bind(j,old).run();
  await env.DB.prepare(`INSERT INTO mw_img (jan,pos,url,w,h,ok,created_at) VALUES (?1,0,'https://matchingworld.asia/products/1/1/1.jpg',800,800,1,?2)`).bind(j,old).run().catch(()=>{});
}
const pics=await env.DB.prepare(`SELECT COUNT(DISTINCT jan) AS n FROM mw_img WHERE ok=1`).first();
ok(+pics.n===8,'写真がある行 8件（取り直しの対象）');

console.log('=== ① 1回の件数（5件）より取り直しが多くても、一度も調べていない行を先に ===');
{
  calls=[];
  const d=await put('/mw/market',{ limit:5, kishu:'NS' });
  console.log('   '+JSON.stringify({ asked:d.asked, done:d.done, never:d.never, never_left:d.never_left, left:d.left, calls }));
  ok(NEVER.every((j)=>calls.indexOf(j)>=0)&&calls.indexOf(NEVER[0])<calls.indexOf(STALE[0]),'★★★一度も調べていない4件を、写真がある古い行より先に調べる');
  ok(d.never===4&&d.never_left===0&&d.left===7,'返り：一度も調べていない 4件・その残り 0・全体の残り 7');
  const n=await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_market WHERE jan IN (${NEVER.map(()=>'?').join(',')})`).bind(...NEVER).first();
  ok(+n.n===4,'★相場の控えが入る（未調査が減る）');
}

console.log('=== ② 1件で例外が出ても、ほかの行は書き、その行は err（理由つき）===');
{
  const A=[jan(201),jan(202),jan(203)];
  await put('/mw/stock',{ at:'2026-12-02T00:00:00Z', part:1, parts:1, rows:STALE.concat(NEVER,A).map((j)=>row(j)) });
  boom={}; boom[A[1]]=1; calls=[];
  const d=await put('/mw/market',{ limit:3, kishu:'NS' });
  ok(d.ok===true&&d.done===3&&d.failed===1,'★例外で止まらず3件とも進む（失敗 1）');
  const m=await env.DB.prepare(`SELECT jan, err, checked_at FROM mw_market WHERE jan IN (?1,?2,?3) ORDER BY jan`).bind(...A).all();
  const by={}; m.results.forEach((x)=>{ by[x.jan]=x; });
  ok(by[A[0]]&&by[A[0]].err===''&&by[A[2]]&&by[A[2]].err==='','★★ほかの行の相場は書かれる（前は全部捨てていた）');
  ok(by[A[1]]&&/^exception: network lost/.test(by[A[1]].err)&&by[A[1]].checked_at,'例外の行は err（理由つき）にする＝未調査ではなく「調べられなかった」');
  boom={};
}

console.log('=== ③ 同じ JAN の代表が2行あっても1回だけ ===');
{
  const D=jan(301);
  await put('/mw/stock',{ at:'2026-12-03T00:00:00Z', part:1, parts:1, rows:STALE.concat(NEVER,[D]).map((j)=>row(j)) });
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,cond,wholesale,stock,ship_days,pick,row_hash,seen_at,created_at) VALUES (?1,'M300',0,'NS','x','新品',3100,5,0,1,'h',?2,?2)`).bind(D,new Date().toISOString()).run();
  calls=[];
  const d=await put('/mw/market',{ limit:10, kishu:'NS' });
  ok(calls.filter((g)=>g===D).length===1,'★同じ JAN は1回だけ調べる');
}

console.log('=== ④ 診断：英題の言語（W- の出品）・相場の控えの状態（SQL が今の表で通る）===');
{
  const dg=await import('../proxy-sync/d1-diag.mjs');
  ok(dg.langOf('MLB The Show 25 英語版 - PS5','','4988601009973')==='en'&&dg.langOf('ソフト','アジア版','4988601009973')==='en','英語版・アジア版 → en');
  ok(dg.langOf('ソフト','','0710425597599')==='foreign'&&dg.langOf('ソフト','','4988601009973')===''&&dg.langOf('ソフト 韓国版','','4988601009973')==='foreign','JAN が日本でない・韓国版 → foreign／日本の JAN だけ → 日本版');
  const now=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES ('W1','new','ebay','PS5 MLB The Show 25 Japanese Ver. Japan Import','256700000001','W-'||?1,1,?2)`).bind(NEVER[0],now).run();
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES ('W2','new','ebay','PS5 Some Game Japanese Ver. Japan Import','256700000002','W-'||?1,0,?2)`).bind(NEVER[1],now).run();
  await env.DB.prepare(`UPDATE mw_stock SET name='MLB The Show 25 英語版 - PS5' WHERE jan=?1`).bind(NEVER[0]).run();
  const rows=(await env.DB.prepare(dg.Q_LANG).all()).results;
  const o=dg.langSummary(rows);
  const txt=dg.langText(o).join('\n');
  console.log(txt.split('\n').map((x)=>'   | '+x).join('\n'));
  ok(o.en===1&&o.bad.length===1&&o.bad[0].item==='256700000001'&&o.badLive===1,'★英語版なのに eBay の英題が Japanese Ver. の出品を数える');
  ok(!/MLB|Show/.test(txt)&&/JAN …/.test(txt),'ログに商品名を出さない（JAN は下4桁）');
  const st=await env.DB.prepare(dg.Q_MKT.state.replace('?1',"'"+old+"'")).all();
  ok(Array.isArray(st.results)&&st.results.length>0,'相場の控えの状態の SQL が通る');
  for(const k of ['errs','runs','dup']){ const x=await env.DB.prepare(dg.Q_MKT[k]).all(); ok(Array.isArray(x.results),'SQL が通る：'+k); }
}

T.done();
