/* shared/edition.js と pj-sync：英題の版の決まりと、同じ英題で止める（8.254・12/27 カジの依頼）。**eBay には書き込まない**（通信はすべて作り物）。 */
import { createRequire } from 'module';
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const require=createRequire(import.meta.url);
const E=require('../shared/edition.js');
const T=harness('英題の版（限定版など）と同じ英題（8.254）');
const ok=T.ok, ed=E.editionOf;
console.log('=== ① 日本語 → 版 ===');
for(const [ja,en] of [['ソフトA 限定版','Limited Edition'],['ソフトA 初回限定版','Limited Edition'],['ソフトA 初回生産限定版','Limited Edition'],['ソフトA 数量限定版','Limited Edition'],['ソフトA 完全生産限定版','Limited Edition'],
  ['ソフトA 限定生産','Limited Edition'],['ソフトA 特装版','Limited Edition'],['ソフトA 日本限定版','Japan Limited Edition'],['ソフトA 豪華版','Deluxe Edition'],['ソフトA デラックスエディション','Deluxe Edition'],['ソフトA デラックス版','Deluxe Edition'],
  ['ソフトA スペシャルエディション','Special Edition'],['ソフトA コレクターズ・エディション','Collector\'s Edition'],['ソフトA プレミアムエディション','Premium Edition'],['ソフトA','' ],['ソフトA 通常版','']])
  ok(ed(ja)===en,ja+' → '+(en||'（なし）'));
ok(['ソフトA（初回限定特典付き）','ソフトA 初回限定特典','ソフトA【初回限定 特典】','ソフトA 初回限定封入特典','ソフトA 初回限定の特典','ソフトA 数量限定特典付き','ソフトA 初回限定ダウンロード特典'].every((x)=>ed(x)===''),'★★★特典だけを指す「初回限定」は版にしない');
ok(ed('ソフトA 限定版（初回限定特典付き）')==='Limited Edition','★限定版に特典が付く品は Limited Edition');
ok(['マリオカート8 デラックス','マリオカート８ デラックス','New スーパーマリオブラザーズ U デラックス','星のカービィ Wii デラックス'].every((x)=>ed(x)===''),'★★★商品名そのものの「デラックス」は版にしない');
ok(ed('マリオカート8 デラックス 限定版')==='Limited Edition','商品名に「デラックス」があっても、別に限定版と書いてあれば版にする');
ok(E.missing('A 限定版','A Limited Edition')===''&&E.missing('A 限定版','A Japan Import')==='Limited Edition'&&E.missing('A 豪華版','Mario Kart 8 Deluxe Japan')==='Deluxe Edition','英題に版が無ければその版を返す（商品名の Deluxe は版とみなさない）');
ok(ed('カプコン ベルトアクション コレクション Best Price')==='Best Price Edition'&&ed('ソフトA ベストプライス版')==='Best Price Edition'&&ed('ソフトA ベスト')==='','★★Best Price は Best Price Edition（12/28）');
ok(E.missing('A Best Price','A Best Price Japan Import')==='Best Price Edition'&&E.missing('A Best Price','A Best Price Edition Japan')==='','★★Best Price だけの英題は止める');
ok(E.key('PS5 Foo: Bar - Japan')===E.key('ps5 foo bar JAPAN')&&E.key('Foo 1')!==E.key('Foo 2'),'★★同じ英題は大文字小文字・記号を見ない');

ok(E.missing('A 特装版','A Special Edition')===''&&JSON.stringify(E.split('A Special Edition',ed('A 特装版')))==='{"name":"A","ed":"Special Edition"}','★特装版を Special Edition と書いた英題には重ねない（80字を超えるときもその言葉を残す）');
ok(ed('A リミテッドエディション')==='Limited Edition','リミテッドエディション');
console.log('=== ② pj-sync：同じ英題（数量0も）===');
const { worker, T:W }=await loadWorker('edition');
const env=makeEnv({ DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/2/x' });
const posts=[];
globalThis.fetch=async(u,o)=>{ const url=String(u); if(/discord/.test(url)){ posts.push(String((o||{}).body||'')); return new Response(null,{status:204}); } throw new Error('外へ出てはいけない: '+url); };
const put=(asin,id,sku,qty,title)=>[ env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,updated_at) VALUES (?1,'new','ebay','x',?2,?3,?4,'2026-12-27')`).bind(asin,id,sku,qty).run(),
  env.DB.prepare(`INSERT INTO ship_cat (item_id,cat,title,at) VALUES (?1,'139973',?2,'2026-12-27')`).bind(id,title).run() ];
await Promise.all(put('W4900000000001','960000000001','W-4900000000001',0,'PS5 Foo: Bar Japanese Ver. Japan Import'));
let s=await W.sameTitleOf(env,'ps5 FOO Bar Japanese Ver Japan Import','4900000000002','W-4900000000002');
ok(s&&s.item_id==='960000000001'&&+s.qty===0,'★★★数量0の出品とも比べる');
ok(await W.sameTitleOf(env,'PS5 Foo: Bar Japanese Ver. Japan Import','4900000000001','W-4900000000001')===null,'同じ品（同じ JAN）は別の品としない');
ok(await W.sameTitleOf(env,'PS5 Foo: Bar Limited Edition Japan Import','4900000000002','W-4900000000002')===null,'英題が違えば出せる');
console.log('=== ③ 社内の Discord に知らせる ===');
const B={ rows:[{ jan:'4900000000002', name:'ソフト', title:'PS5 Foo', why:'英題：別の品と同じ英題です' }] };
let r=await W.mwTitleStop(env,B);
ok(r.told===1&&posts.length===1&&/4900000000002/.test(posts[0]),'★★止めた品を知らせる');
r=await W.mwTitleStop(env,B);
ok(r.told===0&&posts.length===1,'★同じ品・同じ理由は1日1回');
T.done();
