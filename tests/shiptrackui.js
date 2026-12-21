/* 画面：追跡番号を eBay に入れる（8.239・カジの依頼・12/18）

   ・発送待ちの中に「追跡番号を eBay に入れる」。注文番号 →［確かめる］で /ship/track/check の中身 →［送る］で /ship/track/send
   ・［送る］は、いまの注文番号で［確かめる］がうまくいったあとだけ押せる。追跡番号の形が違うときも押せない
   ・送った結果（成功・失敗・eBay のエラー文）を出し、注文番号・配送会社・追跡番号・日時を控える（買い手の情報は控えない）
   ・同じ注文に2回押せない（送っているあいだも・送れたあとも）。すでに入っている注文は「上書きする」の印が要る
   ・スマホの幅（390px）で横にはみ出さない
   **eBay には送らない**（通信はすべて作り物）。 */
const { harness } = require('./lib');
const T = harness('画面：追跡番号を eBay に入れる（8.239）');
const ok = T.ok;
(async()=>{
const p=await T.open();
const OID='26-15545-73482', NO='EX123456785JP';
await p.evaluate(({OID})=>{
  localStorage.removeItem('pj.trk.log');
  $('syncApi').value='https://sync.example'; $('syncKey').value='k';
  window.__check=[]; window.__send=[]; window.__confirm=[]; window.__mode={ tracking:[], send:'ok', slow:0 };
  window.confirm=(m)=>{ window.__confirm.push(String(m)); return true; };
  const res=(v)=>new Response(JSON.stringify(v),{status:200});
  const real=window.fetch;
  window.fetch=async(u,i)=>{
    const url=String(u), o=i||{};
    const body=o.body?JSON.parse(String(o.body)):null;
    if(/\/whoami/.test(url))return res({ ok:true, role:'admin', staff_key_set:true });
    if(/\/settings/.test(url))return res({ ok:true, at:'', settings:{} });
    if(/\/ship\/track\/check$/.test(url)){
      window.__check.push(body);
      if(body.orderId!==OID)return res({ ok:false, error:'not_found', detail:'その注文番号の注文が見つかりません' });
      const tr=window.__mode.tracking;
      return res({ ok:true, order_id:OID, status:tr.length?'FULFILLED':'NOT_STARTED', status_ja:tr.length?'発送済み':'未発送', paid:'PAID', cancel:'',
        country:'US', service:'JP_EMS', lines:[{ title:'Test Figure Nendoroid', sku:'W-4573173320011', qty:1, item_id:'257890123456', cost:{ value:'54.30', currency:'USD' } }],
        total:{ value:'79.80', currency:'USD' }, subtotal:{ value:'54.30', currency:'USD' }, delivery:{ value:'25.50', currency:'USD' },
        ship_to:window.__mode.ca?{ full_name:'jean test', line1:'12 test rd', line2:'', city:'st. john test', state:'nl', postal:'a2v2v6', country:'CA', phone:'7095550100' }
          :{ full_name:'Jane Q Buyer', line1:'123 Test Street', line2:window.__mode.noLine2?'':'Apt 9Z', city:'Springfield', state:'IL',
          postal:'62704', country:'US', phone:'2175550123' },
        tracking:tr, tracking_read:true, carriers:{ ok:true, n:3, japanpost:true, speedpak:'SpeedPAK' },
        sent:null, warn:tr.length?['すでに追跡番号が入っています（上書きするときは「上書きする」に印を付けて送ります）']:[], can_send:true });
    }
    if(/\/ship\/track\/send$/.test(url)){
      window.__send.push(body);
      if(window.__mode.slow)await new Promise((r)=>setTimeout(r,window.__mode.slow));
      const rec={ order_id:body.orderId, carrier:body.carrier==='japanpost'?'JapanPost':'SpeedPAK', tracking:body.tracking,
        at:'2026-12-18T03:00:00.000Z', at_jst:'2026-12-18 12:00', result:window.__mode.send==='ok'?'sent':'failed', force:!!body.force,
        err:window.__mode.send==='ok'?'':'21916808 The tracking number is not valid for the carrier.' };
      if(window.__mode.send==='ok'){ window.__mode.tracking=[{ number:body.tracking, carrier:rec.carrier, at:rec.at }];
        return res({ ok:true, order_id:OID, carrier:rec.carrier, tracking:body.tracking, ack:'Success', errors:[], warnings:[],
          confirmed:true, status:'FULFILLED', status_ja:'発送済み', sent:rec }); }
      return res({ ok:false, error:'ebay', detail:'eBay が受け付けませんでした', ack:'Failure',
        errors:[{ code:'21916808', short:'Invalid tracking number.', long:'The tracking number is not valid for the carrier.' }], warnings:[], sent:rec });
    }
    if(/\/ship\/track\/log$/.test(url))return res({ ok:true, rows:[{ order_id:'11-11111-11111', carrier:'JapanPost', tracking:'RR473124829JP',
      at_jst:'2026-12-17 09:00', result:'sent' }] });
    return real(u,i);
  };
  switchTab('E'); syncRole='admin'; roleApply();
},{OID});

console.log('=== ① 置き場所と、はじめの様子 ===');
{
  const t=await p.evaluate(()=>({ inShip:!!document.querySelector('#shipSec #trkBox'), title:$('trkBox').textContent.replace(/\s+/g,' '),
    opts:[...$('trkCarrier').options].map((o)=>o.value+':'+o.textContent), dis:$('trkSend').disabled,
    other:getComputedStyle($('trkOtherRow')).display, log:$('trkLog').textContent }));
  ok(t.inShip&&/追跡番号を eBay に入れる/.test(t.title),'★★★発送待ちの中に「追跡番号を eBay に入れる」');
  ok(t.opts.join('|')==='japanpost:日本郵便（JapanPost）|speedpak:SpeedPAK|other:その他（文字で入力）','★★★配送会社は 日本郵便／SpeedPAK／その他 から選ぶ');
  ok(t.dis===true,'★★★はじめは［送る］が押せない（確かめる前）');
  ok(t.other==='none','その他の名前の欄は、その他を選んだときだけ');
  ok(/まだ送っていません/.test(t.log),'控えはまだ無い');
}

console.log('=== ② 確かめる ===');
await p.fill('#trkOrder','２６－１５５４５－７３４８２');
await p.fill('#trkNo',NO);
ok(await p.evaluate(()=>$('trkSend').disabled),'★★★追跡番号を入れても、確かめる前は［送る］を押せない');
await p.click('#trkCheck');
await p.waitForFunction(()=>/Test Figure/.test($('trkInfo').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ c:window.__check.slice(), info:$('trkInfo').textContent.replace(/\s+/g,' '), ord:$('trkOrder').value,
    dis:$('trkSend').disabled, force:getComputedStyle($('trkForceRow')).display, note:$('trkNote').textContent }));
  console.log('   '+t.info.slice(0,200));
  ok(t.c.length===1&&t.c[0].orderId===OID,'★★★全角でも画面の形に直して /ship/track/check に渡す');
  ok(t.ord===OID,'欄の注文番号も直した形にする');
  ok(/注文 26-15545-73482/.test(t.info)&&/送り先の国 US/.test(t.info)&&/発送の状態 未発送/.test(t.info),'★★★注文番号・国・発送の状態');
  ok(/Test Figure Nendoroid/.test(t.info)&&/SKU W-4573173320011/.test(t.info)&&/×1/.test(t.info),'★★★商品名・SKU・数量');
  ok(/入っている追跡番号：まだありません/.test(t.info),'★★★入っている追跡番号（まだ無い）');
  ok(t.dis===false,'★★★確かめたあとは［送る］を押せる');
  ok(t.force==='none','入っていない注文には「上書き」の印を出さない');
}

