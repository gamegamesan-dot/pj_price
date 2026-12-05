/* 決まり＋Worker＋画面：いま出ている品の上限を、いまの⚙で計算し直す（8.167・カジの依頼）

   ⚙（MW在庫の何%・想定購入数・MW が先に売る日数）を変えても、もう出している品（on_sale=1）は
   控えた上限（max_qty）のまま。⚙のボタン（POST /sub/qty/redo）で、いまの⚙の式で出し直す。
   ・増える方向だけ（減る品はそのまま）
   ・8.168 数を手で直した行（mw_sub.qty_hand=1）だけは変えない。「会員に出す」の印を付けただけの行（auto_at が空）も、
     画面から保存した行（by_role が auto でない）も、⚙の計算に従う（v419 は両方を外していた）
   ・MW で在庫が切れている行は変えない
   ・Shopify の在庫（新しい上限 − 取り込んだ注文の点数）→ 控え → カードの「残り」（PATCH・通知なし）
   ・Shopify に入らなかった品は何も変えない
   ・dry は数えるだけ（何も書かない・呼ばない） */
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
import fs from 'node:fs';
const T=harness('決まり＋Worker＋画面：いま出ている品の上限を、いまの⚙で計算し直す（8.167）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('qtyredo');
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

console.log('=== ① 決まり（shared/subplan.js の qtyRedo）===');
{
  const o30=SUBPLAN.pickOpt({});
  const o40=SUBPLAN.pickOpt({ subStockPct:40, subWantQty:20, subQtyDays:2 });
  ok(o30.stockPct===30&&o30.wantQty===5&&o40.stockPct===40&&o40.wantQty===20&&o40.qtyDays===2,'（⚙の読み方：既定 30%・5点／40%・20点・2日）');
  ok(SUBPLAN.qtyOf({ stock:50, speed:0 },null,o30)===5&&SUBPLAN.qtyOf({ stock:50, speed:0 },null,o40)===20,'（式：在庫50 → 30%・5点なら 5／40%・20点なら 20）');
  ok(SUBPLAN.qtyOf({ stock:30, speed:5 },null,o40)===8,'（式：在庫30・1日5点・2日ぶん引く → (30−10)×40% = 8）');
  const rows=[
    { jan:'A', max:5, sold:2, stock:50, speed:0 },                  // 5 → 20
    { jan:'B', max:5, sold:0, stock:30, speed:5 },                  // 5 → 8
    { jan:'C', max:5, sold:0, stock:12, speed:0 },                  // 4（減る）→ そのまま
    { jan:'D', max:4, sold:0, stock:10, speed:0 },                  // 4（同じ）
    { jan:'E', max:1, sold:0, stock:50, speed:0, hand:true },       // 手で決めた
    { jan:'F', max:5, sold:0, stock:0, speed:0 },                   // MW で在庫切れ
    { jan:'G', max:5, sold:0, stock:50, speed:0, out:true },        // Shopify を 0 にしてある
    { jan:'H', max:0, sold:0, stock:50, speed:0 },                  // 上限なし（数えない）
  ];
  const r=SUBPLAN.qtyRedo(rows,o40,99);
  console.log('   '+JSON.stringify(r));
  ok(r.all===7&&r.up_n===2&&r.add===18&&r.same===1&&r.down===1&&r.hand===1&&r.out===2,'★★★分け方：増える 2・同じ 1・減る 1・手で決めた 1・MW で在庫切れ 2');
  ok(r.up[0].jan==='A'&&r.up[0].now===5&&r.up[0].next===20&&r.up[0].left_now===3&&r.up[0].left_next===18,'★★★残りは「新しい上限 − 取り込んだ注文の点数」（5→20・注文2 → 残り 3→18）');
  ok(r.up[1].jan==='B'&&r.up[1].next===8,'★★MW が先に売るぶんを引く（売れる速さ × 日数）');
  ok(!r.up.some((x)=>x.next<=x.now),'★★★増える品だけを返す（減る・同じは入れない）');
  ok(SUBPLAN.qtyRedo([{ jan:'A', max:5, stock:1000, speed:0 }],SUBPLAN.pickOpt({ subStockPct:100, subWantQty:500 }),99).up[0].next===99,'★上限の上限（99点）で止める');
  ok(SUBPLAN.qtyRedo(rows,o30,99).up_n===0,'★★⚙が前のまま（30%・5点）なら、増える品は無い');
}

/* ---- 作り物の Discord と Shopify ---- */
let dc=[], inv=[], invFail={};
const J=(v,st)=>new Response(JSON.stringify(v),{status:st||200,headers:{'content-type':'application/json'}});
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/myshopify\.com\/admin\/oauth\/access_token/.test(url))
    return J({ access_token:'shpat-SECRET-TOKEN', expires_in:86399, scope:'x' });
  if(/myshopify\.com\/admin\/api\//.test(url)){
    const b=JSON.parse(String(o.body||'{}'));
    const name=(/(?:query|mutation)\s+(\w+)/.exec(b.query)||[])[1]||'';
    if(name==='pjReady')return J({ data:{ shop:{ name:'店' },
      locations:{ nodes:[{ id:'gid://shopify/Location/1', name:'本店' }] },
      publications:{ nodes:[{ id:'gid://shopify/Publication/9', supportsFuturePublishing:true, catalog:{ title:'オンラインストア' } }] } } });
    if(name==='pjInv'){
      const q=b.variables.input.quantities[0];
      if(invFail[q.inventoryItemId])return J({ data:{ inventorySetQuantities:{ userErrors:[{ code:'X', field:['a'], message:'だめでした' }] } } });
      inv.push({ iid:q.inventoryItemId, qty:q.quantity, name:b.variables.input.name });
      return J({ data:{ inventorySetQuantities:{ userErrors:[] } } });
    }
    return J({ data:{} });
  }
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  if(/discord\.com\/api/.test(url)){
    const cc=/\/channels\/(\d+)$/.exec(url);
    if(cc)return J({ id:cc[1], name:'ch', guild_id:'555' });
    const m=/\/channels\/(\d+)\/messages(?:\/(\d+))?/.exec(url)||[];
    let b=null; try{ b=o.body?JSON.parse(String(o.body)):null; }catch(e){ b=null; }
    dc.push({ method:String(o.method||'GET'), ch:m[1]||'', msg:m[2]||'', body:b });
    return J({ id:String(m[2]||(900000+dc.length)) });
  }
  return J({});
};
const CH='5555555555';
const env=makeEnv({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz',
  SHOPIFY_WEBHOOK_SECRET:'shpss-test', SHOPIFY_CLIENT_ID:'cid-123', SHOPIFY_CLIENT_SECRET:'csec-SECRET-456' });
