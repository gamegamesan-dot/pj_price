/* 決まり＋Worker：短い会員カード（8.141・カジの依頼）

   ⚙「カードの共通の説明文を外す」（subCardSlim）がオンのとき、会員カードを1項目1行・数字だけにする。
     商品名（見出し）／JAN／ジャンル（機種の記号は出さない）／仕入れ価格／Amazon（カート・日時）／粗利の目安（%）／
     値動き／ライバル／赤字にならない売値（同じ額はまとめる）／手残りの目安／購入できる数／送料（1点の会員便の額だけ）／購入リンク
   ・前提の説明（粗利・赤字にならない売値・手残り）と会員便の重さ別の表は #はじめに の「カードの読み方」へ
   ・オフなら今までの形。8.204 無料の人に見せるカードも短いカード（JAN・見出しのリンク・購入リンクは出さない・🛒 は無料の案内）
   ・オンにしたら、出ているカードは次の配信で書き換え（通知なし）。予定の画面に枚数 */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBCARD from '../shared/subcard.js';
import SUBGUIDE from '../shared/subguide.js';
import SHOP from '../shared/shopcsv.js';
const T=harness('決まり＋Worker：短い会員カード（8.141）');
const ok=T.ok;
const { worker }=await loadWorker('cardshort');
/* Amazon を確かめた日時はテストを動かした日からの相対（2日前の 12:00 UTC＝21時 JST）。
   固定の日付だと、14日（⚙「データが古いとみなす日数」gdOldDays の既定）を過ぎた日から
   値動き・ライバル・赤字にならない売値・総合の札が出なくなり、このテストが落ちていた（12/15）。 */
const AMZ_D=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),new Date().getUTCDate()-2,12,0,0));
const AMZ_AT=AMZ_D.toISOString();
const AMZ_JA=(()=>{ const d=new Date(AMZ_D.getTime()+9*3600000); return (d.getUTCMonth()+1)+'/'+d.getUTCDate()+' '+d.getUTCHours()+'時'; })();
const X={ jan:'4902370551001', name:'テストゲーム', kishu:'ACCE', price:3283, amz_price:5703, amz_basis:'カート', amz_at:AMZ_AT,
  gross:1353, qty:5, left:5, fee_total:1067, fee_ref:855, px_min:5703, px_avg:5703, px_days:16, new_n:1, amz:0, rank:300, rank_cat:'ゲーム',
  size_tier:'s', size_g:100, size_long:17, size_wid:13, size_hei:1.5 };
const OPT={ compact:true, genreJa:'ゲーム', domain:'omakase-ship.myshopify.com', maxText:'お一人 ライト1点・スタンダード2点・プレミアム5点まで',
  tiers:SHOP.tiersOf(''), planKey:'all_game', guide:{ gdMode:'num' } };

console.log('=== ① 短いカードの形（shared/subcard.js）===');
{
  const e=SUBCARD.card(X,OPT);
  const L=String(e.description||'').split('\n');
  console.log(L.map((l)=>'   '+l).join('\n'));
  ok(e.title==='テストゲーム'&&(e.fields||[]).length===0,'★★★見出しは商品名・欄（fields）は使わず1項目1行');
  ok(L[0]==='JAN `4902370551001`'&&L[1]==='ジャンル：ゲーム'&&L[2]==='仕入れ価格 ¥3,283'&&L[3]==='Amazon ¥5,703（カート・'+AMZ_JA+'）'&&L[4]==='粗利の目安 ¥1,353（41%）',
     '★★★JAN・ジャンル・仕入れ価格・Amazon（カート・日時）・粗利の目安（%）');
  ok(L.indexOf('値動き：平均どおり（16日の最安 ¥5,703・平均 ¥5,703）')>=0&&L.indexOf('ライバル：少ない（新品の出品者 1人）')>=0,'★★★値動き・ライバルは数字だけ');
  ok(L.some((l)=>/^赤字にならない売値：/.test(l)&&!/引いたあと|以上/.test(l)),'★★赤字にならない売値は額だけ（前提の説明は出さない）');
  ok(L.indexOf('購入できる数：お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り 5点')>=0,'★★購入できる数');
  ok(L.indexOf('送料：会員便 ¥200（プレミアム会員は送料無料）')>=0&&!/〜250g|重さで/.test(e.description),'★★★送料は1点の会員便の額だけ（重さ別の段の一覧は出さない）');
  ok(/^\[購入する\]\(https:\/\/omakase-ship\.myshopify\.com\/products\/sub-4902370551001\)$/.test(L[L.length-1]),'★★購入リンク');
  ok(!/ACCE|機種|FBA で売った場合/.test(JSON.stringify(e)),'★★★機種の記号・粗利の前提は出さない');
  /* 総合の札と売れ行きは「粗利の目安」のすぐ下に1行ずつ（カジの依頼）。 */
  const ix=L.indexOf('粗利の目安 ¥1,353（41%）');
  ok(/^[◎○△] (ねらい目|ふつう|慎重に)（.+）$/.test(L[ix+1])&&!/、/.test(L[ix+1])&&/^売れ行き：/.test(L[ix+2]),'★★★総合の札（理由は・でつなぐ）と売れ行きは粗利の目安のすぐ下');
  const e2=SUBCARD.card(Object.assign({},X,{ rank:300, rank_cat:'ゲーム' }),Object.assign({},OPT,{ sellQ3:47 }));
  ok(e2.description.indexOf('売れ行き：3か月で約 50回')>=0&&SUBCARD.card(Object.assign({},X,{ rank:300 }),Object.assign({},OPT,{ sellQ3:7 })).description.indexOf('売れ行き：3か月で約 7回')>=0,
     '★★売れ行きは「3か月で約◯回」（20回からは10の位で丸める）');
  const e3=SUBCARD.card(Object.assign({},X,{ new_n:0, amz:0, rank:0 }),OPT);
  ok(!/^[◎○△] /m.test(e3.description),'★札が出ない品（材料が足りない）は行を出さない');
  ok(SUBCARD.card(X,Object.assign({},OPT,{ planKey:'premium' })).description.indexOf('送料：送料無料')>=0,'★★プレミアムは「送料無料」');
  const g=SUBGUIDE.floorShort({ price:3000, amz_price:6000, fee_total:900, fee_ref:600 },{ gdWays:'mercari,yahoo' });
  ok(/^メルカリ・ヤフオク ¥[\d,]+$/.test(g)||/^メルカリ ¥[\d,]+／ヤフオク ¥[\d,]+$/.test(g),'★同じ額の売り方は1つにまとめる');
  const off=SUBCARD.card(X,Object.assign({},OPT,{ compact:false }));
  ok((off.fields||[]).some((f)=>f.name==='JAN'),'★★オフなら今までの形');
  {
    const fe=SUBCARD.card(X,Object.assign({},OPT,{ free:true }));
    ok(!(fe.fields||[]).length&&/^ジャンル：/m.test(fe.description)&&!/JAN|購入する\]/.test(fe.description)&&!fe.url
       &&/🛒 モニター会員は全てのリストを閲覧いただけます。有料会員になるとご購入いただけます。$/.test(fe.description),
       '★★8.204 無料の人に見せるカードも短いカード（JAN・見出しのリンク・購入リンクは出さない・最後は 🛒 の案内）');
  }
  const sold=SUBCARD.card(Object.assign({},X,{ left:0 }),OPT);
  ok(/完売しました/.test(sold.description)&&!/購入する\]/.test(sold.description),'★完売のカード');
}

