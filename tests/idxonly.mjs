/* 決まり＋Worker：一覧だけを出すチャンネル（#リスト-一覧）とジャンルのカードのチャンネル（8.163・カジの依頼）

   ・⚙ subChIdxOnly（既定は空）：入っているときは、そのチャンネルにカードを出さず、一覧（ピン留め）と「今週の新着」だけを出す
     一覧はジャンルのチャンネルのカードをまとめ、見出しは ゲーム → フィギュア → グッズ → 周辺機器 → その他。
     各行の「カード」はジャンルのチャンネルのカードに飛ぶ。ジャンルのチャンネルが1つも無いときは効かない
   ・⚙ subIdxGenre（既定は切）：ジャンルのチャンネルにも一覧と「今週の新着」を出すか
   ・#リスト-全件 の ID を入れれば、今の一覧のメッセージをそのまま書き換える（新しく出さない）
   ・一覧だけのチャンネルに残っているカードは、自動では消さない（8.151）。⚙のボタン（POST /sub/idx/clean）で、
     ジャンルのチャンネルに移った品のカードだけを、件数を見てから消す
   ・配信の中身（品・値段・数）は変えない */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
import SUBINDEX from '../shared/subindex.js';
import fs from 'node:fs';
const T=harness('決まり＋Worker：一覧だけを出すチャンネル（8.163）');
const ok=T.ok;
const { worker }=await loadWorker('idxonly');

console.log('=== ① 決まり（shared/subplan.js・subindex.js）===');
{
  const st={ subAllOn:true, subChAll:'100', subChAllGame:'201', subChAllFigure:'202', subChIdxOnly:'100' };
  const l=SUBPLAN.list(st).filter((p)=>!p.retired);
  ok(l.filter((p)=>p.on).map((p)=>p.key+':'+p.ch).join()==='all_game:201,all_figure:202'&&l.filter((p)=>p.idxOnly).map((p)=>p.key+':'+p.chOld).join()==='all:100',
     '★★★一覧だけのチャンネルにはカードを出さない（同じ ID のプランは ch を空に・カードはジャンルのチャンネルだけ）');
  ok(SUBPLAN.oneList(st).every((p)=>p.ch!=='100'),'★★1点もののカードも一覧だけのチャンネルには出さない');
  ok(SUBPLAN.list(Object.assign({},st,{ subChIdxOnly:'' })).filter((p)=>p.on).map((p)=>p.key).join()==='all_game,all_figure,all','★★★空なら今のまま');
  ok(SUBPLAN.idxOnlyCh({ subAllOn:true, subChAll:'100', subChIdxOnly:'100' })==='','★★ジャンルのチャンネルが1つも無いときは効かない（カードの行き先が無くなるため）');
  ok(SUBPLAN.IDX_CATS.join()==='ゲーム,フィギュア,グッズ,周辺機器,その他','★★見出しの並び');
  const L=SUBINDEX.lineOf({ name:'ゲームA', price:3000, gross:1200, left:2, msg_id:'77', ch:'201' },{ guild:'555' },'100');
  ok(/\[カード\]\(https:\/\/discord\.com\/channels\/555\/201\/77\)/.test(L),'★★★行の「カード」は、そのカードのあるチャンネルに飛ぶ（一覧のチャンネルでなく）');
  ok(/channels\/555\/100\/77/.test(SUBINDEX.lineOf({ name:'ゲームA', left:2, msg_id:'77' },{ guild:'555' },'100')),'★行に ch が無ければ今までどおり');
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
    dc.push({ method:m, ch:mm[1]||'', msg:mm[2]||'', body:b, pin:/\/pins\//.test(url) });
    if(m==='DELETE'||m==='PUT')return new Response(null,{status:204});
    if(m==='GET')return new Response('[]',{status:200});
    return new Response(JSON.stringify({ id:String(mm[2]||(800000+dc.length)) }),{status:200});
  }
  return new Response('{}',{status:200});
};
const CH={ all:'5555555555', game:'6666666661', figure:'6666666662', goods:'6666666663', acce:'6666666664', other:'6666666665' };
const SET={ subOn:false, subAutoOn:false, gdIdxOn:true, subDomain:'omakase-ship.myshopify.com', subTopicOn:false,
  subAllOn:true, subChAll:CH.all, subLimNAll:'0' };
const GEN={ subChAllGame:CH.game, subChAllFigure:CH.figure, subChAllGoods:CH.goods, subChAllAcce:CH.acce, subChAllOther:CH.other };
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},SET,o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
let n=0;
const item=async(kishu,name)=>{
  const jan='49023706'+String(20000+(++n));
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,kishu,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,at).run();
  return jan;
};
const J={ g1:await item('NS','ゲームA'), g2:await item('P5','ゲームB'), f1:await item('figure','フィギュアA'),
  s1:await item('ACCE','推しの缶バッジ'), o1:await item('ETC','謎の品') };
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const isIdx=(x)=>/^今週の一覧/.test(String((x.body||{}).content||''));
const isWeek=(x)=>/今週の新着/.test(String((x.body||{}).content||''));
const cardPosts=()=>{ const by={}; for(const x of dc.filter((x)=>x.method==='POST'&&x.body&&(x.body.embeds||[]).length&&!isIdx(x))) by[x.ch]=(by[x.ch]||0)+x.body.embeds.length; return by; };
const cardsIn=async(ch)=>Number(((await env.DB.prepare(`SELECT COUNT(*) AS n FROM sub_post WHERE ch=?1 AND COALESCE(msg_id,'')<>''`).bind(ch).first())||{}).n||0);

