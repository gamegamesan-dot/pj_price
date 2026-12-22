/* Worker：手で直した出品（自動で触らない）と、アメリカの関税が高い種類（8.127・カジの依頼）

   ポーチ類（eBay カテゴリ 171831・中国製の布製ケース）は、アメリカの関税が約55%かかる。
   2026-11-30 に eBay の側で手で直した（数量0にした20件・値上げした5件）。自動の処理が元に戻さないようにする。

   ① 手で直した出品（auto_hold・ItemID で控える）
      ・控えた出品には、数量を戻すこと・売値を変えることをしない（MW 無在庫の relist／restock／up）
      ・**欠品の数量0だけは続ける**（MW に在庫が無いのに売れる、を防ぐ）
      ・登録・一覧・外すは管理者だけ
   ② 関税の高い種類（shared/dutyrule.js・⚙ dutyKinds）
      ・初期値 171831|W2000-MW-POUCH|25|55|3。⚙の行は初期値に重ねる
      ・値付け：アメリカの送料＋値上げ分 ≧ 売値×関税率＋手数料
      ・pj-sync は、数量を戻す・売値を変える前に eBay のカテゴリを確かめる（1回調べたら控える）
        - 専用の配送ポリシーで出ている行だけ、決まりの売値で戻す・直す
        - ほかのポリシーで出ている行は、自動では変えない
        - 決まりの売値が相場の上限を超えるなら、戻さない
   ③ 内容品の表（発送待ち）も、⚙の行を初期値に重ねる（行を足しても初期値が消えない） */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson, get, post, ROOT } from './lib.mjs';
import DUTY from '../shared/dutyrule.js';
import SHIPQ from '../shared/shipq.js';
import PR from '../shared/pricing.js';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker：手で直した出品と、関税の高い種類（8.127）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('hold');
/* 8.195 ⚙「相場を見ずに出す」（mwNoGate・既定オン）。この試験は「切」＝今までどおり相場の115%で止める決まりを確かめる。 */
{ const _dp=W.mwDropPlan; W.mwDropPlan=(S,r,mw,mk,over,amz,st,duty,opt)=>_dp(S,r,mw,mk,over,amz,st,duty,Object.assign({ noGate:false },opt||{})); }


