/* 決まり：値段が古い品の会員カード（8.234・カジの依頼）

   Amazon の値段が⚙「データが古いとみなす日数」（gdOldDays・既定14日）を過ぎた品は、
   4つの行（値動き・ライバル・赤字にならない売値・総合の札）と手残りの目安を消す代わりに、
   「値段の確認中（次の取り直しで更新します）」を1行だけ出す。札（◎○△）は今までどおり出さない。
   短いカード・強弱のあるカード・今までの形（欄）の3つとも同じ。新しい品は今までのまま。 */
import { harness } from './lib.mjs';
import C from '../shared/subcard.js';
import G from '../shared/subguide.js';
const T=harness('決まり：値段が古い品の会員カード（8.234）');
const ok=T.ok;
const LINE='値段の確認中（次の取り直しで更新します）';
const DAY=86400000;
const base={ jan:'4902370550733', name:'ゲームソフト テスト', kishu:'NS', price:2000, gross:2506, amz_price:5800, amz_basis:'カート',
  qty:5, left:5, size_long:19, size_wid:11, size_hei:1.5, size_g:100, size_tier:'s', fee_total:1067, fee_ref:855,
  px_min:5703, px_avg:5800, px_days:16, new_n:1, amz:0, rank:300, rank_cat:'ゲーム' };
const fresh=Object.assign({},base,{ amz_at:new Date(Date.now()-2*DAY).toISOString() });
const old=Object.assign({},base,{ amz_at:new Date(Date.now()-20*DAY).toISOString() });
const O={ domain:'example.myshopify.com', maxQty:2, genreJa:'ゲーム', planKey:'all', guide:{ gdMode:'num' } };
const GONE=/値動き|ライバル|赤字にならない売値|手残りの目安|ねらい目|ふつう|慎重に|データ確認中|^[◎○△] /m;
const count=(t)=>(String(t).split(LINE).length-1);

console.log('=== ① 決まり（shared/subguide.js）===');
{
  ok(G.STALE_JA===LINE,'★★★文は「'+LINE+'」');
  ok(G.staleLine(old,{},'all')===LINE&&G.staleLine(fresh,{},'all')==='','★★★古い品だけ1行（新しい品は出さない）');
  ok(G.staleLine(Object.assign({},base,{ amz_at:'' }),{},'all')===LINE,'★★取った時刻が分からない品も「確認中」');
  ok(G.staleLine(Object.assign({},base,{ amz_at:new Date(Date.now()-10*DAY).toISOString() }),{ gdOldDays:7 },'all')===LINE
     &&G.staleLine(Object.assign({},base,{ amz_at:new Date(Date.now()-10*DAY).toISOString() }),{ gdOldDays:14 },'all')==='',
     '★★★日数は⚙「データが古いとみなす日数」どおり');
  ok(G.staleLine(old,{ gdItems_all:'sell' },'all')==='','★プランでその項目を1つも出さないときは出さない（消える行が無い）');
  const cd=G.cardOf(old,{},'all');
  ok(cd.badge===null&&cd.lines.length===0&&cd.stale===LINE,'★★★今までの形：札なし・数字の行なし・1行（stale）');
}

console.log('=== ② 短いカード ===');
{
  const e=C.card(old,Object.assign({},O,{ compact:true, slim:true }));
  console.log(e.description.split('\n').map((l)=>'   '+l).join('\n'));
  ok(count(e.description)===1,'★★★「'+LINE+'」を1行だけ');
  ok(!GONE.test(e.description),'★★★4つの行・手残りの目安・札は出さない');
  ok(/購入できる数：/.test(e.description)&&/送料：/.test(e.description)&&/購入する\]/.test(e.description),'★★ほかの行は今までどおり');
  const f=C.card(fresh,Object.assign({},O,{ compact:true, slim:true }));
  ok(count(f.description)===0&&/値動き：/.test(f.description)&&/^[◎○△] /m.test(f.description),'★★★新しい品は今までのまま');
}

console.log('=== ③ 強弱のあるカード ===');
{
  for (const extra of [{ compact:true, slim:true },{ compact:false, slim:false }]) {
    const e=C.card(old,Object.assign({},O,extra,{ bold:true }));
    if (extra.compact) console.log(e.description.split('\n').map((l)=>'   '+l).join('\n'));
    ok(count(e.description)===1&&!GONE.test(e.description),'★★★強弱のあるカード（'+(extra.compact?'短い':'長い')+'）：1行だけ・消す行と札は出さない');
    const f=C.card(fresh,Object.assign({},O,extra,{ bold:true }));
    ok(count(f.description)===0&&/手残りの目安/.test(f.description),'★★新しい品は今までのまま（'+(extra.compact?'短い':'長い')+'）');
  }
}

console.log('=== ④ 今までの形（欄）===');
{
  const e=C.card(old,Object.assign({},O,{ compact:false }));
  const all=JSON.stringify(e);
  ok(e.description===LINE,'★★★見出しの下（札の場所）に「'+LINE+'」');
  ok(!/値動き|ライバル|赤字にならない売値|手残りの目安|データ確認中|ねらい目|ふつう|慎重に/.test(all)&&count(all)===1,'★★★消す行と札は出さない・1回だけ');
  const f=C.card(fresh,Object.assign({},O,{ compact:false }));
  ok(f.description!==LINE&&/^[◎○△] /.test(f.description||'')&&!JSON.stringify(f).includes(LINE),'★★新しい品は今までのまま（札が出る）');
}
T.done?T.done():null;
