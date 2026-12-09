/* 英題のWorker（proxy-title）：POST /photo-id（8.205・カジの依頼）

   JAN の無いプライズ品を、箱の写真から特定する手がかりを返す。決めるのは人（画面）。
   ・写真（長い辺 1024px ほどの JPEG・base64）を Claude に読ませ、読めた内容（日本語の商品名・メーカー・シリーズ・キャラ・種類・
     プライズかどうか・大きさ・読めた文字）と /figure-titles と同じ5項目（brand／series／chara／variant／line）を JSON で返す
   ・同じ写真で eBay の searchByImage（EBAY_US）を呼び、似た出品の上位10件（タイトル・値段・カテゴリID・写真・URL）
   ・写真のハッシュで KV にキャッシュ。写真用のモデルは別の定数（まずは今と同じモデル）
   ・キー・CORS は /figure-titles と同じ。写真は2枚まで・JPEG だけ
   **Claude と eBay には本当には問い合わせない**（応答はすべて作り物）。 */
import { harness, makeKV, asJson } from './lib.mjs';
const T=harness('英題のWorker：写真から特定（/photo-id・8.205）');
const ok=T.ok;
const W=await import('file://'+process.cwd()+'/proxy-title/worker.js?photo=1');
const worker=W.default;
const env={ PJ_ACCESS_KEY:'k', STAFF_KEY:'staff-key-123', ANTHROPIC_API_KEY:'sk-test', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', TITLE_CACHE:makeKV() };
const ORIGIN='https://gamegamesan-dot.github.io';
let calls=[], claudeOut=null, ebayStatus=200;
const AI={ name_ja:'呪術廻戦 Luminasta 五条悟 B賞', maker:'セガ', series_ja:'呪術廻戦', chara_ja:'五条悟', kind:'figure', prize:true, size:'全高約18cm',
  texts:['呪術廻戦','Luminasta','五条悟','プライズ','NOT FOR SALE'],
  brand:'SEGA', series:'Jujutsu Kaisen', series_short:'', chara:'Satoru Gojo', chara_short:'', chara_alias:'', item_name:'',
  variant:'Version B', line:'Luminasta', item_type:'figure', confidence:'medium' };
const EB=[
  { title:'Jujutsu Kaisen Luminasta Satoru Gojo Figure SEGA Prize', price:{ value:'24.99', currency:'USD' }, categories:[{ categoryId:'261068', categoryName:'Anime & Manga' }], image:{ imageUrl:'https://i.ebayimg.com/a.jpg' }, itemWebUrl:'https://www.ebay.com/itm/1' },
  { title:'SEGA Luminasta Gojo Satoru Jujutsu Kaisen', price:{ value:'21.00', currency:'USD' }, categories:[{ categoryId:'261068', categoryName:'Anime & Manga' }], image:{ imageUrl:'https://i.ebayimg.com/b.jpg' }, itemWebUrl:'https://www.ebay.com/itm/2' },
  { title:'Gojo figure lot', price:{ value:'40', currency:'USD' }, categories:[{ categoryId:'158666', categoryName:'Lots' }], image:{ imageUrl:'https://i.ebayimg.com/c.jpg' }, itemWebUrl:'https://www.ebay.com/itm/3' },
];
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, body:o.body?String(o.body):'' , headers:o.headers||{} });
  if(/api\.anthropic\.com\/v1\/messages/.test(url)){
    if(claudeOut===false)return new Response('{"type":"error"}',{status:529});
    return new Response(JSON.stringify({ content:[{ type:'text', text:JSON.stringify(claudeOut||AI) }], stop_reason:'end_turn' }),{status:200});
  }
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/item_summary\/search_by_image/.test(url)){
    if(ebayStatus!==200)return new Response('{}',{status:ebayStatus});
    return new Response(JSON.stringify({ itemSummaries:EB }),{status:200});
  }
  throw new Error('外へ出てはいけない: '+url);
};
/* 写真（JPEG の頭 /9j/ で始まる base64）。 */
const IMG='/9j/'+'A'.repeat(4000);
const IMG2='/9j/'+'B'.repeat(4000);
const req=(body,o)=>new Request('https://pj-title.example/photo-id',{ method:'POST',
  headers:Object.assign({ 'content-type':'application/json', 'X-PJ-Key':'k', 'Origin':ORIGIN },(o||{}).headers||{}), body:JSON.stringify(body) });
const call=async(body,o)=>asJson(await worker.fetch(req(body,o),(o||{}).env||env));

