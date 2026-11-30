/* 画面：モニターを Discord のボタンで始める（8.125・段2）

   ・⚙「会員」→「会員とロール」に「モニター（Discord のボタンで始める）」の欄（ぜんぶ固定の設定）
   ・**申し込みページの URL が入っていないあいだは、入にできない**（入にしようとしたら切に戻して理由を出す）
   ・「ボタンのメッセージを出す」（POST /mon/post）・「モニターの一覧を見る」（GET /mon）
   ・一覧の行に「いま終わらせる」（POST /mon/end）・「やり直しを許す」（POST /mon/retry）。確認の画面は出さない
   ・設定は⚙の控えと pj-sync に渡す一覧の両方に入れる */
const { harness } = require('./lib');
const T = harness('画面：モニターを Discord のボタンで始める（8.125）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__post=[]; window.__sent=[];
  const now=Date.now(), iso=(ms)=>new Date(ms).toISOString();
  window.__mon={ ok:true, on:false, why:'⚙で「モニターを始める」を切にしています', want:false, url:false, key:true,
    hours:72, code_days:3, min_age:7, warn_h:12, msg:{ ch:'', id:'', at:'' }, n:4,
    rows:[
      { dc:'100000000000000001', dc_name:'モニターA', state:'active', from_at:iso(now-3600000), end_at:iso(now+71*3600000), ended_at:'',
        left_h:71, code:'MON-ABCD-EFGH', code_to:iso(now+71*3600000+3*86400000), code_err:'', warn_at:'', end_note_at:'', dm_ok:null,
        used:false, used_cust4:'', err:'', n:1 },
      { dc:'100000000000000002', dc_name:'', state:'ended', from_at:iso(now-80*3600000), end_at:iso(now-8*3600000), ended_at:iso(now-8*3600000),
        left_h:0, code:'MON-JKLM-NPQR', code_to:iso(now+2*86400000), code_err:'', warn_at:'x', end_note_at:'x', dm_ok:0,
        used:false, used_cust4:'', err:'', n:2 },
      { dc:'100000000000000003', dc_name:'モニターC', state:'joined', from_at:iso(now-50*3600000), end_at:iso(now+22*3600000), ended_at:iso(now-3600000),
        left_h:0, code:'MON-STUV-WXYZ', code_to:iso(now+5*86400000), code_err:'', warn_at:'', end_note_at:'', dm_ok:1,
        used:true, used_cust4:'…1234', err:'', n:1 },
      { dc:'100000000000000004', dc_name:'モニターD', state:'active', from_at:iso(now-60000), end_at:iso(now+72*3600000), ended_at:'',
        left_h:72, code:'', code_to:'', code_err:'⚙にライトのバリアントの番号がありません', warn_at:'', end_note_at:'', dm_ok:null,
        used:false, used_cust4:'', err:'', n:1 } ] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url)){ if(body)window.__sent.push(body); return res({ ok:true, at:'', settings:{} }); }
    if(/\/mon\/post/.test(url)){ window.__post.push({ u:'post', body:body }); return res(window.__postRes||{ ok:true, edited:false, ch:'555', why:'' }); }
    if(/\/mon\/end/.test(url)){ window.__post.push({ u:'end', body:body }); return res(window.__endRes||{ ok:true, dm:true }); }
    if(/\/mon\/retry/.test(url)){ window.__post.push({ u:'retry', body:body }); return res({ ok:true }); }
    if(/\/mon$/.test(url))return res(window.__mon);
    return real(u,i);
  };
  switchTab('G'); syncRole='admin'; roleApply();
  window.__confirm=0; window.confirm=()=>{ window.__confirm++; return true; };
  [].forEach.call(document.querySelectorAll('#tabCfg details:not(.exp)'),(d)=>{ if(!d.open){ d.setAttribute('data-cfgauto','1'); d.open=true; } });
});
await p.waitForTimeout(150);

