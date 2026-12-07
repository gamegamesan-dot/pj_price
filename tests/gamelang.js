/* 画面：英題の言語と Region Code（8.194・カジの報告）／MW 候補の「未調査」と「調べられなかった」

   起きたこと①：MW の商品名に「英語版」とある MLB The Show 25（PS5）の英題が「Japanese Ver.」になった。
   ・商品名・MW の備考に 英語版／アジア版／English など → English Ver.。中国語版・韓国版・海外版など、または JAN が日本でない → 版の言葉を付けない
   ・どれも無ければ今までどおり Japanese Ver.。Region Code は日本版だけ NTSC-J (Japan)（日本版でない行は空）
   ・前に作った英題：まだ出品していない行は直す。出品済みの行は eBay を変えず、件数と ItemID を出す（Revise が要る）
   起きたこと②：相場を調べられなかった行（err）も「未調査」に数えていたので、押しても減らなかった
   **出品はしない**。pj-sync への通信はすべて作り物。 */
const { harness } = require('./lib');
const T = harness('画面：英題の言語と Region Code・相場の未調査（8.194）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:390, height:844 });
p.on('dialog',async d=>{ await d.accept(); });

console.log('=== ① 言語の判定と英題 ===');
{
  const t=await p.evaluate(()=>{
    const L=(ja,note,jan)=>csvLangOf({ titleJa:ja, mwNote:note||'', jan:jan||'4988601009973' });
    const g=(lang)=>gameTitleFrom(false,'PS5','MLB The Show 25',false,{ isNew:true, lang:lang }).text;
    return { en:L('MLB The Show 25 英語版 - PS5'), asia:L('ソフト','アジア版（日本語対応）'), eng:L('Some Game (English)'),
      kr:L('ソフト 韓国版'), us:L('ソフト','','0710425597599'), jp:L('聖剣伝説2 - PS4'), jp2:L('ソフト','初回特典付き'),
      tEn:g('en'), tFor:g('foreign'), tJp:g('') };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.en==='en'&&t.asia==='en'&&t.eng==='en','★英語版・アジア版（MW の備考）・English → en');
  ok(t.kr==='foreign'&&t.us==='foreign','韓国版・JAN が日本でない → 海外の版');
  ok(t.jp===''&&t.jp2==='','★どれも無ければ日本版（今までどおり）');
  ok(t.tEn==='PS5 MLB The Show 25 English Ver. Japan Import New','★★★英語版 → 「English Ver.」');
  ok(t.tFor==='PS5 MLB The Show 25 Japan Import New','海外の版 → 版の言葉を付けない');
  ok(t.tJp==='PS5 MLB The Show 25 Japanese Ver. Japan Import New','★日本版 → 今までどおり「Japanese Ver.」');
}

console.log('=== ② MW の行：英題を作る・Region Code ===');
{
  const t=await p.evaluate(()=>{
    const mk=(id,ja,note,jan)=>({ id, src:'mw', sku:'', jan, asin:'', titleJa:ja, titleEn:'', cat:'139973', condId:1000, qty:1, cost:3000, weight:150,
      pics:[], dropship:true, buySource:'mw', mwKishu:'PS5', mwNote:note, specs:{ platform:'Sony PlayStation 5', publisher:'', genre:'', year:'', gameName:'' }, descHtml:'<p>x</p>' });
    const a=mk('m1','MLB The Show 25 英語版 - PS5','', '0710425597599'), b=mk('m2','ソフト - PS5','', '4988601009973');
    csvApplyName(a,'MLB The Show 25'); csvApplyName(b,'Some Game');
    return { a:a.titleEn, b:b.titleEn, ra:csvRowFor(a)['C:Region Code'], rb:csvRowFor(b)['C:Region Code'] };
  });
  console.log('   '+JSON.stringify(t));
  ok(/English Ver\./.test(t.a)&&!/Japanese/.test(t.a),'★★MW の商品名に「英語版」→ 英題は English Ver.（英題の一括作成と同じ道）');
  ok(t.ra==='','★Region Code：日本版でない行は NTSC-J にしない（空）');
  ok(/Japanese Ver\./.test(t.b)&&t.rb==='NTSC-J (Japan)','日本版は今までどおり（Japanese Ver.・NTSC-J）');
}

console.log('=== ③ 前に作った英題を直す・出品済みは数える ===');
{
  const t=await p.evaluate(()=>{
    const mk=(id,ja,note,jan,ten,item)=>({ id, src:'mw', sku:item?('W-'+jan):'', jan, titleJa:ja, mwNote:note, titleEn:ten, itemId:item||'', cat:'139973', condId:1000, qty:1,
      cost:3000, weight:150, pics:[], specs:{ platform:'Sony PlayStation 5' }, descHtml:'<p>x</p>' });
    csvList.length=0;
    csvList.push(mk('a','MLB The Show 25 英語版 - PS5','','4988601000001','PS5 MLB The Show 25 Japanese Ver. Japan Import New',''));
    csvList.push(mk('b','ソフト 韓国版 - PS5','','4988601000002','PS5 Some Game Japanese Ver. Japan Import New',''));
    csvList.push(mk('c','ソフト - PS5','アジア版','4988601000003','PS5 Other Game Japanese Ver. Japan Import New','256711112222'));
    csvList.push(mk('d','ソフト - PS5','','4988601000004','PS5 Japan Game Japanese Ver. Japan Import New',''));
    csvSaveList(); switchTab('D'); csvRender();
    return { a:csvRowById('a').titleEn, b:csvRowById('b').titleEn, c:csvRowById('c').titleEn, d:csvRowById('d').titleEn,
      note:$('csvLangNote').textContent, shown:$('csvLangNote').style.display!=='none' };
  });
  console.log('   '+JSON.stringify(t));
  ok(t.a==='PS5 MLB The Show 25 English Ver. Japan Import New','★★まだ出品していない英語版の行は English Ver. に直す');
  ok(t.b==='PS5 Some Game Japan Import New','海外の版は Japanese Ver. を外す');
  ok(t.c==='PS5 Other Game Japanese Ver. Japan Import New','★出品済みの行は eBay の英題を変えない');
  ok(t.d==='PS5 Japan Game Japanese Ver. Japan Import New','日本版はそのまま');
  ok(t.shown&&/日本版でないゲームの行 3件（英語版・アジア版 2・ほかの海外の版 1）/.test(t.note)&&/まだ出品していない 2行/.test(t.note)&&/出品済みで eBay の英題が「Japanese Ver.」のまま 1行/.test(t.note)&&/256711112222/.test(t.note),'★★件数と、Revise が要る ItemID を出す');
}

console.log('=== ④ MW 候補：調べられなかった行は「未調査」に数えない・理由を出す ===');
{
  const t=await p.evaluate(()=>{
    const base={ sha:'M200', idx:0, kishu:'PS5', name:'x', list_price:8000, cond:'新品', wholesale:3000, stock:9, note:'', ship_days:0, asin:'B0TEST0001', amz_low:0, pics_ok:0 };
    mwRows=[ Object.assign({},base,{ jan:'4988601000011' }),
             Object.assign({},base,{ jan:'4988601000012', mkt_at:'2026-12-07T00:00:00Z', mkt_err:'browse_429' }),
             Object.assign({},base,{ jan:'4988601000013', mkt_at:'2026-12-07T00:00:00Z', mkt_err:'bad_gtin' }) ];
    mwListRender();
    const kc=$('mwKindCount').textContent, box=$('mwErrBox');
    const j=[mwMktJudge(mwRows[0],mwRec(mwRows[0])).k, mwMktJudge(mwRows[1],mwRec(mwRows[1])).k];
    /* 調べ終わった（残り0）のに控えが無い行 → 理由つきの err。 */
    const n=mwMktLeftMark();
    const after=mwMktJudge(mwRows[0],mwRec(mwRows[0]));
    return { kc, box:box?box.textContent:'', j, n, after:after.k, err0:mwRows[0].mkt_err, html:mwMktHtml(mwRows[1],mwRec(mwRows[1])) };
  });
  console.log('   '+JSON.stringify({ kc:t.kc, j:t.j, n:t.n, after:t.after }));
  ok(/未調査 1件/.test(t.kc)&&/調べられなかった 2件/.test(t.kc),'★★調べられなかった行は「未調査」に数えない（別の区分）');
  ok(/eBay の検索が HTTP 429 を返しました/.test(t.box)&&/JAN が13桁ではない/.test(t.box),'理由ごとの件数を出す');
  ok(/調べられませんでした：eBay の検索が HTTP 429/.test(t.html),'行にも理由（日本語）');
  ok(t.j[0]==='none'&&t.j[1]==='err','mwMktJudge：控えが無い＝none・失敗＝err（今までどおり）');
  ok(t.n===1&&t.after==='err'&&/調べる対象に入っていません/.test(t.err0),'★調べ終わっても控えが無い行は、理由をつけて err にする');
}

console.log('=== ⑤ 外の作業が使う ID・関数はそのまま ===');
{
  const s=await p.evaluate(()=>({
    uniq:['csvMwLoad','csvMwMkt','mwPicIn','mwPicTake','csvMwPush','csvGenAll','csvExport','csvOsAll','csvOsOnly'].every((id)=>document.querySelectorAll('#'+id).length===1),
    fns:['csvDeleteRows','csvPageGo','csvSaveList','mwMktJudge','mwRec','mwPicNgOf'].every((f)=>typeof window[f]==='function') }));
  ok(s.uniq&&s.fns,'csvMwMkt・mwMktJudge などはそのまま');
}

await T.done();
})();
