/* 画面：スマホで出品の「新しい JAN で前の入力を消す」・自動で引く・英語タイトルの自動作成（8.180・カジの依頼）

   ・新しい JAN を引いたら、前の品の入力（商品名・英語タイトル・仕入れ値・写真・状態・数量）を初期値に戻し、引いた結果で入れ直す
     （前の品の行は出品リストに残す）
   ・JAN が13桁そろったら（チェックデジットが合えば）「引く」を押さなくても引く
   ・引けたら商品名（日本語）に Amazon の商品名・続けて英語タイトル（80字以内・今までの英題の API）を自動で作る
     機種・通常版／限定版・Japan を入れる。New・Free shipping は入れない。どこから作ったかを小さく出す。手で直せる
   ・「確認」の画面に日本語名と英語タイトルの両方
   ・Amazon に無いときは、日本語名を手で入れて「英語タイトルを作る」
   **「出品する」は押さない**（/direct/add は呼ばない）。pj-sync・英題の API への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：スマホで出品の入力の入れ直し・自動で引く・英語タイトル（8.180）');
const ok = T.ok;
const JOJO='4582224495559', ARE='4902370550467', NONE='4901234567894';
(async()=>{
const p=await T.open({ rare:true });   // 8.237 「英語タイトルを作る」はふだん隠してあるので、出して見る
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(({ JOJO, ARE, NONE })=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__look=[]; window.__titles=[]; window.__verify=[]; window.__add=[];
  const LOOK={};
  LOOK[ARE]={ found:true, asin:'B0ARETHA01', name:'アレサCOLLECTION 1993-1995 特装版 - Switch', gram:320, rank:900, low:{ new:{ low:9800, n:2 } }, cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ソフト', ptype:'VIDEO_GAME' } };  // 8.206 分類が無いとカテゴリは空（③）になるので、ゲームの分類を付ける
  LOOK[JOJO]={ found:true, asin:'B00BHAF688', name:'ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3', gram:180, rank:21000, low:{ new:{ low:2980, n:4 }, used:{ low:900, n:9 } }, cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ソフト', ptype:'VIDEO_GAME' } };  // 8.206 分類が無いとカテゴリは空（③）になるので、ゲームの分類を付ける
  LOOK[NONE]={ found:false };
  const EN={ 'B0ARETHA01':['Aretha Collection 1993-1995',['ebay','amazon_us']],
             'B00BHAF688':['JoJo\'s Bizarre Adventure All Star Battle',['amazon_us','amazon_jp']] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/look/.test(url)){
      const j=new URL(url).searchParams.get('jan'); window.__look.push(j);
      await new Promise((r)=>setTimeout(r,30));
      return res(Object.assign({ ok:true, jan:j },LOOK[j]||{ found:false })); }
    if(/title\.example\/titles/.test(url)){ window.__titles.push(body);
      return res({ results:(body.items||[]).map((x)=>{
        const e=EN[x.asin];
        if(e)return { status:'ok', english_name:e[0], sources:e[1], candidates:[] };
        if(/テスト/.test(x.ja_title))return { status:'review', english_name:'Test Puzzle Game', sources:['translation'], candidates:[], note:'翻訳' };
        return { status:'review', english_name:'', sources:[], candidates:[], note:'見つかりません' };
      }) }); }
    if(/\/direct\/verify/.test(url)){ window.__verify.push(body);
      return res({ ok:true, draft:'0123456789ABCDEF0123456789ABCDEF', state:'verified', sku:body.sku,
        eps:['https://i.ebayimg.com/00/s/a/z/1/$_57.JPG'], fee_total:0.35, fee_list:[{ name:'InsertionFee', usd:0.35 }], errors:[], warnings:[] }); }
    if(/\/direct\/add/.test(url)){ window.__add.push(body); return res({ ok:false, error:'test' }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();   // 8.187 スマホで出品は eBay タブ → 有在庫
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
},{ JOJO, ARE, NONE });
await p.waitForTimeout(100);
const settle=()=>p.waitForTimeout(250);
const st=()=>p.evaluate(()=>({ jan:dp.jan, name:$('dpName').value, ten:$('dpTen').value, tenN:$('dpTenN').textContent, src:$('dpTenSrc').textContent,
  cost:$('dpCost').value, pics:dp.pics.length, cond:$('dpCond').value, qty:$('dpQty').value, gram:$('dpGram').value,
  row:dp.rowId, note:$('dpJanNote').textContent, look:window.__look.slice(), titles:window.__titles.length, edit:$('dpEdit').innerHTML.length,
  cat:$('dpCat').value }));

console.log('=== ① 13桁そろったら「引く」を押さなくても引く・商品名と英語タイトルを自動で入れる ===');
{
  const t0=await p.evaluate(()=>({ has:!!$('dpTen')&&!!$('dpTenGo')&&!!$('dpTenSrc'), max:$('dpTen').maxLength }));
  ok(t0.has&&t0.max===80,'英語タイトル（eBay）の欄・「英語タイトルを作る」ボタン・どこから作ったかの表示がある（80字まで）');
  await p.fill('#dpJan',ARE.slice(0,12));
  await settle();
  const a=await st();
  ok(a.look.length===0,'★12桁のうちは引かない');
  await p.fill('#dpJan',ARE);
  await settle();
  const b=await st();
  console.log('   '+JSON.stringify({ name:b.name, ten:b.ten, src:b.src }));
  ok(b.look.length===1&&b.look[0]===ARE,'★★★13桁そろったら「引く」を押さなくても引く');
  ok(b.name==='アレサCOLLECTION 1993-1995 特装版 - Switch'&&b.gram==='320','★★引けたら商品名（日本語）に Amazon の商品名');
  ok(/^Nintendo Switch Aretha Collection 1993-1995 Limited Edition/.test(b.ten)&&/Japan/.test(b.ten)&&b.ten.length<=80,'★★★続けて英語タイトルを自動で作る（機種・限定版・Japan・80字以内）');
  ok(!/\bnew\b/i.test(b.ten)&&!/free\s*shipping/i.test(b.ten),'★新品でも New は入れない・Free shipping も入れない');
  ok(/eBay の同じ商品の出品を参考に作成/.test(b.src)&&b.tenN===String(b.ten.length),'★どこから作ったか（eBay を参考）を小さく出す・字数');
  await p.fill('#dpJan',ARE);
  await settle();
  ok((await st()).look.length===1,'同じ JAN を入れ直しても二度は引かない');
  const n0=(await st()).titles;
  await p.selectOption('#dpCond','UVG');
  const u=await st();
  ok(/^Used Nintendo Switch Aretha Collection 1993-1995 Limited Edition/.test(u.ten)&&u.titles===n0,'★状態を中古にしたら英語タイトルの先頭に Used（API は呼び直さない）');
  await p.selectOption('#dpCond','N');
  ok(/^Nintendo Switch Aretha/.test((await st()).ten),'新品に戻せば Used も外す');
}

console.log('=== ② 前の品の入力（仕入れ値・写真・状態・数量）を入れて行を作る ===');
{
  await p.evaluate(()=>{
    $('dpCost').value='7000'; $('dpCond').value='UVG'; $('dpCond').dispatchEvent(new Event('change')); $('dpQty').value='3';
    dp.pics=[{ url:'https://img.example/i/20261207/a.jpg', key:'20261207/a.jpg', w:1600, h:1600 }]; dpPicRender();
    dpMakeGo();
  });
  await settle();
  const t=await p.evaluate(()=>{ const r=dpRow(); return { id:r&&r.id, ja:r&&r.titleJa, en:r&&r.titleEn, cost:r&&r.cost, titles:window.__titles.length }; });
  console.log('   '+JSON.stringify(t));
  ok(t.id&&t.ja==='アレサCOLLECTION 1993-1995 特装版 - Switch'&&t.cost===7000,'前の品の行ができる（仕入れ値 7000）');
  ok(/^Used Nintendo Switch Aretha Collection 1993-1995 Limited Edition/.test(t.en),'★行の英題は上の欄の英語タイトル（中古にしたので Used から）');
  global.__areId=t.id;
}

console.log('=== ③ 新しい JAN（4582224495559）で引く → 前の値が残らない ===');
{
  await p.fill('#dpJan',JOJO);
  await settle();
  const t=await st();
  console.log('   '+JSON.stringify({ name:t.name, ten:t.ten, src:t.src, cost:t.cost, pics:t.pics, cond:t.cond, qty:t.qty, row:t.row }));
  ok(t.look[t.look.length-1]===JOJO,'★★「引く」を押さずに 4582224495559 を引く');
  ok(t.name==='ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3','★★★商品名（日本語）がジョジョに変わる（アレサのまま残らない）');
  ok(t.cost==='','★★★仕入れ値が空になる（7000 が残らない）');
  ok(t.pics===0&&t.cond==='N'&&t.qty==='1'&&t.gram==='180','★★写真・状態・数量も初期値に戻し、重さは引いた結果');
  ok(/JoJo's Bizarre Adventure All Star Battle/.test(t.ten)&&/PS3|PlayStation 3/.test(t.ten)&&/Standard Edition/.test(t.ten)&&/Japan/.test(t.ten),'★★★英語タイトルが出る（機種 PS3・通常版・Japan）');
  ok(!/Aretha/.test(t.ten)&&t.ten.length<=80&&!/\bnew\b/i.test(t.ten),'前の英語タイトルは残らない・80字以内・New なし');
  ok(/Amazon の商品情報から作成/.test(t.src),'★どこから作ったか（Amazon から作成）');
  ok(t.row===''&&t.edit===0,'前の品の行とのつながりを外す（下の英題・売値の欄も消える）');
  const keep=await p.evaluate((id)=>{ const r=csvRowById(id); return r&&{ ja:r.titleJa, cost:r.cost }; },global.__areId);
  ok(keep&&/アレサ/.test(keep.ja)&&keep.cost===7000,'前の品の行は出品リストにそのまま残る（消さない）');
}

console.log('=== ④ 作る → 確認（日本語名と英語タイトルの両方）・出品はしない ===');
{
  const n0=(await st()).titles;
  await p.evaluate(()=>{
    $('dpCost').value='2500';
    dp.pics=[{ url:'https://img.example/i/20261207/j.jpg', key:'20261207/j.jpg', w:1600, h:1600 }]; dpPicRender();
    dpMakeGo();
  });
  await settle();
  const r=await p.evaluate(()=>{ const r=dpRow(); return { en:r.titleEn, ja:r.titleJa, plat:(r.specs||{}).platform, gn:(r.specs||{}).gameName, sku:r.sku, man:r.titleManual }; });
  console.log('   '+JSON.stringify(r));
  ok(r.en===(await st()).ten&&(await st()).titles===n0,'行の英題は上の欄のまま（作り直しで API を呼び直さない）');
  ok(r.ja==='ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3'&&/^D-B00BHAF688-N-/.test(r.sku),'行は新しい品（SKU は D-<ASIN>-N-…）');
  ok(!!r.plat&&/JoJo/.test(r.gn||''),'英題の API の結果（機種・ゲーム名）を行に移す（Item specifics 用）');
  /* 8.190 確認の画面はやめた：出品待ちのカードの詳細に日本語名と英題。確かめに送る中身は詳細の「eBay で確かめる」で見る。 */
  /* 8.202 入れたら入力は空になるので、待ちの品を開き直して（「直す」と同じ）続ける。 */
  await p.evaluate(()=>{ const id=dpRow().id; $('dpVerify').click(); dpOpenRow(id); $('dpQueue').querySelector('[data-dpqopen]').click(); $('dpQDVerify').click(); });
  await settle();
  const c=await p.evaluate(()=>({ html:$('dpQD').textContent, add:window.__add.length, v:window.__verify.length, body:window.__verify[window.__verify.length-1] }));
  ok(/日本語名：ジョジョの奇妙な冒険 オールスターバトル\(通常版\) - PS3/.test(c.html)&&/英題.*JoJo's Bizarre Adventure All Star Battle/.test(c.html),'★★★出品待ちの詳細に日本語名と英題');
  ok(c.v===1&&c.body.cols['*Title']===r.en&&c.body.title_ja===r.ja,'確かめに送る英題・日本語名');
  ok(c.add===0,'★★★「出品する」は押さない（/direct/add は呼ばない）');
  await p.evaluate(()=>{ pjLightClose(); const r=dpRow(); r.dpQueued=false; csvSaveList(); dpEditRender(); });
}

