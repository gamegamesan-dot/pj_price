/* Worker：無料の10点のカードを、ジャンルのチャンネル（#ゲーム など）のカードと同じ出し方にする（8.204・カジの依頼）

   12/9 に見比べると、#お試しリスト-10件 のカードだけ
     ・「機種：accessory」「機種：plushtoy」のように機種の記号がそのまま出る
     ・手残りの目安・総合の札・売れ行き・値動き・ライバル・赤字にならない売値が出ない
     ・送料が「会員便 ¥200〜¥1,200」の幅
   だった。品ごとに、出ているジャンルのチャンネルのカード（subCardOf）と同じものを渡す。
   ・無料の決まり（8.132）はそのまま：JAN・見出しの Amazon リンク・購入リンクは出さない。🛒 の行は今の文
   ・8.162 の書き換えで、粗利の目安がマイナスの品は「いまは仕入れ対象外です」にせず外して詰める（見出しの {n} も）
   ・GET /sub/free に list_n（今日、モニターが全件のチャンネルで見られて買える品の数）
   **Discord には本当には送らない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
const T=harness('Worker：無料の10点のカードをジャンルのチャンネルと同じに（8.204）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('subfreecard');
const FREE='600000000000000001', ALL='600000000000000010', GAME='600000000000000011', GOODS='600000000000000012';
let dc=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET');
  if(/discord\.com\/api\/v10\/channels\/\d+\/messages/.test(url)){
    const b=o.body?JSON.parse(o.body):null, id=(/messages\/(\d+)$/.exec(url)||[])[1]||'';
    const ch=(/channels\/(\d+)\//.exec(url)||[])[1]||'';
    dc.push({ m, url, id, ch, body:b });
    return new Response(JSON.stringify({ id:id||String(800000+dc.length) }),{status:200});
  }
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  return new Response('{}',{status:200});
};
const ST={ subOn:true, gdIdxOn:false, subFreeOn:true, subFreeCh:FREE, subHour:9,
  subDomain:'omakase-ship.myshopify.com', monBtnUrl:'https://example.com/pages/omakase-search',
  /* 全件のチャンネルとジャンルのチャンネル（ゲーム・グッズにだけチャンネルID）。 */
  subAllOn:true, subChAll:ALL, subChAllGame:GAME, subChAllGoods:GOODS,
  /* 本番と同じ：強弱のあるカード・短いカード。 */
  subCardBold:true, subCardSlim:true,
  /* 候補を絞らない（このテストはカードの形を見る）。 */
  subFreeTopPct:0, subFreeLowPct:0, subFreeGapDays:0 };
