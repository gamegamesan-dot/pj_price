/* 決まり＋Worker：全件をジャンル別のチャンネルに分ける（8.139・カジの決定）

   ・⚙のゲーム・フィギュア・グッズのチャンネルID（subChAllGame／subChAllFigure／subChAllGoods）が1つでも入れば、
     全件のチャンネル1本の代わりにジャンルごとのチャンネルに出す（中身・上限・粗利の下限・並びは全件と同じ）
   ・ジャンル：①機種の記号（⚙ subGenreMap・既定の表）→ ②商品名の言葉 → ③Amazon の商品の種類 → ④どれにも当たらない＝グッズ
     （その他のチャンネルID を入れたときだけ、その他に分ける）。ACCE・accessory は表に入れない
   ・「1回に新しく出す件数」の 0 は全部
   ・#リスト-全件 に出ていた品は、ジャンルのチャンネルでは新しいカードとして出し直す（全件のカードは消さない）
   ・1点もの：先行（#目玉商品-先行）は今のまま。先行のあとは商品名の言葉でジャンルのチャンネル（分からなければグッズ） */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
import SUBGUIDE from '../shared/subguide.js';
const T=harness('決まり＋Worker：全件をジャンル別のチャンネルに分ける（8.139）');
const ok=T.ok;
const { worker }=await loadWorker('genrech');

console.log('=== ① ジャンルの決め方（shared/subplan.js）===');
{
  const gm=SUBPLAN.genreMap({});
  const g=(r)=>SUBPLAN.genreOf(r,gm).g;
  ok(g({ kishu:'NS' })==='game'&&g({ kishu:'ns' })==='game'&&g({ kishu:'P5' })==='game'&&g({ kishu:'3DS' })==='game','★★★機種の記号でゲーム（大文字小文字は見ない）');
  ok(g({ kishu:'figure' })==='figure'&&g({ kishu:'b2cchara_figure' })==='figure'&&g({ kishu:'GF' })==='figure','★★★機種の記号でフィギュア');
  ok(g({ kishu:'b2cchara_goods' })==='goods'&&g({ kishu:'character goods' })==='goods','★★機種の記号でグッズ');
  ok(g({ kishu:'ACCE', name:'推しの缶バッジ' })==='goods'&&g({ kishu:'accessory', name:'ねんどろいど ◯◯' })==='figure',
     '★★★ACCE・accessory は表に入れず、商品名の言葉で決める（カジの決定）');
  ok(g({ kishu:'ETC', name:'謎の品', ptype:'TOY_FIGURE' })==='figure'&&g({ kishu:'ETC', name:'謎の品', ptype:'ABIS_VIDEO_GAMES' })==='game','★Amazon の商品の種類は3番目');
  ok(g({ kishu:'ACCE', name:'影山飛雄 アクリルペンスタンド' })==='other','★どれにも当たらない品は「その他」');
  const pl=SUBPLAN.genrePlans({ subAllOn:true, subChAllGame:'1', subChAllGoods:'3' });
  const goods=pl.filter((p)=>p.genre==='goods')[0];
  ok(pl.map((p)=>p.key).join()==='all_game,all_figure,all_goods'&&SUBPLAN.genreTo({ kishu:'ACCE', name:'謎' },goods)==='goods',
     '★★★その他のチャンネルID が空なら、どれにも当たらない品はグッズ');
  const pl2=SUBPLAN.genrePlans({ subAllOn:true, subChAllGame:'1', subChAllOther:'4' });
  ok(pl2.map((p)=>p.key).join()==='all_game,all_figure,all_goods,all_other'&&SUBPLAN.genreTo({ kishu:'ETC', name:'謎' },pl2[3])==='other','★その他のチャンネルID を入れたときだけ、その他に分ける');
  ok(SUBPLAN.genreOf({ kishu:'XYZ' },SUBPLAN.genreMap({ subGenreMap:'XYZ=フィギュア\n# メモ\nNS=グッズ' })).g==='figure'
     &&SUBPLAN.genreOf({ kishu:'NS' },SUBPLAN.genreMap({ subGenreMap:'NS=グッズ' })).g==='goods','★★記号の表は⚙で変えられる');
}

