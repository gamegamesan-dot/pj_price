/* 画面：⚙「スマホから eBay に直接出品」が pj-sync に届かない不具合（8.177・v426 の不具合）

   起きたこと：iPhone で⚙を入にし、「スマホで出品」の欄も出ているのに、「引く」で
   「⚙『スマホから eBay に直接出品』が切です」と出た。
   原因：pj-sync は「保存時刻が新しいほう」を残す。pj-sync 側の保存時刻のほうが新しいと（ほかの端末・時計のずれ）、
   iPhone の送った⚙は退けられ（stored:false）、画面は pj-sync の値を採り直すが、pj-sync に ebayDirectOn が
   **無い**ので画面のチェックはそのまま＝画面は入・pj-sync は切のまま食い違っていた。
   直したこと：
   ・人がいま変えた項目は user:true で送り、pj-sync は保存時刻に関係なく受ける（保存ボタンは要らない）
   ・送ったあと、返ってきた設定に入っているかを確かめ、入っていなければ赤で出す
   ・「スマホで出品」の欄に pj-sync 側の値を出す
   ・「引く」で切と返ったら、エラー文に「サーバー側の設定値」と「画面の⚙」を出し、画面が入なら1項目だけ送り直して1回引き直す
   ここでは pj-sync を作り物にして、前の動き（保存時刻で退ける）をそのまま真似る。**出品（Add）はしない**。 */
const { harness } = require('./lib');
const T = harness('画面：⚙「スマホから eBay に直接出品」が pj-sync に届かない不具合（8.177）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  /* 作り物の pj-sync：保存時刻が新しいほうを残す（user:true だけは受ける）。 */
  window.__srv={ at:'2099-01-01T00:00:00.000Z', settings:{ subOn:true } };
  window.__posts=[]; window.__look=[]; window.__add=0; window.__fail=false;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    const S=window.__srv;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings$/.test(url)&&String(o.method||'GET')==='POST'){
      window.__posts.push(body);
      if(window.__fail)return res({ ok:true, stored:true, at:S.at, settings:Object.assign({},S.settings) });   // 入らなかった返事
      if(S.at>body.at&&body.user!==true)return res({ ok:true, stored:false, at:S.at, settings:Object.assign({},S.settings) });
      Object.keys(body.settings).forEach((k)=>{ if(body.settings[k]===null)delete S.settings[k]; else S.settings[k]=body.settings[k]; });
      if(!(S.at>body.at))S.at=body.at;
      return res({ ok:true, stored:true, at:S.at, settings:Object.assign({},S.settings), user:!!body.user });
    }
    if(/\/settings$/.test(url))return res({ ok:true, at:S.at, settings:Object.assign({},S.settings) });
    if(/\/direct\/look/.test(url)){
      window.__look.push(url);
      const v=S.settings.ebayDirectOn;
      if(v!==true)return res({ ok:false, error:'off', server:{ ebayDirectOn:v===undefined?'none':'off', at:S.at },
        detail:'pj-sync 側の⚙「スマホから eBay に直接出品」が切です' });
      return res({ ok:true, jan:'4589889290918', found:true, asin:'B0LOOK0001', name:'引けた品', gram:120, low:{ new:{ low:4980, n:2 }, used:null } });
    }
    if(/\/direct\/add|\/direct\/verify/.test(url)){ window.__add++; return res({ ok:false, error:'test' }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('D'); syncRole='admin'; roleApply();
});
await p.waitForTimeout(150);

console.log('=== ① 前の動きの再現：pj-sync の保存時刻が新しい・ebayDirectOn は無い ===');
{
  /* 開いたときの突き合わせ（advPull）は今までどおり時刻で比べる（user なし）→ 退けられる。 */
  await p.evaluate(()=>{ advAt=new Date().toISOString(); advSent=null; advSentSrv=false; advUser=false; advPush(); });
  await p.waitForTimeout(200);
  const t=await p.evaluate(()=>({ last:window.__posts[window.__posts.length-1], srv:window.__srv.settings.ebayDirectOn }));
  ok(t.srv===undefined,'開いたときの送り（user なし）は、pj-sync の保存時刻が新しければ今までどおり退けられる');
}

