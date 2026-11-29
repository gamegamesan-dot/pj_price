/* 決まり＋Worker：eBay の「発送待ち」（8.123・カジの依頼）

   ・売れてまだ発送していない注文を、一覧を開くたびに eBay から読む
   ・重さが空＝重さ待ち／入れたら＝ラベル待ち／作成中／作成済み／要確認（理由つき）
   ・内容品の表（種類ごと）：表に無い種類・電池ありは要確認。HS コードは空でもよい（アメリカあては印）
   ・送り方：アメリカ＝Zonos／それ以外＝国際郵便マイページ。2kg 超・3辺の合計 90cm 超は要確認（EMS）
   ・申告する金額＝商品代金の合計（買い手が払った送料は入れない）
   ・同じ買い手・同じ送り先の注文は「まとめ A・B…」の印（買い手の ID・住所は返さない・控えない）
   ・Claude が読む口（ラベル待ちだけ・URL なし）と書く口（作成中・作成済み・要確認）
   ・**買い手の氏名・住所・電話・メールは D1 にも返事にも出さない** */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SHIPQ from '../shared/shipq.js';
const T=harness('決まり＋Worker：eBay の発送待ち（8.123）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('shipq');

console.log('=== ① 内容品の表・送り方・状態（決まりは1か所）===');
{
  const k=SHIPQ.kindsOf('');
  ok(k['139973'].name==='Video game software (No battery)'&&k['139973'].hs===''&&k['139973'].origin==='',
     '★★★初期値：ゲームソフト（HS コード・原産国は空＝推測で入れない）');
  ok(k.cart.name==='videogame cartridge (No battery)','★★★初期値：カートリッジのみ');
  ok(k['261055'].name==='Plastic toy figure (No glue, No battery)'&&k['261055'].hs==='9503.00.0090'&&k['261055'].origin==='China'
     &&k['261068'].hs==='9503.00.0090','★★★初期値：フィギュア（9503.00.0090・China）');
  ok(SHIPQ.kindKey('E-B0ABCDEFGH-C','139973')==='cart'&&SHIPQ.kindKey('E-B0ABCDEFGH','139973')==='139973'
     &&SHIPQ.kindKey('W-4902370550001','261055')==='261055','★★★種類はカテゴリ番号。SKU が -C ならカートリッジのみ');
  const c=SHIPQ.cfgOf({});
  ok(SHIPQ.wayOf('US',c)==='zonos'&&SHIPQ.wayOf('DE',c)==='jppost'&&SHIPQ.wayOf('',c)==='','★★★アメリカ＝Zonos／それ以外＝国際郵便マイページ');
  ok(SHIPQ.wayOf('US',SHIPQ.cfgOf({ shipWayUs:'jppost' }))==='jppost','★⚙で変えられる');
  const L=(o)=>Object.assign({ sku:'W-4902370550001', cat:'139973', qty:1, usd:30 },o);
  ok(SHIPQ.judge({ service:'EconomyX', country:'US', lines:[L()] },c).state==='wait','★★★重さが空なら「重さ待ち」');
  let j=SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:180, lines:[L()] },c);
  ok(j.state==='ready'&&j.way==='zonos'&&j.hs_missing===true,'★★★重さを入れたら「ラベル待ち」。アメリカあてで HS が空なら印（要確認にはしない）');
  ok(SHIPQ.judge({ service:'EconomyX', country:'DE', weight_g:180, lines:[L()] },c).hs_missing===false,'★アメリカ以外は HS の印を出さない');
  j=SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:180, lines:[L({ cat:'999999' })] },c);
  ok(j.state==='hold'&&/内容品の表が未登録/.test(j.why)&&j.auto_hold===true,'★★★表に無い種類は「要確認（内容品の表が未登録）」');
  j=SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:180, lines:[L({ cat:'777' })] },SHIPQ.cfgOf({ shipKinds:'777|Toy with battery|||1|' }));
  ok(j.state==='hold'&&/電池あり/.test(j.why),'★★★電池ありの種類は自動では進めない');
  ok(/EMS/.test(SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:2001, lines:[L()] },c).why)
     &&SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:2000, lines:[L()] },c).state==='ready','★★★2kg を超えたら「要確認（EMS）」（ちょうど 2kg は進める）');
  ok(/EMS/.test(SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:300, lines:[L({ dims_cm:95 })] },c).why),'★★★3辺の合計が 90cm を超えそうな品も「要確認（EMS）」');
  ok(SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:300, lines:[L({ usd:30 }),L({ usd:12.5, qty:2 })] },c).usd===42.5,'★★★申告する金額は商品代金の合計');
  ok(SHIPQ.judge({ state:'done', service:'EconomyX', country:'US', weight_g:99999, lines:[L()] },c).state==='done','★作成済みはそのまま');
  ok(SHIPQ.judge({ state:'hold', why:'住所が読めない', service:'EconomyX', country:'US', weight_g:100, lines:[L()] },c).why==='住所が読めない','★手で付けた理由を出す');
  ok(SHIPQ.fileOf('12-34567-89012')==='label-12-34567-89012.pdf','★★★PDF の名前は label-<注文番号>.pdf');
}

