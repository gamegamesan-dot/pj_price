/* Worker・点検・pj-title：出品中の1件の英題と Brand を直す／日本語名の頭のブランドを優先（8.221・カジの報告・12/13）

   起きたこと：スマホで出品した「DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット」が Brand「Good Smile Company」・
   英題「Good Smile Company Fist of the North Star …」で出ていた。正しいブランドは DIGACTION。
   ・cat_find「item fix <ItemID> brand <Brand> title <英題>」で、ReviseFixedPriceItem に ItemID・Title・ItemSpecifics だけを送る
     （売値・数量・配送ポリシーは送らない＝変えない）。ほかの項目で前の Brand と同じ値も直す
   ・直したら GetItem で読み直して控える（item.fix.last）。pj の控え（items・direct_list）もそろえ、item.fix.log（GET /direct/fixes）に残す
   ・「item look」は読むだけ。出品中でない品・80字を超える英題は直さない
   ・pj-title：日本語名の頭にブランド名（表にあるもの）があれば、AI・Amazon のブランド欄より先に使う
   ・点検「brand check」：スマホで出品した品の Brand と日本語名の食い違いを一覧にする（読むだけ）
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import path from 'node:path';
import { harness, loadWorker, makeEnv, get, asJson, ROOT } from './lib.mjs';
const T=harness('出品中の1件の英題と Brand を直す・日本語名の頭のブランド（8.221）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('itemfix');
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt',
  LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });

const ID='880202091409', SKU='D-B0F1BSYZ8D-N-2612131502', ASIN='B0F1BSYZ8D';
const OLD_T='Good Smile Company Fist of the North Star Yuda & Rei Digaction Figure Japan';
const NEW_T='DIGACTION Fist of the North Star Yuda & Rei White Hair Figure Set Japan Import';
/* eBay の出品（作り物）。Revise で送られた Title・ItemSpecifics だけを入れ替える。 */
const item={ title:OLD_T, status:'Active', price:'89.99', qty:'1', prof:'W1000',
  specs:[['Brand',['Good Smile Company']],['Manufacturer',['Good Smile Company']],['Franchise',['Fist of the North Star']],['Type',['Action Figure']],['Character',['Yuda','Rei']]] };
