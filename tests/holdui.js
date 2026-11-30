/* 画面：手で直した出品（自動で触らない）と、関税の高い種類の表（8.127・カジの依頼）

   ・⚙「販売連携の上限と印」に「手で直した出品（自動で触らない）」：ItemID を貼って登録（POST /hold/add）・
     登録した出品を見る（GET /hold）・外す（POST /hold/del）
   ・⚙「手数料・為替・関税などの計算の前提」に「アメリカの関税が高い種類」の表（dutyKinds）。pj-sync に渡して控える
   ・内容品の表の説明：⚙の行は初期値に重ねる */
const { harness } = require('./lib');
const T = harness('画面：手で直した出品と、関税の高い種類の表（8.127）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__post=[]; window.__sent=[];
  window.__hold={ ok:true, n:2, rows:[
    { item_id:'236000000001', note:'ポーチ 関税55%', at:'2026-11-30T04:10:00Z', known:true, sku:'W-4902370550401', qty:0, price:48.81, title:'HORI Pouch for Nintendo Switch', prof:'W2000-MW' },
    { item_id:'236000000002', note:'', at:'2026-11-30T04:10:00Z', known:false, sku:'', qty:null, price:null, title:'', prof:'' } ] };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url)){ if(body)window.__sent.push(body); return res({ ok:true, at:'', settings:{} }); }
    if(/\/hold\/add/.test(url)){ window.__post.push({ u:'add', body:body }); return res(window.__addRes||{ ok:true, n:body.ids.length, added:body.ids.length, same:0, unknown:0 }); }
    if(/\/hold\/del/.test(url)){ window.__post.push({ u:'del', body:body }); return res({ ok:true, removed:1 }); }
    if(/\/hold$/.test(url))return res(window.__hold);
    return real(u,i);
  };
  switchTab('G'); syncRole='admin'; roleApply();
  window.__confirm=0; window.confirm=()=>{ window.__confirm++; return true; };
  [].forEach.call(document.querySelectorAll('#tabCfg details:not(.exp)'),(d)=>{ if(!d.open){ d.setAttribute('data-cfgauto','1'); d.open=true; } });
});
await p.waitForTimeout(150);

console.log('=== ① ⚙の欄 ===');
{
  const t=await p.evaluate(()=>({ grp:$('holdIn').closest('details[data-cfgg]').getAttribute('data-cfgg'),
    text:$('holdIn').closest('details[data-cfgg]').textContent,
    dk:$('dutyKinds').value, dkPh:$('dutyKinds').getAttribute('placeholder'), dkGrp:$('dutyKinds').closest('details[data-cfgg]').getAttribute('data-cfgg'),
    dkText:$('dutyKinds').closest('details[data-cfgg]').textContent, shipText:$('shipKinds').closest('details[data-cfgg]').textContent,
    a:['holdIn','holdAddBtn','holdListBtn','dutyKinds'].map((id)=>$(id).closest('[data-cfgu]').__a).join() }));
  ok(t.grp==='sync'&&/手で直した出品（自動で触らない）/.test(t.text),'★★★⚙「販売連携の上限と印」に「手で直した出品（自動で触らない）」');
  ok(/数量を戻すこと・売値を変えること/.test(t.text)&&/欠品の数量0だけは続けます/.test(t.text),'★★何をしないか・欠品の数量0は続けることを書く');
  ok(t.dkGrp==='fee'&&t.dk===''&&t.dkPh==='171831|W2000-MW-POUCH|25|55|3','★★★「アメリカの関税が高い種類」の表（空なら初期値・例を薄く出す）');
  ok(/（アメリカの送料＋値上げ分）×（1−eBay の手数料率）≧ 売値×関税率＋手数料/.test(t.dkText)&&/落札手数料」＋「国際手数料/.test(t.dkText)&&/初期値に重ねます/.test(t.dkText)&&/専用の配送ポリシーで出ているときだけ/.test(t.dkText),
     '★★決まりの式・初期値に重ねること・pj-sync の動きを書く');
  ok(/ここに書いた行は初期値（ゲームソフト・カートリッジのみ・フィギュア）に重ねます/.test(t.shipText)&&!/空なら初期値/.test(t.shipText),
     '★★★内容品の表の説明：⚙の行は初期値に重ねる（行を足しても初期値は消えない）');
  ok(t.a==='false,false,false,false','★ぜんぶ「固定の設定」');
  const src=await p.evaluate(()=>document.documentElement.outerHTML);
  ok((src.match(/'dutyKinds'/g)||[]).length>=2,'★★表は、⚙を控える一覧と pj-sync に渡す一覧の両方に入れる');
  ok(await p.evaluate(()=>typeof PJ_DUTYRULE==='object'&&PJ_DUTYRULE.priceOf(PJ_DUTYRULE.parse('')['171831'],48.81)===59.58),'★★画面も同じ決まり（shared/dutyrule.js）を読む');
}

