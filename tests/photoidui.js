/* 画面：スマホで出品の「JAN なし（写真で探す）」（8.205・カジの依頼）

   JAN の無いプライズ品を、箱の写真から特定して有在庫で出品する。
   ・①に「🖼 JAN なし（写真で探す）」。8.235（カジの依頼）：押したらカメラが開き、撮ったらそのまま探す（確認は挟まない）。
     側面の写真・説明の文・「この写真で探す」はやめた（写真は正面の1枚）→ 長い辺 1024px の JPEG で pj-title の /photo-id
     探せなかったときだけ「もう一度探す」。撮り直したら、前の写真の答えは使わない
   ・読めた内容（直せる）と英題の5項目、eBay の似た出品（写真・タイトル・値段・カテゴリ・リンク）を並べる。自動では決めない
   ・カテゴリは似た出品に多いもの＋ getCategorySuggestions（pj-sync /ebay/cat/find）。登録していなければ /ebay/cat/add
   ・「これで決める」：商品名・英題（フィギュアの組み立て）・カテゴリ・プライズ品の注意書き（入）。SKU は D-NJ<14桁>-N-<日時>
   ・EAN／UPC は「Does not apply」。JAN を読んだら JAN ありの今の流れに戻る
   **出品はしない**。英題の API・pj-sync への通信はすべて作り物（Claude・eBay は呼ばない）。 */
const { harness } = require('./lib');
const T = harness('画面：JAN なし（写真で探す）（8.205・8.235）');
const ok = T.ok;
const ARE='4902370550467';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(({ ARE })=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='https://title.example';
  window.__photo=[]; window.__find=[]; window.__add=[]; window.__look=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  window.__cats=[];
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/title\.example\/photo-id/.test(url)){ window.__photo.push(body);
      const nm=window.__pname||'呪術廻戦 Luminasta 五条悟', wait=+window.__pdelay||0;
      if(wait)await new Promise((r)=>setTimeout(r,wait));
      if(window.__pfail)return res({ error:'upstream', detail:'混み合っています' });
      return res({ status:'review', confidence:'medium', note:'読めた内容と似た出品から選んでください',
        read:{ name_ja:nm, maker:'セガ', series_ja:'呪術廻戦', chara_ja:'五条悟', kind:'figure', prize:true, size:'全高約18cm', texts:['呪術廻戦','Luminasta','五条悟','プライズ'] },
        fields:{ brand:'SEGA', series:'Jujutsu Kaisen', series_short:'Jujutsu Kaisen', chara:'Satoru Gojo', chara_short:'Satoru Gojo', chara_alias:'', item_name:'', variant:'', line:'Luminasta', scale:'', origin:'', item_type:'figure' },
        similar:[
          { title:'Jujutsu Kaisen Luminasta Satoru Gojo Figure SEGA', price:24.99, currency:'USD', cat_id:'261068', cat_name:'Anime & Manga', image:'', url:'https://www.ebay.com/itm/1' },
          { title:'SEGA Luminasta Gojo Satoru Ver. B', price:27.5, currency:'USD', cat_id:'158666', cat_name:'Other', image:'', url:'https://www.ebay.com/itm/2' } ],
        cats:[{ id:'261068', name:'Anime & Manga', n:1 },{ id:'158666', name:'Other', n:1 }] }); }
    if(/\/ebay\/cat\/find/.test(url)){ window.__find.push(body);
      return res({ ok:true, rows:[{ code:'261068', name:'Anime & Manga', path:'Collectibles > Animation Art & Merchandise > Japanese, Anime > Figures' },
                                   { code:'99999', name:'New Cat', path:'A > B' }] }); }
    if(/\/ebay\/cat\/add/.test(url)){ window.__add.push(body);
      window.__cats.push({ code:body.code, name:body.name||'', ja:'', tpl:'261055', need:['Brand','Type'], opt:['EAN','UPC'], at:new Date().toISOString() });
      return res({ ok:true }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__cats });
    if(/\/direct\/look/.test(url)){ const j=new URL(url).searchParams.get('jan'); window.__look.push(j);
      return res({ ok:true, jan:j, found:true, asin:'B0ARETHA01', name:'アレサCOLLECTION - Switch', gram:320, rank:900, low:{ new:{ low:9800, n:2 } }, cls:{ group:'video_games_display_on_website', groupName:'ゲーム', browse:'ソフト', ptype:'VIDEO_GAME' } }); }   // 8.206 分類が無いとカテゴリは空（③）になるので、ゲームの分類を付ける
    if(/title\.example\/titles/.test(url))return res({ results:(body.items||[]).map(()=>({ status:'ok', english_name:'Aretha Collection', sources:['ebay'], candidates:[] })) });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('P'); syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
},{ ARE });
await p.waitForTimeout(150);
/* 箱の写真（大きい写真を作る：2000×1500 → 長い辺 1024 に縮めて送る）。 */
const mkFile=async(w,h)=>p.evaluate(({ w, h })=>new Promise((ok)=>{
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const g=c.getContext('2d'); g.fillStyle='#c33'; g.fillRect(0,0,w,h); g.fillStyle='#fff'; g.fillRect(w/4,h/4,w/2,h/2);
  c.toBlob((b)=>{ window.__file=new File([b],'box.png',{ type:'image/png' }); ok(true); },'image/png');
}),{ w, h });