console.log('=== ① ⚙の欄 ===');
{
  const t=await p.evaluate(()=>{ const g=$('monBtnOn').closest('details[data-cfgg]');
    return { on:$('monBtnOn').checked, url:$('monBtnUrl').value, ch:$('monBtnCh').value, h:$('monBtnHours').value, cd:$('monBtnCodeDays').value,
      age:$('monBtnMinAge').value, warn:$('monBtnWarnH').value, grp:g.getAttribute('data-cfgg'), band:$('cfgBoxMem').contains($('monBtnOn')),
      a:['monBtnOn','monBtnUrl','monBtnCh','monBtnHours','monBtnMinAge','monBtnPost','monBtnListBtn'].map((id)=>$(id).closest('[data-cfgu]').__a).join(),
      text:g.textContent }; });
  ok(t.on===false,'★★★「モニターを始める」は、はじめは切');
  ok(t.h==='72'&&t.cd==='3'&&t.age==='7'&&t.warn==='24'&&t.url===''&&t.ch==='','★★★既定は 72時間・終了＋3日・7日未満は断る・24時間前（前日）に知らせる（8.133）');
  ok(t.grp==='mem'&&t.band,'★⚙「会員」→「会員とロール」に入れる');
  ok(t.a==='false,false,false,false,false,false,false','★★ぜんぶ「固定の設定」（ふだん使うには出さない）');
  ok(/1人1回/.test(t.text)&&/半額コード/.test(t.text)&&/自動でつなぎます/.test(t.text)&&/いま終わらせる/.test(t.text)&&/やり直しを許す/.test(t.text),
     '★説明に、1人1回・半額コード・自動のつなぎ・試し方');
  const src=await p.evaluate(()=>document.documentElement.outerHTML);
  ok((src.match(/'monBtnUrl','monBtnCh','monBtnHours','monBtnCodeDays','monBtnMinAge','monBtnWarnH'/g)||[]).length>=2
     &&/'memKeepName',[\s\S]{0,120}'monBtnOn',/.test(src),'★★⚙を控える一覧と pj-sync に渡す一覧の両方に入れる');
  /* 8.134（カジの依頼）始めたときの DM に入れる全件のチャンネルID。 */
  const a=await p.evaluate(()=>({ v:$('monAllCh').value, a:$('monAllCh').closest('[data-cfgu]').__a, g:$('monAllCh').closest('details[data-cfgg]').getAttribute('data-cfgg'),
    note:$('monAllCh').closest('.row').nextElementSibling.textContent }));
  ok(a.v===''&&a.a===false&&a.g==='mem'&&/全件のチャンネルのリンク/.test(a.note)&&/終わりの日時/.test(a.note)&&/購入には有料プランが要る/.test(a.note)&&/運営のチャンネルに送る文/.test(a.note),
     '★★★8.134「全件のチャンネルID」（始めたときの DM にリンクを入れる・何を送るかの説明）');
  ok((src.match(/'monBtnWarnH','monAllCh',/g)||[]).length>=2,'★★⚙を控える一覧と pj-sync に渡す一覧の両方に入れる');
}

/* 8.133（段B）ロールで始める。 */
{
  const t=await p.evaluate(()=>({ on:$('monRoleOn').checked, a:$('monRoleOn').closest('[data-cfgu]').__a,
    text:$('monRoleOn').closest('details[data-cfgg]').textContent, src:document.documentElement.outerHTML }));
  ok(t.on===false&&t.a===false,'★★「モニターのロールを付けたら始める」の欄（既定 切・固定の設定）');
  ok(/3日・1人1回・2回目のロールはすぐ外して知らせる/.test(t.text)&&/監査ログを表示/.test(t.text)&&/終わる前日/.test(t.text)&&/半額コード/.test(t.text),
     '★★説明：3日・1人1回・監査ログの権限・前日の知らせと半額コード');
  ok(/'subFreeOn',[\s\S]{0,120}'monRoleOn'[,\]]/.test(t.src),'★⚙を控える一覧と pj-sync に渡す一覧に入れる');
}
console.log('=== ② 申し込みページの URL が無いあいだは、入にできない ===');
{
  await p.click('#monBtnOn'); await p.waitForTimeout(150);
  let t=await p.evaluate(()=>({ on:$('monBtnOn').checked, note:$('monBtnOnNote').textContent }));
  console.log('   '+t.note);
  ok(t.on===false,'★★★URL が空のまま入にしようとしても、切に戻る');
  ok(/入にできません/.test(t.note)&&/申し込みページの URL/.test(t.note)&&/月額の商品を公開してから/.test(t.note),'★★★理由を出す');
  await p.fill('#monBtnUrl','http://example.com/x'); await p.dispatchEvent('#monBtnUrl','change');
  await p.click('#monBtnOn'); await p.waitForTimeout(100);
  ok(await p.evaluate(()=>$('monBtnOn').checked)===false,'★★https でない URL でも入にできない');
  await p.fill('#monBtnUrl','https://example.com/pages/omakase-search'); await p.dispatchEvent('#monBtnUrl','change');
  await p.click('#monBtnOn'); await p.waitForTimeout(150);
  t=await p.evaluate(()=>({ on:$('monBtnOn').checked, note:$('monBtnOnNote').textContent }));
  ok(t.on===true&&t.note==='','★★★URL を入れれば入にできる（理由は消える）');
  /* 入のまま URL を消したら、切に戻る。 */
  await p.fill('#monBtnUrl',''); await p.dispatchEvent('#monBtnUrl','change'); await p.waitForTimeout(150);
  t=await p.evaluate(()=>({ on:$('monBtnOn').checked, note:$('monBtnOnNote').textContent }));
  ok(t.on===false&&/入にできません/.test(t.note),'★★★入のまま URL を消したら、切に戻して理由を出す');
  /* 保存にも「切」で入る（入のまま残らない）。 */
  const cfg=await p.evaluate(()=>JSON.parse(localStorage.getItem('pj:csvcfg:v1')||'{}'));
  ok(!cfg.monBtnOn,'★★この端末の控えにも「切」で残る');
}