const setCfg=async(o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
  ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(JSON.stringify({ at:new Date().toISOString(),
    settings:Object.assign({ subOn:false, subAutoOn:false, gdIdxOn:false, subTopicOn:false, subDomain:'omakase-ship.myshopify.com',
      subAllOn:true, subChAll:CH, subLimNAll:'0' },o||{}) }),new Date().toISOString()).run();
await setCfg();
const at=new Date().toISOString();
let n=0;
/* o … { stock, max, auto（自動で付けた印か）, role, gone, zero, sold, qhand（数を手で直した印） } */
const item=async(name,o)=>{
  const x=o||{}, jan='49023707'+String(30000+(++n));
  await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,row_hash,seen_at,created_at,pick,gone_at) VALUES (?1,'い',0,'NS',?2,?3,'h',?4,?4,1,?5)`)
    .bind(jan,name,x.stock===undefined?50:x.stock,at,x.gone?at:null).run();
  await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,fee_total,size_tier,size_g,size_long,size_wid,size_hei,rank,rank_cat,new_n,amz,checked_at,basis,price_at)
    VALUES (?1,'B0D1GSZJ8T',?2,9000,1200,'s',100,17,13,1.5,12000,'ゲーム',4,0,?3,'カート',?3)`).bind(jan,name,at).run();
  await env.DB.prepare(`INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,by_role,put_at,loaded_at,at,created_at,auto_at,shop_pid,shop_iid,shop_at,shop_zero_at,shop_vis,qty_hand)
    VALUES (?1,1,?2,3645,'',?3,?4,?4,?4,?4,?5,'gid://p',?6,?4,?7,'ok',?8)`)
    .bind(jan,x.max===undefined?5:x.max,x.role||'auto',at,x.auto===false?'':at,'gid://i/'+jan,x.zero?at:null,x.qhand?1:0).run();
  if(x.sold)await env.DB.prepare(`INSERT INTO sub_order (order_no,sku,jan,qty,price,at,src,created_at) VALUES (?1,?2,?3,?4,3645,?5,'t',?5)`)
    .bind('#'+(1000+n),'SUB-'+jan,jan,x.sold,at).run();
  return jan;
};
const Jn={ up1:await item('ゲームA',{ sold:2 }), up2:await item('ゲームB',{ stock:30 }),
  down:await item('ゲームC',{ stock:12 }), same:await item('ゲームD',{ stock:10, max:4 }),
  mark:await item('ゲームE',{ max:1, auto:false, role:'admin' }), edit:await item('ゲームF',{ max:1, role:'admin' }),
  qhand:await item('ゲームQ',{ max:1, auto:false, role:'admin', qhand:true }),
  gone:await item('ゲームG',{ gone:true }), zero:await item('ゲームH',{ zero:true }) };
