/* 画面：amiibo と CD-GM は shared/amcd.js の決まりの品だけ（8.253・12/27 カジの依頼）。⚙「相場を見ずに出す」が入でも同じ。 */
const { harness } = require('./lib');
const T = harness('画面：amiibo と CD-GM の決まり');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.waitForTimeout(300);
const v=await p.evaluate(()=>{
  $('fx').value='156.00'; $('baseProfit').value='600'; $('linkRate').value='9'; $('shipCharge').value='15.00'; $('mwShipFee').value='176';
  ebCats=(ebCats||[]).concat([{ code:'182180', name:'Toys to Life', need:['Brand'], opt:[], tpl:'261055' },{ code:'176984', name:'CDs', need:['Artist','Release Title'], opt:[], tpl:'261055' }]);
  const d=(n)=>new Date(Date.now()-n*864e5).toISOString();
  const b={ jan:'4900000000001', sha:'X', kishu:'amiibo', name:'amiibo テスト（テストシリーズ）', cond:'新品', wholesale:1800, list_price:1980, stock:5, ship_days:1, pics_ok:3, release:'' };
  const R=(o)=>Object.assign({},b,o), J=(r)=>{ const j=mwMktJudge(r,mwRec(r)); return { k:j.k, label:j.label, why:mwPushWhy(r) }; };
  const rec=mwRec(b), tot=rec.price+rec.ship;
  const win=R({ mkt_at:d(1), mkt_n:3, mkt_low:Math.round(tot*100)/100 });
  const cd=R({ jan:'4900000000009', kishu:'CD-GM', name:'テスト SOUND', mkt_at:d(1), mkt_n:3, mkt_low:200 });
  $('mwCdArtist').value=''; $('mwPickJans').value='4900000000001,OK\n4900000000009,OK';
  const cd0=J(cd);
  const lrc=mwListRow0(cd,[],2); lrc.specs={ aspects:{ Artist:'AI が入れた名前', 'Release Title':'T' } };
  const artAi=csvAspectVal(lrc,'Artist');
  $('mwCdArtist').value='4900000000009,Checked Artist';
  const cd1=J(cd), artOk=csvAspectVal(lrc,'Artist');
  const keep=mwRows; mwRows=[win];
  const lr=mwListRow0(win,[],1); lr.price=rec.price;
  const packOld=$('csvPackFig').value; $('csvPackFig').value='250'; const l1=mwListRow0(b,[],3), l2=mwListRow0(cd,[],4); csvRecalc(l1); csvRecalc(l2);
  const wl=[l1.weight,l2.weight,l1.price===rec.price||l1.price>0]; $('csvPackFig').value='999'; const wl2=[mwListRow0(b,[],5).weight,mwListRow0(cd,[],6).weight]; $('csvPackFig').value=packOld;
  const o={ wl, wl2, noGate:mwNoGateOn(), w:mwWeightOf(b), amzw:mwWeightOf(R({ amz_g:120 })).g, cdw:mwWeightOf(cd).g, big:mwWeightOf(R({ name:'amiibo トリプルセット' })).g, ns:mwWeightOf(R({ kishu:'NS' })).g,
    cat:[mwCatOf(b),mwCatOf(cd),mwCatOf(R({ kishu:'figure' }))], none:J(b), win:J(win), high:J(R({ mkt_at:d(1), mkt_n:3, mkt_low:Math.round(tot/1.2*100)/100 })),
    card:J(R({ name:'どうぶつの森amiiboカード 第5弾（25パック入りBOX)', mkt_at:d(1), mkt_n:3, mkt_low:900 })), s1:J(R({ stock:1, mkt_at:d(1), mkt_n:3, mkt_low:200 })),
    cd0, cd1, artAi, artOk, brand:csvAspectVal(lr,'Brand'),
    i0:csvTtbxIssue(lr), i1:csvTtbxIssue(Object.assign({},lr,{ price:rec.price*2 })), i2:csvTtbxIssue(Object.assign({},lr,{ cat:'261055' })), iss:csvIssues(Object.assign({},lr,{ cat:'261055' })).join('／') };
  $('mwPickJans').value='4900000000001,OK|Nintendo amiibo Fixed Title Japan|Character=Tester|Country of Origin=Vietnam'; $('bPrize').checked=true; const fx=mwListRow(win,[],9); o.fx=[fx.titleEn,fx.titleManual,csvAspectVal(fx,'Character'),csvAspectVal(fx,'Brand'),csvTtbxIssue(fx),csvTtbxIssue(Object.assign({},fx,{ titleEn:'Other' }))];
  { const D=csvDescFor(fx), D0=csvDescFor(Object.assign({},fx,{ mwKishu:'figure', cat:'261055' })); o.d=[/prize/i.test(D),/original box/.test(D),/original packaging/.test(D),/prize/i.test(D0),$('bPrize').checked,fx.specs.origin,csvIssues(fx).join('／')]; }
  $('mwPickJans').value=''; o.np=J(win); o.npi=csvTtbxIssue(lr);
  $('mwPickJans').value='4900000000001'; o.wt=J(win); o.wti=csvTtbxIssue(lr); const w0=R({ mkt_at:d(1), mkt_n:3, mkt_low:win.mkt_low, pics_ok:0 }), x0=R({ jan:'4900000000002', mkt_at:d(1), mkt_n:3, mkt_low:win.mkt_low, pics_ok:0 });
  mwRows=[w0,x0]; const pc=mwPicCand(); o.pc=[!!pc.ok['4900000000001'],!!pc.ok['4900000000002']];
  $('mwPickJans').value='4900000000001,OK\n4900000000009,OK';
  mwRows=[]; o.i3=csvTtbxIssue(lr); mwRows=keep; return o;
});
console.log('   '+JSON.stringify(v));
ok(v.noGate===true,'⚙「相場を見ずに出す」は入');
ok(v.none.k==='ttbx'&&/まだ調べて/.test(v.none.why),'★★★未調査は出さない（相場を見ずに出す：入でも）');
ok(v.win.k==='ok'&&v.win.why==='','★★相場の範囲で黒字の品は候補');
ok(v.high.k==='ttbx'&&/115%/.test(v.high.why),'★★★115%を超えたら出さない');
ok(/カード・BOX/.test(v.card.why),'★★amiibo カードの BOX は出さない');
ok(/2点/.test(v.s1.why),'★在庫1点は出さない');
ok(/Artist/.test(v.cd0.why)&&v.cd1.k==='ok','★★★CD は⚙の表に Artist がある品だけ');
ok(v.artAi===''&&v.artOk==='Checked Artist','★★★英題づくりが入れた Artist は使わない');
ok(v.brand==='Nintendo','amiibo の Brand は Nintendo');
ok(v.w.g===250&&v.amzw===220&&v.cdw===200&&v.big===400&&v.ns===150,'重さ（amiibo 250・Amazon 120＋100・CD 200・セット 400・ゲームは今までどおり）');
ok(v.wl[0]===250&&v.wl[1]===200&&v.wl2.join()==='250,200','★★★出品リストの行も amiibo 250g・CD 200g のまま（⚙の梱包マージン 250g を足さない・変えても同じ）');
ok(v.cat[0]==='182180'&&v.cat[1]==='176984'&&v.cat[2]==='261055','カテゴリ');
ok(v.i0==='','★書き出しの直前：決まりに合えば通す');
ok(/115%/.test(v.i1)&&/182180/.test(v.i2)&&/候補一覧/.test(v.i3)&&/182180/.test(v.iss),'★★★書き出し・API の直前にも止める');
ok(v.np.k==='ttbx'&&/選んだ品では/.test(v.np.why)&&/選んだ品では/.test(v.npi),'★★★選んでいない品は候補にも書き出しにも入らない');
ok(v.wt.k==='ttbx'&&/OK 待ち/.test(v.wt.why)&&/OK 待ち/.test(v.wti),'★★★OK 待ちの品は出品しない');
ok(v.fx[0]==='Nintendo amiibo Fixed Title Japan'&&v.fx[1]===true&&v.fx[2]==='Tester'&&v.fx[3]==='Nintendo'&&v.fx[4]===''&&/確かめた英題と違います/.test(v.fx[5]),'★★★確かめた英題と Item Specifics のまま出す（違えば止める）');
ok(v.d[0]===false&&v.d[1]===false&&v.d[2]===true&&v.d[3]===true&&v.d[4]===true,'★★★amiibo・CD の出品文にプライズ品と書かない（ほかの品とチェックは今までどおり）');
ok(v.d[5]==='Vietnam'&&!/原産国なし/.test(v.d[6]),'★確かめた原産国を表に書ける');
ok(v.pc[0]===true&&v.pc[1]===false,'★★写真は選んだ品だけ先に用意する');
const q=await p.evaluate(async()=>{
  const urls=[], f0=window.fetch, row=(j,k)=>({ jan:j, sha:'X', idx:0, kishu:k, name:k, cond:'新品', wholesale:1800, stock:5, ship_days:1 });
  window.fetch=(u)=>{ u=String(u); if(!/\/mw\/list/.test(u))return Promise.resolve(new Response('{"ok":true}')); urls.push(u);
    const am=/kishu=amiibo/.test(u); return Promise.resolve(new Response(JSON.stringify({ ok:true, n:1, rows:am?[row('4900000000001','amiibo'),row('4900000000002','amiibo')]:[row('4900000000005','NS')] }))); };
  $('csvSyncUrl')&&($('csvSyncUrl').value='https://x.example'); 
  const run=async()=>{ urls.length=0; mwRows=[]; await mwListRun(); return { n:urls.length, u:urls.slice(), jans:mwRows.map(r=>r.jan).sort() }; };
  const su=syncUrl, sk=syncApiKey; window.syncUrl=()=>'https://x.example'; window.syncApiKey=()=>'k';
  $('mwPickJans').value=''; const a=await run(); $('mwPickJans').value='4900000000001'; const b=await run();
  window.fetch=f0; window.syncUrl=su; window.syncApiKey=sk; return { a, b, kishu:$('mwKishu').value };
});
ok(q.a.n===1&&q.a.jans.join()==='4900000000005','★選んだ品が無ければ今までどおり');
ok(q.b.n===2&&q.b.jans.join()==='4900000000001,4900000000005'&&!/amiibo/.test(q.kishu)&&/stock_min=2/.test(q.b.u[1]),'★★★選んだ JAN の行だけを足す（⚙「対象の機種」は変えない）');
await T.done();
})();
