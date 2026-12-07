/* Worker：スマホで出品の「引く」が Amazon の機種の手がかりを返す（8.183・カジの報告）

   ・/direct/look は、見つかった ASIN を searchCatalogItems（ASIN・attributes と summaries）でもう1回だけ引き、
     属性（platform・hardware_platform・video_game_platform・compatible_devices）→ ブラウズ分類 → 商品名 の順で
     文字のまま plat_texts に返す（機種の表は画面の1か所で当てる）
   ・読むだけ（Amazon への書き込みはしない）。引けなくても商品名だけは返す */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：スマホで出品の Amazon の機種の手がかり・商品の分類（8.183・8.187）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('dpplat');
let calls=[], fail=false;
const JAN='4582224495559', ASIN='B00BHAF688', NAME='ジョジョの奇妙な冒険 オールスターバトル(通常版) - PS3';
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{}; calls.push({ url, method:o.method||'GET' });
  if(/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'t', expires_in:3600 }),{ status:200 });
  if(/catalog\/2022-04-01\/items\?/.test(url)){
    const q=new URL(url).searchParams;
    if(q.get('identifiersType')==='ASIN'){
      if(fail)return new Response('{"errors":[{"code":"QuotaExceeded"}]}',{ status:429 });
      return new Response(JSON.stringify({ items:[{ asin:ASIN,
        attributes:{ platform:[{ value:'PlayStation 3', marketplace_id:'A1VC38T7YXB528' }], item_name:[{ value:NAME }] },
        summaries:[{ itemName:NAME, browseClassification:{ displayName:'ゲームソフト', classificationId:'637394' },
          websiteDisplayGroup:'video_games_display_on_website', websiteDisplayGroupName:'ゲーム', brand:'バンダイナムコエンターテインメント' }],
        productTypes:[{ marketplaceId:'A1VC38T7YXB528', productType:'VIDEO_GAME' }] }] }),{ status:200 });
    }
    return new Response(JSON.stringify({ items:[{ asin:ASIN, identifiers:[{ identifiers:[{ identifierType:'EAN', identifier:JAN }] }],
      summaries:[{ itemName:NAME }], salesRanks:[{ classificationRanks:[{ title:'ゲーム', rank:21000 }] }] }] }),{ status:200 });
  }
  if(/itemOffers/.test(url))return new Response(JSON.stringify({ responses:[] }),{ status:200 });
  if(/discord/.test(url))return new Response(null,{ status:204 });
  throw new Error('外へ出てはいけない: '+url);
};
const env=makeEnv({ LWA_CLIENT_ID:'a', LWA_CLIENT_SECRET:'b', LWA_REFRESH_TOKEN:'c' });
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:true } }),new Date().toISOString()).run();
const look=async()=>(await asJson(await worker.fetch(new Request('https://x/direct/look?jan='+JAN,{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;

console.log('=== ① 機種の手がかり ===');
{
  const r=await look();
  console.log('   '+JSON.stringify(r.plat_texts));
  ok(r.ok&&r.found&&r.asin===ASIN,'B00BHAF688 が見つかる');
  ok(r.plat_texts[0].src==='attr'&&r.plat_texts[0].key==='platform'&&r.plat_texts[0].text==='PlayStation 3','★★★Amazon の属性（platform）の機種を返す');
  ok(r.plat_texts.some((x)=>x.src==='browse'&&x.text==='ゲームソフト')&&r.plat_texts[r.plat_texts.length-1].src==='name'&&/PS3/.test(r.plat_texts[r.plat_texts.length-1].text),'ブラウズ分類と商品名も（属性 → 分類 → 商品名の順）');
  const asinCalls=calls.filter((c)=>/identifiersType=ASIN/.test(c.url));
  ok(asinCalls.length===1&&asinCalls[0].method==='GET'&&/includedData=attributes%2Csummaries%2CproductTypes/.test(asinCalls[0].url),'★ASIN で1回だけ引く（読むだけ・attributes と summaries と productTypes）');
  /* 8.187 同じ呼び出しで Amazon の商品の分類も返す（カテゴリの初期値に使う）。 */
  ok(r.cls&&r.cls.group==='video_games_display_on_website'&&r.cls.browse==='ゲームソフト'&&r.cls.ptype==='VIDEO_GAME'&&r.cls.brand==='バンダイナムコエンターテインメント','★8.187 Amazon の商品の分類（売り場・ブラウズ分類・商品タイプ・ブランド）も返す');
  /* 8.193 eBay の Item specifics を取るためのアプリのトークン（POST identity/v1/oauth2/token）も増えた（読むだけのため）。 */
  ok(calls.every((c)=>c.method==='GET'||/o2\/token|itemOffers|identity\/v1\/oauth2\/token/.test(c.url)),'Amazon へは読むだけ（eBay もトークンのほかは GET）');
}
console.log('=== ② 引けないとき ===');
{
  fail=true; calls=[];
  const r=await look();
  ok(r.ok&&r.found&&r.plat_texts.length===1&&r.plat_texts[0].src==='name','★引けなくても商品名だけは返す（「引く」は止めない）');
  fail=false;
}
await T.done();