console.log('=== ② 読み方の固定メッセージ（shared/subguide.js の pinCommon）===');
{
  const t=SUBGUIDE.pinCommon({ cardShort:true, shipTable:SHOP.planShipText('light',SHOP.tiersOf('')) },[]);
  ok(/\*\*粗利の目安\*\* … \*\*Amazon FBA で売った場合\*\*の見込みです/.test(t)&&/手数料・発送の送料・梱包材と、こちらにお支払いの送料/.test(t)
     &&/自己配送は梱包材も見ています/.test(t),'★★★カードから外した前提（粗利・赤字にならない売値・手残り）を1回だけ載せる');
  ok(/\*\*会員便の送料（まとめて買うときの目安）\*\*/.test(t)&&/〜250g ¥200/.test(t),'★★★会員便の重さ別の送料表');
  ok(/\*\*ジャンル\*\*/.test(t)&&/\*\*送料\*\* … その商品を\*\*1点\*\*買ったときの会員便の額/.test(t)&&/総合の札/.test(t)&&/\*\*売れ行き\*\* … .*3か月/.test(t),'★★ジャンル・送料・札・売れ行きの読み方');
  ok(t.length<=SUBGUIDE.PIN_MAX*2&&SUBGUIDE.pinSplit(t).every((x)=>x.length<=SUBGUIDE.PIN_MAX),'★Discord の1通に収まるように分けられる');
  ok(!/会員便の送料（まとめて/.test(SUBGUIDE.pinCommon({},[])),'★オフなら今までの文');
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
    dc.push({ method:m, ch:mm[1]||'', body:b });
    if(m==='GET')return new Response('[]',{status:200});
    if(m==='DELETE'||m==='PUT')return new Response(null,{status:204});
    return new Response(JSON.stringify({ id:String(mm[2]||(800000+dc.length)) }),{status:200});
  }
  return new Response('{}',{status:200});
};
const CH={ game:'6666666661', goods:'6666666663' };
const SET={ subOn:false, subAutoOn:false, gdIdxOn:false, subDomain:'omakase-ship.myshopify.com', subTopicOn:false,
  subAllOn:true, subChAll:'5555555555', subChAllGame:CH.game, subChAllGoods:CH.goods, subLimNAll:'0' };
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},SET,o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
const item=async(jan,kishu,name)=>{
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,kishu,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,at).run();
};
await item('4902370552001','NS','ゲームA');
await item('4902370552002','ACCE','推しの缶バッジ');
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;

console.log('=== ③ 配る：⚙オフ → オン ===');
{
  dc=[];
  await api('/sub/send',{ approve:true });
  const p0=dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length);
  ok(p0.length===2&&(p0[0].body.embeds[0].fields||[]).length>0,'（オフ：今までの形で2枚）');
  await setCfg({ subCardSlim:false });
  const pl0=await api('/sub/plan');
  ok(pl0.slim&&pl0.slim.total===2,'★★★オフのあいだ、予定の画面に「オンにすると書き換わる枚数」（2枚）');
  await setCfg({ subCardSlim:true });
  dc=[];
  await api('/sub/send',{ approve:true });
  const ed=dc.filter((x)=>x.method==='PATCH'&&x.body&&(x.body.embeds||[]).length);
  const g=ed.filter((x)=>x.ch===CH.game)[0], s=ed.filter((x)=>x.ch===CH.goods)[0];
  ok(ed.length===2&&!dc.some((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length),'★★★オンにしたら、出ているカードを書き換える（新しく出さない＝通知なし）');
  ok(/ジャンル：ゲーム/.test(g.body.embeds[0].description)&&/ジャンル：グッズ/.test(s.body.embeds[0].description)&&!/ACCE/.test(JSON.stringify(s.body)),
     '★★★ジャンルはチャンネルのジャンル（機種の記号 ACCE は出さない）');
}
T.done();