console.log('=== ⑤ 英語タイトルを手で直せる ===');
{
  await p.evaluate(()=>{ $('dpTen').value='JoJo All Star Battle PS3 Standard Edition Japan Import FREE SHIPPING!!'; $('dpTen').dispatchEvent(new Event('input')); $('dpTen').dispatchEvent(new Event('change')); });
  const t=await p.evaluate(()=>({ ten:$('dpTen').value, src:$('dpTenSrc').textContent, row:dpRow().titleEn, conf:$('dpConfirm').innerHTML }));
  ok(t.ten==='JoJo All Star Battle PS3 Standard Edition Japan Import'&&t.row===t.ten,'★★手で直せる（行の英題にも入る・Free shipping などは外す）');
  ok(/手で直しました/.test(t.src)&&t.conf==='','直した印・前の確認は使わない（もう一度「確認」）');
  await p.evaluate(()=>{ $('dpTitle').value='JoJo All Star Battle PS3 Japan'; $('dpTitle').dispatchEvent(new Event('input')); });
  const u=await p.evaluate(()=>({ ten:$('dpTen').value }));
  ok(u.ten==='JoJo All Star Battle PS3 Japan','下の英題の欄で直しても上の欄に写す');
  await p.evaluate(()=>{ dp.lookingJan=''; dpLookGo(); });
  await settle();
  const w=await p.evaluate(()=>({ ten:$('dpTen').value, name:$('dpName').value }));
  ok(w.ten==='JoJo All Star Battle PS3 Japan','同じ JAN を引き直しても、手で直した英語タイトルは作り直さない');
}

