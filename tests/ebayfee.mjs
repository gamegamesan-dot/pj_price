/* Worker：eBay の出品手数料と無料枠の残り（8.241・カジの依頼・12/18）

   ・GetAccount は読むだけ（EBAY_READ_CALLS）。書き込みの呼び出しは足さない
   ・GET /ebay/fees?month=YYYY-MM：その月（太平洋時間の1日0時から）の明細を、出品手数料・ストアの月額・プロモーテッドリスティング・そのほかに合計
     出品手数料は ItemID・英題・日時・金額の一覧も。明細が0件なら理由を返して止まる（マネージドペイメント・Finances API は使わない）
   ・GET /ebay/caps：出品中の固定価格の出品（数量0も）を A（指定カテゴリ）・B（全カテゴリ）・C（分からない）に数える。**eBay は呼ばない**
   ・B が 900件を超えたら社内の Discord に1回だけ
   ・どちらも管理者だけ
   **この試験は eBay を本当には呼ばない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：eBay の出品手数料と無料枠（8.241）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('ebayfee');

let calls=[], trading=[], discord=[], acctMode='dec', pages=null;
const ENT=(type,desc,date,usd,item,title)=>'<AccountEntry><AccountDetailsEntryType>'+type+'</AccountDetailsEntryType><Description>'+desc+'</Description>'
  +'<Date>'+date+'</Date><GrossDetailAmount currencyID="USD">'+usd+'</GrossDetailAmount><NetDetailAmount currencyID="USD">'+usd+'</NetDetailAmount>'
  +(item?'<ItemID>'+item+'</ItemID>':'')+(title?'<Title>'+title+'</Title>':'')+'</AccountEntry>';
/* 12月の答え：12/6 の Insertion Fee 2件（各 $0.28）・12/1 の Store (Basic) Subscription Fee $30.75 */
const DEC=[ENT('Unknown','Store (Basic) Subscription Fee','2026-12-01T10:12:00.000Z','30.75'),
  ENT('FeeInsertion','Insertion Fee','2026-12-05T03:00:00.000Z','0.00','168900000009','Free Listing'),
  ENT('FeeInsertion','Insertion Fee','2026-12-05T03:01:00.000Z','0.00','168900000010','Free Listing 2'),
  ENT('FeeInsertion','Insertion Fee','2026-12-06T03:00:00.000Z','0.28','168900000001','Pokemon Game Switch &amp; More'),
  ENT('FeeInsertion','Insertion Fee','2026-12-06T03:05:00.000Z','0.28','168900000002','')];