console.log('=== ① 読めた内容・5項目・似た出品 ===');
{
  calls=[];
  const r=await call({ images:[IMG,IMG2] });
  const b=r.body;
  console.log('   '+JSON.stringify({ status:r.status, read:b.read&&b.read.name_ja, brand:b.fields&&b.fields.brand, variant:b.fields&&b.fields.variant, n:(b.similar||[]).length, cats:b.cats }));
  ok(r.status===200&&b.status==='review','★★★結果は「review」（どれに決めるかは人が選ぶ）');
  ok(b.read.name_ja==='呪術廻戦 Luminasta 五条悟 B賞'&&b.read.maker==='セガ'&&b.read.series_ja==='呪術廻戦'&&b.read.chara_ja==='五条悟'
     &&b.read.kind==='figure'&&b.read.prize===true&&b.read.size==='全高約18cm'&&b.read.texts.length===5,'★★★読めた内容：日本語の商品名・メーカー・シリーズ・キャラ・種類・プライズ・大きさ・読めた文字');
  ok(b.fields.brand==='SEGA'&&b.fields.series==='Jujutsu Kaisen'&&b.fields.chara==='Satoru Gojo'&&b.fields.line==='Luminasta'&&b.fields.variant==='Ver. B',
     '★★★5項目（brand／series／chara／variant／line）は /figure-titles と同じ整え方（Version B → Ver. B）');
  ok(b.fields.series_short==='Jujutsu Kaisen'&&b.fields.chara_short==='Satoru Gojo','短縮形が空なら元の名前');
  const s0=b.similar[0];
  ok(b.similar.length===3&&s0.title.indexOf('Luminasta')>=0&&s0.price===24.99&&s0.currency==='USD'&&s0.cat_id==='261068'&&/a\.jpg$/.test(s0.image)&&/itm\/1$/.test(s0.url),
     '★★★似た出品：タイトル・値段・カテゴリID・写真・URL');
  ok(b.cats[0].id==='261068'&&b.cats[0].n===2&&b.cats[1].id==='158666','★★似た出品に多いカテゴリ（多い順）');
  const cl=calls.filter((x)=>/anthropic/.test(x.url))[0], cb=JSON.parse(cl.body);
  ok(cb.model===W.__test.PHOTO_MODEL&&cb.messages[0].content.filter((c)=>c.type==='image').length===2
     &&cb.messages[0].content[0].source.media_type==='image/jpeg'&&cb.messages[0].content[0].source.data===IMG,'★★Claude に写真2枚（JPEG・base64）を読ませる・写真用のモデルの定数');
  ok(W.__test.PHOTO_MODEL==='claude-haiku-4-5-20251001','★写真用のモデルは別の定数で、まずは今と同じモデル');
  ok(cl.headers['x-api-key']==='sk-test','Claude の鍵は Worker の秘密の値（新しい秘密は増やさない）');
  const eb=calls.filter((x)=>/search_by_image/.test(x.url))[0];
  ok(eb&&JSON.parse(eb.body).image===IMG&&eb.headers['X-EBAY-C-MARKETPLACE-ID']==='EBAY_US'&&/limit=10/.test(eb.url),'★★★eBay の searchByImage に1枚目の写真（EBAY_US・上位10件）');
}