console.log('=== ⑥ Amazon に無い JAN：日本語名を手で入れて「英語タイトルを作る」===');
{
  await p.fill('#dpJan',NONE);
  await settle();
  const t=await st();
  ok(t.look[t.look.length-1]===NONE&&t.name===''&&t.ten===''&&t.cost===''&&t.pics===0,'★★別の JAN を引いても前の値が残らない（商品名・英語タイトル・仕入れ値・写真）');
  ok(/見つかりませんでした/.test(t.note)&&/英語タイトルを作る/.test(t.note),'★Amazon に無ければ「手で入れて『英語タイトルを作る』」と案内');
  const n0=t.titles;
  await p.evaluate(()=>{ $('dpTenGo').click(); });
  await settle();
  ok(/商品名（日本語）を入れて/.test((await st()).src)&&(await st()).titles===n0,'商品名が空なら作らずに案内');
  await p.evaluate(()=>{ $('dpName').value='テスト パズル 限定版 Switch'; $('dpTenGo').click(); });
  await settle();
  const u=await st();
  console.log('   '+JSON.stringify({ ten:u.ten, src:u.src }));
  ok(u.titles===n0+1&&/Test Puzzle Game/.test(u.ten)&&/Limited Edition/.test(u.ten)&&/Switch/.test(u.ten),'★★★「英語タイトルを作る」で作れる（機種・限定版）');
  ok(/日本語名から翻訳して作成（要確認）/.test(u.src),'どこから作ったか（翻訳・要確認）');
}

console.log('=== ⑦ 端末に控える・「新しい品を始める」 ===');
{
  const t=await p.evaluate(()=>{
    const ten=$('dpTen').value, src=$('dpTenSrc').textContent;
    $('dpTen').value=''; dp.title=null; dpLoad();
    return { ten, src, ten2:$('dpTen').value, src2:$('dpTenSrc').textContent };
  });
  ok(t.ten2===t.ten&&t.src2===t.src,'英語タイトルと作った元は端末に控える（開き直しても残る）');
  await p.evaluate(()=>dpReset());
  const r=await st();
  ok(r.jan===''&&r.name===''&&r.ten===''&&r.src===''&&r.cost==='','「新しい品を始める」で英語タイトルも空にする');
  const c=await p.evaluate(()=>dpTitleClean('Brand New JoJo L@@K Fast Shipping NEW PS3 ★ Japan'));
  ok(c==='JoJo PS3 Japan','宣伝の言葉（Brand New・L@@K・Fast Shipping・NEW）と飾りの記号は入れない');
}
const add=await p.evaluate(()=>window.__add.length);
ok(add===0,'★★★最後まで /direct/add（出品）は1回も呼ばない');
await T.done();
})();
