/* 8.242 MW で仕入れて Amazon で売れた品の販売結果（shared/mwresults.js・proxy-sync/results-feed.mjs）

   ・対象：MW の仕入れ（mw_buy の印がある ASIN の SKU・SKU の印が MW）だけ・Amazon の売上（kind='sale'）で発送済みだけ
     キャンセル・返送・MCF・eBay・未発送・MW 以外は入れない
   ・同じ ASIN・同じ仕入日を1件にまとめ、注文を並べる。差額＝売れた値段−手数料−仕入原価
   ・仕入原価・売れた値段・手数料が出せない行は、理由つきで別の一覧
   ・外へ出す形に注文番号を入れない
   ・LP のリポジトリには results-feed 枝の data/results-feed.json と img/res/<ASIN>.jpg だけ（main は断る）
   **この試験は GitHub も D1 も本当には呼ばない**（通信はすべて作り物）。 */
import { harness, ROOT } from './lib.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';
const T=harness('販売結果（8.242・計算と LP の枝）');
const ok=T.ok;
const req=createRequire(import.meta.url);
const M=req(path.join(ROOT,'shared/mwresults.js'));
const F=await import(path.join(ROOT,'proxy-sync/results-feed.mjs'));

const OID={ a:'503-1111111-0000001', b:'503-1111111-0000002', c:'503-1111111-0000003', d:'503-1111111-0000004',
  e:'503-1111111-0000005', f:'503-1111111-0000006', g:'503-1111111-0000007', h:'503-1111111-0000008', i:'503-1111111-0000009',
  j:'503-1111111-0000010', k:'503-1111111-0000011', l:'503-1111111-0000012', m:'503-1111111-0000013', n:'503-1111111-0000014' };
const O=(id,sku,asin,status,amount,at,extra)=>Object.assign({ order_id:id, line_id:'L'+id.slice(-2), sku, asin, cond:'new', qty:1,
  amount, ordered_at:at, status, kind:'sale', sales_channel:'Amazon.co.jp', seller_order_id:'' }, extra||{});