console.log('=== ③ 追跡番号の形 ===');
for(const [v,l] of [['EX123456789JP','確かめの数字が合わない'],['EX12345678JP','数字が8桁'],['1234567890','日本郵便の形でない'],['','空']]){
  await p.fill('#trkNo',v);
  const t=await p.evaluate(()=>({ dis:$('trkSend').disabled, why:$('trkSend').title }));
  ok(t.dis===true&&t.why.length>0,'★★★'+l+' 追跡番号では［送る］を押せない（'+t.why+'）');
}
await p.fill('#trkNo','ex 1234-5678-5 jp');
ok(await p.evaluate(()=>!$('trkSend').disabled),'空白・記号・小文字まじりでも形が合えば押せる');

console.log('=== ④ 注文番号を変えたら確かめ直し ===');
await p.fill('#trkOrder','26-15545-73483');
ok(await p.evaluate(()=>$('trkSend').disabled&&$('trkInfo').innerHTML===''),'★★★注文番号を変えると［送る］は押せなくなり、確かめた中身も消える');
await p.fill('#trkOrder',OID);
ok(await p.evaluate(()=>$('trkSend').disabled),'元の番号に戻しても、確かめ直すまでは押せない');
await p.click('#trkCheck');
await p.waitForFunction(()=>!$('trkSend').disabled,null,{timeout:5000});

