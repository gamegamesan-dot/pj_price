/* Worker：関税の高い種類の出品の配送ポリシーを書き換える（8.131・カジの依頼）

   eBay の一括編集で W2000-MW-POUCH に変えられなかった7件を、pj-sync から1件ずつ変える。
   ・Actions の ship_policy が印を置き、15分ごとの回が1回だけ拾う。dry_run なら下見だけ（eBay に書き込まない）
   ・変えるのは関税の高い種類（⚙ dutyKinds）のカテゴリの出品だけ。行き先はその種類の配送ポリシー
   ・送るのは ReviseFixedPriceItem の SellerProfiles／SellerShippingProfile だけ（売値・数量・題名・写真は送らない）
   ・ポリシーの番号は、そのポリシーで出ている自分の出品を GetItem で読んで知る
   ・結果（変えた／予定／もう変わっている／対象外／eBay のエラー）を控える。手で直した出品の登録は変えない */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, ROOT } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker：関税の高い種類の出品の配送ポリシーを書き換える（8.131）');
const ok=T.ok;
const { T:W }=await loadWorker('shippol');
/* ---- 偽の eBay ---- */
let listing={}, revs=[], reads=[], refuse={};
const item=(id,cat,prof,pid)=>{ listing[id]={ cat, prof, pid }; };
globalThis.fetch=async(u,i)=>{
  const url=String(u);
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(i.headers||{})['X-EBAY-API-CALL-NAME'], body=String(i.body||'');
    const id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1]||'';
    if(call==='GetItem'){
      reads.push(id);
      const L=listing[id];
      if(!L)return new Response('<GetItemResponse><Ack>Failure</Ack><Errors><ErrorCode>17</ErrorCode><ShortMessage>Item not found</ShortMessage></Errors></GetItemResponse>',{status:200});
      return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item><PrimaryCategory><CategoryID>'+L.cat+'</CategoryID></PrimaryCategory>'
        +'<Quantity>0</Quantity><SellingStatus><QuantitySold>0</QuantitySold><ListingStatus>Active</ListingStatus><CurrentPrice currencyID="USD">55.55</CurrentPrice></SellingStatus>'
        +(L.prof?('<SellerProfiles><SellerShippingProfile><ShippingProfileID>'+L.pid+'</ShippingProfileID><ShippingProfileName>'+L.prof+'</ShippingProfileName></SellerShippingProfile></SellerProfiles>'):'')
        +'</Item></GetItemResponse>',{status:200});
    }
    if(call==='ReviseFixedPriceItem'){
      revs.push({ id, body });
      if(refuse[id])return new Response('<ReviseFixedPriceItemResponse><Ack>Failure</Ack><Errors><SeverityCode>Error</SeverityCode><ErrorCode>21916250</ErrorCode>'
        +'<ShortMessage>'+refuse[id]+'</ShortMessage><LongMessage>'+refuse[id]+'（詳しく）</LongMessage></Errors></ReviseFixedPriceItemResponse>',{status:200});
      const pid=(/<ShippingProfileID>(\d+)<\/ShippingProfileID>/.exec(body)||[])[1];
      const name=(/<ShippingProfileName>([^<]+)<\/ShippingProfileName>/.exec(body)||[])[1];
      listing[id].prof=name; listing[id].pid=pid;
      return new Response('<ReviseFixedPriceItemResponse><Ack>Warning</Ack><Errors><SeverityCode>Warning</SeverityCode><ErrorCode>21917091</ErrorCode>'
        +'<ShortMessage>Requested StartPrice and Quantity revision is redundant.</ShortMessage></Errors></ReviseFixedPriceItemResponse>',{status:200});
    }
    throw new Error('呼んではいけない eBay の呼び出し: '+call);
  }
  if(/discord/.test(url))return new Response(null,{status:204});
  throw new Error('外へ出てはいけない: '+url);
};
const mkEnv=async(set)=>{
  const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt' });
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,'x')`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:Object.assign({ fee:13.6, intlFee:1.35 },set||{}) })).run();
  return env;
};
const row=async(env,id,prof,qty)=>await env.DB.prepare(
  `INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,weight_g,ebay_ship_profile,updated_at)
   VALUES (?1,'new','ebay','秘密の商品名',?2,?3,?4,55.55,150,?5,'x')`).bind('W'+id,id,'W-49'+id.slice(-11),qty||0,prof).run();

/* 7件の形（W2000・W2000-MW）＋ すでに POUCH の出品（番号を知る元）＋ ポーチでない出品 */
const SEVEN=['960227517156','960221082059','960250437893','960242614129','168889476506','168878819177','168878819176'];
const env=await mkEnv();
for(const id of SEVEN){ item(id,'171831',id==='960250437893'?'W2000-MW':'W2000','5551'+id.slice(-3)); await row(env,id,id==='960250437893'?'W2000-MW':'W2000'); }
item('880150570230','171831','W2000-MW-POUCH','777888999'); await row(env,'880150570230','W2000-MW-POUCH');
item('123456789012','139973','W2000-MW','5550000'); await row(env,'123456789012','W2000-MW');
await env.DB.prepare(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES ('960227517156','x','x','x')`).run();

