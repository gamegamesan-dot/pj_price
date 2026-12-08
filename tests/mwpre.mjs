/* Worker：MW 無在庫の候補から予約品（発売日がまだ先の品）を外す（8.203・カジの報告）

   発売日 2026/12/10 の予約品が eBay で売れてしまった。
   ・発売日（mw_stock.release）が「今日（日本時間）＋2日」以降の行は候補から外す（今日 12/9 → 12/11 以降を外し、12/10 は残す）
   ・書き方がまちまち（2026/12/10・2026-12-10・2026年12月10日）。「2026年12月」は月末・「未定」も外す・空欄と「発売中」は残す
   ・release が空なら備考（「2026/12/10/(木)発売新作」）で判定する
   ・日数は ⚙ mwPreDays（既定 2）
   ・/mw/list・/mw/count・/mw/market（相場の調査）・毎日の見直し（jobMwDrop：数量0の予約品は戻さない）
   ・診断：いま出ている W- のうち予約品の一覧（ログは ItemID・JAN 下4桁・発売日・数量だけ）
   **eBay には本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, get, asJson } from './lib.mjs';
const T=harness('Worker：予約品を MW の候補から外す（8.203）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwpre');
const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
let sent=[], browse=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/item_summary\/search/.test(url)){ browse.push(new URL(url).searchParams.get('gtin')); return new Response(JSON.stringify({ total:0, itemSummaries:[] }),{status:200}); }
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item>'
      +'<PrimaryCategory><CategoryID>139973</CategoryID></PrimaryCategory><SKU>W-X</SKU><Quantity>1</Quantity>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus><CurrentPrice currencyID="USD">60</CurrentPrice></SellingStatus></Item></GetItemResponse>',{status:200});
    sent.push({ call, body:String(o.body||'') });
    return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack></ReviseInventoryStatusResponse>',{status:200});
  }
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/frankfurter|exchangerate|open\.er-api|fx/i.test(url))return new Response('{}',{status:500});
  return new Response('{}',{status:200});
};
const ST={ fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176 };
const setSt=async(extra)=>{ await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},ST,extra||{}) })).run(); };
await setSt();
const put=async(path,body)=>asJson(await worker.fetch(new Request('https://x'+path,
  {method:'POST',headers:{'X-PJ-Key':'k','content-type':'application/json'}, body:JSON.stringify(body)}),env));
const list=async(q)=>(await asJson(await worker.fetch(get('/mw/list'+q),env))).body;
/* 今日（日本時間）から d 日後の YYYY-MM-DD と、MW の書き方（YYYY/MM/DD）。 */
const day=(d)=>new Date(Date.now()+9*3600000+d*86400000).toISOString().slice(0,10);
const sl=(d)=>day(d).replace(/-/g,'/');

console.log('=== ① 発売日の読み方 ===');
{
  const R=W.mwRelYmd;
  const cases=[
    [['2026/12/10',''],'2026-12-10','2026/12/10'],
    [['2026-12-10',''],'2026-12-10','2026-12-10'],
    [['2026年12月10日',''],'2026-12-10','2026年12月10日'],
    [['２０２６／１２／１０',''],'2026-12-10','全角の 2026／12／10'],
    [['2026.1.5',''],'2026-01-05','2026.1.5'],
    [['2026年12月',''],'2026-12-31','日の無い 2026年12月 → 月末'],
    [['2027年2月',''],'2027-02-28','2027年2月 → 2/28'],
    [['2026/12',''],'2026-12-31','2026/12 → 月末'],
    [['発売日未定',''],'TBD','未定'],
    [['未定','2026/12/10/(木)発売新作'],'TBD','release の「未定」が先'],
    [['発売中',''],'','発売中は残す'],
    [['',''],'','空欄は残す'],
    [['','2026/12/10/(木)発売新作'],'2026-12-10','空欄＋備考「2026/12/10/(木)発売新作」'],
    [['','2026年12月10日発売予定'],'2026-12-10','空欄＋備考「2026年12月10日発売予定」'],
    [['','発売日未定・予約受付中'],'TBD','空欄＋備考「発売日未定」'],
    [['','入荷 2026/12/10 予定'],'','備考に日付があっても「発売」が無ければ読まない'],
    [['','即日出荷'],'','備考に発売日が無い'],
    [['2026/13/01',''],'','ありえない月は読まない'],
    [['2026/02/30',''],'','ありえない日は読まない'],
  ];
  let bad=[];
  for(const [a,want,name] of cases){ const g=R(a[0],a[1]); if(g!==want)bad.push(name+'：'+JSON.stringify(g)+'（'+want+'）'); }
  if(bad.length)console.log('   '+bad.join('\n   '));
  ok(bad.length===0,'★★★書き方がまちまちでも日付として読める（'+cases.length+'通り）・月だけは月末・未定は TBD・発売中/空欄は残す・空欄は備考で判定');
}