const xmlAcct=(entries,more,total)=>'<?xml version="1.0"?><GetAccountResponse xmlns="urn:ebay:apis:eBLBaseComponents"><Ack>Success</Ack>'
  +'<Currency>USD</Currency><AccountEntries>'+entries.join('')+'</AccountEntries>'
  +'<PaginationResult><TotalNumberOfPages>'+(total||1)+'</TotalNumberOfPages></PaginationResult><HasMoreEntries>'+(more?'true':'false')+'</HasMoreEntries></GetAccountResponse>';
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  calls.push({ url, method:o.method||'GET', headers:o.headers||{}, body:String(o.body||'') });
  if(/identity\/v1\/oauth2\/token/.test(url))
    return new Response(JSON.stringify({ access_token:'tok-SECRET', expires_in:7200 }),{ status:200, headers:{ 'content-type':'application/json' } });
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME']||'';
    trading.push({ call, body:String(o.body||'') });
    if(call!=='GetAccount')throw new Error('想定外の Trading の呼び出し: '+call);
    if(acctMode==='empty')return new Response(xmlAcct([]),{ status:200 });
    if(acctMode==='fail')return new Response('<?xml version="1.0"?><GetAccountResponse><Ack>Failure</Ack><Errors><ShortMessage>No permission.</ShortMessage>'
      +'<LongMessage>You do not have permission to view this account.</LongMessage><ErrorCode>21917</ErrorCode><SeverityCode>Error</SeverityCode></Errors></GetAccountResponse>',{ status:200 });
    if(acctMode==='pages'){
      const pg=Number(/<PageNumber>(\d+)</.exec(String(o.body))[1]);
      return new Response(pg===1?xmlAcct([DEC[0],DEC[3]],true,2):xmlAcct([DEC[4],
        ENT('FeeAd','Promoted Listings - General fee','2026-12-07T01:00:00.000Z','1.50','168900000003','Ad item'),
        ENT('FeeFinalValue','Final Value Fee','2026-12-08T01:00:00.000Z','3.10','168900000004','Sold item'),
        ENT('CreditInsertion','Insertion Fee Credit','2026-12-09T01:00:00.000Z','0.28','168900000001','')],false,2),{ status:200 });
    }
    return new Response(xmlAcct(DEC),{ status:200 });
  }
  if(/discord/.test(url)){ discord.push(String(o.body||'')); return new Response(null,{ status:204 }); }
  throw new Error('想定外の通信: '+url);
};
const mkEnv=()=>makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt-SECRET' });
const H=(k)=>({ 'X-PJ-Key':k, 'content-type':'application/json' });
const get=async(env,path,key)=>(await asJson(await worker.fetch(new Request('https://x'+path,{ headers:H(key||'k') }),env,{ waitUntil(){} })));
const reset=()=>{ calls=[]; trading=[]; discord=[]; acctMode='dec'; };
const notes=async(env)=>((await env.DB.prepare(`SELECT note FROM sync_runs`).all()).results||[]).map((r)=>String(r.note||'')).join(' | ');

console.log('=== 許可リスト（GetAccount は読むだけ）===');
const TR='https://api.ebay.com/ws/api.dll';
const pass=(call,w)=>{ try{ W.assertReadOnly(TR,'POST',{ 'X-EBAY-API-CALL-NAME':call },!!w); return true; }catch(e){ return false; } };
ok(W.EBAY_READ_CALLS.indexOf('GetAccount')>=0,'GetAccount を読み取りの許可（EBAY_READ_CALLS）に足した');
ok(pass('GetAccount',false),'GetAccount は write:true なしで通る（読むだけ）');
ok(!pass('SetUserPreferences',true)&&!pass('SetStoreCategories',true)&&!pass('SetStore',true),'書き込みの呼び出しは足していない');

console.log('=== 月の区切り（太平洋時間の1日0時）===');
let r0=W.feeMonthRange('2026-12');
ok(r0.from==='2026-12-01T08:00:00.000Z'&&r0.to==='2027-01-01T08:00:00.000Z','12月：12/1 0:00 PST 〜 1/1 0:00 PST');
r0=W.feeMonthRange('2026-07');
ok(r0.from==='2026-07-01T07:00:00.000Z'&&r0.to==='2026-08-01T07:00:00.000Z','7月：夏時間（UTC−7）');
r0=W.feeMonthRange('2026-11');
ok(r0.from==='2026-11-01T07:00:00.000Z'&&r0.to==='2026-12-01T08:00:00.000Z','11月：1日は夏時間・12/1 は冬時間');
ok(W.feeMonthNow(Date.parse('2026-12-01T05:00:00Z'))==='2026-11'&&W.feeMonthNow(Date.parse('2026-12-01T09:00:00Z'))==='2026-12','今月は太平洋時間で決める');

