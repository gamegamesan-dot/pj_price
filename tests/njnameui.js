/* 画面：スマホで出品の「英語タイトルを作る」— JAN なしの品で手で入れた日本語名から作る（8.215・カジの依頼）

   起きていたこと：箱の写真で探した品（JAN なし）で、商品名（日本語）を「サンライズポップ 怪獣8号 ナイトライト 8号 フ…」と
   手で入れても、英題は箱の写真の5項目から「Night Light Figure No. 8 Japan Import」（37字）になり、作品名 Kaiju No. 8 が抜けた。
   ・商品名（日本語）を手で入れた・直した（写真から読めた名前と違う）ときは、その日本語名から作る（pj-title に by_name）
   ・手で入れていないときは、今までどおり箱の写真の5項目から
   ・短い英題は検索に使われる語（Anime・Prize・Lamp・Collectible・Merch）で 80字に近づける（80字は超えない・New は入れない）
   ・「英語タイトルを作る」は「手で直しました」の状態でも作り直す
   **出品はしない**。英題の API・pj-sync への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：JAN なしの品の英語タイトルを手で入れた日本語名から（8.215）');
const ok = T.ok;
const READ='怪獣8号 ナイトライト 8号';
const HAND='サンライズポップ 怪獣8号 ナイトライト 8号 フィギュア';
(async()=>{
const p=await T.open({ rare:true });   // 8.237 ふだんは隠してある欄を出して見る
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__fig=[]; window.__figFail=false;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  window.__cats=[{ code:'261068', name:'Anime & Manga', ja:'', tpl:'261055', need:[], opt:['EAN','UPC'], at:new Date().toISOString() }];
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/title\.example\/figure-titles/.test(url)){ window.__fig.push(body);
      await new Promise((r)=>setTimeout(r,30));
      if(window.__figFail)return new Response('{}',{status:500});
      return res({ results:(body.items||[]).map((x)=>({ key:'ja:x', status:'review', sources:['translation'], candidates:[], note:'JANなし：手で入れた日本語名から作成',
        fields:{ brand:'', series:'Kaiju No. 8', series_short:'Kaiju No. 8', chara:'Kafka Hibino', chara_short:'Kafka Hibino', chara_alias:'',
                 item_name:'Night Light', variant:'', line:'', scale:'', origin:'', item_type:'other' } })) }); }
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
});
await p.waitForTimeout(150);
await p.evaluate(()=>ebCatPull(true));
await p.waitForTimeout(100);
/* 箱の写真の5項目（起きていた形：作品名が取れず「No. 8」だけ）。 */
const F5={ brand:'', series:'', series_short:'', chara:'', chara_short:'', chara_alias:'', item_name:'Night Light', variant:'No. 8', line:'', scale:'', origin:'', item_type:'figure' };
const apply=async(name)=>{
  await p.evaluate(({ READ, F5, name })=>{
    dpPh.res={ read:{ name_ja:READ, maker:'', kind:'goods', prize:true, texts:[] }, fields:F5, similar:[], cats:[] };
    dpPhApply(name,'261068',JSON.parse(JSON.stringify(F5)),null);
  },{ READ, F5, name });
  await p.waitForTimeout(250);
};
const st=()=>p.evaluate(()=>({ ten:$('dpTen').value, src:$('dpTenSrc').textContent, n:window.__fig.length, last:window.__fig[window.__fig.length-1]||null,
  manual:!!(dp.title&&dp.title.manual), name:$('dpName').value, nj:!!dpNjOn() }));

console.log('=== ① 手で入れていない（写真から読めた名前のまま）→ 今までどおり5項目から ===');
{
  await apply(READ);
  const t=await st();
  console.log('   '+JSON.stringify({ ten:t.ten, len:t.ten.length, n:t.n }));
  ok(t.nj&&t.n===0,'★★★英題の API（/figure-titles）は呼ばない');
  ok(/^Night Light/.test(t.ten)&&/No\. 8/.test(t.ten)&&/箱の写真で選んだ5項目/.test(t.src),'★★★箱の写真で選んだ5項目から作る（今までどおり）');
  ok(t.ten.length<=80&&/Japan Import$/.test(t.ten)&&!/\bNew\b/.test(t.ten),'80字以内・Japan Import は一番後ろ・New は入れない');
  await p.click('#dpTenGo'); await p.waitForTimeout(150);
  const t2=await st();
  ok(t2.n===0&&/箱の写真で選んだ5項目/.test(t2.src),'★「英語タイトルを作る」を押しても5項目から（名前を手で入れていない）');
}

