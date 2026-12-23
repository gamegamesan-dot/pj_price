/* Worker：eBay が売れた知らせを専用チャンネルだけに送る（8.249・カジの依頼 12/24）

   ・DISCORD_SOLD_WEBHOOK_URL があるとき：EBAY_SOLD・EBAY_SOLD_UNMATCHED と「MW 無在庫が売れました」（jobBuyNote）は
     専用チャンネルだけ（送れなくても #一般 には出さず、次の回にやり直す）。残り（OVERSELL_RISK など）は今までどおり #一般
   ・notified_at は送れた側の行だけ（片方が失敗しても、もう片方を二重に送らない）
   ・無いとき：今までどおり（1通にまとめて #一般）
   ・海外向け Shopify の注文（osOrderHook）は今の送り先のまま
   Discord・eBay はすべて作り物。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
const T=harness('Worker：売れた知らせは専用チャンネルだけ（8.249）');
const ok=T.ok;
const { T:W }=await loadWorker('soldhook');

const MAIN='https://discord.com/api/webhooks/1/main', BUY='https://discord.com/api/webhooks/3/buy', SOLD='https://discord.com/api/webhooks/9/sold';
let sent=[], failOn='';
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u);
  if(/discord/.test(url)){
    if(failOn&&url.indexOf(failOn)===0)return new Response('x',{status:500});
    sent.push({ url, text:JSON.parse((i&&i.body)||'{}').content||'' });
    return new Response(null,{status:204});
  }
  return new Response('{}',{status:404});
};
const run0=()=>({ kind:'t', subrequests:0, pages:0, errors:0, notes:[], rows:0, events:0 });
let seq=0;
const ev=(env,type,d)=>env.DB._db.prepare(`INSERT INTO events (type,asin,cond,sku,dedup_key,detail,created_at) VALUES (?,?,?,?,?,?,?)`)
  .run(type,'B000000001','new','x','k'+(++seq),JSON.stringify(d),new Date().toISOString());
const SOLD_D={ title:'Game A', qty:1, price:40, sku:'W-4902370550467', dropship:true, order_id:'12-1', fba_qty:0 };
const UNM_D={ title:'Set B', qty:1, amount:30, currency:'USD', sku:'', order_id:'12-2' };
const OS_D={ title:'Game C', ebay_qty:2, fba_qty:0 };
const left=(env)=>env.DB._db.prepare(`SELECT type FROM events WHERE notified_at IS NULL ORDER BY id`).all().map((r)=>r.type);
const seed=(env)=>{ ev(env,'OVERSELL_RISK',OS_D); ev(env,'EBAY_SOLD',SOLD_D); ev(env,'EBAY_SOLD_UNMATCHED',UNM_D); };

console.log('=== ① 売れた知らせと OVERSELL_RISK が同じ回：2つの宛先に分かれる ===');
{
  const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_SOLD_WEBHOOK_URL:SOLD }); seed(env); sent=[]; failOn='';
  const n=await W.flushEvents(env,run0(),true);
  const s=sent.filter((x)=>x.url===SOLD), m=sent.filter((x)=>x.url===MAIN);
  sent.forEach((x)=>console.log('   ['+(x.url===SOLD?'専用':'一般')+'] '+x.text.replace(/\n/g,' ／ ')));
  ok(n===3&&sent.length===2&&s.length===1&&m.length===1,'★★★2通に分ける（専用チャンネル1通・#一般 1通）');
  ok(/Game A/.test(s[0].text)&&/Set B/.test(s[0].text)&&!/売り越し/.test(s[0].text),'★★★EBAY_SOLD・EBAY_SOLD_UNMATCHED は専用チャンネルへ');
  ok(/売り越し/.test(m[0].text)&&!/Game A|Set B/.test(m[0].text),'★★★OVERSELL_RISK は #一般 へ（売れた知らせは #一般 に出さない）');
  ok(s[0].text.indexOf('Game A')<s[0].text.indexOf('Set B'),'★「要仕入れ」（無在庫が売れた）を先頭に出す並びはそのまま');
  ok(left(env).length===0,'★★送れた行には notified_at が入る');
}

console.log('\n=== ② 片方だけ失敗：失敗した側だけが次の回に送られる ===');
{
  const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_SOLD_WEBHOOK_URL:SOLD }); seed(env); sent=[]; failOn=SOLD;
  const n=await W.flushEvents(env,run0(),true);
  ok(n===1&&sent.length===1&&sent[0].url===MAIN&&!/Game A|Set B/.test(sent[0].text),'★★★専用チャンネルが失敗しても #一般 には出さない（#一般 は自分の分だけ）');
  ok(JSON.stringify(left(env))==='["EBAY_SOLD","EBAY_SOLD_UNMATCHED"]','★★★失敗した側（売れた知らせ）だけ notified_at が空のまま');
  sent=[]; failOn='';
  const n2=await W.flushEvents(env,run0(),true);
  ok(n2===2&&sent.length===1&&sent[0].url===SOLD&&/Game A/.test(sent[0].text),'★★★次の回は売れた知らせだけを専用チャンネルへ（OVERSELL_RISK を二重に送らない）');
  ok(left(env).length===0,'★残りなし');
  /* 逆：#一般 が失敗 */
  seed(env); sent=[]; failOn=MAIN;
  await W.flushEvents(env,run0(),true);
  ok(sent.length===1&&sent[0].url===SOLD&&JSON.stringify(left(env))==='["OVERSELL_RISK"]','★★#一般 が失敗したときは OVERSELL_RISK だけ残る（売れた知らせは二重に送らない）');
  sent=[]; failOn='';
  await W.flushEvents(env,run0(),true);
  ok(sent.length===1&&sent[0].url===MAIN&&/売り越し/.test(sent[0].text),'★★次の回は OVERSELL_RISK だけを #一般 へ');
}

