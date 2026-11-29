/* Worker：Discord に送る文の「URL のすぐ後ろ」（8.126・カジの報告）

   「要仕入れ：eBayで売れた（Amazon 無在庫）」の知らせで、URL のすぐ後ろに「。Amazonで注文して発送してください」が
   続いていたため、Discord がそこまでを1本のリンクにして、押しても開けなかった（2026-11-30 02:30 の知らせ）。

   決まり：**知らせの中の URL のすぐ後ろは、空白か改行か文の終わり。**
   ・文を作る側で、URL は行の最後に置く（要仕入れの知らせを直した）
   ・書き方のまちがいがそのまま外へ出ないように、送る直前（Webhook・ボット・ボタンの返事）で半角の空白を入れる
   ・リンクの書式 [文](URL)・<URL> の中と、embed の url（リンクそのもの）は触らない
   ・どの Worker の試験でも、Discord に送った文を tests/lib.mjs が見張る（見つけたらその試験を落とす） */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, urlTailBad, URL_TAIL_RE, ROOT } from './lib.mjs';
const T=harness('Worker：Discord に送る文の URL のすぐ後ろ（8.126）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('urlgap');
/* URL のすぐ後ろ：空白・改行・文の終わりのどれか（リンクの書式の中は別）。 */
const tailOk=(t)=>urlTailBad(t)==='';
const urls=(t)=>String(t).match(/https?:\/\/[!-~]+/g)||[];

console.log('=== ① 見張りの決まり ===');
{
  ok(!tailOk('https://www.amazon.co.jp/dp/B08HH68P5J。Amazonで注文して発送してください'),'★★★「URL。文」は だめ（今回の形）');
  ok(!tailOk('見て（https://a.example/x）')&&!tailOk('https://a.example/x、次')&&!tailOk('https://a.example/xです'),'★★★URL のすぐ後ろの「）」「、」・日本語は だめ');
  ok(tailOk('https://a.example/x')&&tailOk('https://a.example/x\n次の行')&&tailOk('https://a.example/x 次')&&tailOk('前　https://a.example/x　後'),
     '★★★文の終わり・改行・空白（全角の空白も）は よい');
  ok(tailOk('[商品ページ](<https://a.example/x>)。')&&tailOk('[カード](https://a.example/x)／次')&&tailOk('<https://a.example/x>。'),
     '★★リンクの書式 [文](URL)・<URL> の中は見ない（かっこで区切られていて開ける）');
  ok(URL_TAIL_RE.test('http://a.example/x。'),'★http でも同じ');
}

console.log('=== ② 要仕入れの知らせ（今回の不具合）===');
{
  const d={ amz_drop:1, title:'テスト商品', low:3980, asin:'B08HH68P5J', cond:'used' };
  const t=W.EV_TEXT.EBAY_SOLD(d);
  console.log('   '+t.replace(/\n/g,' ⏎ '));
  ok(tailOk(t),'★★★URL のすぐ後ろに字が続かない');
  ok(/\n　https:\/\/www\.amazon\.co\.jp\/dp\/B08HH68P5J$/.test(t),'★★★URL は行の最後（文の終わり）に置く');
  ok(/以上）。Amazonで注文して発送してください\n/.test(t)&&/要仕入れ：eBayで売れた（Amazon 無在庫）：テスト商品/.test(t)&&/ASIN B08HH68P5J（中古（可を除く）以上）/.test(t),
     '★★文の中身（要仕入れ・ASIN・状態・「Amazonで注文して発送してください」）は今までどおり');
  ok(urls(t).length===1&&urls(t)[0]==='https://www.amazon.co.jp/dp/B08HH68P5J','★★★リンクになるのは商品ページの URL だけ');
  const n=W.EV_TEXT.EBAY_SOLD({ amz_drop:1, title:'新品', low:0, asin:'B000000001', cond:'new' });
  ok(tailOk(n)&&/新品以上/.test(n)&&/dp\/B000000001$/.test(n),'★新品の行も同じ形');
  const m=W.EV_TEXT.EBAY_SOLD({ dropship:1, title:'MW の品', low:1200 });
  ok(tailOk(m)&&urls(m).length===0&&/Amazonで注文して発送してください$/.test(m),'★URL の無い無在庫の行は今までどおり');
  /* ほかの種類の知らせ（URL を入れていないもの）も、ぜんぶ通す。 */
  const sample={ title:'T', ebay_qty:1, fba_available:0, qty:1, amount:12.3, currency:'USD', asin:'B000000002', sku:'S', low:100,
    dropship:0, amz_drop:0, cond:'used', order_id:'1', n:1, reason:'r', removed:1, need:1, have:0, inbound:0, reserved:0 };
  const bad=Object.keys(W.EV_TEXT).filter((k)=>{ try{ return !tailOk(W.EV_TEXT[k](sample)); }catch(e){ return false; } });
  ok(bad.length===0,'★★売れた・在庫の知らせの文（'+Object.keys(W.EV_TEXT).length+'種類）に、URL のすぐ後ろへ字が続くものが無い'+(bad.length?('：'+bad.join()):''));
}

console.log('=== ③ 送る直前の守り（Webhook の知らせ）===');
let sent=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u);
  sent.push({ url, body:(i&&i.body)?JSON.parse(i.body):null, raw:String((i&&i.body)||'') });
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  return new Response(JSON.stringify({ id:'1' }),{status:200});
};
/* この試験は、わざと悪い形の文を渡して「直してから送る」ことを見る。
   土台の見張り（lib.mjs）は**送った文**を見るので、直っていれば何も言わない。 */
{
  const env=makeEnv({ DISCORD_OPS_WEBHOOK_URL:'https://discord.com/api/webhooks/9/ops' });
  const run={ subrequests:0, errors:0, notes:[] };
  sent=[];
  await W.notifyRaw(env,run,'買ってください https://www.amazon.co.jp/dp/B08HH68P5J。Amazonで注文して発送してください',null,{});
  const c=sent[0].body.content;
  console.log('   '+c.replace(/\n/g,' ⏎ '));
  ok(tailOk(c)&&c.indexOf('https://www.amazon.co.jp/dp/B08HH68P5J 。Amazonで')>=0,'★★★悪い形の文が来ても、URL の後ろに半角の空白を入れて送る');
  ok(urls(c)[0]==='https://www.amazon.co.jp/dp/B08HH68P5J','★★★URL そのものは変えない');
  sent=[];
  await W.notifyRaw(env,run,'見出し',[{ title:'題', url:'https://a.example/x。そのまま', description:'説明 https://a.example/d、次',
    fields:[{ name:'名前', value:'（https://a.example/v）と [リンク](https://a.example/m)。' }], footer:{ text:'https://a.example/f。' } }],{ ops:true });
  const e=sent[0].body.embeds[0];
  ok(tailOk(e.description)&&tailOk(e.fields[0].value)&&tailOk(e.footer.text),'★★★embed の説明・項目・フッターも同じ');
  ok(e.url==='https://a.example/x。そのまま','★★embed の url（リンクそのもの）は触らない');
  ok(e.fields[0].value.indexOf('[リンク](https://a.example/m)。')>=0,'★★リンクの書式の中は触らない');
  /* URL が行の最後にある文は、何も足さない。 */
  sent=[];
  const good='・要仕入れ\n　https://www.amazon.co.jp/dp/B08HH68P5J';
  await W.notifyRaw(env,run,good,null,{});
  ok(sent[0].body.content.indexOf(good+'\n（')===0,'★★正しい形の文は、1字も変えない');
  ok(W.urlGap('URL なしの文。')==='URL なしの文。'&&W.urlGap('')===''&&W.urlGap(null)==='','★URL の無い文・空の文はそのまま');
}

