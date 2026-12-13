/* 画面：日本語名の頭のブランドを優先・pj-sync で直した出品をリストの行にそろえる（8.221・カジの報告・12/13）

   ・スマホで出品した「DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット」が Brand「Good Smile Company」で出ていた
     （英題の API の Brand・Amazon のブランド欄＝販売元が、日本語名より先に入っていた）
   ・日本語名の頭にブランド名（表にあるもの）がはっきり書いてあれば、それを Brand にする。英題の頭の前のブランドも直す
   ・pj-sync の item fix で直した出品（GET /direct/fixes）を、同じ ItemID の出品リストの行の英題と Brand にそろえる
     （売値・数量・配送には触らない・同じ直しは1回だけ）
   **実際の出品はしない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：日本語名の頭のブランド・直した出品をそろえる（8.221）');
const ok = T.ok;
const JAN='4595985300635', NAME='DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット';
const OLD_T='Good Smile Company Fist of the North Star Yuda & Rei Digaction Figure Japan';
const NEW_T='DIGACTION Fist of the North Star Yuda & Rei White Hair Figure Set Japan Import';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate((a)=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvTitleApi').value='';
  window.__fixes=[]; window.__calls=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u); window.__calls.push(url);
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/direct\/fixes/.test(url))return res({ ok:true, rows:window.__fixes });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  syncRole='admin'; roleApply();
  $('ebayDirectOn').checked=true; $('ebayDirectOn').dispatchEvent(new Event('change'));
  switchTab('P');
},{});

console.log('=== ① 日本語名の頭のブランド ===');
{
  const t=await p.evaluate((n)=>({ a:csvBrandLead(n), b:csvBrandLead('【ディグアクション】北斗の拳'), c:csvBrandLead('北斗の拳 DIGACTION'),
    d:(function(){ const sp={ brand:'Bandai Spirits' }; csvBrandLeadFix(sp,'バンダイ 一番くじ'); return sp.brand; })(),
    e:csvBrandFrom('DIGACTION 北斗の拳') }),NAME);
  ok(t.a==='DIGACTION'&&t.b==='DIGACTION','★★日本語名の頭の DIGACTION（かな書き・【】つきも）');
  ok(t.c==='','頭でなければ使わない（名前の途中のブランドは今までどおり）');
  ok(t.d==='Bandai Spirits','Bandai Spirits は Bandai で始まるのでそのまま');
  ok(t.e==='DIGACTION','ブランドの表に DIGACTION がある');
}

console.log('=== ② スマホで出品：英題の API が Good Smile Company でも DIGACTION ===');
{
  const t=await p.evaluate((a)=>{
    dpReset(true);
    dpJanSet(a.jan,false); dp.look={ ok:true, found:true, asin:'B0F1BSYZ8D', cls:{ brand:'グッドスマイルカンパニー(GOOD SMILE COMPANY)', manufacturer:'' } };
    $('dpName').value=a.name; $('dpCost').value='5000'; $('dpCond').value='N';
    dpCatOpts('261055'); $('dpCat').value='261055'; $('dpGram').value='300';
    $('dpTen').value=a.old;
    dp.title={ jan:a.jan, specs:{ brand:'Good Smile Company', series:'Fist of the North Star' } };
    dpMakeGo(); const r=dpRow();
    return { brand:r.specs.brand, amz:!!r.specs.brandAmz, title:r.titleEn, series:r.specs.series };
  },{ jan:JAN, name:NAME, old:OLD_T });
  console.log('   '+JSON.stringify(t));
  ok(t.brand==='DIGACTION'&&!t.amz,'★★★Brand は日本語名の頭の DIGACTION（英題の API・Amazon の Good Smile Company より先）');
  ok(t.title.indexOf('DIGACTION Fist of the North Star')===0&&t.title.indexOf('Good Smile')<0,'★★英題の頭の Good Smile Company も DIGACTION に');
  ok(t.series==='Fist of the North Star','ほかの項目（作品名）はそのまま');
  const t2=await p.evaluate(()=>{
    dpReset(true);
    dpJanSet('4549660000013',false); dp.look={ ok:true, found:true, cls:{ brand:'グッドスマイルカンパニー(GOOD SMILE COMPANY)' } };
    $('dpName').value='ねんどろいど 初音ミク'; $('dpCost').value='5000'; $('dpCond').value='N';
    dpCatOpts('261055'); $('dpCat').value='261055'; $('dpGram').value='300';
    $('dpTen').value='Good Smile Company Nendoroid Hatsune Miku Figure Japan';
    dp.title={ jan:'4549660000013', specs:{ brand:'Good Smile Company' } };
    dpMakeGo(); const r=dpRow(); return { brand:r.specs.brand, title:r.titleEn };
  });
  ok(t2.brand==='Good Smile Company'&&/^Good Smile Company Nendoroid/.test(t2.title),'頭にブランドが無い品（ねんどろいど）は今までどおり');
}

console.log('=== ③ 出品リスト（csvApplyFields）でも日本語名の頭が先 ===');
{
  const t=await p.evaluate((n)=>{ const r={ titleJa:n, specs:{} }; csvApplyFields(r,{ brand:'Good Smile Company', series:'Fist of the North Star' }); return r.specs.brand; },NAME);
  ok(t==='DIGACTION','★★英題の API の Brand より日本語名の頭の DIGACTION');
}

console.log('=== ④ pj-sync で直した出品を行にそろえる（GET /direct/fixes）===');
{
  const t=await p.evaluate((a)=>{
    csvList.push({ id:'fx1', titleJa:a.name, itemId:'880202091409', sku:'D-B0F1BSYZ8D-N-2612131502', titleEn:a.old, titleManual:true,
      price:89.99, qty:1, shipProfile:'W1000', cat:'261055',
      specs:{ brand:'Good Smile Company', brandAmz:true, aspects:{ Manufacturer:'Good Smile Company', Type:'Action Figure' } },
      dpSpec:{ Brand:'Good Smile Company', Character:'Yuda' } });
    csvList.push({ id:'fx2', titleJa:'別の品', itemId:'880202000001', titleEn:'Other', specs:{ brand:'Bandai' } });
    csvSaveList(); csvRender();
    const p0=csvList.find((x)=>x.id==='fx1').price;   // 画面の表示で計算し直した売値（直す前）
    window.__fixes=[{ item_id:'880202091409', title:a.nt, brand:'DIGACTION', old:['Good Smile Company'], at:'2026-12-13T09:00:00Z' }];
    return dpFixSync(true).then((n)=>{
      const r=csvList.find((x)=>x.id==='fx1'), o=csvList.find((x)=>x.id==='fx2');
      return { n, title:r.titleEn, brand:r.specs.brand, amz:!!r.specs.brandAmz, man:r.specs.aspects.Manufacturer, type:r.specs.aspects.Type,
        dB:r.dpSpec.Brand, dC:r.dpSpec.Character, price:r.price, p0, qty:r.qty, prof:r.shipProfile, other:o.titleEn+'|'+o.specs.brand,
        saved:JSON.stringify(csvList).indexOf(a.nt)>=0 };
    });
  },{ name:NAME, old:OLD_T, nt:NEW_T });
  console.log('   '+JSON.stringify(t));
  ok(t.n===1&&t.title===NEW_T&&t.brand==='DIGACTION'&&!t.amz,'★★★同じ ItemID の行の英題と Brand を直した値に');
  ok(t.man==='DIGACTION'&&t.dB==='DIGACTION'&&t.type==='Action Figure'&&t.dC==='Yuda','★★ほかの項目の Good Smile Company も直す・それ以外はそのまま');
  ok(t.price===t.p0&&t.qty===1&&t.prof==='W1000','★★★売値・数量・配送には触らない');
  ok(t.other==='Other|Bandai','別の ItemID の行は触らない');
  const t2=await p.evaluate(()=>{ const r=csvList.find((x)=>x.id==='fx1'); r.titleEn='手で直した英題'; return dpFixSync(true).then((n)=>({ n, title:r.titleEn })); });
  ok(t2.n===0&&t2.title==='手で直した英題','同じ直しは1回だけ（あとで手で直した英題を戻さない）');
  const t3=await p.evaluate(()=>{ window.__calls=[]; return dpFixSync(false).then((n)=>({ n, calls:window.__calls.filter((u)=>/direct\/fixes/.test(u)).length })); });
  ok(t3.calls===0,'10分に1回まで（force でなければ続けて聞かない）');
}

T.done();
})();