console.log('=== ② ⚙を入にする（保存ボタンなし）→ pj-sync に届く ===');
{
  await p.evaluate(()=>{ $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(1500);
  const t=await p.evaluate(()=>({ post:window.__posts[window.__posts.length-1], srv:window.__srv.settings.ebayDirectOn,
    box:$('dpBox').style.display, note:$('dpSrvNote').textContent, adv:$('advSyncNote').textContent }));
  console.log('   '+JSON.stringify({ post:t.post, note:t.note }));
  ok(t.post&&t.post.user===true&&t.post.settings.ebayDirectOn===true,'★★★⚙を入にすると、保存ボタンなしで「人がいま変えた」として送る（user:true）');
  ok(t.srv===true,'★★★pj-sync の保存時刻が新しくても、pj-sync に入る');
  /* 8.235 同じときは行を出さない（食い違っているときだけ赤で出す）。 */
  const sn=await p.evaluate(()=>({ shown:$('dpSrvNote').style.display, v:dpSrv&&dpSrv.v }));
  ok(t.box===''&&t.note===''&&sn.shown==='none'&&sn.v===true,'★「スマホで出品」の欄：pj-sync 側の値が画面と同じ（入）なら、行は出さない（8.235）');
  ok(/pj-sync にも保存しました/.test(t.adv),'⚙の知らせも「pj-sync にも保存しました」');
}

console.log('=== ③ 同じ JAN で「引く」まで（出品はしない）===');
{
  await p.evaluate(()=>{ $('dpJan').value='4589889290918'; dpLookGo(); });
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>({ n:window.__look.length, note:$('dpJanNote').textContent, name:$('dpName').value, look:$('dpLook').textContent, add:window.__add }));
  ok(t.n===1&&/見つかりました/.test(t.note)&&t.name==='引けた品'&&/B0LOOK0001/.test(t.look),'★★★JAN 4589889290918 で「引く」が通る（商品名・ASIN）');
  ok(t.add===0,'★出品（Verify／Add）は呼ばない');
}

console.log('=== ④ 食い違ったまま「引く」：エラーにサーバー側の値・画面が入なら送り直して1回引き直す ===');
{
  await p.evaluate(()=>{ delete window.__srv.settings.ebayDirectOn; window.__look=[]; window.__posts=[]; $('dpJan').value='4589889290918'; dpLookGo(); });
  await p.waitForTimeout(500);
  const t=await p.evaluate(()=>({ n:window.__look.length, post:window.__posts[0], note:$('dpJanNote').textContent, srv:window.__srv.settings.ebayDirectOn, sn:$('dpSrvNote').textContent }));
  console.log('   '+JSON.stringify(t));
  ok(t.post&&t.post.user===true&&JSON.stringify(t.post.settings)==='{"ebayDirectOn":true}','★★画面の⚙が入なら、その1項目だけ送り直す');
  ok(t.n===2&&t.srv===true&&/見つかりました/.test(t.note),'★★送り直したあと1回だけ引き直して通る');
  /* 送り直しても入らない（pj-sync が受け取らない）とき。 */
  await p.evaluate(()=>{ delete window.__srv.settings.ebayDirectOn; window.__fail=true; window.__look=[]; dpLookGo(); });
  await p.waitForTimeout(500);
  const f=await p.evaluate(()=>({ n:window.__look.length, note:$('dpJanNote').textContent, color:$('dpJanNote').style.color }));
  console.log('   '+f.note);
  ok(/サーバー側の設定値：まだ届いていません/.test(f.note)&&/画面の⚙：入/.test(f.note),'★★★エラー文に「サーバー側の設定値」と「画面の⚙」を出す（どちらが切か分かる）');
  ok(/送り直せませんでした/.test(f.note)&&f.n===1&&/bad/.test(f.color),'送り直せなければ赤で出し、何度も引き直さない');
}

console.log('=== ④b pj-sync の値を読めていないときは、user で送らない（端末の古い値で上書きしない）===');
{
  await p.evaluate(()=>{ window.__fail=false; window.__posts=[]; advSent={}; advSentSrv=false; advAt=new Date().toISOString(); advUser=true; advPushDiff(); });
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>({ post:window.__posts[0] }));
  ok(t.post&&t.post.user===false,'★★pj-sync の値を読めていない差分（全部の項目になる）は user:false（時刻で比べる今までの決まり）');
}

