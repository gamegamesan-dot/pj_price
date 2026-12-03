/* 決まり＋Worker＋診断：英語だけの名前は MW の日本語の名前で確かめる・BOX・大型の送料の目安（8.156・カジの依頼）

   ① name：Amazon の名前が英語だけの品は、MW の名前に日本語があれば止めない。
      ただし Amazon の名前か MW の名前に海外版の言葉（海外版・輸入版・アジア版・北米版・EU版・Import・Asia など）があれば止める。
      短すぎる品・どちらの名前にも日本語が無い品は止めたまま
   ② 採寸が無い BOX・大型の品は 80サイズ（重さ1段階上）の目安（⚙ subGuessBigOn・既定は切）。
      特大・BIG・メガ・大きいぬいぐるみ・XL・1/6・40cm 以上などは外す
   ③ 自動配信：80サイズの送料を引いても粗利の最低ラインを超える品だけ通す。
      ⚙が切でも、診断に「入にしたら通る件数」が出る */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
import SHOP from '../shared/shopcsv.js';
import SA from '../shared/subauto.js';
import fs from 'node:fs';
const T=harness('決まり＋Worker＋診断：英語だけの名前・BOX・大型の送料の目安（8.156）');
const ok=T.ok;
const { T:W }=await loadWorker('namebig');

console.log('=== ① name（shared/subauto.js）===');
{
  ok(SA.nameWhy('Pokemon Card Game BOX','ポケモンカードゲーム BOX')==='','★★★Amazon の名前が英語だけでも、MW の名前に日本語があれば止めない');
  ok(['Pokemon Card Game BOX Import','Mega Man X Legacy (Asia)','Game EU Edition','Game North America','Focus US Edition'].every((n)=>SA.nameWhy(n,'ポケモンカードゲーム BOX')==='oversea'),'★★★Amazon の名前に海外版の言葉（Import・Asia・EU・北米・US）があれば止める');
  ok(['ロックマン 海外版','ロックマン 輸入版','ロックマン アジア版','ロックマン 北米版','ロックマン EU版'].every((m)=>SA.nameWhy('Mega Man X Legacy',m)==='oversea'),'★★★MW の名前に海外版の言葉があれば止める');
  ok(SA.nameWhy('ABC','ポケモンカードゲーム')==='short'&&SA.nameWhy('Super Game Deluxe','Super Game Deluxe')==='ascii'&&SA.nameWhy('Plush Toy Blue','ぬい')==='ascii','★★★短すぎる品・どちらの名前にも日本語が無い品は止めたまま');
  ok(SA.nameWhy('Museum Bundle Set','ミュージアム セット')===''&&SA.nameWhy('Deluxe Collection Set','デラックス コレクション')==='','★★言葉の途中（Museum の us・Deluxe の eu）には当てない');
  ok(SA.nameWhy('Pokemon Card Game BOX','')==='ascii'&&SA.nameWhy('Pokemon Card Game BOX')==='ascii','★MW の名前が無ければ今までどおり');
  const good={ stock:3, amz_price:5000, fee_total:600, price:2000, fit:true, ship_sure:true };
  ok(SA.gate(Object.assign({},good,{ name:'Pokemon Card Game BOX', name_alt:'ポケモンカードゲーム BOX' })).length===0,'★★配信前のチェック（gate）で止めない');
  ok(SA.gate(Object.assign({},good,{ name:'Pokemon Card Game BOX Import', name_alt:'ポケモンカードゲーム BOX' })).indexOf('name')>=0
     &&/海外版の言葉/.test(SA.whyText(['name'],{ name:'Pokemon Card Game BOX Import', name_alt:'ポケモンカードゲーム BOX' })),'★★海外版の言葉で止めた理由の文');
}

console.log('=== ② BOX・大型の送料の目安（shared/shopcsv.js）===');
{
  const tiers=SHOP.tiersOf('');
  const on={ guess:SHOP.guessOptOf({ subGuessBigOn:true }), tiers };
  const w=(name,x,o)=>SHOP.shipWay(Object.assign({ name },x||{}),o||on);
  ok(!SHOP.guessOptOf({}).big.on&&!w('ポケモンカード BOX',{},{ guess:SHOP.guessOptOf({}), tiers }).sure,'★★★既定は切（今までどおり採寸を待つ）');
  const a=w('ポケモンカード 拡張パック BOX');
  ok(a.sure&&a.guess&&a.big&&a.key==='box80','★★★入にすると、BOX は宅配便（80サイズ）の目安');
  ok(['トレーディング缶バッジ BOX','ぬいぐるみ M','タペストリー','クッション','アクリルスタンド 大','1/24 フィギュア','Collection BOX'].every((n)=>w(n).big),'★★BOX・ぬいぐるみ・タペストリー・クッション・大（1/24 や Collection の ll には当てない）');
  ok(['特大ぬいぐるみ','BIGぬいぐるみ','メガ BOX','ジャンボ クッション','等身大 タペストリー','抱き枕カバー','ぬいぐるみ 大','ぬいぐるみ L','XL ぬいぐるみ','1/6 フィギュア','1/4 スケール フィギュア','全長45cm フィギュア','大型 BOX','1カートン BOX'].every((n)=>!w(n).sure),'★★★80サイズに収まらなさそうな品は外す（特大・BIG・メガ・大きいぬいぐるみ・XL・1/6・40cm 以上 など）');
  ok(w('25cm ぬいぐるみ').big&&!w('ポケモンカード BOX',{ size_cm3:30000 }).sure&&!w('ポケモンカード BOX',{ size_g:6000 }).sure,'★★40cm 未満はよい・容積や重さが 80サイズを超える品は外す');
  ok(!w('ポケモンカード BOX',{ size_long:30, size_wid:20, size_hei:10 }).guess,'★★採寸があれば採寸で決める');
  ok(w('推しの缶バッジ').key==='letter'&&!w('推しの缶バッジ').big,'★小さなグッズは今までどおり小さな目安');
  ok(SHOP.guessBigWay({ name:'ポケモンカード BOX', size_g:400 },on).g===SHOP.guessBigWay({ name:'ポケモンカード BOX', size_g:400 },on).g&&SHOP.guessBigWay({ name:'ポケモンカード BOX', size_g:200 },on).g===350,'★★重さは会員便の段の1段階上（200g → 350g）');
  const o2={ guess:SHOP.guessOptOf({ subGuessBigOn:true, subGuessBigOk:'プラモデル', subGuessBigNg:'PG' }), tiers };
  ok(SHOP.shipWay({ name:'ガンダム プラモデル' },o2).big&&!SHOP.shipWay({ name:'ガンダム プラモデル PG' },o2).sure&&!SHOP.shipWay({ name:'ポケモンカード BOX' },o2).sure,'★言葉は⚙で足し引きできる');
}