console.log('=== ④ 送る直前の守り（ボットのメッセージ・ボタンの返事）===');
{
  const env=makeEnv({ DISCORD_BOT_TOKEN:'bot-SECRET' });
  const run={ subrequests:0, errors:0, notes:[] };
  sent=[];
  await W.dcApi(env,run,'POST','/channels/555/messages',{ content:'お申し込みはこちら：https://a.example/join。お待ちしています',
    embeds:[{ url:'https://a.example/e', description:'https://a.example/d）' }], components:[{ type:1, components:[{ type:2, style:5, label:'開く', url:'https://a.example/b' }] }] });
  const b=sent[0].body;
  ok(tailOk(b.content)&&tailOk(b.embeds[0].description),'★★★ボットで送るメッセージ（会員のカード・DM・固定の文）も同じ');
  ok(b.embeds[0].url==='https://a.example/e'&&b.components[0].components[0].url==='https://a.example/b','★★リンクそのもの（embed の url・ボタンの url）は触らない');
  sent=[];
  await W.dcApi(env,run,'PUT','/guilds/1/members/2/roles/3',null);
  ok(sent[0].raw==='','★本文の無い呼び出し（ロール）はそのまま');
  /* モニターの文（始めたとき・知らせ・終了・状態）は、申し込みページの URL が行の最後。 */
  const cfg={ url:'https://a.example/pages/omakase-search', warnH:12, monOn:true };
  const row={ dc:'1', state:'active', end_at:new Date(Date.now()+3600000).toISOString(), code:'MON-ABCD-EFGH', code_to:new Date(Date.now()+86400000).toISOString() };
  const ts=[W.monTextStart(row,cfg,Date.now()),W.monTextWarn(row,cfg,Date.now()),W.monTextEnd(row,cfg,Date.now()),W.monTextState(row,cfg,Date.now())];
  ok(ts.every(tailOk)&&ts.every((t)=>urls(t).length===1),'★★モニターの文（4種類）は、申し込みページの URL が行の最後');
}