console.log('\n=== ③ 秘密が無いとき：今までどおり（1通にまとめて #一般）===');
{
  const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN }); seed(env); sent=[]; failOn='';
  const n=await W.flushEvents(env,run0(),true);
  ok(n===3&&sent.length===1&&sent[0].url===MAIN&&/Game A/.test(sent[0].text)&&/売り越し/.test(sent[0].text),'★★★1通にまとめて #一般 へ（登録もれで知らせが消えない）');
  ok(sent[0].text.indexOf('Game A')<sent[0].text.indexOf('売り越し'),'★「要仕入れ」が先頭');
}

console.log('\n=== ④ MW 無在庫の知らせと osOrderHook ===');
{
  const r=run0();
  ok(await (async()=>{ sent=[]; const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_BUY_WEBHOOK_URL:BUY, DISCORD_SOLD_WEBHOOK_URL:SOLD });
    await W.notifyRaw(env,r,'MW 無在庫が売れました',null,{ buy:true, sold:true }); return sent.length===1&&sent[0].url===SOLD; })(),
    '★★★「MW 無在庫が売れました」の送り方（buy＋sold）は専用チャンネルへ');
  ok(await (async()=>{ sent=[]; failOn=SOLD; const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_BUY_WEBHOOK_URL:BUY, DISCORD_SOLD_WEBHOOK_URL:SOLD });
    const t=await W.notifyRaw(env,r,'x',null,{ buy:true, sold:true }); failOn=''; return t===false&&sent.length===0; })(),
    '★★★専用チャンネルに送れなければ、ほかの宛先には落とさない（false を返す＝控えずに次の回）');
  ok(await (async()=>{ sent=[]; const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_BUY_WEBHOOK_URL:BUY });
    await W.notifyRaw(env,r,'x',null,{ buy:true, sold:true }); return sent.length===1&&sent[0].url===BUY; })(),
    '★★秘密が無ければ今までどおり（DISCORD_BUY_WEBHOOK_URL）');
  const src=(await import('fs')).readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/buyNoteText\(x\), null, \{ buy: true, sold: true \}/.test(src),'★★★jobBuyNote は buy＋sold で送る');
  /* osOrderHook：海外向け Shopify の注文は buy の宛先のまま */
  sent=[]; failOn='';
  const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_BUY_WEBHOOK_URL:BUY, DISCORD_SOLD_WEBHOOK_URL:SOLD });
  const o=await W.osOrderHook(env,W.newRun('t'),{ id:8001, name:'#3001', line_items:[{ sku:'W-4902370550467', quantity:1 }] });
  ok(o.told&&sent.length===1&&sent[0].url===BUY,'★★★osOrderHook（海外向け Shopify の注文）は今の送り先のまま（専用チャンネルに行かない）');
}

