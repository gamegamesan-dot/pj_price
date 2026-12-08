/* 画面：スマホで出品で、出品待ちに入れたとき・まとめて出品が済んだときに入力を自動で空にする（8.202・カジの依頼）

   【1】「出品待ちに入れる」で入れられたら、続けて「新しい品を始める」（dpReset）。△ を見て「このまま出品待ちに入れる」も同じ。
        ⚠（直さないと入れられない）のときは空にしない。知らせ「✓ 出品待ちに入れました（いま N件）」は出したまま、
        説明は「入力を空にしました。次の品の JAN を読んでください」。画面は ① JAN の所まで戻す
   【2】まとめて出品が終わって、できなかった品が0件で、入力欄に開いている品が今回出品できた品なら空にする。
        できなかった品がある・別の品を開いているときは空にしない。⑤ のお知らせと出品済みの一覧は残す
   空にしたあとの既定値は dpReset と同じ（数量1・新品・仕入日は今日）。
   **出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness }=require('./lib');
const T=harness('画面：出品待ちに入れたとき・まとめて出品が済んだときに入力を空にする（8.202）');
const ok=T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k'; $('csvTitleApi').value='';
  window.__verify=[]; window.__add=[]; window.__n=0; window.__vng={};
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{}; const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body); window.__n++;
      if(window.__vng[body.jan])return res({ ok:false, error:'verify', errors:[{ code:'21919303', short:'Item specifics', ja:'Item specifics が足りません' }] });
      return res({ ok:true, draft:('D'+body.jan+'N'+window.__n).padEnd(32,'0').slice(0,32), eps:[], fee_total:0.35, fee_list:[], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body); const id='2568'+String(1000000+window.__add.length).slice(1)+'000';
      return res({ ok:true, draft:body.draft, item_id:id, url:'https://www.ebay.com/itm/'+id, warnings:[] }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
  window.__scroll=[];
  const sv=Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView=function(o){ window.__scroll.push(this.id||''); try{ sv.call(this,o); }catch(e){} };
  window.__mk=(jan,o)=>{
    o=o||{};
    dpReset(); dp.jan=jan; dp.look={ ok:true, found:false }; $('dpJan').value=jan;
    $('dpName').value='テストの品 '+jan; $('dpCost').value='1500'; $('dpCond').value='UVG'; $('dpQty').value='2'; $('dpDate').value='2026-12-01';
    dpCatOpts(o.cat||'261055'); $('dpCat').value=o.cat||'261055'; $('dpGram').value='200';
    $('dpTen').value=o.ten||('Used Test Figure '+jan+' Japan');
    dp.pics=(o.pics===undefined?['a']:o.pics).map((k)=>({ url:'https://img.example/i/20261208/'+k+jan.slice(-3)+'.jpg', key:k, w:1600, h:1600 })); dpPicRender(); dpMakeGo();
    const r=dpRow(); r.specs.origin='China'; r.descHtml=csvDescFor(r); csvSaveList(); dpEditRender();
    return r.id;
  };
});
const st=()=>p.evaluate(()=>({ row:dp.rowId, jan:$('dpJan').value, name:$('dpName').value, cost:$('dpCost').value, qty:$('dpQty').value, cond:$('dpCond').value,
  date:$('dpDate').value, today:jstToday(), pics:dp.pics.length, res:$('dpResult').textContent, conf:$('dpConfirm').textContent, q:dpQueueRows().length,
  queue:$('dpQueue').textContent, scroll:window.__scroll.slice() }));

console.log('=== ① 出品待ちに入れたら入力を空にする ===');
let A='';
{
  A=await p.evaluate(()=>window.__mk('4580590204300'));
  await p.evaluate(()=>{ window.__scroll=[]; });
  await p.click('#dpVerify'); await p.waitForTimeout(150);
  const t=await st();
  console.log('   '+t.res);
  ok(t.q===1&&t.row===''&&t.jan===''&&t.name===''&&t.cost===''&&t.pics===0,'★★★入れられたら、続けて入力を空にする（新しい品を始める）');
  ok(t.qty==='1'&&t.cond==='N'&&t.date===t.today,'★空にしたあとの既定値は今と同じ（数量1・新品・仕入日は今日）');
  ok(/✓ 出品待ちに入れました（いま 1件/.test(t.res)&&/入力を空にしました。次の品の JAN を読んでください/.test(t.res),'★★知らせは出したまま・説明は「入力を空にしました。次の品の JAN を読んでください」');
  ok(t.scroll.indexOf('dpJanRow')>=0,'★画面は ① JAN の所まで戻す');
  ok(await p.evaluate((id)=>!!csvRowById(id)&&csvRowById(id).dpQueued===true,A),'入れた品は出品待ちに残る（出品リストの行もそのまま）');
}

console.log('=== ② ⚠（直さないと入れられない）のときは空にしない ===');
{
  await p.evaluate(()=>window.__mk('4580590204317',{ pics:[] }));
  await p.click('#dpVerify'); await p.waitForTimeout(150);
  const t=await st();
  ok(/出品待ちに入れられません/.test(t.conf)&&t.row!==''&&t.name==='テストの品 4580590204317'&&t.q===1,'★★⚠ のときは入れず、入力もそのまま');
}

console.log('=== ③ △ を見て「このまま出品待ちに入れる」でも空にする ===');
{
  /* △：Platform が Amazon の機種と違う（ゲームのカテゴリ・Amazon は PS4・英題は Switch）。 */
  await p.evaluate(()=>{ window.__mk('4580590204324',{ cat:'139973', ten:'Used Test Game Japan Import' });
    dp.look={ ok:true, found:true, asin:'B0TESTQ324', name:'テスト - PS4', plat_texts:[{ src:'attr', key:'platform', text:'PlayStation 4' }] };
    const r=dpRow(); r.specs.gameName='Test Game'; r.specs.platform='Nintendo Switch'; r.dpSpec={}; r.platSrc=''; csvSaveList(); dpEditRender(); });
  await p.click('#dpVerify'); await p.waitForTimeout(150);
  let t=await st();
  const warned=await p.evaluate(()=>!!$('dpQAddForce'));
  ok(warned&&t.row!==''&&t.q===1,'△ のときはまず知らせる（まだ入れない・入力はそのまま）');
  await p.click('#dpQAddForce'); await p.waitForTimeout(150);
  t=await st();
  ok(t.q===2&&t.row===''&&t.jan===''&&/✓ 出品待ちに入れました（いま 2件/.test(t.res)&&/入力を空にしました/.test(t.res),'★★★「このまま出品待ちに入れる」でも、入れたら空にする');
}

