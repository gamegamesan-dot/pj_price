/* 画面：バリエーション出品（8.260・カジの依頼・2027/1/1）

   ・eBay タブ → 有在庫 →「バリエーション」。管理者だけ（作業者には出さない）
   ・売値は選択肢ごとに今の計算で出し、手で直せる（手で直した売値は、仕入れ値を変えても動かない）
   ・写真は選択肢ごとに複数枚まとめて。上げている途中でも、ほかの選択肢の写真を選べる
   ・⑤ 確かめる：足りないものは送る前に出す → 写真を eBay に預ける → POST /var/verify → 手数料の見込み・警告・エラー
   ・「違うソフト」は⚙が切のあいだ、出品のボタンを押せない
   ・中身を直したら、確かめ直すまで出品できない（確かめた中身と違うものを出さない）
   ・出品したもの：残り・売れた数・売値。直した所だけ、画面で見ていた残り（seen）と一緒に送る
   ・発送待ち・追跡番号の画面に、選ばれた選択肢の名前
   **eBay には何も送らない**（pj-sync への通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：バリエーション出品（8.260）');
const ok = T.ok;
const SHOT=process.env.PJ_SHOT||'';
(async()=>{
const p=await T.open();
await p.setViewportSize({ width:375, height:812 });
let dialogs=[], accept=true;
p.on('dialog',async d=>{ dialogs.push(d.message()); if(accept)await d.accept(); else await d.dismiss(); });
const shot=async(n)=>{ if(SHOT)await p.screenshot({ path:SHOT+'/'+n+'.png', fullPage:true }); };
await p.evaluate(()=>{
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  $('csvImgBase').value='https://img.example'; $('csvImgToken').value='tok';
  window.__c={ pics:[], verify:[], add:[], revise:[], look:[], del:[], up:0 }; window.__v={}; window.__a={}; window.__r={}; window.__list={ rows:[], drafts:[] }; window.__diff=false;
  window.__upWait=0;
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    let body=null; try{ body=o.body?JSON.parse(String(o.body)):null; }catch(e){}
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/var\/list/.test(url))return res(Object.assign({ ok:true, diff_on:window.__diff, server:{ varDiffOk:window.__diff?'on':'off' } },window.__list));
    if(/\/var\/pics/.test(url)){ window.__c.pics.push(body.urls); if(window.__picsNg)return res({ ok:false, error:'eps', detail:'ng', rows:body.urls.map((x,k)=>k?{ url:x, ok:true, eps:'https://i.ebayimg.com/x/'+k }:{ url:x, ok:false, error:'小さすぎます（400×300）' }) });
      return res({ ok:true, rows:body.urls.map((x)=>({ url:x, ok:true, eps:'https://i.ebayimg.com/00/s/a/z/'+x.split('/').pop()+'/$_57.JPG' })) }); }
    if(/\/var\/verify/.test(url)){ window.__c.verify.push(body); if(window.__vWait)await new Promise((r)=>setTimeout(r,window.__vWait));
      return res(Object.assign({ ok:true, draft:'0123456789ABCDEF0123456789ABCDEF', state:'verified', opts:body.opts.map((x)=>({ n:x.n, name:x.name, qty:x.qty, price:x.price })), fee_total:0.35,
        fee_list:[{ name:'InsertionFee', usd:0.35 }], errors:[], warnings:[], warn:[], nojan:body.opts.filter((x)=>!x.jan).map((x)=>x.n), diff_on:window.__diff, can_add:body.kind==='color'||window.__diff },window.__v)); }
    if(/\/var\/add/.test(url)){ window.__c.add.push(body); return res(Object.assign({ ok:true, item_id:'256800000001', url:'https://www.ebay.com/itm/256800000001' },window.__a)); }
    if(/\/var\/revise/.test(url)){ window.__c.revise.push(body); return res(Object.assign({ ok:true },window.__r)); }
    if(/\/var\/look/.test(url)){ window.__c.look.push(body); return res(Object.assign({ ok:true },window.__r)); }
    if(/\/var\/draft/.test(url))return res({ ok:true, form:window.__form });
    if(/\/var\/del/.test(url)){ window.__c.del.push(body); return res({ ok:true }); }
    return res({ ok:true });
  };
  /* 写真を上げる所だけ差し替える（縮める・正方形にするは今までの試験で見ている）。 */
  window.onePicUp=async(f)=>{ if(window.__upWait)await new Promise((r)=>setTimeout(r,window.__upWait)); if(/bad/.test(f.name))throw new Error('写真が壊れています'); window.__c.up++;
    const n=window.__c.up; return { url:'https://pj-img.example.workers.dev/i/20270101/p'+n+'.jpg', key:'20270101/p'+n+'.jpg', w:1600, h:1600 }; };
  window.__del=[]; window.csvPicDelete=(k)=>{ window.__del.push(k); return Promise.resolve(); };
  syncRole='admin'; roleApply();
});
const set=async(n,k,v)=>{ await p.fill('#vrOpts [data-vrf="'+k+'"][data-vrn="'+n+'"]',String(v)); };
const files=(...a)=>a.map((n)=>({ name:n, mimeType:'image/jpeg', buffer:Buffer.from('x') }));
const pick=async(n,...a)=>{ await p.click('#vrBox [data-vrpick="'+n+'"]'); await p.setInputFiles('#vrFile',files(...a)); };
const wait=async(f,arg)=>{ await p.waitForFunction(f,arg,{ timeout:8000 }); };

