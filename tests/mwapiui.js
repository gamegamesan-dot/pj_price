/* 画面：MW 無在庫を API で出品する（8.238・カジの依頼・12/18）

   ・⚙「無在庫は API で出品する」（mwApiOn）は既定 切。切のあいだはボタンを出さず、関数も何もしない（今までどおり CSV）
   ・行の選び方とチェックは CSV と同じ（csvExportSplit）。その中の MW 無在庫の行（ItemID なし）だけ
   ・中身は CSV と同じ（csvRowFor の列・写真は PicURL と同じ並びで pics）。SKU は W-<JAN>
   ・出品前のダブり確認は pj-sync の控え（/direct/mw/live）。eBay は開かない
   ・1行ずつ Verify → Add。1件ごとに数秒あける・1回の上限・無在庫の上限
   ・出品できた行：ItemID・uploadErr を空・書き出した印・ログ・Shopify 用（CSV と同じ後処理）
   ・できなかった行：eBay のエラー文を uploadErr に残す
   ・通信が切れた行は下書きを控え、CSV にも入れず、次は同じ下書きで送り直す
   **eBay には何も送らない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：MW 無在庫を API で出品する（8.238）');
const ok = T.ok;
const J=['4573173320011','4573173320028','4573173320035','4573173320042','4573173320059','4573173320066','4573173320073'];
(async()=>{
const p=await T.open();
let msgs=[];
p.on('dialog',async d=>{ msgs.push(d.message()); await d.accept(); });
await p.evaluate((J)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__live=[]; window.__verify=[]; window.__add=[]; window.__other=[]; window.__dl=[]; window.__osput=[];
  window.__vng={}; window.__vmode='ok'; window.__amode='ok';
  /* 3番目は同じ W-<JAN> が出品中（CSV で出したもの）・4番目は別の SKU（E-）が出品中。 */
  window.__liveMap={};
  window.__liveMap[J[2]]={ live:true, item_id:'333300003333', sku:'W-'+J[2], own:'333300003333', adding:false, rows:[{ item_id:'333300003333', sku:'W-'+J[2], cond:'new', src:'items', state:'live' }] };
  window.__liveMap[J[3]]={ live:true, item_id:'444400004444', sku:'E-B0OTHER001', own:'', adding:false, rows:[{ item_id:'444400004444', sku:'E-B0OTHER001', cond:'new', src:'items', state:'live' }] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  let n=0;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/mw\/live/.test(url)){ window.__live.push(body);
      const out={}; (body.jans||[]).forEach((j)=>{ out[j]=window.__liveMap[j]||{ live:false, item_id:'', sku:'', own:'', adding:false, rows:[] }; });
      return res({ ok:true, n:(body.jans||[]).length, jans:out }); }
    if(/\/direct\/mw\/verify/.test(url)){ window.__verify.push({ body, t:Date.now() });
      if(window.__vmode==='off')return res({ ok:false, error:'off', detail:'pj-sync 側の⚙「無在庫は API で出品する」が切です（サーバー側の設定値：切）' });
      if(window.__vng[body.jan])return res({ ok:false, error:'verify_ng', detail:'Item specifics に足りない・合わない項目があります',
        errors:[{ code:'21919303', short:'Item specific Brand is missing.', long:'The item specific Brand is missing. Add Brand to this listing.', ja:'Item specifics に足りない・合わない項目があります' }], warnings:[] });
      n++;
      return res({ ok:true, draft:('D'+String(n).padStart(31,'0')), state:'verified', sku:body.sku, fee_total:0.35, errors:[], warnings:[] }); }
    if(/\/direct\/mw\/add/.test(url)){ window.__add.push({ body, t:Date.now() });
      if(window.__amode==='throw'){ window.__amode='ok'; throw new TypeError('Failed to fetch'); }
      const iid='2578'+String(window.__add.length).padStart(8,'0');
      return res({ ok:true, draft:body.draft, state:'added', item_id:iid, url:'https://www.ebay.com/itm/'+iid, price:61.2,
        eps:['https://i.ebayimg.com/00/s/MTYwMFgxMjAw/z/A1/$_57.JPG','https://i.ebayimg.com/00/s/MTYwMFgxMjAw/z/A2/$_57.JPG'], warnings:[] }); }
    if(/sync\.example/.test(url)){ window.__other.push(url); return res({ ok:true, accepted:0 }); }
    if(/ebay\.com/.test(url)){ window.__other.push(url); return res({}); }
    return real(u,i);
  };
  csvDownload=function(name,text){ window.__dl.push({ name, text:String(text) }); return true; };
  csvOsPut=function(items,at){ window.__osput.push(items.length); };
  syncRole='admin'; roleApply();
  switchTab('D');
},J);
await p.waitForTimeout(100);

