/* 決まり＋Worker：全件のチャンネル1本（8.136・段C・カジの決定）

   ・⚙「全件のチャンネルに1本化する」（subAllOn・既定 切）を入にすると、会員の配信は全件のチャンネル（subChAll）だけ
     モニター・ライト・スタンダード・プレミアムのチャンネルには新しく出さない
   ・全件のチャンネルには、配れる商品をどのプランにも同じに出す（grades は見ない・1点ものは出さない）
   ・1回に新しく出す件数は ⚙ subLimNAll（既定20）
   ・カードの上限は「お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り◯点」
   ・送料は会員便の段＋「プレミアム会員は送料無料」
   ・1点もの：先行（#目玉商品-先行）は今までどおり。先行のあとは全件のチャンネル（Shopify のタグは全プラン）
   ・Shopify の会員用の商品から grade-◯ を外す（上限のタグ qty-◯-◯ は全プランぶん残す）。「商品を直す」で入れ直す
   ・会員でない人（会員の印が無い・ゲスト）の会員用の商品の注文を運営に知らせる */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SHOP from '../shared/shopcsv.js';
import SUBCARD from '../shared/subcard.js';
import SUBPLAN from '../shared/subplan.js';
import SUBGUIDE from '../shared/subguide.js';
const T=harness('決まり＋Worker：全件のチャンネル1本（8.136）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('allch');

console.log('=== ① 決まり（shared/subplan.js）===');
{
  const off=SUBPLAN.list({});
  ok(off.length===4&&!off.some((p)=>p.key==='all')&&SUBPLAN.allOn({})===false,'★★★切（既定）なら今までどおり4つのプラン');
  const st={ subAllOn:true, subChAll:'5550001', subOnMonitor:true, subChMonitor:'1', subOnLight:true, subChLight:'2', subLimQStandard:'2' };
  const l=SUBPLAN.list(st);
  const a=l.filter((p)=>p.key==='all')[0];
  console.log('   '+JSON.stringify({ n:a.n, q:a.q, ch:a.ch, qText:a.qText }));
  ok(l.length===5&&a&&a.on&&a.ch==='5550001'&&a.n===20,'★★★入なら「全件」のプラン（チャンネルは⚙・1回に新しく20件）');
  ok(l.filter((p)=>p.key!=='all').every((p)=>!p.on),'★★★モニター・ライト・スタンダード・プレミアムには新しく出さない（切にする）');
  ok(SUBPLAN.active(st).map((p)=>p.key).join()==='all','★★配るのは全件のチャンネルだけ');
  ok(a.qText==='お一人 ライト1点・スタンダード2点・プレミアム5点まで','★★★上限はプランの表から「お一人 ライト1点・スタンダード2点・プレミアム5点まで」');
  ok(SUBPLAN.list(Object.assign({},st,{ subLimNAll:'35' })).filter((p)=>p.key==='all')[0].n===35,'★★1回に新しく出す件数は⚙で変えられる');
  ok(SUBPLAN.fits(a,{ grades:'only:monitor'.replace('only:',''), name:'X' },false)&&SUBPLAN.fits(a,{ grades:'premium', name:'限定版 X' },false),
     '★★★全件は出すプラン（grades）を見ない・ゲーム以外も・限定版も');
  ok(!SUBPLAN.fits(a,{ one_off:1 },false),'★1点ものは全件のプランの行としては出さない（1点ものの流れで出す）');
  const one=SUBPLAN.oneList(Object.assign({},st,{ subChPre:'7770001', subChHot:'8880001' }));
  ok(one[0].ch==='7770001'&&one[0].pre&&one[1].ch==='5550001'&&!one[1].pre,'★★★1点もの：先行は #目玉商品-先行 のまま、先行のあとは全件のチャンネル');
  ok(SUBPLAN.oneGrades(st,false)==='premium'&&SUBPLAN.oneGrades(st,true)===''&&SUBPLAN.oneGrades({},true)==='standard,premium',
     '★★先行はプレミアムだけ・先行のあとは全プラン（切なら今までどおり）');
  ok(/全件の商品リスト。お一人 ライト1点・スタンダード2点・プレミアム5点まで／1回20件まで。/.test(SUBGUIDE.topicOf([a])),'★チャンネルの説明文も同じ上限の書き方');
}

console.log('=== ② カードと Shopify のタグ ===');
{
  const c=SUBCARD.card({ jan:'4902370551001', name:'テスト', qty:3, left:3, price:3000 },
    { domain:'omakase-ship.myshopify.com', maxText:'お一人 ライト1点・スタンダード2点・プレミアム5点まで' });
  const f=(n)=>((c.fields||[]).filter((x)=>x.name===n)[0]||{}).value||'';
  ok(f('購入できる数')==='お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り 3点','★★★カードの上限「お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り◯点」');
  ok(/購入する\]\(https:\/\/omakase-ship\.myshopify\.com\/products\/sub-4902370551001\)/.test(f('購入リンク')),'★★購入リンクは今までどおり');
  const L=SHOP.planShipText('all',SHOP.tiersOf(''));
  ok(L===SHOP.planShipText('light',SHOP.tiersOf(''))+'・プレミアム会員は送料無料','★★送料は会員便の段＋プレミアム会員は送料無料');
  const by={ monitor:1, light:1, standard:2, premium:5 };
  const t0=SHOP.tagsOf({ grades:'light,standard,premium' },{ qtyBy:by });
  const t1=SHOP.tagsOf({ grades:'light,standard,premium' },{ qtyBy:by, noGrade:true });
  console.log('   切：'+t0.join(',')+'\n   入：'+t1.join(','));
  ok(t0.indexOf('grade-light')>=0&&t1.every((x)=>!/^grade-/.test(x)),'★★★入なら grade-◯ を付けない');
  ok(['qty-monitor-1','qty-light-1','qty-standard-2','qty-premium-5'].every((x)=>t1.indexOf(x)>=0)&&t1.indexOf('member-list')>=0,
     '★★★上限のタグは全プランぶん残す・member-list も残す');
}