console.log('=== ① 開き方・管理者だけ ===');
{
  await p.click('#tabA'); await p.click('#ebSubVar');
  await wait(()=>vrSt.read);
  const a=await p.evaluate(()=>({ cur:CUR_TAB, on:$('tabVar').style.display, pr:$('ebSubVar').getAttribute('aria-pressed'), item:$('itemBox').style.display, others:['tabDirect','tabPricing','tabListing','tabEbMw'].filter((id)=>$(id).style.display!=='none'),
    lines:[].slice.call($('ebSubBar').querySelectorAll('button')).map((b)=>b.getBoundingClientRect().height), over:document.documentElement.scrollWidth-document.documentElement.clientWidth }));
  ok(a.cur==='V'&&a.on==='block'&&a.pr==='true'&&a.item==='none'&&!a.others.length,'★eBay タブ → 有在庫 →「バリエーション」で開く（ほかの画面は隠れる）');
  ok(Math.max(...a.lines)<56&&a.over<=0,'スマホの幅でも、切り替えのボタンが1行に収まる・横にはみ出さない（'+a.lines.join(',')+'・'+a.over+'）');
  const d=await p.evaluate(()=>({ kind:$('vrKind').value, axis:$('vrAxis').value, n:document.querySelectorAll('#vrOpts [data-vro]').length, num:vr.num, ship:$('vrShip').value, chk:$('varDiffOk').checked, adv:ADV_SUBCHK.indexOf('varDiffOk')>=0 }));
  ok(d.kind==='color'&&d.axis==='Color'&&d.n===2&&/^\d{10}$/.test(d.num),'はじめは「色違い」・選ぶ欄は Color・選択肢2つ・番号は日時10桁');
  ok(d.chk===false&&d.adv,'★★⚙「違う商品をまとめる出品（eBay に確認済み）」は既定 切・pj-sync にも送る');
  await p.evaluate(()=>{ syncRole='staff'; roleApply(); });
  const s=await p.evaluate(()=>({ btn:getComputedStyle($('ebSubVar')).display, box:getComputedStyle($('vrBox')).display, list:getComputedStyle($('vrListBox')).display, sub:ebSubOf(), cfg:getComputedStyle($('varDiffOk').closest('.chk')).display }));
  ok(s.btn==='none'&&s.box==='none'&&s.list==='none'&&s.sub==='A'&&s.cfg==='none','★★作業者の端末には、ボタンも欄も⚙も出さない');
  await p.evaluate(()=>{ syncRole='admin'; roleApply(); switchTab('V'); });
}

console.log('=== ② 足りないものは、eBay に送る前に出す ===');
{
  await p.click('#vrGo');
  const t=await p.evaluate(()=>({ txt:$('vrRes').textContent, n:window.__c.verify.length+window.__c.pics.length }));
  ok(/英題がありません/.test(t.txt)&&/カテゴリを選んでください/.test(t.txt)&&/代表写真がありません/.test(t.txt)&&/選択肢1：名前がありません/.test(t.txt)&&/選択肢2：写真がありません/.test(t.txt)&&t.n===0,'★足りないものを全部並べて、通信はしない');
}