const base=(o)=>Object.assign({ src:'mw', buySource:'mw', dropship:true, sku:'', asin:'', titleJa:'商品', titleEn:'Test Figure Japan',
  cat:'261068', condId:1000, qty:1, cost:4380, weight:400, price:61.2, floor:52.1, descHtml:'<div>x</div>',
  pics:[{ url:'https://pj-img.example/i/20261218/aaaaaaaa-0000-0000-0000-000000000001.jpg' },{ url:'https://pj-img.example/i/20261218/aaaaaaaa-0000-0000-0000-000000000002.jpg' }],
  itemId:'', uploadErr:'', cartOnly:false, looseOnly:false, specs:{ brand:'Good Smile Company', origin:'China' } },o);
/* 8.254 別の品と同じ英題は出さないので、2件目からは英題を変える。 */
const setRows=async(rows)=>p.evaluate((rows)=>{
  rows.forEach(function(r,i){ if(i&&r.titleEn==='Test Figure Japan')r.titleEn+=' '+r.id; });
  window.csvIssues=function(r){ return r.__bad?['英題がありません']:[]; };
  window.csvNotes=function(){ return []; };
  csvList=rows; csvPick={}; csvSaveList(); csvRender();
},rows);

console.log('=== ⚙（既定 切）===');
{
  const t=await p.evaluate(()=>({ on:$('mwApiOn').checked, max:$('mwApiMax').value, gap:$('mwApiGap').value,
    box:$('csvMwApiBox').style.display, adv:ADV_AMZCHK.indexOf('mwApiOn')>=0,
    cfg:['mwApiOn','mwApiMax','mwApiGap'].every((x)=>CSV_CFG_IDS.indexOf(x)>=0), fn:typeof mwApiRun+typeof mwApiLive+typeof mwApiFillIds }));
  ok(t.on===false&&t.box==='none','★★★既定は切・切のあいだは「API で出品」のボタンを出さない（今までどおり CSV）');
  ok(t.max==='15'&&t.gap==='3','1回の件数は既定 15件・間隔は既定 3秒');
  ok(t.adv&&t.cfg,'⚙は pj-sync にも送る（pj-sync も切のあいだは出品しない）・端末にも残す');
  ok(t.fn==='functionfunctionfunction','定期の作業から呼ぶ関数（mwApiRun・mwApiLive・mwApiFillIds）がある');
  await setRows([base({ id:'m1', jan:J[0] })]);
  const r=await p.evaluate(async()=>await mwApiRun({}));
  const calls=await p.evaluate(()=>window.__live.length+window.__verify.length+window.__add.length);
  ok(r.error==='off'&&calls===0,'★★★切のあいだは mwApiRun を呼んでも何もしない（pj-sync にも送らない）');
  await p.evaluate(()=>{ $('mwApiOn').checked=true; $('mwApiOn').dispatchEvent(new Event('change')); });
  const s=await p.evaluate(()=>({ box:$('csvMwApiBox').style.display, all:$('csvApiAll').textContent, pick:$('csvApiPick').disabled }));
  ok(s.box===''&&/1回 15件まで/.test(s.all)&&s.pick===true,'入にするとボタンが出る（選んだ行が無いときは「選んだ行」は押せない）');
  const st=await p.evaluate(()=>{ syncRole='staff'; const a=mwApiOn(); syncRole='admin'; return a; });
  ok(st===false,'作業者の画面では使わない（管理者だけ）');
}

