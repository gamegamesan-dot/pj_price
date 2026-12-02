/* 決まり＋Worker：会員向けの #欠品のお知らせ に欠品を自動で流す（8.147・カジの依頼）

   ・MW の取り込みで欠品を見つけたとき（mwImportNotify と同じ見方：mwNtGone・mwNtZero・3割の歯止めの回は流さない）
   ・会員向けに配信済み（いまカードが出ている）の品だけ。使わない（消した）チャンネルのカードは見ない
   ・1件1行「【欠品】商品名（JAN 末尾4桁）— 仕入れ先で品切れになりました。ご注文済みの方は…」
     注文者の名前・数量・注文番号は書かない。@everyone などは鳴らさない
   ・同じ JAN は1回。在庫が戻ったら控えを外し、⚙ subGoneBack が入なら「【再入荷】」を1行
   ・そのカードは売り切れの形に書き換える
   ・投稿先は⚙ subChGone（空なら既定の #欠品のお知らせ）。⚙ subGoneOn で止められる */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import SUBCARD from '../shared/subcard.js';
const T=harness('決まり＋Worker：#欠品のお知らせ（8.147）');
const ok=T.ok;
const { T:W }=await loadWorker('subgone');

console.log('=== ① 文（shared/subcard.js）===');
{
  const g=SUBCARD.goneText('テスト ゲーム Switch','4902370550290');
  ok(g==='【欠品】テスト ゲーム Switch（JAN 末尾0290）— 仕入れ先で品切れになりました。ご注文済みの方はキャンセル・返金とし、個別にご連絡します。','★★★1件1行の文（商品名・JAN 末尾4桁）');
  ok(!/4902370550290/.test(g)&&SUBCARD.backText('X','4902370550290')==='【再入荷】X（JAN 末尾0290）— 仕入れ先で在庫が戻りました。','★★JAN は末尾4桁だけ・再入荷の文');
  ok(SUBCARD.GONE_CH_DEF==='1569350940765454346','★既定の投稿先は #欠品のお知らせ');
  ok(W.subGoneOpt({}).on===true&&W.subGoneOpt({}).back===false&&W.subGoneOpt({ subChGone:'' }).ch==='1569350940765454346'
     &&W.subGoneOpt({ subGoneOn:false, subGoneBack:true, subChGone:'123' }).ch==='123'&&W.subGoneOpt({ subGoneOn:false }).on===false,'★★⚙（既定 入・再入荷は切・チャンネルは⚙で変えられる）');
}

const calls=[];
globalThis.fetch=async(u,i)=>{
  const m=String((i||{}).method||'GET'), url=String(u);
  calls.push({ m:m, url:url, body:(i&&i.body)?JSON.parse(String(i.body)):null });
  return new Response(JSON.stringify({ id:'9'+calls.length }),{ status:200 });
};
const env=makeEnv({ DISCORD_BOT_TOKEN:'x' });
const setCfg=async(x)=>{ const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
    ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:at, settings:Object.assign({
      subAllOn:true, subChAll:'5550001', subChLight:'1110002', subOnLight:true }, x||{}) }),at).run(); };
await setCfg();
const t0=new Date(Date.now()-3600000).toISOString(), at=new Date().toISOString();
const J1='4902370550911', J2='4902370550912', J3='4902370550913', J4='4902370550914';
for(const j of [J1,J2,J3,J4]){
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick,gone_at)
    VALUES (?1,'い',0,'NS',?2,9,'h',?3,?3,1,?4)`).bind(j,'MW名'+j.slice(-2),t0,j===J4?null:at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at) VALUES (?1,'B0X',?2,9000,?3)`).bind(j,'カードの名前'+j.slice(-2),t0).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at)
    VALUES (?1,1,3,3645,'light',?2,?2,?2,?2)`).bind(j,t0).run();
}
/* J1：全件に出ている／J2：配信していない／J3：消したチャンネル（#リスト-ライト）にだけ／J4：欠品していない */
await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,qty,sold,sold_out,at,created_at) VALUES (?1,'5550001','all','8001',3,0,0,?2,?2)`).bind(J1,t0).run();
await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,qty,sold,sold_out,at,created_at) VALUES (?1,'1110002','light','8003',3,0,0,?2,?2)`).bind(J3,t0).run();
await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,qty,sold,sold_out,at,created_at) VALUES (?1,'5550001','all','8004',3,0,0,?2,?2)`).bind(J4,t0).run();