/* ---- Worker ---- */
let dc=[], told=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET');
  if(/\/api\/webhooks\//.test(url)){ told.push(JSON.parse(String(o.body||'{}')).content||''); return new Response(null,{status:204}); }
  if(/discord\.com\/api/.test(url)){
    const cc=/\/channels\/(\d+)$/.exec(url);
    if(cc)return new Response(JSON.stringify({ id:cc[1], name:'ch', guild_id:'555' }),{status:200});
    const mm=/\/channels\/(\d+)\/(?:messages|pins)(?:\/(\d+))?/.exec(url)||[];
    let b=null; try{ b=o.body?JSON.parse(String(o.body)):null; }catch(e){ b=null; }
    dc.push({ method:m, ch:mm[1]||'', msg:mm[2]||'', body:b, url });
    if(m==='DELETE'||m==='PUT')return new Response(null,{status:204});
    if(m==='GET')return new Response('[]',{status:200});
    return new Response(JSON.stringify({ id:String(mm[2]||(800000+dc.length)) }),{status:200});
  }
  return new Response('{}',{status:200});
};
const CH={ monitor:'1111111111', light:'2222222222', standard:'3333333333', premium:'4444444444', all:'5555555555' };
const SET={ subOn:false, subAutoOn:false,
  subOnMonitor:true, subChMonitor:CH.monitor, subOnLight:true, subChLight:CH.light,
  subOnStandard:true, subChStandard:CH.standard, subOnPremium:true, subChPremium:CH.premium,
  subMonSpeedMin:'0.1', gdIdxOn:false, subDomain:'omakase-ship.myshopify.com', subTopicOn:false,
  subAllOn:true, subChAll:CH.all, subLimNAll:'2' };
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz', DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},SET,o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
const item=async(jan,o)=>{
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick)
    VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,o.kishu||'NS','商品'+jan.slice(-2),at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,'A'+jan,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at)
    VALUES (?1,1,3,3645,?2,?3,?3,?3,?3)`).bind(jan,o.grades||'light,standard,premium',at).run();
};
await item('4902370550901',{ grades:'monitor,light,standard,premium' });
await item('4902370550902',{ grades:'premium' });
await item('4902370550903',{ kishu:'figure', grades:'standard,premium' });
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;

console.log('=== ③ 配る：全件のチャンネルだけに出す ===');
{
  const pl=await api('/sub/plan');
  const pa=(pl.plans||[]).filter((p)=>p.key==='all')[0]||{};
  ok(pa.on&&pa.ch===CH.all&&pa.add===2,'★★予定に「全件」（新しく2件＝⚙の件数）');
  dc=[];
  const r=await api('/sub/send',{ approve:true });
  const posts=dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length);
  console.log('   '+JSON.stringify({ sent:r.sent, plans:(r.plans||[]).map((p)=>p.key+':'+p.add) }));
  ok(posts.length===2&&posts.every((x)=>x.ch===CH.all),'★★★全件のチャンネルにだけ出す（1回に新しく⚙の件数）');
  ok(!dc.some((x)=>[CH.monitor,CH.light,CH.standard,CH.premium].indexOf(x.ch)>=0&&x.method==='POST'),'★★★プランごとのチャンネルには新しく出さない');
  const e=posts[0].body.embeds[0];
  const f=(n)=>((e.fields||[]).filter((x)=>x.name===n)[0]||{}).value||'';
  ok(/^お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り 3点$/.test(f('購入できる数')),'★★★カードの上限は全プランを1行で');
  ok(/プレミアム会員は送料無料$/.test(f('送料'))&&/購入する\]\(/.test(f('購入リンク')),'★★送料（プレミアムは無料と書く）・購入リンクあり');
  dc=[];
  const r2=await api('/sub/send',{ approve:true });
  ok(dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length).length===1,'★★次の回は残りの1件（出したカードは数えない）');
  await setCfg({ subAllOn:false });
  const pl2=await api('/sub/plan');
  ok(!(pl2.plans||[]).some((p)=>p.key==='all')&&(pl2.plans||[]).filter((p)=>p.key==='light')[0].on,'★★切に戻せば今までのプランごとの配信');
  await setCfg();
}

console.log('=== ③b Shopify の商品を直す（grade-◯ を外して入れ直す）===');
{
  await env.DB.prepare(`UPDATE mw_sub SET shop_q='light-1,standard-2,premium-5', shop_iid='gid://x', shop_zero_at='', auto_at=''`).run();
  let b=await api('/sub/box/sync',{ approve:false });
  console.log('   '+JSON.stringify({ todo:b.todo, qty_n:b.qty_n, why:(b.items||[]).map((x)=>x.why) }));
  ok(b.todo===3&&b.qty_n===3&&(b.items||[]).every((x)=>/\|a$/.test(x.q)),'★★★入にしたら、出ている会員用の商品をぜんぶ入れ直す予定に入る（grade-◯ を外す）');
  await env.DB.prepare(`UPDATE mw_sub SET shop_q=?1`).bind(b.items[0].q).run();
  b=await api('/sub/box/sync',{ approve:false });
  ok(b.todo===0,'★★入れ直したあとは、もう直さない（1回だけ）');
  await setCfg({ subAllOn:false });
  b=await api('/sub/box/sync',{ approve:false });
  ok(b.todo===3,'★切に戻したら、grade-◯ を付け直す予定に入る');
  await setCfg();
}

console.log('=== ④ 会員でない人の注文の知らせ ===');
{
  const hook=async(o)=>{ told=[]; return await W.subNoMemHook(env,W.newRun('t'),o); };
  const li=[{ sku:'SUB-4902370550901-20261201', quantity:1 },{ sku:'OS-123', quantity:1 }];
  let r=await hook({ id:5001, name:'#1001', customer:{ id:7000001234, tags:'member-list, grade-light' }, line_items:li });
  ok(r.skip==='member'&&told.length===0,'★★★会員（member-list）なら知らせない');
  r=await hook({ id:5002, name:'#1002', customer:{ id:7000005678, tags:'' }, line_items:li });
  console.log('   '+(told[0]||'').replace(/\n/g,' ／ '));
  ok(r.told&&/会員でない人の注文/.test(told[0])&&/#1002/.test(told[0])&&/…5678/.test(told[0])&&told[0].indexOf('7000005678')<0
     &&/4902370550901 ×1/.test(told[0])&&!/OS-123/.test(told[0]),'★★★会員の印の無いお客さんの会員用の商品の注文を知らせる（お客さんの番号は下4桁・会員用の商品だけ）');
  r=await hook({ id:5002, name:'#1002', customer:{ id:7000005678, tags:'' }, line_items:li });
  ok(r.skip==='seen'&&told.length===0,'★★同じ注文は1回だけ（orders/create と orders/paid）');
  r=await hook({ id:5003, name:'#1003', line_items:[{ sku:'ONE-12-20261201', quantity:1 }] });
  ok(r.told&&/ゲスト（ログインなし）/.test(told[0])&&/one-12 ×1/.test(told[0]),'★★ゲストの注文・1点ものも知らせる');
  r=await hook({ id:5004, name:'#1004', customer:{ id:1, tags:['member-staff'] }, line_items:li });
  ok(r.skip==='member','★社内の確認用（member-staff）は知らせない');
  r=await hook({ id:5005, name:'#1005', customer:{ id:2, tags:'' }, line_items:[{ sku:'OS-1', quantity:1 }] });
  ok(r.skip==='no_sub'&&told.length===0,'★会員用でない商品だけの注文は見ない');
  ok(!/氏名|住所|メール|email|address/i.test(JSON.stringify(told)),'★氏名・住所・メールは出さない');
}
T.done();
