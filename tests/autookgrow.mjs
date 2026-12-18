/* Worker＋診断：自動配信で通った品の増え方・BOX・大型を入にしたら通る品の一覧（8.157・カジの依頼）

   ・自動配信（試しも）のたびに、通った品の JAN を sync_state 'sub.auto.ok' に控え、前の回の控えは 'sub.auto.ok.prev' に移す
   ・d1-diag --auto-why が、基準の時刻（Actions の入力 auto_since・空なら前の回）のあとに起きたことで分ける
     （MW の日本語の名前で確かめた・候補が増えた・値段や手数料を取り込んだ・採寸が入った・そのほか）。前の回との差（増えた・減った）も
   ・試しの返りに「⚙ BOX・大型の目安を入にしたら通る品」（粗利の大きい順・送料を引いた粗利）を返す（運営の画面だけ）
   ・ログには JAN・商品名を出さない（数だけ） */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
import fs from 'node:fs';
const T=harness('Worker＋診断：通った品の増え方・BOX・大型を入にしたら通る品（8.157）');
const ok=T.ok;
const { T:W }=await loadWorker('autookgrow');

console.log('=== ① 通った品の控え・入にしたら通る品（Worker）===');
{
  globalThis.fetch=async()=>new Response('{}',{status:200});
  const env=makeEnv({});
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{ subAllOn:true, subChAll:'900', subAutoOn:false, subNetOn:false } }),at).run();
  const mk=async(i,mw,amz,amzPx,dims)=>{
    const j='49023717'+String(10000+i).slice(-5);
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note) VALUES (?1,'い',0,'ETC',?2,9,400,'h',?3,?3,1,'新品',0,'即日','')`).bind(j,mw,at).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total,size_long,size_wid,size_hei,size_g) VALUES (?1,?2,?3,?4,?5,?5,600,?6,?7,?8,?9)`)
      .bind(j,'B0OG'+String(100000+i),amz,amzPx,at,dims?dims[0]:null,dims?dims[1]:null,dims?dims[2]:null,dims?50:null).run();
    return j;
  };
  const j1=await mk(1,'ポケモンカードゲーム 拡張パック','Pokemon Card Game Expansion Pack',3000,[15,10,1]);
  const j2=await mk(2,'ゲームの攻略本 上巻','ゲームの攻略本 上巻',3000,[20,15,2]);
  await mk(3,'ポケモンカード 拡張パック BOX','ポケモンカード 拡張パック BOX',9000,null);
  await mk(4,'ワンピースカード ブースター BOX','ワンピースカード ブースター BOX',12000,null);
  await mk(5,'ポケモンカード スターター BOX','ポケモンカード スターター BOX',1800,null);
  const r1=await W.jobSubAuto(env,{ dry:true });
  const o1=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.ok'`).first()).v);
  console.log('   '+JSON.stringify({ ok:r1.ok_n, jans:o1.jans.length, mw:o1.mw.length, big_if_n:r1.big_if_n, rows:(r1.big_if_rows||[]).map((x)=>[x.genre,x.gross,x.big_ship,x.after]) }));
  ok(o1.jans.length===r1.ok_n&&o1.jans.indexOf(j1)>=0&&o1.jans.indexOf(j2)>=0&&o1.mw.length===1&&o1.mw[0]===j1,'★★★通った品の JAN を控える（MW の日本語の名前で確かめた品も分ける）');
  ok(!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.ok.prev'`).first()),'★1回目は前の回の控えなし');
  const rows=r1.big_if_rows||[];
  ok(r1.big_if_n===2&&rows.length===2&&rows[0].gross>=rows[1].gross,'★★★⚙が切でも、入にしたら通る品を粗利の大きい順に返す（送料を引くと足りない品は入れない）');
  ok(rows.every((x)=>x.name&&x.jan&&x.genre&&x.big_ship>0&&x.after===x.gross-x.big_ship),'★★商品名・JAN・ジャンル・80サイズの送料・送料を引いた粗利');
  /* 8.158 売れ行き（3か月の販売数の目安）の段ごと・画面の列。 */
  const wd=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.why'`).first()).v);
  const qs=(m)=>Object.values(m||{}).reduce((a,b)=>a+b,0);
  console.log('   '+JSON.stringify({ q3:wd.no_dim.big_if_q3, src:wd.no_dim.big_if_src, ok_q3:wd.ok_q3 }));
  ok(qs(wd.no_dim.big_if_q3)===2&&qs(wd.no_dim.big_if_src)===2&&qs(wd.ok_q3)===r1.ok_n,'★★★8.158 入にしたら通る品の売れ行きを段ごとに数える（くらべる用に通った品も）');
  ok(rows.every((x)=>'q3' in x&&'sell_src' in x&&'rank' in x),'★★8.158 画面の行に売れ行き（3か月の販売数の目安・出どころ）と順位');
  ok(W.subQ3Bin(0,'amz')==='none'&&W.subQ3Bin(5,'')==='none'&&W.subQ3Bin(2,'amz')==='q1'&&W.subQ3Bin(3,'mw')==='q3'&&W.subQ3Bin(10,'amz')==='q10'&&W.subQ3Bin(30,'amz')==='q30','★★8.158 段（分からない・1〜2・3〜9・10〜29・30以上）');
  const dt=DIAG.autoWhyDetailText(JSON.stringify(wd)).join('\n');
  ok(/入にしたら通る品の売れ行き（3か月の販売数の目安）：分からない \d+／1〜2 \d+／3〜9 \d+／10〜29 \d+／30以上 \d+/.test(dt)&&/いま通った品の売れ行き：/.test(dt)&&!/ポケモン|ワンピース/.test(dt),'★★8.158 診断の文（商品名を出さない）');
  /* 8.159 出どころと「分からない」のわけ。 */
  ok(qs(wd.no_dim.big_if_kind)===2&&qs(wd.ok_kind)===r1.ok_n&&rows.every((x)=>'sell_kind' in x&&'mw_speed' in x&&'mw_days' in x&&'amz_est' in x),'★★★8.159 出どころとわけを数える・画面の行に MW の1日の減り・記録の日数・順位からの推定');
  ok(W.subSellKind({ src:'mw', amz_est:12 })==='mw_amz'&&W.subSellKind({ src:'mw', amz_est:0 })==='mw_only'&&W.subSellKind({ src:'amz' })==='amz'
     &&W.subSellKind({ src:'', rank:1351107 })==='rank_out'&&W.subSellKind({ src:'', rank:0, mw_days:30 })==='mw_flat'
     &&W.subSellKind({ src:'', rank:0, mw_days:3 })==='mw_new'&&W.subSellKind({})==='none','★★★8.159 分け方（MW の減り・順位から・順位が表より下・MW が7日以上減っていない・記録が7日未満・何もない）');
  const dt2=DIAG.autoWhyDetailText(JSON.stringify(Object.assign({},wd,{ no_dim:Object.assign({},wd.no_dim,{ big_if_kind:{ mw_only:22, rank_out:1, mw_flat:20, none:4 } }) }))).join('\n');
  ok(/MW の在庫の減りだけ（Amazon の順位からは出せない） 22/.test(dt2)&&/分からない：Amazon の順位が表より下（0個に近い） 1/.test(dt2)&&/MW の在庫が7日以上減っていない（0個に近い） 20/.test(dt2)&&/Amazon の3か月の販売数ではない/.test(dt2),'★★8.159 診断の文（出どころとわけ・MW の数字の意味）');
  await W.jobSubAuto(env,{ dry:true });
  const pv=await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.auto.ok.prev'`).first();
  ok(pv&&JSON.parse(pv.v).at===o1.at,'★★2回目は前の回の控えを prev に移す');
}