console.log('\n=== ⑤ 試しの1通（sold test）===');
{
  sent=[]; failOn='';
  const env=makeEnv({ DISCORD_WEBHOOK_URL:MAIN, DISCORD_SOLD_WEBHOOK_URL:SOLD });
  ok((await W.jobSoldTestKick(env)).skip==='no_kick','★印が無ければ何もしない');
  env.DB._db.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sold.test.kick','1','x')`).run();
  const r=await W.jobSoldTestKick(env);
  const last=JSON.parse(env.DB._db.prepare(`SELECT v FROM sync_state WHERE k='sold.test.last'`).get().v);
  ok(r.sent&&sent.length===1&&sent[0].url===SOLD&&/テスト送信です。実際の注文ではありません/.test(sent[0].text)&&last.sent&&last.status===204&&/^\d{4}-/.test(last.sent_at)&&!/discord/.test(JSON.stringify(last)),'★★★印があれば専用チャンネルに1通（「テスト送信です。実際の注文ではありません」）・Discord の返事の番号と時刻を控える（宛先は控えない）');
  ok(env.DB._db.prepare(`SELECT COUNT(*) n FROM events`).get().n===0,'★★試しの1通は events（注文・通知済みの記録）を作らない・変えない');
  ok((await W.jobSoldTestKick(env)).skip==='no_kick','★印は1回で消す');
  sent=[];
  const env2=makeEnv({ DISCORD_WEBHOOK_URL:MAIN });
  env2.DB._db.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('sold.test.kick','1','x')`).run();
  const r2=await W.jobSoldTestKick(env2);
  ok(!r2.sent&&!r2.has&&sent.length===0,'★★秘密が無ければ送らない（#一般 には出さない）');
}
console.log('\n=== ⑥ 登録と試しの口 ===');
{
  const fs=await import('fs');
  const wf=fs.readFileSync(new URL('../.github/workflows/deploy-pj-sync.yml',import.meta.url),'utf8');
  ok(/DISCORD_SOLD_WEBHOOK_URL: \$\{\{ secrets\.DISCORD_SOLD_WEBHOOK_URL \}\}/.test(wf)&&/\n\s+put DISCORD_SOLD_WEBHOOK_URL\n/.test(wf),'★★★「鍵を Worker に登録する」の env と put に足した（値は出さない）');
  const D=await import('../proxy-sync/d1-diag.mjs');
  ok(D.catFindKickSql('sold test','x')===''&&D.catFindKickSql('keys look AAAA','x')==='','★sold test・keys look はカテゴリ候補の印を置かない');
  const rd=fs.readFileSync(new URL('../proxy-sync/README.md',import.meta.url),'utf8'), wk=fs.readFileSync(new URL('../proxy-sync/worker.js',import.meta.url),'utf8');
  ok(/DISCORD_SOLD_WEBHOOK_URL/.test(rd)&&/^ \*   DISCORD_SOLD_WEBHOOK_URL/m.test(wk),'★README と worker.js の先頭の説明に書いた');
}
T.done();