console.log('=== ①の2 送り方は、買い手が選んだ配送で分ける ===');
{
  const c=SHIPQ.cfgOf({});
  const L=(o)=>Object.assign({ sku:'W-4902370550001', cat:'139973', qty:1, usd:30 },o);
  let m=SHIPQ.methodOf({ service:'JP_EconomyShippingFromOutsideUS', country:'US', ship_paid:15 },c);
  ok(m.method==='airpacket'&&/JP_EconomyShippingFromOutsideUS/.test(m.why),'★★★エコノミーを選んだ注文 → エアパケット（理由にサービス名）');
  m=SHIPQ.methodOf({ service:'JP_StandardShippingFromOutsideUS', country:'DE', ship_paid:40 },c);
  ok(m.method==='ems','★★★スタンダードを選んだ注文 → EMS（アメリカ以外でも）');
  m=SHIPQ.methodOf({ service:'OtherInternational', country:'US', ship_paid:35 },c);
  ok(m.method==='ems'&&/送料 \$35\.00/.test(m.why),'★★★サービス名で決まらないときだけ送料の額で見る（アメリカ $35 以上＝EMS）');
  ok(SHIPQ.methodOf({ service:'OtherInternational', country:'US', ship_paid:15 },c).method==='airpacket','★★$35 未満はエアパケット');
  ok(SHIPQ.methodOf({ service:'JP_EconomyX', country:'US', ship_paid:99 },c).method==='airpacket','★★★サービス名が主（額が大きくてもエコノミーはエアパケット）');
  ok(SHIPQ.methodOf({ service:'OtherInternational', country:'DE', ship_paid:40 },c).method===''
     &&SHIPQ.methodOf({ service:'', country:'US', ship_paid:0 },c).method==='','★★★どちらにも当たらなければ決めない');
  ok(SHIPQ.methodOf({ service:'OtherInternational', country:'US', ship_paid:30 },SHIPQ.cfgOf({ shipEmsUsd:'25' })).method==='ems'
     &&SHIPQ.methodOf({ service:'Tokkyu', country:'DE' },SHIPQ.cfgOf({ shipSvcStd:'Standard, tokkyu' })).method==='ems','★★額の境目と言葉は⚙で変えられる');
  let j=SHIPQ.judge({ service:'OtherInternational', country:'DE', weight_g:200, lines:[L()] },c);
  ok(j.state==='hold'&&/送り方が決まらない/.test(j.why)&&/OtherInternational/.test(j.why),'★★★当たらない配送は「要確認（送り方が決まらない）」');
  j=SHIPQ.judge({ service:'EconomyX', country:'US', weight_g:2500, lines:[L()] },c);
  ok(j.state==='hold'&&/EMS/.test(j.why)&&j.method==='airpacket','★★★エコノミーの注文でも 2kg 超は「要確認（EMS）」のまま');
  j=SHIPQ.judge({ service:'StandardX', country:'US', weight_g:2500, lines:[L({ dims_cm:120 })] },c);
  ok(j.state==='ready'&&j.method==='ems'&&j.method_ja==='EMS'&&j.way==='zonos'&&j.way_ja==='Zonos（EMS・関税の前払い）',
     '★★★スタンダードの注文は EMS で進める（アメリカは Zonos の EMS）');
  j=SHIPQ.judge({ service:'StandardX', country:'FR', weight_g:500, lines:[L()] },c);
  ok(j.way==='jppost'&&j.way_ja==='国際郵便マイページ（EMS）','★★それ以外の国は国際郵便マイページの EMS');
  j=SHIPQ.judge({ service:'EconomyX', country:'FR', weight_g:500, lines:[L()] },c);
  ok(j.method_ja==='エアパケット'&&j.way_ja==='国際郵便マイページ（国際エアパケット＋特定記録）','★★エコノミーは国際エアパケット＋特定記録');
}