const shoot=async(w,h)=>{ await mkFile(w,h); await p.evaluate(()=>{ const dt=new DataTransfer(); dt.items.add(window.__file);
  const el=$('dpPhFileF'); el.files=dt.files; el.dispatchEvent(new Event('change')); }); };

console.log('=== ① 「JAN なし（写真で探す）」の欄 ===');
{
  const t=await p.evaluate(()=>({ btn:!!$('dpPhOpen'), box:$('dpPhBox').style.display, txt:$('dpPhOpen').textContent }));
  ok(t.btn&&/JAN なし（写真で探す）/.test(t.txt)&&t.box==='none','★★①に「🖼 JAN なし（写真で探す）」（撮るまで欄は閉じている）');
  /* 8.235 押したらカメラ：写真を選ぶ口は背面のカメラ・閉じている欄の外（iPhone は隠れた親の中の口を開けない）。 */
  const g=await p.evaluate(()=>{ const f=$('dpPhFileF'); let n=0; const keep=f.click; f.click=function(){ n++; };
    $('dpPhOpen').click(); f.click=keep;
    return { n, cap:f.getAttribute('capture'), acc:f.getAttribute('accept'), inBox:!!f.closest('#dpPhBox'), box:$('dpPhBox').style.display,
      side:!!($('dpPhSide')||$('dpPhFileS')||$('dpPhFront')), files:document.querySelectorAll('#dpBox input[type=file][id^="dpPh"]').length,
      txt:$('dpBox').textContent }; });
  ok(g.n===1&&g.cap==='environment'&&g.acc==='image/*','★★★押すとカメラ（背面）を開く（8.235・PC は写真を選ぶ画面）');
  ok(g.inBox===false&&g.box==='none','★★★写真を選ぶ口は閉じている欄の外（iPhone でも開く）・押しただけでは欄を開かない');
  ok(g.side===false&&g.files===2&&!/側面/.test(g.txt)&&!/この写真で探す/.test(g.txt),'★★★側面の写真・「この写真で探す」は無い（写真の口はカメラと保存した写真の2つ）');
  /* 8.265 保存した写真から選ぶ。 */
  const l=await p.evaluate(()=>{ const f=$('dpPhFileL'); let n=0,m=0; f.click=()=>{ n++; }; const g=$('dpPhFileF'); g.click=()=>{ m++; };
    $('dpPhPick').click(); delete f.click; delete g.click;
    return { n, m, cap:f.hasAttribute('capture'), acc:f.getAttribute('accept'), inBox:!!f.closest('#dpPhBox'), w:document.documentElement.scrollWidth<=window.innerWidth }; });
  ok(l.n===1&&l.m===0&&l.cap===false&&l.acc==='image/*','★★★「保存した写真から選ぶ」はカメラを指定しない口を開く（写真の一覧が出る）');
  ok(l.inBox===false&&l.w,'★★写真の一覧の口も閉じている欄の外・横にはみ出さない');
  await p.evaluate(()=>dpPhGo());
  ok(/先に箱の正面を撮ってください/.test(await p.textContent('#dpPhNote')),'写真が無いうちは探さない');
  /* カメラをやめた（写真なし）ときは何も起きない。 */
  const c=await p.evaluate(()=>{ $('dpPhFileF').dispatchEvent(new Event('change')); return { box:$('dpPhBox').style.display, n:window.__photo.length }; });
  ok(c.box==='none'&&c.n===0,'★カメラをやめたら何も起きない（欄も開かない・探さない）');
}