console.log('=== ② ⚙の読み方（プランの表・0＝全部）===');
{
  const st={ subAllOn:true, subChAll:'5', subChAllGame:'1', subChAllFigure:'2', subChAllGoods:'3' };
  const l=SUBPLAN.list(st);
  ok(l.filter((p)=>p.on).map((p)=>p.key+':'+p.ch).join()==='all_game:1,all_figure:2,all_goods:3','★★★ジャンルのチャンネルID があれば、全件1本の代わりにジャンル別（全件のチャンネルには新しく出さない）');
  ok(SUBPLAN.list({ subAllOn:true, subChAll:'5' }).filter((p)=>p.on).map((p)=>p.key).join()==='all','★ジャンルのチャンネルID が空なら、今までどおり全件1本');
  const a=l.filter((p)=>p.key==='all_game')[0];
  ok(a.qText==='お一人 ライト1点・スタンダード2点・プレミアム5点まで'&&a.grossMin===300&&a.n===20,'★★上限の表記・粗利の下限・件数は全件と同じ');
  const z=SUBPLAN.list(Object.assign({},st,{ subLimNAll:'0' })).filter((p)=>p.key==='all_goods')[0];
  ok(z.n===SUBPLAN.N_ALL&&z.nAll===true,'★★★「1回に新しく出す件数」の 0 は全部');
  ok(/^ゲームの商品リスト。お一人 ライト1点・スタンダード2点・プレミアム5点まで。/.test(SUBGUIDE.topicOf([Object.assign({},a,{ n:SUBPLAN.N_ALL, nAll:true })])),'★チャンネルの説明文（0＝全部のときは件数を書かない）');
  const one=SUBPLAN.oneList(Object.assign({},st,{ subChPre:'9' }));
  ok(one.map((p)=>p.key+':'+p.ch).join()==='one_pre:9,one_open_game:1,one_open_figure:2,one_open_goods:3','★★★1点もの：先行は今のまま・先行のあとはジャンルのチャンネル');
  const now=new Date().toISOString(), pre=new Date(Date.now()-48*3600000).toISOString();
  const row={ off:0, loaded_at:now, pre_at:pre, name:'一番くじ フィギュア A賞' };
  ok(!SUBPLAN.oneWhy(one[2],row,now)&&!!SUBPLAN.oneWhy(one[1],row,now)&&!SUBPLAN.oneWhy(one[3],Object.assign({},row,{ name:'謎の一品' }),now),
     '★★★1点ものは商品名の言葉でジャンルを決める（分からなければグッズ）');
}

/* ---- Worker ---- */
let dc=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}, m=String(o.method||'GET');
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  if(/discord\.com\/api/.test(url)){
    const cc=/\/channels\/(\d+)$/.exec(url);
    if(cc)return new Response(JSON.stringify({ id:cc[1], name:'ch', guild_id:'555' }),{status:200});
    const mm=/\/channels\/(\d+)\/(?:messages|pins)(?:\/(\d+))?/.exec(url)||[];
    let b=null; try{ b=o.body?JSON.parse(String(o.body)):null; }catch(e){ b=null; }
    dc.push({ method:m, ch:mm[1]||'', msg:mm[2]||'', body:b });
    if(m==='DELETE'||m==='PUT')return new Response(null,{status:204});
    if(m==='GET')return new Response('[]',{status:200});
    return new Response(JSON.stringify({ id:String(mm[2]||(800000+dc.length)) }),{status:200});
  }
  return new Response('{}',{status:200});
};
const CH={ all:'5555555555', game:'6666666661', figure:'6666666662', goods:'6666666663' };
const SET={ subOn:false, subAutoOn:false, gdIdxOn:false, subDomain:'omakase-ship.myshopify.com', subTopicOn:false,
  subAllOn:true, subChAll:CH.all, subLimNAll:'0' };
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},SET,o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
let n=0;
const item=async(kishu,name)=>{
  const jan='49023705'+String(20000+(++n));
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,kishu,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,at).run();
  return jan;
};
const J={ g1:await item('NS','ゲームA'), g2:await item('P5','ゲームB'), f1:await item('figure','フィギュアA'),
  s1:await item('ACCE','推しの缶バッジ'), s2:await item('ETC','謎の品') };
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const postsBy=()=>{ const by={}; for(const x of dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length)) by[x.ch]=(by[x.ch]||0)+x.body.embeds.length; return by; };

console.log('=== ③ いまの全件1本に出してから、ジャンル別に分ける ===');
{
  dc=[];
  await api('/sub/send',{ approve:true });
  ok(postsBy()[CH.all]===5,'（全件1本：0＝全部で5件）');
  await setCfg({ subChAllGame:CH.game, subChAllFigure:CH.figure, subChAllGoods:CH.goods });
  const pl=await api('/sub/plan');
  const add=(k)=>(((pl.plans||[]).filter((p)=>p.key===k)[0])||{}).add;
  console.log('   '+JSON.stringify({ game:add('all_game'), figure:add('all_figure'), goods:add('all_goods'), all:add('all') }));
  ok(add('all_game')===2&&add('all_figure')===1&&add('all_goods')===2&&add('all')===undefined,
     '★★★全件に出ていた品も、ジャンルのチャンネルでは新しく出す（ゲーム2・フィギュア1・グッズ2。どれにも当たらない品はグッズ）');
  dc=[];
  const r=await api('/sub/send',{ approve:true });
  const by=postsBy();
  console.log('   '+JSON.stringify(by));
  ok(by[CH.game]===2&&by[CH.figure]===1&&by[CH.goods]===2&&!by[CH.all],'★★★ジャンルごとのチャンネルに出す（全件のチャンネルには出さない）');
  ok(!dc.some((x)=>x.method==='DELETE'),'★★★全件のチャンネルのカードは消さない');
  const e=dc.filter((x)=>x.ch===CH.game&&x.body&&(x.body.embeds||[]).length)[0].body.embeds[0];
  const f=(nm)=>((e.fields||[]).filter((x)=>x.name===nm)[0]||{}).value||'';
  ok(f('購入できる数')==='お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り 3点'&&/プレミアム会員は送料無料$/.test(f('送料'))&&/購入する\]\(/.test(f('購入リンク')),
     '★★カードの中身・上限の表記・送料・購入リンクは全件と同じ');
  dc=[];
  await item('NS','ゲームC');
  await api('/sub/send',{ approve:true });
  const by2=postsBy();
  ok(by2[CH.game]===1&&!by2[CH.figure]&&!by2[CH.goods],'★★そのあとは新しい品だけを足す');
}
T.done();