/* ---- Worker：eBay のまね ---- */
let orders=[], getItemN=0, asked=[];
const CATS={ '111':'139973', '222':'261055', '333':'139973', '444':'555555' };
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/sell\/fulfillment\/v1\/order\?/.test(url)){
    asked.push(new URL(url).searchParams.get('filter'));
    return new Response(JSON.stringify({ orders, total:orders.length }),{status:200});
  }
  if(/ws\/api\.dll/.test(url)){
    getItemN++;
    const id=(/<ItemID>(\d+)<\/ItemID>/.exec(String(o.body||''))||[])[1]||'';
    return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID>'
      +'<PrimaryCategory><CategoryID>'+(CATS[id]||'')+'</CategoryID></PrimaryCategory><Title>x</Title>'
      +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus></SellingStatus><Quantity>1</Quantity></Item></GetItemResponse>',{status:200});
  }
  return new Response('{}',{status:200});
};
const BUYER=(name,zip,a1,cc)=>({ buyer:{ username:name, taxAddress:{ postalCode:zip } },
  fulfillmentStartInstructions:[{ shippingStep:{ shippingServiceCode:'JP_EconomyInternational',
    shipTo:{ fullName:'John Q Buyer', primaryPhone:{ phoneNumber:'555-0100' }, email:'buyer@example.com',
      contactAddress:{ addressLine1:a1, city:'Springfield', stateOrProvince:'IL', postalCode:zip, countryCode:cc } } } }] });
const ord=(id,who,lines,o)=>Object.assign({ orderId:id, creationDate:'2026-11-29T01:00:00.000Z',
  pricingSummary:{ deliveryCost:{ value:'15.00', currency:'USD' } },
  orderFulfillmentStatus:'NOT_STARTED', orderPaymentStatus:'PAID', cancelStatus:{ cancelState:'NONE_REQUESTED' },
  lineItems:lines.map((l,k)=>({ lineItemId:id+'-'+k, legacyItemId:l.item, sku:l.sku, title:l.title||('Game '+l.item),
    quantity:l.qty||1, lineItemCost:{ value:String(l.usd), currency:'USD' },
    total:{ value:String(l.usd+12), currency:'USD' } })) },who,o||{});
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ fx:'150' } }),new Date().toISOString()).run();
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
orders=[
  ord('11-11111-11111',BUYER('alice_secret','90210','123 Secret St','US'),[{ item:'111', sku:'W-4902370550001', usd:30 }]),
  ord('22-22222-22222',BUYER('alice_secret','90210','123 Secret St','US'),[{ item:'222', sku:'E-B0ABCDEFGH', usd:55 },{ item:'333', sku:'E-B0ABCDEFGI-C', usd:20, qty:2 }]),
  ord('33-33333-33333',BUYER('bob_secret','10115','1 Hidden Str','DE'),[{ item:'111', sku:'W-4902370550001', usd:30 }]),
  ord('44-44444-44444',BUYER('carol_secret','75001','9 Rue Cachee','FR'),[{ item:'444', sku:'E-B0ABCDEFGJ', usd:80 }]),
  ord('55-55555-55555',BUYER('dave_secret','2000','5 Quiet Rd','AU'),[{ item:'111', sku:'W-4902370550001', usd:30 }],{ cancelStatus:{ cancelState:'CANCELED' } }),
  ord('66-66666-66666',BUYER('erin_secret','2000','6 Quiet Rd','AU'),[{ item:'111', sku:'W-4902370550001', usd:30 }],{ orderPaymentStatus:'PENDING' }),
];