const api=async(path,body)=>(await asJson(await worker.fetch(body?post(path,body):get(path),env,{}))).body;
const rowOf=async(j)=>await env.DB.prepare(`SELECT * FROM mw_sub WHERE jan=?1`).bind(j).first();
const postOf=async(j)=>await env.DB.prepare(`SELECT * FROM sub_post WHERE jan=?1 AND ch=?2`).bind(j,CH).first();
const leftIn=(x)=>{ const t=JSON.stringify((x.body||{}).embeds||[]); const m=/残り\s*\**(\d+)\**\s*点/.exec(t); return m?Number(m[1]):null; };

console.log('=== ② いまの⚙（30%・5点）でカードを出しておく ===');
{
  dc=[];
  await api('/sub/send',{ approve:true });
  const cards=dc.filter((x)=>x.method==='POST'&&x.ch===CH&&x.body&&(x.body.embeds||[]).length);
  ok(cards.length>=1&&!!(await postOf(Jn.up1))&&!!(await postOf(Jn.up2)),'（カードを出した）');
  const d=await api('/sub/qty/redo',{ dry:true });
  ok(d.ok&&d.opt.stockPct===30&&d.opt.wantQty===5&&!d.items.some((x)=>x.jan===Jn.up1||x.jan===Jn.up2),'★★⚙が前のまま（30%・5点）なら、式どおりの上限の品は増えない');
  ok(d.up_n===2&&d.items.every((x)=>(x.jan===Jn.mark||x.jan===Jn.edit)&&x.now===1&&x.next===5),'★★式より少ない上限の品（印だけ付けた 1点の行）は、前の⚙でも式の数まで増える（1→5）');
}