console.log('=== ⑤ 「どこで買うか」・MW の知らせ ===');
{
  const x={ name:'テスト商品', jan:'4902370551234', usd:39.99, qty:1, orderId:'12-34567-89012',
    mw:{ cost:2200, wholesale:1800, fee:220, stock:3, gone:0, profit:900, url:'https://matchingworld.asia/buy/?q=4902370551234' },
    amz:{ low:2500, asin:'B08HH68P5J', profit:600, mis:0 }, warn:['注意'] };
  const t=W.buyNoteText(x);
  ok(tailOk(t)&&urls(t).length>=3,'★★★「どこで買うか」（MW で開く・商品ページ・Seller Hub）は、どのリンクも押せる形');
  ok(/\[MW で開く\]\(<https:\/\/matchingworld\.asia\/buy\/\?q=4902370551234>\)/.test(t)&&/\[商品ページ\]\(<https:\/\/www\.amazon\.co\.jp\/dp\/B08HH68P5J>\)/.test(t),
     '★★リンクは [文](<URL>) の書式（かっこで区切る）');
  const e=W.mwNtEmbed({ jan:'4902370551234', name:'テスト商品', asin:'B08HH68P5J', price:1800, stock:3 },'new','ops');
  const txt=[e.description||''].concat((e.fields||[]).map((f)=>f.value)).join('\n');
  ok(tailOk(txt),'★★在庫・卸値の知らせ（埋め込み）も同じ');
  ok(W.mwNtAmzUrl('4902370551234','')==='https://www.amazon.co.jp/s?k=4902370551234'&&/^[!-~]+$/.test(W.mwNtKeepaUrl('4902 3705','')),
     '★検索語を入れる URL は、空白や日本語をそのまま入れない（ASCII だけにする）');
}

console.log('=== ⑥ 作り ===');
{
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  ok(/content: \(urlGap\(String\(text \|\| ""\)\)/.test(src)&&/body\.embeds = dcTextSafe\(list\)/.test(src),'★Webhook の知らせは、送る直前に通す');
  ok(/body: body \? JSON\.stringify\(dcTextSafe\(body\)\) : undefined/.test(src),'★ボットの呼び出しも、送る直前に通す');
  ok(!/"https?:\/\/[^"\n]*"\s*\+\s*[A-Za-z_.]+(\([^)]*\))?\s*\)?\s*\n?\s*\+\s*"[。、）」]/.test(src),'★URL のすぐ後ろに「。」「、」「）」を続ける書き方が残っていない');
  /* デプロイの知らせ（Actions）は、実行の URL を1行に単独で出す。 */
  for(const f of ['deploy-pj-sync.yml','deploy-pj-title.yml']){
    const y=fs.readFileSync(ROOT+'/.github/workflows/'+f,'utf8');
    ok(/printf '%s\\n' "\$RUN_URL"/.test(y)&&!/\$RUN_URL[^"\n]*[。、）]/.test(y),'★デプロイの知らせ（'+f+'）は、URL を1行に単独で出す');
  }
  const lib=fs.readFileSync(ROOT+'/tests/lib.mjs','utf8');
  ok(/__pjUrlWatch/.test(lib)&&/URL のすぐ後ろに字が続いています/.test(lib),'★★★どの Worker の試験でも、Discord に送った文を見張る（tests/lib.mjs）');
}
T.done();