console.log('=== ② 一覧を読む ===');
let d=await api('/ship/queue');
{
  const by=(id)=>(d.rows||[]).filter((r)=>r.order_id===id)[0]||{};
  console.log('   '+JSON.stringify(d.by)+' '+d.rows.map((r)=>r.order_id.slice(0,2)+':'+r.state+':'+r.country+':'+(r.group||'-')).join(' '));
  ok(d.ok&&d.n===4,'★★★発送していない注文だけ（取り消し済み・支払い前は出さない）');
  ok(/orderfulfillmentstatus:\{NOT_STARTED\|IN_PROGRESS\}/.test(asked[0]||''),'★★★eBay には「まだ発送していない注文」だけを聞く（発送済みは自動で外れる）');
  const a=by('11-11111-11111');
  ok(a.country==='US'&&a.service==='JP_EconomyInternational'&&a.ship_paid===15&&a.method==='airpacket'&&a.usd===30&&a.state==='wait'&&a.way==='zonos',
     '★★★国コード・買い手が選んだ配送・商品代金（送料 12 は入れない）・状態・送り方');
  ok(a.lines[0].item_id==='111'&&a.lines[0].jan==='4902370550001'&&a.lines[0].drop===true&&a.lines[0].title==='Game 111'
     &&a.lines[0].content==='Video game software (No battery)','★★★ItemID・SKU・JAN（W- から）・英題・内容品');
  const b=by('22-22222-22222');
  ok(b.usd===75&&b.qty===3&&b.lines.length===2,'★★★同じ注文に複数の品があれば、数量と商品代金は合計');
  ok(b.lines[0].content==='Plastic toy figure (No glue, No battery)'&&b.lines[0].hs==='9503.00.0090'&&b.lines[0].origin==='China'
     &&b.lines[1].kind==='cart'&&b.lines[1].content==='videogame cartridge (No battery)','★★★種類ごとの内容品（フィギュア／カートリッジのみは SKU で分ける）');
  ok(a.group==='A'&&b.group==='A'&&by('33-33333-33333').group==='','★★★同じ買い手・同じ送り先の注文に「まとめ A」の印');
  ok(by('33-33333-33333').way==='jppost'&&by('33-33333-33333').hs_missing===false,'★★アメリカ以外は国際郵便マイページ');
  const c4=by('44-44444-44444');
  ok(c4.state==='hold'&&/内容品の表が未登録/.test(c4.why)&&c4.auto_hold===true,'★★★表に無い種類の注文は「要確認（内容品の表が未登録）」');
  const dump=JSON.stringify(d);
  ok(!/alice_secret|bob_secret|John|Buyer|555-0100|buyer@|Secret St|Hidden|Springfield|90210|10115|Rue/.test(dump),
     '★★★買い手の ID・氏名・住所・郵便番号・電話・メールは返さない');
  ok(!/https?:/.test(dump),'★★★返事に URL を入れない');
  ok(getItemN===4,'★カテゴリは出品ごとに1回だけ聞く（4つの出品）');
  getItemN=0;
  await api('/ship/queue');
  ok(getItemN===0,'★★2回目は控えたカテゴリを使う（eBay に聞き直さない）');
}

console.log('=== ③ 重さ → ラベル待ち → Claude が読む口 ===');
{
  let r=await api('/ship/weight',{ order:'11-11111-11111', g:180 });
  ok(r.ok&&r.weight_g===180,'★重さを控える');
  r=await api('/ship/weight',{ order:'33-33333-33333', g:2600 });
  d=await api('/ship/queue');
  const by=(id)=>(d.rows||[]).filter((x)=>x.order_id===id)[0]||{};
  ok(by('11-11111-11111').state==='ready'&&by('11-11111-11111').hs_missing===true,'★★★重さを入れた行は「ラベル待ち」（アメリカあて・HS 空は印だけ）');
  ok(by('33-33333-33333').state==='hold'&&/EMS/.test(by('33-33333-33333').why),'★★★2kg 超は「要確認（EMS）」');
  const q=await api('/ship/queue?label=1');
  console.log('   '+JSON.stringify(q.rows[0]));
  ok(q.ok&&q.n===1&&q.rows[0].order==='11-11111-11111','★★★読む口は「ラベル待ち」の行だけ');
  const x=q.rows[0];
  ok(x.itemId==='111'&&x.title==='Game 111'&&x.qty===1&&x.usd===30&&x.country==='US'&&x.weight_g===180
     &&x.content==='Video game software (No battery)'&&x.hs===''&&x.way==='zonos'&&x.file==='label-11-11111-11111.pdf',
     '★★★注文番号・ItemID・英題・数量・売値・国・重さ・内容品名・HS・送り方・PDF の名前');
  ok(x.jpy===4500,'★★円にするときは⚙の為替（$30 × 150）');
  ok(x.method==='airpacket'&&/JP_EconomyInternational/.test(x.method_why)&&x.ship_paid===15,
     '★★★読む口に、送り方（airpacket／ems）と、その理由（サービス名・送料の額）を入れる');
  ok(!/https?:|alice|Secret|90210/.test(JSON.stringify(q)),'★★★読む口にも URL・買い手の情報を入れない');
  r=await api('/ship/weight',{ order:'11-11111-11111', g:99999 });
  ok(r.error==='bad_weight','★おかしな重さは断る');
}

