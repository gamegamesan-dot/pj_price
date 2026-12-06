/* Worker：在庫CSVに出てこない MW の品を手で足す（8.176・カジの依頼）

   ・POST /mw/manual（JAN・卸値・最低購入数・在庫数・機種・メモ）／GET 一覧／停止・再開／削除。管理者だけ
   ・足したら ASIN を引き直す（10/26 に「ASINが見つかりません」で止まったまま・欠品のままの JAN も）
   ・⚙ mwManualOn（既定 切）が入・停止していない・在庫CSV に生きた行が無い → mw_stock に社＝「手動」の行（pick=1）
     切のあいだは MW の表にも配信にも何も足さない（既存の行は変えない）
   ・在庫CSV の取り込みは手動の行を欠品にしない。在庫CSV に同じ JAN が出てきたら CSV を優先し、手動の行は無効
   ・ふだんの配信の判定（候補の条件・gate・whyNot）をそのまま通る。最低購入数は表示だけ（カードに「最低購入数」）
   ・eBay 無在庫（jobMwDrop）は手動の行を使わない */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, get, asJson } from './lib.mjs';
import SUBCARD from '../shared/subcard.js';
const T=harness('Worker：在庫CSVに無い MW の品の手動追加（8.176）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwmanual');
const env=makeEnv({ STAFF_KEY:'staff-key-123', LWA_CLIENT_ID:'ci', LWA_CLIENT_SECRET:'cs', LWA_REFRESH_TOKEN:'rt' });

let calls=[], cat={}, offers={};
globalThis.fetch=async(u,i)=>{
  const url=String(u); calls.push({ url, body:String((i||{}).body||'') });
  if(/api\.amazon\.com\/auth\/o2\/token/.test(url))
    return new Response(JSON.stringify({access_token:'tok',expires_in:3600}),{status:200});
  if(/catalog\/2022-04-01\/items/.test(url)){
    const ids=new URL(url).searchParams.get('identifiers').split(',');
    return new Response(JSON.stringify({ items:ids.map((j)=>cat[j]).filter(Boolean) }),{status:200});
  }
  if(/itemOffers/.test(url)){
    const body=JSON.parse(i.body);
    return new Response(JSON.stringify({ responses:body.requests.map((q)=>{
      const m=/\/items\/([A-Z0-9]{10})\/offers/.exec(q.uri);
      const a=m?m[1]:'';
      return { request:q, body:{ payload: offers[a]||{ ASIN:a, Offers:[] } } };
    })}),{status:200});
  }
  if(/fees/i.test(url))return new Response(JSON.stringify({}),{status:200});
  if(/discord|shopify/.test(url))return new Response('{}',{status:200});
  throw new Error('外へ出てはいけない: '+url);
};
const H=(k)=>({ 'X-PJ-Key':k||'k', 'content-type':'application/json' });
const api=async(path,body,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:H(key), body:JSON.stringify(body) }:{ headers:H(key) }),env,{ waitUntil(){} })));
const setCfg=async(set)=>{
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
    ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at, settings:Object.assign({ subAllOn:true, subChAll:'900', subNetOn:false }, set||{}) }),at).run();
};
const M='4571442048159', N='4902370550467';
const mkCat=(jan,asin,name,rank)=>({ asin:asin,
  identifiers:[{ marketplaceId:'A1VC38T7YXB528', identifiers:[{ identifierType:'EAN', identifier:jan }] }],
  summaries:[{ itemName:name }],
  salesRanks:[{ classificationRanks:[{ title:'ゲーム', rank:rank*10 }, { title:'PS5 ソフト', rank:rank }] }] });
const off=(price,seller,fba)=>({ ListingPrice:{ Amount:price }, Shipping:{ Amount:0 }, SellerId:seller, SubCondition:'new', IsFulfilledByAmazon:!!fba });
const mkOff=(asin,list,buy)=>({ ASIN:asin, ItemCondition:'New',
  Summary:{ NumberOfOffers:[{ condition:'new', OfferCount:list.length }], TotalOfferCount:list.length,
            BuyBoxPrices:buy?[{ LandedPrice:{ Amount:buy } }]:[] }, Offers:list });
const csvRow=(jan,sha,x)=>Object.assign({ jan, sha, idx:0, kishu:'P5', name:jan+'の商品', list_price:8000, release:'2025/01/01',
  cond:'新品', wholesale:3000, stock:5, note:'', ship_text:'即日出荷', ship_days:0 },x||{});
const one=async(sql,...b)=>await env.DB.prepare(sql).bind(...b).first();