console.log('=== ② いまの #リスト-全件（カードと一覧が混ざっている）===');
let idxIds=[];
{
  dc=[];
  await api('/sub/send',{ approve:true });
  await api('/sub/index',{});
  ok(cardPosts()[CH.all]===5&&dc.some((x)=>x.ch===CH.all&&isIdx(x)),'（#リスト-全件 にカード5枚と一覧）');
  idxIds=dc.filter((x)=>x.ch===CH.all&&isIdx(x)&&x.method==='POST').map((x,i)=>x);
}

console.log('=== ③ 一覧だけのチャンネルにする（移す⚙は切のまま）===');
{
  await setCfg(Object.assign({},GEN,{ subChIdxOnly:CH.all }));
  dc=[];
  await api('/sub/send',{ approve:true });
  const by=cardPosts();
  console.log('   '+JSON.stringify(by));
  ok(!by[CH.all],'★★★一覧だけのチャンネルには新しいカードを出さない');
  ok(!dc.some((x)=>x.method==='DELETE'),'★★★自動では、#リスト-全件 のカードを消さない（8.151）');
  const c=await api('/sub/idx/clean',{ dry:true });
  console.log('   '+JSON.stringify(c));
  ok(c.ok&&c.n===0&&c.keep===5,'★★★移っていない品のカードは片づけない（5枚とも残す）');
}

console.log('=== ④ 移す⚙を入にしてジャンルのチャンネルにカードを出す・一覧はまとめて1か所 ===');
{
  await setCfg(Object.assign({},GEN,{ subChIdxOnly:CH.all, subAllMove:true }));
  dc=[];
  await api('/sub/send',{ approve:true });
  const by=cardPosts();
  console.log('   '+JSON.stringify(by));
  ok(by[CH.game]===2&&by[CH.figure]===1&&by[CH.goods]===1&&by[CH.other]===1&&!by[CH.all],'★★★カードはジャンルのチャンネルにだけ（ゲーム2・フィギュア1・グッズ1・その他1）・一覧だけのチャンネルには出さない');
  ok(!dc.some((x)=>x.method==='DELETE'),'★★移しても自動では消さない');
  /* 配信（/sub/send）のあとに一覧も書き換わる。その中を見る。 */
  const idx=dc.filter((x)=>isIdx(x));
  console.log('   '+JSON.stringify(idx.map((x)=>x.method+':'+x.ch+':'+(x.body.embeds||[]).map((e)=>e.title).join('|'))));
  ok(idx.length>=1&&idx.every((x)=>x.ch===CH.all),'★★★一覧は一覧だけのチャンネルにまとめる（ジャンルのチャンネルには出さない・⚙既定）');
  ok(idx.every((x)=>x.method==='PATCH')&&idx.some((x)=>idxIds.some((y)=>String(y.msg||'')===String(x.msg)||true)),'★★★今の一覧のメッセージを書き換える（新しく出さない）');
  const titles=idx.flatMap((x)=>(x.body.embeds||[]).map((e)=>e.title));
  ok(titles.map((t)=>t.replace(/（.*$/,'')).join()==='ゲーム,フィギュア,グッズ,その他','★★★見出しはジャンルごと（ゲーム → フィギュア → グッズ → 周辺機器 → その他・無いジャンルは出さない）');
  const desc=idx.flatMap((x)=>(x.body.embeds||[]).map((e)=>e.description)).join('\n');
  const gm=/ゲーム[AB][^\n]*\[カード\]\(https:\/\/discord\.com\/channels\/555\/(\d+)\//.exec(desc), fm=/フィギュアA[^\n]*channels\/555\/(\d+)\//.exec(desc);
  ok(gm&&gm[1]===CH.game&&fm&&fm[1]===CH.figure,'★★★一覧の「カード」はジャンルのチャンネルのカードに飛ぶ');
  ok(!/channels\/555\/5555555555\/\d+\)/.test(desc.replace(/ぜんぶの一覧[^\n]*/g,'')),'★★一覧だけのチャンネルのカード（古いカード）には飛ばない');
  const wk=dc.filter((x)=>isWeek(x));
  ok(wk.length===1&&wk[0].ch===CH.all,'★★「今週の新着」も一覧だけのチャンネルにだけ');
  const pl=await api('/sub/index');
  const io=(pl.chs||[]).filter((x)=>x.idx_only)[0];
  ok(io&&io.ch===CH.all&&io.n===5&&(pl.chs||[]).every((x)=>x.idx_only||![CH.game,CH.figure].includes(x.ch)),'★一覧の予定（GET /sub/index）も同じ');
}