console.log('=== ③ ⚙を 40%・20点 にして、まず一覧（dry）===');
{
  await setCfg({ subStockPct:40, subWantQty:20, subQtyDays:2 });
  dc=[]; inv=[];
  const d=await api('/sub/qty/redo',{ dry:true });
  console.log('   '+JSON.stringify(Object.assign({},d,{ items:(d.items||[]).map((x)=>x.jan.slice(-4)+':'+x.now+'→'+x.next) })));
  ok(d.ok&&d.dry===true&&d.opt.stockPct===40&&d.opt.wantQty===20&&d.opt.qtyDays===2,'★★★pj-sync が読んでいる⚙の値を返す（40%・20点・2日）');
  ok(d.all===9&&d.up_n===4&&d.same===1&&d.down===1&&d.hand===1&&d.out===2,'★★★件数：増える 4・同じ 1・減る 1・数を手で直した 1・MW で在庫切れ 2');
  const mk=d.items.filter((x)=>x.jan===Jn.mark)[0], ed=d.items.filter((x)=>x.jan===Jn.edit)[0];
  ok(mk&&mk.now===1&&mk.next===20&&ed&&ed.now===1&&ed.next===20,'★★★8.168「会員に出す」の印を付けただけの行・画面から保存した行も、⚙の計算に従う（1→20）');
  ok(!d.items.some((x)=>x.jan===Jn.qhand)&&d.hand_mark===undefined,'★★★8.168 数を手で直した行（qty_hand=1）だけは一覧に入れない');
  const a=d.items.filter((x)=>x.jan===Jn.up1)[0], b=d.items.filter((x)=>x.jan===Jn.up2)[0];
  ok(a&&a.now===5&&a.next===20&&a.sold===2&&a.left_now===3&&a.left_next===18&&a.name==='ゲームA','★★★一覧：今の上限 → 新しい上限（5→20・注文2・残り 3→18）と商品名');
  ok(b&&b.now===5&&b.next===12,'★★在庫30 → 40% で 12');
  ok(!inv.length&&!dc.length,'★★★dry は Shopify も Discord も呼ばない');
  ok((await rowOf(Jn.up1)).max_qty===5,'★★★dry は何も書かない');
}

console.log('=== ④ OK を押す（書き換える）===');
{
  dc=[]; inv=[];
  const posts0=await env.DB.prepare(`SELECT COUNT(*) AS n FROM sub_post`).first();
  const r=await api('/sub/qty/redo',{});
  console.log('   '+JSON.stringify(Object.assign({},r,{ items:undefined }))+' inv='+JSON.stringify(inv.map((x)=>x.iid.slice(-4)+':'+x.qty)));
  ok(r.ok&&r.done===4&&r.fail===0&&r.left===0,'★★★4件の上限を増やした');
  ok((await rowOf(Jn.up1)).max_qty===20&&(await rowOf(Jn.up2)).max_qty===12,'★★★控えた上限（mw_sub.max_qty）が新しい数に');
  const i1=inv.filter((x)=>x.iid==='gid://i/'+Jn.up1)[0], i2=inv.filter((x)=>x.iid==='gid://i/'+Jn.up2)[0];
  ok(inv.length===4&&i1&&i1.qty===18&&i1.name==='available'&&i2&&i2.qty===12,'★★★Shopify の在庫は「新しい上限 − 取り込んだ注文の点数」（18・12）');
  const pt=dc.filter((x)=>x.method==='PATCH'&&x.ch===CH);
  const m1=String((await postOf(Jn.up1)).msg_id);
  const p1=pt.filter((x)=>x.msg===m1)[0];
  ok(pt.length===4&&!dc.some((x)=>x.method==='POST'||x.method==='DELETE'),'★★★カードは書き換えだけ（PATCH 4枚・新しく送らない＝通知は鳴らない・消さない）');
  ok(p1&&leftIn(p1)===18,'★★★カードの「残り」が新しい数に（残り 18点）');
  ok((await postOf(Jn.up1)).qty===20,'★★送ったカードの控えの数（sub_post.qty）も合わせる');
  ok((await env.DB.prepare(`SELECT COUNT(*) AS n FROM sub_post`).first()).n===posts0.n,'★★カードの控えは増えない');
  ok((await rowOf(Jn.down)).max_qty===5,'★★★減る品は変えない（5 のまま・式では 4）');
  ok((await rowOf(Jn.mark)).max_qty===20&&(await rowOf(Jn.edit)).max_qty===20,'★★★8.168 印を付けただけの行・画面から保存した行の上限も増える（1→20）');
  ok((await rowOf(Jn.mark)).auto_at===''&&(await rowOf(Jn.mark)).by_role==='admin','★★だれが印を付けたかの控え（auto_at・by_role）は変えない');
  ok((await rowOf(Jn.qhand)).max_qty===1&&!inv.some((x)=>x.iid==='gid://i/'+Jn.qhand),'★★★8.168 数を手で直した品は変えない（1 のまま・Shopify も呼ばない）');
  ok((await rowOf(Jn.gone)).max_qty===5&&(await rowOf(Jn.zero)).max_qty===5&&!inv.some((x)=>x.iid==='gid://i/'+Jn.zero),'★★★MW で在庫が切れている品は変えない（Shopify の 0 もそのまま）');
  const at0=(await rowOf(Jn.up1)).at;
  ok(at0===at,'★★並びの元（mw_sub.at）は動かさない（古い品の片づけの順が変わらないように）');
  const again=await api('/sub/qty/redo',{ dry:true });
  ok(again.up_n===0&&again.same===5,'★★★もう一度押しても、増える品は無い（二重に増えない）');
  const run=await env.DB.prepare(`SELECT notes FROM sync_runs WHERE kind='sub-qty-redo' ORDER BY id DESC LIMIT 1`).first().catch(()=>null);
  ok(!run||!/ゲームA|ゲームB/.test(String(run.notes||'')),'★★実行の記録に商品名を書かない');
}

