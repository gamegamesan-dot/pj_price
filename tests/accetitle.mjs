/* 決まり＋Worker＋診断：作品名が周辺機器の言葉に当たる（8.164・カジの報告）

   「忘却バッテリー おやすみアクリルストラップ BOX」が、強い言葉「バッテリー」で #周辺機器 に入っていた。
   ① 作品名など（既定「忘却バッテリー」・⚙ subAcceNot で足せる）は、商品名から外してから周辺機器の言葉を見る
   ② MW の機種の記号がグッズ・フィギュアの記号の品は、商品名の言葉で周辺機器にしない（記号を優先）
   ③ ゲーム機の記号でない品は、グッズの言葉（アクリル・キーホルダー・缶バッジ など）があれば、強い言葉でも周辺機器にしない
   ・ゲーム機の記号の品・本当の周辺機器（モバイルバッテリー・充電器 など）は今までどおり
   ・診断（d1-diag --genre-count）：#周辺機器 に出ているカードの決めた元（JAN 下4桁・記号・言葉・変わるか。商品名は出さない）
   ・もう #周辺機器 に出ているカードは、次の配信の片づけで消え（そのプランから外した）、正しいチャンネルに新しいカードとして出る */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
import fs from 'node:fs';
const T=harness('決まり＋Worker＋診断：作品名が周辺機器の言葉に当たる（8.164）');
const ok=T.ok;
const { worker }=await loadWorker('accetitle');
const NAME='忘却バッテリー おやすみアクリルストラップ BOX';

console.log('=== ① 決まり（shared/subplan.js）===');
{
  const gm=SUBPLAN.genreMap({});
  const g=(k,n,c)=>SUBPLAN.genreOf({ kishu:k, name:n },gm,c||{}).g;
  ok(['ACCE','accessory','b2cchara_goods','character goods','ETC',''].every((k)=>g(k,NAME)!=='acce'),'★★★「忘却バッテリー おやすみアクリルストラップ BOX」は、どの記号でも周辺機器にしない');
  ok(g('ACCE',NAME)==='goods'&&g('b2cchara_goods',NAME)==='goods','★★★グッズになる');
  ok(g('ETC','忘却バッテリー 缶バッジ')==='goods'&&g('ETC','忘却バッテリー ミニ色紙')!=='acce','★★★① 作品名「忘却バッテリー」は周辺機器の言葉として見ない');
  ok(SUBPLAN.acceName('忘却バッテリー 充電器',{}).indexOf('バッテリー')<0&&g('ETC','忘却バッテリー コラボ 充電器')==='acce','★★作品名を外したあとに本当の周辺機器の言葉があれば周辺機器');
  ok(g('ETC','ダイヤのバッテリー 色紙')==='acce'&&g('ETC','ダイヤのバッテリー 色紙',{ subAcceNot:'ダイヤのバッテリー' })!=='acce','★★⚙ subAcceNot で言葉を足せる');
  ok(g('b2cchara_goods','推しの モバイルバッテリー')==='goods'&&g('figure','フィギュア用 充電ケーブル')==='figure'&&g('STAT','ペン型 ケーブル')==='goods',
     '★★★② グッズ・フィギュアの記号の品は、商品名の言葉で周辺機器にしない（記号を優先）');
  ok(g('ETC','推し アクリル 充電スタンド')!=='acce'&&g('ACCE','推し キーホルダー型 ケーブル')==='goods'&&g('','缶バッジ ケーブル付き')!=='acce',
     '★★★③ ゲーム機の記号でない品は、グッズの言葉があれば強い言葉でも周辺機器にしない');
  ok(g('NS','モバイルバッテリー 10000mAh')==='acce'&&g('ETC','モバイルバッテリー 10000mAh')==='acce'&&g('','USB 充電器')==='acce'&&g('NS','Joy-Con ラバーグリップ')==='acce'
     &&g('NS','アクリル コントローラースタンド')==='acce'&&g('NSHD','Switch 充電ドック')==='acce'&&g('P5','DualSense ワイヤレスコントローラー')==='acce',
     '★★★本当の周辺機器・ゲーム機の記号の品は今までどおり');
  const w=SUBPLAN.genreOf({ kishu:'NS', name:'モバイルバッテリー' },gm,{});
  ok(w.by==='商品名'&&w.word==='バッテリー','★★当たった言葉を返す（診断に出す）');
  ok(SUBPLAN.genreOf({ kishu:'ETC', name:NAME, cat:'117042' },gm,{}).g==='acce','★eBay のカテゴリは今までどおり（いちばん強い）');
}