console.log('=== ② 「今日＋日数」の境目（日本時間）===');
{
  const t=Date.parse('2026-12-09T03:00:00Z');                       // 日本時間 12/9 12:00
  ok(W.mwPreCutOf({},t)==='2026-12-11','★★★今日 12/9・既定2日 → 12/11 以降を外す');
  ok(!W.mwRelIsPre('2026-12-10','2026-12-11')&&W.mwRelIsPre('2026-12-11','2026-12-11')&&W.mwRelIsPre('TBD','2026-12-11'),
     '★★★12/10 は残す・12/11 は外す・未定は外す');
  ok(!W.mwRelIsPre('','2026-12-11'),'★読めない（空・発売中）は残す');
  ok(W.mwPreCutOf({},Date.parse('2026-12-08T15:30:00Z'))==='2026-12-11','★UTC では 12/8 でも、日本時間 12/9 0:30 なら 12/9 が今日');
  ok(W.mwPreDaysOf({})===2&&W.mwPreDaysOf({ mwPreDays:'' })===2&&W.mwPreDaysOf({ mwPreDays:'5' })===5
     &&W.mwPreDaysOf({ mwPreDays:0 })===0&&W.mwPreDaysOf({ mwPreDays:99 })===2&&W.mwPreDaysOf({ mwPreDays:'x' })===2,
     '★★⚙ mwPreDays：既定 2・0〜60 だけ使う');
  ok(W.mwPreCutOf({ mwPreDays:0 },t)==='2026-12-09','⚙ 0日なら今日以降の発売日を外す');
}

/* 候補（取り込み）。JAN の末尾2桁で区別する。 */
const J=(n)=>'49000000000'+String(n).padStart(2,'0');
const base={ sha:'MC02', idx:0, kishu:'NS', list_price:5000, cond:'新品', wholesale:2000, stock:9, ship_text:'即日出荷', ship_days:0 };
const rows=[
  { jan:J(1), name:'発売済み', release:'2025/01/01', note:'' },
  { jan:J(2), name:'明日発売', release:sl(1), note:'' },
  { jan:J(3), name:'2日後', release:sl(2), note:'' },
  { jan:J(4), name:'10日後', release:day(10), note:'' },
  { jan:J(5), name:'未定', release:'未定', note:'' },
  { jan:J(6), name:'来年の月だけ', release:(Number(day(0).slice(0,4))+1)+'年3月', note:'' },
  { jan:J(7), name:'発売中', release:'発売中', note:'' },
  { jan:J(8), name:'空欄', release:'', note:'' },
  { jan:J(9), name:'備考で予約', release:'', note:sl(5)+'/(木)発売新作' },
  { jan:J(10), name:'備考で明日', release:'', note:sl(1)+'/(水)発売新作' },
].map((r)=>Object.assign({},base,r));
const KEEP=[1,2,7,8,10].map(J), PRE=[3,4,5,6,9].map(J);

console.log('=== ③ 取り込みで発売日を読んで残す（rel_ymd）===');
{
  const r=await put('/mw/stock',{ rows, begin:true, done:true, total:rows.length, part:0 });
  ok(r.status===200,'★在庫を入れられた');
  const q=await env.DB.prepare(`SELECT jan, rel_ymd FROM mw_stock ORDER BY jan`).all();
  const by={}; for(const x of q.results)by[x.jan]=x.rel_ymd;
  console.log('   '+JSON.stringify(by).replace(/490000000/g,'…'));
  ok(by[J(1)]==='2025-01-01'&&by[J(3)]===day(2)&&by[J(5)]==='TBD'&&by[J(7)]===''&&by[J(9)]===day(5),'★★★取り込みのときに発売日（YYYY-MM-DD／TBD／空）を控える');
  /* 中身が変わった行は読み直す。 */
  const r2=await put('/mw/stock',{ rows:rows.map((x)=>x.jan===J(7)?Object.assign({},x,{ release:sl(20) }):x), begin:true, done:true, total:rows.length, part:0 });
  const g=await env.DB.prepare(`SELECT rel_ymd FROM mw_stock WHERE jan=?1`).bind(J(7)).first();
  ok(r2.status===200&&g.rel_ymd===day(20),'★★発売日が書き換わった行は読み直す（発売中 → 20日後）');
  await put('/mw/stock',{ rows, begin:true, done:true, total:rows.length, part:0 });
  const g2=await env.DB.prepare(`SELECT rel_ymd FROM mw_stock WHERE jan=?1`).bind(J(7)).first();
  ok(g2.rel_ymd==='','戻したら「発売中」＝残す');
}

