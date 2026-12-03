/* 決まり＋Worker：ジャンル別のチャンネル（周辺機器を足す・空のジャンルは全件・8.151・カジの依頼）

   ・#ゲーム／#周辺機器／#フィギュア／#グッズ／#その他（⚙ subChAllGame／Acce／Figure／Goods／Other）
   ・周辺機器：eBay のカテゴリ番号（117042・171831・171821・171837・171858・171814）・商品名の言葉（強い言葉は機種に関係なく、
     弱い言葉はゲーム機か ACCE／accessory のときだけ。グッズの言葉には使わない）・Amazon の商品の種類
   ・チャンネルID が空のジャンルは #リスト-全件 へ
   ・自動配信の1回の上限の中で、ジャンルの最低件数（既定 ゲーム8・フィギュア4）を先に取る
   ・カードの書き換え・欠品のお知らせは、そのカードを出したチャンネルで動く（sub_post の ch） */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
import SUBAUTO from '../shared/subauto.js';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('決まり＋Worker：ジャンル別のチャンネル・周辺機器（8.151）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('genreacce');

console.log('=== ① 周辺機器の見分け方 ===');
{
  const gm=SUBPLAN.genreMap({});
  const g=(r,c)=>SUBPLAN.genreOf(r,gm,c||{}).g;
  ok(g({ kishu:'NS', name:'Nintendo Switch Proコントローラー' })==='acce'&&g({ kishu:'P5', name:'DualSense ワイヤレスコントローラー' })==='acce','★★★ゲーム機の記号でもコントローラーは周辺機器');
  ok(g({ kishu:'', name:'Switch 有機EL 液晶保護フィルム' })==='acce'&&g({ kishu:'ETC', name:'USB 充電器' })==='acce'&&g({ kishu:'', name:'HDMI ケーブル 2m' })==='acce'&&g({ kishu:'', name:'ゲーミング ヘッドセット' })==='acce','★★★強い言葉（保護フィルム・充電器・ケーブル・ヘッドセット）は機種に関係なく周辺機器');
  ok(g({ kishu:'NS', name:'Switch 専用 収納ケース' })==='acce'&&g({ kishu:'ACCE', name:'Switch Lite カバー' })==='acce','★★弱い言葉（ケース・カバー）はゲーム機か ACCE のときだけ');
  ok(g({ kishu:'ACCE', name:'アクリルスタンド キャラA' })==='goods'&&g({ kishu:'ACCE', name:'影山飛雄 アクリルペンスタンド' })==='goods'&&g({ kishu:'', name:'キャラ ペンケース' })!=='acce','★★★グッズ（アクリルスタンド・ペンスタンド・ペンケース）は周辺機器にしない');
  ok(g({ kishu:'NS', name:'ゼルダの伝説' })==='game'&&g({ kishu:'figure', name:'スケールフィギュア' })==='figure','★ゲームソフト・フィギュアは今までどおり');
  ok(g({ kishu:'', name:'X', cat:'171837' })==='acce'&&g({ kishu:'', name:'X', cat:'117042' })==='acce','★★eBay のカテゴリ番号（分かるとき）');
  ok(g({ kishu:'ETC', name:'謎の品', ptype:'VIDEO_GAME_CONTROLLER' })==='acce','★Amazon の商品の種類');
  ok(g({ kishu:'', name:'ジョイスティック' })!=='acce'&&g({ kishu:'', name:'ジョイスティック' },{ subAcceWords:'ジョイスティック' })==='acce','★★⚙で言葉を足せる');
  ok(SUBPLAN.genreOf({ kishu:'XYZ' },SUBPLAN.genreMap({ subGenreMap:'XYZ=周辺機器' })).g==='acce','★記号の表で「記号=周辺機器」');
}

console.log('=== ①b #その他 だった記号の寄せ先（8.155・カジの決定・既定の表）===');
{
  const gm=SUBPLAN.genreMap({});
  const g=(r)=>SUBPLAN.genreOf(r,gm).g;
  ok(g({ kishu:'STAT', name:'キャラ ボールペン' })==='goods'&&g({ kishu:'MOBE', name:'スマホリング' })==='goods','★★★STAT・MOBE はグッズ');
  ok(g({ kishu:'NSHD', name:'謎の品' })==='acce'&&g({ kishu:'NSHD', name:'Joy-Con (L)/(R)' })==='acce','★★★NSHD は周辺機器');
  ok(g({ kishu:'NSHD', name:'Nintendo Switch 本体 有機ELモデル' })==='game'&&g({ kishu:'NSHD', name:'Nintendo Switch 2 本体' })==='game','★★★NSHD でも本体は #ゲーム');
  ok(g({ kishu:'NSHD', name:'Switch 本体 収納ケース' })==='acce'&&g({ kishu:'NSHD', name:'Switch 本体カバー' })==='acce'&&g({ kishu:'NSHD', name:'本体保護フィルム' })==='acce','★★本体カバー・本体収納ケース・保護フィルムは周辺機器のまま');
  ok(['TTBK','GA','STOW','MH4','ETC'].every((k)=>g({ kishu:k, name:'謎' })==='other'),'★TTBK・GA・STOW・MH4・ETC はそのまま（#その他）');
  ok(SUBPLAN.genreOf({ kishu:'STAT', name:'X' },SUBPLAN.genreMap({ subGenreMap:'NS=ゲーム' })).g==='other','★⚙の表を入れたときは⚙の表（既定の表は使わない・今までどおり）');
}

console.log('=== ② チャンネル（空のジャンルは全件）===');
{
  const st={ subAllOn:true, subChAll:'900', subChAllGame:'901', subChAllAcce:'902' };
  const L=SUBPLAN.list(st).filter((p)=>p.on);
  ok(L.map((p)=>p.key+':'+p.ch).join()==='all_game:901,all_acce:902,all:900','★★★ジャンルのチャンネルと #リスト-全件（空のジャンルの行き先）');
  const to=(r)=>L.filter((p)=>SUBPLAN.fits(p,r,false)).map((p)=>p.key).join();
  ok(to({ kishu:'NS', name:'ゲームA' })==='all_game'&&to({ kishu:'NS', name:'Proコントローラー' })==='all_acce'&&to({ kishu:'figure', name:'F' })==='all'&&to({ kishu:'', name:'謎' })==='all',
     '★★★チャンネルID が空のジャンル（フィギュア・その他）は #リスト-全件');
  const all5={ subAllOn:true, subChAll:'900', subChAllGame:'901', subChAllAcce:'902', subChAllFigure:'903', subChAllGoods:'904', subChAllOther:'905' };
  ok(SUBPLAN.list(all5).filter((p)=>p.on).map((p)=>p.key).join()==='all_game,all_acce,all_figure,all_goods,all_other','★★5つとも入れたら #リスト-全件 には新しく出さない（プランに入らない）');
  ok(SUBPLAN.list({ subAllOn:true, subChAll:'900' }).filter((p)=>p.on).map((p)=>p.key).join()==='all','★ジャンルのチャンネルが1つも無ければ今までどおり全件1本');
}

console.log('=== ③ 自動配信の1回の上限の中で、ゲーム・フィギュアを先に ===');
{
  const it=(k,n)=>Array.from({ length:n },(_,i)=>({ jan:k+i }));
  const c=SUBAUTO.capPick([{ key:'all_game', items:it('g',10) },{ key:'all_acce', items:it('a',10) },{ key:'all_figure', items:it('f',10) },{ key:'all_goods', items:it('o',10) }],20,{ all_game:8, all_figure:4 });
  const n=(k)=>c.plans.filter((p)=>p.key===k)[0].items.length;
  console.log('   '+JSON.stringify({ game:n('all_game'), acce:n('all_acce'), figure:n('all_figure'), goods:n('all_goods') }));
  ok(n('all_game')+n('all_acce')+n('all_figure')+n('all_goods')===20&&n('all_game')>=8&&n('all_figure')>=4&&n('all_acce')>=1&&n('all_goods')>=1,'★★★最低件数（ゲーム8・フィギュア4）を先に取り、残りを順に（どのジャンルも0にしない）');
  const d=SUBAUTO.capPick([{ key:'all_game', items:it('g',2) },{ key:'all_goods', items:it('o',10) }],6,{ all_game:8 });
  ok(d.plans[0].items.length===2&&d.plans[1].items.length===4,'★★足りないジャンルはある分だけ・残りはほかのジャンル');
  ok(SUBAUTO.capPick([{ key:'a', items:it('x',3) },{ key:'b', items:it('y',3) }],4).plans.map((p)=>p.items.length).join()==='2,2','★最低件数が無ければ今までどおり1件ずつ');
}

console.log('=== ④ 診断：チャンネルごとの見込み ===');
{
  const rows=[{ jan:'1', kishu:'NS', name:'ゲームA', amz_price:9000, fee_total:1000, price:3000, stock:3 },
              { jan:'2', kishu:'NS', name:'Proコントローラー', amz_price:9000, fee_total:1000, price:3000, stock:3 },
              { jan:'3', kishu:'ACCE', name:'アクリルスタンド', amz_price:9000, fee_total:1000, price:3000, stock:3 },
              { jan:'4', kishu:'', name:'謎', amz_price:9000, fee_total:1000, price:3000, stock:3 }];
  const x=DIAG.genreCount(rows,{},[{ jan:'1' },{ jan:'2' }]);
  const txt=DIAG.genreText(x).join('\n');
  ok(x.ch.game===1&&x.ch.acce===1&&x.ch.goods===1&&x.ch.other===1&&x.ch_posted.acce===1,'★★★新しい決まりでチャンネルごとに数える（いま全件に出ているカードも）');
  ok(/#周辺機器 1件/.test(txt)&&/#ゲーム 1件（いま新しく出せる 1・いま全件に出ているカード 1）/.test(txt)&&!/コントローラー/.test(txt),'★★文（商品名は出さない）');
}

/* ---- Worker：カードの書き換え・欠品のお知らせは、出したチャンネルで ---- */
let dc=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET');
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  if(/discord\.com\/api/.test(url)){
    const mm=/\/channels\/(\d+)\/messages(?:\/(\d+))?/.exec(url)||[];
    let b=null; try{ b=o.body?JSON.parse(String(o.body)):null; }catch(e){ b=null; }
    dc.push({ method:m, ch:mm[1]||'', msg:mm[2]||'', body:b });
    if(m==='GET')return new Response(JSON.stringify({ id:'1', guild_id:'555' }),{status:200});
    return new Response(JSON.stringify({ id:String(mm[2]||(800000+dc.length)) }),{status:200});
  }
  return new Response('{}',{status:200});
};
const CH={ all:'5555555555', game:'6666666661', acce:'6666666662', gone:'7777777777' };
const env=makeEnv({ DISCORD_BOT_TOKEN:'bot-token-xyz' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({ subOn:false, subAutoOn:false, gdIdxOn:false,
    subDomain:'omakase-ship.myshopify.com', subTopicOn:false, subAllOn:true, subChAll:CH.all, subChAllGame:CH.game, subChAllAcce:CH.acce, subLimNAll:'0', subChGone:CH.gone },o||{}) }),new Date().toISOString()).run();