console.log('=== ② 診断（#周辺機器 に出ているカード）===');
{
  const x=DIAG.acceLook([{ jan:'4900000001234', kishu:'ACCE', name:NAME },{ jan:'4900000005678', kishu:'NSHD', name:'Switch 充電ドック' },
    { jan:'4900000009999', kishu:'NS', name:'プロコン' },{ jan:'one-3', kishu:'', name:'x' }],{});
  const t=DIAG.acceLookText(x).join('\n');
  console.log(t.split('\n').map((l)=>'   '+l).join('\n'));
  ok(x.n===3&&x.stay===2&&x.move===1,'★★★周辺機器のまま・ほかのジャンルに変わる件数（1点ものは数えない）');
  ok(/JAN 下4桁 1234／記号 ACCE／グッズ（決めた元：商品名） ← 変わる/.test(t)&&/下4桁 9999／記号 NS／周辺機器（決めた元：商品名・言葉「プロコン」）/.test(t),'★★★JAN 下4桁・記号・決めた元・当たった言葉・変わるか');
  ok(!/忘却|ストラップ|充電ドック|49000000/.test(t),'★★★商品名・JAN の全桁は出さない');
  ok(DIAG.accePostedSql('')===''&&/p\.ch = '123'/.test(DIAG.accePostedSql("12'3; DROP")),'★★チャンネルID は数字だけ');
  const wf=fs.readFileSync(new URL('../proxy-sync/d1-diag.mjs',import.meta.url),'utf8');
  ok(/accePostedSql\(set\.subChAllAcce\)/.test(wf),'★読むだけの診断（--genre-count）で出す');
}

console.log('=== ③ もう #周辺機器 に出ているカード（次の配信で正しいチャンネルに出し直す）===');
{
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
  const CH={ all:'5555555555', game:'6666666661', figure:'6666666662', goods:'6666666663', acce:'6666666664', other:'6666666665' };
  const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
  const at=new Date().toISOString(), t0=new Date(Date.now()-3600000).toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{ subOn:false, subAutoOn:false, gdIdxOn:false,
    subDomain:'omakase-ship.myshopify.com', subTopicOn:false, subAllOn:true, subChAll:CH.all, subLimNAll:'0', subAllMove:true,
    subChAllGame:CH.game, subChAllFigure:CH.figure, subChAllGoods:CH.goods, subChAllAcce:CH.acce, subChAllOther:CH.other } }),at).run();
  /* 本番と同じく、片づけ（8.111）は前から動いている（見るのは「入れたあと」に出したカード）。 */
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.prune.from',?1,?1)`).bind(new Date(Date.now()-7*86400000).toISOString()).run();
  let n=0;
  const item=async(kishu,name)=>{
    const jan='49023707'+String(30000+(++n));
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,kishu,name,t0).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
      VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,t0).run();
    await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,t0).run();
    return jan;
  };
  const B=await item('ACCE',NAME), C=await item('NS','Proコントローラー');
  /* v415 までの決まりで #周辺機器 に出したカード（控え）。 */
  for(const [j,m] of [[B,'910001'],[C,'910002']])
    await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,at,price,qty,created_at) VALUES (?1,?2,'all_acce',?3,?4,3645,3,?4)`).bind(j,CH.acce,m,t0).run();
  const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
  const pl=await api('/sub/plan');
  const add=(k)=>(((pl.plans||[]).filter((p)=>p.key===k)[0])||{}).add;
  ok(add('all_goods')===1&&add('all_acce')===0,'★★★予定：#グッズ に新しく1件（#周辺機器 には出さない）');
  dc=[];
  await api('/sub/send',{ approve:true });
  const posts=dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length);
  const dels=dc.filter((x)=>x.method==='DELETE');
  console.log('   '+JSON.stringify({ post:posts.map((x)=>x.ch), del:dels.map((x)=>x.ch+':'+x.msg) }));
  ok(posts.length===1&&posts[0].ch===CH.goods&&/忘却バッテリー/.test(posts[0].body.embeds[0].title),'★★★次の配信で #グッズ に新しいカードとして出す');
  ok(dels.length===1&&dels[0].ch===CH.acce&&dels[0].msg==='910001','★★★#周辺機器 の古いカードは片づける（その品だけ・コントローラーのカードは残す）');
  const sp=await env.DB.prepare(`SELECT ch, COALESCE(msg_id,'') AS m FROM sub_post WHERE jan=?1 ORDER BY ch`).bind(B).all();
  ok((sp.results||[]).filter((x)=>x.m).map((x)=>x.ch).join()===CH.goods,'★★控え：カードがあるのは #グッズ だけ');
  const sd=await env.DB.prepare(`SELECT why FROM sub_del WHERE jan=?1`).bind(B).first();
  ok(sd&&sd.why==='off_plan','★消した記録（sub_del・そのプランから外した）');
  dc=[];
  await api('/sub/send',{ approve:true });
  ok(!dc.some((x)=>x.method==='POST'&&(x.body.embeds||[]).length)&&!dc.some((x)=>x.method==='DELETE'),'★★もう一度配信しても、出し直しも片づけも起きない');
}

console.log('=== ④ ⚙ ===');
{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="subAcceNot"/.test(html)&&(html.match(/'subAcceWords','subAcceNot'/g)||[]).length===3,'★★⚙「周辺機器と見なさない言葉」（pj-sync に渡す一覧・画面の案）');
}
await T.done();