console.log('=== ⑤ 送る（2回押せない）===');
await p.evaluate(()=>{ window.__mode.slow=600; });
await p.click('#trkSend');
const mid=await p.evaluate(()=>({ dis:$('trkSend').disabled, note:$('trkNote').textContent }));
ok(mid.dis===true&&/送っています/.test(mid.note),'★★★送っているあいだは［送る］を押せない');
await p.evaluate(()=>{ try{ trkSendGo(); }catch(e){} });          // 押せなくても関数を直に呼ぶ（2回押しのまね）
await p.waitForFunction(()=>/送りました/.test($('trkNote').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ s:window.__send.slice(), cf:window.__confirm.slice(), note:$('trkNote').textContent.replace(/\s+/g,' '),
    dis:$('trkSend').disabled, log:$('trkLog').textContent.replace(/\s+/g,' '), ls:localStorage.getItem('pj.trk.log') }));
  console.log('   '+t.note);
  ok(t.s.length===1,'★★★送ったのは1回だけ（送っているあいだの2回めは送らない）');
  ok(t.s[0]&&t.s[0].orderId===OID&&t.s[0].carrier==='japanpost'&&t.s[0].tracking===NO&&t.s[0].force===false,'★★★注文番号・配送会社・整えた追跡番号を送る（上書きなし）');
  ok(t.cf.length===1&&/26-15545-73482/.test(t.cf[0])&&/日本郵便/.test(t.cf[0])&&/EX123456785JP/.test(t.cf[0]),'送る前に、注文番号・配送会社・追跡番号を見せて聞く');
  ok(/✅ 送りました/.test(t.note)&&/JapanPost/.test(t.note)&&/確かめました/.test(t.note),'★★★成功と、eBay の注文に入ったことを出す');
  ok(t.dis===true,'★★★送れた注文には、もう［送る］を押せない');
  ok(/2026-12-18 12:00/.test(t.log)&&/26-15545-73482/.test(t.log)&&/JapanPost/.test(t.log)&&/EX123456785JP/.test(t.log),'★★★控え：日時・注文番号・配送会社・追跡番号');
  const rec=JSON.parse(t.ls||'[]')[0]||{};
  ok(Object.keys(rec).sort().join(',')==='at,at_jst,carrier,err,order_id,result,tracking','★★★端末の控えは 注文番号・配送会社・追跡番号・日時・結果だけ（買い手の情報は無い）');
}

console.log('=== ⑥ 送ったあと・入っている注文（上書きの印）===');
await p.click('#trkCheck');
await p.waitForFunction(()=>/発送済み/.test($('trkInfo').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ info:$('trkInfo').textContent.replace(/\s+/g,' '), dis:$('trkSend').disabled, why:$('trkSend').title,
    force:getComputedStyle($('trkForceRow')).display }));
  ok(/入っている追跡番号：EX123456785JP（JapanPost）/.test(t.info),'★★★確かめると、入っている追跡番号と配送会社が出る');
  ok(t.dis===true&&/上書き/.test(t.why)&&t.force!=='none','★★★入っている注文は「上書きする」に印を付けるまで押せない');
}
await p.check('#trkForce');
ok(await p.evaluate(()=>!$('trkSend').disabled),'「上書きする」に印を付けると押せる');
await p.evaluate(()=>{ window.__mode.slow=0; window.__mode.send='ng'; });
await p.fill('#trkNo','RR473124829JP');
await p.click('#trkSend');
await p.waitForFunction(()=>/送れませんでした/.test($('trkNote').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>({ s:window.__send.slice(), note:$('trkNote').textContent.replace(/\s+/g,' '), log:$('trkLog').textContent.replace(/\s+/g,' ') }));
  ok(t.s.length===2&&t.s[1].force===true&&t.s[1].tracking==='RR473124829JP','★★★上書きの印を付けたときは force:true で送る');
  ok(/送れませんでした/.test(t.note)&&/21916808/.test(t.note)&&/not valid for the carrier/.test(t.note),'★★★失敗と eBay のエラー文（番号と原文）を出す');
  ok(/⚠/.test(t.log)&&/RR473124829JP/.test(t.log),'失敗も控えに出る');
}