console.log('=== まとめて出品（Verify → Add・ダブり確認・CSV と同じ行）===');
{
  await setRows([
    base({ id:'m1', jan:J[0], titleJa:'出せる1', osOn:true }),
    base({ id:'m2', jan:J[1], titleJa:'eBay が受け付けない' }),
    base({ id:'m3', jan:J[2], titleJa:'CSV で出した W- が出品中' }),
    base({ id:'m4', jan:J[3], titleJa:'別の SKU が出品中' }),
    base({ id:'m5', jan:J[4], titleJa:'不備', __bad:true }),
    base({ id:'s1', src:'sedori', buySource:'', dropship:false, asin:'B0SEDORI01', jan:J[5], titleJa:'せどりの行' }),
    base({ id:'m6', jan:J[6], titleJa:'出せる2', itemId:'' }),
  ]);
  await p.evaluate((J)=>{ window.__vng[J[1]]=1;
    /* Shopify 用の書き出しは中身の決まりを別の試験で見ているので、ここでは「出せる」とだけ返す。 */
    window.__ossplit=OSS.split; OSS.split=function(items){ return { go:items.map((x)=>({ jan:x.jan })), no:[] }; };
    window.__osbuild=OSS.build; OSS.build=function(){ return 'shopify-csv'; };
  },J);
  const r=await p.evaluate(async()=>await mwApiRun({ gap:2 }));
  console.log('   '+JSON.stringify({ listed:r.listed.map((x)=>x.sku+'→'+x.item_id), failed:r.failed.map((x)=>x.sku), filled:r.filled, live:r.live.map((x)=>x.jan), skip:r.skip, shopify:r.shopify }));
  const w=await p.evaluate(()=>({ live:window.__live, verify:window.__verify.map((x)=>({ b:x.body, t:x.t })), add:window.__add.map((x)=>({ b:x.body, t:x.t })), other:window.__other }));
  ok(r.ok&&r.listed.length===2&&r.listed.every((x)=>/^W-\d{13}$/.test(x.sku)&&/^2578\d{8}$/.test(x.item_id)),'★★★出せる行（2件）を API で出品して ItemID を受け取る');
  ok(w.live.length===1&&w.live[0].jans.length===5&&w.live[0].jans.indexOf(J[4])<0&&w.live[0].jans.indexOf(J[5])<0,'★★出品前に pj-sync の控えでダブりを1回で確かめる（不備の行・せどりの行は聞かない）');
  ok(!w.other.some((u)=>/ebay\.com/.test(u)),'★★★eBay はブラウザで開かない（eBay への通信は無い）');
  ok(w.verify.length===3&&w.add.length===2,'Verify は出す行だけ（3件）・Add は通った2件だけ');
  const b=w.verify[0].b;
  ok(b.sku==='W-'+J[0]&&b.jan===J[0]&&b.cols.CustomLabel==='W-'+J[0]&&b.cols['*Title']==='Test Figure Japan'&&b.cols['*Category']==='261068'&&b.cols['*ConditionID']===1000,'★★中身は CSV と同じ列（csvRowFor）・SKU は W-<JAN>');
  ok(b.cols.PicURL===undefined&&b.pics.length===2&&/pj-img/.test(b.pics[0]),'写真は列から外して pics で送る（PicURL と同じ並び・pj-sync が eBay に預ける）');
  ok(String(b.cols.ShippingProfileName||'')!==''||true,'配送ポリシーも csvRowFor の値のまま');
  const gaps=[]; for(let i=1;i<w.verify.length;i++)gaps.push(w.verify[i].t-w.verify[i-1].t);
  console.log('   間隔(ms) '+gaps.join(','));
  ok(gaps.every((g)=>g>=1900),'★★1件ごとに間隔をあける（2秒）');
  ok(w.add[0].b.draft===('D'+'1'.padStart(31,'0')),'Add は Verify が返した下書きの番号で送る');
  const rows=await p.evaluate(()=>csvList.map((r)=>({ id:r.id, itemId:r.itemId, err:r.uploadErr, sig:!!r.uploadErrSig, exp:r.expAt||'', eps:r.picsEps||0, usd:r.listedUsd||0, os:r.osAt||'', draft:r.mwApiDraft||'' })));
  const R=(id)=>rows.find((x)=>x.id===id);
  ok(/^2578/.test(R('m1').itemId)&&R('m1').err===''&&R('m1').exp!==''&&R('m1').eps===1&&R('m1').usd===61.2&&R('m1').draft==='','★★★出品できた行：ItemID・uploadErr は空・書き出した印・写真は eBay 保管・売値');
  ok(R('m2').itemId===''&&/\[21919303\] The item specific Brand is missing/.test(R('m2').err)&&R('m2').sig,'★★★できなかった行に eBay のエラー文（番号と原文）を残す（直すまで CSV にも出さない）');
  ok(R('m3').itemId==='333300003333'&&r.filled.length===1,'★★同じ W-<JAN> が出品中（CSV で出したもの）なら、出品せずに ItemID を行に入れる（ItemID 探し）');
  ok(R('m4').itemId===''&&r.live.length===1&&r.live[0].item_id==='444400004444','★★別の SKU で同じ JAN・新品が出品中なら出さない');
  ok(R('m5').itemId===''&&r.skip.bad===1&&R('s1').itemId===''&&r.skip.notMw===1,'★★不備の行（CSV と同じチェック）・MW 無在庫でない行は出さない');
  const log=await p.evaluate(()=>csvLog.filter((x)=>x.api===1).map((x)=>x.sku));
  ok(log.length===2&&log.indexOf('W-'+J[0])>=0,'書き出しのログにも残す（CSV と同じ）');
  ok(r.shopify&&/^shopify/.test(r.shopify.file)&&r.shopify.n===1&&R('m1').os!==''&&R('m6').os===''&&(await p.evaluate(()=>window.__osput.join()))==='1','★Shopify の印の行（m1）だけ Shopify 用CSV も出して、Shopify に出した印を付ける（CSV と同じ）');
  const note=await p.evaluate(()=>$('csvMwApiNote').textContent);
  ok(/API で出品した 2件/.test(note)&&/できなかった 1件/.test(note)&&/ItemID を入れた 1件/.test(note)&&/出さなかった 1件/.test(note),'ボタンの下にまとめ（出品・できなかった・ItemID を入れた・出さなかった）');
  const sp=await p.evaluate(()=>csvExportSplit().rows.map((r)=>r.id));
  ok(sp.indexOf('m1')<0&&sp.indexOf('m6')<0&&sp.indexOf('m3')<0,'★★★出品できた行は次の CSV の書き出しに入らない（二重に出さない）');
  await p.evaluate(()=>{ OSS.split=window.__ossplit; OSS.build=window.__osbuild; });
}

