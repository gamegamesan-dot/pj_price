/* Worker＋診断：JAN を1つ渡すと、配信の判定の結果を全部出す（8.175・カジの依頼・読むだけ）

   ・d1-diag --jan-why <JAN> が sync_state の sub.why.kick に JAN を置く → pj-sync の15分ごとの回（jobSubWhyKick）が1回だけ拾う
   ・自動配信と同じ計算：候補の条件（どれで外れたか）→ subAutoRow → gate（subauto.js）→ whyNot（subplan.js）→ プランごとの fits・カードの有無
   ・値：amz・buy_qty・ship_sure・fit・gross・net・price ほか
   ・配信・⚙・Shopify・Discord は触らない（D1 の控え1行だけ）。控えとログに商品名・卸値・原価・備考は出さない。JAN は下4桁 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker＋診断：JAN の配信の判定（8.175）');
const ok=T.ok;
const { T:W }=await loadWorker('janwhy');
let calls=[];
globalThis.fetch=async(u,i)=>{ calls.push({ url:String(u), method:String((i||{}).method||'GET') }); return new Response('{}',{ status:200 }); };

const at=new Date().toISOString();
const env=makeEnv({});
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at, settings:{ subAllOn:true, subChAll:'900', subNetOn:false, subPickNoAmz:true } }),at).run();
const J1='4571442048159', J2='4902371600002', J3='4902371600003';
const mw=async(j,name,stock,ship,note,whole)=>env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note)
  VALUES (?1,'い',0,'PS5',?2,?3,?6,'h',?4,?4,1,'新品',?5,'即日',?7)`).bind(j,name,stock,at,ship,whole,note).run();
await mw(J1,'ひみつのゲーム 数量限定版 PS5',130,0,'',3300);
await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total,amz) VALUES (?1,'B0WHYJAN01','ひみつのゲーム 数量限定版 PS5',3500,?2,?2,700,1)`).bind(J1,at).run();
await mw(J2,'在庫が少ない品',0,0,'',500);
await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total) VALUES (?1,'B0WHYJAN02','在庫が少ない品',3000,?2,?2,600)`).bind(J2,at).run();
await mw(J3,'ASIN なし',20,30,'',500);

console.log('=== ① 印 → 15分ごとの回が1回だけ拾う ===');
{
  const sql=DIAG.janWhyKickSql('4571442048159',at);
  ok(/'sub\.why\.kick','4571442048159'/.test(sql)&&DIAG.janWhyOf('45714420481')==='','印の SQL（JAN は8桁か13桁だけ）');
  await env.DB.prepare(sql).run();
  calls=[];
  const r=await W.jobSubWhyKick(env);
  const k=await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.why.kick'`).first();
  const l=await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.why.last'`).first();
  ok(r.ok&&!k&&l,'★印を1回だけ拾って sub.why.last に控える');
  ok(calls.length===0,'★★読むだけ（Shopify・Discord・Amazon に何も送らない）');
  const o=JSON.parse(l.v);
  console.log('   '+JSON.stringify({ cand:o.cand, gate:o.gate, why_not:o.why_not, v:o.v, plans:o.plans }));
  ok(o.jan4==='8159'&&!l.v.includes(J1),'JAN は下4桁だけ');
  ok(!/ひみつ|3300|wholesale|cost/.test(l.v),'★★★商品名・卸値・原価は控えない');
  ok(o.cand===true&&Array.isArray(o.gate)&&typeof o.why_not==='string','自動配信の候補に入っていれば gate と whyNot を出す');
  ok(o.v.amz===true&&o.gate.indexOf('loss')>=0&&o.why_not!=='','止まった理由（gate の記号と whyNot の文）が出る');
  ok(['amz','buy_qty','ship_sure','fit','gross','net','price'].every((x)=>x in o.v),'値：amz・buy_qty・ship_sure・fit・gross・net・price');
  ok(Array.isArray(o.plans)&&o.plans.length>=1&&o.plans.every((p)=>'fits' in p&&'posted' in p),'プランごと（向きか・カードが出ているか）');
  const again=await W.jobSubWhyKick(env);
  ok(again.skip==='no_kick','印が無ければ何もしない');
  const txt=DIAG.subWhyText(l.v).join('\n');
  console.log(txt.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/JAN …8159/.test(txt)&&/① 候補の条件/.test(txt)&&/② 配信前のチェック/.test(txt)&&/③ 振り分けの決まり/.test(txt)&&/④ 値：amz（Amazon 本体あり）はい/.test(txt)&&/⑥ プランごと/.test(txt),'★診断の文（①〜⑥）');
  ok(!/ひみつ|4571442048159|3,300/.test(txt),'★★★ログに商品名・JAN の全体・卸値を出さない');
}

console.log('=== ② 候補に入らない品（どの条件で外れたか）===');
{
  for(const j of [J2,J3]){
    await env.DB.prepare(DIAG.janWhyKickSql(j,at)).run();
    await W.jobSubWhyKick(env);
  }
  const o3=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='sub.why.last'`).first()).v);
  console.log('   '+JSON.stringify(o3));
  ok(o3.cand===false&&o3.cand_fail.some((x)=>/出荷日数/.test(x))&&o3.cand_fail.some((x)=>/ASIN/.test(x)),'外れた条件（出荷日数・ASIN が引けていない）');
  const t3=DIAG.subWhyText(JSON.stringify(o3)).join('\n');
  ok(/入っていない/.test(t3)&&!/②/.test(t3),'候補に入っていなければ、そこで止める');
  /* 同じ JAN に仕入れ元の行が2つ（古い行は欠品・印なし）。選んだ行で見る。 */
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note,gone_at)
    VALUES (?1,'ろ',0,'PS5','x',66,999,'h',?2,?2,0,'新品',0,'即日','',?2)`).bind(J1,at).run();
  const om=await W.subWhyOf(env,J1);
  ok(om.cand===true&&om.cand_fail.length===0&&om.mw_rows.length===2&&om.mw_rows[0].pick===1&&om.mw_rows[0].stock===130,'★★仕入れ元の行が複数あっても、選んだ行（pick=1）で条件を見る');
  const tm=DIAG.subWhyText(JSON.stringify(om)).join('\n');
  ok(/MW の行（仕入れ元ごと・名前は出さない）2行：1\)選んだ行・在庫表にある・在庫 130/.test(tm)&&/2\)選んでいない・欠品/.test(tm)&&!/ろ/.test(tm),'仕入れ元ごとの行は数と状態だけ（名前は出さない）');
  ok(/Amazon（mw_amz）：行あり・ASIN あり/.test(tm),'Amazon の行と ASIN の有無');
  const o4=await W.subWhyOf(env,J3);
  ok(/行が無い/.test(DIAG.subWhyText(JSON.stringify(o4)).join('')),'Amazon の行が無いときは「まだ引いていない」');
  const o2=await W.subWhyOf(env,J2);
  ok(o2.cand===false&&o2.cand_fail.some((x)=>/在庫が⚙の下限/.test(x)),'MW の在庫が下限より少ない');
  const o0=await W.subWhyOf(env,'4900000000000');
  ok(o0.mw===false&&o0.cand===false,'MW に無い JAN');
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.why.kick','12x',?1) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(at).run();
  const b=await W.jobSubWhyKick(env);
  ok(b.error==='bad_jan','JAN の形が違えば見ない');
}
await T.done();
