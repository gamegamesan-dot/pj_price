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
    VALUES (?1,'B0D1GSZJ8T',?2,?4,?5,'s',100,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,'A'+jan,at,o.amz||9000,o.fee===undefined?1200:o.fee).run();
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

console.log('=== ③c 粗利の目安の下限と並び（8.137・カジの依頼）===');
{
  ok(SUBPLAN.ALL_GROSS_MIN===300&&SUBPLAN.allGrossMin({})===300&&SUBPLAN.allGrossMin({ subAllGrossMin:'500' })===500&&SUBPLAN.allGrossMin({ subAllGrossMin:'0' })===0,
     '★★既定は ¥300 以上・⚙で変えられる（0 にすれば外さない）');
  /* 会員価格 ¥3,645・手数料 ¥1,200。粗利＝Amazon − 1,200 − 3,645。 */
  await item('4902370550911',{ amz:5345 });        // 粗利 ¥500
  await item('4902370550912',{ amz:7845 });        // 粗利 ¥3,000
  await item('4902370550913',{ amz:5045 });        // 粗利 ¥200（下限未満）
  await item('4902370550914',{ amz:4764 });        // 粗利 −¥81（赤字）
  await item('4902370550915',{ amz:9000, fee:0 }); // 粗利が分からない
  await item('4902370550916',{ amz:6845 });        // 粗利 ¥2,000
  await setCfg({ subLimNAll:'20' });
  const pl=await api('/sub/plan');
  const pa=(pl.plans||[]).filter((p)=>p.key==='all')[0]||{};
  const fresh=(pa.items||[]).filter((x)=>!x.sent);
  console.log('   新しく出す：'+fresh.map((x)=>x.jan.slice(-2)+':'+x.gross).join(' ')+'　外した '+pa.low_gross+'件');
  ok(fresh.map((x)=>x.jan.slice(-2)).join()==='12,16,11','★★★粗利の目安の大きい順（¥3,000 → ¥2,000 → ¥500）');
  ok(!fresh.some((x)=>/1[345]$/.test(x.jan))&&pa.low_gross===3&&pa.gross_min===300,'★★★粗利が ¥300 未満・赤字・分からない品は新しく出さない（3件と下限を予定に返す）');
  await setCfg({ subLimNAll:'20', subAllGrossMin:'0' });
  const pl0=await api('/sub/plan');
  const f0=(((pl0.plans||[]).filter((p)=>p.key==='all')[0]||{}).items||[]).filter((x)=>!x.sent).map((x)=>x.jan.slice(-2));
  ok(f0.indexOf('13')>=0&&f0.indexOf('14')<0&&f0.indexOf('15')<0,'★⚙を 0 にすれば ¥0 以上は出す（赤字と分からない品は出さない）');
  /* 出ているカードは、粗利が下がっても書き換える（外さない）。 */
  await env.DB.prepare(`UPDATE mw_amz SET price=4000 WHERE jan='4902370550901'`).run();
  await setCfg({ subLimNAll:'20' });
  const pl2=await api('/sub/plan');
  const it=(((pl2.plans||[]).filter((p)=>p.key==='all')[0]||{}).items||[]).filter((x)=>x.jan==='4902370550901')[0];
  ok(it&&it.sent&&it.gross<0,'★★出ているカードは粗利が下がっても書き換えの予定に残る（消さない・外さない）');
  await env.DB.prepare(`UPDATE mw_amz SET price=9000 WHERE jan='4902370550901'`).run();
  for(const j of ['11','12','13','14','15','16'])await env.DB.prepare(`DELETE FROM mw_sub WHERE jan=?`).bind('49023705509'+j).run();
  await setCfg();
}

console.log('=== ③d 送料が足りない品・タペストリー（8.138・カジの依頼）===');
{
  /* 箱もの（宅配便）で、会員便の段では ¥600 しか受け取れない品。 */
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick)
    VALUES ('4902370550921','い',0,'figure','箱の品',9,'h',?1,?1,1)`).bind(at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES ('4902370550921','B0D1GSZJ8T','箱の品',9000,1200,'m',900,30,20,15,12000,'ゲーム',4,0,?1,'カート',?1)`).bind(at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at)
    VALUES ('4902370550921',1,3,3645,'',?1,?1,?1,?1)`).bind(at).run();
  /* B2 タペストリー（ポスターと同じく会員向けのリストに出さない）。 */
  await item('4902370550922',{});
  await env.DB.prepare(`UPDATE mw_amz SET name='作品名 B2タペストリー' WHERE jan='4902370550922'`).run();
  await setCfg({ subLimNAll:'20' });
  let pl=await api('/sub/plan');
  let pa=(pl.plans||[]).filter((p)=>p.key==='all')[0]||{};
  let fresh=(pa.items||[]).filter((x)=>!x.sent).map((x)=>x.jan);
  console.log('   '+JSON.stringify({ fresh, ship_short:pa.ship_short }));
  ok(fresh.indexOf('4902370550921')<0&&pa.ship_short===1,'★★★会員から受け取る送料が実際の送料より安い品は、全件のチャンネルに新しく出さない（件数を予定に返す）');
  ok(fresh.indexOf('4902370550922')<0,'★★★B2 タペストリーは会員向けのリストに出さない（出さない種類の既定に入れた）');
  /* ⚙「箱ものは送料用の重さで実額を取る」を入れれば、実額を受け取るので出る。 */
  await setCfg({ subLimNAll:'20', subBoxOn:true });
  pl=await api('/sub/plan');
  pa=(pl.plans||[]).filter((p)=>p.key==='all')[0]||{};
  fresh=(pa.items||[]).filter((x)=>!x.sent).map((x)=>x.jan);
  ok(fresh.indexOf('4902370550921')>=0&&pa.ship_short===0,'★★送料を実額に合わせれば（⚙ 箱ものは送料用の重さ）出る');
  /* 前の既定（「ポスター」だけ）のまま⚙に控えてあっても、タペストリーは出さない。 */
  await setCfg({ subLimNAll:'20', sgNg:'ポスター' });
  pl=await api('/sub/plan');
  fresh=((((pl.plans||[]).filter((p)=>p.key==='all')[0])||{}).items||[]).map((x)=>x.jan);
  ok(fresh.indexOf('4902370550922')<0,'★★⚙に前の既定（ポスター）が控えてあっても、タペストリーは出さない');
  await setCfg({ subLimNAll:'20', sgNg:'ポスター,色紙' });
  pl=await api('/sub/plan');
  fresh=((((pl.plans||[]).filter((p)=>p.key==='all')[0])||{}).items||[]).map((x)=>x.jan);
  ok(fresh.indexOf('4902370550922')>=0,'★⚙で言葉を変えた人は、その言葉のとおり（タペストリーを外していなければ出る）');
  for(const j of ['21','22'])await env.DB.prepare(`DELETE FROM mw_sub WHERE jan=?`).bind('49023705509'+j).run();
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