const SK=(sku,asin,prefix,src,day,cost,jan,title)=>({ seller_sku:sku, asin, cond:'new', prefix, buy_src:src, jan:jan||'', purchased_on:day, cost, title:title||'' });
const data=()=>({
  since:'2026-10-15', at:'2026-12-18T00:00:00Z',
  settings:{ mwAmzFeeGame:15, mwAmzFeeHobby:10, amzFeeRate:15, mwFbaShipS:290, mwFbaStoreS:10, mwFbaShipM:420, mwFbaStoreM:13, mwFbaSizeGame:'s', mwFbaSizeHobby:'m' },
  skus:[
    SK('mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','mwgame','mw','2026-11-06',5500,'4900000000011'),
    SK('hobby-20261124-N-B0BBBBBBB2-3300','B0BBBBBBB2','hobby','other','2026-11-24',3300,''),
    SK('hobby-20261018-N-B0BBBBBBB2-2000','B0BBBBBBB2','hobby','other','2026-10-18',2000,''),
    SK('hobby-20261120-N-B0CCCCCCC3-1000','B0CCCCCCC3','hobby','other','2026-11-20',1000,''),
    SK('game-20261127-N-B0DDDDDDD4-0','B0DDDDDDD4','game','other','2026-11-27',0,''),
    SK('toy-20261127-N-B0EEEEEEE5-3432','B0EEEEEEE5','toy','other','2026-11-27',3432,''),
    SK('game-20261127-N-B0FFFFFFF6-4000','B0FFFFFFF6','game','other','2026-11-27',4000,'4900000000066'),
    SK('game-20261020-N-B0GGGGGGG7-2500','B0GGGGGGG7','game','other','2026-10-20',2500,'4900000000073'),
  ],
  buy:[ { jan:'4900000000028', asin:'B0BBBBBBB2', name:'S.H.Figuarts テスト', kishu:'figure', cond:'新品', at:'2026-11-23T03:00:00Z', created_at:'2026-11-23T03:00:00Z' },
        { jan:'4900000000042', asin:'', name:'テスト ぬいぐるみ ヨッシー', kishu:'plushtoy', at:'2026-11-26T03:00:00Z', created_at:'2026-11-26T03:00:00Z' },
        { jan:'4900000000035', asin:'B0DDDDDDD4', name:'原価なしのゲーム', kishu:'NS', at:'2026-11-26T03:00:00Z' } ],
  amz:[ { jan:'4900000000011', asin:'B0AAAAAAA1', name:'MARVEL テスト DX', fee_ref:1136, fee_fba:318, fee_base:7576, fee_at:'2026-12-01T00:00:00Z', size_tier:'s' },
        { jan:'4900000000028', asin:'B0BBBBBBB2', name:'S.H.Figuarts テスト（Amazon）', fee_ref:750, fee_fba:433, fee_base:7500, fee_at:'2026-11-08T00:00:00Z', size_tier:'m' },
        { jan:'4900000000042', asin:'B0EEEEEEE5', name:'', fee_ref:0, fee_fba:0, fee_base:0 } ],
  jan_map:[],
  stock:[ { jan:'4900000000011', name:'MW の名前', kishu:'NS', cond:'新品' },
          { jan:'4900000000066', name:'在庫CSV のゲーム', kishu:'P5', cond:'新品', first_at:'2026-10-25T01:00:00Z' },
          { jan:'4900000000073', name:'前から持っていたゲーム', kishu:'NS', cond:'新品', first_at:'2026-10-25T01:00:00Z' } ],
  img:[ { jan:'4900000000028', url:F.IMG_HOST+'i/20261120/x.jpg' }, { jan:'4900000000011', url:'https://evil.example/x.jpg' } ],
  orders:[
    O(OID.a,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Shipped',7576,'2026-11-29T01:00:00Z'),
    O(OID.b,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Shipped',7576,'2026-12-09T01:00:00Z'),
    O(OID.c,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Pending',0,'2026-12-12T01:00:00Z'),
    O(OID.d,'hobby-20261124-N-B0BBBBBBB2-3300','B0BBBBBBB2','Shipped',7500,'2026-12-10T05:00:00Z'),
    O(OID.e,'hobby-20261018-N-B0BBBBBBB2-2000','B0BBBBBBB2','Shipped',6000,'2026-11-01T05:00:00Z'),
    O(OID.f,'hobby-20261120-N-B0CCCCCCC3-1000','B0CCCCCCC3','Shipped',4000,'2026-12-01T05:00:00Z'),
    O(OID.g,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Canceled',0,'2026-12-08T01:00:00Z',{ qty:0 }),
    O(OID.h,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Shipped',0,'2026-12-03T01:00:00Z',{ kind:'removal', sales_channel:'Non-Amazon' }),
    O(OID.i,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Shipped',0,'2026-12-04T01:00:00Z',{ kind:'mcf', seller_order_id:'PJ-1' }),
    O(OID.j,'game-20261127-N-B0DDDDDDD4-0','B0DDDDDDD4','Shipped',5000,'2026-12-05T01:00:00Z'),
    O(OID.k,'toy-20261127-N-B0EEEEEEE5-3432','B0EEEEEEE5','Shipped',0,'2026-12-05T02:00:00Z'),
    O(OID.l,'toy-20261127-N-B0EEEEEEE5-3432','B0EEEEEEE5','Shipped',11676,'2026-12-11T02:00:00Z',{ qty:2 }),
    O(OID.m,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Shipped',7576,'2026-10-01T01:00:00Z'),
    O(OID.n,'mwgame-20261106-N-B0AAAAAAA1-5500','B0AAAAAAA1','Shipped',7576,'2026-12-12T03:00:00Z',{ channel:'ebay' }),
    O('503-1111111-0000015','game-20261127-N-B0FFFFFFF6-4000','B0FFFFFFF6','Shipped',6000,'2026-12-02T03:00:00Z'),
    O('503-1111111-0000016','game-20261020-N-B0GGGGGGG7-2500','B0GGGGGGG7','Shipped',4500,'2026-12-02T04:00:00Z'),
  ],
});

/* ---- 対象の選び方 ---- */
let r=M.build(data());
const byA={}; for(const g of r.rows) byA[g.asin]=g;
ok(r.ok&&r.rows.length===4,'まとめた行は4件（MW の仕入れで発送済み・原価と値段が分かる品）：'+r.rows.length);
ok(byA.B0AAAAAAA1&&byA.B0AAAAAAA1.orders.length===2,'SKU の印が MW（mwgame）の品：発送済みの2件だけ（未発送・キャンセル・返送・MCF・eBay・since より前は入れない）');
ok(byA.B0BBBBBBB2&&byA.B0BBBBBBB2.orders.length===1&&byA.B0BBBBBBB2.bought_on==='2026-11-24','「仕入れる」の印（mw_buy）がある ASIN：印より後の仕入日の SKU だけ（10/18 の仕入れは入れない）');
ok(!byA.B0CCCCCCC3,'印も MW の SKU も無い品は入れない');
ok(r.counts.not_mw===3&&r.counts.cancel===1&&r.counts.removal===1&&r.counts.mcf===1&&r.counts.unshipped===1&&r.counts.ebay===1&&r.counts.old===1,'数え：MW 以外3・キャンセル1・返送1・MCF1・未発送1・eBay1・since より前1：'+JSON.stringify(r.counts));
ok(byA.B0EEEEEEE5&&byA.B0EEEEEEE5.src==='mw_buy','JAN だけの印（ASIN 空）でも mw_amz の JAN から ASIN を引いて対象にする');
ok(byA.B0AAAAAAA1.name==='MW の名前','商品名は MW の行（日本語）を Amazon の名前より先に');
ok(byA.B0FFFFFFF6&&byA.B0FFFFFFF6.src==='mw_stock'&&byA.B0FFFFFFF6.orders[0].sold===6000,'印が消えた品：JAN が仕入日より前から MW の在庫CSV にあれば対象（src mw_stock・推定）');
ok(!byA.B0GGGGGGG7,'在庫CSV に載る前の仕入日（前から持っていた在庫）は入れない');
ok(byA.B0AAAAAAA1.src==='sku'&&byA.B0BBBBBBB2.src==='mw_buy','src：SKU の印は sku・「仕入れる」の印は mw_buy');

/* ---- 差額の計算 ---- */
const b=byA.B0BBBBBBB2, bo=b.orders[0];
/* 販売手数料 750/7500=10% → 750・消費税 75・FBA 433 → 1,258。差額 7,500−1,258−3,300＝2,942 */
ok(bo.sold===7500&&bo.fee===1258&&bo.fee_src==='estimate'&&b.cost===3300,'手数料（Amazon の見積もりを率に直す）：売れた値段 7,500・手数料 1,258・仕入原価 3,300：'+JSON.stringify(bo));
ok(bo.diff===7500-1258-3300&&bo.diff===2942,'差額＝売れた値段−手数料−仕入原価＝+2,942');
ok(b.name==='S.H.Figuarts テスト'&&b.kind==='フィギュア'&&b.cond==='新品'&&b.jan==='4900000000028','商品名（日本語・印の控え）・種類・新品・JAN');
const a=byA.B0AAAAAAA1;
ok(a.orders[0].ordered_on==='2026-11-29'&&a.orders[1].ordered_on==='2026-12-09','注文は日付の順（日本時間）');
ok(a.kind==='Switch'&&a.qty===2&&a.diff_total===a.orders[0].diff+a.orders[1].diff,'種類 Switch・個数の合計・差額の合計');
const fa=1136/7576, refA=Math.round(7576*fa), feeA=refA+318+Math.round(refA*0.1);
ok(a.orders[0].fee===feeA&&a.orders[0].diff===7576-feeA-5500,'MARVEL：手数料 '+feeA+'・差額 '+(7576-feeA-5500));
const e=byA.B0EEEEEEE5;
ok(e.orders.length===1&&e.orders[0].qty===2&&e.orders[0].sold===5838&&e.orders[0].fee_src==='guess','2個の注文は1個あたり（11,676÷2＝5,838）・見積もりが無ければ目安（guess）');
const g=req(path.join(ROOT,'shared/mwfee.js')).guess({ kishu:'plushtoy', price:5838 },M.feeOptOf(data().settings));
ok(e.orders[0].fee===g.fee&&e.kind==='ぬいぐるみ'&&e.name==='テスト ぬいぐるみ ヨッシー','目安の手数料は shared/mwfee.js と同じ（'+g.fee+'）・種類 ぬいぐるみ');

/* ---- 読めなかった行 ---- */
const sk=r.skipped;
ok(sk.length===2,'読めなかった行は2件（省かずに別の一覧）：'+sk.length);
const s1=sk.find((x)=>x.asin==='B0DDDDDDD4'), s2=sk.find((x)=>x.asin==='B0EEEEEEE5');
ok(s1&&/仕入原価/.test(s1.why),'仕入原価が SKU に無い → 理由つき：'+(s1&&s1.why));
ok(s2&&/売れた値段/.test(s2.why)&&r.need_amount.length===1,'注文の金額が 0（保留中に読んだ注文）→ 理由つき・金額の読み直しの対象');

/* ---- 実額（Amazon の売上明細）があればそちら ---- */
const d2=data();
d2.fin={ rows:[{ id:OID.d, ok:true, fin:{ ship:[{ items:[{ sku:'hobby-20261124-N-B0BBBBBBB2-3300', qty:1,
  charges:[{ type:'Principal', amt:7500 }], fees:[{ type:'Commission', amt:-825 }, { type:'FBAPerUnitFulfillmentFee', amt:-453 }], promos:[] }] }], refund:[] } }] };
const r2=M.build(d2), b2=r2.rows.find((x)=>x.asin==='B0BBBBBBB2').orders[0];
ok(b2.fee===1278&&b2.fee_src==='actual'&&b2.diff===7500-1278-3300,'売上明細が読めた注文は実額（手数料 1,278・actual）');

/* ---- 外へ出す形 ---- */
const pub=M.publicOf(r,{ B0BBBBBBB2:Buffer.from('x') });
const txt=JSON.stringify(pub);
ok(!Object.values(OID).some((id)=>txt.includes(id))&&!/order_id|need_amount|img_url/.test(txt),'外へ出す形に注文番号・読み直しの控え・pj-img の URL を入れない');
ok(pub.rows.find((x)=>x.asin==='B0BBBBBBB2').img==='img/res/B0BBBBBBB2.jpg'&&pub.rows.find((x)=>x.asin==='B0AAAAAAA1').img==='','写真が取れた品だけ img/res/<ASIN>.jpg');
ok(pub.skipped.length===2&&pub.skipped.every((x)=>x.why),'読めなかった行も理由つきで出す');
ok(M.sqlOf('2026-12-01; DROP').orders.includes("'2026-10-14T15:00:00.000Z'")&&M.sqlOf('2026-12-01').orders.includes("'2026-11-30T15:00:00.000Z'"),'since は YYYY-MM-DD だけ（日本時間の0時）。おかしな値は既定の 10/15');
ok(!/mw_buy[^]*wholesale|wholesale/.test(Object.values(M.sqlOf('2026-12-01')).join(' ')),'読む SQL に卸値の列を入れない');

/* ---- LP の枝に置く（GitHub は作り物） ---- */
ok(!F.branchOk('main')&&!F.branchOk('master')&&!F.branchOk('a..b')&&F.branchOk('results-feed'),'枝：main・master には置かない');
const gh=(mode)=>{
  const calls=[];
  const f=async(u,i)=>{
    const o=i||{}, m=o.method||'GET', p=String(u).replace('https://api.github.com/repos/gamegamesan-dot/omakase-search','');
    const body=o.body?JSON.parse(o.body):null;
    calls.push({ m, p, body, auth:(o.headers||{}).authorization });
    const J=(s,j)=>new Response(JSON.stringify(j),{ status:s });
    if(m==='GET'&&p==='/git/ref/heads/results-feed') return mode==='new'?J(404,{ message:'Not Found' }):J(200,{ object:{ sha:'c0ffee1' } });
    if(m==='GET'&&p==='/git/ref/heads/main') return J(200,{ object:{ sha:'aaaa111' } });
    if(m==='GET'&&p.startsWith('/git/commits/')) return J(200,{ tree:{ sha:'tree0' } });
    if(m==='POST'&&p==='/git/blobs') return J(201,{ sha:'blob'+calls.length });
    if(m==='POST'&&p==='/git/trees') return J(201,{ sha:mode==='same'?'tree0':'tree1' });
    if(m==='POST'&&p==='/git/commits') return J(201,{ sha:'beef222' });
    if(m==='POST'&&p==='/git/refs') return J(201,{ ref:body.ref });
    if(m==='PATCH'&&p==='/git/refs/heads/results-feed') return J(200,{});
    return J(500,{});
  };
  return { calls, f };
};
let G=gh('new');
let p=await F.ghPush({ token:'tok', repo:'gamegamesan-dot/omakase-search', branch:'results-feed', fetch:G.f, message:'m',
  files:[{ path:'data/results-feed.json', buf:Buffer.from('{}') }, { path:'img/res/B0BBBBBBB2.jpg', buf:Buffer.from('j') }] });
ok(p.ok&&p.isNew&&G.calls.some((c)=>c.m==='POST'&&c.p==='/git/refs'&&c.body.ref==='refs/heads/results-feed'&&c.body.sha==='beef222'),'枝が無ければ main の先頭から results-feed を作る');
ok(G.calls.find((c)=>c.p==='/git/trees').body.base_tree==='tree0'&&G.calls.find((c)=>c.p==='/git/trees').body.tree.map((x)=>x.path).join(',')==='data/results-feed.json,img/res/B0BBBBBBB2.jpg','置くのは2つの場所だけ（ほかのファイルはそのまま＝base_tree）');
ok(!G.calls.some((c)=>/heads\/main/.test(c.p)&&c.m!=='GET'),'main は読むだけ（書かない）');
G=gh('old');
p=await F.ghPush({ token:'tok', repo:'gamegamesan-dot/omakase-search', branch:'results-feed', fetch:G.f, message:'m', files:[{ path:'data/results-feed.json', buf:Buffer.from('{}') }] });
ok(p.ok&&!p.isNew&&G.calls.some((c)=>c.m==='PATCH'&&c.body.force===false)&&!G.calls.some((c)=>/heads\/main/.test(c.p)),'枝があれば、その先頭に1コミット足す（force なし）');
G=gh('same');
p=await F.ghPush({ token:'tok', repo:'gamegamesan-dot/omakase-search', branch:'results-feed', fetch:G.f, message:'m', files:[{ path:'data/results-feed.json', buf:Buffer.from('{}') }] });
ok(p.same&&!G.calls.some((c)=>c.p==='/git/commits'&&c.m==='POST'),'中身が同じならコミットしない');
let thrown='';
try{ await F.ghPush({ token:'t', repo:'gamegamesan-dot/omakase-search', branch:'main', fetch:gh('old').f, message:'m', files:[] }); }catch(x){ thrown=x.message; }
ok(/main ではない枝/.test(thrown),'main を渡すと断る');
thrown='';
try{ await F.ghPush({ token:'t', repo:'gamegamesan-dot/omakase-search', branch:'results-feed', fetch:gh('old').f, message:'m', files:[{ path:'index.html', buf:Buffer.from('x') }] }); }catch(x){ thrown=x.message; }
ok(/置けないファイル/.test(thrown),'index.html などほかのファイルは置かない');

/* ---- 全体（D1・写真・GitHub は作り物） ---- */
const D=data();
const q=async(sql,k)=>({ orders:D.orders, skus:D.skus, buy:D.buy, amz:D.amz, jan_map:D.jan_map, stock:D.stock, img:D.img,
  state:[{ k:'ui.settings', v:JSON.stringify({ settings:D.settings }) }] })[k]||[];
const imgCalls=[];
const fetchImg=async(u)=>{ imgCalls.push(u); return new Response(new Uint8Array([1,2,3]),{ status:200 }); };
const fakeSharp=(buf)=>{ const o={ rotate:()=>o, resize:(w,h,opt)=>{ o.w=w; o.h=h; o.fit=opt.fit; return o; }, flatten:()=>o, jpeg:()=>o, toBuffer:async()=>Buffer.from('JPEG'+o.w+'x'+o.h+o.fit) }; return o; };
G=gh('old');
const out=await F.runFeed({ q, sharp:fakeSharp, fetchImg, token:'tok', repo:'gamegamesan-dot/omakase-search', branch:'results-feed', fetchGh:G.f, now:'2026-12-21T22:23:00Z' });
ok(imgCalls.length===1&&imgCalls[0].startsWith(F.IMG_HOST),'写真は pj-img の URL だけ取りに行く（ほかの在りかは取らない）');
const blobs=G.calls.filter((c)=>c.p==='/git/blobs');
ok(blobs.length===2&&Buffer.from(blobs[1].body.content,'base64').toString()==='JPEG600x600contain','写真は 600×600 の正方形（contain・白で埋める）の JPEG にして置く');
const feed=JSON.parse(Buffer.from(blobs[0].body.content,'base64').toString());
ok(feed.taken_at==='2026-12-21T22:23:00Z'&&feed.rows.length===4&&feed.skipped.length===2,'data/results-feed.json：取った日時・4件・読めなかった2件');
const logTxt=out.log.join('\n');
ok(!/S\.H\.Figuarts|MARVEL|ヨッシー|7,?500|B0[A-Z0-9]{8}|https?:|503-/.test(logTxt),'ログに商品名・値段・ASIN・URL・注文番号を出さない');
/* 答え合わせ用：公開鍵を渡すと、中身と切り分けを暗号文にしてログに出す（平文は出さない） */
const crypto=await import('node:crypto');
const kp=crypto.generateKeyPairSync('rsa',{ modulusLength:2048 });
const pubB64=kp.publicKey.export({ type:'spki', format:'der' }).toString('base64');
const qd=async(sql,k)=>k==='diag_jan'?[{ jan:'4900000000059', asin:'B0CCCCCCC3', src:'amz' }]:(k==='diag_post'?[{ jan:'4900000000059', first_at:'2026-11-18T00:00:00Z', n:2 }]:(k&&k.startsWith('diag_')?[]:await q(sql,k)));
const out3=await F.runFeed({ q:qd, sharp:null, checkPub:pubB64, diag:true, push:false, now:'2026-12-21T22:23:00Z' });
const cl=out3.log.filter((l)=>/^COMPETE /.test(l)).map((l)=>l.slice(8)).join('');
const { competeUnseal }=await import('../proxy-sync/compete-diag.mjs');
const un=competeUnseal(cl,kp.privateKey.export({ type:'pkcs8', format:'pem' }));
ok(un.feed.rows.length===4&&un.diag.rows.some((x)=>x.asin==='B0CCCCCCC3'&&x.post.length===1&&x.buy.length===0),'答え合わせ：中身と切り分け（印・会員リスト・MW の行）は暗号文の中だけ');
ok(!/S\.H\.Figuarts|B0CCCCCCC3/.test(out3.log.filter((l)=>!/^COMPETE/.test(l)).join('\n')),'暗号文のほかのログに商品名・ASIN を出さない');
const out2=await F.runFeed({ q, sharp:null, token:'', repo:'gamegamesan-dot/omakase-search', branch:'results-feed', now:'2026-12-21T22:23:00Z' });
ok(out2.noToken&&/LP_FEED_TOKEN が未設定/.test(out2.log.join('\n')),'鍵が無ければ置かずに終わる（理由をログに）');

/* ---- 本物の sharp があれば、本当に 600×600 になるか ---- */
let sharp=null;
for(const p0 of [path.join(ROOT,'node_modules/sharp'),'/tmp/claude-0/s/031207924482/scratchpad/shp/node_modules/sharp']){ try{ sharp=req(p0); break; }catch(x){} }
if(sharp){
  const src=await sharp({ create:{ width:900, height:400, channels:3, background:{ r:200, g:0, b:0 } } }).png().toBuffer();
  const j=await F.squareJpeg(src,sharp), m=await sharp(j).metadata();
  ok(m.width===600&&m.height===600&&m.format==='jpeg','本物の sharp：横長の写真も 600×600 の JPEG（'+m.width+'×'+m.height+' '+m.format+'）');
}

/* ---- pj-sync：GET /mw/results（管理者だけ）と、金額 0 の注文の読み直し ---- */
const { harness:_h, loadWorker, makeEnv, asJson } = await import('./lib.mjs');
const { worker, T:W }=await loadWorker('mwresults');
W.SP_GAP&&(W.SP_GAP.getOrderItems=0);
const env=makeEnv({ STAFF_KEY:'staff-key-123', LWA_CLIENT_ID:'ci', LWA_CLIENT_SECRET:'cs', LWA_REFRESH_TOKEN:'rt', SP_SELLER_ID:'A1SELLER9999' });
const now='2026-12-18T00:00:00Z';
for(const s0 of D.skus) await env.DB.prepare(`INSERT INTO skus (seller_sku,asin,cond,prefix,buy_src,jan,purchased_on,cost,title,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)`)
  .bind(s0.seller_sku,s0.asin,s0.cond,s0.prefix,s0.buy_src,s0.jan,s0.purchased_on,s0.cost,s0.title,now).run();
for(const o of D.orders) await env.DB.prepare(`INSERT INTO orders (channel,order_id,line_id,sku,asin,cond,qty,amount,currency,ordered_at,status,created_at,sales_channel,kind,seller_order_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'JPY',?9,?10,?11,?12,?13,?14)`)
  .bind(o.channel||'amazon',o.order_id,o.line_id,o.sku,o.asin,o.cond,o.qty,o.amount,o.ordered_at,o.status,now,o.sales_channel,o.kind,o.seller_order_id).run();
for(const b0 of D.buy) await env.DB.prepare(`INSERT INTO mw_buy (jan,qty,name,kishu,cond,at,created_at,asin) VALUES (?1,1,?2,?3,?4,?5,?6,?7)`)
  .bind(b0.jan,b0.name,b0.kishu,b0.cond||'',b0.at,b0.created_at||b0.at,b0.asin||null).run();
for(const a0 of D.amz) await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,fee_ref,fee_fba,fee_base,fee_at,size_tier) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)`)
  .bind(a0.jan,a0.asin,a0.name,a0.fee_ref,a0.fee_fba,a0.fee_base,a0.fee_at||null,a0.size_tier||null).run();
for(const st0 of D.stock) await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,row_hash,pick,seen_at,created_at,name,kishu,cond) VALUES (?1,'s1',0,'h',1,?2,?2,?3,?4,?5)`)
  .bind(st0.jan,st0.first_at||'2026-10-25T00:00:00Z',st0.name,st0.kishu,st0.cond).run();
await env.DB.prepare(`INSERT INTO mw_img (jan,pos,url,ok) VALUES ('4900000000028',0,?1,1)`).bind(F.IMG_HOST+'i/x.jpg').run();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ settings:D.settings }),now).run();
const H2=(k)=>({ 'X-PJ-Key':k, 'content-type':'application/json' });
const getW=async(pth,key)=>asJson(await worker.fetch(new Request('https://x'+pth,{ headers:H2(key) }),env,{ waitUntil(){} }));
let w=await getW('/mw/results','staff-key-123');
ok(w.status===403,'作業者の鍵では 403（管理者だけ）：'+w.status);
w=await getW('/mw/results?since=2026-10-15','k');
const wb=w.body;
ok(w.status===200&&wb.ok&&wb.rows.length===4&&wb.skipped.length===2&&wb.need_amount===1,'管理者：4件・読めなかった2件・金額の読み直し待ち1件');
const wB=wb.rows.find((x)=>x.asin==='B0BBBBBBB2');
ok(wB&&wB.orders[0].sold===7500&&wB.orders[0].fee===1258&&wB.orders[0].diff===2942&&wB.cost===3300&&wB.img==='img/res/B0BBBBBBB2.jpg','中身は計算と同じ（差額 +2,942・写真あり）');
ok(!Object.values(OID).some((id)=>JSON.stringify(wb).includes(id))&&!/order_id|buyer|Buyer/.test(JSON.stringify(wb)),'返す JSON に注文番号・購入者の情報が無い');
ok((await getW('/mw/results?since=12/01','k')).body.error==='bad_since','since の形がおかしければ断る');
/* 金額 0 の注文を読み直す（Amazon は作り物・読むだけ） */
const sp=[];
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/o2\/token/.test(url)) return new Response(JSON.stringify({access_token:'t',expires_in:3600}),{status:200});
  if(/sellingpartnerapi/.test(url)){
    sp.push({ url, m:o.method||'GET' });
    return new Response(JSON.stringify({ payload:{ OrderItems:[{ OrderItemId:'L'+OID.k.slice(-2), SellerSKU:'toy-20261127-N-B0EEEEEEE5-3432', ASIN:'B0EEEEEEE5', QuantityOrdered:1, ItemPrice:{ CurrencyCode:'JPY', Amount:'5838' } }] } }),{status:200});
  }
  throw new Error('外へ出てはいけない: '+url);
};
let j=await W.jobMwResAmt(env);
ok(j.ok&&j.want===1&&j.done===1,'金額 0 の対象の注文だけ読み直す（1件）：'+JSON.stringify(j));
ok(sp.length===1&&sp[0].m==='GET'&&/orderItems/.test(sp[0].url)&&sp[0].url.includes(OID.k),'Amazon には GET（getOrderItems）だけ');
const amt=await env.DB.prepare(`SELECT amount FROM orders WHERE order_id=?1`).bind(OID.k).first();
ok(Number(amt.amount)===5838,'orders.amount が埋まる');
w=await getW('/mw/results','k');
ok(w.body.need_amount===0&&w.body.skipped.length===1&&w.body.rows.find((x)=>x.asin==='B0EEEEEEE5').orders.length===2,'読み直したあとは結果に入る（ぬいぐるみ 2件）');
sp.length=0;
j=await W.jobMwResAmt(env);
ok(j.skip==='none'&&sp.length===0,'読み直す注文が無ければ Amazon を呼ばない');
T.done();