console.log('=== ③ 自動配信の試し・診断 ===');
{
  globalThis.fetch=async()=>new Response('{}',{status:200});
  const mk=async(env,at,i,mw,amz,amzPx,dims)=>{
    const j='49023716'+String(10000+i).slice(-5);
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note) VALUES (?1,'い',0,'ETC',?2,9,400,'h',?3,?3,1,'新品',0,'即日','')`).bind(j,mw,at).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total,size_long,size_wid,size_hei,size_g) VALUES (?1,?2,?3,?4,?5,?5,600,?6,?7,?8,?9)`)
      .bind(j,'B0NB'+String(100000+i),amz,amzPx,at,dims?dims[0]:null,dims?dims[1]:null,dims?dims[2]:null,dims?50:null).run();
    return j;
  };
  const seed=async(big)=>{
    const env=makeEnv({});
    const at=new Date().toISOString();
    await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{ subAllOn:true, subChAll:'900', subAutoOn:false, subNetOn:false, subGuessBigOn:big } }),at).run();
    await mk(env,at,1,'ポケモンカードゲーム 拡張パック','Pokemon Card Game Expansion Pack',3000,[15,10,1]);      // 1 MW の名前で通る
    await mk(env,at,2,'ポケモンカードゲーム 海外版','Pokemon Card Game Expansion Pack',3000,[15,10,1]);      // 海外版の言葉で止める
    await mk(env,at,3,'Super Game Deluxe','Super Game Deluxe',3000,[15,10,1]);                                // 日本語なし
    await mk(env,at,4,'ポケモンカード 拡張パック BOX','ポケモンカード 拡張パック BOX',9000,null);              // 大型：粗利が十分
    await mk(env,at,5,'ポケモンカード スターター BOX','ポケモンカード スターター BOX',1800,null);              // 大型：送料を引くと足りない
    await mk(env,at,6,'特大ぬいぐるみ ピカチュウ','特大ぬいぐるみ ピカチュウ',9000,null);                       // 大型：80サイズに入らない
    return env;
  };
  const env0=await seed(false);
  const r0=await W.jobSubAuto(env0,{ dry:true });
  const v0=JSON.parse((await env0.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.why'`).first()).v);
  console.log('   切：'+JSON.stringify({ ok:r0.ok_n, name_mw:r0.name_mw_n, big:r0.guess_big_n, nm:v0.name_mw, big_if:v0.no_dim.big_if, big_if_low:v0.no_dim.big_if_low }));
  ok(r0.name_mw_n===1&&v0.name_mw.mw===1&&v0.name_mw.mw_ok_n===1&&v0.name_mw.oversea===1,'★★★MW の日本語の名前で通った件数・海外版の言葉で止めた件数');
  ok(v0.name.n===2,'★★日本語なし・海外版の言葉の品は name で止めたまま');
  ok(r0.guess_big_n===0&&v0.no_dim.big_if===1&&v0.no_dim.big_if_low===1,'★★★⚙が切でも「入にしたら通る件数」と「送料を引くと足りない件数」が出る（特大は数えない）');
  const env1=await seed(true);
  const r1=await W.jobSubAuto(env1,{ dry:true });
  console.log('   入：'+JSON.stringify({ ok:r1.ok_n, big:r1.guess_big_n, tally:r1.tally }));
  ok(r1.guess_big_n===1&&r1.ok_n===r0.ok_n+1,'★★★⚙を入にすると、80サイズの送料を引いても粗利が足りる品だけ通る');
  const v1=JSON.parse((await env1.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.why'`).first()).v);
  const txt=DIAG.autoWhyDetailText(JSON.stringify(v1)).join('\n');
  console.log(txt.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/MW の日本語の名前で確かめて name で止めなかった 1件・うち通った 1/.test(txt)&&/海外版の言葉で止めた 1/.test(txt)&&/いま通った 1件/.test(txt),'★★診断の文');
  ok(!/ポケモン|Pokemon|ぬいぐるみ ピカチュウ/.test(txt),'★★★診断に商品名を出さない（数だけ）');
}

console.log('=== ④ ⚙ ===');
{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="subGuessBigOn">/.test(html)&&/id="subGuessBigOk"/.test(html)&&/id="subGuessBigNg"/.test(html),'★★⚙の入切（既定 切）と言葉の欄');
  ok((html.match(/'subGuessBigOk','subGuessBigNg'/g)||[]).length===2&&/'subGuessBigOn'[,\]]/.test(html),'★★pj-sync に渡す一覧に入っている');
}
await T.done();