console.log('=== ③ ボタンのメッセージを出す ===');
{
  /* 直前に触っていた欄から離れておく（離れたときの保存で画面が少し動くので、押す前に済ませる）。 */
  await p.evaluate(()=>{ if(document.activeElement&&document.activeElement.blur)document.activeElement.blur(); });
  await p.waitForTimeout(200);
  await p.click('#monBtnPost'); await p.waitForTimeout(200);
  let t=await p.evaluate(()=>({ post:window.__post.filter((x)=>x.u==='post').length, note:$('monBtnNote').textContent, cf:window.__confirm }));
  ok(t.post===1&&/ボタンのメッセージを出しました/.test(t.note),'★★★「ボタンのメッセージを出す」で POST /mon/post');
  await p.evaluate(()=>{ window.__postRes={ ok:true, edited:true, ch:'555', why:'申し込みページの URL が⚙に入っていません（入れるまで受け付けません）' }; });
  await p.click('#monBtnPost'); await p.waitForTimeout(200);
  t=await p.evaluate(()=>({ note:$('monBtnNote').textContent }));
  console.log('   '+t.note);
  ok(/書き換えました/.test(t.note)&&/いまは押しても受け付けません：申し込みページの URL/.test(t.note),'★★2回目は「書き換えました」。受け付けない理由も一緒に出す');
  await p.evaluate(()=>{ window.__postRes={ error:'no_channel', detail:'⚙に「ボタンを出すチャンネルID」を入れてください' }; });
  await p.click('#monBtnPost'); await p.waitForTimeout(200);
  ok(/⚠[\s\S]*⚙に「ボタンを出すチャンネルID」を入れてください/.test(await p.evaluate(()=>$('monBtnNote').textContent)),'★出せなかった理由を出す');
}