console.log('=== ② 診断：増え方（数だけ）===');
{
  ok(DIAG.sinceOk('2026-12-03T03:42:26Z')==='2026-12-03T03:42:26Z'&&DIAG.sinceOk('2026-12-03T03:42:26.791Z')!==''&&DIAG.sinceOk("2026'; DROP")===''&&DIAG.sinceOk('')==='','★★★基準の時刻は形を確かめてから使う');
  ok(DIAG.autoOkSql(['4900000000001',"1' OR '1"])===DIAG.autoOkSql(['4900000000001'])&&/IN \('4900000000001'\)/.test(DIAG.autoOkSql(['4900000000001'])),'★★JAN の形でないものは SQL に入れない');
  const cur={ at:'2026-12-03T06:00:00Z', dry:true, jans:['4900000000001','4900000000002','4900000000003','4900000000004','4900000000005','4900000000006'], mw:['4900000000001'] };
  const prev={ at:'2026-12-03T05:00:00Z', jans:['4900000000005','4900000000006','4900000000009'] };
  const rows=[{ jan:'4900000000002', created_at:'2026-12-03T04:00:00Z' },{ jan:'4900000000003', created_at:'2026-11-01', back_at:'2026-12-03T04:30:00Z' },
    { jan:'4900000000004', created_at:'2026-11-01', fee_at:'2026-12-03T04:10:00Z' },{ jan:'4900000000005', created_at:'2026-11-01', dim_at:'2026-12-03T04:10:00Z' },
    { jan:'4900000000006', created_at:'2026-11-01', price_at:'2026-12-01T00:00:00Z' }];
  const g=DIAG.autoOkGrow(cur,prev,rows,'2026-12-03T03:42:26Z');
  console.log('   '+JSON.stringify(g));
  ok(g.all.name_mw===1&&g.all.cand===2&&g.all.px===1&&g.all.dim===1&&g.all.other===1,'★★★基準の時刻のあとに起きたことで分ける（名前・候補が増えた（載った・戻った）・値段や手数料・採寸・そのほか）');
  ok(g.added.n===4&&g.added.name_mw===1&&g.added.cand===2&&g.added.px===1&&g.lost===1,'★★★前の回との差（増えた・減った）');
  const g2=DIAG.autoOkGrow(cur,prev,rows,'');
  ok(g2.base==='2026-12-03T05:00:00Z','★★基準の時刻が空なら前の回の時刻');
  const txt=DIAG.autoOkGrowText(g).join('\n');
  console.log(txt.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/通った 6件/.test(txt)&&/増えた 4件/.test(txt)&&/減った 1件/.test(txt)&&!/490000000000/.test(txt),'★★★診断の文（JAN を出さない）');
  ok(/まだ控えがありません/.test(DIAG.autoOkGrowText(null).join(''))&&/前の回の控えはまだありません/.test(DIAG.autoOkGrowText(DIAG.autoOkGrow(cur,null,rows,'2026-12-03T03:42:26Z')).join('')),'★控えが無いとき');
  const wf=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/auto_since:\n\s+description:/.test(wf)&&/AUTO_SINCE: \$\{\{ inputs\.auto_since \}\}/.test(wf),'★★Actions の入力（基準の時刻）を env で渡す（run の中に直接書かない）');
  /* 8.241 数えるのは workflow_dispatch の inputs の中だけ（jobs の defaults: の下の run: は入力ではない）。GitHub の上限は 25 個。 */
  const inBlk=((/^    inputs:\n([\s\S]*?)(?=\n\S|\n  ?\S)/m.exec(wf))||[])[1]||'';
  const nIn=(inBlk.match(/^      [a-z_]+:$/gm)||[]).length;
  ok(nIn>=20&&nIn<=25,'★Actions の入力は 25 個まで（いま '+nIn+' 個）');
}

console.log('=== ③ 画面：入にしたら通る品の表 ===');
{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/H\.push\(subAxBigHtml\(d\)\);/.test(html)&&/function subAxBigHtml\(d\)/.test(html),'★★試しの結果に表を出す');
  ok(/送料を引いた粗利/.test(html)&&/80サイズの送料/.test(html),'★列（粗利・80サイズの送料・送料を引いた粗利）');
}
await T.done();