console.log('=== ②-2 カテゴリ（アーケードの部品は、はじめから選べる）===');
{
  await p.evaluate(()=>{ window.__catAdd=[]; const f=window.fetch; window.fetch=async(u,i)=>{ const url=String(u), res=(v)=>new Response(JSON.stringify(v),{status:200});
    if(/\/ebay\/cat\/add/.test(url)){ window.__catAdd.push(JSON.parse(i.body)); return res({ ok:true, code:'13718', need:['Brand'], opt:['Color','Compatible Model'] }); }
    if(/\/ebay\/cat$/.test(url))return res({ ok:true, rows:window.__catAdd.length?[{ code:'13718', name:'Replacement Parts', ja:'アーケードの部品', need:['Brand'], opt:['Color','Compatible Model'], vals:{ Brand:['Sanwa','Seimitsu'] }, tpl:'261055' }]:[] });
    return f(u,i); }; });
  await p.selectOption('#vrCat','13718'); await wait(()=>/必須の項目：Brand/.test($('vrCatNote').textContent));
  const a=await p.evaluate(()=>({ add:window.__catAdd.filter((x)=>x.code==='13718'), names:vrSpecList().map((x)=>x.name+(x.need?'*':'')), list:document.querySelectorAll('#vrS_Brand_l option').length, why:vrWhy(vrBody()).join('／') }));
  ok(a.add.length===1&&a.add[0].code==='13718'&&/Arcade Gaming/.test(a.add[0].path),'選ぶと、必須の項目を eBay から取って登録する（⚙のカテゴリと同じ口）');
  ok(a.names.join()==='Brand*,Compatible Model'&&a.list===2&&/「Brand」が空です/.test(a.why),'★必須の項目を出し、空なら止める。選ぶ欄と同じ Color は出さない');
}

console.log('=== ③ 全体と選択肢（売値は今の計算・手で直せる）===');
{
  await p.selectOption('#vrCat','261055');
  ok(await p.evaluate(()=>window.__catAdd.filter((x)=>x.code==='261055').length===0&&vr.cat==='261055'),'項目が決まっているカテゴリは、取り直さない');
  await p.fill('#vrTitle','Sanwa OBSF-30 Arcade Button 30mm Choose Your Color Japan');
  await p.fill('#vrPack','40');
  await set(1,'name','Red'); await set(1,'cost','2200'); await set(1,'gram','20'); await set(1,'qty','３'); await p.press('#vrOpts [data-vrf="qty"][data-vrn="1"]','Tab');
  await set(2,'name','Blue'); await set(2,'cost','2200'); await set(2,'gram','20'); await set(2,'qty','2');
  const a=await p.evaluate(()=>{ const q=csvPriceFor(2200,60,0,''); return { v:document.querySelector('[data-vrf="price"][data-vrn="1"]').value, want:q.price.toFixed(2), qty:vr.opts[0].qty, prof:document.querySelector('[data-vrp="1"]').textContent, g:vrShipG(vr.opts[0]) }; });
  ok(a.v===a.want&&a.g===60,'★★売値は今の計算と同じ（仕入れ値 2,200円・商品20g＋梱包40g → $'+a.v+'）');
  ok(/自動の売値/.test(a.prof)&&/利益/.test(a.prof)&&/送料の重さ 60g/.test(a.prof),'利益と送料の重さも出す（'+a.prof+'）');
  ok(a.qty==='3','全角の数字も受ける');
  await set(2,'price','99.5'); await p.press('#vrOpts [data-vrf="price"][data-vrn="2"]','Tab');
  await set(2,'cost','3000');
  const b=await p.evaluate(()=>({ hand:vr.opts[1].hand, v:document.querySelector('[data-vrf="price"][data-vrn="2"]').value, t:document.querySelector('[data-vrp="2"]').textContent }));
  ok(b.hand&&b.v==='99.50'&&/手で入れた売値（自動なら \$/.test(b.t),'★手で直した売値は、仕入れ値を変えても動かない（自動の値も並べて出す）');
  await set(2,'price','1'); const c=await p.evaluate(()=>document.querySelector('[data-vrp="2"]').textContent);
  ok(/最低売値 \$[\d.]+ より安い/.test(c),'最低売値より安ければ知らせる');
  await p.click('#vrCalc');
  ok(await p.evaluate(()=>!vr.opts[1].hand&&vrPriceOf(vr.opts[1])===Math.round(csvPriceFor(3000,60,0,'').price*100)/100),'「売値を自動に戻す」');
  await p.click('#vrAdd');
  const n=await p.evaluate(()=>({ n:vr.opts.length, o:vr.opts[2], foc:document.activeElement.getAttribute('data-vrf') }));
  ok(n.n===3&&n.o.cost==='3000'&&n.o.gram==='20'&&n.o.name===''&&n.foc==='name','選択肢を足すと、前の仕入れ値・重さ・数量を写して、名前の欄に移る');
  await set(3,'name','White');
  await p.click('#vrOpts [data-vrdel="2"]');
  const m=await p.evaluate(()=>({ skus:vr.opts.map((o)=>VARL.skuOf(vr.num,o.n).slice(-3)).join(), dis:[].slice.call(document.querySelectorAll('[data-vrdel]')).every((x)=>x.disabled) }));
  ok(m.skus==='-01,-03'&&m.dis,'★消しても、ほかの選択肢の SKU の連番は変わらない。2つより少なくはできない');
}

