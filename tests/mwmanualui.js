/* 画面：在庫CSVに無い MW の品を手で足す（8.176）

   ・⚙「手動追加の商品を配信候補に含める」（mwManualOn）は既定 切・pj-sync に送る
   ・仕入れタブの「在庫CSVに無い MW の品を手で足す」：JAN・卸値（税抜）・最低購入数・在庫数（任意）・機種・メモ
   ・足す → POST /mw/manual → 結果（ASIN・候補に入ったか）→ 一覧
   ・一覧：卸値・最低購入数・在庫・ASIN（無ければ理由）・状態の理由・メモ／停止・再開・削除 */
const { harness } = require('./lib');
const T = harness('画面：在庫CSVに無い MW の品の手動追加（8.176）');
const ok = T.ok;
(async()=>{
const p=await T.open();
p.on('dialog',async d=>{ await d.accept(); });
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__post=[]; window.__rows=[];
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/mw\/manual\/state/.test(url)){ window.__post.push({ path:'state', body });
      window.__rows.forEach((r)=>{ if(r.jan===body.jan){ r.state=body.state; r.why=body.state==='on'?'配信候補に入っています':'停止中'; } });
      return res({ ok:true, row:window.__rows[0] }); }
    if(/\/mw\/manual\/del/.test(url)){ window.__post.push({ path:'del', body });
      window.__rows=window.__rows.filter((r)=>r.jan!==body.jan); return res({ ok:true }); }
    if(/\/mw\/manual/.test(url)&&String(o.method||'GET')==='POST'){ window.__post.push({ path:'add', body });
      const row={ jan:body.jan, wholesale:3300, moq:5, stock:130, kishu:'P5', memo:body.memo, state:'on', live:false, csv_at:'',
        asin:'B0FZFORM01', amz_name:'FZ: Formation Z 数量限定版 PS5', asin_err:'', amz_price:9800, amz:true,
        why:'⚙「手動追加の商品を配信候補に含める」が切' };
      window.__rows=[row]; return res({ ok:true, row }); }
    if(/\/mw\/manual/.test(url))return res({ ok:true, on:false, rows:window.__rows });
    if(/sync\.example/.test(url))return res({ ok:true });
    return real(u,i);
  };
  switchTab('F'); syncRole='admin'; roleApply();
});
await p.waitForTimeout(100);

console.log('=== ① ⚙ ===');
{
  const t=await p.evaluate(()=>({ on:$('mwManualOn').checked, chk:ADV_SUBCHK.indexOf('mwManualOn')>=0,
    box:!!$('mwManBox'), toc:$('mwManBox').getAttribute('data-toc'), adm:/cfgprice/.test($('mwManBox').className) }));
  ok(t.on===false&&t.chk,'★★★⚙「手動追加の商品を配信候補に含める」は既定 切・pj-sync にも送る');
  ok(t.box&&t.toc==='手動追加（MW）'&&t.adm,'仕入れタブに入口（目次に出る・管理者だけ）');
}

console.log('=== ② 足す ===');
{
  await p.evaluate(()=>{ $('mwManJan').value='123'; $('mwManCost').value='3300'; mwManAddGo(); });
  let n=await p.evaluate(()=>({ note:$('mwManNote').textContent, k:window.__post.length }));
  ok(/JAN/.test(n.note)&&n.k===0,'JAN の形が違えば送らない');
  await p.evaluate(()=>{ $('mwManJan').value='4571442048159'; $('mwManCost').value=''; mwManAddGo(); });
  n=await p.evaluate(()=>({ note:$('mwManNote').textContent, k:window.__post.length }));
  ok(/卸値/.test(n.note)&&n.k===0,'卸値が無ければ送らない');
  await p.evaluate(()=>{ $('mwManJan').value='4571442048159'; $('mwManCost').value='3300'; $('mwManMoq').value='5';
    $('mwManStock').value='130'; $('mwManKishu').value='P5'; $('mwManMemo').value='MW サイトで確認'; mwManAddGo(); });
  await p.waitForTimeout(200);
  const t=await p.evaluate(()=>({ b:window.__post[0], note:$('mwManNote').textContent, list:$('mwManList').textContent, jan:$('mwManJan').value, moq:$('mwManMoq').value }));
  ok(t.b&&t.b.path==='add'&&t.b.body.jan==='4571442048159'&&t.b.body.wholesale==='3300'&&t.b.body.moq==='5'&&t.b.body.stock==='130'&&t.b.body.kishu==='P5'&&t.b.body.memo==='MW サイトで確認','★送る：JAN・卸値・最低購入数・在庫数・機種・メモ');
  ok(/…8159 を足しました/.test(t.note)&&/B0FZFORM01/.test(t.note)&&/切/.test(t.note),'結果：ASIN と、候補に入ったか（⚙が切なら切と出す）');
  ok(t.jan===''&&t.moq==='1','入れた欄を空にする');
  ok(/卸値 ¥3,300（税抜）・最低購入数 5・在庫 130・機種 P5/.test(t.list)&&/ASIN B0FZFORM01/.test(t.list)&&/Amazon 本体あり/.test(t.list)&&/メモ：MW サイトで確認/.test(t.list),'一覧：卸値・最低購入数・在庫・ASIN・メモ');
}

console.log('=== ③ 停止・再開・削除 ===');
{
  await p.evaluate(()=>mwManState('4571442048159','off'));
  await p.waitForTimeout(150);
  let t=await p.evaluate(()=>({ b:window.__post[1], list:$('mwManList').textContent, note:$('mwManNote').textContent }));
  ok(t.b.path==='state'&&t.b.body.state==='off'&&/停止中/.test(t.list)&&/再開/.test(t.list),'停止（一覧は「再開」のボタンに）');
  await p.evaluate(()=>mwManState('4571442048159','on'));
  await p.waitForTimeout(150);
  await p.evaluate(()=>mwManDel('4571442048159'));
  await p.waitForTimeout(150);
  t=await p.evaluate(()=>({ b:window.__post[3], list:$('mwManList').textContent }));
  ok(t.b.path==='del'&&/まだありません/.test(t.list),'削除（確かめてから）');
}
await T.done();
})();