console.log('=== ④ 書く口：作成中・作成済み・要確認 ===');
{
  let r=await api('/ship/start',{ order:'11-11111-11111' });
  d=await api('/ship/queue');
  const by=(id)=>(d.rows||[]).filter((x)=>x.order_id===id)[0]||{};
  ok(r.ok&&by('11-11111-11111').state==='working','★★作成中にできる');
  ok((await api('/ship/queue?label=1')).n===0,'★★作成中の行は、もう読む口に出ない（二重に作らない）');
  r=await api('/ship/done',{ order:'11-11111-11111', tracking:'EZ123456789JP', carrier:'Japan Post', cost:1450, duty:320, file:'John_Buyer_label.pdf' });
  d=await api('/ship/queue');
  const a=(d.rows||[]).filter((x)=>x.order_id==='11-11111-11111')[0]||{};
  ok(r.ok&&a.state==='done'&&a.tracking==='EZ123456789JP'&&a.carrier==='Japan Post'&&a.cost===1450&&a.duty===320&&!!a.done_at,
     '★★★作成済み：追跡番号・運送会社・送料・関税の前払い額・日時を控える');
  ok(a.file==='label-11-11111-11111.pdf'&&r.file==='label-11-11111-11111.pdf','★★★PDF の名前は label-<注文番号>.pdf だけ（氏名の入った名前は受け取らない）');
  r=await api('/ship/done',{ order:'22-22222-22222', tracking:'' });
  ok(r.error==='no_tracking','★追跡番号が無ければ作成済みにしない');
  r=await api('/ship/hold',{ order:'22-22222-22222', why:'住所が長くて入らない' });
  d=await api('/ship/queue');
  const b=(d.rows||[]).filter((x)=>x.order_id==='22-22222-22222')[0]||{};
  ok(r.ok&&b.state==='hold'&&b.why==='住所が長くて入らない'&&b.auto_hold===false,'★★★要確認にして理由を控える');
  r=await api('/ship/free',{ order:'22-22222-22222' });
  d=await api('/ship/queue');
  ok((d.rows||[]).filter((x)=>x.order_id==='22-22222-22222')[0].state==='wait','★★要確認を外せる');
  r=await api('/ship/done',{ order:'../etc', tracking:'X' });
  ok(r.error==='bad_order','★注文番号の形でないものは断る');
  /* eBay で発送済みになった注文は、次に読んだときに外れる。 */
  orders=orders.filter((o)=>o.orderId!=='11-11111-11111');
  d=await api('/ship/queue');
  ok(!(d.rows||[]).some((x)=>x.order_id==='11-11111-11111'),'★★★eBay で発送済みになった注文は一覧から外れる');
  const kept=await env.DB.prepare(`SELECT * FROM ship WHERE order_id='11-11111-11111'`).first();
  ok(!!kept&&kept.tracking==='EZ123456789JP','★控え（結果）は D1 に残る');
}