console.log('=== ① 下見（dry_run）：eBay に書き込まない ===');
{
  env.DB._db.exec(DIAG.shipPolKickSql(SEVEN.concat(['880150570230','123456789012','999999999999']),true,'2026-11-30T07:00:00.000Z'));
  revs=[]; reads=[];
  const o=await W.jobShipPolicyKick(env);
  const again=await W.jobShipPolicyKick(env);
  console.log('   '+JSON.stringify(o.n));
  ok(o.ok&&o.dry===true&&again.skip==='no_kick','★★印は1回だけ拾う。"dry:" なら下見');
  ok(revs.length===0,'★★★下見では eBay に書き込まない');
  ok(o.n.plan===7&&o.n.same===1&&o.n.skip===1&&o.n.fail===1,'★★★7件は「変える予定」・POUCH の出品は「もう変わっている」・ポーチでない出品は対象外・無い出品は「変えられなかった」');
  ok(o.rows.filter((x)=>x.act==='plan').every((x)=>x.to==='W2000-MW-POUCH'&&/^W2000(-MW)?$/.test(x.from)),'★★行き先は W2000-MW-POUCH、元は W2000／W2000-MW');
  const lines=DIAG.shipPolText((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='ship.policy.last'`).first()).v);
  lines.slice(0,3).forEach((l)=>console.log('   '+l));
  ok(/下見（eBay に書き込んでいません）/.test(lines[0])&&/変える予定/.test(lines[1])&&/W2000 → W2000-MW-POUCH/.test(lines[1]),'★★結果の文：下見であること・元と行き先');
}

console.log('=== ② 書き換える ===');
{
  refuse['168878819176']='The shipping policy cannot be applied to this listing';
  env.DB._db.exec(DIAG.shipPolKickSql(SEVEN,false,'2026-11-30T07:15:00.000Z'));
  revs=[]; reads=[];
  const o=await W.jobShipPolicyKick(env);
  console.log('   '+JSON.stringify(o.n));
  ok(o.dry===false&&revs.length===7&&o.n.done===6&&o.n.fail===1,'★★★7件を1件ずつ書き換える（eBay が断った1件は「変えられなかった」）');
  const b=revs[0].body;
  ok(/<ShippingProfileID>777888999<\/ShippingProfileID>/.test(b)&&/<ShippingProfileName>W2000-MW-POUCH<\/ShippingProfileName>/.test(b),
     '★★★ポリシーの番号は、W2000-MW-POUCH で出ている自分の出品から知る（コードに書かない）');
  ok(revs.every((r)=>!/StartPrice|Quantity|Title|PictureDetails|Description|ListingDetails/.test(r.body)),'★★★送るのは配送ポリシーだけ（売値・数量・題名・写真・説明は送らない）');
  const f=o.rows.filter((x)=>x.act==='fail')[0];
  ok(f.id==='168878819176'&&/eBay が断りました：21916250 \/ The shipping policy cannot be applied/.test(f.why),'★★★eBay が断った理由をそのまま控える（変えられない原因が分かる）');
  ok(o.rows.filter((x)=>x.act==='done').every((x)=>/^変えました（eBay の注意：21917091/.test(x.why)),'★eBay の注意（Warning）は「変えた」に添える（失敗にはしない）');
  const p=(await env.DB.prepare(`SELECT ebay_ship_profile AS p FROM items WHERE ebay_item_id='960221082059'`).first()).p;
  const p2=(await env.DB.prepare(`SELECT ebay_ship_profile AS p FROM items WHERE ebay_item_id='168878819176'`).first()).p;
  ok(p==='W2000-MW-POUCH'&&p2==='W2000','★★D1 の控えも、変えた出品だけ W2000-MW-POUCH にする');
  const h=(await env.DB.prepare(`SELECT COUNT(*) AS n FROM auto_hold`).first()).n;
  const q=(await env.DB.prepare(`SELECT SUM(ebay_qty) AS q FROM items`).first()).q;
  ok(h===1&&q===0,'★★★手で直した出品の登録も、数量も変えない');
  /* もう一度流しても、書き込まない。 */
  delete refuse['168878819176'];
  env.DB._db.exec(DIAG.shipPolKickSql(SEVEN.slice(0,2),false,'x'));
  revs=[];
  const o2=await W.jobShipPolicyKick(env);
  ok(o2.n.same===2&&revs.length===0,'★★もう変わっている出品には書き込まない');
}

console.log('=== ③ 対象外・番号が分からない・上限 ===');
{
  const e=await mkEnv({ dutyKinds:'171831|||0|' });
  for(const id of SEVEN.slice(0,2)) await row(e,id,'W2000');
  e.DB._db.exec(DIAG.shipPolKickSql(SEVEN.slice(0,2),false,'x'));
  revs=[];
  let o=await W.jobShipPolicyKick(e);
  ok(o.n.skip===2&&revs.length===0,'★★★⚙で関税の高い種類から外したカテゴリは、書き換えない');
  const e2=await mkEnv();
  item('333333333333','171831','W2000','1'); await row(e2,'333333333333','W2000');
  e2.DB._db.exec(DIAG.shipPolKickSql(['333333333333'],false,'x'));
  revs=[];
  o=await W.jobShipPolicyKick(e2);
  ok(o.n.fail===1&&/番号が分かりません/.test(o.rows[0].why)&&revs.length===0,'★★W2000-MW-POUCH で出ている出品が無ければ、番号が分からないので書き換えない');
  ok(DIAG.itemIdsOf(Array.from({length:60},(_,k)=>String(100000000000+k)).join(' ')).length===60,'（60件を拾える）');
  const ids60=Array.from({length:60},(_,k)=>String(100000000000+k));
  e2.DB._db.exec(DIAG.shipPolKickSql(ids60,true,'x')); reads=[];
  o=await W.jobShipPolicyKick(e2);
  ok(o.rows.length===40,'★1回に見るのは40件まで');
}

console.log('=== ④ 作り ===');
{
  const src=fs.readFileSync(ROOT+'/proxy-sync/worker.js','utf8');
  const wf=fs.readFileSync(ROOT+'/.github/workflows/deploy-pj-sync.yml','utf8');
  ok(/jobShipPolicyKick\(env\)/.test(src)&&/const EBAY_WRITE_CALLS = \["ReviseFixedPriceItem", "ReviseInventoryStatus"\];/.test(src),'★★書き込みの呼び出しは今までの2つのまま（新しい呼び出しは足していない）');
  ok(/ship_policy:/.test(wf)&&/SHIP_POLICY: \$\{\{ inputs\.ship_policy \}\}/.test(wf)&&/SHIP_POLICY_DRY: \$\{\{ inputs\.dry_run \}\}/.test(wf)&&/node d1-diag\.mjs --ship-policy$/m.test(wf),
     '★★Actions の入力から環境変数で渡す。dry_run なら下見');
  const saved=JSON.stringify((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='ship.policy.last'`).first()).v);
  ok(!/秘密の商品名|W-49/.test(saved),'★★★控えに商品名・SKU を出さない（Actions のログは公開）');
}
T.done();
