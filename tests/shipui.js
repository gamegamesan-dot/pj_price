/* 画面：eBay の「発送待ち」（8.123・カジの依頼）

   ・販売連携タブに「発送待ち」の一覧（注文番号・品・国・状態・まとめの印・HS コードなしの印・重さの欄）
   ・重さを入れると POST /ship/weight
   ・Claude（Chrome）が呼ぶ口：shipQueue()／shipStart()／shipDone()／shipHold()。確認の画面は出さない
   ・⚙（仮の場所）に、内容品の表と送り方の決め方。pj-sync に渡して控える */
const { harness } = require('./lib');
const T = harness('画面：eBay の発送待ち（8.123）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__post=[]; window.__get=[]; window.__confirm=0;
  window.confirm=()=>{ window.__confirm++; return true; };
  const L=(o)=>Object.assign({ item_id:'111', sku:'W-4902370550001', jan:'4902370550001', title:'Game One', qty:1, usd:30,
    drop:true, buy:'sent', kind:'139973', content:'Video game software (No battery)', hs:'', origin:'' },o);
  window.__ship={ ok:true, n:4, by:{ wait:1, ready:1, done:1, hold:1 }, fx:150, rows:[
    { order_id:'11-11111-11111', at:'2026-11-29T01:00:00Z', country:'US', service:'JP_StandardInternational', lines:[L()],
      qty:1, usd:30, weight_g:0, state:'wait', state_ja:'重さ待ち', why:'', auto_hold:false, way:'zonos',
      ship_paid:15, method:'airpacket', method_ja:'エアパケット', method_why:'配送の種類 JP_StandardInternational',
      way_ja:'Zonos（国際エアパケット・関税の前払い）', hs_missing:true, group:'A', tracking:'', carrier:'', cost:null, duty:null, file:'', done_at:'' },
    { order_id:'22-22222-22222', at:'2026-11-29T02:00:00Z', country:'US', service:'JP_StandardInternational',
      lines:[L({ item_id:'222', sku:'E-B0ABCDEFGH', jan:'', drop:false, buy:'', title:'Figure Two', usd:55,
                 content:'Plastic toy figure (No glue, No battery)', hs:'9503.00.0090', origin:'China' })],
      qty:1, usd:55, weight_g:420, state:'ready', state_ja:'ラベル待ち', why:'', auto_hold:false, way:'zonos',
      ship_paid:35, method:'ems', method_ja:'EMS', method_why:'送料 $35.00（$35 以上）',
      way_ja:'Zonos（EMS・関税の前払い）', hs_missing:false, group:'A', tracking:'', carrier:'', cost:null, duty:null, file:'', done_at:'' },
    { order_id:'33-33333-33333', at:'2026-11-28T02:00:00Z', country:'DE', service:'JP_Economy', lines:[L()],
      qty:1, usd:30, weight_g:180, state:'done', state_ja:'作成済み', why:'', auto_hold:false, way:'jppost',
      way_ja:'国際郵便マイページ（国際エアパケット＋特定記録）', hs_missing:false, group:'', tracking:'EZ123456789JP', carrier:'Japan Post',
      cost:1450, duty:0, file:'label-33-33333-33333.pdf', done_at:'2026-11-29T03:00:00Z' },
    { order_id:'44-44444-44444', at:'2026-11-29T04:00:00Z', country:'FR', service:'JP_Economy',
      lines:[L({ content:'', kind:'555555', title:'Unknown Thing' })],
      qty:1, usd:80, weight_g:0, state:'hold', state_ja:'要確認', why:'内容品の表が未登録', auto_hold:true, way:'jppost',
      way_ja:'国際郵便マイページ（国際エアパケット＋特定記録）', hs_missing:false, group:'', tracking:'', carrier:'', cost:null, duty:null, file:'', done_at:'' } ] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/ship\/queue\?label=1/.test(url)){ window.__get.push('label');
      return res({ ok:true, n:1, rows:[{ order:'22-22222-22222', itemId:'222', title:'Figure Two', qty:1, usd:55, jpy:8250, country:'US',
        weight_g:420, content:'Plastic toy figure (No glue, No battery)', hs:'9503.00.0090', origin:'China', way:'zonos',
        file:'label-22-22222-22222.pdf', items:[] }] }); }
    if(/\/ship\/queue/.test(url)){ window.__get.push('all'); return res(window.__ship); }
    if(/\/ship\/(weight|start|done|hold|free)/.test(url)){ window.__post.push({ u:url.replace(/^.*\/ship\//,''), body:body });
      return res({ ok:true, order:(body||{}).order, file:'label-'+(body||{}).order+'.pdf' }); }
    return real(u,i);
  };
  switchTab('D'); syncRole='admin'; roleApply();
});

console.log('=== ① 一覧 ===');
await p.evaluate(()=>shipLoadGo());
await p.waitForFunction(()=>document.querySelectorAll('#shipBox .shiprow').length===4,null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ all:$('shipBox').textContent.replace(/\s+/g,' '),
    rows:[...document.querySelectorAll('#shipBox .shiprow')].map((r)=>r.textContent.replace(/\s+/g,' ')),
    hub:[...document.querySelectorAll('#shipBox a')].map((a)=>a.getAttribute('href')),
    sec:!!document.querySelector('#tabSync #shipSec'), toc:document.querySelector('#shipSec').getAttribute('data-toc') }));
  console.log('   '+t.rows[0].slice(0,200));
  ok(t.sec&&t.toc==='発送待ち','★★★販売連携タブに「発送待ち」（目次にも出る）');
  ok(/4件/.test(t.all)&&/重さ待ち 1・ラベル待ち 1・作成中 0・作成済み 1・要確認 1/.test(t.all),'★★★状態ごとの件数');
  ok(/重さ待ち/.test(t.rows[0])&&/注文 11-11111-11111/.test(t.rows[0])&&/US/.test(t.rows[0])&&/\$30\.00/.test(t.rows[0]),
     '★★★1注文1行：状態・注文番号・国・売値');
  ok(/Game One ×1/.test(t.rows[0])&&/W-4902370550001（無在庫・仕入れの知らせ済み）/.test(t.rows[0])&&/JAN 4902370550001/.test(t.rows[0])
     &&/ItemID 111/.test(t.rows[0]),'★★★英題・数量・SKU（無在庫か手元在庫か）・JAN・ItemID');
  ok(/手元在庫/.test(t.rows[1]),'★手元在庫の品はそう出す');
  ok(/まとめ A/.test(t.rows[0])&&/まとめ A/.test(t.rows[1])&&!/まとめ/.test(t.rows[2]),'★★★まとめられる注文に印');
  ok(/HS コードなし/.test(t.rows[0])&&!/HS コードなし/.test(t.rows[1]),'★★★アメリカあてで HS コードが空の行に印');
  ok(/買い手が選んだ配送：JP_StandardInternational（送料 \$15\.00）/.test(t.rows[0])&&/送り方：エアパケット/.test(t.rows[0])&&/Zonos/.test(t.rows[0]),
     '★★★買い手が選んだ配送・払った送料・送り方（エアパケット）');
  ok(/送り方：EMS/.test(t.rows[1])&&/Zonos（EMS/.test(t.rows[1]),'★★★EMS の注文は「EMS」と出す');
  ok(/送り方：決まらない/.test(t.rows[3]),'★送り方が決まらない行はそう出す');
  ok(/追跡 EZ123456789JP（Japan Post）/.test(t.rows[2])&&/送料 1,450/.test(t.rows[2])&&/label-33-33333-33333\.pdf/.test(t.rows[2]),
     '★★★作成済みの行に追跡番号・送料・PDF の名前');
  ok(/要確認/.test(t.rows[3])&&/内容品の表が未登録/.test(t.rows[3])&&/内容品：未登録/.test(t.rows[3]),'★★★要確認は理由つき');
  ok(t.hub.length===4&&t.hub[0]==='https://www.ebay.com/sh/ord/details?orderid=11-11111-11111','★★Seller Hub の注文ページへのリンク（画面が注文番号から作る）');
}