console.log('=== ④ 写真（選択肢ごとにまとめて・上げている途中でも次を選べる）===');
{
  await p.evaluate(()=>{ window.__upWait=60; });
  await pick(1,'a.jpg','b.jpg','c.jpg');
  await pick(3,'d.jpg','bad.jpg');
  await p.focus('#vrOpts [data-vrf="name"][data-vrn="3"]');
  const mid=await p.evaluate(()=>document.querySelector('[data-vrsay="3"]').textContent);
  ok(/順番を待っています/.test(mid),'上げている途中でも、ほかの選択肢の写真を選べる（順番待ち）');
  await wait(()=>!vrSt.run);
  const a=await p.evaluate(()=>({ n1:vr.opts[0].pics.length, n3:vr.opts[1].pics.length, say:document.querySelector('[data-vrsay="3"]').textContent, foc:document.activeElement.getAttribute('data-vrf'), img:document.querySelectorAll('#vrOpts img').length }));
  ok(a.n1===3&&a.n3===1&&a.img===4&&/1枚は上げられませんでした（写真が壊れています）/.test(a.say),'★★選択肢ごとに複数枚を入れる。上げられなかった写真は理由を出す（'+a.say+'）');
  ok(a.foc==='name','写真が入っても、入力中の欄は作り直さない');
  await p.click('#vrOpts [data-vrpl="1|2"]');
  ok(await p.evaluate(()=>vr.opts[0].pics.map((x)=>x.url.match(/p(\d+)/)[1]).join()==='1,3,2'),'← で順番を入れ替えられる');
  await p.click('#vrOpts [data-vrpx="1|2"]');
  ok(await p.evaluate(()=>vr.opts[0].pics.length===2&&window.__del.length===1),'× で消せる（画像サーバーからも消す）');
  await p.click('#vrPicFrom');
  ok(await p.evaluate(()=>vr.pics.length===2&&vr.pics[0].url===vr.opts[0].pics[0].url),'代表写真に「選択肢から入れる」（1枚目ずつ）');
  await p.evaluate(()=>{ window.__upWait=0; });
}

console.log('=== ⑤ 項目と説明文 ===');
{
  const a=await p.evaluate(()=>({ names:vrSpecList().map((x)=>x.name), type:vrSpecVal('Type'), d:vr.desc, el:$('vrDesc').value===vr.desc }));
  ok(a.names.indexOf('Color')<0&&a.names.indexOf('Type')>=0&&a.type==='Figure','選ぶ欄と同じ名前の項目（Color）は出さない');
  ok(/How to order/.test(a.d)&&/<strong>Color<\/strong>/.test(a.d)&&/Import duties/.test(a.d)&&/Returns/.test(a.d)&&/About Play Japan/.test(a.d)&&a.el,'★説明文は自動（選び方＋今の出品文と同じ発送・関税・返品・店の紹介）');
  ok(/padded envelope/.test(a.d)&&!/shipping carton|outer box|outer carton/.test(a.d),'梱包が軽い品は、封筒で送る文にする（段ボールとは書かない）');
  ok(!/factory sealed|sealed inside its original box|figure/i.test(a.d.slice(0,a.d.indexOf('Shipping</h2>'))),'中身に合わない決まり文句（未開封の箱・フィギュア）は入れない');
  const bal=(a.d.match(/<div/g)||[]).length===(a.d.match(/<\/div>/g)||[]).length;
  ok(bal,'HTML の閉じ忘れが無い');
  await p.fill('#vrDesc','<p>My own text</p>'); await p.dispatchEvent('#vrDesc','change');
  await p.fill('#vrTitle','Sanwa OBSF-30 Arcade Push Button 30mm Choose Your Color Japan'); await p.dispatchEvent('#vrTitle','change');
  ok(await p.evaluate(()=>vr.descHand&&vr.desc==='<p>My own text</p>'),'手で直した説明文は、英題を変えても残る');
  await p.click('#vrDescMake'); await p.click('#vrDescSee');
  ok(await p.evaluate(()=>!vr.descHand&&/Push Button/.test(vr.desc)&&!!document.querySelector('#vrDescBox iframe')),'「作り直す」で自動に戻る・見た目を確かめられる');
  await p.click('#vrDescSee');
}