console.log('=== ⑦ その他・控え・確かめられない注文 ===');
await p.selectOption('#trkCarrier','other');
ok(await p.evaluate(()=>getComputedStyle($('trkOtherRow')).display!=='none'),'その他を選ぶと名前の欄が出る');
await p.selectOption('#trkCarrier','japanpost');
await p.click('text=pj-sync の控えを読む');
await p.waitForFunction(()=>/RR473124829JP/.test($('trkLog').textContent)&&/11-11111-11111/.test($('trkLog').textContent),null,{timeout:5000});
ok(true,'★pj-sync の控え（/ship/track/log）を読める');
await p.fill('#trkOrder','26-00000-00000');
await p.click('#trkCheck');
await p.waitForFunction(()=>/読めませんでした/.test($('trkNote').textContent),null,{timeout:5000});
ok(await p.evaluate(()=>$('trkSend').disabled&&/見つかりません/.test($('trkNote').textContent)),'★★★見つからない注文は理由を出し、［送る］は押せない');
await p.fill('#trkOrder','12345');
await p.click('#trkCheck');
ok(await p.evaluate(()=>/形が違います/.test($('trkNote').textContent)&&window.__check.every((c)=>c.orderId!=='12345')),'形の違う注文番号は pj-sync に聞かずに止める');

console.log('=== ⑧ スマホの幅 ===');
{
  const t=await p.evaluate(()=>{ const b=$('trkBox').getBoundingClientRect();
    return { w:document.documentElement.clientWidth, r:b.right, sw:$('trkBox').scrollWidth, cw:$('trkBox').clientWidth,
      send:$('trkSend').getBoundingClientRect().width }; });
  ok(t.r<=t.w+1&&t.sw<=t.cw+1,'★★★390px の幅で横にはみ出さない');
  ok(t.send>200,'［送る］は指で押せる大きさ');
}

console.log('=== ⑨ 届け先（発送ラベル用）===');
await p.evaluate(()=>{ window.__clip=[]; try{ Object.defineProperty(navigator,'clipboard',{ configurable:true,
  value:{ writeText:(t)=>{ window.__clip.push(String(t)); return Promise.resolve(); } } }); }catch(e){} });