console.log('=== ⑤ Shopify に入らなかった品は何も変えない ===');
{
  const j=await item('ゲームI',{});
  await api('/sub/send',{ approve:true });
  invFail['gid://i/'+j]=1;
  dc=[]; inv=[];
  const r=await api('/sub/qty/redo',{});
  console.log('   '+JSON.stringify(Object.assign({},r,{ items:undefined })));
  ok(r.ok&&r.done===0&&r.fail===1&&(r.errors||[]).some((e)=>/Shopify/.test(e)),'★★★Shopify に入らなかった品は数えて知らせる');
  ok((await rowOf(j)).max_qty===5&&!dc.some((x)=>x.method==='PATCH'),'★★★その品の上限もカードも変えない');
  invFail={};
  const r2=await api('/sub/qty/redo',{});
  ok(r2.done===1&&(await rowOf(j)).max_qty===20,'★★もう一度押せば入る');
}

console.log('=== ⑥ 1回に直す数の上限と続き ===');
{
  const js=[];
  for(let i=0;i<W.SUB_QTY_REDO_MAX+3;i++)js.push(await item('ゲームX'+i,{}));
  inv=[]; dc=[];
  const r=await api('/sub/qty/redo',{});
  ok(r.done===W.SUB_QTY_REDO_MAX&&r.left===3,'★★1回 '+W.SUB_QTY_REDO_MAX+'件で区切り、残りを返す');
  const r2=await api('/sub/qty/redo',{});
  ok(r2.done===3&&r2.left===0,'★★続きを頼むと残りが済む');
}

console.log('=== ⑦ カードを書き換えられなかった品は、次に押したときにやり直す ===');
{
  const j=await item('ゲームY',{});
  await api('/sub/send',{ approve:true });
  const f0=globalThis.fetch;
  globalThis.fetch=async(u,i)=>{
    if(/discord\.com\/api/.test(String(u))&&String((i||{}).method)==='PATCH')return J({ message:'x' },500);
    return f0(u,i);
  };
  const r=await api('/sub/qty/redo',{});
  globalThis.fetch=f0;
  ok(r.done===1&&r.card_fail>=1&&r.card_wait===1&&(await rowOf(j)).max_qty===20,'★★上限と Shopify は済み、カードだけ残る（控える）');
  dc=[];
  const d=await api('/sub/qty/redo',{ dry:true });
  ok(d.card_wait===1&&d.up_n===0,'★★一覧に「カードの書き換えが残っている品」を出す');
  const r2=await api('/sub/qty/redo',{});
  const p=dc.filter((x)=>x.method==='PATCH'&&x.ch===CH);
  ok(r2.ok&&r2.cards>=1&&r2.card_wait===0&&p.length===1&&leftIn(p[0])===20,'★★★もう一度押すと、カードを書き換える（残り 20点）');
}