console.log('=== ② 撮ったらそのまま探す（確認は挟まない）===');
{
  await shoot(2000,1500);
  await p.waitForTimeout(400);
  const t=await p.evaluate(()=>({ n:window.__photo.length, imgs:(window.__photo[0]||{}).images||[], w:dpPh.imgs[0].w, h:dpPh.imgs[0].h, find:window.__find.slice(),
    box:$('dpPhBox').style.display, res:!!$('dpPhName'), retry:$('dpPhGo').style.display, thumb:$('dpPhThumbs').querySelectorAll('img').length, busy:dpPh.busy }));
  ok(t.n===1&&t.box===''&&t.res===true&&t.busy===false,'★★★撮っただけで /photo-id に送り、結果まで出る（ボタンは押していない）');
  ok(t.imgs.length===1&&t.imgs[0].slice(0,4)==='/9j/','★★★送る写真は正面の1枚（JPEG・base64）');
  ok(t.w===1024&&t.h===768,'★★長い辺 1024px に縮める（2000×1500 → 1024×768）');
  ok(t.thumb===1&&t.retry==='none','撮った写真を小さく見せる・「もう一度探す」は出さない（うまくいったとき）');
  ok(t.find.length===1&&/Jujutsu Kaisen/.test(t.find[0].q)&&/Satoru Gojo/.test(t.find[0].q)&&/Figure/.test(t.find[0].q),'★カテゴリ候補を getCategorySuggestions（pj-sync /ebay/cat/find）で聞く');
}

console.log('=== ③ 読めた内容と似た出品を並べる（自動では決めない）===');
{
  const t=await p.evaluate(()=>({ name:$('dpPhName').value, brand:$('dpPhF_brand').value, chara:$('dpPhF_chara').value, txt:$('dpPhRes').textContent,
    picks:document.querySelectorAll('input[name="dpPhPick"]').length, pickOn:document.querySelectorAll('input[name="dpPhPick"]:checked').length,
    cats:[...document.querySelectorAll('input[name="dpPhCat"]')].map((x)=>x.parentNode.textContent),
    catOn:document.querySelectorAll('input[name="dpPhCat"]:checked').length, links:[...document.querySelectorAll('#dpPhRes a')].map((a)=>a.href), dpName:$('dpName').value }));
  ok(t.name==='呪術廻戦 Luminasta 五条悟'&&t.brand==='SEGA'&&t.chara==='Satoru Gojo','★★★読めた内容（日本語の商品名）と5項目を、直せる欄に入れる');
  ok(/セガ/.test(t.txt)&&/プライズ はい/.test(t.txt)&&/全高約18cm/.test(t.txt)&&/箱の文字/.test(t.txt),'★メーカー・プライズ・大きさ・箱の文字も見せる');
  ok(t.picks===2&&/\$24\.99/.test(t.txt)&&/カテゴリ 261068/.test(t.txt)&&t.links.some((u)=>/itm\/1/.test(u)),'★★★似た出品（タイトル・値段・カテゴリ・eBay へのリンク）を並べる');
  ok(t.pickOn===0&&t.catOn===0&&t.dpName==='','★★★自動では決めない（出品も カテゴリも選ばれていない・まだ ① に入れない）');
  ok(t.cats.length===3&&/261068/.test(t.cats[0])&&/似た出品 1件・eBay の候補/.test(t.cats[0])&&/99999/.test(t.cats.join('|')),'★★カテゴリ：似た出品に多いもの＋ eBay の候補（同じ番号は1つ）');
  await p.evaluate(()=>dpPhUse());
  ok(/カテゴリを選んでください/.test(await p.textContent('#dpPhNote')),'カテゴリを選ぶまで決めない');
}

