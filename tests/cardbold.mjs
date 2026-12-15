/* 決まり＋Worker：強弱のあるカード（8.160・カジの依頼・モニターの声「強弱がなく、どこを見たら良いか分からない」）

   ・⚙ subCardBold（既定は切）。切なら今までのカードのまま（配信の中身・カードの指紋も変わらない）
   ・いちばん上：💰 見込みの Amazon 粗利（太字・インラインコード）／📈 利益率（太字）／📦 購入できる数。区切りの線の下に補足
   ・太字は粗利と利益率だけ（完売の文を除く）・絵文字は 💰📈📦🚚🛒 の5つだけ・ANSI の色付きコードブロックは使わない
   ・左の帯：利益率が ⚙ subCardRateHi（既定 50%）以上＝緑／未満＝青／Amazon 未確認・送料が目安＝灰／完売＝今までの灰
   ・JAN は今の形のまま（短いカード＝インラインコード・今までの形＝コードブロック）。無料の人のカードは JAN・購入リンクを出さない
   ・inline の項目は使わない（スマホで1列に崩れるため。本文に1行ずつ）
   ・会員に見せない項目は入らない
   ・見本（POST /sub/card/sample）：いま出ている品から3つ選び、いまの形と新しい形を3枚ずつ運営専用の宛先へ（会員のチャンネルには送らない） */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import C from '../shared/subcard.js';
import fs from 'node:fs';
const T=harness('決まり＋Worker：強弱のあるカード（8.160）');
const ok=T.ok;

const base={ jan:'4902370550733', name:'ゲームソフト テスト', kishu:'NS', price:2000, gross:2506, amz_price:5800, amz_basis:'カート',
  amz_at:new Date(Date.now()-2*86400000).toISOString(),   /* テストを動かした日から2日前（固定の日付だと14日を過ぎた日から値動きなどが出なくなる） */ qty:5, left:5, size_long:19, size_wid:13.5, size_hei:1.5, size_g:100 };
const O={ domain:'example.myshopify.com', maxQty:2, genreJa:'ゲーム', slim:true, planKey:'all', compact:true };

console.log('=== ① 既定は切（今までのまま）===');
{
  const a=C.card(base,O), b=C.card(base,Object.assign({},O,{ bold:false }));
  ok(JSON.stringify(a)===JSON.stringify(b)&&!/💰/.test(JSON.stringify(a)),'★★★⚙が切なら今までのカードのまま（指紋も同じ）');
}

