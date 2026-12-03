/* 決まり＋Worker：採寸が無い小さくて軽いグッズは、送料の目安で自動配信に出す（8.153・カジの依頼）

   ・使うのは商品名に「目安で出す言葉」（缶バッジ・アクリルキーホルダー・ステッカー・ブロマイド・マグネット・アクリルスタンド など）が
     あって「目安では出さない言葉」（BOX・トレーディング BOX・大・ぬいぐるみ・タペストリー・クッション など）が無い品だけ
   ・送り方は1段階大きい送り方、重さは会員便の段の1段階上（取り違えで赤字にしないため）
   ・採寸があれば採寸で決める（目安は使わない）
   ・言葉は⚙で足し引きできる（空なら既定）・⚙で切にできる
   ・目安で出した品は、自動配信の試し（guess_n）と診断（dim_guess_used）で件数が分かる */
import { harness, loadWorker, makeEnv, asJson, post } from './lib.mjs';
import SHOP from '../shared/shopcsv.js';
const T=harness('決まり＋Worker：小さなグッズの送料の目安（8.153）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('shipguessauto');

console.log('=== ① 決まり（shared/shopcsv.js）===');
{
  const tiers=SHOP.tiersOf('');
  const o={ guess:SHOP.guessOptOf({}), tiers };
  const w=(name,x)=>SHOP.shipWay(Object.assign({ name },x||{}),o);
  ok(['推しの缶バッジ','アクリルキーホルダー A','ステッカー','ブロマイド 3枚','マグネット','アクリルスタンド キャラA'].every((n)=>w(n).sure&&w(n).guess),'★★★小さなグッズは目安で送り方が決まる');
  ok(['アクリルスタンド 大','トレーディング缶バッジ BOX','ボックス','ぬいぐるみ','タペストリー','クッション','謎の品'].every((n)=>!w(n).sure&&!w(n).guess),'★★★大きさに幅がある品・言葉が無い品は目安で出さない（採寸を待つ）');
  const a=w('推しの缶バッジ');
  ok(a.key==='letter'&&a.g===350,'★★★1段階大きい送り方（クリックポスト → レターパックプラス）・重さは会員便の段の1段階上（50g → 350g）');
  ok(SHOP.weightOf({ name:'推しの缶バッジ' },o)===350,'★★Shopify の重さも目安（1段階上）');
  ok(!w('推しの缶バッジ',{ size_long:6, size_wid:6, size_hei:1 }).guess,'★★採寸があれば採寸で決める');
  ok(!SHOP.shipWay({ name:'缶バッジ' },{ guess:SHOP.guessOptOf({ subGuessOn:false }) }).sure,'★⚙で切にできる');
  const o2={ guess:SHOP.guessOptOf({ subGuessOk:'缶バッジ\nクリアファイル', subGuessNg:'大' }), tiers };
  ok(SHOP.shipWay({ name:'クリアファイル' },o2).guess&&!SHOP.shipWay({ name:'ステッカー' },o2).guess,'★★言葉は⚙で足し引きできる');
  ok(SHOP.guessOptOf({ subGuessOk:'' }).ok.length===SHOP.GUESS_OK.length,'★空なら既定の言葉');
}

console.log('=== ② 自動配信の試しで件数が分かる ===');
{
  globalThis.fetch=async()=>new Response('{}',{status:200});
  const env=makeEnv({});
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{ subAllOn:true, subChAll:'900', subAutoOn:false, subNetOn:false } }),at).run();
  const mk=async(i,name,dims)=>{
    const j='49023715'+String(10000+i).slice(-5);
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note) VALUES (?1,'い',0,'ACCE',?2,9,400,'h',?3,?3,1,'新品',0,'即日','')`).bind(j,name,at).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total,size_long,size_wid,size_hei,size_g) VALUES (?1,?2,?3,3000,?4,?4,600,?5,?6,?7,?8)`)
      .bind(j,'B0GS'+String(100000+i),name,at,dims?dims[0]:null,dims?dims[1]:null,dims?dims[2]:null,dims?50:null).run();
    return j;
  };
  await mk(1,'推しの缶バッジ');                 // 目安で出す
  await mk(2,'アクリルスタンド 大');            // 目安では出さない（大）
  await mk(3,'推しの缶バッジ B',[6,6,1]);       // 採寸あり
  const r=await W.jobSubAuto(env,{ dry:true });
  console.log('   '+JSON.stringify({ cand:r.cand_n, ok:r.ok_n, guess:r.guess_n, why:r.why_n||r.tally||r.stops }));
  ok(r.guess_n===1,'★★★目安で通った件数（guess_n）');
  const all=JSON.stringify(r);
  ok(r.ok_n>=2,'★★目安の品と採寸のある品は通る');
}
await T.done();