console.log('=== ④ まだ読んでいない行（migrate-0093 の前からある行）を埋める ===');
{
  await env.DB.prepare(`UPDATE mw_stock SET rel_ymd=NULL`).run();
  const n=await W.mwRelFill(env);
  const q=await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_stock WHERE rel_ymd IS NULL`).first();
  const g=await env.DB.prepare(`SELECT rel_ymd FROM mw_stock WHERE jan=?1`).bind(J(9)).first();
  ok(n===rows.length&&q.n===0&&g.rel_ymd===day(5),'★★★NULL の行を release／備考から埋める（'+n+'行）');
  ok((await W.mwRelFill(env))===0,'埋め終わったら何もしない');
  await env.DB.prepare(`UPDATE mw_stock SET rel_ymd=NULL`).run();     // /mw/list が自分で埋めることも確かめる
}

console.log('=== ⑤ /mw/list・/mw/count：予約品を外す ===');
{
  const L=await list('?kishu=NS&limit=500');
  const got=L.rows.map((x)=>x.jan).sort();
  console.log('   n='+L.n+' pre_n='+L.pre_n+' pre_cut='+L.pre_cut+' rows='+got.map((j)=>j.slice(-2)).join(','));
  ok(JSON.stringify(got)===JSON.stringify(KEEP.slice().sort()),'★★★候補は 発売済み・明日・発売中・空欄・備考で明日 だけ（2日後・10日後・未定・来年の月・備考で予約 は外す）');
  ok(L.n===KEEP.length&&L.pre_n===PRE.length&&L.pre_cut===day(2)&&L.pre_days===2,'★★件数・外した件数・境目の日・日数を返す');
  const lite=await list('?kishu=NS&limit=500&offset=0&lite=1');
  ok(lite.n===KEEP.length&&lite.rows.length===KEEP.length,'★続きのページ（lite）も同じ条件');
  const c=(await asJson(await worker.fetch(get('/mw/count?kishu=NS'),env))).body;
  ok(c.n===KEEP.length,'★★/mw/count も同じ条件（'+c.n+'件）');
}

console.log('=== ⑥ /mw/market（相場の調査）も予約品を調べない ===');
{
  browse=[];
  const r=(await put('/mw/market',{ kishu:'NS' })).body;
  const set=new Set(browse);
  console.log('   done='+r.done+' 調べた '+[...set].map((j)=>String(j).slice(-2)).join(','));
  ok(PRE.every((j)=>!set.has(j))&&KEEP.every((j)=>set.has(j)),'★★★相場を調べるのは候補（予約品を外した行）だけ');
}

console.log('=== ⑦ ⚙ mwPreDays を変える ===');
{
  await setSt({ mwPreDays:11 });
  const L=await list('?kishu=NS&limit=500');
  const got=new Set(L.rows.map((x)=>x.jan));
  ok(got.has(J(3))&&got.has(J(4))&&got.has(J(9))&&!got.has(J(5))&&!got.has(J(6)),'★★11日にすると 2日後・10日後・備考の5日後は候補に戻る（未定・来年は外したまま）');
  await setSt({ mwPreDays:0 });
  const L0=await list('?kishu=NS&limit=500');
  ok(!L0.rows.some((x)=>x.jan===J(2)||x.jan===J(10))&&L0.rows.some((x)=>x.jan===J(1)),'0日なら明日発売も外す');
  await setSt();
}

console.log('=== ⑧ 毎日の見直し（jobMwDrop）：数量0の予約品は戻さない・出ている予約品の数量は変えない ===');
{
  const S=W.pricingS(ST,160); S.mwShipFee=176;
  const mwOk={ jan:J(1), wholesale:2000, stock:9, ship_days:0, gone_at:null, rel_ymd:'2025-01-01' };
  const mwPre={ jan:J(3), wholesale:2000, stock:9, ship_days:0, gone_at:null, rel_ymd:day(2) };
  const row=(q,j)=>({ asin:'B0PRE00001', cond:'new', prefix:'mwhobby', ebay_item_id:'1', ebay_sku:'W-'+j, ebay_qty:q, ebay_price:60, weight_g:150 });
  const cut=day(2);
  const a=W.mwDropPlan(S,row(0,J(3)),mwPre,null,1.15,null,{},null,{ preCut:cut });
  ok(a.act===''&&a.kind==='pre'&&/予約品（発売日 /.test(a.why),'★★★数量0の予約品は戻さない（理由：予約品）');
  const b=W.mwDropPlan(S,row(0,J(1)),mwOk,null,1.15,null,{},null,{ preCut:cut });
  ok(b.act==='relist'||b.act==='restock','発売済みは今までどおり戻す');
  const c=W.mwDropPlan(S,row(1,J(3)),mwPre,null,1.15,null,{},null,{ preCut:cut });
  ok(c.act!=='zero'&&c.pre===day(2),'★★出ている予約品は数量を変えない（印だけ）');
  const d=W.mwDropPlan(S,row(0,J(3)),Object.assign({},mwPre,{ rel_ymd:undefined, release:'未定' }),null,1.15,null,{},null,{ preCut:cut });
  ok(d.kind==='pre'&&/未定/.test(d.why),'rel_ymd が無ければ release から読む（未定）');
  const e=W.mwDropPlan(S,row(0,J(3)),mwPre,null,1.15,null,{});
  ok(e.kind!=='pre','preCut を渡さない呼び方は今までどおり');
  /* 日次の実行。 */
  await env.DB.prepare(`UPDATE mw_stock SET pick=1`).run();
  for(const [id,j,q] of [['18301',J(3),0],['18302',J(1),0],['18303',J(4),1]])
    await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,dropship,updated_at)
      VALUES (?1,'new','ebay','T','`+id+`','W-'||?2,?3,60,150,1,'x')`).bind('B0PRE'+id,j,q).run();
  sent=[];
  const r=await W.jobMwDrop(env,{ approve:true, src:'daily' });
  const acts=(r.rows||[]).map((x)=>x.jan.slice(-2)+':'+x.act);
  console.log('   '+JSON.stringify({ pre:r.pre, pre_cut:r.pre_cut, acts, plan:(r.plan||[]).map((x)=>x.jan.slice(-2)+':'+String(x.why).slice(0,50)) }));
  ok(r.pre===1&&r.pre_cut===day(2)&&!(r.rows||[]).some((x)=>x.jan===J(3)),'★★★日次：数量0の予約品（2日後）は数量1に戻さない');
  ok((r.rows||[]).some((x)=>x.jan===J(1)&&(x.act==='relist'||x.act==='restock')),'★発売済みの数量0は今までどおり戻す');
  ok(!(r.rows||[]).some((x)=>x.jan===J(4)&&x.act==='zero')&&!sent.some((x)=>/<ItemID>18303<\/ItemID><Quantity>0</.test(x.body)),'★★出ている予約品（10日後）の数量は変えない（カジの指示）');
  ok((r.plan||[]).some((x)=>x.jan===J(3)&&/予約品/.test(x.why)),'予定の理由に「予約品」');
}