console.log('=== ⑦-2 受付終了のカード・消えたカードは触らない ===');
{
  const j=await item('ゲームZ',{});
  await api('/sub/send',{ approve:true });
  const live=String((await postOf(j)).msg_id);
  /* 別のチャンネルに、受付終了にしたカードと、もう消えたカード（控えだけ）がある。 */
  await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,price,qty,sold,sold_out,at,off_at,created_at) VALUES (?1,'7777777771','all','4441',3645,5,0,0,?2,?2,?2)`).bind(j,at).run();
  await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,price,qty,sold,sold_out,at,created_at) VALUES (?1,'7777777772','all','',3645,5,0,0,?2,?2)`).bind(j,at).run();
  dc=[];
  const r=await api('/sub/qty/redo',{});
  const p=dc.filter((x)=>x.method==='PATCH');
  console.log('   '+JSON.stringify(p.map((x)=>x.ch.slice(-4)+'/'+x.msg)));
  ok(r.done===1&&p.length===1&&p[0].ch===CH&&p[0].msg===live,'★★★いま出ているカードだけを書き換える（受付終了のカードを商品カードに戻さない・消えたカードは呼ばない）');
  ok(r.card_fail===0&&r.card_wait===0,'★★触らないカードを「書き換えられなかった」に数えない');
}