console.log('=== ④ まとめて出品：できなかった品が0件で、開いている品を出品できたら空にする ===');
{
  /* 待ちの1件目を開き直して（「直す」と同じ）まとめて出品する。 */
  await p.evaluate((id)=>dpOpenRow(id),A);
  await p.click('#dpQAll'); await p.waitForTimeout(80); await p.click('#dpQGo');
  await p.waitForFunction(()=>!dpQ.busy&&window.__add.length>=2,null,{ timeout:15000 });
  const t=await st();
  console.log('   '+t.queue.replace(/\s+/g,' ').slice(0,160));
  ok(t.row===''&&t.jan===''&&t.name==='','★★★できなかった品が0件・開いていた品を出品できた → 入力を空にする');
  ok(/出品した 2件/.test(t.queue)&&/ItemID/.test(t.queue),'★⑤ の「✓ 出品した N件・ItemID」は残す');
  const dn=await p.evaluate(()=>({ shown:$('dpDoneTitle').style.display!=='none', n:$('dpDone').querySelectorAll('[data-dpqopen],[data-id],.dpqcard,a').length, txt:$('dpDone').textContent }));
  ok(dn.shown&&/2568000001000|2568000002000/.test(dn.txt),'「出品済み（スマホで出品）」の一覧も残す');
}

console.log('=== ⑤ できなかった品があるときは空にしない ===');
{
  const B=await p.evaluate(()=>window.__mk('4580590204331'));
  await p.click('#dpVerify'); await p.waitForTimeout(100);
  const C=await p.evaluate(()=>window.__mk('4580590204348'));
  await p.click('#dpVerify'); await p.waitForTimeout(100);
  await p.evaluate(({B})=>{ window.__vng['4580590204348']=1; dpOpenRow(B); },{ B });
  await p.click('#dpQAll'); await p.waitForTimeout(80); await p.click('#dpQGo');
  await p.waitForFunction(()=>!dpQ.busy,null,{ timeout:15000 });
  const t=await st();
  ok(/できなかった 1件/.test(t.queue)&&t.row===B&&t.name==='テストの品 4580590204331','★★できなかった品が1件でもあれば、開いている品（出品できた品でも）は空にしない');
}

console.log('=== ⑥ 別の品（作りかけ）を開いているときは空にしない ===');
{
  await p.evaluate(()=>{ window.__vng={}; });
  const D=await p.evaluate(()=>window.__mk('4580590204355'));            // 作りかけ（待ちに入れない）
  await p.click('#dpQAll'); await p.waitForTimeout(80); await p.click('#dpQGo');
  await p.waitForFunction(()=>!dpQ.busy,null,{ timeout:15000 });
  const t=await st();
  ok(/出品した 1件/.test(t.queue)&&!/できなかった/.test(t.queue)&&t.row===D&&t.name==='テストの品 4580590204355','★★失敗0件でも、開いているのが別の品（作りかけ）なら空にしない');
}
await T.done();
})();
