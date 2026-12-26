/* shared/ttbx.js と pj-sync：トレカの未開封 BOX（MW の機種 TTBX）の相場（12/25 カジの依頼）
   ・相場の最安値は「未開封の日本語版 BOX」だけで出す（1パック・バラ・カートン・開封済み・英語版は使わない）
   ・見分けられない出品が最安の BOX より安ければ「要確認」（err＝ttbx_chk:…）で止める
   ・候補にするかは judge の1か所（7日以内・総額が最安値以下・利益が下限より大きい・在庫2点以上・発売済み）
   ・相場が無い／古い TTBX は 15分ごとの回で自動で調べ直す（ほかの機種の相場の調べ方は変えない）
   **eBay には書き込まない**（通信はすべて作り物）。 */
import { createRequire } from 'module';
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const require=createRequire(import.meta.url);
const X=require('../shared/ttbx.js');
const T=harness('トレカの未開封 BOX（TTBX）の相場と決まり（12/25）');
const ok=T.ok;

console.log('=== ① 題で見分ける ===');
{
  const t=(s)=>X.titleKind(s).k;
  ok(t('Pokemon Card Game Scarlet & Violet Terastal Festival ex Booster Box Japanese Sealed')==='box','日本語版の BOX は box');
  ok(t('ONE PIECE Card Game OP-09 Booster Box Japanese New Sealed with shrink')==='box','with shrink の BOX は box');
  ok(t('Pokemon Terastal Festival Booster Box Japanese 1 Pack')==='bad','★1 Pack は外す');
  ok(t('Pokemon Card Booster Pack Japanese x5 loose packs')==='bad','★バラのパックは外す');
  ok(t('ONE PIECE OP-09 Booster Box Case Japanese 12 boxes')==='bad'&&t('Pokemon 151 Japanese Booster Box Carton')==='bad','★カートン・ケースは外す');
  ok(t('Pokemon 151 Booster Box Japanese Opened No Shrink')==='bad','★開封済み・シュリンクなしは外す');
  ok(t('Pokemon Prismatic Evolutions Booster Box English')==='bad','★英語版は外す');
  ok(t('Pikachu ex SAR 132/106 Japanese PSA 10')==='bad','★バラのカード（鑑定品）は外す');
  ok(t('Pokemon Card Game Terastal Festival Japanese')==='unk','BOX か分からない題は要確認');
  ok(t('Pokemon Card Game Terastal Festival Booster Box')==='unk','日本語版か分からない題は要確認');
}

console.log('=== ② 最安値（即決・新品・BOX だけ）===');
const it=(id,title,p,ship,cond)=>({ itemId:'v1|'+id+'|0', title, condition:cond||'New', price:{ value:String(p), currency:'USD' },
  itemWebUrl:'https://www.ebay.com/itm/'+id, shippingOptions:ship===null?[]:[{ shippingCost:{ value:String(ship) } }] });
{
  const m=X.pickMarket([ it(1,'Pokemon 151 Booster Box Japanese 1 Pack',8,4), it(2,'Pokemon 151 Booster Box Japanese Sealed',90,15),
    it(3,'Pokemon 151 Booster Box Japanese Sealed',120,0), it(4,'Pokemon 151 Booster Box English',70,5), it(5,'Pokemon 151 Booster Box Japanese Sealed',60,10,'Used') ]);
  ok(m.low===105&&m.low_item===90&&m.low_ship===15&&m.n_box===2&&m.n_bad===2&&!m.chk,'★★★1パック・英語版・中古を外した最安値 $105（$90＋送料 $15）・BOX 2件');
  const c=X.pickMarket([ it(1,'Pokemon 151 Booster Box Japanese Sealed',90,15), it(2,'Pokemon 151 Booster Box',50,10) ]);
  ok(!!c.chk&&c.low===null&&/Pokemon 151 Booster Box$/.test(c.chk)&&c.chk_title==='Pokemon 151 Booster Box','★★★見分けられない出品が最安の BOX より安ければ要確認（最安値を出さない・理由と題を控える）');
  const c2=X.pickMarket([ it(1,'Pokemon 151 Booster Box Japanese Sealed',40,15), it(2,'Pokemon 151 Booster Box',50,10) ]);
  ok(!c2.chk&&c2.low===55,'見分けられない出品が最安の BOX より高ければ使わないだけ（$55）');
  const e=X.pickMarket([ it(1,'Pokemon 151 1 pack Japanese',5,2) ]);
  ok(e.low===null&&e.n_box===0&&!e.chk,'BOX が1件も無ければ相場なし');
}

