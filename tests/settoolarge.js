/* 画面：pj-sync が設定を too_large で退けたときの知らせ（8.198・至急）
   12/8 に保存済みの設定が 8,000 字を超え、POST /settings がすべて too_large になった。画面は
   「キーが管理者用かどうかを確かめてください」と出していて、原因が分からなかった。
   ・too_large のときは「設定が上限の文字数を超えて保存できない（キーの問題ではない）」と出す
   ・ほかの断り（キーなど）は今までどおり。通信はすべて作り物。 */
const { harness }=require('./lib');
const T=harness('画面：設定が上限を超えて保存できないときの知らせ（8.198）');
const ok=T.ok;
(async()=>{
const p=await T.open();
const push=(resp)=>p.evaluate((resp)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  const real=window.__rf||(window.__rf=window.fetch);
  window.fetch=async(u,i)=>{
    const url=String(u);
    if(/\/whoami/.test(url))return new Response(JSON.stringify({ok:true,role:'admin'}),{status:200});
    if(/\/settings/.test(url)){
      if((i||{}).method==='POST')return new Response(JSON.stringify(resp),{status:resp.ok?200:400});
      return new Response(JSON.stringify({ok:true,at:'2026-12-08T00:00:00.000Z',settings:{ baseProfit:'1000' }}),{status:200});
    }
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  advSent={ baseProfit:'1000' }; advSentSrv=true;
  $('baseProfit').value='1200'; advSyncNow();
},resp);
await push({ ok:false, error:'too_large' });
await p.waitForTimeout(400);
let t=await p.evaluate(()=>$('advSyncNote').textContent);
console.log('   '+t);
ok(/上限の文字数を超えていて、保存できません/.test(t)&&/キーの問題ではありません/.test(t)&&!/管理者用かどうか/.test(t),'★★★too_large：設定が上限を超えて保存できないと分かる文');
await push({ ok:false, error:'forbidden' });
await p.waitForTimeout(400);
t=await p.evaluate(()=>$('advSyncNote').textContent);
ok(/管理者用かどうか/.test(t),'ほかの断りは今までどおり（キーを確かめる）');
await T.done();
})();
