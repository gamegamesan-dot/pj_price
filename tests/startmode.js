/* 画面：⚙「出品時の開始価格」（csvStartMode）をどの端末でも同じ値に（8.196・カジの依頼）

   今までは端末ごとの保存だけで、PC とスマホで食い違っていた。
   ・pj-sync に送る設定（ADV）に入れ、どの端末で開いても pj-sync の値を使う
   ・既定は仕入値基準（cost）。pj-sync に値が無ければ cost を入れて送る（管理者の端末だけ）
   通信はすべて作り物。 */
const { harness }=require('./lib');
const T=harness('画面：出品時の開始価格をどの端末でも同じ値に（8.196）');
const ok=T.ok;
(async()=>{
const p=await T.open();
const setup=(role,d1,localAt,local)=>p.evaluate(({role,d1,localAt,local})=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__posted=[];
  const real=window.__realFetch||(window.__realFetch=window.fetch);
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return new Response(JSON.stringify({ok:true,role}),{status:200});
    if(/\/settings/.test(url)){
      if((i||{}).method==='POST'){ window.__posted.push(JSON.parse(i.body)); return new Response(JSON.stringify({ok:true,stored:true,at:JSON.parse(i.body).at,settings:JSON.parse(i.body).settings}),{status:200}); }
      return new Response(JSON.stringify({ ok:true, at:'2026-12-08T00:00:00.000Z', settings:d1 }),{status:200});
    }
    return real(u,i);
  };
  syncRole=role; roleApply();
  advSent=null; advAt=localAt||'';
  $('csvStartMode').value=local;
},{role,d1,localAt,local});

console.log('=== ① 既定と、pj-sync に送る設定 ===');
{
  const t=await p.evaluate(()=>({ def:$('csvStartMode').value, fn:csvStartMode(), inAdv:advCsvCfg().indexOf('csvStartMode')>=0,
    first:$('csvStartMode').options[0].value }));
  ok(t.def==='cost'&&t.fn==='cost'&&t.first==='cost','★★既定は仕入値基準（cost）');
  ok(t.inAdv,'★★★pj-sync に送る設定（ADV）に入っている');
}

console.log('=== ② ほかの端末で変えた値（pj-sync の値）を使う ===');
{
  await setup('admin',{ csvStartMode:'amz', baseProfit:'1000' },'2026-12-01T00:00:00.000Z','cost');
  await p.evaluate(()=>advPull());
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>({ v:$('csvStartMode').value, fn:csvStartMode(), posted:window.__posted.length }));
  ok(t.v==='amz'&&t.fn==='amz'&&t.posted===0,'★★★この端末が cost でも、pj-sync が amz なら amz（送り返さない）');
  await setup('staff',{ csvStartMode:'cost' },'2026-12-09T00:00:00.000Z','amz');
  await p.evaluate(()=>advPull());
  await p.waitForTimeout(300);
  const s=await p.evaluate(()=>({ v:$('csvStartMode').value, posted:window.__posted.length }));
  ok(s.v==='cost'&&s.posted===0,'作業者の端末も pj-sync の値を使う（送らない）');
}

console.log('=== ③ pj-sync に値が無ければ cost を入れて送る ===');
{
  await setup('admin',{ baseProfit:'1000' },'2026-12-01T00:00:00.000Z','amz');
  await p.evaluate(()=>advPull());
  await p.waitForTimeout(1500);
  const t=await p.evaluate(()=>({ v:$('csvStartMode').value, posted:window.__posted.map((x)=>x.settings), at:advAt }));
  console.log('   '+JSON.stringify(t));
  ok(t.v==='cost','★★pj-sync に値が無ければ、この端末も cost にする');
  ok(t.posted.length===1&&JSON.stringify(t.posted[0])==='{"csvStartMode":"cost"}','★★★cost だけを pj-sync に送る（ほかの項目・端末の時刻は変えない）');
  await setup('staff',{ baseProfit:'1000' },'2026-12-01T00:00:00.000Z','amz');
  await p.evaluate(()=>advPull());
  await p.waitForTimeout(1500);
  const s=await p.evaluate(()=>({ posted:window.__posted.length }));
  ok(s.posted===0,'作業者の端末からは送らない');
}

console.log('=== ④ 開始価格の計算 ===');
{
  const t=await p.evaluate(()=>{
    const r={ id:'x', price:50, floor:40, dropship:false, looseOnly:false, asin:'B0TEST0001' };
    $('csvStartMode').value='cost';
    return { cost:csvStartPrice(r) };
  });
  ok(t.cost===50,'仕入値基準なら推奨売値（仕入れ値から決めた値）で出す');
}
await T.done();
})();