console.log('=== ⑥ 確かめる → 出品する（色違い）===');
{
  await p.click('#vrGo'); await wait(()=>vrSt.res&&vrSt.res.v);
  const a=await p.evaluate(()=>{ const b=window.__c.verify[0]; return { n:window.__c.verify.length, pics:window.__c.pics, b, txt:$('vrRes').textContent, add:$('vrAddGo').disabled, addN:window.__c.add.length }; });
  ok(a.n===1&&a.pics.length===1&&a.pics[0].length===3,'写真は先に eBay に預ける（同じ写真は1回だけ：'+a.pics[0].length+'枚）');
  const o=a.b.opts;
  ok(a.b.kind==='color'&&a.b.cond==='new'&&a.b.cond_id==='1000'&&a.b.axis==='Color'&&o.length===2&&o[0].ship_g===60&&o[0].qty===3&&o.every((x)=>x.pics.every((q)=>/i\.ebayimg\.com/.test(q.eps)))&&/i\.ebayimg\.com/.test(a.b.pics[0].eps),'★★選択肢ごとの SKU の番号・売値・数量・重さ・eBay に預けた写真を送る');
  ok(!('best_offer' in a.b)&&a.b.form.title===a.b.title,'下書き用に入力も送る');
  ok(/まだ出品していません/.test(a.txt)&&/手数料の見込み：\$0\.35/.test(a.txt)&&/選択肢 2個・在庫/.test(a.txt)&&!a.add&&a.addN===0,'★★手数料の見込みを出す。確かめただけでは出品しない');
  ok(/JAN の無い選択肢が 2個/.test(a.txt),'JAN の無い選択肢は、重複を確かめられていないと書く');
  await shot('vr_ok');
  /* 直したら、確かめ直し。 */
  await set(1,'qty','5');
  const b=await p.evaluate(()=>({ draft:vr.draft, btn:!!$('vrAddGo') }));
  ok(b.draft===''&&!b.btn,'★★★中身を直したら、出品のボタンは消える（確かめ直すまで出せない）');
  /* 確かめている途中で直した。 */
  await p.evaluate(()=>{ window.__vWait=150; }); await p.click('#vrGo'); await p.waitForTimeout(60); await set(1,'qty','6');
  await wait(()=>vrSt.busy===''); await p.evaluate(()=>{ window.__vWait=0; });
  ok(await p.evaluate(()=>vr.draft===''&&/中身が変わりました/.test($('vrRes').textContent)&&!$('vrAddGo')),'★★★確かめている途中で直しても、前の中身では出品できない');
  await p.click('#vrGo'); await wait(()=>vrSt.res&&vrSt.res.v);
  ok(await p.evaluate(()=>window.__c.pics.length===1),'もう預けた写真は、預け直さない');
  dialogs=[]; accept=false; await p.click('#vrAddGo');
  ok(dialogs.length===1&&/eBay に出品します/.test(dialogs[0])&&/在庫/.test(dialogs[0])&&await p.evaluate(()=>window.__c.add.length===0),'出品する前に確かめる。「キャンセル」なら送らない');
  accept=true; await p.click('#vrAddGo'); await wait(()=>/出品しました/.test($('vrDone').textContent));
  const c=await p.evaluate(()=>({ add:window.__c.add, done:$('vrDone').textContent, title:$('vrTitle').value, res:$('vrRes').textContent }));
  ok(c.add.length===1&&c.add[0].draft==='0123456789ABCDEF0123456789ABCDEF'&&Object.keys(c.add[0]).join()==='draft','★★出品は、確かめた下書きの番号だけを送る');
  ok(/256800000001/.test(c.done)&&c.title===''&&c.res==='','出品したら ItemID を出して、入力を空にする');
}