console.log('=== ③ judge（1つの関数）===');
{
  const now=Date.parse('2026-12-25T00:00:00Z'), d=(n)=>new Date(now-n*864e5).toISOString();
  const pf=(rate)=>(item)=>Math.round(item*156-rate);
  const J=(o)=>X.judge(Object.assign({ kishu:'TTBX', stock:3, pre:'', mkt:{ at:d(1), n:2, low:120, err:'' }, price:80, ship:15, profitAt:pf(9000), nowMs:now },o));
  let r=J({});
  ok(r.ok&&r.price===80&&r.total===95&&!r.capped&&r.profit===80*156-9000,'★相場より安い売値はそのまま（総額 $95 ≦ $120）');
  r=J({ price:110 });
  ok(r.ok&&r.capped&&r.price===105&&r.total===120,'★★★総額が最安値を超えたら最安値−請求送料（$105）');
  r=J({ price:110, mkt:{ at:d(1), n:2, low:120.005 } });
  ok(r.price+15<=120.005,'切り捨てで最安値を超えない');
  r=J({ profitAt:pf(20000) });
  ok(!r.ok&&r.k==='loss','★★★赤字は出さない');
  r=J({ profitAt:()=>0 });
  ok(!r.ok&&r.k==='loss','★★利益0円は出さない（0円より大きいこと）');
  ok(X.DEF.minProfit===600&&!J({ profitAt:()=>600 }).ok&&J({ profitAt:()=>601 }).ok,'★★既定の下限は ¥600（600円ちょうどは出さない）');
  r=J({ minProfit:5000 });
  ok(!r.ok&&r.k==='loss','★⚙の下限');
  ok(J({ stock:1 }).k==='stock'&&J({ pre:'2027/01/30' }).k==='pre','在庫2点未満・予約品は出さない');
  ok(J({ mkt:{} }).k==='none'&&J({ mkt:{ at:d(1), err:'browse_500' } }).k==='err'&&J({ mkt:{ at:d(1), n:0, low:0 } }).k==='nomkt','未調査・調べられなかった・相場なし');
  ok(J({ mkt:{ at:d(1), err:'ttbx_chk:BOX か分からない' } }).k==='chk','要確認');
  ok(J({ mkt:{ at:d(8), n:2, low:120 } }).k==='old'&&J({ mkt:{ at:d(6.9), n:2, low:120 } }).ok,'★★7日より古い相場は使わない');
  ok(J({ price:200, ship:130 }).k==='loss','請求送料が最安値より高いと出さない');
}

console.log('=== ④ pj-sync：TTBX の相場の調べ方と自動の調べ直し ===');
const { worker, T:W }=await loadWorker('ttbx');
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec' });
let calls=[];
const RES={};
globalThis.fetch=async(u)=>{
  const url=String(u);
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/item_summary\/search/.test(url)){
    const g=new URL(url).searchParams.get('gtin'); calls.push(g);
    return new Response(JSON.stringify({ total:3, itemSummaries:RES[g]||[] }),{status:200});
  }
  if(/discord/.test(url))return new Response(null,{status:204});
  throw new Error('外へ出てはいけない: '+url);
};
const put=async(path,body)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  {method:'POST',headers:{'X-PJ-Key':'k','content-type':'application/json'},body:JSON.stringify(body)}),env,{ waitUntil(){} }))).body;
const jan=(n)=>'45'+String(10000000000+n);
const row=(j,x)=>Object.assign({ jan:j, sha:'M300', idx:0, kishu:'TTBX', name:j+'の BOX', list_price:5940, release:'2025/01/01', cond:'新品',
  wholesale:5000, stock:5, note:'', ship_text:'即日出荷', ship_days:0 },x||{});
const A=jan(1), B=jan(2), C=jan(3), S1=jan(4), N=jan(5);
RES[A]=[ it(1,'Pokemon Booster Box Japanese 1 Pack',8,4), it(2,'Pokemon Booster Box Japanese Sealed',90,15) ];
RES[B]=[ it(3,'Pokemon Card Game Booster Box',40,10), it(4,'Pokemon Booster Box Japanese Sealed',90,15) ];
RES[C]=[ it(5,'Pokemon Booster Box English',70,5) ];
RES[N]=[ it(6,'Some game',30,5), it(7,'Some game',35,5) ];
let r=await put('/mw/stock',{ at:'2026-12-01T00:00:00Z', part:1, parts:1,
  rows:[row(A),row(B),row(C),row(S1,{ stock:1 }),row(N,{ kishu:'NS', name:'ゲーム' })] });