console.log('=== ② 表を書くと、控えて pj-sync に送る ===');
{
  await p.fill('#dutyKinds','171831|W2000-MW-POUCH|25|55|3\n999999|W2000-X|20|40|2'); await p.dispatchEvent('#dutyKinds','change');
  await p.waitForTimeout(900);
  const t=await p.evaluate(()=>({ cfg:JSON.parse(localStorage.getItem('pj:csvcfg:v1')||'{}').dutyKinds||'',
    sent:window.__sent.filter((b)=>JSON.stringify(b).indexOf('999999|W2000-X')>=0).length }));
  ok(/999999\|W2000-X\|20\|40\|2/.test(t.cfg),'★★この端末に控える');
  ok(t.sent>=1,'★★★pj-sync にも送る（自動の判定が同じ表を読む）');
}

console.log('=== ③ ItemID を貼って登録する ===');
{
  await p.evaluate(()=>{ if(document.activeElement&&document.activeElement.blur)document.activeElement.blur(); });
  await p.waitForTimeout(200);
  await p.click('#holdAddBtn'); await p.waitForTimeout(150);
  ok(/ItemID（9〜14桁の数字）を貼ってください/.test(await p.evaluate(()=>$('holdMsg').textContent))&&await p.evaluate(()=>window.__post.length)===0,
     '★空のまま押しても送らない');
  await p.fill('#holdIn','236000000001\n236000000002 236000000002、236000000003\nメモ 12345');
  await p.fill('#holdNote','ポーチ 関税55%');
  await p.evaluate(()=>{ document.activeElement.blur(); window.__addRes={ ok:true, n:3, added:2, same:1, unknown:1 }; });
  await p.waitForTimeout(150);
  await p.click('#holdAddBtn'); await p.waitForTimeout(300);
  const t=await p.evaluate(()=>({ post:window.__post, msg:$('holdMsg').textContent, inV:$('holdIn').value, box:$('holdBox').textContent, cf:window.__confirm }));
  console.log('   '+t.msg);
  ok(t.post.length===1&&t.post[0].u==='add'&&t.post[0].body.ids.join()==='236000000001,236000000002,236000000003'&&t.post[0].body.note==='ポーチ 関税55%',
     '★★★ItemID だけを拾って送る（重なり・短い数字は捨てる）。覚え書きも送る');
  ok(/3件を受け取りました（新しく登録 2・登録済み 1）/.test(t.msg)&&/まだ無い ItemID が 1件/.test(t.msg),'★★結果：新しく登録・登録済み・pj がまだ知らない番号の数');
  ok(t.inV===''&&/自動で触らない出品 2件/.test(t.box),'★登録したら欄を空にして、一覧を出し直す');
  ok(t.cf===0,'★確認の画面は出さない');
}

console.log('=== ④ 登録した出品を見る・外す ===');
{
  await p.click('#holdListBtn'); await p.waitForTimeout(250);
  const t=await p.evaluate(()=>({ rows:[...$('holdBox').lastElementChild.children].map((x)=>x.textContent.replace(/\s+/g,' ')),
    del:[...document.querySelectorAll('[data-hold-del]')].map((b)=>b.getAttribute('data-hold-del')) }));
  t.rows.forEach((r)=>console.log('   '+r));
  ok(/236000000001/.test(t.rows[0])&&/W-4902370550401/.test(t.rows[0])&&/数量 0/.test(t.rows[0])&&/\$48\.81/.test(t.rows[0])&&/W2000-MW/.test(t.rows[0])&&/〔ポーチ 関税55%〕/.test(t.rows[0]),
     '★★★行に、ItemID・SKU・数量・売値・配送ポリシー・覚え書き');
  ok(/pj の出品の取り込みにまだありません/.test(t.rows[1]),'★★pj が知らない ItemID はそう出す（番号のまちがいに気づける）');
  ok(t.del.join()==='236000000001,236000000002','★行ごとに「外す」');
  await p.evaluate(()=>{ window.__post=[]; });
  await p.click('[data-hold-del="236000000002"]'); await p.waitForTimeout(250);
  const d=await p.evaluate(()=>({ post:window.__post, msg:$('holdMsg').textContent }));
  ok(d.post.length===1&&d.post[0].u==='del'&&d.post[0].body.ids.join()==='236000000002'&&/外しました（236000000002）/.test(d.msg)&&/自動の処理の対象に戻ります/.test(d.msg),
     '★★★「外す」で POST /hold/del。自動の対象に戻ると出す');
}

console.log('=== ⑤ 作業者用のキーでは使えない ===');
{
  const t=await p.evaluate(async()=>{ window.__post=[]; syncRole='staff'; roleApply(); $('holdIn').value='236000000009';
    await holdAddGo(); await holdListGo(); await holdDelGo('236000000001');
    const r={ post:window.__post.length, msg:$('holdMsg').textContent }; syncRole='admin'; roleApply(); return r; });
  ok(t.post===0&&/管理者用のキーが必要/.test(t.msg),'★★★作業者用のキーでは、登録も一覧も外すのも送らない');
}
await T.done();
})();