const x=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const ux=(s)=>String(s).replace(/&lt;/g,'<').replace(/&amp;/g,'&');
let sent=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/catalog\/2022-04-01\/items\?/.test(url))
    return new Response(JSON.stringify({ items:[{ asin:ASIN, attributes:{},
      summaries:[{ itemName:'DIGACTION', brand:'グッドスマイルカンパニー(GOOD SMILE COMPANY)', manufacturer:'ディグアクション' }], productTypes:[] }] }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'], body=String(o.body||'');
    sent.push({ call, body });
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item><ItemID>'+ID+'</ItemID>'
      +'<Title>'+x(item.title)+'</Title><PrimaryCategory><CategoryID>261055</CategoryID></PrimaryCategory><Quantity>'+item.qty+'</Quantity>'
      +'<SellingStatus><ListingStatus>'+item.status+'</ListingStatus><CurrentPrice currencyID="USD">'+item.price+'</CurrentPrice></SellingStatus>'
      +'<ItemSpecifics>'+item.specs.map(([n,v])=>'<NameValueList><Name>'+x(n)+'</Name>'+v.map((y)=>'<Value>'+x(y)+'</Value>').join('')+'</NameValueList>').join('')+'</ItemSpecifics>'
      +'</Item></GetItemResponse>',{status:200});
    if(call==='ReviseFixedPriceItem'){
      const t=/<Title>([\s\S]*?)<\/Title>/.exec(body); if(t)item.title=ux(t[1]);
      const sp=[], re=/<NameValueList><Name>([\s\S]*?)<\/Name>([\s\S]*?)<\/NameValueList>/g; let m;
      while((m=re.exec(body)))sp.push([ux(m[1]),[...m[2].matchAll(/<Value>([\s\S]*?)<\/Value>/g)].map((z)=>ux(z[1]))]);
      if(sp.length)item.specs=sp;
      return new Response('<?xml version="1.0"?><ReviseFixedPriceItemResponse><Ack>Success</Ack></ReviseFixedPriceItemResponse>',{status:200});
    }
    return new Response('<?xml version="1.0"?><X><Ack>Failure</Ack></X>',{status:200});
  }
  if(/discord/.test(url))return new Response(null,{status:204});
  return new Response('{}',{status:200});
};
/* pj の控え：items と direct_list。 */
await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_sku,ebay_item_id,ebay_qty,ebay_price,ebay_ship_profile,weight_g,updated_at)
  VALUES (?1,'new','ebay',?2,?3,?4,1,89.99,'W1000',300,'x')`).bind(ASIN,OLD_T,SKU,ID).run();
const XML0='<Item><Title>'+x(OLD_T)+'</Title><StartPrice>89.99</StartPrice><Quantity>1</Quantity><ItemSpecifics>'
  +'<NameValueList><Name>Brand</Name><Value>Good Smile Company</Value></NameValueList>'
  +'<NameValueList><Name>Manufacturer</Name><Value>Good Smile Company</Value></NameValueList>'
  +'<NameValueList><Name>Type</Name><Value>Action Figure</Value></NameValueList></ItemSpecifics>'
  +'<SellerProfiles><SellerShippingProfile><ShippingProfileName>W1000</ShippingProfileName></SellerShippingProfile></SellerProfiles></Item>';
await env.DB.prepare(`INSERT INTO direct_list (id,state,sku,jan,asin,cond,qty,cost_yen,title,title_ja,cat,price,item_xml,item_id,made_at,at)
  VALUES ('d1','added',?1,'4595985300635',?2,'N',1,5000,?3,?4,'261055',89.99,?5,?6,'2026-12-13T06:03:00Z','2026-12-13T06:03:00Z')`)
  .bind(SKU,ASIN,OLD_T,'DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット',XML0,ID).run();

console.log('=== ① 項目の直し方（Brand と、前の Brand と同じ値）===');
{
  const r=W.itemFixSpecs([{ name:'Brand', values:['Good Smile Company'] },{ name:'Manufacturer', values:['good smile company'] },{ name:'Type', values:['Action Figure'] }],'DIGACTION');
  ok(r.specs[0].values[0]==='DIGACTION'&&r.specs[1].values[0]==='DIGACTION'&&r.specs[2].values[0]==='Action Figure','★★★Brand と、前の Brand と同じ値（大文字小文字は見ない）を DIGACTION に・ほかはそのまま');
  ok(r.old.join()==='Good Smile Company'&&r.changed.join()==='Brand,Manufacturer','前の Brand と直した項目名を返す');
  const r2=W.itemFixSpecs([{ name:'Type', values:['Figure'] }],'DIGACTION');
  ok(r2.specs.some((s)=>s.name==='Brand'&&s.values[0]==='DIGACTION'),'Brand が無ければ足す');
  const b=W.itemFixBody(ID,NEW_T,r.specs);
  ok(/<ItemID>880202091409<\/ItemID>/.test(b)&&/<Title>DIGACTION Fist of the North Star Yuda &amp; Rei White Hair Figure Set Japan Import<\/Title>/.test(b),'★★送るのは ItemID・Title');
  ok(!/StartPrice|Quantity|SellerProfiles|Shipping|ReturnPolicy|Payment|PictureDetails|Description/.test(b),'★★★売値・数量・配送ポリシー・写真・説明文は送らない');
  const xm=W.itemFixXml(XML0,NEW_T,['Good Smile Company'],'DIGACTION');
  ok(xm.indexOf('<Title>DIGACTION Fist')>=0&&xm.indexOf('Good Smile')<0&&xm.indexOf('<StartPrice>89.99</StartPrice>')>=0&&xm.indexOf('W1000')>=0,'控えの XML の英題と Brand だけ書き換える');
}

console.log('=== ② item look（読むだけ）===');
{
  sent=[];
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?1,'x')`).bind('item look '+ID).run();
  await W.jobCatFindKick(env);
  const v=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='item.fix.last'`).first()).v);
  ok(v.ok&&v.before.brand==='Good Smile Company'&&v.before.title===OLD_T&&v.before.status==='Active','今の英題と Brand を読む');
  ok(v.amz&&/GOOD SMILE COMPANY/.test(v.amz.brand)&&v.amz.manufacturer==='ディグアクション','★★原因を見るため Amazon のブランド欄・メーカー欄を控える');
  ok(!sent.some((s)=>s.call==='ReviseFixedPriceItem'),'★★★look は eBay を書き換えない');
}

console.log('=== ③ 直さない場合（80字を超える英題・出品中でない）===');
{
  sent=[];
  const r=await W.itemFix(env,ID,'DIGACTION','x'.repeat(81),false);
  ok(!r.ok&&/80字/.test(r.err)&&!sent.length,'80字を超える英題は送らない');
  item.status='Completed';
  const r2=await W.itemFix(env,ID,'DIGACTION',NEW_T,false);
  ok(!r2.ok&&/出品中ではありません/.test(r2.err)&&!sent.some((s)=>s.call==='ReviseFixedPriceItem'),'★★出品中でない品は直さない');
  item.status='Active';
}

console.log('=== ④ item fix（直す）===');
{
  sent=[];
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?1,'x')`)
    .bind('item fix '+ID+' brand DIGACTION title '+NEW_T).run();
  await W.jobCatFindKick(env);
  const v=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='item.fix.last'`).first()).v);
  console.log('   '+JSON.stringify({ ok:v.ok, err:v.err, changed:v.changed, after:v.after }));
  ok(v.ok&&v.after.title===NEW_T&&v.after.brand==='DIGACTION','★★★eBay から読み直した英題と Brand が新しい値');
  const rv=sent.filter((s)=>s.call==='ReviseFixedPriceItem');
  ok(rv.length===1&&!/StartPrice|<Quantity>|SellerProfiles|Shipping/.test(rv[0].body),'★★★Revise は1回・売値・数量・配送ポリシーは送らない');
  ok(item.price==='89.99'&&item.qty==='1'&&item.prof==='W1000','売値・数量・配送ポリシーは変わらない');
  ok(item.specs.find((s)=>s[0]==='Manufacturer')[1][0]==='DIGACTION'&&item.specs.find((s)=>s[0]==='Type')[1][0]==='Action Figure'
     &&item.specs.find((s)=>s[0]==='Character')[1].join()==='Yuda,Rei','★★ほかの項目の Good Smile Company も直す・それ以外の項目はそのまま');
  const it=await env.DB.prepare(`SELECT title, ebay_qty AS qty, ebay_price AS price, ebay_ship_profile AS prof FROM items WHERE ebay_item_id=?1`).bind(ID).first();
  const dl=await env.DB.prepare(`SELECT title, item_xml FROM direct_list WHERE item_id=?1`).bind(ID).first();
  ok(it.title===NEW_T&&it.qty===1&&+it.price===89.99&&it.prof==='W1000','★★pj の控え（items）の英題をそろえる（数量・売値・ポリシーはそのまま）');
  ok(dl.title===NEW_T&&/<Value>DIGACTION<\/Value>/.test(dl.item_xml)&&dl.item_xml.indexOf('Good Smile')<0,'★★スマホで出品の控え（direct_list）の英題と Brand もそろえる');
  const f=await asJson(await worker.fetch(get('/direct/fixes'),env));
  const row=(f.body.rows||[])[0]||{};
  ok(f.status===200&&row.item_id===ID&&row.title===NEW_T&&row.brand==='DIGACTION'&&row.old.join()==='Good Smile Company','★★GET /direct/fixes で画面が出品リストの行をそろえられる');
}

console.log('=== ⑤ 点検の表示（ログは下4桁だけ・英題は Discord にだけ）===');
{
  const { itemFixReport }=await import('../proxy-sync/mwship-diag.mjs');
  const v=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='item.fix.last'`).first()).v);
  const r=itemFixReport(v), log=r.lines.join('\n'), dis=r.discord.join('\n');
  ok(/…1409/.test(log)&&log.indexOf(ID)<0&&log.indexOf('Fist of the North Star')<0&&log.indexOf(SKU)<0,'★★★ログに英題・SKU・ItemID 全桁を出さない');
  ok(/Brand「Good Smile Company」/.test(log)&&/Brand「DIGACTION」/.test(log)&&/Manufacturer/.test(log),'ログに前後の Brand と直した項目名');
  ok(dis.indexOf(NEW_T)>=0&&dis.indexOf(ID)>=0&&/ディグアクション/.test(dis),'社内の Discord には英題・ItemID・Amazon の欄');
  const { catFindKickSql }=await import('../proxy-sync/d1-diag.mjs');
  ok(catFindKickSql('item show','2026-12-13T00:00:00Z')===''&&catFindKickSql('brand check','2026-12-13T00:00:00Z')==='','item show・brand check は pj-sync に頼まない（読むだけ）');
  ok(/item fix 880202091409 brand DIGACTION title DIGACTION Fist of the North Star Yuda & Rei White Hair/.test(catFindKickSql('item fix '+ID+' brand DIGACTION title '+NEW_T,'2026-12-13T00:00:00Z')),'item fix は英題の & もそのまま頼める');
}