console.log('=== ② 重さを入れる・要確認にする ===');
{
  const r=await p.evaluate(async()=>{
    const el=document.querySelector('[data-shipw="11-11111-11111"]');
    el.value='185'; el.dispatchEvent(new Event('change',{ bubbles:true }));
    await new Promise((x)=>setTimeout(x,300));
    return { post:window.__post.filter((x)=>x.u==='weight')[0], note:$('shipNote').textContent, c:window.__confirm }; });
  ok(r.post&&r.post.body.order==='11-11111-11111'&&r.post.body.g===185,'★★★重さを入れると POST /ship/weight（注文番号と g）');
  ok(/185g にしました/.test(r.note)&&r.c===0,'★結果を出す（確認の画面は出さない）');
  const h=await p.evaluate(async()=>{
    document.querySelector('[data-shiphold="22-22222-22222"]').click();
    await new Promise((x)=>setTimeout(x,300));
    return window.__post.filter((x)=>x.u==='hold')[0]; });
  ok(h&&h.body.order==='22-22222-22222'&&!!h.body.why,'★★「要確認にする」で POST /ship/hold');
  const nb=await p.evaluate(()=>({ hold:document.querySelectorAll('#shipBox [data-shiphold]').length,
    done:!!document.querySelector('[data-shiporder="33-33333-33333"] [data-shiphold]') }));
  ok(nb.done===false,'★作成済みの行には「要確認にする」を出さない');
}