console.log('=== ④c iPhone でキーの欄が空に戻っていても、保存済みのキーで送る・保存できなくても送る ===');
{
  await p.evaluate(()=>{ window.__fail=false; window.__posts=[]; delete window.__srv.settings.ebayDirectOn;
    csvSecret.syncKey='k'; $('syncKey').value=''; advSentMark(Object.assign({},window.__srv.settings));
    $('ebayDirectOn').checked=false; advSent.ebayDirectOn=false;
    $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(1500);
  let t=await p.evaluate(()=>({ n:window.__posts.length, post:window.__posts[0], srv:window.__srv.settings.ebayDirectOn, key:$('syncKey').value }));
  ok(t.n===1&&t.post.settings.ebayDirectOn===true&&t.srv===true&&t.key==='k','★★★キーの欄が空に戻っていても、保存済みのキーを入れ直して送る（黙って終わらない）');
  await p.evaluate(()=>{ window.__posts=[]; csvSecret.syncKey=''; $('syncKey').value=''; $('csvTitleKey').value='';
    $('ebayDirectOn').checked=false; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(1500);
  t=await p.evaluate(()=>({ n:window.__posts.length, adv:$('advSyncNote').textContent }));
  ok(t.n===0&&/キーが空なので、⚙を pj-sync に送れませんでした/.test(t.adv),'★★キーがどこにも無ければ、送れなかったと赤で出す');
  await p.evaluate(()=>{ csvSecret.syncKey='k'; $('syncKey').value='k'; window.__posts=[];
    delete window.__srv.settings.ebayDirectOn; advSent.ebayDirectOn=false;
    window.__realSave=csvSaveCfg; csvSaveCfg=function(){ csvCfgErr='QuotaExceededError'; return false; };
    $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(1500);
  t=await p.evaluate(()=>{ csvSaveCfg=window.__realSave; return { n:window.__posts.length, adv:$('advSyncNote').textContent, srv:window.__srv.settings.ebayDirectOn }; });
  ok(t.n===1&&t.srv===true&&/pj-sync には保存しました/.test(t.adv)&&/この端末には保存できませんでした/.test(t.adv),'★★端末に保存できなくても pj-sync には送る（両方の結果を出す）');
}

console.log('=== ⑤ 送った値が pj-sync に入らなかったら赤で出す ===');
{
  await p.evaluate(()=>{ window.__fail=true; $('ebayDirectOn').checked=false; $('ebayDirectOn').dispatchEvent(new Event('change')); });
  await p.waitForTimeout(1500);
  const t=await p.evaluate(()=>({ adv:$('advSyncNote').textContent, color:$('advSyncNote').style.color }));
  ok(/pj-sync に入っていない項目があります：ebayDirectOn/.test(t.adv)&&/bad/.test(t.color),'★★届かなかった項目を名前つきで赤で出す');
  const m=await p.evaluate(()=>({ a:advMissOf({ x:true, y:null },{ x:true }), b:advMissOf({ x:true },{ x:false }), c:advMissOf({ y:null },{ y:1 }) }));
  ok(m.a.length===0&&m.b.join()==='x'&&m.c.join()==='y','入ったかの見比べ（消した項目は無ければよい）');
}
await T.done();
})();
