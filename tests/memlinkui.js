/* テーマの部品：会員の申し込みを本人の Discord とつなぐ（shopify/snippets/member-link.liquid・8.166）

   部品の中のスクリプトを、偽の商品ページで動かして確かめる（Liquid の出し分けは memlink.mjs で見る）。
   ・URL の ?pj=<合言葉> を読み、カートの attributes（pj_link）に入れ、商品のフォームに隠しの欄（properties[_pj_link]）を足す
   ・ページを開き直しても（URL に pj が無くても）、覚えた合言葉を使う
   ・合言葉の形でない値は捨てる（何もしない）
   ・フォームをテーマが描き直しても、押す前に足し直す */
const fs = require('fs');
const path = require('path');
const { harness } = require('./lib');
const T = harness('テーマの部品：会員の申し込みを本人の Discord とつなぐ（8.166）');
const ok = T.ok;
(async()=>{
const p=await T.open();
const sn=fs.readFileSync(path.join(__dirname,'..','shopify','snippets','member-link.liquid'),'utf8');
const js=(/<script>([\s\S]*?)<\/script>/.exec(sn)||[])[1]||'';
ok(/pj-member-link:start/.test(js)&&js.length>300,'（部品のスクリプトを取り出せた）');
const TOK='ML-ABCD-EFGH-JKLM-NPQR';
const run=async(search,clear)=>p.evaluate(async({ js, search, clear })=>{
  if(clear){ try{ localStorage.removeItem('pj_link'); }catch(e){} }
  history.replaceState(null,'',location.pathname+search);
  const box=document.createElement('div'); box.id='pjbox';
  box.innerHTML='<form action="/cart/add" id="f1"><button type="submit">カートに入れる</button></form><form action="/search" id="f2"></form>';
  const old=document.getElementById('pjbox'); if(old)old.remove();
  document.body.appendChild(box);
  const calls=[]; const f0=window.fetch;
  window.fetch=(u,i)=>{ if(/cart\/update\.js/.test(String(u))){ calls.push({ u:String(u), b:JSON.parse((i||{}).body||'{}'), m:(i||{}).method }); return Promise.resolve(new Response('{}')); } return f0(u,i); };
  window.Shopify={ routes:{ root:'/' } };
  try{ (0,eval)(js); }catch(e){ calls.push({ err:String(e) }); }
  await new Promise((r)=>setTimeout(r,50));
  const val=(id)=>{ const el=document.querySelector('#'+id+' input[name="properties[_pj_link]"]'); return el?el.value:null; };
  const out={ calls, f1:val('f1'), f2:val('f2'), n:document.querySelectorAll('#f1 input[name="properties[_pj_link]"]').length, ls:localStorage.getItem('pj_link') };
  /* テーマがフォームを描き直した（隠しの欄が消えた）あと、押す前に足し直すか。 */
  document.getElementById('f1').innerHTML='<button type="submit" id="b1">カートに入れる</button>';
  document.getElementById('b1').addEventListener('click',(e)=>e.preventDefault());
  document.getElementById('b1').click();
  out.again=val('f1');
  window.fetch=f0;
  return out;
},{ js, search, clear });

{
  const r=await run('?country=JP&pj='+TOK.toLowerCase(),true);
  console.log('   '+JSON.stringify(r));
  ok(r.calls.length===1&&r.calls[0].m==='POST'&&r.calls[0].b.attributes.pj_link===TOK,'★★★URL の合言葉を、カートの attributes（pj_link）に入れる（大文字にそろえる）');
  ok(r.f1===TOK&&r.n===1&&r.f2===null,'★★★商品のフォーム（/cart/add）だけに、隠しの欄 properties[_pj_link] を1つ足す');
  ok(r.again===TOK,'★★テーマがフォームを描き直しても、押す前に足し直す');
  ok(JSON.parse(r.ls).t===TOK,'★ブラウザに覚える（ログインなどで開き直したとき用）');
}
{
  const r=await run('?country=JP',false);
  ok(r.calls.length===1&&r.calls[0].b.attributes.pj_link===TOK&&r.f1===TOK,'★★★URL に pj が無くても、覚えた合言葉を使う（開き直したとき）');
}
{
  const r=await run('?pj=%3Cscript%3Ealert(1)%3C/script%3E',true);
  ok(r.calls.length===0&&r.f1===null&&r.ls===null,'★★★合言葉の形でない値は捨てる（何もしない）');
  const r2=await run('',true);
  ok(r2.calls.length===0&&r2.f1===null,'★★合言葉が無ければ何もしない（ふつうの申し込みは今までどおり）');
}
{
  await p.evaluate(()=>localStorage.setItem('pj_link',JSON.stringify({ t:'ML-ABCD-EFGH-JKLM-NPQR', at:Date.now()-8*86400000 })));
  const r=await run('',false);
  ok(r.calls.length===0&&r.ls===null,'★7日より前に覚えた合言葉は使わない（消す）');
}
await T.done();
})();