ok(r.ok===true,'候補5件（TTBX 4・NS 1）');
calls=[];
let j=await W.jobTtbxMkt(env,0,'2000-01-01T00:00:00Z');
console.log('   '+JSON.stringify({ done:j.done, hit:j.hit, none:j.none, failed:j.failed, chk:j.chk, calls:calls.length }));
ok(calls.length===3&&calls.indexOf(S1)<0&&calls.indexOf(N)<0,'★★TTBX の在庫2点以上だけを自動で調べる（在庫1・ほかの機種は調べない）');
const mk=async(x)=>await env.DB.prepare(`SELECT n, low, err, title FROM mw_market WHERE jan=?1`).bind(x).first();
let a=await mk(A), b=await mk(B), c=await mk(C);
ok(a&&+a.low===105&&+a.n===1&&a.err==='','★★★1パックを外した BOX の最安値 $105');
ok(b&&/^ttbx_chk:/.test(b.err)&&b.low===null,'★★★見分けられない安い出品があれば要確認（err＝ttbx_chk）');
ok(c&&+c.n===0&&c.err==='','英語版だけなら相場なし');
calls=[];
j=await W.jobTtbxMkt(env,0,'2000-01-01T00:00:00Z');
ok(j.skip==='fresh'&&calls.length===0,'★調べたばかりなら何もしない（eBay を呼ばない）');
await env.DB.prepare(`UPDATE mw_market SET checked_at=?1 WHERE jan=?2`).bind(new Date(Date.now()-8*864e5).toISOString(),A).run();
await env.DB.prepare(`UPDATE mw_market SET checked_at=?1 WHERE jan=?2`).bind(new Date(Date.now()-25*3600e3).toISOString(),B).run();
calls=[];
j=await W.jobTtbxMkt(env,0,'2000-01-01T00:00:00Z');
ok(calls.indexOf(A)>=0&&calls.indexOf(B)>=0&&calls.indexOf(C)<0,'★★7日より古い相場・1日たった要確認は調べ直す');
await env.DB.prepare(`UPDATE mw_market SET checked_at=?1 WHERE jan=?2`).bind('2026-12-20T00:00:00Z',C).run();
calls=[];
j=await W.jobTtbxMkt(env);
ok(calls.indexOf(C)>=0&&W.TTBX_BOX_FROM==='2026-12-25T13:00:00Z','★★BOX だけで出す前（12/25 13:00Z より前）に調べた TTBX の相場は、7日以内でも1回取り直す');
console.log('=== ⑤ ほかの機種の相場の調べ方は変わらない ===');
calls=[];
const d=await put('/mw/market',{ limit:10, kishu:'NS' });
const n=await mk(N);
console.log('   '+JSON.stringify({ ok:d.ok, calls:calls.length, n }));
ok(d.ok===true&&calls.length===1&&+n.n===3&&+n.low===35,'★★ほかの機種は今までどおり（題で外さない・最安値 $35）');

console.log('=== ⑥ 15分ごとの回・診断（読むだけ） ===');
{
  const fs=await import('fs');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/await jobTtbxMkt\(env\)/.test(src),'15分ごとの回で jobTtbxMkt を呼ぶ');
  const diag=await import('../proxy-sync/d1-diag.mjs');
  ok(diag.catFindKickSql('ttbx look '+'A'.repeat(120),'x')==='','「ttbx look」は印を置かない（読むだけ）');
  ok(/cat\.find\.kick/.test(diag.catFindKickSql('cat need 183454','x')),'「cat need」はカテゴリの項目を読む印を置く');
  const dsrc=fs.readFileSync(new URL('../proxy-sync/d1-diag.mjs',import.meta.url),'utf8');
  const blk=dsrc.slice(dsrc.indexOf('ttbx look <公開鍵>」（読むだけ）'),dsrc.indexOf('12/24（カジの依頼）Japan の 0% をゲームソフトだけ'));
  const logs=(blk.match(/console\.log\([^\n]*/g)||[]);
  ok(logs.length>=3&&logs.every((l)=>!/\b(name|wholesale|title|jan)\b/.test(l.replace(/r\.(stock|mkt_at|mkt_err|mkt_n)/g,''))),'診断のログに商品名・卸値・JAN を出さない（件数だけ・中身は暗号文）');
  const lines=diag.catFindText(JSON.stringify({ at:'2026-12-25T00:00:00Z', rows:[{ q:'cat need 183454', ok:true, need:['Brand','Game'], opt:['Language'], vals:[{ name:'Game', vals:['Pokémon TCG'] }] }] }));
  ok(lines.some((x)=>/必須：Brand・Game/.test(x))&&lines.some((x)=>/Pokémon TCG/.test(x)),'カテゴリの必須の項目を読める形で出す');
}
T.done();