const env=makeEnv({ DISCORD_BOT_TOKEN:'bot-SECRET', DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' });
const setCfg=(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
   ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},ST,o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
/* 品：ゲーム（NS）3点・グッズ（機種 accessory のぬいぐるみ・ACCE のアクリルスタンド）2点。 */
const ITEMS=[
  { jan:'4902370551001', kishu:'NS', name:'ゲームソフトA（Switch）', amz:6500 },
  { jan:'4902370551002', kishu:'NS', name:'ゲームソフトB（Switch）', amz:6800 },
  { jan:'4902370551003', kishu:'NS', name:'ゲームソフトC（Switch）', amz:7100 },
  { jan:'4902370551004', kishu:'accessory', name:'キャラクター ぬいぐるみ', amz:6600 },
  { jan:'4902370551005', kishu:'ACCE', name:'キャラクター アクリルスタンド', amz:6700 },
];
for(const x of ITEMS){
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at) VALUES (?1,'いろは',0,?2,?3,20,'h',?4,?4)`)
    .bind(x.jan,x.kishu,x.name,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,fee_ref,fee_tax,size_tier,size_long,size_wid,size_hei,size_g,rank,rank_cat,new_n,checked_at,basis,price_at)
    VALUES (?1,?2,?3,?4,1200,900,90,'s',17,13,1.5,100,900,'ゲーム',3,?5,'カート',?5)`).bind(x.jan,'B0FC'+x.jan.slice(-6),x.name,x.amz,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3000,'',?2,?2,?2,?2)`).bind(x.jan,at).run();
}
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const cfg=await W.subSettings(env);
const rows=await W.subRows(env,cfg);
const rowOf=(jan)=>rows.filter((r)=>r.jan===jan)[0];

console.log('=== ① 品ごとに、出ているジャンルのチャンネルを引く ===');
{
  const k=ITEMS.map((x)=>W.subFreePlanOf(cfg,rowOf(x.jan)).key);
  console.log('   '+JSON.stringify(k));
  ok(k[0]==='all_game'&&k[1]==='all_game'&&k[3]==='all_goods'&&k[4]==='all_goods','★★★ゲームは #ゲーム（all_game）、ぬいぐるみ・アクリルスタンドは #グッズ（all_goods）');
  const cfg2=Object.assign({},cfg,{ plans:cfg.plans.filter((p)=>p.key!=='all_goods') });
  ok(W.subFreePlanOf(cfg2,rowOf(ITEMS[3].jan)).key!=='light','ジャンルのチャンネルが無い品も 「light」固定にはしない（全件のチャンネル）');
}

console.log('=== ② 中身：機種の記号を出さない・ジャンル・手残り・札・売れ行き・送料は 1点の会員便の額 ===');
{
  const fc=await W.subFreeCfg(env);
  const one=(jan)=>{
    const r=Object.assign({},rowOf(jan),{ left:3 });
    const f=W.subFreeCard(fc,r);
    /* ジャンルのチャンネル：同じ品を subCardOf で（手残りに使う会員便の送料も、配信と同じく1点の額を入れる）。 */
    const p=W.subFreePlanOf(cfg,r);
    const g=W.subCardOf(Object.assign({},r,{ buy_ship:W.subFreeRow(r,cfg).buy_ship }),p,cfg);
    return { f, g };
  };
  /* 比べないのは JAN の行と、最後の購入の行（会員：🛒 [購入する]／短いカードは [購入する]・無料：🛒 の案内）だけ。 */
  const strip=(t)=>String(t||'').split('\n').filter((l)=>!/^JAN |^🛒 |^\[購入する\]/.test(l)).join('\n');
  let same=0;
  for(const x of ITEMS){ const { f, g }=one(x.jan); if(strip(f.description)===strip(g.description))same++; else console.log('   違う：'+x.jan.slice(-2)+'\n'+strip(f.description)+'\n---\n'+strip(g.description)); }
  ok(same===ITEMS.length,'★★★5点とも、JAN と 🛒 の行のほかはジャンルのチャンネルのカードと同じ行（'+same+'/'+ITEMS.length+'）');
  const a=one(ITEMS[3].jan).f, b=one(ITEMS[4].jan).f, c=one(ITEMS[0].jan).f;
  const all=[a,b,c].map((e)=>e.description).join('\n');
  ok(!/機種：/.test(all)&&/ジャンル：グッズ/.test(a.description)&&/ジャンル：グッズ/.test(b.description)&&/ジャンル：ゲーム/.test(c.description),'★★★「機種：accessory／ACCE」は出さず、ジャンル（ゲーム・グッズ）を出す');
  ok(/手残りの目安：メルカリ 約 ¥/.test(c.description),'★★手残りの目安が出る');
  ok(/^[◎○△] /m.test(c.description),'★★総合の札が出る');
  ok(/🚚 送料：(会員便 ¥[\d,]+（プレミアム会員は送料無料）|送料はお会計で表示)/.test(c.description)&&!/〜¥/.test(all),'★★★送料は1点の会員便の額（「会員便 ¥200〜¥1,200」の幅は出さない）');
  ok(!/JAN/.test(all)&&!/4902370551/.test(JSON.stringify([a,b,c]))&&[a,b,c].every((e)=>!e.url)&&!/購入する\]/.test(all),'★★★無料の決まり：JAN・見出しの Amazon リンク・購入リンクは出さない');
  ok([a,b,c].every((e)=>/\n🛒 モニター会員は全てのリストを閲覧いただけます。有料会員になるとご購入いただけます。$/.test(e.description)),'★★🛒 の行は今の文のまま');
  /* 短いカード（⚙ 強弱が切・短いが入）のときも同じ形。 */
  const fc2=Object.assign({},fc,{ cfg:Object.assign({},fc.cfg,{ cardBold:false }) });
  const r=Object.assign({},rowOf(ITEMS[0].jan),{ left:3 });
  const s1=W.subFreeCard(fc2,r);
  const s2=W.subCardOf(Object.assign({},r,{ buy_ship:W.subFreeRow(r,cfg).buy_ship }),W.subFreePlanOf(cfg,r),Object.assign({},cfg,{ cardBold:false }));
  /* 購入できる数は 8.134 のとおり「残り◯点」だけ（お一人◯点までは出さない）ので、その行は別に見る。 */
  const st2=(t)=>strip(t).split('\n').filter((l)=>!/^購入できる数：/.test(l)).join('\n');
  if(st2(s1.description)!==st2(s2.description))console.log('   短いカードの違い：\n'+st2(s1.description)+'\n---\n'+st2(s2.description));
  ok(!(s1.fields||[]).length&&st2(s1.description)===st2(s2.description)&&!s1.url&&/\n🛒 /.test(s1.description),'★★⚙ 強弱が切（短いカード）でも、ジャンルのチャンネルと同じ形（JAN・購入リンクなし）');
  ok(/^購入できる数：残り 3点$/m.test(s1.description),'★8.134 のとおり、購入できる数は「残り◯点」だけ（お一人◯点までは出さない）');
}

console.log('=== ③ 毎日の回（POST /sub/free/run）も同じカード ===');
{
  dc=[];
  const r=await api('/sub/free/run',{});
  const embeds=dc.filter((x)=>x.ch===FREE).flatMap((x)=>(x.body&&x.body.embeds)||[]);
  const t=embeds.map((e)=>e.description||'').join('\n');
  console.log('   n='+r.n+' cards='+embeds.length);
  ok(r.n===5&&embeds.length===5&&!/機種：/.test(t)&&(t.match(/ジャンル：/g)||[]).length===5&&!/〜¥/.test(t)&&!/JAN/.test(t),'★★★毎日の回のカードも同じ出し方（ジャンル・送料・JAN なし）');
}

console.log('=== ④ 8.162 の書き換え：粗利の目安がマイナスの品は外して詰める ===');
{
  const st=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free'`).first()).v);
  const keys=st.hist[st.day];
  /* 1点の Amazon を下げて、粗利の目安をマイナスにする（4,100 − 手数料 1,200 − 会員価格 3,000 ＝ ¥-100）。 */
  const hit=keys[1];
  await env.DB.prepare(`UPDATE mw_amz SET price=4100 WHERE jan=?1`).bind(hit).run();
  const d=await W.jobSubFreeRetext(env,{ dry:true });
  ok(d.ok&&d.n===keys.length-1&&d.neg===1&&!d.items.some((x)=>x.jan===hit),'★★★dry：マイナスの品は外す（'+keys.length+' → '+d.n+'点）');
  dc=[];
  const r=await W.jobSubFreeRetext(env,{});
  const p=dc.filter((x)=>x.ch===FREE);
  const txt=p.map((x)=>JSON.stringify(x.body)).join('\n');
  const name=ITEMS.filter((x)=>x.jan===hit)[0].name;
  ok(r.ok&&p.every((x)=>x.m==='PATCH')&&txt.indexOf(name)<0&&!/いまは仕入れ対象外です/.test(txt),'★★★「いまは仕入れ対象外です」のカードを出さず、その品を外す（PATCH だけ・通知は鳴らない）');
  ok(/無料でご覧いただける4点/.test(String((p[0].body||{}).content||'')),'★★★見出しの {n} も合わせる（4点）');
  const st2=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free'`).first()).v);
  ok(JSON.stringify(st2.hist[st2.day])===JSON.stringify(keys)&&JSON.stringify(st2.msgs)===JSON.stringify(st.msgs),'控え（日・品・メッセージ）は変えない');
  await env.DB.prepare(`UPDATE mw_amz SET price=6800 WHERE jan=?1`).bind(hit).run();
}