console.log('=== ④ 選ぶ・直す →「これで決める」 ===');
{
  /* 2つ目の出品（Ver. B）を参考に選ぶと、そのカテゴリ（158666）にそろう → 人が 99999（未登録）に選び直す。版を直す。 */
  await p.check('input[name="dpPhPick"][value="1"]');
  const c1=await p.evaluate(()=>{ const x=document.querySelector('input[name="dpPhCat"]:checked'); return x?dpPh.cats[+x.value].code:''; });
  ok(c1==='158666','★選んだ出品のカテゴリにそろえる（あとで選び直せる）');
  const k99=await p.evaluate(()=>dpPh.cats.findIndex((c)=>c.code==='99999'));
  await p.check('input[name="dpPhCat"][value="'+k99+'"]');
  await p.fill('#dpPhF_variant','Ver. B');
  const ok1=await p.evaluate(()=>dpPhUse());
  await p.waitForTimeout(200);
  const t=await p.evaluate(()=>({ ok:true, nj:dp.noJan, jan:dp.jan, name:$('dpName').value, ten:$('dpTen').value, cat:$('dpCat').value, prize:$('bPrize').checked,
    add:window.__add.slice(), look:$('dpLook').textContent, box:$('dpPhBox').style.display, src:$('dpTenSrc').textContent }));
  console.log('   '+JSON.stringify({ key:t.nj&&t.nj.key, ten:t.ten, cat:t.cat }));
  ok(ok1===true&&t.jan===''&&/^NJ\d{14}$/.test(t.nj.key),'★★★JAN なしの品になる（重ならない番号 NJ＋14桁）');
  ok(t.name==='呪術廻戦 Luminasta 五条悟','★★商品名（日本語）に入れる');
  ok(/Jujutsu Kaisen/.test(t.ten)&&/Satoru Gojo/.test(t.ten)&&/Ver\. B/.test(t.ten)&&/Luminasta/.test(t.ten)&&/SEGA/i.test(t.ten)&&t.ten.length<=80&&!/\bNew\b/.test(t.ten),
     '★★★英題は今のフィギュアの組み立て（選んで直した5項目から・80字以内）');
  ok(/箱の写真/.test(t.src),'どこから作ったかを出す（箱の写真で選んだ5項目から・要確認）');
  ok(t.add.filter((x)=>x.code==='99999').length===1&&!t.add.some((x)=>x.code==='158666'||x.code==='261068')&&t.cat==='99999','★★登録していないカテゴリは pj-sync に登録して（必須の項目を取る）選ぶ');
  ok(t.prize===true,'★★★プライズ品の注意書き（bPrize）は入');
  ok(/JAN なし/.test(t.look)&&t.box==='none','①に「JAN なし（箱の写真で探した品）」と出す・写真で探す欄は閉じる');
  ok(t.nj.pick&&/Ver\. B/.test(t.nj.pick.title),'参考にした出品を控える');
}

console.log('=== ⑤ 行を作る：SKU・EAN／UPC ===');
{
  await p.fill('#dpCost','1200');
  const t=await p.evaluate(()=>{ const r=dpBuildRow(); if(typeof r==='string')return { err:r };
    const o=dpCols(r);
    return { sku:r.sku, jan:r.jan, nj:r.noJan, ean:o['C:EAN']||o['*C:EAN'], upc:o['C:UPC']||o['*C:UPC'], mpn:o['C:MPN'], title:r.titleEn, key:dp.noJan.key, desc:/プライズ|prize/i.test(r.descHtml||csvDescFor(r)) }; });
  console.log('   '+JSON.stringify(t));
  ok(!t.err&&new RegExp('^D-'+t.key+'-N-\\d{10}$').test(t.sku),'★★★SKU は D-NJ<14桁>-N-<日時>（JAN・ASIN の SKU とぶつからない）');
  ok(t.jan===''&&t.nj===true,'★行は JAN なしの印');
  ok(t.ean==='Does not apply'&&t.upc==='Does not apply','★★★EAN／UPC は「Does not apply」');
  ok(t.desc,'プライズ品の注意書きが出品文に入る');
  const t2=await p.evaluate(()=>{ const r=dpBuildRow(); return r.sku; });
  ok(t2===t.sku,'作り直しても同じ SKU（番号は変えない）');
}

console.log('=== ⑥ JAN を読めば JAN ありの今の流れに戻る ===');
{
  await p.evaluate((j)=>dpLookGo(j),ARE);
  await p.waitForTimeout(300);
  const t=await p.evaluate(()=>({ nj:dp.noJan, jan:dp.jan, look:window.__look.slice(), name:$('dpName').value }));
  ok(t.nj===null&&t.jan.length===13&&t.look.length===1,'★★JAN を読んだら「写真で探した品」はやめて、いつもどおり引く');
  await p.fill('#dpCost','1500');
  const r=await p.evaluate(()=>{ const r=dpBuildRow(); return typeof r==='string'?{ err:r }:{ sku:r.sku, nj:!!r.noJan, ean:(dpCols(r)['C:EAN']||'') }; });
  ok(/^D-B0ARETHA01-N-\d{10}$/.test(r.sku)&&!r.nj&&r.ean!=='Does not apply','★★★JAN ありの品の SKU・EAN は今までどおり');
}