console.log('=== ③ Claude が呼ぶ口（確認の画面を出さない）===');
{
  const r=await p.evaluate(async()=>{
    window.__post=[]; window.__confirm=0;
    const q=await shipQueue();
    const s=await shipStart('22-22222-22222');
    const d=await shipDone('22-22222-22222',{ tracking:'EZ000000001JP', carrier:'Zonos', cost:1800, duty:350 });
    const h=await shipHold('44-44444-44444','表に無い');
    return { q, isArr:Array.isArray(q), s, d, h, post:window.__post, c:window.__confirm,
      glob:['shipQueue','shipStart','shipDone','shipHold'].every((k)=>typeof window[k]==='function') }; });
  ok(r.glob,'★★★shipQueue／shipStart／shipDone／shipHold を画面の JS から呼べる');
  ok(r.isArr&&r.q.length===1&&r.q[0].order==='22-22222-22222'&&r.q[0].content==='Plastic toy figure (No glue, No battery)',
     '★★★shipQueue() は「ラベル待ち」の行を配列で返す');
  ok(!/https?:/.test(JSON.stringify(r.q)),'★★★shipQueue() の中身に URL が無い');
  const done=r.post.filter((x)=>x.u==='done')[0]||{};
  ok(done.body&&done.body.order==='22-22222-22222'&&done.body.tracking==='EZ000000001JP'&&done.body.cost===1800&&done.body.duty===350
     &&done.body.file==='label-22-22222-22222.pdf','★★★shipDone() は追跡番号・送料・関税を渡す（PDF の名前は label-<注文番号>.pdf）');
  ok(r.post.some((x)=>x.u==='start')&&r.post.some((x)=>x.u==='hold'&&x.body.why==='表に無い'),'★★shipStart()・shipHold()');
  ok(r.c===0,'★★★どれも確認の画面（confirm）を出さない');
}

console.log('=== ④ ⚙（仮の場所）===');
{
  const t=await p.evaluate(()=>({ kinds:!!$('shipKinds'), us:$('shipWayUs').value, other:$('shipWayOther').value,
    g:$('shipEmsG').value, cm:$('shipEmsCm').value, def:PJ_SHIPQ.kindsOf('')['261055'].hs,
    src:document.documentElement.outerHTML }));
  ok(t.kinds&&t.us==='zonos'&&t.other==='jppost'&&t.g==='2000'&&t.cm==='90','★★★⚙に内容品の表と送り方の決め方（既定：アメリカ＝Zonos・2000g・90cm）');
  const t2=await p.evaluate(()=>({ eco:$('shipSvcEco').value, std:$('shipSvcStd').value, usd:$('shipEmsUsd').value }));
  ok(t2.eco==='Economy'&&t2.std==='Standard'&&t2.usd==='35','★★★⚙に配送の種類の言葉と、額の境目（既定 Economy／Standard・$35）');
  ok(/'shipSvcEco','shipSvcStd','shipEmsUsd'/.test(t.src),'★★足した⚙も控えて pj-sync に渡す');
  ok(t.def==='9503.00.0090','★内容品の表が空なら初期値');
  ok((t.src.match(/'shipKinds','shipWayUs','shipWayOther','shipEmsG','shipEmsCm'/g)||[]).length>=2,'★★⚙を控えて pj-sync に渡す');
  const fs=require('fs'), path=require('path');
  const sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
  ok(/shared\/shipq\.js/.test(sw),'★★オフラインの控え（sw.js）に決まりのファイルを入れる');
}
await T.done();
})();