await p.fill('#trkOrder',OID);
await p.click('#trkCheck');
await p.waitForFunction(()=>!!document.getElementById('trkShipTo'),null,{timeout:5000});
{
  const t=await p.evaluate(()=>{ const rows=(i)=>[...document.querySelectorAll('#trkShipTo .trkSG')[i].querySelectorAll('.trkSR')].map((r)=>r.children[0].textContent+'='+r.children[1].textContent);
    return { info:$('trkInfo').textContent.replace(/\s+/g,' '), e:rows(0), j:rows(1), btn:document.querySelectorAll('#trkShipTo button.trkCp').length,
      ls:JSON.stringify(Object.keys(localStorage).map((k)=>localStorage.getItem(k))) }; });
  console.log('   '+t.j.join(' | '));
  ok(/\$54\.30/.test(t.info)&&/注文の合計 \$79\.80/.test(t.info)&&/商品 \$54\.30/.test(t.info)&&/送料 \$25\.50/.test(t.info),'★★★商品ごとの値段と注文の合計（USD）を出す');
  ok(/届け先/.test(t.info),'★★★［確かめる］の結果の下に「届け先」');
  ok(t.e.join('|')==='名前=Jane Q Buyer|住所1（addressLine1・番地・通り）=123 Test Street|住所2（addressLine2・部屋番号など）=Apt 9Z|市（City）=Springfield|州（State）=IL|郵便番号=62704|国=US|電話=2175550123','★★★名前・住所・市・州・郵便番号・国・電話');
  ok(t.j.join('|')==='名前=Jane Q Buyer|住所1（＝addressLine2）=Apt 9Z|住所2（＝addressLine1）=123 Test Street|市=Springfield|州=IL|郵便番号=62704|国=US|電話=2175550123','★★★国際郵便マイページの並び（住所1＝addressLine2・住所2＝addressLine1）');
  ok(t.btn===16,'★★★項目ごとに［コピー］（'+t.btn+'）');
  ok(!/Jane|Test Street|Apt 9Z|62704|2175550123|Springfield/.test(t.ls),'★★★端末（localStorage）に届け先を残さない');
}
await p.click('#trkShipTo button[data-g="j"][data-k="line2"]');
await p.click('#trkShipTo button[data-g="e"][data-k="phone"]');
{
  const t=await p.evaluate(()=>({ clip:window.__clip.slice(), b:document.querySelector('#trkShipTo button[data-g="e"][data-k="phone"]').textContent }));
  ok(t.clip[0]==='Apt 9Z'&&t.clip[1]==='2175550123','★★★［コピー］でその項目だけ写す（'+t.clip.join(',')+'）');
  ok(/コピーしました/.test(t.b),'写したら「コピーしました」');
}
{
  const t=await p.evaluate(()=>{ const b=$('trkBox').getBoundingClientRect();
    return { w:document.documentElement.clientWidth, r:b.right, sw:$('trkBox').scrollWidth, cw:$('trkBox').clientWidth }; });
  if(process.env.SHOT)await p.locator('#trkInfo').screenshot({ path:process.env.SHOT });
  ok(t.r<=t.w+1&&t.sw<=t.cw+1,'★★★届け先を出しても 390px の幅で横にはみ出さない');
}
await p.evaluate(()=>{ window.__mode.noLine2=1; });
await p.click('#trkCheck');
await p.waitForFunction(()=>/addressLine2 が空です/.test($('trkInfo').textContent),null,{timeout:5000});
ok(await p.evaluate(()=>!document.querySelector('#trkShipTo button[data-k="line2"]')),'addressLine2 が空なら、そのコピーは出さずに注意を出す');
console.log('=== ⑩ マイページ用の並び：大文字・カナダの郵便番号 ===');
await p.evaluate(()=>{ window.__mode.ca=1; window.__clip=[]; });
await p.click('#trkCheck');
await p.waitForFunction(()=>/a2v2v6/.test($('trkInfo').textContent),null,{timeout:5000});
{
  const t=await p.evaluate(()=>{ const rows=(i)=>[...document.querySelectorAll('#trkShipTo .trkSG')[i].querySelectorAll('.trkSR')].map((r)=>r.children[1].textContent);
    return { e:rows(0), j:rows(1) }; });
  console.log('   '+t.j.join(' | '));
  ok(t.e[4]==='nl'&&t.e[5]==='a2v2v6'&&t.e[3]==='st. john test','★★★元の届け先は買い手の入力のまま');
  ok(t.j[4]==='NL'&&t.j[5]==='A2V 2V6'&&t.j[6]==='CA','★★★マイページ用は 州・国を大文字、カナダの郵便番号は「A2V 2V6」');
  ok(t.j[3]==='st. john test'&&t.j[0]==='jean test','名前・市はそのまま');
}
await p.click('#trkShipTo button[data-g="j"][data-k="postal"]');
await p.click('#trkShipTo button[data-g="e"][data-k="postal"]');
await p.click('#trkShipTo button[data-g="j"][data-k="state"]');
ok(await p.evaluate(()=>window.__clip.join('|')==='A2V 2V6|a2v2v6|NL'),'★★★［コピー］もマイページ用は直した形・元の欄は元のまま');
{
  const r=await p.evaluate(()=>[trkMypage({ country:'CA', postal:'A2V-2V6' }).postal, trkMypage({ country:'CA', postal:'a2v 2v6' }).postal,
    trkMypage({ country:'CA', postal:'12345' }).postal, trkMypage({ country:'us', state:'ca', postal:'62704-1234' }).postal, trkMypage({ country:'gb', postal:'sw1a 1aa' }).postal]);
  ok(r.join('|')==='A2V 2V6|A2V 2V6|12345|62704-1234|SW1A 1AA','郵便番号の形：カナダは 3＋空白＋3、形が違えば大文字にするだけ（'+r.join(',')+'）');
}
await p.fill('#trkOrder','26-15545-73483');
ok(await p.evaluate(()=>!document.getElementById('trkShipTo')&&TRK.info===null),'★★★注文番号を変えると届け先は消える');
await T.done();
})();
