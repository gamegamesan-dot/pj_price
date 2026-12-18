/* 画面：eBay の無料枠と今月の出品手数料（8.241・カジの依頼・12/18）

   ・eBay タブの上（有在庫｜無在庫の下）に「A 指定カテゴリ ○件／10,000　B 全カテゴリ ○件／1,000　今月の出品手数料 $○」
   ・開いたとき GET /ebay/caps（10分に1回まで）。［今月の手数料を eBay から読む］で GET /ebay/fees?month=（今月・太平洋時間）
   ・B が 900件を超えたら赤で「Premium の検討の目安」
   ・作業者の端末には出さない・読みに行かない
   **pj-sync・eBay には通信しない**（通信は作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：eBay の無料枠と今月の出品手数料（8.241）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__get=[];
  window.__caps={ ok:true, a:1234, b:456, c:12, n:1702, auc:3, cap_a:10000, cap_b:1000, warn_b:900, scan:'2026-12-12T00:00:00.000Z',
    by:{ A:{ 'Video Games & Consoles > Video Games':1200, 'Collectibles':34 }, B:{ 'Toys & Hobbies':400, 'Video Games & Consoles > Video Game Consoles':56 }, C:{ 'Music':10, 'カテゴリが分からない':2 } },
    src:{ store_cat:1500, ship_cat:150, direct_list:40, none:12 }, fee:{ month:'2026-12', at:'2026-12-18T00:00:00Z', insertion:0.56, n_insertion:2, n_free:1396, total:31.31 } };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  window.fetch=async(u,i)=>{
    const url=String(u);
    window.__get.push(url.replace(/^https:\/\/sync\.example/,''));
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/ebay\/caps$/.test(url))return res(window.__caps);
    if(/\/ebay\/fees\?month=/.test(url))return res({ ok:true, month:/month=([\d-]+)/.exec(url)[1], n:3,
      sums:{ insertion:0.56, store:30.75, promoted:0, other:0, total:31.31 }, counts:{ insertion:2, insertion_free:1396, store:1, promoted:0, other:0 },
      insertion:[{ item_id:'168900000001', title:'Pokemon Game', at_jst:'2026-12-06 12:00', usd:0.28 },{ item_id:'168900000002', title:'Figure Two', at_jst:'2026-12-06 12:05', usd:0.28 }],
      store:[{ at_jst:'2026-12-01 19:12', desc:'Store (Basic) Subscription Fee', usd:30.75 }] });
    return res({ ok:true });
  };
  syncRole='admin';
});

console.log('=== ① eBay タブを開くと無料枠を読む ===');
await p.evaluate(()=>{ EB_FEE.at=0; switchTab('A'); });
await p.waitForFunction(()=>/1,234/.test($('ebFeeLine').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ vis:getComputedStyle($('ebFeeBar')).display, line:$('ebFeeLine').textContent.replace(/\s+/g,' '), g:window.__get.slice(),
    pos:$('ebTopBar').compareDocumentPosition($('ebFeeBar')) }));
  console.log('   '+t.line);
  ok(t.vis!=='none','★★★eBay タブに帯が出る');
  ok((t.pos&4)!==0,'有在庫｜無在庫の切り替えの下');
  ok(/A 指定カテゴリ 1,234件／10,000/.test(t.line)&&/B 全カテゴリ 456件／1,000/.test(t.line),'★★★「A 指定カテゴリ ○件／10,000　B 全カテゴリ ○件／1,000」の形');
  ok(/今月の出品手数料 \$0\.56（2件・無料枠で出した 1,396件・2026-12）/.test(t.line),'★★★今月の出品手数料（前に読んだ合計の控え・お金がかかった件数と無料の件数）');
  ok(/C 分からない 12件/.test(t.line),'分からない（C）の件数も小さく出す');
  ok(t.g.filter((u)=>u==='/ebay/caps').length===1&&!t.g.some((u)=>/\/ebay\/fees/.test(u)),'★★★開いたときは /ebay/caps だけ（eBay を呼ぶ /ebay/fees は押したときだけ）');
}
await p.evaluate(()=>{ switchTab('W'); switchTab('A'); });
await p.waitForTimeout(300);
ok(await p.evaluate(()=>window.__get.filter((u)=>u==='/ebay/caps').length===1),'タブを行き来しても10分は読み直さない');
await p.evaluate(()=>switchTab('W'));
ok(await p.evaluate(()=>getComputedStyle($('ebFeeBar')).display!=='none'),'無在庫（MW）の側にも出る');
await p.evaluate(()=>switchTab('E'));
ok(await p.evaluate(()=>getComputedStyle($('ebFeeBar')).display==='none'),'ほかのタブには出さない');
await p.evaluate(()=>switchTab('A'));

console.log('=== ② 今月の手数料を eBay から読む ===');
await p.click('#ebFeeMonBtn');
await p.waitForFunction(()=>/Pokemon Game/.test($('ebFeeDetail').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ g:window.__get.slice(), d:$('ebFeeDetail').textContent.replace(/\s+/g,' '), line:$('ebFeeLine').textContent.replace(/\s+/g,' '),
    m:ebFeeMonth() }));
  console.log('   '+t.d.slice(0,200));
  ok(t.g.indexOf('/ebay/fees?month='+t.m)>=0&&/^20\d{2}-\d{2}$/.test(t.m),'★★★GET /ebay/fees?month=今月（太平洋時間）');
  ok(/出品手数料 \$0\.56（2件・無料枠で出した 1,396件）/.test(t.d)&&/ストアの月額 \$30\.75/.test(t.d)&&/プロモーテッドリスティング \$0\.00/.test(t.d)&&/そのほか \$0\.00/.test(t.d),'★★★種類ごとの合計');
  ok(/2026-12-06 12:00 168900000001 \$0\.28 Pokemon Game/.test(t.d),'★★★出品手数料の一覧（日時・ItemID・金額・英題）');
  ok(/今月の出品手数料 \$0\.56（2件・無料枠で出した 1,396件）/.test(t.line),'帯の「今月の出品手数料」も読んだ値にする');
  ok(/A：Video Games & Consoles > Video Games 1,200/.test(t.d)&&/C（分からない）：Music 10/.test(t.d),'カテゴリごとの内訳');
}

console.log('=== ③ B が 900件を超えたとき ===');
await p.evaluate(()=>{ window.__caps.b=905; });
await p.click('#ebFeeCapsBtn');
await p.waitForFunction(()=>/905/.test($('ebFeeLine').textContent),null,{timeout:5000});
ok(await p.evaluate(()=>/Premium の検討の目安/.test($('ebFeeLine').textContent)),'★★★B が 900件を超えたら赤で「Premium の検討の目安」');

console.log('=== ④ 作業者の端末 ===');
await p.evaluate(()=>{ window.__get=[]; syncRole='staff'; document.body.classList.add('staff'); EB_FEE.at=0; switchTab('W'); switchTab('A'); });
await p.waitForTimeout(300);
{
  const t=await p.evaluate(()=>({ g:window.__get.slice(), vis:getComputedStyle($('ebFeeBar')).display }));
  ok(t.vis==='none','★★★作業者の端末には出さない');
  ok(!t.g.some((u)=>/\/ebay\/(caps|fees)/.test(u)),'★★★作業者の端末からは読みに行かない');
}
await T.done();
})();