console.log('=== ⑦ 違うソフト（⚙が切なら確かめまで）===');
{
  await p.selectOption('#vrKind','diff');
  const a=await p.evaluate(()=>({ cat:$('vrCat').value, axis:$('vrAxis').value, note:$('vrKindNote').textContent, cart:$('vrCartRow').style.display }));
  ok(a.cat==='139973'&&a.axis==='Game Title'&&a.cart==='','「違うソフト」にすると、ゲームのカテゴリ・選ぶ欄は Game Title');
  ok(/不可/.test(a.note)&&/確かめまで/.test(a.note),'★★eBay の決まりで不可とされていることと、⚙が切なら確かめまで、と書く');
  await p.check('#vrCart');
  ok(await p.evaluate(()=>vr.condId==='6000'&&vrCond()==='cart'),'カートリッジのみにすると、状態は Acceptable（今の決まり）');
  await p.fill('#vrTitle','Nintendo Switch Mario Games Choose Your Title Cartridge Only Japan');
  for(const [n,nm,jan] of [[1,'Super Mario Odyssey','4902370537864'],[2,'Mario Kart 8 Deluxe','4902370536485']]){ await set(n,'name',nm); await set(n,'jan',jan); await set(n,'cost','2500'); await set(n,'gram','10'); await p.press('#vrOpts [data-vrf="gram"][data-vrn="'+n+'"]','Tab'); await pick(n,'x'+n+'.jpg'); await wait(()=>!vrSt.run); }
  await p.click('#vrPicFrom');
  const g=await p.evaluate(()=>({ gn:vrSpecVal('Game Name'), ideas:[].slice.call(document.querySelectorAll('[data-vrgn]')).map((b)=>b.textContent), price:vrPriceOf(vr.opts[0]), jp:Math.round(csvPriceFor(2500,vrShipG(vr.opts[0]),0,'JP').price*100)/100, d:vr.desc }));
  ok(g.gn==='Mario'&&g.ideas.join('|')==='Mario|Multiple Titles|選ぶ欄の名前を「Game Name」にする','★★Game Name の案を出す（共通する言葉・Multiple Titles・選ぶ欄を Game Name にする）');
  ok(g.price===g.jp,'ゲームソフトの売値は、日本のソフトの関税（0%）の計算');
  ok(/Cartridge only\. No case or manual included\./.test(g.d)&&/region-free/.test(g.d),'説明文に、カートリッジのみ・リージョンフリーを書く');
  await p.click('[data-vrgn="Multiple Titles"]');
  ok(await p.evaluate(()=>vrSpecVal('Game Name')==='Multiple Titles'),'案を押すと入る');
  await p.click('[data-vrgn="*axis"]');
  ok(await p.evaluate(()=>vr.axis==='Game Name'&&vrBody().specs.every((x)=>x.name!=='Game Name')&&vrWhy(vrBody()).length===0),'選ぶ欄を Game Name にすると、Item specifics の Game Name は送らない（必須の確かめにも引っかからない）');
  await p.evaluate(()=>{ window.__c.verify=[]; window.__c.add=[]; }); await p.click('#vrGo'); await wait(()=>vrSt.res&&vrSt.res.v);
  const v=await p.evaluate(()=>({ n:window.__c.verify.length, dis:$('vrAddGo').disabled, note:$('vrStopNote').textContent, kind:window.__c.verify[0].kind, cd:window.__c.verify[0].cond_desc }));
  ok(v.n===1&&v.kind==='diff'&&v.dis&&/確かめまで/.test(v.note)&&/Cartridge only/.test(v.cd),'★★★⚙が切なら、確かめはできるが「出品する」は押せない');
  const g2=await p.evaluate(()=>vrAddGo().then((r)=>({ r, n:window.__c.add.length }))); await shot('vr_diff');
  ok(g2.r===false&&g2.n===0,'★画面の処理を直に呼んでも、出品の窓口には送らない');
  await p.evaluate(()=>{ $('varDiffOk').checked=true; vrSrvNote(); });
  ok(await p.evaluate(()=>/pj-sync は「切」/.test($('vrSrvNote').textContent)&&$('vrSrvNote').style.display===''),'画面の⚙だけ入で、pj-sync が切なら、食い違いを知らせる');
  await p.evaluate(()=>{ window.__diff=true; return vrListLoad(true); });
  ok(await p.evaluate(()=>!$('vrAddGo').disabled&&$('vrSrvNote').style.display==='none'),'pj-sync も入になれば押せる');
  await p.evaluate(()=>{ window.__diff=false; $('varDiffOk').checked=false; return vrListLoad(true); });
}

