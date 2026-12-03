/* 決まり＋診断：自動配信の候補が少ない件（8.148・カジの依頼）

   ① 診断（d1-diag --auto-why・読むだけ・数だけ）：MW の候補をジャンルごとに、
      ASIN なし／値段（取れている・手数料がまだ・まだ取っていない・新品の出品なし・赤で対象外・3日より古い）／
      採寸（3辺・手で選んだ・ゲームの薄物・容積だけ・重さだけ・何も無い・商品名の言葉で目安が出せる）で数える
   ② 選ぶ順：全件のチャンネル1本で新しく出す品は、⚙のジャンルの最低件数（既定 ゲーム8・フィギュア4・グッズ0）を先に取る */
import { harness } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
import SUBPLAN from '../shared/subplan.js';
import fs from 'node:fs';
const T=harness('決まり＋診断：自動配信の候補が少ない件（8.148）');
const ok=T.ok;

console.log('=== ① 診断 ===');
{
  const now='2026-12-03T00:00:00.000Z', old='2026-11-25T00:00:00.000Z', fresh='2026-12-02T00:00:00.000Z';
  const R=(x)=>Object.assign({ jan:'4900000000000', kishu:'NS', name:'ゲーム', ptype:'', asin:'B0X', err:'', price:3000, price_at:fresh, new_n:3,
    fee_total:500, size_long:19, size_wid:13.5, size_hei:1.5, size_cm3:0, size_g:120, rst:'', ship_way:'' },x);
  const rows=[
    R({}),                                                    // ゲーム：値段あり・3辺
    R({ asin:'', price:null }),                               // ゲーム：ASIN なし
    R({ asin:'', err:'JAN重複（候補2件）', price:null }),      // ゲーム：JAN 重複
    R({ kishu:'figure', name:'フィギュア', price:null, price_at:null, size_long:0, size_wid:0, size_hei:0, size_cm3:3000 }), // まだ取っていない・容積だけ
    R({ kishu:'figure', name:'フィギュア', price:null, rst:'blocked', size_long:0, size_wid:0, size_hei:0, size_g:300 }), // 赤・重さだけ
    R({ kishu:'b2cchara_goods', name:'アクリルスタンド', price:null, new_n:0, err:'Amazon に新品の出品がありません', size_long:0, size_wid:0, size_hei:0, size_g:0 }), // 新品なし・何も無い（言葉で目安あり）
    R({ kishu:'b2cchara_goods', name:'缶バッジ', price:2000, fee_total:null }),   // 手数料がまだ
    R({ kishu:'b2cchara_goods', name:'ぬいぐるみ', price:null, price_at:old, err:'x' }), // 3日より古い
    R({ kishu:'NS', name:'ゲーム', size_long:0, size_wid:0, size_hei:0 }),        // ゲームの薄物
  ];
  const x=DIAG.autoWhy(rows,{},now);
  const g=x.by.game, f=x.by.figure, s=x.by.goods;
  console.log('   '+JSON.stringify(x.by));
  ok(x.n===9&&g.all===4&&f.all===2&&s.all===3,'★★ジャンルごとに数える（8.139 の案と同じ見方）');
  ok(g.no_asin===1&&g.asin_dup===1&&g.has_asin===2,'★★★ASIN なし・JAN 重複で人が選ぶまで');
  ok(g.px_ok===2&&f.px_never===1&&f.px_red===1&&s.px_none===1&&s.fee_miss===1&&s.px_old===1,'★★★値段の取れない理由（まだ・赤で対象外・新品なし・手数料がまだ・3日より古い）');
  ok(g.dim3===1&&g.dim_thin===1&&f.dim_cm3===1&&f.dim_g===1,'★★★採寸の内訳（3辺・薄物・容積だけ・重さだけ）');
  /* 8.153 採寸が無い「アクリルスタンド」（小さなグッズ）は送料の目安で出すので、目安の件数に入る。 */
  ok(s.dim_guess_used===1&&s.dim_none===0,'★★★8.153 送料の目安で出す品を数える（何も無い、には入れない）');
  const txt=DIAG.autoWhyText(x,[{ n:24, done:1400, priced:1200, none:200, calls_prc:70, left_max:3000 }]).join('\n');
  console.log(txt.split('\n').map((l)=>'   '+l).join('\n'));
  ok(/ゲーム 4件/.test(txt)&&/赤（出品できない）で対象外 1/.test(txt)&&/直近24時間の Amazon の取り込み：24回/.test(txt),'★★文（ジャンル・理由・直近24時間の取り込み）');
  ok(!/490000000000/.test(txt)&&!/アクリル|缶バッジ|ぬいぐるみ/.test(txt),'★★★ログに JAN・商品名を出さない（数だけ）');
  ok(/mw_amz_runs/.test(DIAG.Q_AUTO_RUNS)&&/pick = 1/.test(DIAG.Q_AUTO_ROWS),'★診断の SQL（選んだ仕入れ元・直近24時間）');
  const wf=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/d1-diag\.mjs [^\n]*--auto-why/.test(wf),'★Actions の診断（読むだけ）で出す');
}