console.log('=== ⑤ 書き換えで通数が減ったら、余ったメッセージは「使っていません」に（消さない・増やさない）===');
{
  const st=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free'`).first()).v);
  const ids=st.msgs.concat(['900000000000000001']);
  await env.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='sub.free'`).bind(JSON.stringify(Object.assign({},st,{ msgs:ids }))).run();
  dc=[];
  const r=await W.jobSubFreeRetext(env,{});
  const last=dc.filter((x)=>x.id==='900000000000000001')[0];
  ok(r.ok&&r.blank===1&&last&&last.m==='PATCH'&&/使っていません/.test(last.body.content)&&!dc.some((x)=>x.m==='POST'||x.m==='DELETE'),'★★余った1通は「（このメッセージは使っていません）」に書き換える');
  await env.DB.prepare(`UPDATE sync_state SET v=?1 WHERE k='sub.free'`).bind(JSON.stringify(st)).run();
}

console.log('=== ⑥ GET /sub/free の list_n（全件のチャンネルで見られて買える品の数）===');
{
  const ins=(jan,ch,o)=>env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,price,qty,sold,at,off_at,created_at) VALUES (?1,?2,'all',?3,3000,3,0,?4,?5,?4)`)
    .bind(jan,ch,(o||{}).msg===undefined?('7'+jan.slice(-6)+ch.slice(-2)):o.msg,at,(o||{}).off||null).run();
  await ins(ITEMS[0].jan,GAME); await ins(ITEMS[1].jan,GAME); await ins(ITEMS[2].jan,GAME);
  await ins(ITEMS[3].jan,GOODS); await ins(ITEMS[4].jan,GOODS,{ off:at });          // 受付終了のカード
  await ins(ITEMS[0].jan,ALL);                                                        // 同じ品が2つのチャンネルに出ていても1つ
  await ins('4902370559999',GAME);                                                    // 会員用の商品に無い品
  /* 完売（売れた数 = 上限）と、粗利の目安がマイナスの品。 */
  await env.DB.prepare(`INSERT INTO sub_order (order_no,sku,jan,qty,price,at,created_at) VALUES ('#1001',?2,?1,3,3000,?3,?3)`).bind(ITEMS[1].jan,'SUB-'+ITEMS[1].jan+'-20261209',at).run();
  await env.DB.prepare(`UPDATE mw_amz SET price=4100 WHERE jan=?1`).bind(ITEMS[2].jan).run();
  const rr=await W.subRows(env,cfg);
  const soldCol=rr.filter((x)=>x.jan===ITEMS[1].jan)[0];
  const pk=await api('/sub/free');
  console.log('   '+JSON.stringify({ list_n:pk.list_n, list_cards:pk.list_cards, list_chs:pk.list_chs, sold:soldCol&&soldCol.sold }));
  const expect=2;   // ゲームA（#ゲームと全件の2つに出ていても1つ）・ぬいぐるみ
  ok(Number(soldCol.sold)===3&&pk.list_n===expect,'★★★list_n：出ているカードのうち、見られて買える品を JAN で1つに数える（受付終了・会員用の商品に無い・完売・粗利マイナスは数えない）＝'+expect);
  ok(pk.list_cards===6&&pk.list_chs===3,'★出ているカードの数（受付終了は数えない・チャンネルごと）と、数えたチャンネルの数（全件＋ゲーム＋グッズ）');
  ok(Array.isArray(pk.rows)&&typeof pk.head==='string','今までの返り値（10点の案・見出し）はそのまま');
  await env.DB.prepare(`UPDATE mw_amz SET price=7100 WHERE jan=?1`).bind(ITEMS[2].jan).run();
}