console.log('=== ⑧ 画面（⚙のボタン）と診断 ===');
{
  const html=read('index.html');
  ok(/id="subQtyRedoBtn"/.test(html)&&/mwPost\('\/sub\/qty\/redo',\{ dry:true \}\)/.test(html)&&/window\.confirm\('いま出ている品の上限を、いまの⚙で計算し直します/.test(html),'★★★⚙のボタン（先に一覧を出して、確かめてから書き換える）');
  ok(/今の上限<\/th><th>新しい上限/.test(html)&&/data-qtyredo=/.test(html),'★★一覧に「今の上限 → 新しい上限」');
  ok(/function subQtyRedoGo\(\)\{[\s\S]{0,200}roleDenyPrice\('subQtyRedoNote'\)/.test(html),'★★管理者だけ');
  ok(/\+r\.left>0&&\+r\.done>0&&round<60/.test(html),'★★残りがあるあいだ続きを頼む（進まなければ止める）');
  const w=read('proxy-sync/worker.js');
  ok(/url\.pathname === "\/sub\/qty\/redo"/.test(w),'（口がある）');
  const D=await import('../proxy-sync/d1-diag.mjs');
  const t=D.subQtyCfgText({ subStockPct:40, subWantQty:20, subQtyDays:2 },[{ max_qty:5, n:30, mark:1 },{ max_qty:20, n:4, mark:0 }],3).join('\n');
  console.log(t.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/MW在庫の 40%/.test(t)&&/想定購入数 20点/.test(t)&&/2日/.test(t),'★★★診断に、pj-sync が読む⚙の値（40%・20点・2日）');
  ok(/いま出ている品 34件/.test(t)&&/5点：30件/.test(t)&&/20点：4件/.test(t)&&/カジが印を付けた行 1件/.test(t)&&/数を手で直した行（計算し直しで変えない）：3件/.test(t),'★★いま出ている品の上限の分布と、数を手で直した行（数だけ）');
  ok(/既定/.test(D.subQtyCfgText({},[]).join('\n'))&&/列がまだありません/.test(D.subQtyCfgText({},[],null).join('\n')),'★⚙に値が無いときは既定と分かる・列が無い D1 でも落ちない');
  ok(/qty_hand/.test(D.Q_SUB_QTY_HAND)&&!/qty_hand/.test(D.Q_SUB_QTY),'★列が無い D1 でも、ほかの数は読める（別の問い合わせ）');
  ok(/mw_sub/.test(D.Q_SUB_QTY)&&!/name|wholesale/.test(D.Q_SUB_QTY),'★★診断は数だけ（商品名・卸値を読まない）');
}
console.log('=== ⑨ 8.168 数を手で直した印（/mw/sub の qty_hand・migrate-0087）===');
{
  const KEY={ 'x-pj-key':'staff-key-123' };
  const j=Jn.same;
  const r0=await rowOf(j);
  ok(r0.qty_hand===0,'（はじめは 0＝⚙の計算に従う）');
  let r=await api('/mw/sub',{ jan:j, on:1, max_qty:4, price:3645 });
  ok(r.ok&&(await rowOf(j)).qty_hand===0,'★★★印を付ける・点数を送るだけでは、手入れにならない（qty_hand を送らない保存）');
  r=await api('/mw/sub',{ jan:j, on:1, max_qty:2, price:3645, qty_hand:1 });
  ok(r.ok&&(await rowOf(j)).qty_hand===1&&(await rowOf(j)).max_qty===2,'★★★数の欄を手で直すと、手入れの印が付く（qty_hand=1）');
  r=await api('/mw/sub',{ jan:j, on:1, max_qty:2, price:3700, hand:1 });
  ok((await rowOf(j)).qty_hand===1&&(await rowOf(j)).px_hand===1,'★★値段だけ直した保存では、数の印は今のまま');
  const d=await api('/sub/qty/redo',{ dry:true });
  ok(!d.items.some((x)=>x.jan===j)&&d.hand===2,'★★★手入れの行は、計算し直しの一覧に入らない');
  const l=await api('/mw/sub?all=1&limit=2000');
  ok(((l.rows||[]).filter((x)=>x.jan===j)[0]||{}).qty_hand===1,'★★一覧（GET /mw/sub）が印を返す');
  r=await api('/mw/sub',{ jan:j, on:1, max_qty:2, price:3700, qty_hand:0 });
  const d2=await api('/sub/qty/redo',{ dry:true });
  ok((await rowOf(j)).qty_hand===0&&d2.items.some((x)=>x.jan===j&&x.now===2&&x.next===4),'★★★「⚙の計算に戻す」で印を外すと、また計算し直しの対象になる（2→4）');
  ok(W.schemaFixOf('qty_hand')==='migrate-0087-sub-qty-hand.sql','★足りないときに流すファイルが分かる');
  const mg=read('proxy-sync/migrate-0087-sub-qty-hand.sql'), sc=read('proxy-sync/schema.sql');
  ok(/ALTER TABLE mw_sub ADD COLUMN qty_hand INTEGER NOT NULL DEFAULT 0;/.test(mg)&&/qty_hand\s+INTEGER NOT NULL DEFAULT 0/.test(sc),'★★migrate-0087 と schema.sql（今ある行は 0）');
  const html=read('index.html');
  ok(/onchange="mwSubQtyChange\(/.test(html)&&/function mwSubQtyChange\(jan\)\{[\s\S]{0,400}undefined,undefined,1\)/.test(html),'★★★画面：数の欄を直したときだけ手入れの印を送る');
  ok(/function mwSubToggle\(jan\)\{[\s\S]{0,160}\.value\|\|0\);\s*\}/.test(html),'★★★画面：「会員に出す」の印を付けるだけでは手入れの印を送らない（qhand を渡さない）');
  ok(/id="mwSubQHand_/.test(html)&&/⚙の計算に戻す/.test(html),'★★画面：手入れの行に印と「⚙の計算に戻す」');
  ok(/function mwSubQtySuggest\(r\)\{[\s\S]{0,300}SUBPLAN\.qtyOf\(/.test(html),'★★★画面：印を付けるときの数は⚙の計算（案・自動配信と同じ式）');
}
await T.done();