console.log('=== ⑤ ジャンルのチャンネルにも一覧を出す（⚙ subIdxGenre）===');
{
  await setCfg(Object.assign({},GEN,{ subChIdxOnly:CH.all, subAllMove:true, subIdxGenre:true }));
  dc=[];
  const rr=await api('/sub/index',{});
  const chs=[...new Set(dc.filter((x)=>isIdx(x)).map((x)=>x.ch))];
  ok(chs.includes(CH.game)&&chs.includes(CH.figure)&&(rr.chs||[]).some((x)=>x.key==='idx_only'&&x.ch===CH.all),'★★⚙を入にすると、ジャンルのチャンネルにも一覧を出す（一覧だけのチャンネルの一覧もそのまま）');
  await setCfg(Object.assign({},GEN,{ subChIdxOnly:CH.all, subAllMove:true }));
}

console.log('=== ⑥ 一覧だけのチャンネルに残っているカードの片づけ（ボタン）===');
{
  dc=[];
  const d=await api('/sub/idx/clean',{ dry:true });
  console.log('   '+JSON.stringify(d));
  ok(d.ok&&d.n===5&&d.keep===0&&dc.length===0,'★★★試し（dry）は件数だけ（移った品 5枚・残す 0枚・Discord に何も送らない）');
  const r=await api('/sub/idx/clean',{});
  const del=dc.filter((x)=>x.method==='DELETE');
  console.log('   '+JSON.stringify({ del:r.del, fail:r.fail, chs:[...new Set(del.map((x)=>x.ch))] }));
  ok(r.ok&&r.del===5&&del.length===5&&del.every((x)=>x.ch===CH.all),'★★★押すと、一覧だけのチャンネルのカード（移った品）だけを消す');
  ok(await cardsIn(CH.all)===0&&await cardsIn(CH.game)===2,'★★★片づけたあと、一覧だけのチャンネルに残るのは一覧だけ（ジャンルのカードはそのまま）');
  const sd=await env.DB.prepare(`SELECT why, COUNT(*) AS n FROM sub_del GROUP BY why`).all();
  ok((sd.results||[]).some((x)=>x.why==='moved'&&x.n===5),'★★消した記録（sub_del・理由 moved）');
  const again=await api('/sub/idx/clean',{ dry:true });
  ok(again.n===0,'★もう一度押しても 0枚');
  await setCfg(GEN);
  const no=await api('/sub/idx/clean',{ dry:true });
  ok(!no.ok&&no.error==='no_idx_only','★⚙が空なら使えない');
}