console.log('=== ⑨ 診断：いま出ている W- の予約品の一覧（読むだけ）===');
{
  const D=await import('../proxy-sync/d1-diag.mjs');
  const items=[ { id:'18301', sku:'W-'+J(3), qty:0, title:'Secret Game A' }, { id:'18302', sku:'W-'+J(1), qty:1, title:'Old B' },
                { id:'18303', sku:'W-'+J(4), qty:1, title:'Secret Game C' }, { id:'18304', sku:'W-'+J(9), qty:1, title:'Secret D' },
                { id:'18305', sku:'X-1', qty:1, title:'other' } ];
  const mw=rows.map((x)=>({ jan:x.jan, pick:1, gone_at:null, name:'秘密の商品名'+x.jan.slice(-2), release:x.release, note:x.note }));
  const o=D.preList(W,{},items,mw,Date.now());
  ok(o.all===4&&o.live===3&&o.rows.map((x)=>x.id).join(',')==='18304,18303'&&o.zero.map((x)=>x.id).join(',')==='18301','★★★出ている（数量1以上）予約品は 18304（備考で5日後）・18303（10日後）、数量0 は 18301');
  const t=D.preText(o).join('\n');
  console.log(t.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/18303　JAN …0004　発売日 /.test(t)&&/数量 1/.test(t)&&/備考から/.test(t),'★★ログは ItemID・JAN の下4桁・発売日・数量');
  ok(o.by.pre===2&&o.by.past===1&&o.by.soon===0&&/（確かめ）数量1以上の W- の発売日：発売済み 1・今日〜2日以内（残す） 0・予約品 2/.test(t),'★確かめ用に、出ている W- の発売日の区分ごとの件数');
  ok(!/秘密|Secret|49000000000/.test(t),'★★★ログに商品名・英題・JAN 全桁を出さない');
  const m=D.preDiscordMsgs(o).join('\n');
  ok(/秘密の商品名04/.test(m)&&/数量は変えていません/.test(m),'社内用の Discord には商品名つき');
}

T.done();