console.log('=== ② 並べ方・太字・枠・絵文字 ===');
{
  const e=C.card(base,Object.assign({},O,{ bold:true }));
  const L=e.description.split('\n');
  console.log(L.map((l)=>'   '+l).join('\n'));
  ok(L[0]==='💰 見込みの Amazon 粗利 **`¥2,506`**'&&L[1]==='📈 利益率 **125%**'&&/^手残りの目安：メルカリ 約 ¥[\d,]+$/.test(L[2])&&L[3]==='📦 残り 5点'&&L[4]===C.BOLD_SEP,'★★★いちばん上に 粗利 → 利益率 → 手残りの目安（メルカリ）→ 📦 残り の4行、そのあと区切りの線');
  const below=L.slice(5).join('\n');
  ok(!/手残りの目安/.test(below)&&(e.description.match(/手残りの目安/g)||[]).length===1,'★★★手残りの目安は上の段だけ（区切りの下に2回出さない）');
  ok(!/お一人/.test(e.description),'★★★📦 は「残り◯点」だけ（お一人の上限はカードに出さない）');
  ok(/^仕入れ価格 ¥2,000／Amazon ¥5,800/.test(L[5])&&/JAN `4902370550733`/.test(below)&&/ジャンル：ゲーム/.test(below)&&/🚚 送料：/.test(below)&&/🛒 \[購入する\]\(https:\/\/example\.myshopify\.com\/products\/sub-4902370550733\)/.test(below),'★★★区切りの下に補足（仕入れ価格・Amazon・JAN・ジャンル・送料・購入）');
  const bolds=(e.description.match(/\*\*[^*]+\*\*/g)||[]);
  ok(bolds.length===2&&bolds[0]==='**`¥2,506`**'&&bolds[1]==='**125%**','★★★太字は粗利と利益率だけ');
  const emo=(e.description.match(/\p{Extended_Pictographic}/gu)||[]);
  ok(emo.every((c)=>C.BOLD_EMOJI.indexOf(c)>=0)&&new Set(emo).size===5,'★★絵文字は 💰📈📦🚚🛒 の5つだけ');
  ok(!/```ansi|\u001b\[/.test(JSON.stringify(e)),'★★ANSI の色付きコードブロックは使わない');
  ok((e.fields||[]).length===0,'★★inline の項目は使わない（スマホで崩れないように本文に1行ずつ）');
  ok(C.MEMBER_NG.every((w)=>e.description.indexOf(w+'：')<0&&e.description.indexOf(w+' ')<0)&&!/卸値|MW在庫|備考/.test(JSON.stringify(e)),'★★★会員に見せない項目は入らない');
  ok(/^ゲームソフト テスト$/.test(e.title)&&/amazon\.co\.jp/.test(e.url),'★見出しと見出しのリンクは今までどおり');
  const full=C.card(base,Object.assign({},O,{ bold:true, compact:false, slim:false }));
  ok(/JAN\n```\n4902370550733\n```/.test(full.description)&&/※/.test(full.description),'★★今までの形の⚙なら JAN はコードブロックのまま（長押しでコピー）・共通の説明は ※ で下に');
}

console.log('=== ③ 左の帯の色 ===');
{
  const col=(x,o)=>C.card(Object.assign({},base,x),Object.assign({},O,{ bold:true },o||{})).color;
  ok(col({})===C.BOLD_COLOR.hi&&col({ gross:900 })===C.BOLD_COLOR.mid&&col({ gross:1000 })===C.BOLD_COLOR.hi,'★★★利益率 50% 以上＝緑・未満＝青（既定 50%：¥1,000／¥2,000 は緑）');
  ok(col({ gross:900 },{ rateHi:40 })===C.BOLD_COLOR.hi&&col({},{ rateHi:200 })===C.BOLD_COLOR.mid&&C.rateHiOf('')===50&&C.rateHiOf('abc')===50&&C.rateHiOf('70')===70,'★★境目は⚙で変えられる（空・読めなければ 50）');
  ok(col({ amz_price:0, gross:null })===C.BOLD_COLOR.unsure,'★★★Amazon 未確認は灰');
  const g=C.card(Object.assign({},base,{ kishu:'ETC', name:'推しの缶バッジ', size_long:0, size_wid:0, size_hei:0, size_g:0 }),Object.assign({},O,{ bold:true, guess:{ on:true, ok:['缶バッジ'], ng:[] } }));
  ok(g.color===C.BOLD_COLOR.unsure,'★★★送料が目安の品は灰');
  ok(col({ left:0 })===C.SOLD_COLOR,'★完売は今までの灰');
  const un=C.card(Object.assign({},base,{ amz_price:0, gross:null }),Object.assign({},O,{ bold:true }));
  ok(/^💰 見込みの Amazon 粗利 確認中/.test(un.description)&&!/📈/.test(un.description),'★★Amazon 未確認は「確認中」・利益率の行は出さない');
}

console.log('=== ④ 無料の人のカード・1点もの・完売 ===');
{
  const f=C.card(base,Object.assign({},O,{ bold:true, free:true }));
  ok(!/4902370550733/.test(JSON.stringify(f))&&!f.url&&/🛒 モニター会員は全てのリストを閲覧いただけます。有料会員になるとご購入いただけます。/.test(f.description)&&/💰/.test(f.description),'★★★無料の人のカードは JAN・購入リンク・見出しのリンクを出さない（数字は同じ形）');
  const one=C.card(Object.assign({},base,{ one_id:7, cond:'中古', cond_note:'箱にキズ', note:'限定版' }),Object.assign({},O,{ bold:true, picUrl:'attachment://p.jpg' }));
  ok(/状態：中古（箱にキズ）/.test(one.description)&&/メモ：限定版/.test(one.description)&&/products\/one-7/.test(one.description)&&one.image.url==='attachment://p.jpg','★★1点もの（状態・メモ・写真・購入リンク）');
  const so=C.card(Object.assign({},base,{ left:0 }),Object.assign({},O,{ bold:true }));
  ok(/📦 \*\*完売しました\*\*/.test(so.description)&&/🛒 \*\*完売しました\*\*/.test(so.description),'★完売');
  ok(C.cardLen(C.card(base,Object.assign({},O,{ bold:true })))<1500,'★1枚の字数は控えめ（1通に10枚入る）');
  const all=C.card(base,Object.assign({},O,{ bold:true, maxText:'お一人 ライト1点・スタンダード2点・プレミアム5点まで' }));
  ok(/\n📦 残り 5点\n/.test(all.description)&&!/お一人/.test(all.description),'★★★全件のチャンネルも「📦 残り◯点」だけ（上限の文は出さない）');
  const nn=C.card(Object.assign({},base,{ amz_price:0, gross:null }),Object.assign({},O,{ bold:true }));
  ok(!/手残りの目安/.test(nn.description),'★★メルカリの手残りが出せない品は、その行を出さない');
}

console.log('=== ④b #はじめに の読み方（⚙が入のとき）===');
{
  const G=(await import('../shared/subguide.js')).default;
  const plans=[{ key:'all', qText:'お一人 ライト1点・スタンダード2点・プレミアム5点まで' }];
  const tx=G.pinCommon({ cardBold:true, rateHi:'60' },plans);
  console.log(tx.split('\n').filter((l)=>/いちばん上|左の帯|📦|手残り/.test(l)).map((l)=>'   '+l).join('\n'));
  ok(/いちばん上の4行/.test(tx)&&/緑＝利益率 60% 以上／青＝60% 未満／灰＝/.test(tx)&&/📦 残り\*\* … いまの残りの数です.*\*\*お一人 ライト1点・スタンダード2点・プレミアム5点まで\*\*です/.test(tx),'★★★上の4行・左の帯の色（⚙の境目）・📦 残りとお一人の上限（数字）を #はじめに に');
  ok(/手残りの目安（メルカリ）/.test(tx)&&!/購入できる数/.test(tx),'★★手残りの目安（メルカリ）の説明・「購入できる数」の古い言い方は出さない');
  ok(!/いちばん上の4行/.test(G.pinCommon({ cardShort:true },plans)),'★⚙が切なら今までの読み方のまま');
}

console.log('=== ⑤ Worker：⚙をつなぐ・見本 ===');
{
  const { T:W }=await loadWorker('cardbold');
  const sent=[];
  globalThis.fetch=async(u,init)=>{ sent.push({ u:String(u), b:init&&init.body?JSON.parse(init.body):null }); return new Response('{}',{status:200}); };
  const env=makeEnv({ DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/1/ops', DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/2/x' });
  const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at, settings:{ subAllOn:true, subChAll:'900', subDomain:'example.myshopify.com', subCardSlim:true } }),at).run();
  const cfg0=await W.subSettings(env);
  ok(cfg0.cardBold===false&&cfg0.cardRateHi===50,'★★★既定は切・境目 50%');
  const mk=async(i,amz,price)=>{
    const j='49023718'+String(10000+i).slice(-5);
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,stock,wholesale,row_hash,seen_at,created_at,pick,cond,ship_days,ship_text,note) VALUES (?1,'い',0,'NS',?2,9,400,'h',?3,?3,1,'新品',0,'即日','')`).bind(j,'ゲーム '+i,at).run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,price,checked_at,price_at,fee_total,size_long,size_wid,size_hei,size_g) VALUES (?1,?2,?3,?4,?5,?5,600,19,13.5,1.5,100)`).bind(j,'B0CB'+String(100000+i),'ゲーム '+i,amz,at).run();
    await env.DB.prepare(`INSERT INTO mw_sub (jan,price,max_qty,on_sale,loaded_at,at) VALUES (?1,?2,3,1,?3,?3)`).bind(j,price,at).run();
  };
  await mk(1,6000,2000);   // 粗利 3400・170%
  await mk(2,3200,2000);   // 粗利 600・30%
  const r=await W.jobSubCardSample(env);
  console.log('   '+JSON.stringify(r));
  const ops=sent.filter((x)=>/webhooks\/1\/ops/.test(x.u));
  ok(r.ok&&r.sent===2&&ops.length===2&&sent.every((x)=>!/\/channels\//.test(x.u)),'★★★見本は運営専用の宛先へ2通（いまの形・新しい形）。会員のチャンネルには送らない');
  ok(ops[0].b.embeds.length===3&&ops[1].b.embeds.length===3&&r.picks.map((x)=>x.tone).join()==='hi,mid,unsure'&&r.made_unsure===true,'★★★粗利が高い品・ふつうの品・Amazon 未確認の品の3枚（未確認が無ければ作ったと書く）');
  ok(!/💰/.test(JSON.stringify(ops[0].b.embeds))&&ops[1].b.embeds.every((e)=>/^💰/.test(e.description))&&ops[1].b.embeds.map((e)=>e.color).join()===[C.BOLD_COLOR.hi,C.BOLD_COLOR.mid,C.BOLD_COLOR.unsure].join(),'★★1通目はいまの形・2通目は新しい形（緑・青・灰）');
  ok(/会員のチャンネルには出していません/.test(ops[0].b.content)&&/緑＝利益率 50% 以上/.test(ops[1].b.content)&&ops[1].b.embeds.every((e)=>/見本（会員には出していません）/.test(e.footer.text)),'★★見本と分かる文');
  const env2=makeEnv({ DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/1/ops' });
  const r2=await W.jobSubCardSample(env2);
  ok(!r2.ok&&r2.error==='no_rows','★出ている品が無いとき');
  /* ⚙を入にすると、出ているカードもカードの指紋（card_h）が変わるので、次の配信でまとめて書き換わる。 */
  const rw=(await W.subRows(env,cfg0))[0];
  const p0=cfg0.plans.find((q)=>q.key==='all')||cfg0.plans[0];
  const h0=W.subCardHash(W.subCardOf(rw,p0,cfg0)), h1=W.subCardHash(W.subCardOf(rw,p0,Object.assign({},cfg0,{ cardBold:true })));
  ok(h0&&h1&&h0!==h1,'★★★⚙を入にするとカードの指紋が変わる（出ているカードも次の配信でまとめて新しい形に書き換わる）');
  const src=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok((src.match(/bold: !!(cfg|\(cfg \|\| \{\}\)|fc\.cfg)\.cardBold/g)||[]).length===3,'★★#リスト-全件・ジャンル（subCardOf）・#目玉商品（oneCardOf）・#試し-無料10点（jobSubFree）の3か所に⚙をつなぐ');
}

console.log('=== ⑥ ⚙ ===');
{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  ok(/id="subCardBold">/.test(html)&&/id="subCardRateHi"/.test(html)&&/id="subCardSampleBtn"/.test(html),'★★⚙の入切（既定 切）・境目・見本のボタン');
  ok((html.match(/'subCardRateHi',/g)||[]).length===2&&/'subCardBold'[,\]]/.test(html),'★★pj-sync に渡す一覧に入っている');
}
await T.done();
