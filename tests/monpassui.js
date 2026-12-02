/* 画面：X の DM で申し込んだ人を合言葉でモニターにする（8.150）

   ・⚙「合言葉でモニターを始める」（既定 切）・招待リンク・期限（既定7日）。⚙の控えと pj-sync に渡す一覧の両方
   ・「DM用の合言葉を作る」（POST /mon/pass）→ DM に貼る文を出し、コピーできる（合言葉はこの1回だけ）
   ・「合言葉の一覧を見る」（GET /mon/pass）→ 下4桁だけ */
const { harness } = require('./lib');
const T = harness('画面：X の DM の合言葉でモニター（8.150）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__post=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  const iso=(ms)=>new Date(ms).toISOString(), now=Date.now();
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/mon\/pass/.test(url)&&String(o.method||'GET')==='POST'){ window.__post.push(body);
      return res({ ok:true, code:'GF3MCM', last4:'3MCM', exp_at:iso(now+7*86400000), why:'',
        text:'お申し込みありがとうございます。\n① https://discord.gg/AbC123\n合言葉：GF3MCM\n（12/10 まで・1回だけ使えます）' }); }
    if(/\/mon\/pass/.test(url))return res({ ok:true, why:'', n:2, rows:[
      { id:2, last4:'3MCM', made_at:iso(now), exp_at:iso(now+7*86400000), note:'X:@taro', state:'open', used_at:'', used_dc4:'' },
      { id:1, last4:'K7QX', made_at:iso(now-86400000), exp_at:iso(now+6*86400000), note:'', state:'used', used_at:iso(now-3600000), used_dc4:'…4321' } ] });
    return real(u,i);
  };
  window.__copied='';
  try{ Object.defineProperty(navigator,'clipboard',{ configurable:true, value:{ writeText:(t)=>{ window.__copied=t; return Promise.resolve(); } } }); }catch(e){}
  switchTab('G'); syncRole='admin'; roleApply();
});
await p.waitForTimeout(100);

console.log('=== ① ⚙ ===');
{
  const t=await p.evaluate(()=>({ on:$('monPassOn').checked, days:$('monPassDays').value, inv:$('monPassInvite').value,
    chk:ADV_SUBCHK.indexOf('monPassOn')>=0, vals:(document.documentElement.outerHTML.match(/'monPassInvite','monPassDays',/g)||[]).length,
    a:['monPassOn','monPassInvite','monPassDays'].map((id)=>$(id).closest('[data-cfgu]').__a).join(),
    how:$('monPassHow').textContent }));
  ok(t.on===false&&t.days==='7'&&t.inv==='','★★★既定：切・期限7日・招待リンクは空');
  ok(t.chk&&t.vals>=2&&t.a==='false,false,false','★★★⚙の控えと pj-sync に渡す一覧の両方・固定の設定');
  ok(/1回だけ/.test(t.how)&&/30分に5回/.test(t.how)&&/普通の招待リンク/.test(t.how)&&/下4桁/.test(t.how)&&/ボタンのメッセージを出す/.test(t.how),'★★説明（1回だけ・総当たり・普通の招待リンクの人はならない・合言葉は残さない・ボタンを出し直す）');
}

console.log('=== ② 合言葉を作る・コピー ===');
{
  await p.evaluate(()=>{ $('monPassMemo').value='X:@taro'; });
  await p.evaluate(()=>monPassMakeGo());
  await p.waitForTimeout(200);
  const t=await p.evaluate(()=>({ post:window.__post[0], txt:$('monPassText').value, shown:$('monPassOut').style.display, note:$('monPassNote').textContent,
    memo:$('monPassMemo').value, list:$('monPassBox').textContent }));
  ok(t.post&&t.post.note==='X:@taro','★メモを送る');
  ok(/合言葉：GF3MCM/.test(t.txt)&&t.shown==='','★★★DM に貼る文を出す（合言葉はこの文の中だけ）');
  ok(/…3MCM/.test(t.note)&&/閉じると、もう出せません/.test(t.note)&&t.memo==='','★★作った合言葉は下4桁で知らせる・あとからは出せないと書く');
  ok(/…3MCM/.test(t.list)&&/未使用/.test(t.list)&&/使用済み/.test(t.list)&&/…4321/.test(t.list)&&!/GF3MCM/.test(t.list),'★★★一覧は下4桁だけ（使った人も下4桁）');
  await p.evaluate(()=>monPassCopyGo());
  await p.waitForTimeout(100);
  const c=await p.evaluate(()=>({ c:window.__copied, note:$('monPassNote').textContent }));
  ok(/合言葉：GF3MCM/.test(c.c)&&/コピーしました/.test(c.note),'★★★文をコピーできる（X の DM に貼る）');
}
await T.done();
})();
