/* 画面：CSV の StoreCategory 列（8.214・eBay ストアのストアカテゴリの振り分け・カジの依頼 12/11）
   ・新規出品の CSV（csvRowFor）と、カタログ（EPID）の CSV（csvNewBuild）に StoreCategoryID を入れる
   ・決まりは shared/storecat.js の1か所（pj-sync も同じ）。決まらない品は空（eBay の Other items のまま）
   **出品はしない**（行を作って中身を見るだけ）。 */
const { harness } = require('./lib');
const T = harness('画面：CSV の StoreCategory 列（8.214）');
const ok = T.ok;
(async()=>{
const p=await T.open();
const r=await p.evaluate(()=>{
  const row=(o)=>Object.assign({ id:'x', asin:'B000000001', cat:'139973', titleEn:'Test Game Nintendo Switch Japan', condId:1000, qty:1, pics:[], descHtml:'', specs:{} }, o);
  const v=(o)=>csvRowFor(row(o))['StoreCategory'];
  return {
    sw:v({ specs:{ platform:'Nintendo Switch' } }),
    sw2:v({ titleEn:'Mario Kart World Nintendo Switch 2 Japan', specs:{ platform:'Nintendo Switch' } }),
    one2:v({ titleEn:'1-2-Switch Nintendo Switch Japan', specs:{ platform:'Nintendo Switch' } }),
    ps5:v({ specs:{ platform:'Sony PlayStation 5' } }),
    ps4:v({ specs:{ platform:'Sony PlayStation 4' } }),
    ds:v({ specs:{ platform:'Nintendo 3DS' } }),
    oth:v({ specs:{ platform:'Sony PlayStation 3' } }),
    fig:v({ cat:'261068', titleEn:'Banpresto Figure', specs:{ brand:'Banpresto' } }),
    acc:['171831','117042','171837','171858','171814','171821'].map((c)=>v({ cat:c, titleEn:'Case for Nintendo Switch', specs:{} })),
    fig2:v({ cat:'262324', titleEn:'Gundam Figure', specs:{} }),
    keep:v({ cat:'108857', titleEn:'Music Item', specs:{} }),
    accHead:csvHeadFor('171831').split(',').indexOf('StoreCategory')>=0,
    head:csvHeadFor('139973').split(',').indexOf('StoreCategory')>=0,
    newHead:csvNewHead().indexOf('StoreCategory')>=0,
    shared:typeof PJ_STORECAT==='object'&&PJ_STORECAT.IDS.ps5==='54855580012',
  };
});
console.log('   '+JSON.stringify(r));
ok(r.shared,'shared/storecat.js を読み込んでいる（pj-sync と同じ決まり）');
ok(r.head&&r.newHead,'★CSV の列に StoreCategory がある（新規・カタログ）');
ok(r.sw==='27180643012'&&r.ps5==='54855580012'&&r.ps4==='5858933012'&&r.ds==='3855291012','★★★Platform で Switch／PS5／PS4／3DS');
ok(r.sw2==='54855579012'&&r.one2==='27180643012','★★★タイトルに Switch 2 → Switch 2（1-2-Switch は Switch 2 にしない）');
ok(r.oth==='54855581012','★★ほかの機種は Other Games');
ok(r.fig==='3210253012','★★フィギュアのカテゴリは Figures');
ok(r.acc.every((x)=>x==='3859910012'),'★★★周辺機器の6カテゴリは Accessories（3859910012）');
ok(r.fig2==='3210253012'&&r.keep==='','★★262324 は Figures・108857 などは空（触らない）');
ok(r.accHead,'周辺機器のカテゴリの CSV にも StoreCategory 列がある');
await T.done();
})();