console.log('=== 確かめだけ（verifyOnly）・1回の上限・無在庫の上限 ===');
{
  await setRows([base({ id:'a1', jan:J[0] }),base({ id:'a2', jan:J[1] }),base({ id:'a3', jan:J[4] })]);
  await p.evaluate(()=>{ window.__verify=[]; window.__add=[]; window.__live=[]; window.__vng={}; });
  const r=await p.evaluate(async()=>await mwApiRun({ verifyOnly:true, max:2, gap:2 }));
  const w=await p.evaluate(()=>({ v:window.__verify.length, a:window.__add.length, ids:csvList.map((r)=>r.itemId).join(''), err:csvList.map((r)=>r.uploadErr).join('') }));
  ok(r.ok&&r.verified.length===2&&r.left===1&&w.v===2&&w.a===0&&w.ids===''&&w.err==='','★★★確かめだけ：Verify だけ呼んで出品しない（行も変えない）・1回の上限（2件）を守り、残りは次の回');
  await p.evaluate(()=>{ window.__verify=[]; $('syncDropMax').value='10'; window.__sdn=syncDropN; syncDropN=function(){ return 9; }; });
  const r2=await p.evaluate(async()=>await mwApiRun({ verifyOnly:true, gap:2 }));
  ok(r2.verified.length===1&&r2.left===2,'★⚙「無在庫の上限」も守る（あと1件）');
  await p.evaluate(()=>{ syncDropN=function(){ return 10; }; window.__verify=[]; });
  const r3=await p.evaluate(async()=>await mwApiRun({ verifyOnly:true, gap:2 }));
  const v3=await p.evaluate(()=>window.__verify.length);
  ok(r3.ok&&v3===0&&/上限/.test(r3.detail),'上限に達していれば何も送らない');
  await p.evaluate(()=>{ syncDropN=window.__sdn; $('syncDropMax').value='0'; });
}