console.log('=== ①b 診断の読み方（v401：数千行でも切れない）===');
{
  const all=[]; for(let i=0;i<3200;i++)all.push({ jan:String(4900000000000+i) });
  const sqls=[];
  const q=(sql)=>{ sqls.push(sql); const m=sql.match(/LIMIT (\d+) OFFSET (\d+)/); const lim=+m[1], off=+m[2]; return { ok:true, rows:all.slice(off,off+lim), err:'' }; };
  const r=DIAG.autoRowsAll(q);
  ok(r.ok&&r.rows.length===3200&&sqls.length===3&&/ORDER BY s\.id ASC LIMIT 1500 OFFSET 3000/.test(sqls[2]),'★★★ページに分けて全部読む（1500行ずつ）');
  const bad=DIAG.autoRowsAll((sql)=>/OFFSET 1500/.test(sql)?{ ok:true, rows:[], err:'JSON を読めません' }:q(sql));
  ok(!bad.ok&&/JSON を読めません/.test(bad.err),'★★★途中で読めなければ「読めませんでした」と出す（0件に見せない）');
  const mig=fs.readFileSync(new URL('../proxy-sync/d1-migrate.mjs',import.meta.url),'utf8');
  ok(/maxBuffer: 64 \* 1024 \* 1024/.test(mig),'★★wrangler の出力を受け取る大きさを広げた（既定の 1MB で切れていた）');
}

console.log('=== ② 選ぶ順：ジャンルの最低件数 ===');
{
  const mk=(g,gross,sent)=>({ jan:g+gross, kishu:g==='game'?'NS':(g==='figure'?'figure':''), name:g==='goods'?'缶バッジ':'x',
    amz_price:gross+1000, fee_total:500, price:500, sent:!!sent });
  const list=()=>[mk('goods',900),mk('goods',800),mk('game',700),mk('goods',600),mk('figure',500),mk('game',400,true),mk('game',300),mk('figure',200)];
  const o0=SUBPLAN.pickOpt({});
  ok(JSON.stringify(o0.genreMin)==='{"game":8,"figure":4,"acce":0,"goods":0,"other":0}','★★★既定はゲーム 8・フィギュア 4・ほか 0（ゲームとフィギュアを優先・8.151 で周辺機器・その他も足した）');
  const a=SUBPLAN.sortPick(list(),'all',SUBPLAN.pickOpt({ subGenreMinGame:'2', subGenreMinFigure:'1' }));
  ok(a.map((x)=>x.jan).join()==='game700,game300,figure500,goods900,goods800,goods600,game400,figure200','★★★最低件数ぶんを先に（ゲーム→フィギュア・それぞれ粗利の大きい順）、残りは粗利の大きい順。出したカードは数えない');
  const b=SUBPLAN.sortPick(list(),'all',SUBPLAN.pickOpt({ subGenreMinGame:'0', subGenreMinFigure:'0', subGenreMinGoods:'0' }));
  ok(b.map((x)=>x.jan).join()==='goods900,goods800,game700,goods600,figure500,game400,game300,figure200','★★0 にすると今までどおり粗利の大きい順');
  const c=SUBPLAN.sortPick(list(),'all',o0);
  ok(c.slice(0,4).map((x)=>x.jan).join()==='game700,game300,figure500,figure200','★★既定でも、ゲーム・フィギュアが足りなければある分だけ先に');
  const d=SUBPLAN.sortPick(list(),'all_goods',o0);
  ok(d[0].jan==='goods900','★ジャンル別のチャンネルでは使わない（チャンネルごとに選ぶ）');
  /* 自動配信の案（draft）でも同じ並び（上位 n 件）。 */
  const rows=list().filter((x)=>!x.sent).map((x)=>Object.assign(x,{ qty:1, stock:5, grades:'', is_game:x.kishu==='NS', speed:1, fit:true }));
  const st={ subAllOn:true, subChAll:'1', subLimNAll:'3', subGenreMinGame:'1', subGenreMinFigure:'1', subAllGrossMin:'0' };
  const dr=SUBPLAN.draft(rows,SUBPLAN.list(st).filter((p)=>p.key==='all'),st,[],Date.now());
  const its=((dr.plans||dr)[0]||{}).items||[];
  ok(its.length===3&&its[0].jan==='game700'&&its[1].jan==='figure500','★★★自動配信の案（上位 n 件）でも、ゲーム・フィギュアが先に入る：'+its.map((x)=>x.jan).join());
}
await T.done();