const posts=()=>calls.filter((c)=>c.m==='POST');
console.log('=== ② 欠品を流す ===');
{
  calls.length=0;
  const r=await W.subGoneNotify(env,W.newRun('t'),at,{});
  const p=posts();
  console.log('   '+JSON.stringify({ r, p:p.map((c)=>c.url.replace(/^.*channels\//,'')+' '+c.body.content) }));
  ok(r.posted===1&&p.length===1&&/\/channels\/1569350940765454346\/messages$/.test(p[0].url),'★★★配信済みの品だけ、#欠品のお知らせ（既定）に流す');
  ok(p[0].body.content===SUBCARD.goneText('カードの名前11',J1),'★★★文は1件1行（カードと同じ商品名・JAN 末尾4桁）');
  ok(!/8001|3点|注文番号|#\d/.test(p[0].body.content)&&JSON.stringify(p[0].body.allowed_mentions)==='{"parse":[]}','★★注文者・数量・注文番号は書かない・メンションは鳴らさない');
  ok(!p.some((c)=>/0912|0913|0914/.test(c.body.content||'')),'★★配信していない品・消したチャンネルにだけ出ていた品・欠品していない品は流さない');
  const pa=calls.filter((c)=>c.m==='PATCH');
  ok(pa.length===1&&/\/channels\/5550001\/messages\/8001$/.test(pa[0].url)&&r.edited===1,'★★★そのカードを書き換える（売り切れの形）');
  const card=JSON.stringify(pa[0].body);
  ok(/売り切れ|完売|品切れ|受付終了/.test(card),'★★カードは売り切れと分かる形');
}
console.log('=== ③ 同じ JAN は1回 ===');
{
  calls.length=0;
  const r=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(r.posted===0&&posts().length===0,'★★★同じ JAN を何度も流さない');
}
console.log('=== ④ 歯止め・⚙ ===');
{
  await env.DB.prepare(`DELETE FROM mw_notify`).run();
  calls.length=0;
  const r=await W.subGoneNotify(env,W.newRun('t'),at,{ warn:'3割' });
  ok(r.posted===0&&posts().length===0,'★★3割の歯止めが効いた回は流さない（取り込みの知らせと同じ）');
  await setCfg({ subGoneOn:false });
  const r2=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(r2.why==='off'&&posts().length===0,'★★⚙で止められる');
  await setCfg({ subChGone:'7000001' });
  const r3=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(r3.posted===1&&/\/channels\/7000001\/messages$/.test(posts()[0].url),'★★投稿先は⚙で変えられる');
}
console.log('=== ⑤ 再入荷 ===');
{
  /* J1 の在庫が戻る（⚙ 再入荷は切）→ 控えを外すだけ。また欠品したら流す。 */
  await env.DB.prepare(`UPDATE mw_stock SET gone_at=NULL, stock=5 WHERE jan=?1`).bind(J1).run();
  calls.length=0;
  const r=await W.subGoneNotify(env,W.newRun('t'),at,{});
  const left=await env.DB.prepare(`SELECT COUNT(*) AS n FROM mw_notify WHERE kind='memgone'`).first();
  ok(r.back===1&&r.back_posted===0&&posts().length===0&&Number(left.n)===0,'★★在庫が戻ったら控えを外す（⚙ 切なら流さない）');
  await env.DB.prepare(`UPDATE mw_stock SET gone_at=?2, stock=9 WHERE jan=?1`).bind(J1,at).run();
  const r2=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(r2.posted===1,'★★また欠品したら流す');
  await setCfg({ subChGone:'7000001', subGoneBack:true });
  await env.DB.prepare(`UPDATE mw_stock SET gone_at=NULL, stock=5 WHERE jan=?1`).bind(J1).run();
  calls.length=0;
  const r3=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(r3.back_posted===1&&posts().length===1&&posts()[0].body.content===SUBCARD.backText('カードの名前11',J1),'★★★⚙ 入なら「【再入荷】」を1行流す');
  calls.length=0;
  const r4=await W.subGoneNotify(env,W.newRun('t'),at,{});
  ok(r4.back===0&&posts().length===0,'★再入荷も1回だけ');
}
console.log('=== ⑥ 取り込みのあとに動く ===');
{
  const fs=await import('node:fs');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  const a=src.indexOf('async function mwStockAfter'), b=src.indexOf('async function mwStockPut');
  const body=src.slice(a,b);
  ok(body.indexOf('mwImportNotify(env, run, at, res)')>=0&&body.indexOf('subGoneNotify(env, run, at, res)')>body.indexOf('mwImportNotify(env, run, at, res)'),'★★MW の取り込みのあと（取り込みの知らせのあと）に動く');
}
await T.done();
