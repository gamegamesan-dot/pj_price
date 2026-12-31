/* 販売連携：FBA で売り切れた出品を無在庫で続ける（8.256）の画面
   ・⚙「FBA で売り切れたとき」（既定 zero）と pj-sync への送り先
   ・zero のときは今までの表示のまま／drop のときは「無在庫で続けます」（対象外の行は数量0のまま）
   ・在庫0時のボタンに「0のまま」・出品リストの初期値で上書きしない
   ・切り替えた行の表示・再調達の異変／追従の予定に出さない */
const { harness } = require('./lib');
const T = harness('販売連携：FBA で売り切れた出品を無在庫で続ける（8.256）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
const v0=await p.evaluate(()=>({ def:$('pbSoldOut').value, opts:[...$('pbSoldOut').options].map((o)=>o.value).join(), pb:ADV_PB.indexOf('pbSoldOut')>=0, fn:pbSoldOut(), app:APP_V }));
ok(v0.def==='zero'&&v0.opts==='zero,drop'&&v0.fn==='zero','★★★⚙「FBA で売り切れたとき」の既定は「数量0にする」');
ok(v0.pb,'★⚙の保存の一覧に入っている');
await p.evaluate(()=>{
  $('syncApi').value='https://pj-sync.example.workers.dev'; $('syncKey').value='k';
  $('fx').value='160'; $('autoRvMode').value='off'; $('autoMdMode').value='off'; $('pbMode').value='on';
  window.__posts=[];
  const real=window.fetch;
  window.fetch=function(u,i){
    const url=String(u), body=(i&&i.body)?JSON.parse(i.body):null;
    const res=(o)=>Promise.resolve({ok:true,status:200,text:()=>Promise.resolve(JSON.stringify(o)),json:()=>Promise.resolve(o)});
    if(/\/whoami/.test(url))return res({ok:true,role:'admin',staff_key_set:true});
    if(/\/listings/.test(url)){ window.__posts.push(body.items); return res({accepted:(body.items||[]).length,rejected:0}); }
    if(/pj-sync/.test(url))return res({counts:{},items:[],last_runs:[],sold_recent:[]});
    return real(u,i);
  };
  const now=new Date().toISOString();
  const it=(asin,x)=>Object.assign({asin:asin,cond:'new',scope:'ebay',prefix:'game',ebay_sku:'E-'+asin+'-N',ebay_item_id:'99'+asin.slice(-4),ebay_qty:1,ebay_price:30,
    title:asin+'の商品',cost_yen:1200,weight_g:150,one_off:0,one_off_known:0,dropship:0,restocking:0,on_hand:0,mode:'hold',fba_available:0,fba_inbound:0,fba_reserved:0,
    fba_seen_at:now,ebay_sale:0,pb_skip:0,pb_fail:0,amazon_lowest:9000,amazon_offers:3,amazon_offers_json:'[{"p":9000,"c":"new"}]',amazon_lowest_at:now,warnings:[],notes:[],state:'ok'},x||{});
  syncData={at:now,counts:{},items:[ it('B0SOU00001'), it('B0SOU00002',{mode:'zero'}), it('B0SOU00003',{one_off:1}), it('B0SOU00004',{cond:'used',one_off_known:1,ebay_cat:'261055'}), it('B0SOU00005',{ebay_sku:'D-B0SOU00005-N-2612311200'}),
    it('B0SOU00006',{ restocking:1, amz_drop:1, amz_drop_why:SO_HEAD+'（MW 基準）', amazon_lowest:0, amazon_offers:0, amazon_offers_json:'[]' }), it('B0SOU00007',{cond:'used',one_off_known:1,ebay_cat:'139973'}) ]};
  csvList=[]; csvSaveList(); syncPick={}; switchTab('E'); roleCheck(); syncRender();
});
const kinds=()=>p.evaluate(()=>syncData.items.map((r)=>((syncPbActOf(r)||{}).kind||'')).join());
ok(await kinds()==='zero,zero,zero,zero,zero,,zero','★★★zero のときは今までどおり「数量0」の予定');
await p.evaluate(()=>{ $('pbSoldOut').value='drop'; syncRender(); });
const k1=await kinds();
console.log('   '+k1);
ok(k1==='drop,zero,zero,zero,zero,,drop','★★★drop のとき「寝かせる」（初期値）の行は無在庫で続ける。0のまま・一点物・中古フィギュア・D- は数量0。中古のゲームソフトは続ける');
const v=await p.evaluate(()=>({ note:$('syncPbNote').textContent, list:$('syncPbList').textContent, why:syncPbActOf(syncData.items[1]).why,
  r1:(document.querySelector('#syncList [data-srow="B0SOU00001|new"]')||{}).textContent||'', r6:(document.querySelector('#syncList [data-srow="B0SOU00006|new"]')||{}).textContent||'',
  b2:(document.querySelector('#syncList [data-srow="B0SOU00002|new"] [data-szero]')||{}).textContent||'', tr:syncRestockTrouble(syncData.items[5]), rk:syncRkTargetOf(syncData.items[5]) }));
ok(/無在庫で続ける予定 2件/.test(v.note)&&/MW と Amazon の安いほう/.test(v.list),'★★帯に「無在庫で続ける予定」');
ok(/無在庫で続けます/.test(v.r1),'★行にも出す');
ok(/0のまま/.test(v.b2)&&/0のまま/.test(v.why),'★★在庫0時のボタンに「0のまま」');
ok(/無在庫で続けています/.test(v.r6)&&v.tr===''&&!v.rk.kind,'★★切り替えた行は「無在庫で続けています」・再調達の異変や追従の予定に出さない');
/* ボタン：終了 → 0のまま → 寝かせる。 */
await p.evaluate(()=>{ syncData.items[0].mode='end'; csvList=[{ id:'x1', asin:'B0SOU00001', condId:1000, sku:'E-B0SOU00001-N', titleJa:'a', zeroAct:'hold', itemId:'990001', qty:1 }]; csvSaveList(); syncRender(); window.__posts=[];
  document.querySelector('#syncList [data-srow="B0SOU00001|new"] [data-szero]').click(); });
await p.waitForFunction(()=>window.__posts.length>0&&syncData.items[0].mode==='zero');
const v2=await p.evaluate(()=>({ sent:window.__posts[0][0].mode, z:csvList[0].zeroAct }));
ok(v2.sent==='zero'&&v2.z==='zero','★★★「終了」の次は「0のまま」（pj-sync に送る・この端末の出品リストにも入れる）');
/* 別の端末の出品リスト（初期値のまま）から名簿を送っても、「0のまま」を消さない。 */
const v3=await p.evaluate(()=>new Promise((res)=>{ csvList[0].zeroAct='hold'; window.__posts=[]; syncPushRun(()=>res(((window.__posts[0]||[])[0]||{}).mode),true); }));
ok(v3==='zero','★★★出品リストの初期値（寝かせる）で「0のまま」を上書きしない');
T.done();
})();