console.log('=== ⑧ エラーの出し方 ===');
{
  await p.evaluate(()=>{ window.__v={ ok:false, error:'live', detail:'重複', why:['選択肢1（Super Mario Odyssey）：同じ商品・同じ状態の単品の出品があります（ItemID 256111111111・数量 1）','選択肢2（Mario Kart 8 Deluxe）：同じ商品'], draft:'' }; });
  await p.click('#vrGo'); await wait(()=>vrSt.res&&vrSt.res.v);
  ok(await p.evaluate(()=>/出品できる状態ではありません/.test($('vrRes').textContent)&&/選択肢1（Super Mario Odyssey）：同じ商品/.test($('vrRes').textContent)&&!$('vrAddGo')),'★★単品と重なる選択肢は、どれかと理由を出す（出品のボタンは出さない）');
  await p.evaluate(()=>{ window.__v={ like:[{ item_id:'168800000001', title:'Sanwa Push Buttons OBSF-30 <b>', qty:188, n_opt:0, word:'OBSF-30' }] }; window.__diff=true; return vrListLoad(true); });
  await p.click('#vrGo'); await wait(()=>!!$('vrLike'));
  dialogs=[]; accept=false; await p.click('#vrAddGo'); accept=true;
  ok(await p.evaluate(()=>/同じ型番の出品が、もう出ています/.test($('vrLike').textContent)&&/168800000001/.test($('vrLike').textContent)&&/残り 188/.test($('vrLike').textContent)&&$('vrLike').querySelectorAll('b').length===1)&&/ItemID 168800000001/.test(dialogs[0]),'★★同じ型番の出品があれば、確かめの結果と、出品する前の確認の両方に出す');
  await p.evaluate(()=>{ window.__diff=false; return vrListLoad(true); });
  await p.evaluate(()=>{ window.__v={ ok:false, error:'verify_ng', detail:'このカテゴリでは、バリエーション出品ができません', errors:[{ code:'21916564', long:'Variations are not allowed in the selected category.', ja:'このカテゴリでは、バリエーション出品ができません' }], draft:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }; });
  await p.click('#vrGo'); await wait(()=>/21916564/.test($('vrRes').textContent));
  ok(await p.evaluate(()=>/バリエーション出品ができません/.test($('vrRes').textContent)&&/Variations are not allowed/.test($('vrRes').textContent)&&vr.draft===''),'eBay のエラーは、日本語と原文の両方');
  await p.evaluate(()=>{ window.__v={}; window.__picsNg=true; vr.opts[0].pics[0].eps=''; }); const n0=await p.evaluate(()=>window.__c.verify.length);
  await p.click('#vrGo'); await wait(()=>/預けられませんでした/.test($('vrRes').textContent));
  ok(await p.evaluate((n)=>/の1枚目：小さすぎます/.test($('vrRes').textContent)&&window.__c.verify.length===n,n0),'写真を預けられなければ、どの写真かを出して止める（確かめに進まない）');
  await p.evaluate(()=>{ window.__picsNg=false; });
}

console.log('=== ⑨ 出品したもの（数量・売値を選択肢ごとに直す）===');
const ROW=(o)=>Object.assign({ item_id:'256800000001', url:'https://www.ebay.com/itm/256800000001', status:'Active', kind:'color', title:'Sanwa OBSF-30 Arcade Button', axis:'Color', pic:'', seen_at:'2027-01-01T00:00:00Z',
  opts:[{ n:1, sku:'V-2701010315-01', name:'Red', price:5.5, left:3, sold:1, cost_yen:220, ship_g:60 },{ n:2, sku:'V-2701010315-02', name:'Blue', price:6.5, left:0, sold:4, cost_yen:220, ship_g:60 }] },o||{});
{
  await p.evaluate((r)=>{ window.__list={ rows:[r], drafts:[{ draft:'BBBB', state:'verified', title:'下書きの題', kind:'diff', n_opt:3, at:'2027-01-01T00:00:00Z' }] }; return vrListLoad(true); },ROW());
  const a=await p.evaluate(()=>$('vrList').textContent);
  ok(/出品中/.test(a)&&/Red/.test(a)&&/売り切れ/.test(a)&&/売れた数 5/.test(a)&&/仕入れ ¥220/.test(a),'★選択肢ごとの残り・売れた数・売値。0 の選択肢は「売り切れ」で残る');
  await p.click('[data-vrrev="256800000001"]');
  ok(await p.evaluate(()=>/直した所がありません/.test($('vrList').textContent)&&window.__c.revise.length===0),'直していなければ送らない');
  await p.fill('[data-vrpr="V-2701010315-02"]','7'); await p.click('[data-vrrev="256800000001"]');
  ok(await p.evaluate(()=>/売値だけは直せません/.test($('vrList').textContent)&&window.__c.revise.length===0),'残り0の選択肢の売値だけは直せない、と出す');
  await p.fill('[data-vrq="V-2701010315-02"]','5'); dialogs=[];
  await p.evaluate((r)=>{ window.__r=r; },ROW({ opts:[{ n:1, sku:'V-2701010315-01', name:'Red', price:5.5, left:3, sold:1 },{ n:2, sku:'V-2701010315-02', name:'Blue', price:7, left:5, sold:4 }] }));
  await p.click('[data-vrrev="256800000001"]'); await wait(()=>window.__c.revise.length===1&&vrSt.busy==='');
  const b=await p.evaluate(()=>({ r:window.__c.revise[0], t:$('vrList').textContent, q:document.querySelector('[data-vrq="V-2701010315-02"]').value }));
  ok(JSON.stringify(b.r)===JSON.stringify({ item_id:'256800000001', rows:[{ sku:'V-2701010315-02', qty:5, price:7, seen:0 }] }),'★★★直した選択肢だけ、画面で見ていた残り（seen）と一緒に送る');
  ok(/Blue：残り 0 → 5・\$6\.50 → \$7\.00/.test(dialogs[0])&&/✓ 1個の選択肢を直しました/.test(b.t)&&b.q==='5','送る前に中身を確かめる・送ったあとの値を出す');
  await p.evaluate((r)=>{ window.__r=Object.assign(r,{ ok:false, error:'moved', why:['選択肢1（Red）：残りが 3 から 1 に変わっています'] }); },ROW({ opts:[{ n:1, sku:'V-2701010315-01', name:'Red', price:5.5, left:1, sold:3 },{ n:2, sku:'V-2701010315-02', name:'Blue', price:7, left:5, sold:4 }] }));
  await p.fill('[data-vrq="V-2701010315-01"]','10'); await p.click('[data-vrrev="256800000001"]'); await wait(()=>/3 から 1/.test($('vrList').textContent));
  ok(await p.evaluate(()=>/まだ送っていません/.test($('vrList').textContent)&&document.querySelector('[data-vrq="V-2701010315-01"]').value==='1'),'★★売れて残りが変わっていたら、送らずに今の数を出す');
  await shot('vr_list');
  await p.evaluate(()=>{ window.__form={ num:'2701010999', kind:'diff', title:'From draft', cat:'139973', condId:'4000', axis:'Game Title', opts:[{ n:1, name:'A', cost:'100', gram:'10', qty:'1', pics:[{ url:'https://pj-img.example.workers.dev/i/z.jpg' }] },{ n:4, name:'B' }] }; });
  await p.click('[data-vrdo="BBBB"]'); await wait(()=>vr.num==='2701010999');
  ok(await p.evaluate(()=>$('vrTitle').value==='From draft'&&vr.opts.length===2&&vr.seq===4&&vr.opts[1].pics.length===0&&$('vrCond').value==='4000'),'下書きを開くと、続きから直せる');
  await p.click('[data-vrdx="BBBB"]'); await wait(()=>window.__c.del.length===1);
  ok(await p.evaluate(()=>window.__c.del[0].draft==='BBBB'),'下書きを消せる');
}