console.log('=== ⑦ Actions の cat_find「free retext」：書き換えて、結果を控える（ログは商品名を伏せる）===');
{
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','free look|free retext',?1)
    ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(at).run();
  dc=[];
  const out=await W.jobCatFindKick(env);
  const rows=out.rows||[];
  ok(rows.length===2&&rows[0].q==='free look'&&rows[1].q==='free retext'&&rows.every((x)=>x.ok),'★★free look（下見）と free retext（書き換え）を拾う');
  ok(dc.filter((x)=>x.ch===FREE).every((x)=>x.m==='PATCH')&&dc.some((x)=>x.ch===FREE),'書き換えは PATCH だけ（free look では送らない）');
  const v=(await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.free.retext.last'`).first()).v;
  const o=JSON.parse(v);
  ok(o.go===true&&o.ok&&o.card1&&/ジャンル：/.test(o.card1.description)&&o.list_n===3,'★控え：1枚目のカードの文・list_n（⑥のあと Amazon を戻したので3）');
  const D=await import('../proxy-sync/d1-diag.mjs');
  const t=D.freeRtText(v).join('\n');
  console.log(t.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/見出し：（商品名）/.test(t)&&!ITEMS.some((x)=>t.indexOf(x.name)>=0)&&!/4902370551/.test(t),'★★★ログには商品名・JAN を出さない（見出しは「（商品名）」）');
  ok(/list_n（今日、モニターが全件のチャンネルで見られて買える品）：3/.test(t),'ログに list_n');
  const m=D.freeRtDiscordMsgs(v).join('\n');
  ok(ITEMS.some((x)=>m.indexOf(x.name)>=0),'社内用の Discord には商品名つき');
  ok(D.catFindKickSql('free retext','2026-12-09T00:00:00Z').indexOf("'free retext'")>=0,'Actions の cat_find に「free retext」を書ける');
}

T.done();