console.log('=== 明細の種類 ===');
ok(W.feeKindOf('FeeInsertion','Insertion Fee')==='insertion'&&W.feeKindOf('FeeInsertionFixedPrice','')==='insertion','出品手数料');
ok(W.feeKindOf('SubscriptioneBayStores','Store (Basic) Subscription Fee')==='store'&&W.feeKindOf('Unknown','Store (Basic) Subscription Fee')==='store'&&W.feeKindOf('Unknown','','Basic Store subscription')==='store','ストアの月額（種類が Unknown でも説明・Memo で）');
ok(W.feeKindOf('Unknown','eBay Plus subscription')==='other','Store の語が無いサブスクリプションはそのほか');
ok(W.feeKindOf('Unknown','','','2026-12-01T10:12:00.000Z','')==='store'&&W.feeKindOf('Unknown','','','2026-12-02T07:30:00.000Z','')==='store','本番の形：種類 Unknown・説明も ItemID も無い明細が太平洋時間の1日なら、ストアの月額');
ok(W.feeKindOf('Unknown','','','2026-12-01T10:12:00.000Z','0')==='store','ItemID が 0 なら無いのと同じ');
ok(W.feeKindOf('Unknown','','Ref 12345','2026-12-01T15:24:47.494Z','0')==='store','本番の形（ItemID 0・Memo あり・説明なし・12/1）もストアの月額');
ok(W.feeSum([{ type:'Unknown', desc:'', memo:'Ref 12345', at:'2026-12-01T15:24:47.494Z', usd:30.75, item_id:'0', kind:'store' }]).types.Unknown.memo==='Ref 12345','ItemID 0 の明細は Memo をログに残す');
ok(W.feeKindOf('Unknown','','','2026-12-05T10:00:00.000Z','')==='other'&&W.feeKindOf('Unknown','','','2026-12-01T10:12:00.000Z','168900000001')==='other'&&W.feeKindOf('Unknown','Something','','2026-12-01T10:12:00.000Z','')==='other','1日でない・ItemID がある・説明がある Unknown はそのほか');
ok(W.feeKindOf('FeeAd','Promoted Listings - General fee')==='promoted'&&W.feeKindOf('','Promoted listing fee')==='promoted','プロモーテッドリスティング');
ok(W.feeKindOf('FeeFinalValue','Final Value Fee')==='other'&&W.feeKindOf('PromotionalCredit','Promotional credit')==='other','そのほか（落札手数料・販促のクレジットなど）');

console.log('=== 応答の読み取りと合計 ===');
let p=W.feeParse(xmlAcct(DEC),200);
ok(p.ok&&p.entries.length===5,'5件の明細を読んだ');
ok(p.entries[3].item_id==='168900000001'&&p.entries[3].title==='Pokemon Game Switch & More'&&p.entries[3].usd===0.28&&p.entries[3].at==='2026-12-06T03:00:00.000Z',
  'ItemID・英題（記号を戻す）・金額・日時');
let s=W.feeSum(p.entries);
ok(s.sums.insertion===0.56&&s.counts.insertion===2&&s.counts.insertion_free===2,'★★★12月の答え：出品手数料 2件・$0.56（各 $0.28）。無料枠の $0 の明細は別に数える');
ok(p.entries[0].kind==='store','★★★種類が Unknown でも、説明が Store … Subscription ならストアの月額（本番の12月と同じ）');
ok(s.sums.store===30.75&&s.counts.store===1,'★★★12月の答え：ストアの月額 $30.75');
ok(s.sums.total===31.31,'合計 $31.31');
p=W.feeParse(xmlAcct([ENT('CreditInsertion','Insertion Fee Credit','2026-12-09T01:00:00.000Z','0.28','1','')]),200);
ok(p.entries[0].usd===-0.28&&p.entries[0].kind==='insertion','払い戻し（Credit…）は差し引く');
p=W.feeParse('<GetAccountResponse><Ack>Failure</Ack><Errors><ErrorCode>931</ErrorCode><ShortMessage>Auth token is invalid.</ShortMessage><SeverityCode>Error</SeverityCode></Errors></GetAccountResponse>',200);
ok(!p.ok&&p.errors[0].code==='931','失敗とエラーの番号を読む');
const X=W.feeReqXml('2026-12-01T08:00:00.000Z','2026-12-18T00:00:00.000Z',1);
ok(/<AccountHistorySelection>BetweenSpecifiedDates<\/AccountHistorySelection>/.test(X)&&/<BeginDate>2026-12-01T08:00:00.000Z<\/BeginDate>/.test(X)
  &&/<EndDate>2026-12-18T00:00:00.000Z<\/EndDate>/.test(X)&&/<EntriesPerPage>2000<\/EntriesPerPage>/.test(X),'GetAccount の頼み方（期間・2000件ずつ）');

