/* 画面：無料のチャンネル（毎日10点）（8.132・段A・カジの依頼）

   ・⚙「会員」→「配信」に、無料のチャンネルの欄（入／切・チャンネルID・見せる数・外す割合・出さない日数・案内の文）
   ・「今日の10点を見る」（GET /sub/free）・「いま出す（試し）」（POST /sub/free/run）
   ・欄は⚙の控えと pj-sync に渡す一覧の両方に入れる。ぜんぶ「固定の設定」
   ・決まりは shared/subfree.js（画面も同じものを読む） */
const { harness } = require('./lib');
const T = harness('画面：無料のチャンネル（毎日10点）（8.132）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__post=[]; window.__sent=[];
  window.__peek={ ok:true, day:'2026-12-01', on:false, ch:'600', at:'8:30', base:9, opt:{ n:10, leftMin:2 }, cand:42, few:5, no_profit:2, total:40,
    top:8, low:8, band:24, recent:6, from:850, to:2400, done_day:'',
    head:'**今日の商品**（無料でご覧いただける2点・12/1）\n会員用の商品の一部を…\nhttps://example.com/pages/omakase-search',
    rows:[ { jan:'4902370551001', name:'ゲーム001', price:3000, profit:1200, left:2 },
           { jan:'4902370551002', name:'ゲーム002', price:3200, profit:980, left:1 } ] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url)){ if(body)window.__sent.push(body); return res({ ok:true, at:'', settings:{} }); }
    if(/\/sub\/free\/run/.test(url)){ window.__post.push({ u:'run', body }); return res(window.__runRes||{ ok:true, n:2, posted:1, edited:0 }); }
    if(/\/sub\/free$/.test(url))return res(window.__peek);
    return real(u,i);
  };
  switchTab('G'); syncRole='admin'; roleApply();
  window.__confirm=0; window.confirm=()=>{ window.__confirm++; return true; };
  [].forEach.call(document.querySelectorAll('#tabCfg details:not(.exp)'),(d)=>{ if(!d.open){ d.setAttribute('data-cfgauto','1'); d.open=true; } });
});
await p.waitForTimeout(150);

console.log('=== ① ⚙の欄 ===');
{
  const t=await p.evaluate(()=>({ on:$('subFreeOn').checked, ch:$('subFreeCh').value, n:$('subFreeN').value, gap:$('subFreeGapDays').value,
    top:$('subFreeTopPct').value, low:$('subFreeLowPct').value, note:$('subFreeNote').value, lm:$('subFreeLeftMin').value,
    lmA:$('subFreeLeftMin').closest('[data-cfgu]').__a, lmG:$('subFreeLeftMin').closest('details[data-cfgg]').getAttribute('data-cfgg'),
    grp:$('subFreeOn').closest('details[data-cfgg]').getAttribute('data-cfgg'),
    text:$('subFreeOn').closest('details[data-cfgg]').textContent,
    a:['subFreeOn','subFreeCh','subFreeN','subFreeTopPct','subFreeNote','subFreePeekBtn','subFreeRunBtn'].map((id)=>$(id).closest('[data-cfgu]').__a).join(),
    lib:typeof PJ_SUBFREE==='object'&&PJ_SUBFREE.DEF.n===10 }));
  ok(t.on===false&&t.ch===''&&t.n==='10'&&t.gap==='2'&&t.top==='20'&&t.low==='20'&&t.note==='','★★★既定は 切・10点・上位20%・下位20%・2日出さない');
  ok(t.lm==='2'&&t.lmA===false&&t.lmG==='memsend','★★★8.134「残りがこの数以上の品だけ見せる」（既定2・固定の設定）');
  ok(t.grp==='memsend'&&/毎日10点だけ/.test(t.text)&&/買えません/.test(t.text)&&/毎朝の配信の30分前/.test(t.text)&&/JAN・購入リンクを出しません/.test(t.text),
     '★★⚙「会員」→「配信」に、何をするかの説明');
  ok(t.a==='false,false,false,false,false,false,false','★ぜんぶ「固定の設定」');
  ok(t.lib,'★★画面も同じ決まり（shared/subfree.js）を読む');
  const src=await p.evaluate(()=>document.documentElement.outerHTML);
  ok((src.match(/'subFreeCh','subFreeN','subFreeGapDays','subFreeTopPct','subFreeLowPct','subFreeNote','subFreeLeftMin'/g)||[]).length>=2
     &&/'monBtnOn',[\s\S]{0,120}'subFreeOn',/.test(src),'★★⚙の控えと pj-sync に渡す一覧の両方に入れる');
}

console.log('=== ② 今日の10点を見る ===');
{
  await p.click('#subFreePeekBtn'); await p.waitForTimeout(250);
  const t=await p.evaluate(()=>({ box:$('subFreeBox').textContent.replace(/\s+/g,' '), msg:$('subFreeMsg').textContent }));
  console.log('   '+t.box.slice(0,240));
  ok(/2026-12-01 の2点/.test(t.box)&&/自動の入れ替え：切/.test(t.box)&&/毎朝 8:30・毎朝の配信 9時の30分前/.test(t.box),'★★★日付・入／切・入れ替えの時刻');
  ok(/残りが 2点未満で外した 5件/.test(t.box),'★★8.134 残りが少なくて外した数');
  ok(/候補 42件/.test(t.box)&&/上位 8件・下位 8件を外して 24件/.test(t.box)&&/前に出したので外した 6件/.test(t.box),'★★選び方の数（候補・外した数・残り）');
  ok(/ゲーム001 販売 ¥3,000 利益 ¥1,200 残り 2/.test(t.box),'★★品ごとに販売価格・利益・残り');
  ok(/今日の商品/.test(t.box)&&/omakase-search/.test(t.box),'★案内の文の見本');
  ok(/まだ出していません/.test(t.msg),'★「見る」は出さない');
}

console.log('=== ③ いま出す（試し）===');
{
  await p.click('#subFreeRunBtn'); await p.waitForTimeout(350);
  let t=await p.evaluate(()=>({ post:window.__post, msg:$('subFreeMsg').textContent, cf:window.__confirm }));
  ok(t.post.length===1&&t.post[0].u==='run','★★★「いま出す（試し）」で POST /sub/free/run');
  ok(t.cf===0,'★確認の画面は出さない');
  await p.evaluate(()=>{ window.__runRes={ error:'no_channel', detail:'⚙に「無料のチャンネルID」を入れてください' }; });
  await p.click('#subFreeRunBtn'); await p.waitForTimeout(250);
  t=await p.evaluate(()=>$('subFreeMsg').textContent);
  ok(/⚠[\s\S]*無料のチャンネルID/.test(t),'★出せなかった理由を出す');
}

console.log('=== ④ 作業者用のキーでは使えない ===');
{
  const t=await p.evaluate(async()=>{ window.__post=[]; syncRole='staff'; roleApply();
    await subFreePeekGo(); await subFreeRunGo();
    const r={ post:window.__post.length, msg:$('subFreeMsg').textContent }; syncRole='admin'; roleApply(); return r; });
  ok(t.post===0&&/管理者用のキーが必要/.test(t.msg),'★★作業者用のキーでは、見るのも出すのも送らない');
}
await T.done();
})();