/* いまの D1：M は 10/26 から欠品（CSV の行が1つ・pick=0）・ASIN は「見つかりません」のまま。 */
const t0=new Date(Date.now()-3600000).toISOString();
await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note,gone_at)
  VALUES (?1,'い',0,'P5','FZ の商品',66,3300,'h','2026-10-25T00:00:00Z','2026-10-01T00:00:00Z',0,'新品',0,'即日','','2026-10-26T00:00:00Z')`).bind(M).run();
await env.DB.prepare(`INSERT INTO mw_amz (jan,err,checked_at,asin_at,created_at) VALUES (?1,'ASINが見つかりません',?2,?2,?2)`).bind(M,t0).run();
cat[M]=mkCat(M,'B0FZFORM01','FZ: Formation Z 数量限定版 PS5',1200);
offers['B0FZFORM01']=mkOff('B0FZFORM01',[off(9800,'AN1VRQENFRJN5',true),off(9900,'A1X',true)],9800);
await setCfg({});

console.log('=== ① 表・⚙・管理者だけ ===');
{
  const mg=fs.readFileSync(new URL('../proxy-sync/migrate-0089-mw-manual.sql',import.meta.url),'utf8');
  const sc=fs.readFileSync(new URL('../proxy-sync/schema.sql',import.meta.url),'utf8');
  ok(/CREATE TABLE IF NOT EXISTS mw_manual/.test(mg)&&/CREATE TABLE IF NOT EXISTS mw_manual/.test(sc)&&!/ALTER TABLE|UPDATE |DELETE /.test(mg.replace(/^--.*$/mg,'')),
     '★★migrate-0089 は新しい表を作るだけ（既存の表・行は変えない）');
  ok(W.schemaFixOf('mw_manual')==='migrate-0089-mw-manual.sql','表が無いときに流すファイルが分かる');
  const s=await api('/mw/manual',{ jan:M, wholesale:3300 },'staff-key-123');
  ok(s.status===403,'作業者のキーでは使えない（卸値が入るため）');
  const b=await api('/mw/manual',{ jan:'123', wholesale:0, moq:0 });
  ok(b.body.error==='bad_input'&&/JAN/.test(b.body.detail)&&/卸値/.test(b.body.detail)&&/最低購入数/.test(b.body.detail),'入力の確かめ（JAN・卸値・最低購入数）');
  const idx=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="mwManualOn">/.test(idx)&&!/id="mwManualOn" checked/.test(idx)&&/'mwManualOn'\]/.test(idx),'★⚙「手動追加の商品を配信候補に含める」は既定 切・pj-sync にも送る');
}

console.log('=== ② ⚙が切のまま足す：ASIN は引き直すが、配信には何も足さない ===');
let before;
{
  before=await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_stock`).first();
  calls=[];
  const r=(await api('/mw/manual',{ jan:M, wholesale:'3,300', moq:5, stock:130, kishu:'P5', memo:'MW サイトで在庫130を確認' })).body;
  console.log('   '+JSON.stringify(r.row));
  ok(r.ok&&r.row.asin==='B0FZFORM01'&&r.row.asin_err==='','★★★足したら ASIN を引き直す（10/26 から止まっていた・欠品の JAN でも）');
  ok(calls.some((c)=>/catalog/.test(c.url)&&c.url.indexOf(M)>=0),'Catalog でこの JAN を引いた');
  ok(r.row.wholesale===3300&&r.row.moq===5&&r.row.stock===130&&r.row.state==='on','卸値（税抜）・最低購入数・在庫数を控える');
  ok(!r.row.live&&/切/.test(r.row.why),'★★⚙が切なので候補には入らない（理由を返す）');
  const oc0=calls.filter((c)=>/itemOffers/.test(c.url));
  ok(oc0.length===1&&oc0[0].body.indexOf('B0FZFORM01')>=0,'⚙が切でも、この1品だけ値段を取る（仮の1行・MW の表には書かない）');
  const after=await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_stock`).first();
  const csvRowM=await one(`SELECT pick, gone_at, stock FROM mw_stock WHERE jan=?1 AND sha='い'`,M);
  ok(after.n===before.n&&csvRowM.pick===0&&csvRowM.gone_at&&csvRowM.stock===66,'★★★MW の表には何も足さない・CSV の行も変えない');
  const w=await W.subWhyOf(env,M);
  ok(w.what_if===true&&w.manual&&w.manual.on===false&&w.manual.live===false&&w.manual.moq===5,'判定（--jan-why）：⚙が切なので「入にしたら」の判定・手動追加の控えは見える');
  const l=(await api('/mw/manual')).body;
  ok(l.ok&&l.on===false&&l.rows.length===1&&l.rows[0].memo==='MW サイトで在庫130を確認','一覧（⚙の入切・メモは運営だけの一覧に出る）');
}

console.log('=== ③ ⚙を入にする：MW の表に「手動」の行・ふだんの判定へ ===');
{
  await setCfg({ mwManualOn:true });
  const sy=await W.mwManualSync(env,null);
  const mr=await one(`SELECT * FROM mw_stock WHERE jan=?1 AND sha=?2`,M,W.MW_MANUAL_SHA);
  ok(sy.live===1&&mr&&mr.pick===1&&!mr.gone_at&&mr.stock===130&&mr.wholesale===3300&&mr.kishu==='P5','★★★入にすると社＝「手動」の行を置く（pick=1・在庫・卸値・機種）');
  ok(mr.name==='FZ: Formation Z 数量限定版 PS5'&&mr.note==='','商品名は Amazon の名前・メモは MW の表に入れない');
  calls=[];
  const r=(await api('/mw/manual',{ jan:M, wholesale:3300, moq:5, stock:130, kishu:'P5', memo:'MW サイトで在庫130を確認' })).body;
  const oc=calls.filter((c)=>/itemOffers/.test(c.url));
  ok(r.row.live&&oc.every((c)=>c.body.indexOf('B0FZFORM01')>=0&&!/B0(?!FZFORM01)[A-Z0-9]{8}/.test(c.body)),'★★入のときも、調べるのはこの1品だけ（ほかの品は呼ばない・値段が新しければ取り直さない）');
  const a=await one(`SELECT price, amz FROM mw_amz WHERE jan=?1`,M);
  ok(a.price===9800&&a.amz===1,'Amazon の値段と Amazon 本体あり');
  const w=await W.subWhyOf(env,M);
  console.log('   '+JSON.stringify({ cand:w.cand, fail:w.cand_fail, gate:w.gate, why_not:w.why_not, v:w.v }));
  ok(w.cand===true&&w.cand_fail.length===0&&Array.isArray(w.gate),'★★★ふだんの配信の判定（候補の条件・gate・whyNot）に入る');
  ok(w.v.moq===5&&w.v.amz===true&&w.mw_rows[0].manual===1,'最低購入数は表示用に持つ・選んだ行は手動の行');
}

console.log('=== ④ 在庫CSV の取り込み：手動の行は欠品にしない／CSV に出てきたら CSV を優先 ===');
{
  const r1=await api('/mw/stock',{ at:new Date().toISOString(), part:1, parts:1, rows:[csvRow(N,'ろ')] });
  const mr=await one(`SELECT pick, gone_at FROM mw_stock WHERE jan=?1 AND sha=?2`,M,W.MW_MANUAL_SHA);
  ok(r1.body.ok&&mr.pick===1&&!mr.gone_at,'★★★在庫CSV の取り込みは手動の行を欠品にしない（pick も 1 のまま）');
  const r2=await api('/mw/stock',{ at:new Date().toISOString(), part:1, parts:1, rows:[csvRow(N,'ろ'),csvRow(M,'い',{ stock:120, wholesale:3250 })] });
  const mr2=await one(`SELECT pick, gone_at FROM mw_stock WHERE jan=?1 AND sha=?2`,M,W.MW_MANUAL_SHA);
  const cr=await one(`SELECT pick, gone_at FROM mw_stock WHERE jan=?1 AND sha='い'`,M);
  const mm=await one(`SELECT csv_at, live FROM mw_manual WHERE jan=?1`,M);
  ok(r2.body.ok&&cr.pick===1&&!cr.gone_at&&mr2.pick===0&&mr2.gone_at,'★★★在庫CSV に同じ JAN が出てきたら CSV の行を選び、手動の行は欠品に');
  ok(mm.csv_at&&mm.live===0,'手動追加は「在庫CSV に出てきたので無効」');
  const l=(await api('/mw/manual')).body;
  ok(/在庫CSV に出てきた/.test(l.rows[0].why),'一覧にも無効の理由');
  await W.mwManualSync(env,null);
  const mr3=await one(`SELECT gone_at FROM mw_stock WHERE jan=?1 AND sha=?2`,M,W.MW_MANUAL_SHA);
  ok(mr3.gone_at,'無効になった手動の行は、15分ごとの回でも戻さない');
}

console.log('=== ⑤ 停止・再開・削除・⚙を切 ===');
{
  const J2='4900000000017';
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,checked_at,asin_at,created_at) VALUES (?1,'B0MANUAL02','手動の品2',?2,?2,?2)`).bind(J2,new Date().toISOString()).run();
  const add=(await api('/mw/manual',{ jan:J2, wholesale:1000, moq:2 })).body;
  ok(add.row.live&&add.row.stock===null,'在庫数は空でもよい（1 として扱う）');
  const ms=await one(`SELECT stock FROM mw_stock WHERE jan=?1 AND sha=?2`,J2,W.MW_MANUAL_SHA);
  ok(ms.stock===1,'空の在庫数は 1');
  const s1=(await api('/mw/manual/state',{ jan:J2, state:'off' })).body;
  const g1=await one(`SELECT gone_at, pick FROM mw_stock WHERE jan=?1 AND sha=?2`,J2,W.MW_MANUAL_SHA);
  ok(s1.ok&&g1.gone_at&&g1.pick===0&&s1.row.why==='停止中','★停止すると候補から外す');
  const s2=(await api('/mw/manual/state',{ jan:J2, state:'on' })).body;
  const g2=await one(`SELECT gone_at, pick FROM mw_stock WHERE jan=?1 AND sha=?2`,J2,W.MW_MANUAL_SHA);
  ok(s2.ok&&!g2.gone_at&&g2.pick===1,'再開すると戻る');
  await setCfg({ mwManualOn:false });
  await W.mwManualSync(env,null);
  const g3=await one(`SELECT gone_at FROM mw_stock WHERE jan=?1 AND sha=?2`,J2,W.MW_MANUAL_SHA);
  ok(g3.gone_at,'★★★⚙を切にすると、手動の行は次の15分ごとの回で候補から外れる（配信は前と同じ）');
  await setCfg({ mwManualOn:true });
  await W.mwManualSync(env,null);
  const d=(await api('/mw/manual/del',{ jan:J2 })).body;
  const g4=await one(`SELECT gone_at FROM mw_stock WHERE jan=?1 AND sha=?2`,J2,W.MW_MANUAL_SHA);
  const gone=await one(`SELECT jan FROM mw_manual WHERE jan=?1`,J2);
  ok(d.ok&&!gone&&g4.gone_at,'★削除すると控えを消し、手動の行は欠品にして残す（注文などの控えから引けるように）');
  const nf=(await api('/mw/manual/state',{ jan:J2, state:'on' })).body;
  ok(nf.error==='not_found','消した JAN は変えられない');
}

