/* Worker：eBay ストアのストアカテゴリの振り分け（8.214・カジの依頼・2026-12-11）

   今はほぼ全部が「Other items（未分類）」。ストアの店頭で機種ごとに見られるようにする。決まりは shared/storecat.js。
   ・決まり：139973 はタイトルの Switch 2（1-2-Switch は違う）→ Platform（Switch／PS5／PS4／3DS）→ Other Games。
     アーケードのパーツ（三和・セイミツのボタン・レバー）→ Arcade Parts（迷ったものは振り分けない）。フィギュア → Figures。ほかは触らない
   ・「store look」：GetSellerList で全部読み、振り分け先を控える（読むだけ）。Switch 2 のタイトルと迷ったものは社内の Discord に
   ・「store fix N」：N がいまの件数と合うときだけ、ReviseFixedPriceItem で Storefront.StoreCategoryID **だけ**を書き換える（1件ずつ）
   ・スマホで出品（AddFixedPriceItem）にもストアカテゴリを入れる。ほかの Revise はストアカテゴリを送らない（消さない）
   **本物の eBay には書かない**（通信はすべて作り物）。 */
import { readFileSync } from 'node:fs';
import { harness, makeEnv } from './lib.mjs';
import S from '../shared/storecat.js';
const T=harness('Worker：eBay ストアのストアカテゴリの振り分け（8.214）');
const ok=T.ok;

console.log('=== ① 決まり（shared/storecat.js） ===');
{
  const k=(o)=>{ const r=S.classify(o); return (r.key||'-')+(r.unsure?'?':''); };
  ok(k({ cat:'139973', title:'Mario Kart World Nintendo Switch 2 Japan', platform:'Nintendo Switch' })==='switch2','★★★タイトルに Switch 2 → Switch 2（Platform より先）');
  ok(k({ cat:'139973', title:'Donkey Kong Bananza SWITCH2 JP', platform:'' })==='switch2'&&k({ cat:'139973', title:'X switch  2 JP', platform:'' })==='switch2','大文字小文字・空白は問わない');
  ok(k({ cat:'139973', title:'1-2-Switch Nintendo Switch Japan', platform:'Nintendo Switch' })==='switch'&&k({ cat:'139973', title:'1-2 Switch Japan', platform:'Nintendo Switch Lite' })==='switch','★★★1-2-Switch・1-2 Switch は Switch 2 ではない');
  ok(k({ cat:'139973', title:'X', platform:'Nintendo Switch' })==='switch'&&k({ cat:'139973', title:'X', platform:'Nintendo Switch Lite' })==='switch','★★Platform Nintendo Switch／Switch Lite → Switch');
  ok(k({ cat:'139973', title:'X', platform:'Sony PlayStation 5' })==='ps5'&&k({ cat:'139973', title:'X', platform:'Sony PlayStation 4' })==='ps4'&&k({ cat:'139973', title:'X', platform:'Nintendo 3DS' })==='3ds','★★PS5・PS4・3DS');
  ok(k({ cat:'139973', title:'X PS3', platform:'Sony PlayStation 3' })==='othergame'&&k({ cat:'139973', title:'X Wii', platform:'Nintendo Wii' })==='othergame','★★ほかの機種は Other Games（PS3・Wii の古いカテゴリは使わない）');
  ok(k({ cat:'183067', catPath:'Video Games & Consoles:Video Game Accessories:Replacement Parts & Tools', title:'Sanwa Denshi OBSF-30 Push Button Red' })==='arcade'
    &&k({ cat:'1', title:'Seimitsu LS-32 Joystick Lever' })==='arcade','★★三和・セイミツのボタン・レバー → Arcade Parts');
  ok(k({ cat:'1', catPath:'Video Games', title:'Sanwa Denshi T-shirt' })==='-?','★迷うもの（メーカー名だけ）は振り分けない');
  ok(k({ cat:'261068', title:'Banpresto Figure' })==='figure'&&k({ cat:'9', catPath:'Collectibles:Animation Art & Merchandise:Animation Merchandise:Figures', title:'x' })==='figure','★★フィギュア → Figures');
  ok(k({ cat:'9', catPath:'Toys & Hobbies:Models & Kits', title:'Gundam' })==='-','それ以外は触らない');
  /* 8.214 の続き（12/12）：ゲームの周辺機器 → Accessories・Models & Kits:Figures（262324）→ Figures。 */
  const acc=['171831','117042','171837','171858','171814','171821'].map((c)=>S.classify({ cat:c, title:'Carrying Case for Nintendo Switch' }));
  ok(acc.every((r)=>r.key==='accessory'&&r.id==='3859910012'),'★★★周辺機器の6カテゴリ（ケース・コントローラー・保護フィルム・充電・ケーブル・ヘッドセット）→ Accessories（3859910012）');
  ok(k({ cat:'262324', catPath:'Toys & Hobbies:Models & Kits:Figures', title:'Gundam Figure' })==='figure'&&S.classify({ cat:'262324', title:'x' }).id==='3210253012','★★★262324（Models & Kits:Figures）→ Figures');
  ok(['108857','139971','180506','747'].every((c)=>k({ cat:c, title:'X' })==='-'),'★★108857・139971・180506・747 は今のまま触らない');
  ok(k({ cat:'117042', title:'Sanwa Denshi JLF Joystick Lever' })==='arcade'&&k({ cat:'117042', title:'Sanwa Denshi Controller' })==='-?','アーケードのパーツの決まりのほうが先（迷ったものも周辺機器にしない）');
  ok(k({ cat:'139973', title:'Mario Kart World Nintendo Switch 2 Japan', platform:'Nintendo Switch' })==='switch2','ゲームの決まりは変わらない');
}