console.log('=== ④ モニターの一覧 ===');
{
  await p.click('#monBtnListBtn'); await p.waitForTimeout(200);
  const t=await p.evaluate(()=>({ head:$('monBtnBox').firstElementChild.textContent,
    rows:[...$('monBtnBox').lastElementChild.children].map((x)=>x.textContent.replace(/\s+/g,' ')),
    end:[...document.querySelectorAll('[data-monb-end]')].map((b)=>b.getAttribute('data-monb-end')),
    retry:[...document.querySelectorAll('[data-monb-retry]')].map((b)=>b.getAttribute('data-monb-retry')),
    note:$('monBtnNote').textContent }));
  console.log('   '+t.head); t.rows.forEach((r)=>console.log('   '+r));
  ok(/モニター 4人/.test(t.head)&&/ボタンの受け付け：していません（⚙で「モニターを始める」を切にしています）/.test(t.head),'★★★受け付けているか・していない理由を出す');
  ok(/72時間・半額コードは終了＋3日・アカウント 7日未満は断る・知らせ 12時間前/.test(t.head)&&/公開鍵（DISCORD_PUBLIC_KEY）：あり/.test(t.head)&&/まだ出していません/.test(t.head),
     '★★設定・公開鍵の有無・ボタンのメッセージを出したか');
  ok(/モニターA/.test(t.rows[0])&&/モニター中/.test(t.rows[0])&&/あと 71時間/.test(t.rows[0])&&/MON-ABCD-EFGH/.test(t.rows[0]),'★★★モニター中の行：残り時間とコード');
  ok(/（名前なし）/.test(t.rows[1])&&/終了/.test(t.rows[1])&&/2回目/.test(t.rows[1])&&/DM：届かない/.test(t.rows[1]),'★★終わった行：DM が届かなかった印・何回目か');
  ok(/入会した/.test(t.rows[2])&&/使用済み（会員 …1234）/.test(t.rows[2])&&/DM：届いた/.test(t.rows[2]),'★★入会した行：コードを使った会員（下4桁）');
  ok(/コードなし（⚙にライトのバリアントの番号がありません）/.test(t.rows[3]),'★★コードを作れなかった行は理由を出す');
  ok(t.end.join()==='100000000000000001,100000000000000004'&&t.retry.join()==='100000000000000002,100000000000000003',
     '★★★モニター中の行に「いま終わらせる」、終わった・入会した行に「やり直しを許す」');
  ok(/氏名・メールは持っていません/.test(t.note),'★氏名・メールは持っていないと書く');
}

console.log('=== ⑤ いま終わらせる・やり直しを許す ===');
{
  await p.evaluate(()=>{ window.__post=[]; window.__confirm=0; });
  await p.click('[data-monb-end="100000000000000001"]'); await p.waitForTimeout(250);
  let t=await p.evaluate(()=>({ post:window.__post, note:$('monBtnNote').textContent, cf:window.__confirm }));
  console.log('   '+t.note);
  ok(t.post.length===1&&t.post[0].u==='end'&&t.post[0].body.dc==='100000000000000001','★★★「いま終わらせる」で POST /mon/end（その人だけ）');
  ok(/終わらせました/.test(t.note)&&/ロールを外しました/.test(t.note)&&/終了の DM：届いた/.test(t.note),'★★★結果に、ロールを外したこと・DM が届いたか');
  await p.evaluate(()=>{ window.__endRes={ ok:true, dm:false }; });
  await p.click('[data-monb-end="100000000000000004"]'); await p.waitForTimeout(250);
  ok(/終了の DM：届かない/.test(await p.evaluate(()=>$('monBtnNote').textContent)),'★★DM が届かなかったときはそう出す');
  await p.evaluate(()=>{ window.__endRes={ error:'role', detail:'権限がありません' }; });
  await p.click('[data-monb-end="100000000000000001"]'); await p.waitForTimeout(250);
  ok(/⚠[\s\S]*権限がありません/.test(await p.evaluate(()=>$('monBtnNote').textContent)),'★できなかった理由を出す');
  await p.evaluate(()=>{ window.__post=[]; });
  await p.click('[data-monb-retry="100000000000000002"]'); await p.waitForTimeout(250);
  t=await p.evaluate(()=>({ post:window.__post, note:$('monBtnNote').textContent, cf:window.__confirm, box:!!$('monBtnBox').textContent }));
  ok(t.post.length===1&&t.post[0].u==='retry'&&t.post[0].body.dc==='100000000000000002','★★★「やり直しを許す」で POST /mon/retry');
  ok(/やり直しを許しました/.test(t.note)&&/もう一度始まります/.test(t.note)&&t.box,'★★結果を出し、一覧を出し直す');
  ok(t.cf===0,'★確認の画面は出さない');
}

console.log('=== ⑥ 作業者用のキーでは使えない ===');
{
  const t=await p.evaluate(async()=>{ window.__post=[]; syncRole='staff'; roleApply();
    await monBtnListGo(); await monBtnPostGo(); await monBtnDo('end','100000000000000001');
    const r={ post:window.__post.length, note:$('monBtnNote').textContent }; syncRole='admin'; roleApply(); return r; });
  ok(t.post===0&&/管理者用のキーが必要/.test(t.note),'★★★作業者用のキーでは、一覧も操作も pj-sync に送らない');
}
await T.done();
})();