console.log('=== ⑥ 点検「brand check」（読むだけ）===');
{
  const B=await import('../proxy-sync/brandcheck-diag.mjs');
  const bx=(b)=>'<Name>Brand</Name><Value>'+b+'</Value></NameValueList>';
  const rows=[
    { item_id:'111111111111', sku:'D-A', title_ja:'DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット', bx:bx('Good Smile Company') },
    { item_id:'222222222222', sku:'D-B', title_ja:'バンダイスピリッツ 一番くじ ドラゴンボール', bx:bx('Bandai Spirits') },
    { item_id:'333333333333', sku:'D-C', title_ja:'バンダイ ガシャポン', bx:bx('Bandai Spirits') },
    { item_id:'444444444444', sku:'D-D', title_ja:'NEWBRAND 北斗の拳 ケンシロウ', bx:bx('Good Smile Company') },
    { item_id:'555555555555', sku:'D-E', title_ja:'ねんどろいど 初音ミク', bx:bx('Good Smile Company') },
    { item_id:'666666666666', sku:'D-F', title_ja:'北斗の拳 ラオウ フィギュア', bx:bx('Good Smile Company') },
    { item_id:'777777777777', sku:'D-G', title_ja:'figma 鬼滅の刃', bx:bx('Max Factory') },
    { item_id:'888888888888', sku:'D-H', title_ja:'S.H.Figuarts 孫悟空', bx:bx('Bandai Spirits') },
    { item_id:'111111111111', sku:'D-A', title_ja:'DIGACTION 重複', bx:bx('Good Smile Company') },
  ];
  const r=B.brandCheckReport(rows), k=(id)=>(r.hits.find((h)=>h.id===id)||{}).kind;
  ok(k('111111111111')==='A'&&r.hits.find((h)=>h.id==='111111111111').want==='DIGACTION','★★★A：日本語名の頭の DIGACTION と Brand が違う');
  ok(!k('222222222222')&&!k('333333333333'),'頭のブランドと同じ（Bandai Spirits は Bandai で始まる）なら出さない');
  ok(k('444444444444')==='B','B：表に無い英字の頭（NEWBRAND）が Brand に無い');
  ok(!k('555555555555')&&!k('777777777777')&&!k('888888888888'),'ねんどろいど・figma・S.H.Figuarts（商品ライン）は出さない');
  ok(k('666666666666')==='C','C：Brand が Good Smile Company なのに日本語名に GSC の名前・ラインが無い');
  ok(r.hits.filter((h)=>h.id==='111111111111').length===1,'同じ ItemID は1回だけ');
  const log=r.lines.join('\n'), dis=r.discord.join('\n');
  ok(log.indexOf('北斗')<0&&log.indexOf('111111111111')<0&&/…1111/.test(log)&&dis.indexOf('北斗の拳')>=0&&dis.indexOf('111111111111')>=0,'★★ログは下4桁だけ・日本語名は Discord にだけ');
  ok(/FROM direct_list/.test(B.BRAND_CHECK_SQL)&&B.BRAND_CHECK_SQL.indexOf('?')<0&&!/UPDATE|INSERT|DELETE/i.test(B.BRAND_CHECK_SQL),'読むだけの SQL（? なし）');
}