console.log('=== GET /ebay/fees ===');
reset();
let env=mkEnv();
await env.DB.prepare(`INSERT INTO items (updated_at,asin,cond,scope,ebay_item_id,title) VALUES ('2026-12-18T00:00:00Z','J4900000000002','new','ebay','168900000002','Title From Items')`).run();
let r=await get(env,'/ebay/fees?month=2026-12');
ok(r.body.ok===true&&r.body.month==='2026-12','12月を読めた');
ok(r.body.sums.insertion===0.56&&r.body.counts.insertion===2&&r.body.sums.store===30.75&&r.body.sums.promoted===0&&r.body.sums.other===0,
  '★★★種類ごとの合計（出品手数料 $0.56・ストアの月額 $30.75・プロモーテッド $0・そのほか $0）');
ok(r.body.counts.insertion_free===2&&r.body.insertion.length===2&&r.body.insertion[0].item_id==='168900000001'&&r.body.insertion[0].usd===0.28&&r.body.insertion[0].at_jst==='2026-12-06 12:00',
  '★★★出品手数料の一覧：ItemID・金額・日時（日本時間）。$0（無料枠）の明細は一覧に入れず件数だけ');
ok(r.body.insertion[1].title==='Title From Items','明細に英題が無いときは pj の控えの英題で埋める');
ok(r.body.store.length===1&&/Store \(Basic\) Subscription Fee/.test(r.body.store[0].desc)&&r.body.store[0].usd===30.75,'ストアの月額の明細');
ok(r.body.from==='2026-12-01T08:00:00.000Z'&&r.body.tz==='America/Los_Angeles','期間は太平洋時間の月');
const ga=trading.filter((t)=>t.call==='GetAccount');
ok(ga.length===1&&/BetweenSpecifiedDates/.test(ga[0].body),'GetAccount を1回だけ呼んだ');
ok(calls.filter((c)=>/ws\/api\.dll/.test(c.url)).every((c)=>c.headers['X-EBAY-API-CALL-NAME']==='GetAccount'),'ほかの Trading の呼び出しはしない');
const saved=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='ebay.fees.2026-12'`).first()).v);
ok(saved.sums.insertion===0.56&&saved.counts.insertion===2&&!/168900000001|Pokemon/.test(JSON.stringify(saved)),'合計だけを控える（ItemID・英題は控えに入れない）');
let nt=await notes(env);
ok(!/168900000001|Pokemon|Title From Items/.test(nt),'ログに ItemID・英題を出さない');
ok(nt.indexOf('tok-SECRET')<0,'ログにトークンを出さない');

reset(); acctMode='pages';
r=await get(env,'/ebay/fees?month=2026-12');
ok(trading.filter((t)=>t.call==='GetAccount').length===2,'明細が多いときは次のページも読む');
ok(r.body.sums.insertion===0.28&&r.body.counts.insertion===3&&r.body.sums.promoted===1.5&&r.body.sums.other===3.1&&r.body.sums.store===30.75,
  'ページをまたいで合計（払い戻しは差し引く・プロモーテッド・そのほか）');
reset(); acctMode='empty';
r=await get(env,'/ebay/fees?month=2026-12');
ok(r.body.ok===false&&r.body.error==='no_entries'&&/マネージドペイメント/.test(r.body.detail)&&/sell\.finances/.test(r.body.detail),
  '★★★明細が0件のときは理由（マネージドペイメント・Finances API には同意が要る）を返して止まる');
ok(!calls.some((c)=>/sell\/finances/.test(c.url)),'Finances API は呼ばない');
reset(); acctMode='fail';
r=await get(env,'/ebay/fees?month=2026-12');
ok(r.body.ok===false&&r.body.error==='ebay'&&/21917/.test(r.body.detail),'eBay が断ったときはエラー文を返す');
reset();
r=await get(env,'/ebay/fees?month=2026-13');
ok(r.body.error==='bad_month'&&!trading.length,'形の違う月は eBay を呼ばずに止める');
r=await get(env,'/ebay/fees?month=2099-01');
ok(r.body.error==='future'&&!trading.length,'まだ来ていない月は呼ばない');

console.log('=== 管理者だけ ===');
reset();
r=await get(env,'/ebay/fees?month=2026-12','staff-key-123');
ok(r.status===403&&!trading.length,'★★★作業者のキーで /ebay/fees は 403（eBay を呼ばない）');
r=await get(env,'/ebay/caps','staff-key-123');
ok(r.status===403,'★★★作業者のキーで /ebay/caps は 403');
r=await get(env,'/ebay/fees?month=2026-12','wrong-key');
ok(r.status===401||r.status===403,'キーが違えば通らない');

console.log('=== カテゴリの振り分け（A・B・C）===');
const G=(p,l)=>W.feeGroupOf(p,l).g;
ok(G('Video Games & Consoles:Video Games','139973')==='A','★★★Video Games & Consoles > Video Games は A');
ok(G('Collectibles:Animation Art & Merchandise:Animation Merchandise:Figures','')==='A','★★★Collectibles は A');
ok(G('Toys & Hobbies:Action Figures & Accessories:Action Figures','261068')==='B','★★★Toys & Hobbies（フィギュア）は B');
ok(G('Video Games & Consoles:Video Game Consoles','139971')==='B','★★★本体は B');
ok(G('Video Games & Consoles:Video Game Accessories:Controllers & Attachments','117042')==='B','★★★周辺機器は B');
ok(G('Video Games & Consoles > Video Games','')==='A','「 > 」区切りの道筋も読む');
ok(G('Music:CDs','')==='C'&&W.feeGroupOf('Music:CDs','').top==='Music','★★★分からない一番上のカテゴリは C（名前ごとに数える）');
ok(G('','139973')==='A'&&G('','261055')==='B'&&G('','261068')==='B'&&G('','139971')==='B','道筋が無いときはカテゴリ番号で決める');
ok(G('','999999')==='C'&&G('','')==='C','番号も分からなければ C');

console.log('=== GET /ebay/caps（eBay は呼ばない）===');
reset(); env=mkEnv();
const now=new Date().toISOString(), old=new Date(Date.now()-3*86400000).toISOString(), scan='2026-12-12T00:00:00.000Z';
const item=(n,id,seen,qty)=>env.DB.prepare(`INSERT INTO items (updated_at,asin,cond,scope,ebay_item_id,ebay_seen_at,ebay_qty,title) VALUES ('2026-12-18T00:00:00Z',?1,'new','ebay',?2,?3,?4,'t')`)
  .bind('J49000000'+String(n).padStart(5,'0'),id,seen,qty).run();
const scRow=(id,cat,path,fmt,sc)=>env.DB.prepare(`INSERT INTO store_cat (item_id,scan,title,cat,cat_path,fmt) VALUES (?1,?2,'t',?3,?4,?5)`).bind(id,sc||scan,cat,path,fmt||'FixedPriceItem').run();
await item(1,'111000000001',now,1); await scRow('111000000001','139973','Video Games & Consoles:Video Games');
await item(2,'111000000002',now,0); await scRow('111000000002','139973','Video Games & Consoles:Video Games');      // 数量0も数える
await item(3,'111000000003',now,1); await scRow('111000000003','261068','Toys & Hobbies:Action Figures & Accessories:Action Figures');
await item(4,'111000000004',now,1); await scRow('111000000004','139971','Video Games & Consoles:Video Game Consoles');
await item(5,'111000000005',now,1); await scRow('111000000005','158666','Collectibles:Animation Art & Merchandise');
await item(6,'111000000006',now,1); await scRow('111000000006','176984','Music:CDs');
await item(7,'111000000007',now,1); await env.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at) VALUES ('111000000007','139973',?1)`).bind(now).run();
await item(8,'111000000008',now,1);
await env.DB.prepare(`INSERT INTO direct_list (id,state,sku,cat,item_id,made_at,at) VALUES ('D1','added','W-4900000000008','261055','111000000008',?1,?1)`).bind(now).run();
await item(9,'111000000009',now,1); await env.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at) VALUES ('111000000009','12345',?1)`).bind(now).run();
await env.DB.prepare(`INSERT OR REPLACE INTO ebay_cat (code,name,path) VALUES ('12345','Blu-ray','Movies & TV > DVDs & Blu-ray Discs')`).run();
await item(10,'111000000010',now,1);                                                   // カテゴリが分からない
await item(11,'111000000011',old,0); await scRow('111000000011','139973','Video Games & Consoles:Video Games');   // 取り込みに出てこない（終わった）
await scRow('111000000012','139973','Video Games & Consoles:Video Games');           // SKU の形が違い items に無い（store look だけ）
await scRow('111000000013','261068','Toys & Hobbies:Action Figures','Chinese');       // オークション
await scRow('111000000014','139973','Video Games & Consoles:Video Games');           // 終わった（item_end）
await env.DB.prepare(`INSERT INTO item_end (item_id,status,src,at) VALUES ('111000000014','Ended','test',?1)`).bind(now).run();
await scRow('111000000015','139973','Video Games & Consoles:Video Games','FixedPriceItem','2026-11-01T00:00:00.000Z');   // 前の回の store look（今は出品していない）
r=await get(env,'/ebay/caps');
const c=r.body;
console.log('   A '+c.a+' B '+c.b+' C '+c.c+' / '+JSON.stringify(c.by.C));
ok(c.ok===true,'数えられた');
ok(c.a===5,'★★★A（指定カテゴリ）：Video Games 2（数量0も）・Collectibles 1・ship_cat の Video Games 1・store look だけの出品 1 ＝ 5件');
ok(c.b===3,'★★★B（全カテゴリ）：フィギュア 1・本体 1・API の下書きのカテゴリ（261055）1 ＝ 3件');
ok(c.c===3&&c.by.C['Music']===1&&c.by.C['Movies & TV']===1&&c.by.C['カテゴリが分からない']===1,'★★★C（分からない）：Music・Movies & TV（ebay_cat の道筋）・カテゴリ不明 ＝ 3件');
ok(c.auc===1,'オークションは数えない（数だけ出す）');
console.log('   items '+c.items+' scan_only '+c.scan_only+' auc '+c.auc);
ok(c.items===10&&c.scan_only===1,'取り込みに出てこない出品・終わった出品・前の回の store look は数えない');
ok(c.cap_a===10000&&c.cap_b===1000&&c.warn_b===900,'枠：A 10,000・B 1,000（知らせは 900件）');
ok(c.src.store_cat===7&&c.src.ship_cat===2&&c.src.direct_list===1&&c.src.none===1,'カテゴリをどこから取ったか');
ok(!calls.length,'★★★eBay は呼ばない（控えだけで数える）');

console.log('=== B が 900件を超えたら1回だけ知らせる ===');
reset(); env=mkEnv();
const stmts=[];
for(let n=0;n<905;n++){
  const id='2220'+String(n).padStart(8,'0');
  stmts.push(env.DB.prepare(`INSERT INTO items (updated_at,asin,cond,scope,ebay_item_id,ebay_seen_at,ebay_qty,title) VALUES ('2026-12-18T00:00:00Z',?1,'new','ebay',?2,?3,1,'t')`).bind('J4910'+String(n).padStart(9,'0'),id,now));
  stmts.push(env.DB.prepare(`INSERT INTO store_cat (item_id,scan,title,cat,cat_path,fmt) VALUES (?1,?2,'t','261068','Toys & Hobbies:Action Figures','FixedPriceItem')`).bind(id,scan));
}
await env.DB.batch(stmts);
let w=await W.jobFeeCapWatch(env,false); console.log('   '+JSON.stringify(w));
ok(w.ok&&w.b===905&&w.told===true,'★★★B が 905件（900件超え）で知らせた');
ok(discord.length===1&&/全カテゴリの枠（B）が 905件／1000件/.test(discord[0])&&/Premium/.test(discord[0]),'社内の Discord に「B 905件／1000件・Premium の検討の目安」');
w=await W.jobFeeCapWatch(env,false);
ok(w.told===false&&discord.length===1,'★★★2回めは知らせない（1回だけ）');
await env.DB.prepare(`UPDATE items SET ebay_seen_at=?1 WHERE ebay_item_id >= '222000000700'`).bind(old).run();
w=await W.jobFeeCapWatch(env,false);
ok(w.b===700&&!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.FEE_B_FLAG).first()).v,'800件を下回ったら印を外す（また超えたら知らせる）');
const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='ebay.caps.last'`).first()).v);
ok(last.b===700&&last.a===0,'数えた結果を控える（Actions から読む）');