const m=await import('file://'+process.cwd()+'/proxy-sync/worker.js?storecat=1');
const W=m.__test;
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
const now=new Date().toISOString();
const I=(id,o)=>Object.assign({ id, title:'Game '+id, sku:'E-'+id, cat:'139973', path:'Video Games & Consoles:Video Games', store:'1', type:'FixedPriceItem', platform:'Nintendo Switch', brand:'' }, o);
let listings=[
  I('100000000001'), I('100000000002',{ title:'Mario Kart World Nintendo Switch 2 Japan' }), I('100000000003',{ platform:'Sony PlayStation 5' }),
  I('100000000004',{ platform:'Sony PlayStation 4', store:'5858933012' }), I('100000000005',{ platform:'Nintendo 3DS' }), I('100000000006',{ platform:'Sony PlayStation 3' }),
  I('100000000007',{ cat:'261068', path:'Toys & Hobbies:Action Figures & Accessories:Action Figures', title:'Banpresto Figure', platform:'' }),
  I('100000000008',{ cat:'183067', path:'Video Games & Consoles:Video Game Accessories:Replacement Parts & Tools', title:'Sanwa Denshi OBSF-30 Push Button', platform:'', brand:'Sanwa Denshi' }),
  I('100000000009',{ cat:'1', path:'Video Games', title:'Sanwa Denshi Sticker', platform:'' }),
  I('100000000010',{ cat:'2', path:'Toys & Hobbies:Models & Kits', title:'Gundam Model', platform:'' }),
  I('100000000011',{ type:'Chinese', platform:'Sony PlayStation 5' }),
  I('100000000012',{ platform:'Nintendo Switch Lite', title:'1-2-Switch Japan' }),
];
const PER=5;
let calls=[], notes=[], failId={};
const esc=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const itemX=(x)=>'<Item><ItemID>'+x.id+'</ItemID><ListingType>'+x.type+'</ListingType><PrimaryCategory><CategoryID>'+x.cat+'</CategoryID><CategoryName>'+esc(x.path)+'</CategoryName></PrimaryCategory>'
  +'<SellingStatus><ListingStatus>Active</ListingStatus></SellingStatus><SKU>'+x.sku+'</SKU><Storefront><StoreCategoryID>'+x.store+'</StoreCategoryID><StoreCategory2ID>0</StoreCategory2ID></Storefront>'
  +'<Title>'+esc(x.title)+'</Title><ItemSpecifics>'+(x.platform?'<NameValueList><Name>Platform</Name><Value>'+x.platform+'</Value></NameValueList>':'')
  +(x.brand?'<NameValueList><Name>Brand</Name><Value>'+x.brand+'</Value></NameValueList>':'')+'</ItemSpecifics></Item>';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{}, body=String(o.body||'');
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const name=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    calls.push({ name, body });
    if(name==='GetSellerList'){
      const pg=Number((/<PageNumber>(\d+)/.exec(body)||[])[1]||1), pages=Math.ceil(listings.length/PER);
      const part=listings.slice((pg-1)*PER, pg*PER);
      return new Response('<GetSellerListResponse><Ack>Success</Ack><PaginationResult><TotalNumberOfPages>'+pages+'</TotalNumberOfPages><TotalNumberOfEntries>'+listings.length+'</TotalNumberOfEntries></PaginationResult>'
        +'<HasMoreItems>'+(pg<pages)+'</HasMoreItems><ItemArray>'+part.map(itemX).join('')+'</ItemArray><PageNumber>'+pg+'</PageNumber></GetSellerListResponse>',{ status:200 });
    }
    if(name==='ReviseFixedPriceItem'){
      const id=(/<ItemID>(\d+)/.exec(body)||[])[1];
      if(failId[id])return new Response('<ReviseFixedPriceItemResponse><Ack>Failure</Ack><Errors><ErrorCode>21916750</ErrorCode><ShortMessage>Store category is not valid</ShortMessage></Errors></ReviseFixedPriceItemResponse>',{ status:200 });
      const x=listings.find((l)=>l.id===id); if(x)x.store=(/<StoreCategoryID>(\d+)/.exec(body)||[])[1];
      return new Response('<ReviseFixedPriceItemResponse><Ack>Success</Ack></ReviseFixedPriceItemResponse>',{ status:200 });
    }
    throw new Error('想定外の呼び出し: '+name);
  }
  if(/discord/.test(url)){ notes.push(JSON.parse(body||'{}').content||''); return new Response(null,{ status:204 }); }
  throw new Error('想定外の通信: '+url);
};
const q=(sql)=>env.DB.prepare(sql);
const kick=async(t)=>{ await q(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?1,?2)`).bind(t,now).run(); await W.jobCatFindKick(env); };
const last=async()=>JSON.parse((await q(`SELECT v FROM sync_state WHERE k='store.last'`).first()).v);

console.log('=== ② store look（読むだけ・ページを進める） ===');
{
  await kick('store look');
  calls=[]; notes=[];
  const r1=await W.jobStoreKickTick(env);
  const l=await last();
  console.log('   '+JSON.stringify({ read:r1.read, done:r1.done_all, count:l.count }));
  ok(r1.done_all&&r1.read===12&&calls.filter((c)=>c.name==='GetSellerList').length===3,'★★GetSellerList を最後のページまで読む（100件ずつ・ここでは5件ずつ3ページ）');
  ok(!calls.some((c)=>/Revise/.test(c.name)),'★★★store look は読むだけ（eBay に書かない）');
  const c=l.count;
  ok(c.keys.switch===2&&c.keys.switch2===1&&c.keys.ps5===2&&c.keys.ps4===1&&c.keys['3ds']===1&&c.keys.othergame===1&&c.keys.figure===1&&c.keys.arcade===1,'★★★カテゴリごとの件数');
  ok(c.change===8&&c.same===1&&c.auc===1&&c.unsure===1&&c.skip===1,'★★書き換えが要る8件（PS4 はもう合っている）・オークション1件・迷ったもの1件・触らない1件');
  const n=notes.join('\n');
  ok(/ストアカテゴリの見回り/.test(n)&&/Switch 2 と判定した出品（1件）/.test(n)&&n.indexOf('100000000002　Mario Kart World Nintendo Switch 2 Japan')>=0,'★★Switch 2 と判定したタイトルを社内の Discord に');
  ok(/迷ったもの（振り分けない・1件）/.test(n)&&n.indexOf('Sanwa Denshi Sticker')>=0,'★迷ったものも社内の Discord に');
  const { storeLines }=await import('file://'+process.cwd()+'/proxy-sync/storecat-diag.mjs');
  const lines=storeLines(l,null).join('\n');
  console.log(lines.split('\n').map((x)=>'   '+x).join('\n'));
  ok(!/\d{9,}/.test(lines)&&!/Mario|Sanwa/.test(lines),'★★d1-diag の行は件数と下4桁だけ（商品名は出さない）');
  const { storeSkipLines, STORE_SKIP_SQL }=await import('file://'+process.cwd()+'/proxy-sync/storecat-diag.mjs');
  const sk=(await env.DB.prepare(STORE_SKIP_SQL).all()).results;
  const sl=storeSkipLines(sk).join('\n');
  console.log(sl.split('\n').map((x)=>'   '+x).join('\n'));
  ok(sk.length===1&&sk[0].n===1&&/触らない 1件の eBay カテゴリ/.test(sl)&&/Models & Kits　1件/.test(sl),'★★触らない出品を eBay のカテゴリ（番号と名前）ごとに数える（迷ったもの・振り分けたものは入れない）');
  ok(!/Gundam|Sanwa|Mario/.test(sl),'★★その行に商品名は出さない');
  const t=storeSkipLines([{ cat:'38583', cat_path:'Toys & Hobbies:Games', n:2 },{ cat:'139971', cat_path:'Video Games & Consoles:Consoles', n:5 },{ cat:'1', cat_path:'Other 123456789012', n:1 }]);
  ok(/触らない 8件/.test(t[0])&&/139971/.test(t[1])&&/38583/.test(t[2])&&/…9012/.test(t[3])&&!/123456789012/.test(t.join()),'多い順・合計・9桁以上の数字は下4桁');
}

console.log('=== ③ store fix N（件数を見てから・Storefront だけ） ===');
{
  await kick('store fix 5');
  calls=[];
  await W.jobStoreKickTick(env);
  let l=await last();
  ok(l.refused&&/いま 8件/.test(l.err)&&!calls.some((c)=>/Revise/.test(c.name)),'★★★件数が合わなければ書き換えない');
  failId['100000000003']=1;
  await kick('store fix 8');
  calls=[]; notes=[];
  await W.jobStoreKickTick(env);
  l=await last();
  const rv=calls.filter((c)=>c.name==='ReviseFixedPriceItem');
  console.log('   '+JSON.stringify({ n:rv.length, done:l.done, fail:l.fail, fails:l.fails, body:rv[0]&&rv[0].body }));
  ok(rv.length===8&&l.done===7&&l.fail===1,'★★★8件を1件ずつ書き換え（失敗1件は理由を控えて続ける）');
  ok(rv.every((c)=>/<Storefront><StoreCategoryID>\d+<\/StoreCategoryID><\/Storefront>/.test(c.body)&&!/StartPrice|Quantity|PictureDetails|Description|StoreCategory2ID|Title|ShippingDetails|SellerProfiles/.test(c.body)),
    '★★★送るのは ItemID と Storefront.StoreCategoryID だけ（価格・数量・写真・説明・2つ目は送らない）');
  ok(!rv.some((c)=>/100000000011|100000000004|100000000009|100000000010/.test(c.body)),'★★オークション・もう合っている・迷ったもの・触らないものは書き換えない');
  ok(listings.find((x)=>x.id==='100000000002').store==='54855579012'&&listings.find((x)=>x.id==='100000000008').store==='54855582012'&&listings.find((x)=>x.id==='100000000007').store==='3210253012','振り分け先に入った');
  ok(l.done_all&&notes.some((x)=>/振り分けが終わりました：書き換えた 7件・できなかった 1件/.test(x)&&/…0003 21916750 Store category is not valid/.test(x)),'★終わったら件数と、できなかった出品（下4桁と理由）を知らせる');
  /* 8.214 の続き：「store skip」で社内の Discord に送る一覧（例・できなかった出品）。 */
  const D=await import('file://'+process.cwd()+'/proxy-sync/storecat-diag.mjs');
  const er=(await env.DB.prepare(D.STORE_ERR_SQL).all()).results;
  const ex0=(await env.DB.prepare(D.STORE_SKIP_EX_SQL).all()).results;
  ok(er.length===1&&er[0].item_id==='100000000003'&&/21916750/.test(er[0].err)&&ex0.length===0,'★store fix でできなかった出品を引ける・10件未満のカテゴリは例に出さない');
  const ex=[{ cat:'171831', cat_path:'Video Game Accessories:Bags', item_id:'111111111101', title:'Case A', n:91 },{ cat:'171831', cat_path:'Video Game Accessories:Bags', item_id:'111111111102', title:'Case B', n:91 },
    { cat:'262324', cat_path:'Models & Kits:Figures', item_id:'222222222201', title:'Figure X', n:60 }];
  const sm=D.storeSkipDiscordMsgs(ex, er).join('\n');
  ok(/171831　Video Game Accessories:Bags（91件）/.test(sm)&&/111111111102｜Case B/.test(sm)&&/262324/.test(sm)&&/store fix でできなかった出品（1件）/.test(sm)&&/100000000003｜.*｜21916750/.test(sm),'★★Discord 向け：カテゴリごとの例（ItemID の全桁と英題）と、できなかった出品');
  const DG=await import('file://'+process.cwd()+'/proxy-sync/d1-diag.mjs');
  ok(DG.catFindKickSql('store skip','2026-12-12T00:00:00Z')===''&&DG.catFindKickSql(' pics ng ','2026-12-12T00:00:00Z')==='','★「store skip」「pics ng」は pj-sync に印を置かない（Discord に送るだけ）');
  const fails=['…0003 写真を預け直せませんでした：createImageFromUrl が 400','…9999 写真を預け直せませんでした：createImageFromUrl が 400'];
  const tl=D.picsNgTails(fails);
  const pr=(await env.DB.prepare(D.picsNgSql(tl)).all()).results;
  const pm=D.picsNgDiscordMsgs(fails, pr).join('\n');
  ok(tl.join()==='0003,9999'&&/100000000003｜.+｜写真を預け直せませんでした：createImageFromUrl が 400/.test(pm)&&/…9999｜（出品中に見当たりません）/.test(pm),'★★pics ng：下4桁から ItemID の全桁と英題を引く（見当たらなければそう書く）');
  ok(D.picsNgSql(["1'; DROP TABLE x;--"])==='','下4桁でないものは SQL に入れない');
  /* もう一度見回ると、書き換えた分は「合っている」になる。 */
  await kick('store look'); await W.jobStoreKickTick(env);
  l=await last();
  ok(l.count.same===8&&l.count.change===1,'★もう一度見回ると、書き換えた7件＋前から合っていた1件が「合っている」');
}

console.log('=== ④ スマホで出品・ほかの Revise ===');
{
  const x=(cols)=>W.directItemXml({ sku:'D-1', cols }, [], 'u');
  const a=x({ '*Category':'139973', '*Title':'Gran Turismo 7 PS5 Japan', '*C:Platform':'Sony PlayStation 5' });
  const b=x({ '*Category':'139973', '*Title':'X', '*C:Platform':'Nintendo Switch', 'StoreCategory':'54855579012' });
  const c=x({ '*Category':'2', '*Title':'Gundam Model' });
  ok(/<Storefront><StoreCategoryID>54855580012<\/StoreCategoryID><\/Storefront>/.test(a),'★★★スマホで出品（AddFixedPriceItem）にもストアカテゴリを入れる（決まりで決める）');
  ok(/<StoreCategoryID>54855579012</.test(b),'画面が入れた StoreCategory を使う');
  ok(!/Storefront/.test(c),'決まらない品は送らない（Other items のまま）');
  const d=x({ '*Category':'171831', '*Title':'Carrying Case for Nintendo Switch 2' });
  const e=x({ '*Category':'262324', '*Title':'Gundam Figure' });
  ok(/<StoreCategoryID>3859910012</.test(d)&&/<StoreCategoryID>3210253012</.test(e),'★★スマホで出品：周辺機器は Accessories・262324 は Figures');
  const src=readFileSync('proxy-sync/worker.js','utf8');
  const hits=(src.match(/<Storefront>/g)||[]).length;
  /* 8.260 新規出品が1か所増えた（バリエーション出品の varItemXml）。直し（Revise）で送るのは今までどおり store fix だけ。 */
  const inVar=((/function varItemXml[\s\S]*?\n}\n/.exec(src)||[''])[0].match(/<Storefront>/g)||[]).length;
  ok(hits===3&&inVar===1,'★★★<Storefront> を送るのは新規出品（スマホで出品・バリエーション出品）と store fix の3か所だけ（価格・数量・写真の Revise はストアカテゴリを送らない＝消さない）');
  ok(/const EBAY_WRITE_CALLS = \["ReviseFixedPriceItem", "ReviseInventoryStatus"\];/.test(src),'書き込みの呼び出しは今までの2つのまま（ReviseItem は足していない）');
}
await T.done();