/* ---- 偽の eBay ---- */
let sent=[], reads=[], notes=[], catOf={}, getFail=false, extraOf={}, getBodies=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u);
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(i.headers||{})['X-EBAY-API-CALL-NAME'], body=String(i.body||'');
    if(call==='GetItem'){
      const id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1]||'';
      reads.push(id); getBodies.push(body);
      if(getFail)return new Response('<GetItemResponse><Ack>Failure</Ack><Errors><ErrorCode>1</ErrorCode><ShortMessage>x</ShortMessage></Errors></GetItemResponse>',{status:200});
      return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item>'
        +'<PrimaryCategory><CategoryID>'+(catOf[id]||'139973')+'</CategoryID></PrimaryCategory><SKU>W-X</SKU><Quantity>1</Quantity>'
        +'<SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus>'
        +'<CurrentPrice currencyID="USD">10</CurrentPrice></SellingStatus>'+(extraOf[id]||'')+'</Item></GetItemResponse>',{status:200});
    }
    sent.push({ call, body });
    return new Response('<?xml version="1.0"?><ReviseInventoryStatusResponse><Ack>Success</Ack></ReviseInventoryStatusResponse>',{status:200});
  }
  if(/discord/.test(url)){ notes.push(JSON.parse(i.body).content||''); return new Response(null,{status:204}); }
  throw new Error('外へ出てはいけない: '+url);
};
const SET={ mwNoGate:false, fx:160, fxc:2, fee:13.6, intlFee:1.35, autoAdRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto', mwShipFee:176 };
const mkEnv=async(set)=>{
  const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({},SET,set||{}) })).run();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('fx',?1,?2)`)
    .bind(JSON.stringify({ rate:160, at:new Date().toISOString(), src:'t', got_at:new Date().toISOString() }),new Date().toISOString()).run().catch(()=>{});
  return env;
};
const mw=async(env,jan,x)=>await env.DB.prepare(
  `INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,pick,seen_at,gone_at,created_at)
   VALUES (?1,'M200',0,'NS',?2,5000,'2025/01/01','新品',?3,?4,'','即日出荷',0,'h',1,'x',?5,'x')`)
  .bind(jan,x.name||(jan+'の商品'),x.whole,x.stock,x.gone||null).run();
const mkt=async(env,jan,low)=>await env.DB.prepare(
  `INSERT INTO mw_market (jan,n,n_new,low,low_any,checked_at,created_at) VALUES (?1,3,3,?2,?2,'x','x')`).bind(jan,low).run();
const item=async(env,n,jan,x)=>await env.DB.prepare(
  `INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,ebay_ship_profile,updated_at)
   VALUES (?1,'new','ebay',?2,?3,?4,?5,?6,150,?7,'x')`)
  .bind('W'+jan,x.title||'MWの出品',ID(n),'W-'+jan,x.qty,x.price,x.prof||'W2000-MW').run();
const ID=(n)=>'2360000000'+String(n).padStart(2,'0');
const JAN=(n)=>'49023705504'+String(n).padStart(2,'0');
const api=async(env,path,body,key)=>await asJson(await worker.fetch(new Request('https://x'+path,{ method:body?'POST':'GET',
  headers:{ 'X-PJ-Key':key||'k','content-type':'application/json' }, body:body?JSON.stringify(body):undefined }),env,{}));
const row=async(env,n)=>await env.DB.prepare(`SELECT ebay_qty AS qty, ebay_price AS price FROM items WHERE ebay_item_id=?`).bind(ID(n)).first();
const S=PR.settings({ fx:160, fxc:2, fee:13.6, intlFee:1.35, adRate:6, feeTax:10, fixed:0.40, pack:150, shipCharge:15, usTaxRate:8,
  baseProfit:1000, linkRate:30, saleRate:15, targetMode:'auto' });
S.mwShipFee=176;
const base=PR.priceFor(S,Math.round(3000*1.1)+176,150,0);       // 卸値3000円の、いつもの売値と下限
const EF=(13.6+1.35)/100;                                       // 8.129 eBay の手数料率（落札手数料＋国際手数料）

console.log('=== ① 関税の高い種類の決まり（shared/dutyrule.js）===');
{
  const R=DUTY.parse('');
  const r=R['171831'];
  console.log('   '+JSON.stringify(r)+'　'+DUTY.text(r));
  ok(r&&r.policy==='W2000-MW-POUCH'&&r.ship===25&&r.rate===0.55&&r.fee===3,'★★★初期値：171831・W2000-MW-POUCH・US $25・55%・$3');
  const p=DUTY.priceOf(r,48.81), c=DUTY.check(r,p,48.81);
  console.log('   いつもの売値 $48.81 → 値上げ分 $'+c.up+'・売値 $'+p+'（送料＋値上げ分 $'+c.have+' ≧ 売値×55%＋$3 ＝ $'+c.need+'）');
  ok(p===59.58&&c.ok&&c.up===10.77,'★★★$48.81 のポーチは、値上げ分 $10.77・売値 $59.58');
  ok(25+(p-48.81)+0.005>=p*0.55+3,'★★★「送料25ドル＋値上げ分 ≧ 売値×55%＋3ドル」を満たす');
  ok(!DUTY.check(r,48.81,48.81).ok&&!DUTY.check(r,p-0.05,48.81).ok,'★★★値上げしない売値・1セントでも足りない売値は満たさない');
  ok(DUTY.priceOf(r,30)===30&&DUTY.upOf(r,30)===0&&DUTY.check(r,30,30).ok,'★★安い品（$30）は送料 $25 で足りるので値上げなし');
  ok(DUTY.priceOf(null,48.81)===48.81&&DUTY.check(null,10,10).ok,'★決まりの無い種類はそのまま');
  /* 8.129（カジの依頼）送料と値上げ分にも eBay の手数料がかかる：（25＋値上げ分）×（1−手数料率）≧ 売値×55%＋3 */
  const pe=DUTY.priceOf(r,48.81,EF), ce=DUTY.check(r,pe,48.81,EF);
  console.log('   手数料 14.95%：値上げ分 $'+ce.up+'・売値 $'+pe+'（（送料＋値上げ分）×0.8505 ＝ $'+ce.have+' ≧ $'+ce.need+'）');
  ok(pe===77.38&&ce.ok&&Math.abs(ce.up-28.57)<0.011,'★★★手数料 14.95%（13.6%＋1.35%）：$48.81 → 値上げ分 $28.57・売値 $77.38');
  ok(DUTY.priceOf(r,48.81,0.15)===77.47,'★★★手数料 15%（カジの計算）：売値 $77.47（約 $77.5・値上げ分 約 $28.7）');
  ok((25+(pe-48.81))*(1-EF)+0.005>=pe*0.55+3&&!DUTY.check(r,pe-0.05,48.81,EF).ok,'★★★式を満たす（1セントでも下げると満たさない）');
  ok(!DUTY.check(r,59.58,48.81,EF).ok,'★★手数料を入れない売値（$59.58）は満たさない');
  ok(DUTY.priceOf(r,33,EF)===33&&DUTY.priceOf(r,34,EF)>34,'★安い品（$33 まで）は、送料 $25 だけで足りる');
  ok(DUTY.never(r,0.45)&&DUTY.priceOf(r,40,0.45)===0&&!DUTY.check(r,999,40,0.45).ok,'★率と手数料率の合計が 99%以上なら、どんな売値でも満たせない');
  ok(/1−eBay の手数料 14\.95%/.test(DUTY.text(r,EF)),'★文にも手数料率を出す');
  const R2=DUTY.parse('999999|W2000-X|20|40|2\n# メモ\n171831|W2000-MW-POUCH|25|60|3');
  ok(R2['999999'].rate===0.4&&R2['171831'].rate===0.6&&Object.keys(R2).length===2,'★★★⚙の行は初期値に重ねる（足した行が増え、同じカテゴリは⚙が勝つ）');
  ok(Object.keys(DUTY.parse('999999|W2000-X|20|40|2')).sort().join()==='171831,999999','★★★行を足しても、初期値（171831）は消えない');
  ok(Object.keys(DUTY.parse('171831|||0|')).length===0,'★関税率を0にした行は「決まりなし」（初期値を止められる）');
  ok(!DUTY.parse('5|P|1|120|1')['5'],'★おかしな率（95%より上）は受けない');
  ok(DUTY.ofCat(R,'171831')===r&&DUTY.ofCat(R,'139973')===null&&DUTY.ofPolicy(R,' w2000-mw-pouch ')===r&&DUTY.samePolicy(r,'W2000-MW-POUCH')&&!DUTY.samePolicy(r,'W2000-MW'),
     '★カテゴリ番号・配送ポリシー名から引ける（大文字小文字・前後の空白は見ない）');
}

console.log('=== ② 判定（mwDropPlan）：関税の高い種類 ===');
{
  const r=DUTY.parse('')['171831'];
  const MW={ stock:5, wholesale:3000, gone_at:null }, MK={ low:400, low_any:400, n:3 };
  const need=DUTY.priceOf(r,base.price,EF), needF=DUTY.priceOf(r,base.floor,EF);
  console.log('   いつもの売値 $'+base.price+'（下限 $'+base.floor+'）→ 決まりの売値 $'+need+'（下限 $'+needF+'）');
  /* 専用のポリシーではない行：数量0からは戻さない・売値も変えない。 */
  let p=W.mwDropPlan(S,{ ebay_qty:0, ebay_price:base.price, weight_g:150 },MW,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW' });
  console.log('   '+p.why);
  ok(p.act===''&&/関税の高い種類（カテゴリ 171831）/.test(p.why)&&/W2000-MW-POUCH ではない/.test(p.why),'★★★ほかのポリシーで出ている行は、数量を戻さない');
  p=W.mwDropPlan(S,{ ebay_qty:1, ebay_price:1, weight_g:150 },MW,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW' });
  ok(p.act==='','★★★ほかのポリシーで出ている行は、売値も変えない（値上げもしない・数量0にもしない）');
  p=W.mwDropPlan(S,{ ebay_qty:1, ebay_price:base.price, weight_g:150 },null,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW' });
  ok(p.act==='zero'&&/欠品/.test(p.why),'★★★欠品の数量0は、どのポリシーでも続ける');
  /* 専用のポリシーの行：決まりの売値で判定する。 */
  p=W.mwDropPlan(S,{ ebay_qty:0, ebay_price:base.price, weight_g:150 },MW,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW-POUCH' });
  ok(p.act==='restock'&&p.to===need&&p.qty===1,'★★★専用のポリシーの行は、決まりの売値に直してから戻す（いつもの売値では戻さない）');
  p=W.mwDropPlan(S,{ ebay_qty:0, ebay_price:need, weight_g:150 },MW,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'w2000-mw-pouch' });
  ok(p.act==='relist','★★売値が決まりを満たしていれば、そのまま数量1に戻す');
  p=W.mwDropPlan(S,{ ebay_qty:1, ebay_price:base.price, weight_g:150 },MW,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW-POUCH' });
  ok(p.act==='up'&&p.to===need,'★★★出ている売値が決まりの下限を割っていたら、決まりの売値に上げる');
  p=W.mwDropPlan(S,{ ebay_qty:1, ebay_price:need, weight_g:150 },MW,MK,0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW-POUCH' });
  ok(p.act==='','★決まりを満たしていれば何もしない');
  /* 満たせない＝決まりの売値が相場の上限を超える → 出さない。相場と比べる送料はアメリカの $25。 */
  const cap=(low)=>low*1.15-25;
  const lowNg=Math.floor((need+25)/1.15)-1;
  p=W.mwDropPlan(S,{ ebay_qty:0, ebay_price:base.price, weight_g:150 },MW,{ low:lowNg, low_any:lowNg, n:3 },0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW-POUCH' });
  console.log('   相場 $'+lowNg+'（上限 $'+cap(lowNg).toFixed(2)+'）：'+p.why);
  ok(p.act===''&&/戻せません/.test(p.why),'★★★決まりの売値が相場の上限を超えるなら、戻さない（満たせない商品は出品しない）');
  p=W.mwDropPlan(S,{ ebay_qty:1, ebay_price:base.price, weight_g:150 },MW,{ low:lowNg, low_any:lowNg, n:3 },0,null,{ mwNoGate:false },{ rule:r, prof:'W2000-MW-POUCH' });
  ok(p.act==='zero','★★出ている行も、決まりの売値が相場の上限を超えるなら数量0');
  /* 決まりを渡さなければ、今までどおり。 */
  p=W.mwDropPlan(S,{ ebay_qty:0, ebay_price:base.price, weight_g:150 },MW,MK);
  ok(p.act==='relist','★★★関税の高い種類でない行は、今までどおり（数量1に戻す）');
}

console.log('=== ③ 手で直した出品を登録する ===');
const env=await mkEnv();
{
  let r=await api(env,'/hold');
  ok(r.body.ok&&r.body.n===0,'★はじめは0件');
  r=await api(env,'/hold/add',{ ids:ID(1)+'\n'+ID(2)+' '+ID(2)+'、'+ID(3)+'\nメモ 12345', note:'ポーチ 関税55%' });
  console.log('   '+JSON.stringify(r.body));
  ok(r.body.ok&&r.body.n===3&&r.body.added===3&&r.body.same===0,'★★★ItemID を貼って登録する（改行・空白・読点で区切る。重なりと短い数字は捨てる）');
  ok(r.body.unknown===3,'★pj の出品の取り込みに無い ItemID の数を返す（登録はする）');
  r=await api(env,'/hold/add',{ ids:[ID(3),ID(4)] });
  ok(r.body.added===1&&r.body.same===1,'★★同じ ItemID をもう一度登録しても増えない');
  r=await api(env,'/hold/add',{ ids:'番号なし' });
  ok(r.body.error==='no_ids','★ItemID が無ければ登録しない');
  r=await api(env,'/hold/del',{ ids:[ID(4)] });
  ok(r.body.ok&&r.body.removed===1,'★★外す');
  await mw(env,JAN(1),{ whole:3000, stock:5 });
  await item(env,1,JAN(1),{ qty:0, price:base.price, title:'HORI ポーチ' });
  r=await api(env,'/hold');
  const a=r.body.rows.filter((x)=>x.item_id===ID(1))[0], b=r.body.rows.filter((x)=>x.item_id===ID(2))[0];
  ok(r.body.n===3&&a.known&&a.sku==='W-'+JAN(1)&&a.qty===0&&a.note==='ポーチ 関税55%'&&a.prof==='W2000-MW'&&b.known===false,
     '★★一覧に、SKU・数量・売値・配送ポリシー・覚え書き。pj が知らない ItemID はそう出す');
  ok((await api(env,'/hold',null,'staff-key-123')).status===403&&(await api(env,'/hold/add',{ ids:ID(9) },'staff-key-123')).status===403
     &&(await api(env,'/hold/del',{ ids:ID(1) },'staff-key-123')).status===403,'★★★登録・一覧・外すは管理者だけ');
  ok((await asJson(await worker.fetch(new Request('https://x/hold'),env,{}))).status===401,'★鍵が無ければ見られない');
}

console.log('=== ④ 登録した出品は、数量を戻さない・売値を変えない ===');
{
  /* 1：登録済み・数量0・MW に在庫あり（今までなら数量1に戻る）
     5：登録なし・同じ条件（戻る）
     2：登録済み・出ている・卸値が上がった（今までなら値上げ）
     3：登録済み・出ている・MW で欠品（数量0は続ける） */
  await mkt(env,JAN(1),400);
  await mw(env,JAN(5),{ whole:3000, stock:5 }); await mkt(env,JAN(5),400); await item(env,5,JAN(5),{ qty:0, price:base.price });
  await mw(env,JAN(2),{ whole:9000, stock:5 }); await mkt(env,JAN(2),900); await item(env,2,JAN(2),{ qty:1, price:base.price });
  await mw(env,JAN(3),{ whole:3000, stock:0 }); await mkt(env,JAN(3),400); await item(env,3,JAN(3),{ qty:1, price:base.price });
  sent=[]; reads=[]; notes=[];
  const r=await W.jobMwDrop(env,{ approve:true });
  console.log('   '+JSON.stringify({ zero:r.zero, up:r.up, relist:r.relist, restock:r.restock, hold:r.hold }));
  ok((await row(env,1)).qty===0,'★★★登録した出品は、MW に在庫があっても数量1に戻さない');
  ok((await row(env,5)).qty===1,'★★★登録していない出品は、今までどおり数量1に戻す');
  ok((await row(env,2)).price===base.price,'★★★登録した出品は、売値を変えない（卸値が上がっても値上げしない）');
  ok((await row(env,3)).qty===0,'★★★登録した出品でも、欠品の数量0は続ける');
  ok(r.hold===2&&r.relist===1&&r.zero===1&&r.up===0,'★★数：触らなかった 2・戻した 1・数量0 1・値上げ 0');
  const body=sent.map((x)=>x.body).join('');
  ok(body.indexOf(ID(1))<0&&body.indexOf(ID(2))<0&&body.indexOf(ID(5))>=0&&body.indexOf(ID(3))>=0,'★★★eBay に送るのは、登録していない出品と、欠品の数量0だけ');
  ok(r.plan.filter((x)=>x.hold&&/手で直した出品（自動で触らない）/.test(x.why)).length===2,'★★予定の一覧に「手で直した出品（自動で触らない）」と出す');
  /* 外したら、次の回から戻る。 */
  await api(env,'/hold/del',{ ids:[ID(1)] });
  await W.jobMwDrop(env,{ approve:true });
  ok((await row(env,1)).qty===1,'★★外した出品は、次の回から自動の対象に戻る');
  /* 取り込みのたびの数量0（only:zero）は、登録の有無に関係なく動く。 */
  await env.DB.prepare(`UPDATE items SET ebay_qty=1 WHERE ebay_item_id=?`).bind(ID(3)).run();
  const z=await W.jobMwDrop(env,{ approve:true, only:'zero' });
  ok(z.zero===1&&(await row(env,3)).qty===0,'★★在庫CSV の取り込みのたびの数量0も、登録した出品に効く（売り越しを防ぐ）');
}

console.log('=== ⑤ 関税の高い種類は、数量を戻す前にカテゴリを確かめる ===');
{
  const e=await mkEnv();
  const need=DUTY.priceOf(DUTY.parse('')['171831'],base.price,EF);
  /* 11：ポーチ・ほかのポリシー・数量0（戻さない）
     12：ポーチ・専用のポリシー・数量0・いつもの売値（決まりの売値に直して戻す）
     13：ゲーム・数量0（今までどおり戻す）
     14：ポーチ・ほかのポリシー・出ている・卸値が上がった（値上げしない） */
  for(const n of [11,12,13]){ await mw(e,JAN(n),{ whole:3000, stock:5 }); await mkt(e,JAN(n),400); }
  await mw(e,JAN(14),{ whole:9000, stock:5 }); await mkt(e,JAN(14),900);
  await item(e,11,JAN(11),{ qty:0, price:base.price, prof:'W2000-MW' });
  await item(e,12,JAN(12),{ qty:0, price:base.price, prof:'W2000-MW-POUCH' });
  await item(e,13,JAN(13),{ qty:0, price:base.price, prof:'W2000-MW' });
  await item(e,14,JAN(14),{ qty:1, price:base.price, prof:'W2000-MW' });
  catOf={}; [11,12,14].forEach((n)=>{ catOf[ID(n)]='171831'; });
  /* 確認の回は eBay を呼ばない（控えが無いので、まだカテゴリが分からない）。 */
  sent=[]; reads=[];
  let r=await W.jobMwDrop(e,{});
  ok(reads.length===0&&sent.length===0,'★★★確認の回（毎時）は、eBay を1回も呼ばない');
  /* 実行の回。 */
  r=await W.jobMwDrop(e,{ approve:true });
  const q=async(n)=>await e.DB.prepare(`SELECT ebay_qty AS qty, ebay_price AS price FROM items WHERE ebay_item_id=?`).bind(ID(n)).first();
  console.log('   '+JSON.stringify({ relist:r.relist, restock:r.restock, up:r.up, duty:r.duty, reads:reads.length })+'　'+(r.plan.filter((x)=>x.duty)[0]||{}).why);
  ok((await q(11)).qty===0,'★★★ポーチ（171831）で専用のポリシーでない出品は、数量1に戻さない（11/30 に数量0にした出品）');
  ok((await q(14)).price===base.price,'★★★ポーチで専用のポリシーでない出品は、売値も変えない（11/30 に値上げした出品）');
  const x12=await q(12);
  ok(x12.qty===1&&x12.price===need,'★★★専用のポリシー（W2000-MW-POUCH）のポーチは、決まりの売値（$'+need+'）に直して戻す');
  ok((await q(13)).qty===1&&(await q(13)).price===base.price,'★★★ゲームは今までどおり（いつもの売値のまま数量1）');
  ok(r.duty===2&&r.plan.filter((x)=>x.duty&&/W2000-MW-POUCH ではない/.test(x.why)).length===2,'★★予定の一覧に、変えなかった理由を出す');
  ok(reads.slice().sort().join()===[ID(11),ID(12),ID(13),ID(14)].join(),'★★カテゴリを読むのは、数量を戻す・売値を変える出品だけ（1件ずつ・読むだけ）');
  const cached=(await e.DB.prepare(`SELECT item_id, cat FROM ship_cat ORDER BY item_id`).all()).results;
  ok(cached.length===4&&cached[0].cat==='171831','★★調べたカテゴリは控える');
  reads=[];
  await W.jobMwDrop(e,{ approve:true });
  ok(reads.length===0,'★★★2回目からは控えを見る（eBay を呼ばない）');
  ok((await q(11)).qty===0&&(await q(14)).price===base.price,'★★★何回まわっても、元に戻らない');
  /* 控えができたあとは、確認の回でも見分けられる。 */
  await e.DB.prepare(`UPDATE items SET ebay_qty=0 WHERE ebay_item_id=?`).bind(ID(13)).run();
  r=await W.jobMwDrop(e,{});
  ok(r.relist===1&&r.duty===2,'★確認の回の予定にも、ポーチは「変えない」と出る');
  /* カテゴリを確かめられなかった回は、数量を戻さない（次の回に回す）。 */
  const e2=await mkEnv();
  await mw(e2,JAN(21),{ whole:3000, stock:5 }); await mkt(e2,JAN(21),400); await item(e2,21,JAN(21),{ qty:0, price:base.price });
  getFail=true; sent=[];
  r=await W.jobMwDrop(e2,{ approve:true });
  getFail=false;
  ok(r.cat_wait===1&&r.relist===0&&sent.length===0&&/カテゴリを確かめられなかった/.test((r.plan[0]||{}).why||''),
     '★★★カテゴリを確かめられなかった回は、数量を戻さない（次の回に回す）');
  r=await W.jobMwDrop(e2,{ approve:true });
  ok(r.relist===1,'★★次の回に確かめられたら戻す');
  /* ⚙で決まりを止めた種類は、カテゴリを確かめない（今までどおり）。 */
  const e3=await mkEnv({ dutyKinds:'171831|||0|' });
  await mw(e3,JAN(31),{ whole:3000, stock:5 }); await mkt(e3,JAN(31),400); await item(e3,31,JAN(31),{ qty:0, price:base.price });
  catOf[ID(31)]='171831'; reads=[];
  r=await W.jobMwDrop(e3,{ approve:true });
  ok(r.relist===1&&reads.length===0,'★⚙で決まりを止めたら、今までどおり（カテゴリも読まない）');
}

console.log('=== ⑥ 内容品の表：⚙の行を初期値に重ねる（行を足しても初期値が消えない）===');
{
  const k0=SHIPQ.kindsOf('');
  const k=SHIPQ.kindsOf('171831|Fabric pouch (No battery)|4202.92.3131|China|0|');
  console.log('   '+Object.keys(k).sort().join(' '));
  ok(Object.keys(k0).sort().join()==='139973,261055,261068,cart','★空なら初期値の4つ');
  ok(Object.keys(k).sort().join()==='139973,171831,261055,261068,cart','★★★ポーチの行を足しても、初期値の4つは残る');
  ok(k['171831'].hs==='4202.92.3131'&&k['171831'].origin==='China'&&k['139973'].name===k0['139973'].name&&k['261068'].hs==='9503.00.0090',
     '★★★足した行も、初期値の行も、中身が読める');
  const k2=SHIPQ.kindsOf('139973|Video game (Nintendo Switch, No battery)|9504.50.0000|Japan|0|');
  ok(k2['139973'].hs==='9504.50.0000'&&k2['139973'].origin==='Japan'&&Object.keys(k2).length===4,'★★同じ種類の行は⚙が勝つ（初期値を書き換えられる）');
  const k3=SHIPQ.kindsOf('261068|\n# メモ');
  ok(!k3['261068']&&Object.keys(k3).length===3,'★内容品名を空にした行は、その種類を未登録に戻す');
  /* 判定：ポーチの行を足したあとも、ゲームは「内容品の表が未登録」にならない。 */
  const cfg=SHIPQ.cfgOf({ shipKinds:'171831|Fabric pouch (No battery)|4202.92.3131|China|0|' });
  const g=SHIPQ.judge({ country:'US', service:'Economy', weight_g:300, lines:[{ sku:'W-4902370550467', cat:'139973', qty:1, usd:30 }] },cfg);
  const po=SHIPQ.judge({ country:'US', service:'Economy', weight_g:300, lines:[{ sku:'W-4902370550468', cat:'171831', qty:1, usd:48.81 }] },cfg);
  ok(g.state==='ready'&&!/未登録/.test(g.why),'★★★ポーチの行を足したあとも、ゲームの注文は「内容品の表が未登録」にならない');
  ok(po.state==='ready'&&po.items[0].hs==='4202.92.3131'&&po.hs_missing===false,'★★足したポーチの行も引ける');
}

console.log('=== ⑦ 表が無い D1・作り ===');
{
  const { worker:w2, T:W2 }=await loadWorker('hold-notable');
  const e=await mkEnv(); e.DB._db.exec('DROP TABLE auto_hold');
  await mw(e,JAN(41),{ whole:3000, stock:5 }); await mkt(e,JAN(41),400); await item(e,41,JAN(41),{ qty:0, price:base.price });
  const r=await W2.jobMwDrop(e,{ approve:true });
  ok(r.ok&&r.relist===1,'★★表が無い D1 でも、MW 無在庫の処理は今までどおり動く');
  const l=(await asJson(await w2.fetch(get('/hold'),e,{}))).body;
  ok(l.error==='no_table'&&/migrate-0083-auto-hold\.sql/.test(l.detail),'★一覧は「表がありません」と返す');
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  const mig=fs.readFileSync(ROOT+'/proxy-sync/migrate-0083-auto-hold.sql','utf8');
  const sch=fs.readFileSync(ROOT+'/proxy-sync/schema.sql','utf8');
  const body=(s)=>/CREATE TABLE IF NOT EXISTS auto_hold \(([\s\S]*?)\);/.exec(s)[1].replace(/\s+/g,' ').trim();
  ok(body(mig)===body(sch)&&mig.indexOf('%')<0&&!/\b(UPDATE|DELETE|DROP|INSERT)\b/i.test(mig.replace(/^--.*$/gm,'')),'★★移行ファイルは表を足すだけ（schema.sql と同じ形）');
  ok(/"auto_hold"/.test(/const SCHEMA_TABLES = \[[\s\S]*?\];/.exec(src)[0])&&/\["auto_hold", "migrate-0083-auto-hold\.sql"\]/.test(src),'★表の一覧と直し方に載せる');
  ok(/import DUTYRULE from "\.\.\/shared\/dutyrule\.js"/.test(src),'★決まりは shared/dutyrule.js の1か所を読む');
  const sw=fs.readFileSync(ROOT+'/sw.js','utf8'), html=fs.readFileSync(ROOT+'/index.html','utf8');
  ok(/'\.\/shared\/dutyrule\.js'/.test(sw)&&/<script src="\.\/shared\/dutyrule\.js"><\/script>/.test(html),'★画面も同じファイルを読む（オフラインの控えにも入れる）');
}
console.log('=== ⑧ Actions から登録する・様子を見る（d1-diag）===');
{
  const e=await mkEnv();
  const ids=DIAG.itemIdsOf('960227517156 960221082059\n880150570230、960221082059 12345 abc');
  ok(ids.join()==='960227517156,960221082059,880150570230','★★ItemID（9〜14桁）だけを拾う（重なり・短い数字は捨てる）');
  const sql=DIAG.holdAddSql(ids,"Actions から登録';DROP TABLE x",'2026-11-30T05:00:00.000Z');
  ok(!/;|DROP TABLE x'/.test(sql.replace(/ ON CONFLICT.*$/,'').replace(/'[^']*'/g,'')),'★★★覚え書きに記号を入れても、文を壊さない');
  e.DB._db.exec(sql); e.DB._db.exec(sql);
  const n=(await e.DB.prepare(`SELECT COUNT(*) AS n FROM auto_hold`).first()).n;
  ok(n===3,'★★★登録できる（2回流しても増えない）');
  await mw(e,JAN(51),{ whole:3000, stock:5 });
  await e.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,ebay_ship_profile,updated_at)
    VALUES ('W1','new','ebay','秘密の商品名','880156309277','W-1',1,32.5,150,'W2000-MW-POUCH','x')`).run();
  await e.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at) VALUES ('880156309277','171831','x')`).run();
  const q=(sql)=>{ try{ return { ok:true, rows:e.DB._db.prepare(sql).all() }; }catch(err){ return { ok:false, rows:[], err:String(err.message) }; } };
  const ck=DIAG.itemCheckRows(q,['880156309277','960227517156','111111111']);
  const rows=ck.rows;
  ok(ck.ok&&!Object.values(DIAG.itemCheckSqls(['1','2'])).some((x)=>/UNION|SELECT '1' AS id/.test(x)),'★★★D1 の「並べられる数」の制限に当たらない形（UNION ALL を使わない・表ごとに IN で読む）');
  const lines=DIAG.itemCheckText(rows);
  lines.forEach((l)=>console.log('   '+l));
  ok(/^880156309277 \| 登録なし \| 数量 1 \| \$32\.50 \| W2000-MW-POUCH \| カテゴリ 171831$/.test(lines[0]),'★★★出品の様子：登録・数量・売値・配送ポリシー・カテゴリ');
  ok(/^960227517156 \| 自動で触らない \| pj の出品の取り込みにありません/.test(lines[1])&&/登録なし/.test(lines[2]),'★★登録した出品・pj が知らない出品もそう出す');
  ok(!/秘密の商品名/.test(lines.join('')),'★★★商品名は出さない（公開のログ）');
  const wf=fs.readFileSync(ROOT+'/.github/workflows/deploy-pj-sync.yml','utf8');
  ok(/hold_add:/.test(wf)&&/item_check:/.test(wf)&&/HOLD_ADD: \$\{\{ inputs\.hold_add \}\}/.test(wf)&&/node d1-diag\.mjs --hold-add$/m.test(wf)
     &&/node d1-diag\.mjs --item-check$/m.test(wf),'★★Actions の入力（hold_add・item_check）から、環境変数で渡す（コマンドの文に直に入れない）');
}
console.log('=== ⑨ 出品の様子を見る（Actions の印 → 15分ごとの回・読むだけ）===');
{
  const e=await mkEnv();
  /* 61：配送ポリシーを変えた6件の形（W2000-MW-POUCH・数量1・売値が決まりの下限を割る）
     62：一括編集で変えられなかった7件の形（ビジネスポリシーを使っていない・数量0・在庫切れでも残す・検索から隠す）
     63：登録済み・数量0 */
  for(const n of [61,62,63]){ await mw(e,JAN(n),{ whole:3000, stock:5 }); await mkt(e,JAN(n),400); }
  await item(e,61,JAN(61),{ qty:1, price:base.price, prof:'W2000-MW-POUCH' });
  await item(e,62,JAN(62),{ qty:0, price:base.price, prof:'' });
  await item(e,63,JAN(63),{ qty:0, price:base.price, prof:'W2000-MW' });
  await api(e,'/hold/add',{ ids:[ID(63)] });
  catOf[ID(61)]='171831'; catOf[ID(62)]='171831'; catOf[ID(63)]='171831';
  extraOf[ID(61)]='<SellerProfiles><SellerShippingProfile><ShippingProfileName>W2000-MW-POUCH</ShippingProfileName></SellerShippingProfile></SellerProfiles><ListingType>FixedPriceItem</ListingType><BestOfferDetails><BestOfferEnabled>true</BestOfferEnabled></BestOfferDetails>';
  /* 12/23 Item specifics（Brand・原産国）。61 は Country of Origin、62 は Country/Region of Manufacture だけ。 */
  extraOf[ID(61)]+='<ItemSpecifics><NameValueList><Name>Brand</Name><Value>Keys Factory</Value></NameValueList><NameValueList><Name>Country of Origin</Name><Value>Japan</Value></NameValueList></ItemSpecifics>';
  extraOf[ID(62)]='<ItemSpecifics><NameValueList><Name>Country/Region of Manufacture</Name><Value>China</Value></NameValueList></ItemSpecifics><OutOfStockControl>true</OutOfStockControl><HideFromSearch>true</HideFromSearch><ReasonHideFromSearch>OutOfStock</ReasonHideFromSearch><ListingType>FixedPriceItem</ListingType>';
  /* 印を置く（d1-diag と同じ文）→ 15分ごとの回が拾う。 */
  e.DB._db.exec(DIAG.itemLookKickSql([ID(61),ID(62),ID(63),'999999999'],'2026-11-30T06:00:00.000Z'));
  sent=[]; reads=[]; getBodies=[];
  const o=await W.jobItemLookKick(e);
  const again=await W.jobItemLookKick(e);
  ok(o.ok&&o.rows.length===4&&again.skip==='no_kick','★★印があれば1回だけ見る（印は消す）');
  ok(sent.length===0,'★★★eBay に書き込まない（読むだけ）');
  const need=DUTY.priceOf(DUTY.parse('')['171831'],base.price,EF), needF=DUTY.priceOf(DUTY.parse('')['171831'],base.floor,EF);
  const r61=o.rows[0], r62=o.rows[1], r63=o.rows[2];
  ok(r61.eb.prof==='W2000-MW-POUCH'&&r61.eb.profiles&&r61.eb.bo&&r61.pj.p0===base.price&&r61.pj.pr===need&&r61.pj.pf===needF
     &&r61.pj.act==='up'&&r61.pj.to===need,'★★★ポリシーを変えた出品：いつもの売値・決まりの売値と下限・次の回は値上げ（→ 決まりの売値）');
  ok(r62.eb.profiles===false&&r62.eb.prof===''&&r62.eb.oos&&r62.eb.hide&&r62.eb.hide_why==='OutOfStock'&&r62.pj.act===''&&r62.pj.duty==='policy',
     '★★★変えられなかった出品：ビジネスポリシーを使っていない・在庫切れでも残す・検索から隠す。次の回は何もしない（ポリシーが専用のものではない）');
  ok(r63.held&&r63.pj.act==='',`★登録済みの出品も、決まりで何もしない（ポリシーが専用のものではない）`);
  ok(r62.pj.p0===base.price&&r62.pj.pr===need&&r62.pj.pf===needF,'★★ポリシーが専用のものでない出品にも、いつもの売値と決まりの売値を出す（ポリシーを変えたときの目安）');
  ok(!o.rows[3].known&&o.rows[3].eb,'★pj が知らない出品も、eBay の様子は出す');
  ok(getBodies.length>0&&getBodies.every((b)=>/<IncludeItemSpecifics>true<\/IncludeItemSpecifics>/.test(b)),'★★★12/23 出品の様子を見るときは Item specifics も読む（GetItem・読むだけ）');
  ok(r61.eb.brand==='Keys Factory'&&r61.eb.origin==='Japan'&&r62.eb.brand===''&&r62.eb.origin==='China'&&r62.eb.origin_mfr==='China'&&r63.eb.origin==='',
     '★★★12/23 Brand と原産国（Country of Origin、無ければ Country/Region of Manufacture）を控える');
  const saved=(await e.DB.prepare(`SELECT v FROM sync_state WHERE k='item.look.last'`).first()).v;
  const lines=DIAG.itemLookText(saved);
  lines.forEach((l)=>console.log('   '+l));
  ok(/ポリシー W2000-MW-POUCH/.test(lines[1])&&/次の回：値上げ → \$/.test(lines[1])&&/決まりの売値 \$/.test(lines[1]),'★★出す文：ポリシー・決まりの売値・次の回の動き');
  ok(/ビジネスポリシーを使っていない/.test(lines[2])&&/在庫切れでも残す/.test(lines[2])&&/検索から隠す（OutOfStock）/.test(lines[2])&&/何もしない（ポリシーが専用のものではない）/.test(lines[2]),
     '★★★出す文：変えられなかった理由の手がかり（ビジネスポリシー・在庫切れでも残す・検索から隠す）');
  ok(!/W-4902|MWの出品|wholesale|卸値|¥/.test(saved+lines.join('')),'★★★控え・ログに、SKU・商品名・仕入れ値を出さない');
  ok(/'item\.look\.kick'/.test(DIAG.itemLookKickSql(['1234567890'],'x'))&&/ITEM_KICK: \$\{\{ !inputs\.dry_run \}\}/.test(fs.readFileSync(ROOT+'/.github/workflows/deploy-pj-sync.yml','utf8'))
     &&/jobItemLookKick\(env\)/.test(fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8')),'★印は Actions（dry_run でないとき）が置き、15分ごとの回が拾う');
}
T.done();