console.log('=== ⑥ 最低購入数はカードの表示だけ・eBay 無在庫は手動の行を使わない・1品だけ調べる口 ===');
{
  const base={ jan:M, name:'テスト', price:4000, qty:3, left:3, amz_price:9800, gross:1200 };
  const c5=JSON.stringify(SUBCARD.card(Object.assign({},base,{ moq:5 }),{ domain:'x.example', maxQty:2 }));
  const c0=JSON.stringify(SUBCARD.card(base,{ domain:'x.example', maxQty:2 }));
  const c1=JSON.stringify(SUBCARD.card(Object.assign({},base,{ moq:1 }),{ domain:'x.example', maxQty:2 }));
  ok(/最低購入数/.test(c5)&&/5点/.test(c5),'★★最低購入数が2以上なら、カードに「最低購入数 5点」');
  ok(!/最低購入数/.test(c0)&&!/最低購入数/.test(c1)&&c0===c1,'★★★最低購入数が無い（ふだんの品）・1 のカードは今までと同じ');
  const bold=JSON.stringify(SUBCARD.card(Object.assign({},base,{ moq:5 }),{ domain:'x.example', maxQty:2, bold:true }));
  const short=JSON.stringify(SUBCARD.card(Object.assign({},base,{ moq:5 }),{ domain:'x.example', maxQty:2, compact:true }));
  ok(/最低購入数/.test(bold)&&/最低購入数/.test(short),'強弱のあるカード・短いカードにも出る');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/FROM mw_stock WHERE pick=1 AND sha <> '\$\{MW_MANUAL_SHA\}' AND jan IN/.test(src),'★eBay 無在庫（jobMwDrop）は手動の行を使わない');
  const q=W.mwWhere({ jans:[M] }), q0=W.mwWhere({});
  ok(/jan IN \(\?\)/.test(q.w)&&q.bind.indexOf(M)>=0&&!/jan IN/.test(q0.w),'1品だけ調べる条件（ふだんの条件には付かない）');
}
console.log('=== ⑦ ⚙が切のまま「入にしたら」の判定（仮の1行・MW の表は変えない）と、Actions から足す ===');
{
  const DIAG=await import('../proxy-sync/d1-diag.mjs');
  const J3='4900000000024';
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note,gone_at)
    VALUES (?1,'は',0,'P5','x',10,2800,'h','2026-10-20T00:00:00Z','2026-10-01T00:00:00Z',0,'新品',0,'即日','','2026-10-21T00:00:00Z')`).bind(J3).run();
  cat[J3]=mkCat(J3,'B0FZFORM03','仮の判定の品',900);
  offers['B0FZFORM03']=mkOff('B0FZFORM03',[off(7000,'A1X',true)],7000);
  await setCfg({ mwManualOn:false });
  const n0=(await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_stock`).first()).n;
  /* Actions の印（卸値は受け取らない）→ 15分ごとの回 */
  const ka=DIAG.mwManualAddOf('4900000000024 moq=5 stock=130 kishu=P5');
  ok(ka&&ka.jan===J3&&ka.moq===5&&ka.stock===130&&ka.kishu==='P5'&&!('wholesale' in ka),'★★Actions の入力は JAN・最低購入数・在庫数・機種だけ（卸値はログに出さない）');
  await env.DB.prepare(DIAG.mwManualKickSql(ka,new Date().toISOString())).run();
  calls=[];
  const kr=await W.jobMwManualKick(env);
  console.log('   '+JSON.stringify(kr));
  const mrow=await one(`SELECT wholesale, moq, stock, memo FROM mw_manual WHERE jan=?1`,J3);
  ok(kr.ok&&mrow.wholesale===2800&&mrow.moq===5&&mrow.stock===130&&/在庫CSV/.test(mrow.memo),'★★Actions から足す：卸値は在庫CSV に最後に出ていた値');
  ok(!JSON.stringify(kr).includes('2800'),'★★★控え（ログに出る）に卸値を入れない');
  ok(kr.asin==='B0FZFORM03'&&kr.price===true&&!kr.live,'ASIN を引き直し、⚙が切でも仮の1行でこの1品だけ値段を取る');
  const n1=(await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_stock`).first()).n;
  ok(n1===n0,'★★★MW の表には何も足さない（⚙が切）');
  const oc=calls.filter((c)=>/itemOffers/.test(c.url));
  ok(oc.length===1&&oc[0].body.indexOf('B0FZFORM03')>=0&&oc[0].body.indexOf('B0FZFORM01')<0,'値段を取るのはこの1品だけ');
  const w=await W.subWhyOf(env,J3);
  console.log('   '+JSON.stringify({ what_if:w.what_if, cand:w.cand, gate:w.gate, why_not:w.why_not, amz:w.v&&w.v.amz, moq:w.v&&w.v.moq }));
  ok(w.what_if===true&&w.cand===true&&Array.isArray(w.gate)&&w.v.moq===5&&w.v.amz_price===7000,'★★★「⚙を入にしたら」の判定（候補・gate・whyNot・値）を仮の1行で出す');
  const live=await one(`SELECT COUNT(*) AS n FROM mw_stock WHERE jan=?1 AND sha=?2`,J3,W.MW_MANUAL_SHA);
  ok(live.n===0,'判定のあとも MW の表には何も足さない');
  const txt=DIAG.subWhyText(JSON.stringify(w)).join('\n');
  ok(/⚙を入にした場合/.test(txt)&&/入にした場合、自動配信の候補に入る/.test(txt)&&/最低購入数 5/.test(txt),'診断の文にも「入にした場合」と出す');
  const lt=DIAG.mwManualLastText(JSON.stringify(kr)).join('');
  ok(/足しました/.test(lt)&&/値はログに出さない/.test(lt)&&!/2800|2,800/.test(lt),'手動追加の結果の文（卸値は出さない）');
  await env.DB.prepare(DIAG.mwManualKickSql({ jan:'4900000000031' },new Date().toISOString())).run();
  const kn=await W.jobMwManualKick(env);
  ok(!kn.ok&&kn.error==='no_wholesale','在庫CSV に卸値の記録が無い JAN は Actions からは足さない（画面から）');
  const vs=W.mwVirtSrc({ jan:"49x'0", kishu:"a'b", wholesale:'1000', stock:'' });
  ok(/'490' AS jan/.test(vs)&&/'a''b' AS kishu/.test(vs)&&/1000 AS wholesale/.test(vs)&&/1 AS stock/.test(vs),'仮の1行に埋め込む値は数字と逃がした機種だけ');
}
await T.done();