console.log('=== ② 同じ写真はキャッシュ（Claude・eBay を呼ばない）===');
{
  calls=[];
  const r=await call({ images:[IMG,IMG2] });
  ok(r.body.cached===true&&calls.length===0&&r.body.fields.chara==='Satoru Gojo','★★★写真のハッシュで KV にキャッシュ');
  const keys=[...env.TITLE_CACHE._m?env.TITLE_CACHE._m.keys():[]];
  ok(!keys.length||keys.every((k)=>!/\/9j\//.test(k)),'キャッシュのキーに写真そのものは入れない（ハッシュ）');
  calls=[];
  const f=await call({ images:[IMG,IMG2], force:true });
  ok(!f.body.cached&&calls.some((x)=>/anthropic/.test(x.url)),'force なら作り直す');
}

console.log('=== ③ 受け付けないもの・キー・CORS ===');
{
  ok((await call({ images:[] })).status===400,'写真が無い → 400');
  ok((await call({ images:[IMG,IMG,IMG] })).status===400,'★写真は2枚まで');
  ok((await call({ images:['iVBORw0KGgo'+'A'.repeat(100)] })).status===400,'★JPEG でない（PNG）→ 400');
  ok((await call({ images:['/9j/'+'A'.repeat(1600000)] })).status===400,'★大きすぎる写真 → 400');
  ok((await call({ images:['data:image/jpeg;base64,'+IMG] })).status===200,'data: の頭は外して受ける');
  ok((await call({ images:[IMG] },{ headers:{ 'X-PJ-Key':'nope' } })).status===401,'★★キーが違えば 401（/figure-titles と同じ）');
  ok((await call({ images:[IMG] },{ headers:{ 'X-PJ-Key':'staff-key-123' } })).status===200,'作業者のキーでも使える（英題の生成と同じ）');
  ok((await call({ images:[IMG] },{ headers:{ 'Origin':'https://evil.example' } })).status===403,'★★ほかのオリジンは 403');
  const op=await worker.fetch(new Request('https://pj-title.example/photo-id',{ method:'OPTIONS', headers:{ Origin:ORIGIN } }),env);
  ok(op.status===204&&op.headers.get('Access-Control-Allow-Origin')===ORIGIN,'CORS は pj_price の Pages だけ');
  ok((await call({ images:[IMG] },{ env:Object.assign({},env,{ ANTHROPIC_API_KEY:'' }) })).status===500,'Claude の鍵が無ければ 500（server_misconfigured）');
}

console.log('=== ④ 片方が取れないとき ===');
{
  claudeOut=false; calls=[];
  const a=await call({ images:['/9j/'+'C'.repeat(4000)] });
  ok(a.status===200&&a.body.status==='error'&&a.body.similar.length===3&&/読み取れません/.test(a.body.note),'★Claude が読めなくても、似た出品は返す（status error・人が選べる）');
  claudeOut=null; ebayStatus=500;
  const b=await call({ images:['/9j/'+'D'.repeat(4000)] });
  ok(b.status===200&&b.body.status==='review'&&b.body.similar.length===0&&/eBay の似た出品を取れませんでした/.test(b.body.note)&&b.body.fields.chara==='Satoru Gojo','★eBay が取れなくても、読めた内容は返す');
  calls=[];
  await call({ images:['/9j/'+'D'.repeat(4000)] });
  ok(calls.some((x)=>/anthropic/.test(x.url)),'片方が取れなかった結果はキャッシュしない（次はまた問い合わせる）');
  ebayStatus=200;
}

console.log('=== ⑤ JAN ありの今の流れ（/figure-titles・/titles）は変わらない ===');
{
  const t=W.__test;
  const f=t.figFieldsFrom({ brand:'Banpresto', series:'One Piece', chara:'Monkey D. Luffy', variant:'Version A', line:'', item_type:'figure' });
  ok(f.variant==='Ver. A'&&f.series_short==='One Piece'&&f.item_name===''&&f.item_type==='figure','共通にした整え方（/figure-titles と同じ）');
  const r=await asJson(await worker.fetch(new Request('https://pj-title.example/nope',{ method:'POST', headers:{ 'X-PJ-Key':'k', Origin:ORIGIN }, body:'{}' }),env));
  ok(r.status===404,'知らない道は 404 のまま');
}

console.log('=== ⑥ pj-sync：JAN なしの SKU（D-NJ<14桁>-N-<日時>）を受ける ===');
{
  const { loadWorker }=await import('./lib.mjs');
  const { T:S }=await loadWorker('photoid');
  const sku='D-NJ26121001305378-N-2612100130';
  ok(S.DIRECT_SKU_RE.test(sku)&&S.DIRECT_SKU_RE.test('D-B0ARETHA01-N-2612100130')&&S.DIRECT_SKU_RE.test('D-4902370550467-U-2612100130'),'★★★D-NJ<14桁> を受ける（ASIN・JAN の SKU も今までどおり）');
  ok(!S.DIRECT_SKU_RE.test('D-NJ2612100130-N-2612100130')&&!S.DIRECT_SKU_RE.test('D-XX26121001305378-N-2612100130'),'形の違う番号は受けない');
  const k=S.directCheck({ sku, jan:'', asin:'', cols:{ CustomLabel:sku, '*Title':'SEGA Jujutsu Kaisen Satoru Gojo Luminasta Prize Figure', '*Category':'261068', '*ConditionID':'1000',
    '*Description':'x', '*StartPrice':'30', '*Quantity':'1', '*Location':'Tokyo', 'C:EAN':'Does not apply', 'C:UPC':'Does not apply' } });
  ok(!k.why.some((w)=>/SKU|JAN/.test(w)),'★★出品前の確かめで SKU・JAN に引っかからない（'+k.why.join('／')+'）');
  if(S.parseLabel){
    const l=S.parseLabel(sku);
    ok(l.ok&&l.asin==='NJ26121001305378'&&l.directJan===''&&l.cond==='new','★注文・在庫の照合では、その番号を見かけの ASIN にする（JAN は無い）');
  }
}

T.done();
