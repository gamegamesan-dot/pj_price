/* 画面：MW の⚙のチェック欄・無在庫 API 出品の件数と間隔を変えたら、pj-sync にも送る（8.240・カジの報告・12/18）

   v481 まで：⚙ の #mwApiOn・#mwApiMax・#mwApiGap（と MW のほかのチェック欄 ADV_AMZCHK）は、変えても端末に保存するだけで
   advPush() を手で呼ぶまで pj-sync に届かなかった（サーバー側は「まだ届いていません」）。
   ・ほかの ⚙ と同じように、変えたら自動で POST /settings に送る
   **pj-sync には送らない**（通信は作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：MW の⚙を変えたら pj-sync にも送る（8.240）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__posts=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url)&&String(o.method||'GET').toUpperCase()==='POST'){
      const b=JSON.parse(String(o.body||'{}')); window.__posts.push(b);
      return res({ ok:true, stored:true, at:b.at, settings:b.settings });
    }
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    return res({ ok:true });
  };
  syncRole='admin'; advSent=null;
});
const sent=async(fn)=>{
  await p.evaluate(()=>{ window.__posts=[]; });
  await p.evaluate(fn);
  await p.waitForTimeout(1500);
  return await p.evaluate(()=>window.__posts.map((b)=>b.settings||{}));
};
const toggle=(id)=>new Function('var el=$("'+id+'"); el.checked=!el.checked; el.dispatchEvent(new Event("change",{bubbles:true}));');
const typeIn=(id,v)=>new Function('var el=$("'+id+'"); el.value="'+v+'"; el.dispatchEvent(new Event("input",{bubbles:true})); el.dispatchEvent(new Event("change",{bubbles:true}));');

let s=await sent(toggle('mwApiOn'));
const on=await p.evaluate(()=>$('mwApiOn').checked);
ok(s.length>=1&&s.some((x)=>x.mwApiOn===on),'★★★「無在庫は API で出品する」（mwApiOn）を変えたら pj-sync に送る');
s=await sent(typeIn('mwApiMax','9'));
ok(s.length>=1&&s.some((x)=>String(x.mwApiMax)==='9'),'★★★1回に出す件数（mwApiMax）を変えたら pj-sync に送る');
s=await sent(typeIn('mwApiGap','5'));
ok(s.length>=1&&s.some((x)=>String(x.mwApiGap)==='5'),'★★★1件ごとの間隔（mwApiGap）を変えたら pj-sync に送る');
s=await sent(toggle('mwApiOn'));
ok(s.some((x)=>x.mwApiOn===!on),'もう一度切り替えても送る');
/* MW のほかのチェック欄（同じ不具合だった） */
for(const id of ['mwZeroOnImport','mwNoGate']){
  const has=await p.evaluate((id)=>!!$(id),id);
  if(!has){ ok(true,'（'+id+' は画面に無い）'); continue; }
  s=await sent(toggle(id));
  const v=await p.evaluate((id)=>$(id).checked,id);
  ok(s.some((x)=>x[id]===v),'★MW のチェック欄 '+id+' も変えたら pj-sync に送る');
}
/* 送ったものだけ（同じ値をもう一度は送らない） */
s=await sent(()=>{ var el=$('mwApiMax'); el.dispatchEvent(new Event('change',{bubbles:true})); });
ok(!s.some((x)=>Object.prototype.hasOwnProperty.call(x,'mwApiMax')),'変えていない値はもう一度送らない');
/* 作業者の端末からは送らない（⚙は管理者だけ） */
await p.evaluate(()=>{ syncRole='staff'; });
s=await sent(toggle('mwApiOn'));
ok(!s.some((x)=>Object.prototype.hasOwnProperty.call(x,'mwApiOn')),'作業者のキーでは送らない（ほかの⚙と同じ）');
await T.done();
})();