console.log('=== ⑩ 入力は端末に覚える ===');
{
  const a=await p.evaluate(()=>{ vr.title='Keep me'; vrSave(); vr=null; vrLoad(); return { t:vr.title, n:vr.num }; });
  ok(a.t==='Keep me'&&a.n==='2701010999','読み込み直しても、入力が残る（番号も同じ＝二重に出品しない）');
}

console.log('=== ⑪ 発送待ち・追跡番号に、選ばれた選択肢 ===');
{
  const a=await p.evaluate(()=>{
    const r={ order_id:'11-11111-11111', state:'wait', state_ja:'重さ待ち', country:'US', usd:13.8, at:'2027-01-01T01:00:00Z', weight_hint:120, weight_g:0,
      lines:[{ title:'Sanwa OBSF-30 Arcade Button 30mm Choose Color Japan', qty:2, sku:'V-2701010315-02', item_id:'256800000001', vari:'Blue', vari_name:'Color', cost_yen:222, ship_g:60 },{ title:'Single', qty:1, sku:'E-B0X', item_id:'2', vari:'' }] };
    const d=document.createElement('div'); d.innerHTML=shipRowHtml(r); const t=document.createElement('div'); t.innerHTML=trkInfoHtml({ order_id:'11-11111-11111', lines:r.lines, status:'NOT_STARTED' });
    return { s:d.textContent, sn:d.querySelectorAll('[data-shipvari]').length, sp:d.textContent.indexOf('Blue')<d.textContent.indexOf('Sanwa'), w:d.querySelector('[data-shipw]').value, t:t.textContent, tn:t.querySelectorAll('[data-trkvari]').length }; });
  ok(a.sn===1&&a.sp&&/仕入れ値 ¥222・登録の重さ 60g/.test(a.s),'★★★発送待ち：選択肢の名前を題名より先に大きく。仕入れ値・重さも');
  ok(/登録の重さでは 120g/.test(a.s)&&a.w==='','重さの目安は文で出す（はかった重さの欄には入れない）');
  ok(a.tn===1&&/Blue（Color）/.test(a.t)&&/仕入れ値 ¥222/.test(a.t)&&/登録の重さ 60g/.test(a.t),'★★追跡番号の画面にも');
}
await T.done();
})();
