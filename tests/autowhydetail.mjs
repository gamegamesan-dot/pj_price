/* 決まり＋Worker＋診断：自動配信の止まった理由の内訳（8.154・カジの相談）

   ・自動配信（試しも）のたびに、止まった理由の内訳（数だけ）を sync_state 'sub.auto.why' に控える
     name：短すぎる／日本語なし（Amazon の名前は英語だけで MW の名前なら日本語がある件数）
     no_dim：粗利の目安ごと・採寸だけで止まって粗利 1,000円以上（うち大きさに幅がある言葉）
     loss：「自分で発送」の手数料で見た品
   ・d1-diag --auto-why がそれを読んで出す。#その他 の機種の記号ごとに商品名の言葉を数える（商品名・JAN は出さない） */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('決まり＋Worker＋診断：自動配信の止まった理由の内訳（8.154）');
const ok=T.ok;
const { T:W }=await loadWorker('autowhydetail');

console.log('=== ① 内訳（subAutoWhyDetail）===');
{
  const raw=[{ amz_name:'Pokemon Card Game BOX', mw_name:'ポケモンカード BOX' },{ amz_name:'ABC', mw_name:'ABC' },{},{},{},{ fee_mfn_used:1 }];
  const rows=[
    { name:'Pokemon Card Game BOX', kishu:'', why:['name'] },
    { name:'ABC', kishu:'', why:['name'] },
    { name:'トレーディング BOX', kishu:'', why:['no_dim'], gross:1500 },
    { name:'ぬいぐるみ L', kishu:'', why:['no_dim','low'], gross:1200 },
    { name:'謎', kishu:'', why:['no_dim'], gross:300 },
    { name:'缶バッジ', kishu:'', why:['loss'], gross:-100 }];
  const d=W.subAutoWhyDetail(raw,rows,{});
  console.log('   '+JSON.stringify(d));
  ok(d.name.n===2&&d.name.short===1&&d.name.ascii===1&&d.name.mw_ok===1,'★★★name：短すぎる・日本語なし・MW の名前なら日本語がある');
  ok(d.no_dim.n===3&&d.no_dim.only===2&&d.no_dim.g1000===2&&d.no_dim.glow===1&&d.no_dim.only_g1000===1&&d.no_dim.big_only_g1000===1,'★★★no_dim：粗利ごと・採寸だけで止まって 1,000円以上（大きさに幅がある言葉）');
  ok(d.loss.n===1&&d.loss.mfn===1,'★★loss：自分で発送の手数料で見た品');
  ok(!JSON.stringify(d).includes('Pokemon')&&!JSON.stringify(d).includes('ポケモン'),'★★★商品名は入れない（数だけ）');
}

console.log('=== ② 自動配信の試しで控える ===');
{
  globalThis.fetch=async()=>new Response('{}',{status:200});
  const env=makeEnv({});
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{ subAllOn:true, subChAll:'900', subNetOn:false } }),at).run();
  const j='4902371600001';
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note) VALUES (?1,'い',0,'ETC','ABC',9,400,'h',?2,?2,1,'新品',0,'即日','')`).bind(j,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total) VALUES (?1,'B0WHY00001','ABC',3000,?2,?2,600)`).bind(j,at).run();
  const r=await W.jobSubAuto(env,{ dry:true });
  const v=await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.why'`).first();
  const o=JSON.parse(v.v);
  ok(r.why_detail&&o.dry===true&&o.cand_n===1&&o.name.n===1,'★★★試しのたびに内訳を控える（診断が読む）');
  const txt=DIAG.autoWhyDetailText(v.v).join('\n');
  console.log(txt.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/name 1件：短すぎる 1/.test(txt)&&/（試し）/.test(txt),'★★診断の文');
  ok(/まだ控えがありません/.test(DIAG.autoWhyDetailText('').join('')),'★控えが無いとき');
}

console.log('=== ③ #その他 の機種の記号の中身（言葉の数だけ）===');
{
  const x=DIAG.kishuLook([{ kishu:'NSHD', name:'Nintendo Switch 本体 有機EL', rank_cat:'ゲーム' },{ kishu:'nshd', name:'Switch Lite 本体', rank_cat:'ゲーム' },
    { kishu:'MOBE', name:'スマホ 充電ケーブル', rank_cat:'家電' },{ kishu:'STAT', name:'キャラ ボールペン', rank_cat:'文房具' }]);
  const t=DIAG.kishuLookText(x).join('\n');
  console.log(t.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/NSHD 2件：言葉 本体 2/.test(t)&&/MOBE 1件：言葉 [^\n]*スマホ 1/.test(t)&&/STAT 1件：言葉 文具 1/.test(t),'★★★機種の記号ごとに商品名の言葉を数える');
  ok(!/Nintendo|ボールペン|充電ケーブル/.test(t),'★★★商品名は出さない');
  ok(/MW に在庫のある品なし/.test(t)&&/UPPER\(s.kishu\) IN \('MH4'/.test(DIAG.kishuLookSql(0)),'★在庫の無い記号・SQL');
}
await T.done();