await setCfg();
const t0=new Date(Date.now()-3600000).toISOString(), at=new Date().toISOString();
let n=0;
const item=async(kishu,name)=>{
  const jan='49023705'+String(30000+(++n));
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,kishu,name,t0).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,t0).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,t0).run();
  return jan;
};
const G1=await item('NS','ゲームA'), A1=await item('NS','Proコントローラー'), F1=await item('figure','フィギュアA');
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
console.log('=== ⑤ 配る・書き換え・欠品 ===');
{
  dc=[];
  await api('/sub/send',{ approve:true });
  const by={}; for(const x of dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length)) by[x.ch]=(by[x.ch]||0)+1;
  console.log('   '+JSON.stringify(by));
  ok(by[CH.game]===1&&by[CH.acce]===1&&by[CH.all]===1,'★★★ゲーム→#ゲーム・コントローラー→#周辺機器・フィギュア（チャンネルが空）→#リスト-全件');
  const p=await env.DB.prepare(`SELECT jan, ch FROM sub_post ORDER BY jan`).all();
  const chOf={}; for(const r of p.results)chOf[r.jan]=r.ch;
  ok(chOf[G1]===CH.game&&chOf[A1]===CH.acce&&chOf[F1]===CH.all,'★★★商品ごとに「どのチャンネルに出したか」を覚える（sub_post の ch）');
  /* 注文を取り込んだときの書き換えは、そのチャンネルで。 */
  dc=[];
  const e=await W.subEditLeft(env,W.newRun('t'),[A1]);
  ok(e.edited===1&&dc.filter((x)=>x.method==='PATCH').every((x)=>x.ch===CH.acce),'★★★カードの書き換えは、出したチャンネル（#周辺機器）で');
  /* 欠品のお知らせ（配信済みの品・ジャンルのチャンネルに出した品も）。 */
  await env.DB.prepare(`UPDATE mw_stock SET gone_at=?2 WHERE jan=?1`).bind(A1,at).run();
  dc=[];
  const g=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(g.posted===1&&dc.some((x)=>x.method==='POST'&&x.ch===CH.gone)&&dc.some((x)=>x.method==='PATCH'&&x.ch===CH.acce),'★★★欠品のお知らせ：#欠品のお知らせ に流し、カードは #周辺機器 で売り切れに書き換える');
}
await T.done();