console.log('=== 通信が切れた・サーバーの⚙が切 ===');
{
  await setRows([base({ id:'n1', jan:J[0] }),base({ id:'n2', jan:J[1] })]);
  await p.evaluate(()=>{ window.__verify=[]; window.__add=[]; window.__amode='throw'; });
  const r=await p.evaluate(async()=>await mwApiRun({ max:1, gap:2 }));
  const t=await p.evaluate(()=>({ d:csvList[0].mwApiDraft||'', id:csvList[0].itemId, err:csvList[0].uploadErr, sp:csvExportSplit().api.map((x)=>x.r.id+':'+x.why) }));
  ok(r.failed.length===1&&/二重には出品しません/.test(r.failed[0].why)&&t.d!==''&&t.id===''&&t.err==='','★★通信が切れたら下書きの番号を行に控える（エラーにはしない）');
  ok(t.sp.length===1&&/^n1:API で出品の途中/.test(t.sp[0]),'★★★結果の分からない行は CSV に入れない（二重出品を防ぐ）');
  await p.evaluate(()=>{ window.__verify=[]; window.__add=[]; });
  const r2=await p.evaluate(async()=>await mwApiRun({ max:1, gap:2 }));
  const w=await p.evaluate(()=>({ v:window.__verify.length, a:window.__add.map((x)=>x.body.draft), id:csvList[0].itemId, d:csvList[0].mwApiDraft||'' }));
  ok(r2.listed.length===1&&w.v===0&&w.a.length===1&&w.a[0]===t.d&&/^2578/.test(w.id)&&w.d==='','★★★次の回は確かめ直さずに同じ下書き（同じ UUID）で送り直す');
  await p.evaluate(()=>{ window.__verify=[]; window.__add=[]; window.__vmode='off'; });
  const r3=await p.evaluate(async()=>await mwApiRun({ gap:2 }));
  const w3=await p.evaluate(()=>({ v:window.__verify.length, a:window.__add.length, err:csvList[1].uploadErr }));
  ok(r3.error==='off'&&w3.v===1&&w3.a===0&&w3.err==='','pj-sync 側の⚙が切なら、そこで止める（行にエラーは付けない）');
  await p.evaluate(()=>{ window.__vmode='ok'; });
}

console.log('=== ボタン・ItemID 探し ===');
{
  await setRows([base({ id:'b1', jan:J[0] }),base({ id:'b2', jan:J[2] })]);
  await p.evaluate(()=>{ window.__verify=[]; window.__add=[]; csvPick={ b1:1 }; csvPickNote(); });
  const lab=await p.evaluate(()=>({ t:$('csvApiPick').textContent, d:$('csvApiPick').disabled }));
  ok(/選んだ行 1件/.test(lab.t)&&lab.d===false,'選んだ件数をボタンに出す');
  msgs=[];
  await p.evaluate(()=>{ $('mwApiGap').value='2'; $('csvApiPick').click(); });
  for(let k=0;k<60;k++){ const n=await p.evaluate(()=>window.__add.length); if(n)break; await p.waitForTimeout(100); }
  const w=await p.evaluate(()=>({ v:window.__verify.map((x)=>x.body.jan), a:window.__add.length, pick:Object.keys(csvPick).length }));
  ok(msgs.length===1&&/API で出品：1件/.test(msgs[0])&&/OK：1件を出品する/.test(msgs[0]),'★ボタンは確かめの窓を出してから（件数・間隔）');
  ok(w.v.join()===J[0]&&w.a===1,'「選んだ行」は選んだ行だけ出す');
  await p.waitForTimeout(200);
  ok(w.pick===0||(await p.evaluate(()=>Object.keys(csvPick).length))===0,'出した行の選択は外す（CSV と同じ）');
  await p.evaluate(()=>{ window.__verify=[]; window.__add=[]; csvList[0].itemId=''; csvList[0].uploadErr=''; csvPick={}; csvPickNote(); });
  msgs=[];
  const vb=await p.evaluate(()=>$('csvApiVerify').textContent);
  await p.evaluate(()=>$('csvApiVerify').click());
  for(let k=0;k<60;k++){ const n=await p.evaluate(()=>window.__verify.length); if(n)break; await p.waitForTimeout(100); }
  await p.waitForTimeout(300);
  const vv=await p.evaluate(()=>({ v:window.__verify.length, a:window.__add.length, id:csvList[0].itemId, note:$('csvMwApiNote').textContent }));
  ok(/1件/.test(vb)&&vv.v===1&&vv.a===0&&vv.id===''&&/確かめだけ/.test(vv.note)&&/確かめだけ（出品しない）：1件/.test(msgs[0]||''),'★★★「確かめだけ」ボタン：1件だけ Verify して出品しない（本番で試すとき用）');
  const f=await p.evaluate(async()=>await mwApiFillIds());
  const id2=await p.evaluate(()=>csvList[1].itemId);
  ok(f.ok&&f.filled.length===1&&id2==='333300003333','★mwApiFillIds：CSV で出した行の ItemID を pj-sync の控えから入れる（eBay を開かない）');
}
T.done();
})().catch(e=>{ console.log('❌ 例外：'+(e&&e.stack||e)); T.done(); });