console.log('=== ③の2 スタンダードを選んだ注文は EMS で読む口に出る ===');
{
  const std=ord('88-88888-88888',BUYER('gus_secret','60601','8 Loud Ave','US'),[{ item:'111', sku:'W-4902370550001', usd:30 }],
    { pricingSummary:{ deliveryCost:{ value:'35.00', currency:'USD' } } });
  std.fulfillmentStartInstructions[0].shippingStep.shippingServiceCode='JP_StandardInternational';
  orders.push(std);
  await api('/ship/weight',{ order:'88-88888-88888', g:2600 });
  const q=await api('/ship/queue?label=1');
  const x=(q.rows||[]).filter((r)=>r.order==='88-88888-88888')[0]||{};
  console.log('   '+JSON.stringify({ method:x.method, why:x.method_why, way:x.way_ja }));
  ok(x.method==='ems'&&x.way==='zonos'&&/JP_StandardInternational/.test(x.method_why)&&x.ship_paid===35,
     '★★★スタンダードの注文は ems で返す（2kg を超えていても進める）');
  orders.pop();
}

console.log('=== ④の2 取り消しの依頼が出ている注文 ===');
{
  orders.push(ord('77-77777-77777',BUYER('fay_secret','3000','7 Calm Rd','AU'),[{ item:'111', sku:'W-4902370550001', usd:30 }],
    { cancelStatus:{ cancelState:'CANCEL_REQUESTED' } }));
  await api('/ship/weight',{ order:'77-77777-77777', g:150 });
  d=await api('/ship/queue');
  const x=(d.rows||[]).filter((r)=>r.order_id==='77-77777-77777')[0]||{};
  ok(x.state==='hold'&&/取り消しの依頼/.test(x.why),'★★★取り消しの依頼が出ている注文は、重さを入れても「要確認」');
  orders.pop();
}

console.log('=== ⑤ D1 に残すもの・表・権限 ===');
{
  const all=JSON.stringify((await env.DB.prepare(`SELECT * FROM ship`).all()).results)
    +JSON.stringify((await env.DB.prepare(`SELECT * FROM ship_cat`).all()).results);
  ok(!/alice|bob_secret|John|Buyer|555-0100|buyer@|Secret St|Springfield|90210/.test(all),'★★★D1 に買い手の ID・氏名・住所・電話・メールを残さない');
  const cols=Object.keys((await env.DB.prepare(`SELECT * FROM ship LIMIT 1`).first())||{}).sort().join();
  ok(cols==='at,carrier,cost,country,created_at,done_at,duty,file,order_id,state,tracking,usd,weight_g,why','★★★控える列はこれだけ');
  const sql=fs.readFileSync(new URL('../proxy-sync/migrate-0081-ship.sql',import.meta.url),'utf8').replace(/--.*$/gm,'');
  ok(!/name|mail|address|phone|zip|postal|UPDATE|%/i.test(sql),'★★★移行は表を足すだけ（氏名・住所・電話・メールの列なし・既存の表は変えない）');
  ok(W.schemaFixOf('ship')==='migrate-0081-ship.sql'&&W.schemaFixOf('ship_cat')==='migrate-0081-ship.sql'
     &&W.schemaFixOf('ship_way')==='migrate-0060-ship-way.sql','★★表が無いときに流すマイグレーション（ship_way と取り違えない）');
  const no=await asJson(await worker.fetch(new Request('https://x/ship/queue'),env,{}));
  ok(no.status===401,'★★★キーが無ければ読めない');
  /* 8.125 で直した：作業者用の鍵では読めない・書けない（売値が出る・状態を書き換えられるため）。 */
  const stf=async(m,p)=>(await asJson(await worker.fetch(new Request('https://x'+p,{ method:m,
    headers:{ 'X-PJ-Key':'staff-key-123','content-type':'application/json' }, body:m==='POST'?'{}':undefined }),env,{}))).status;
  ok(await stf('GET','/ship/queue')===403&&await stf('GET','/ship/queue?label=1')===403&&await stf('POST','/ship/weight')===403
     &&await stf('POST','/ship/done')===403,'★★★作業者用の鍵では、発送待ちを読めない・書けない');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  const blk=src.slice(src.indexOf('async function shipLive'),src.indexOf('async function shipCats'));
  ok(!/fullName|primaryPhone|email|city|stateOrProvince|addressLine2/.test(blk),'★★★氏名・電話・メール・市区町村は読まない');
  ok(!/sell\.fulfillment["' ]*[,)]/.test(blk)&&!/method: "POST"/.test(blk),'★eBay には読むだけ（書き込まない）');
}
T.done();