console.log('=== ⑥の2 保存した写真から選んでも、そのまま探す（8.265）===');
{
  const n0=await p.evaluate(()=>{ dpPhClear(); return window.__photo.length; });
  await mkFile(1500,2000);
  await p.evaluate(()=>{ const dt=new DataTransfer(); dt.items.add(window.__file); const el=$('dpPhFileL'); el.files=dt.files; el.dispatchEvent(new Event('change')); });
  await p.waitForTimeout(400);
  const t=await p.evaluate(()=>({ n:window.__photo.length, h:(dpPh.imgs[0]||{}).h, res:!!$('dpPhName'), left:$('dpPhFileL').files.length }));
  ok(t.n===n0+1&&t.h===1024&&t.res===true,'★★★選んだ写真1枚を縮めて送り、結果まで出る');
  ok(t.left===0,'同じ写真をもう一度選べる（口を空に戻す）');
}

console.log('=== ⑦ 「新しい品を始める」で写真で探す欄も空に ===');
{
  await p.evaluate(()=>{ dpPh.imgs[0]={ url:'data:image/jpeg;base64,/9j/AA', b64:'/9j/AA', w:1, h:1 }; $('dpPhBox').style.display=''; dpReset(); });
  const t=await p.evaluate(()=>({ img:dpPh.imgs[0], box:$('dpPhBox').style.display, nj:dp.noJan||null }));
  ok(t.img===null&&t.box==='none'&&t.nj===null,'★新しい品を始めると、写真と JAN なしの印も空に');
}

console.log('=== ⑧ 探せなかったときだけ「もう一度探す」（同じ写真で）===');
{
  await p.evaluate(()=>{ window.__photo=[]; window.__pfail=true; });
  await shoot(1200,900);
  await p.waitForTimeout(400);
  const a=await p.evaluate(()=>({ n:window.__photo.length, note:$('dpPhNote').textContent, retry:$('dpPhGo').style.display, txt:$('dpPhGo').textContent, res:$('dpPhRes').innerHTML, busy:dpPh.busy, img:!!dpPh.imgs[0] }));
  ok(a.n===1&&/探せませんでした/.test(a.note)&&/混み合っています/.test(a.note)&&a.res===''&&a.busy===false,'★★探せなかったら理由を出す（結果は出さない）');
  ok(a.retry===''&&/もう一度探す/.test(a.txt)&&a.img,'★★★そのときだけ「もう一度探す」を出す（写真は持ったまま）');
  await p.evaluate(()=>{ window.__pfail=false; $('dpPhGo').click(); });
  await p.waitForTimeout(400);
  const b=await p.evaluate(()=>({ n:window.__photo.length, same:window.__photo[0].images[0]===window.__photo[1].images[0], res:!!$('dpPhName'), retry:$('dpPhGo').style.display }));
  ok(b.n===2&&b.same&&b.res&&b.retry==='none','★★★押すと同じ写真でもう一度探し、結果が出たらボタンは消える');
}

console.log('=== ⑨ 撮り直したら、前の写真の答えは使わない ===');
{
  await p.evaluate(()=>{ window.__photo=[]; window.__pdelay=500; window.__pname='前の写真の品'; });
  await shoot(1000,1000);
  await p.waitForTimeout(150);                         // 1枚目を探している途中で撮り直す
  await p.evaluate(()=>{ window.__pdelay=50; window.__pname='撮り直した品'; });
  await shoot(800,1600);
  await p.waitForTimeout(900);
  const t=await p.evaluate(()=>({ n:window.__photo.length, name:($('dpPhName')||{}).value, w:dpPh.imgs[0].w, h:dpPh.imgs[0].h, busy:dpPh.busy, note:$('dpPhNote').textContent }));
  console.log('   '+JSON.stringify(t));
  ok(t.n===2&&t.name==='撮り直した品'&&t.busy===false,'★★★撮り直した写真の結果だけを出す（あとから届いた前の写真の答えは出さない）');
  ok(t.w===512&&t.h===1024,'写真も撮り直した方（800×1600 → 512×1024）');
  await p.evaluate(()=>{ window.__pdelay=0; window.__pname=''; });
}

console.log('=== ⑩ 探している途中で「新しい品を始める」→ 届いた答えは出さない ===');
{
  await p.evaluate(()=>{ window.__photo=[]; window.__pdelay=300; });
  await shoot(1000,1000);
  await p.waitForTimeout(100);
  await p.evaluate(()=>dpReset(true));
  await p.waitForTimeout(600);
  const t=await p.evaluate(()=>({ box:$('dpPhBox').style.display, res:$('dpPhRes').innerHTML, img:dpPh.imgs[0], r:dpPh.res }));
  ok(t.box==='none'&&t.res===''&&t.img===null&&t.r===null,'★空にしたあとに届いた答えは使わない（欄は閉じたまま）');
  await p.evaluate(()=>{ window.__pdelay=0; });
}

T.done();
})();