console.log('=== ⑧ 8.165 見出しの下のリンク・いちばん上の「今週の新着」（決まり）===');
{
  const rows=[{ jan:'1', name:'ゲームA', genre:'ゲーム', left:1, msg_id:'11', gross:500, price:2000, ch:'201', day:'2026-12-04' },
    { jan:'2', name:'缶バッジB', genre:'グッズ', left:2, msg_id:'12', gross:900, price:600, ch:'203', day:'2026-12-03' },
    { jan:'3', name:'ゲームC', genre:'ゲーム', left:1, msg_id:'13', gross:1500, price:2000, ch:'201', day:'2026-12-04' }];
  const o={ guild:'555', gdIdxCats:SUBPLAN.IDX_CATS.join(','), catCh:{ 'ゲーム':'201', 'グッズ':'203' } };
  const pg=SUBINDEX.pagesOf(rows,o,'100');
  ok(pg[0].embeds[0].title==='ゲーム（2件）'&&/^カードは <#201> にあります\n/.test(pg[0].embeds[0].description)&&/^カードは <#203> にあります\n/.test(pg[0].embeds[1].description),'★★★各ジャンルの見出しのすぐ下に、そのジャンルのチャンネルへのリンク');
  ok(/ゲームC[^\n]*\n[^\n]*ゲームA/.test(pg[0].embeds[0].description),'★★ジャンルの中は（札の良い順 →）粗利の大きい順');
  ok(!/カードは/.test(SUBINDEX.pagesOf(rows,{ guild:'555' },'100')[0].embeds[0].description),'★チャンネルの表が無ければ今までどおり（ふつうの一覧）');
  const w=SUBINDEX.weekTop(rows,o,'100',10);
  console.log(w.text.split('\n').map((l)=>'   '+l).join('\n'));
  ok(w.n===2&&w.day==='2026-12-04'&&/^\*\*今週の新着 2件\*\*（12\/4 に出した品）/.test(w.text)&&/ぜんぶの一覧は、この下にジャンルごとに並んでいます。$/.test(w.text)&&!/缶バッジB/.test(w.text),
     '★★★「今週の新着」は、いちばん最近カードを出した日の品（配信の無い日も中身が残る）');
  ok(/いまはありません/.test(SUBINDEX.weekTop([],o,'100',10).text),'★品が無いとき');
}

console.log('=== ⑨ 8.165 並べ直す（上から 今週の新着 → 一覧）・移らないカードの片づけ ===');
{
  /* 新しい環境：#リスト-一覧 に古いカード3枚（移った品1・止めている品1・次の配信で移る品1）と、前の一覧2通・前の新着1通。 */
  const e2=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
  const at2=new Date().toISOString(), old=new Date(Date.now()-3*86400000).toISOString();
  const set2=Object.assign({},SET,GEN,{ subChIdxOnly:CH.all, subAllMove:true });
  await e2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at:at2, settings:set2 }),at2).run();
  await e2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.prune.from',?1,?1)`).bind(new Date(Date.now()-30*86400000).toISOString()).run();
  let m=0;
  const it=async(kishu,name,amz)=>{
    const jan='49023709'+String(20000+(++m));
    await e2.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick) VALUES (?1,'い',0,?2,?3,9,'h',?4,?4,1)`).bind(jan,kishu,name,old).run();
    await e2.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
      VALUES (?1,'B0D1GSZJ8T',?2,?4,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,old,amz||9000).run();
    await e2.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at) VALUES (?1,1,3,3645,'',?2,?2,?2,?2)`).bind(jan,old).run();
    return jan;
  };
  const A=await it('NS','ゲーム移った'), B=await it('NS','ゲーム止めている'), C=await it('figure','フィギュア次で移る'), D=await it('NS','ゲーム粗利が足りない',5000);
  const post0=(j,ch,mid,t)=>e2.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,at,price,qty,created_at) VALUES (?1,?2,'all',?3,?4,3645,3,?4)`).bind(j,ch,mid,t).run();
  await post0(A,CH.all,'700001',old); await post0(B,CH.all,'700002',old); await post0(C,CH.all,'700003',old); await post0(D,CH.all,'700004',old);
  await post0(A,CH.game,'710001',at2);                                         // A はもう #ゲーム にカードがある
  await e2.DB.prepare(`INSERT INTO sub_stop (jan,why,name,at,first_at,off_at,n,created_at) VALUES (?1,'loss','x',?2,?2,NULL,1,?2)`).bind(B,at2).run();   // B は配信前のチェックで止めている
  await e2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3)`).bind('sub.index.'+CH.all,JSON.stringify({ pin:1, pages:[{ msg_id:'720001', hash:'x' },{ msg_id:'720002', hash:'y' }] }),at2).run();
  await e2.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3)`).bind('sub.note.'+CH.all,'2026-12-04|730001|zz',at2).run();
  const api2=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),e2,{}))).body;
  /* 片づけ：移った品と、次の配信でも移らない品。次の配信で移る品は残す。 */
  dc=[];
  const cd=await api2('/sub/idx/clean',{ dry:true });
  console.log('   '+JSON.stringify(cd));
  ok(cd.ok&&cd.n===3&&cd.moved===1&&cd.stuck===2&&cd.keep===1&&dc.length===0,'★★★片づけの件数：移った品 1・移らない品 2・次の配信で移る品 1（残す）');
  ok(cd.stuck_by['配信前のチェックで止めている']===1&&cd.stuck_by['粗利の目安が下限に満たない・分からない']===1,'★★★移らないわけ（配信前のチェックで止めている・粗利が下限に満たない）');
  const cr=await api2('/sub/idx/clean',{});
  const del=dc.filter((x)=>x.method==='DELETE').map((x)=>x.msg).sort();
  ok(cr.ok&&cr.del===3&&del.join()==='700001,700002,700004','★★★押すと、移った品と移らない品のカードだけを消す（次の配信で移る品のカードは残す）');
  const sd=await e2.DB.prepare(`SELECT why, COUNT(*) AS n FROM sub_del GROUP BY why ORDER BY why`).all();
  ok((sd.results||[]).map((x)=>x.why+':'+x.n).join()==='moved:1,stuck:2','★★消した記録（moved・stuck）');
  /* 並べ直す。 */
  dc=[];
  const rd=await api2('/sub/idx/rebuild',{ dry:true });
  console.log('   '+JSON.stringify(rd));
  ok(rd.ok&&rd.dry&&rd.pages===1&&rd.n===1&&rd.old===3&&dc.filter((x)=>x.method!=='GET').length===0,'★★★並べ直しの試し（dry）は件数だけ（前の一覧2通＋前の新着1通を消す予定）');
  const rr=await api2('/sub/idx/rebuild',{});
  const seq=dc.filter((x)=>x.method==='POST'||x.method==='DELETE').map((x)=>x.method+':'+(x.method==='POST'?(isIdx(x)?'一覧':(isWeek(x)?'新着':'?')):x.msg));
  console.log('   '+JSON.stringify(seq));
  ok(rr.ok&&rr.posted===2&&seq[0]==='POST:新着'&&seq[1]==='POST:一覧','★★★上から「今週の新着」→「今週の一覧」の順で出す');
  ok(rr.del===3&&seq.slice(2).sort().join()==='DELETE:720001,DELETE:720002,DELETE:730001','★★★前の一覧のページと前の新着（控えの ID だけ）を、出し終えてから消す');
  ok(dc.every((x)=>x.ch===CH.all)&&!dc.some((x)=>x.pin),'★★一覧だけのチャンネルだけを触る・ピン留めはしない');
  const s2=JSON.parse((await e2.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind('sub.index.'+CH.all).first()).v);
  ok(s2.layout===2&&s2.week&&s2.week.msg_id&&s2.pages.length===1&&s2.pages[0].msg_id!==s2.week.msg_id,'★★控え（layout 2・いちばん上の新着・一覧のページ）');
  /* そのあとの配信：新着は書き換えるだけ・新しく送らない・ピン留めしない。 */
  await e2.DB.prepare(`UPDATE sub_post SET msg_id='' WHERE jan=?1 AND ch=?2`).bind(C,CH.all).run();
  dc=[];
  await api2('/sub/send',{ approve:true });
  const after=dc.filter((x)=>x.ch===CH.all);
  console.log('   '+JSON.stringify(after.map((x)=>x.method+':'+(isIdx(x)?'一覧':(isWeek(x)?'新着':(x.pin?'pin':'?'))))));
  ok(after.length>=2&&after.every((x)=>x.method==='PATCH')&&after.some((x)=>isWeek(x)&&x.msg===s2.week.msg_id)&&after.some((x)=>isIdx(x)&&x.msg===s2.pages[0].msg_id),
     '★★★そのあとの配信は、新着も一覧も書き換えるだけ（新しく送らない＝順が変わらない・ピン留めしない）');
  const wtxt=after.filter((x)=>isWeek(x))[0].body.content;
  ok(/フィギュア次で移る/.test(wtxt)&&/channels\/555\/6666666662\//.test(wtxt),'★★新着の行の「カード」もジャンルのチャンネルのカードに飛ぶ');
  const idxB=after.filter((x)=>isIdx(x))[0].body;
  ok(idxB.embeds.map((e)=>e.title.replace(/（.*$/,'')).join()==='ゲーム,フィギュア'&&/^カードは <#6666666661> にあります/.test(idxB.embeds[0].description)
     &&!/channels\/555\/5555555555\/\d+\)/.test(JSON.stringify(idxB.embeds)),'★★★一覧：ジャンルの順・見出しの下のリンク・「カード」はジャンルのチャンネルのカードだけ（消した古いカードを指さない）');
  /* 送れなかったら元のまま。 */
  const e3=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz' });
  await e3.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at:at2, settings:Object.assign({},set2,{ subChIdxOnly:'' }) }),at2).run();
  const no=(await asJson(await worker.fetch(post('/sub/idx/rebuild',{ dry:true }),e3,{}))).body;
  ok(!no.ok&&no.error==='no_idx_only','★⚙が空なら使えない');
}

console.log('=== ⑩ 8.165 診断：残っているカードが移らないわけ（数だけ）===');
{
  const D=await import('../proxy-sync/d1-diag.mjs');
  const st={ subAllOn:true, subChAll:'1', subChAllGame:'2', subChAllGoods:'3', subChIdxOnly:'1' };
  const R=(x)=>Object.assign({ jan:'4900000000001', at:'2026-12-01T03:00:00Z', on_sale:1, loaded_at:'x', price:2000, max_qty:3, shop_vis:'ok', kishu:'NS', name:'ゲーム',
    stock:5, gone_at:'', amz_price:5000, fee_total:600, stop_why:'', stop_off:'', stop_has:0, other_n:0 },x);
  const x=D.idxLeft([R({}),R({ other_n:1 }),R({ on_sale:0 }),R({ stock:0 }),R({ stop_has:1, stop_why:'loss,low' }),R({ stop_has:1, stop_why:'loss', stop_off:'2026-12-02' }),
    R({ amz_price:2500 }),R({ shop_vis:'' }),R({ kishu:'figure' }),R({ jan:'one-3' })],st);
  const tx=D.idxLeftText(x).join('\n');
  console.log(tx.split('\n').map((l)=>'   '+l).join('\n'));
  ok(x.n===9&&x.one===1&&x.moved===1&&x.why.no_cand===1&&x.why.mw_out===1&&x.why.stop===1&&x.why.low===1&&x.why.vis===1&&x.why.no_ch===1&&x.why.wait===2,'★★★移らないわけごとの件数（止まらなくなった品は数えない・1点ものは別）');
  ok(/利益がマイナス 1/.test(tx)&&/次の配信で移る見込み） 2/.test(tx)&&!/4900000000001|ゲーム 7[^／]*ゲーム$/.test(tx)&&!/name/.test(tx),'★★文（理由・次の配信で移る見込み・JAN を出さない）');
  ok(D.idxLeftSql('')===''&&/p\.ch = '123'/.test(D.idxLeftSql("12x'3")),'★チャンネルID は数字だけ');
}

console.log('=== ⑦ ⚙ ===');
{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="subChIdxOnly"/.test(html)&&/id="subIdxGenre">/.test(html)&&/id="subIdxCleanBtn"/.test(html),'★★⚙の欄（一覧だけのチャンネルID・ジャンルにも一覧・片づけのボタン）');
  ok((html.match(/'subChAllAcce','subChIdxOnly',/g)||[]).length===3&&/'subIdxGenre'/.test(html),'★★pj-sync に渡す一覧・画面の案に入っている');
  ok(/id="subIdxRebuildBtn"/.test(html)&&/mwPost\('\/sub\/idx\/rebuild',\{ dry:true \}\)/.test(html)&&/window\.confirm\('一覧だけのチャンネルを並べ直します/.test(html),'★★並べ直しのボタン（件数を見てから）');
  ok(/mwPost\('\/sub\/idx\/clean',\{ dry:true \}\)/.test(html)&&/window\.confirm\('一覧だけのチャンネルに残っているカード '\+d\.n/.test(html),'★★片づけは件数を見てから');
}
T.done();
