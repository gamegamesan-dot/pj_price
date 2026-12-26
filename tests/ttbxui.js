/* 画面：トレカの未開封 BOX（MW の機種 TTBX）は「相場で黒字の品だけ」（12/25 カジの依頼）
   ・決まりは shared/ttbx.js の judge の1か所（候補の一覧・出品リストに入れるとき・書き出し／API で出す直前の不備）
   ・⚙「相場を見ずに出す」（入）でも、TTBX は相場なし・未調査・調べられなかった・要確認・古い相場・赤字を出さない
   ・売値＋請求送料が最安値を超えるときは相場に合わせた売値（相場で出す）
   ・ほかの機種の候補の区分・売値・カテゴリ・入れられるか・重さは変わらない（変える前の画面で作った控え tests/ttbx-base.json と比べる）
   PJ_TTBX_BASE=write で流すと控えを書き直す（変える前の画面で1回だけ）。 */
const fs = require('fs');
const path = require('path');
const { harness } = require('./lib');
const T = harness('画面：トレカの未開封 BOX（TTBX）は相場で黒字の品だけ');
const ok = T.ok;
const BASE = path.join(__dirname, 'ttbx-base.json');
(async()=>{
const p=await T.open();
await p.waitForTimeout(300);
/* ほかの機種の行（いろいろな相場の形）。 */
const rows=await p.evaluate(()=>{
  $('fx').value='156.00'; $('baseProfit').value='600'; $('linkRate').value='9'; $('shipCharge').value='15.00'; $('mwShipFee').value='176';
  const now=Date.now(), d=(n)=>new Date(now-n*864e5).toISOString();
  const ks=['NS','NS2','P5','figure','plasticmodel','GF','NS2H','b2cchara_figure'];
  const mk=[ {}, { mkt_at:d(1), mkt_err:'browse_500' }, { mkt_at:d(2), mkt_n:0 }, { mkt_at:d(2), mkt_n:3, mkt_n_new:3, mkt_low:80 },
             { mkt_at:d(3), mkt_n:2, mkt_n_new:2, mkt_low:25 }, { mkt_at:d(20), mkt_n:2, mkt_n_new:2, mkt_low:40 }, { mkt_at:d(1), mkt_n:5, mkt_n_new:5, mkt_low:300 } ];
  const out=[]; let i=0;
  ks.forEach((k)=>{ [1800,4200,9800].forEach((w)=>{ mk.forEach((m)=>{ i++;
    out.push(Object.assign({ jan:String(4900000000000+i), sha:'S'+i, kishu:k, name:'テスト商品 '+i, cond:'新品', wholesale:w, list_price:w*1.6,
      stock:(i%4)+1, ship_days:(i%3)+1, pics_ok:(i%5)?2:0, amz_g:(i%2)?320:0, release:'' }, m)); }); }); });
  return out;
});
const snap=(rs)=>p.evaluate((rs)=>rs.map((r)=>{
  const rec=mwRec(r), j=rec?mwMktJudge(r,rec):{ k:'' }, sl=rec?mwSell(r,rec):null, lr=mwListRow0(r,[],1);
  return { jan:r.jan, k:j.k, label:j.label||'', price:sl?sl.price:0, basis:sl?sl.basis:'', cat:mwCatOf(r), why:mwPushWhy(r),
           w:mwWeightOf(r).g, lp:lr.price, mode:lr.priceMode, sold:lr.sold, up:lr.mwSellUp, lcat:lr.cat, ship:rec?rec.ship:0 };
}),rs);
const cur=await snap(rows);
if(process.env.PJ_TTBX_BASE==='write'){ fs.writeFileSync(BASE,JSON.stringify(cur)); console.log('控えを書きました '+cur.length+'行'); await T.done(); return; }
console.log('=== ① ほかの機種は変わらない ===');
const base=JSON.parse(fs.readFileSync(BASE,'utf8'));
let diff=0;
cur.forEach((x,i)=>{ const b=base[i]; if(JSON.stringify(x)!==JSON.stringify(b)){ diff++; if(diff<4)console.log('   違い '+JSON.stringify(b)+' → '+JSON.stringify(x)); } });
ok(cur.length===base.length&&cur.length>=150,'★ほかの機種の行を '+cur.length+'行見た');
ok(diff===0,'★★★ほかの機種の区分・売値・カテゴリ・入れられるか・重さ・出品リストの行は変える前と同じ（違い '+diff+'行）');
const cnt=(a)=>a.reduce((o,x)=>{ o[x.k]=(o[x.k]||0)+1; return o; },{});
console.log('   区分の件数 '+JSON.stringify(cnt(cur)));

console.log('=== ② TTBX：相場で黒字の品だけ ===');
let v=await p.evaluate(()=>{
  const now=Date.now(), d=(n)=>new Date(now-n*864e5).toISOString();
  const b={ jan:'4570000000001', sha:'X', kishu:'TTBX', name:'テスト BOX', cond:'新品', wholesale:5000, list_price:5940, stock:5, ship_days:1, pics_ok:3, amz_g:0, release:'' };
  const R=(o)=>Object.assign({},b,o);
  const J=(r)=>{ const rec=mwRec(r); const j=mwMktJudge(r,rec); return { k:j.k, label:j.label, t:j.ttbx||null, why:mwPushWhy(r), rec:rec, sell:mwSell(r,rec) }; };
  const noGate=mwNoGateOn();
  const w=mwWeightOf(b);
  const rec0=mwRec(b);
  return { min:$('mwTtbxMinProfit').value, noGate, w:w.g, wSrc:w.src, ship:rec0.ship, price:rec0.price,
    none:J(R({})), err:J(R({ mkt_at:d(1), mkt_err:'browse_500' })), nomkt:J(R({ mkt_at:d(1), mkt_n:0 })),
    chk:J(R({ mkt_err:'ttbx_chk:日本語版か分からない（$60.00）', mkt_at:d(1) })),
    old:J(R({ mkt_at:d(8), mkt_n:3, mkt_low:200 })),
    stock1:J(R({ stock:1, mkt_at:d(1), mkt_n:3, mkt_low:200 })),
    pre:J(R({ release:'2099/12/31', mkt_at:d(1), mkt_n:3, mkt_low:200 })),
    win:J(R({ mkt_at:d(1), mkt_n:3, mkt_low:200 })),
    cap:J(R({ mkt_at:d(1), mkt_n:3, mkt_low:Math.round((rec0.price+rec0.ship-3)*100)/100 })),
    loss:J(R({ mkt_at:d(1), mkt_n:3, mkt_low:Math.round((rec0.ship+20)*100)/100 })),
    amzw:mwWeightOf(R({ amz_g:500 })).g };
});
console.log('   既定重量 '+v.w+'g（'+v.wSrc+'）・請求送料 $'+v.ship+'・目標の売値 $'+v.price);
ok(v.min==='600','★★⚙ TTBX の利益の下限は既定 ¥600（12/26 カジの決定）');
ok(v.noGate===true,'⚙「相場を見ずに出す」は入のまま（ほかの機種の動きは変えない）');
ok(v.w===600&&v.wSrc==='def','★★TTBX の既定重量は 600g（⚙）');
ok(v.amzw>500,'Amazon の重さがあれば Amazon の重さ＋梱包（'+v.amzw+'g）');
ok(v.none.k==='ttbx'&&/まだ調べて/.test(v.none.why),'★★★未調査は出さない（相場を見ずに出す：入でも）');
ok(v.err.k==='ttbx'&&/調べられません/.test(v.err.why),'★★★調べられなかったは出さない');
ok(v.nomkt.k==='ttbx'&&/相場なし/.test(v.nomkt.why),'★★★相場なしは出さない');
ok(v.chk.k==='ttbx'&&/要確認/.test(v.chk.why),'★★★要確認（1パック・英語版などと見分けられない）は出さない');
ok(v.old.k==='ttbx'&&/7日/.test(v.old.why),'★★7日より古い相場は出さない');
ok(v.stock1.k==='ttbx'&&/2点/.test(v.stock1.why),'★★MW の在庫2点未満は出さない');
ok(v.pre.k==='ttbx'&&/予約品/.test(v.pre.why),'★★予約品は出さない');
ok(v.win.k==='ok'&&v.win.why===''&&v.win.t.ok&&!v.win.t.capped&&v.win.t.profit>0,'★★★相場より安く出せて黒字の品は出品候補（利益 ¥'+(v.win.t&&v.win.t.profit)+'）');
ok(v.cap.k==='ok'&&v.cap.t.capped&&Math.abs(v.cap.sell.price+v.ship-v.cap.t.low)<0.011&&v.cap.sell.price<v.price,'★★★売値＋請求送料が最安値を超えるときは相場に合わせた売値（$'+(v.cap.sell&&v.cap.sell.price)+'＋$'+v.ship+'＝最安値 $'+(v.cap.t&&v.cap.t.low)+'）');
ok(v.loss.k==='ttbx'&&/利益/.test(v.loss.why),'★★★相場の売値で赤字なら出さない（'+v.loss.why+'）');

console.log('=== ③ ⚙ 利益の下限・出品リストの行・書き出しの直前 ===');
v=await p.evaluate(()=>{
  const now=Date.now(), d=(n)=>new Date(now-n*864e5).toISOString();
  const b={ jan:'4570000000002', sha:'X', kishu:'TTBX', name:'テスト BOX2', cond:'新品', wholesale:5000, list_price:5940, stock:5, ship_days:1, pics_ok:3, release:'' };
  const rec0=mwRec(b);
  const low=Math.round((rec0.price+rec0.ship-3)*100)/100;
  const r=Object.assign({},b,{ mkt_at:d(1), mkt_n:3, mkt_low:low });
  const j=mwTtbxJudge(r,mwRec(r));
  $('mwTtbxMinProfit').value=String(j.profit+1);
  const hi=mwMktJudge(r,mwRec(r)).k;
  $('mwTtbxMinProfit').value='600';
  const lr=mwListRow0(r,[],1);
  /* 書き出しの直前：候補一覧の相場で当て直す。 */
  const keep=mwRows; mwRows=[r];
  const row=Object.assign({},lr,{ price:lr.price, specs:Object.assign({},lr.specs,{ brand:'Bandai' }) });
  const i1=csvTtbxIssue(row);
  const i2=csvTtbxIssue(Object.assign({},row,{ price:lr.price+5 }));
  const i3=csvTtbxIssue(Object.assign({},row,{ specs:Object.assign({},row.specs,{ brand:'' }) }));
  const iss=csvIssues(row);
  mwRows=[Object.assign({},r,{ mkt_at:d(9) })];
  const i4=csvTtbxIssue(row);
  mwRows=[];
  const i5=csvTtbxIssue(row);
  const iss5=csvIssues(row);
  mwRows=keep;
  const other=csvTtbxIssue(Object.assign({},row,{ mwKishu:'NS' }));
  const keys=(document.documentElement.outerHTML.match(/'mwTtbxMinProfit','mwTtbxWeight'/g)||[]).length;
  return { profit:j.profit, hi, mode:lr.priceMode, sold:lr.sold, low, lp:lr.price, up:lr.mwSellUp, i1, i2, i3, i4, i5, iss, iss5, other, keys };
});
console.log('   '+JSON.stringify({ i2:v.i2, i3:v.i3, i4:v.i4, i5:v.i5 }));
ok(v.hi==='ttbx','★★⚙ TTBX の利益の下限より利益が小さいなら出さない（下限 ¥'+(v.profit+1)+'）');
ok(v.mode==='sold'&&v.sold===v.low&&v.up===0,'★★相場に合わせた行は出品リストで「相場で出す」（相場＝最安値の総額 $'+v.low+'）');
ok(v.i1==='','★★書き出しの直前：決まりに合う行は通す');
ok(/最安値/.test(v.i2),'★★★書き出しの直前：売値＋請求送料が最安値を超えたら出さない');
ok(/Brand/.test(v.i3),'★★Brand（メーカーの英語の名前）が空なら不備');
ok(/7日/.test(v.i4),'★★★書き出しの直前：相場が古くなったら出さない（定期の出品作業もここを通る）');
ok(/候補一覧/.test(v.i5),'★★候補一覧が無いときは出さない');
ok(v.iss.some((x)=>/^TTBX：/.test(x))===false&&v.iss5.some((x)=>/^TTBX：/.test(x)),'★★★書き出し・API の不備（csvIssues）に入る（定期の出品作業も同じ不備で止まる）');
ok(v.other==='','ほかの機種の行には何もしない');
ok(v.keys===1,'⚙の値は端末に保存する（相場に合わせて出す⚙と同じ）');
await T.done();
})();