console.log('=== Actions の印（ebay_fees YYYY-MM）===');
reset(); env=mkEnv();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,'2026-12',?2)`).bind(W.FEE_KICK,now).run();
let k=await W.jobFeesKick(env);
ok(k.ok===true&&trading.filter((t)=>t.call==='GetAccount').length===1,'印があれば、その月を1回だけ読む');
const fl=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.FEE_LAST).first()).v);
ok(fl.month==='2026-12'&&fl.sums.insertion===0.56&&fl.counts.insertion===2&&fl.sums.store===30.75,'★★★合計を控える（Actions が読んで答えと比べる）');
ok(!/168900000001|Pokemon/.test(JSON.stringify(fl)),'控え（Actions が読む）に ItemID・英題は入れない');
ok(discord.length>=1&&/出品手数料 \$0\.56（2件）/.test(discord.join('\n'))&&/ストアの月額 \$30\.75/.test(discord.join('\n'))&&/168900000001/.test(discord.join('\n')),
  '社内の Discord に合計と出品手数料の明細（ItemID つき）');
ok(!(await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.FEE_KICK).first()),'印は1回で消す');
k=await W.jobFeesKick(env);
ok(k.skip==='no_kick'&&trading.filter((t)=>t.call==='GetAccount').length===1,'印が無ければ何もしない');

console.log('=== Actions（d1-diag.mjs --ebay-fees）は合計と件数だけ出す ===');
const D=await import('../proxy-sync/d1-diag.mjs');
ok(D.feesKickSql('2026-12','2026-12-18T00:00:00Z').indexOf("'ebay.fees.kick','2026-12'")>0&&D.feesKickSql("2026-12'; DROP",'x')==='','印の SQL は YYYY-MM だけ（ほかは置かない）');
const rows=[{ k:'ebay.fees.last', v:JSON.stringify(fl), updated_at:now }];
const lines=D.feesText(rows).join('\n');
console.log(lines.split('\n').map((x)=>'   '+x).join('\n'));
ok(/2026-12/.test(lines)&&/出品手数料 \$0\.56（2件）/.test(lines)&&/ストアの月額 \$30\.75（1件）/.test(lines),'★★★Actions のログに月・種類ごとの合計と件数');
ok(!/168900000001|Pokemon|Title From Items/.test(lines),'★★★Actions のログに ItemID・英題を出さない');
ok(/まだ読んでいません/.test(D.feesText([]).join('')),'まだ読んでいないときはそう出す');

T.done();