console.log('=== ② 写真から読めた名前を直して決めた → 日本語名から作る ===');
{
  await p.evaluate(()=>{ dpReset(); window.__fig=[]; });
  await apply(HAND);
  const t=await st();
  console.log('   '+JSON.stringify({ ten:t.ten, len:t.ten.length, n:t.n }));
  ok(t.n===1&&t.last.items[0].by_name===true&&t.last.items[0].ja_title===HAND&&t.last.items[0].jan===''&&t.last.items[0].asin==='',
     '★★★手で入れた日本語名を by_name で /figure-titles に送る（JAN・ASIN は空）');
  ok(/Kaiju No\. 8/.test(t.ten),'★★★作品名「Kaiju No. 8」が入る');
  ok(t.ten.indexOf('Kaiju No. 8')<=15,'★★作品名はタイトルの先頭近く（'+t.ten.indexOf('Kaiju No. 8')+'字目）');
  ok(t.ten.length>=70&&t.ten.length<=80,'★★★70〜80字（'+t.ten.length+'字）');
  ok(/Japan Import$/.test(t.ten)&&!/\bNew\b/.test(t.ten)&&/Anime/.test(t.ten)&&/Night Light/.test(t.ten),'★検索に使われる語で埋める（Anime など）・Japan Import は一番後ろ・New は入れない');
  ok(/手で入れた商品名（日本語）から作成/.test(t.src)&&!t.manual,'★★どこから作ったかを出す（手で入れた商品名から）');
}

console.log('=== ③ 「手で直しました」の状態でも、押せば作り直す ===');
{
  await p.fill('#dpTen','My own title');
  await p.evaluate(()=>{ $('dpTen').dispatchEvent(new Event('input')); $('dpTen').dispatchEvent(new Event('change')); });
  const t0=await st();
  ok(t0.manual&&/手で直しました/.test(t0.src),'英題を手で直すと「手で直しました」');
  await p.click('#dpTenGo'); await p.waitForTimeout(250);
  const t=await st();
  ok(!t.manual&&/Kaiju No\. 8/.test(t.ten)&&t.ten.length>=70&&t.ten.length<=80&&/手で入れた商品名/.test(t.src),'★★★「英語タイトルを作る」を押すと、手で直した英題も作り直す');
}

console.log('=== ④ ① の欄で商品名を手で入れ直して押す ===');
{
  await p.evaluate(()=>{ dpReset(); window.__fig=[]; });
  await apply(READ);
  ok((await st()).n===0,'写真から読めた名前のままなら API は呼ばない');
  await p.fill('#dpName',HAND);
  await p.click('#dpTenGo'); await p.waitForTimeout(250);
  const t=await st();
  ok(t.n===1&&t.last.items[0].by_name===true&&/Kaiju No\. 8/.test(t.ten)&&t.ten.length>=70&&t.ten.length<=80,'★★★商品名（日本語）の欄を手で直して押すと、その日本語名から作る');
  await p.fill('#dpName','怪獣８号　ナイトライト　８号');
  await p.click('#dpTenGo'); await p.waitForTimeout(250);
  const t2=await st();
  ok(t2.n===1&&/箱の写真で選んだ5項目/.test(t2.src),'★全角・半角・空白だけの違いは「手で入れた」にしない（5項目から）');
}

console.log('=== ⑤ 英題の API が失敗したら5項目から（空にしない）===');
{
  await p.fill('#dpName',HAND);
  await p.evaluate(()=>{ window.__figFail=true; });
  await p.click('#dpTenGo'); await p.waitForTimeout(250);
  const t=await st();
  ok(/^Night Light/.test(t.ten)&&/作れませんでした/.test(t.src)&&/5項目/.test(t.src),'★★失敗したら箱の写真の5項目から作り、そう出す');
  await p.evaluate(()=>{ window.__figFail=false; });
}

console.log('=== ⑥ 80字を超えない ===');
{
  const t=await p.evaluate(()=>{
    const F=PJ_TITLEFIT;
    return { a:F.fillTo('Banpresto Jujutsu Kaisen Satoru Gojo Luminasta Prize Figure Ver. B Japan Import',['Anime','Prize','Collectible']),
             b:F.fillTo('Kaiju No. 8 Night Light Japan Import',['Anime','Prize','Lamp','Collectible','Merch']),
             c:F.fillTo('Used Kaiju No. 8 Night Light Japan',['Anime','Anime','anime']) };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.a.length<=80&&/Japan Import$/.test(t.a)&&(t.a.match(/Prize/g)||[]).length===1,'★★★80字を超えない・同じ語は重ねない（Prize）');
  ok(t.b==='Kaiju No. 8 Night Light Anime Prize Lamp Collectible Merch Japan Import','★★語は前から順に、産地の語の前に足す');
  ok(t.c==='Used Kaiju No. 8 Night Light Anime Japan','同じ語（大文字小文字の違い）は1回だけ・末尾が Japan でもその前に足す');
}

T.done();
})();