console.log('=== ⑦ pj-title：日本語名の頭のブランドを先に ===');
{
  const TT=(await import('file://'+path.join(ROOT,'proxy-title/worker.js')+'?t='+Date.now())).__test;
  ok(TT.figBrandLead('DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット')==='DIGACTION'&&TT.figBrandLead('【ディグアクション】北斗の拳')==='DIGACTION','★★日本語名の頭の DIGACTION（かな書きも）');
  ok(TT.figBrandLead('北斗の拳 DIGACTION')==='','頭でなければ使わない');
  const f={ brand:'Good Smile Company' }, lg=[];
  TT.figBrandLeadFix(f,'DIGACTION『北斗の拳』ユダ＆レイ(白髪) セット','',lg);
  ok(f.brand==='DIGACTION'&&/DIGACTION/.test(lg.join()),'★★★AI・Amazon の Good Smile Company より日本語名の頭の DIGACTION');
  const f2={ brand:'Bandai Spirits' }; TT.figBrandLeadFix(f2,'バンダイ 一番くじ','',[]);
  ok(f2.brand==='Bandai Spirits','Bandai Spirits は Bandai で始まるのでそのまま');
  const f3={ brand:'Kotobukiya' }; TT.figBrandLeadFix(f3,'DIGACTION 北斗の拳','Kotobukiya',[]);
  ok(f3.brand==='Kotobukiya','商品名の【メーカー】で決めたブランドは変えない');
  ok(/begins with a brand name/.test(TT.FIG_SYSTEM||''),'AI にも「日本語名の頭のブランドがブランド（Amazon の欄は販売元のことがある）」と伝える');
}
T.done();
