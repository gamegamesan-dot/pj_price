/* Worker：FBA に在庫があるのに eBay の数量0（8.212・カジの報告・12/11）

   168874750603（3DS・SKU mwgame-20261120-…）ほか12件：FBA の販売可能が1以上なのに eBay の数量0。11件はフェイズBが「寝かせる」で0にしていた。
   11/20 の回では、売れた記録の無い新しい mwgame の SKU（FBA に届く前の0）をまとめて0にしていた（推定）。0にしたあと戻す仕組みは無かった。
   ・フェイズBは、納品前の新しい在庫の0・売れた記録の無い0（24時間待つ）では数量0にしない
   ・0にしたあと FBA に在庫が戻った出品の一覧（GET /pb/back）と、戻す（POST /pb/back・2件以上は confirm）
     戻す前に写真を確かめ、ExternalPictureURL が残っていれば先に eBay 保管に入れ替える（入れ替えられなければ戻さない）
   ・自動で戻す（⚙ pbBackAuto・既定 切）：フェイズBで0にした記録がある行だけ・FBA の販売可能が2回続けて1以上のとき
   ・写真の見回り（POST /ebay/pics/scan・読むだけ）・新しい出品は入れ替える（jobPicsNew）・Actions の「pics look／pics fix N」
   **本物の eBay には書かない**（通信はすべて作り物）。 */
import { harness, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：FBA に在庫があるのに eBay の数量0・写真の紐づけ（8.212）');
const ok=T.ok;
const m=await import('file://'+process.cwd()+'/proxy-sync/worker.js?fbaback=1');
const worker=m.default, W=m.__test;
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
const now=new Date().toISOString();
const B64=(w,h)=>Buffer.from(w+'X'+h,'utf8').toString('base64');
const EPS=(n)=>'https://i.ebayimg.com/00/s/'+B64(1600,1200)+'/z/old'+n+'/$_57.JPG?set_id=88';
const R2='https://pj-img.example.workers.dev/i/20261120/9113905f-e34f-44b5-9671-54f525b28e49.jpg';
const listing={};      // id → { qty, price, status, pics, ext }
let calls=[], notes=[], newId=0, revInvFail={}; const txnOf={};
const L=(id,o)=>{ listing[id]=Object.assign({ qty:0, price:30, status:'Active', pics:[EPS(1),EPS(2)], ext:[] },o||{}); };
const itemXml=(id)=>{ const l=listing[id]||{ qty:0, price:30, status:'Active', pics:[], ext:[] };
  return '<GetItemResponse><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID><Title>Test Item</Title><Quantity>'+l.qty+'</Quantity>'
    +'<SellingStatus><QuantitySold>0</QuantitySold><CurrentPrice currencyID="USD">'+l.price+'</CurrentPrice><ListingStatus>'+l.status+'</ListingStatus></SellingStatus>'
    +'<PictureDetails><PictureSource>'+(l.ext.length?'Vendor':'EPS')+'</PictureSource>'+l.pics.map((u)=>'<PictureURL>'+u+'</PictureURL>').join('')
    +l.ext.map((u)=>'<ExternalPictureURL>'+u+'</ExternalPictureURL>').join('')+'</PictureDetails></Item></GetItemResponse>'; };
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  const body=String(o.body||'');
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const name=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    calls.push({ name, body });
    const id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1]||'';
    if(name==='GetItem')return new Response(itemXml(id),{ status:200 });
    if(name==='GetItemTransactions'){ const tx=(txnOf[id]||[]).filter((t)=>t.at>=((/<ModTimeFrom>([^<]+)/.exec(body)||[])[1]||'')&&t.at<=((/<ModTimeTo>([^<]+)/.exec(body)||[])[1]||'z'));
      return new Response('<GetItemTransactionsResponse><Ack>Success</Ack><TransactionArray>'+tx.map((t)=>'<Transaction><CreatedDate>'+t.at+'</CreatedDate><QuantityPurchased>'+t.qty+'</QuantityPurchased><Status><CompleteStatus>Complete</CompleteStatus></Status></Transaction>').join('')+'</TransactionArray></GetItemTransactionsResponse>',{ status:200 }); }
    if(name==='ReviseInventoryStatus'){
      const parts=[...body.matchAll(/<InventoryStatus><ItemID>(\d+)<\/ItemID>([\s\S]*?)<\/InventoryStatus>/g)];
      const good=[], bad=[];
      for(const p of parts){ if(revInvFail[p[1]]){ bad.push(p[1]); continue; } const q=/<Quantity>(\d+)<\/Quantity>/.exec(p[2]); if(q)(listing[p[1]]=listing[p[1]]||{}).qty=Number(q[1]); good.push(p[1]); }
      return new Response('<ReviseInventoryStatusResponse><Ack>'+(bad.length?'Failure':'Success')+'</Ack>'
        +bad.map((x)=>'<Errors><ErrorCode>21919301</ErrorCode><ShortMessage>Add at least 1 photo</ShortMessage><ErrorParameters ParamID="0"><Value>'+x+'</Value></ErrorParameters></Errors>').join('')
        +good.map((x)=>'<InventoryStatus><ItemID>'+x+'</ItemID></InventoryStatus>').join('')+'</ReviseInventoryStatusResponse>',{ status:200 });
    }
    if(name==='ReviseFixedPriceItem'){
      const sent=[...body.matchAll(/<PictureURL>([^<]+)<\/PictureURL>/g)].map((x)=>x[1]);
      const l=listing[id]; if(l&&sent.length){ l.pics=sent; l.ext=[]; }
      return new Response('<ReviseFixedPriceItemResponse><Ack>Success</Ack></ReviseFixedPriceItemResponse>',{ status:200 });
    }
    throw new Error('想定外の呼び出し: '+name);
  }
  if(/create_image_from_url/.test(url)){ newId++; return new Response('',{ status:201, headers:{ location:'https://apim.ebay.com/commerce/media/v1_beta/image/NEW-'+newId } }); }
  if(/\/image\/NEW-\d+$/.test(url)){ const n=url.split('-').pop();
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+B64(1600,1200)+'/z/new'+n+'/$_1.JPG', maxDimensionImageUrl:'https://i.ebayimg.com/00/s/'+B64(1600,1200)+'/z/new'+n+'/$_57.JPG' }),{ status:200 }); }
  if(/^https:\/\/i\.ebayimg\.com\//.test(url))return new Response(new Uint8Array([0xff,0xd8]),{ status:200, headers:{ 'content-type':'image/jpeg' } });
  if(/discord/.test(url)){ notes.push(JSON.parse(body||'{}').content||''); return new Response(null,{ status:204 }); }
  throw new Error('想定外の通信: '+url);
};
const q=(sql,...a)=>a.length?env.DB.prepare(sql).bind(...a):env.DB.prepare(sql);
const setSettings=async(st)=>{ await q(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`).bind(JSON.stringify({ at:now, settings:st }),now).run(); };
let seq=0;
async function item(asin,o){
  seq++;
  const d=Object.assign({ cond:'new', item:String(168874750600+seq), qty:1, fa:0, fi:0, fr:0, mode:'', sku:'E-'+asin }, o||{});
  await q(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,ebay_seen_at,fba_available,fba_inbound,fba_reserved,
      fba_res_cust,fba_res_trans,fba_res_proc,fba_seen_at,mode,on_hand,dropship,restocking,ebay_sale,pb_skip,pb_fail,one_off,one_off_known,updated_at)
    VALUES (?1,?2,'ebay',?3,?4,?5,?6,30,?7,?8,?9,?10,0,0,0,?7,?11,0,0,0,0,0,0,0,1,?7)`)
    .bind(asin,d.cond,asin+'の商品',d.item,d.sku,d.qty,now,d.fa,d.fi,d.fr,d.mode||null).run();
  L(d.item,{ qty:d.qty, ext:d.ext||[] });
  return d.item;
}
const sku=(asin,o)=>q(`INSERT INTO skus (seller_sku,asin,cond,cond_code,prefix,scope,purchased_on,fba_available,fba_inbound,fba_reserved,fba_seen_at,active,updated_at)
  VALUES (?1,?2,'new','N',?3,'ebay',?4,?5,0,0,?6,1,?6)`).bind(o.sku,asin,o.prefix||'mwgame',o.po,o.fa||0,now);
const order=(asin,at)=>q(`INSERT INTO orders (channel,order_id,line_id,sku,asin,cond,qty,ordered_at,created_at) VALUES ('amazon',?1,'1','x',?2,'new',1,?3,?3)`).bind('o'+asin+at,asin,at);
const row=(asin)=>q(`SELECT i.ebay_qty,i.pb_act,i.pb_why,w.zero_at AS fba_zero_at,COALESCE(w.back_n,0) AS pb_back_n FROM items i LEFT JOIN fba_watch w ON w.asin=i.asin AND w.cond=i.cond WHERE i.asin=?1`,asin).first();
const ymd=(d)=>new Date(Date.now()+9*3600000-d*86400000).toISOString().slice(0,10);
const ago=(h)=>new Date(Date.now()-h*3600000).toISOString();

console.log('=== ① フェイズB：納品前の新しい在庫・売れた記録の無い0では数量0にしない ===');
{
  await setSettings({ pbMode:'on', pbRestock:'confirm' });
  const a=await item('B01G1JR1B4');                         // 新しい mwgame の SKU（まだ FBA に届いていない）・売れた記録なし
  await sku('B01G1JR1B4',{ sku:'mwgame-'+ymd(1).replace(/-/g,'')+'-N-B01G1JR1B4-660', po:ymd(1) }).run();
  const b=await item('B000NOSALE');                         // 売れた記録なし・新しい SKU もなし → 24時間待つ
  const c=await item('B000SOLD01');                         // FBA で売れた（Amazon の注文あり）→ 今までどおり0
  await order('B000SOLD01',ago(2)).run();
  const d=await item('B000OLDZER');                         // 売れた記録なし・0を見てから24時間以上 → 0
  await q(`INSERT INTO fba_watch (asin,cond,zero_at) SELECT asin,cond,?2 FROM items WHERE asin=?1 ON CONFLICT(asin,cond) DO UPDATE SET zero_at=excluded.zero_at`,'B000OLDZER',ago(30)).run();
  const e=await item('B000NEWSOLD');                        // 新しい SKU だが、仕入れのあとに FBA で売れた → 0
  await sku('B000NEWSOLD',{ sku:'mwgame-x-N-B000NEWSOLD-1', po:ymd(3) }).run();
  await order('B000NEWSOLD',ago(5)).run();
  const res=await W.jobPhaseB(env,{});
  const ra=await row('B01G1JR1B4'), rb=await row('B000NOSALE'), rc=await row('B000SOLD01'), rd=await row('B000OLDZER'), re=await row('B000NEWSOLD');
  console.log('   '+JSON.stringify({ zeroed:res.zeroed, a:ra.pb_why, b:rb.pb_why, c:rc.ebay_qty, d:rd.ebay_qty, e:re.ebay_qty }));
  ok(ra.ebay_qty===1&&/納品前の新しい在庫/.test(ra.pb_why)&&listing[a].qty===1,'★★★納品前の新しい在庫（仕入れから21日以内・まだ0の SKU・そのあと売れていない）は数量0にしない');
  ok(rb.ebay_qty===1&&/一時的かもしれません/.test(rb.pb_why)&&!!rb.fba_zero_at,'★★★売れた記録の無い0は24時間待つ（0を見た時刻を控える）');
  ok(rc.ebay_qty===0&&listing[c].qty===0,'★★FBA で売れた（Amazon の注文あり）は今までどおり数量0');
  ok(rd.ebay_qty===0,'★売れた記録が無くても、0が24時間続けば数量0');
  ok(re.ebay_qty===0,'新しい SKU でも、仕入れのあとに FBA で売れていれば数量0');
  /* FBA に在庫が付いたら、0を見た時刻は消す。 */
  await q(`UPDATE items SET fba_available=2 WHERE asin='B000NOSALE'`).run();
  await W.jobPhaseB(env,{});
  ok(!(await row('B000NOSALE')).fba_zero_at,'FBA に在庫が付いたら、0を見た時刻を消す');
}

console.log('=== ② 0にしたあと FBA に在庫が戻った出品の一覧 ===');
const zeroLog=(asin,id,at,from)=>q(`INSERT INTO pb_log (at,asin,cond,item_id,kind,from_qty,to_qty,ok,why) VALUES (?1,?2,'new',?3,'zero',?4,0,1,'寝かせる')`).bind(at,asin,id,from);
let ID={};
{
  ID.p=await item('B0BACK0001',{ qty:0, fa:4, ext:[R2] });          // 戻す（写真の紐づけあり・0にする前は2）
  await zeroLog('B0BACK0001',ID.p,ago(500),2).run();
  ID.q=await item('B0BACK0002',{ qty:0, fa:1 });                     // 戻す（0にする前は3だが FBA は1）
  await zeroLog('B0BACK0002',ID.q,ago(400),3).run();
  ID.h=await item('B0BACKHOLD',{ qty:0, fa:2, mode:'hold' });        // 寝かせる → 出さない
  await zeroLog('B0BACKHOLD',ID.h,ago(300),1).run();
  ID.m=await item('B0BACKMANU',{ qty:0, fa:2 });                     // 手で直した出品 → 出さない
  await zeroLog('B0BACKMANU',ID.m,ago(300),1).run();
  await q(`INSERT INTO auto_hold (item_id,note,at,created_at) VALUES (?1,'手で',?2,?2)`).bind(ID.m,now).run();
  ID.n=await item('B0BACKNOLG',{ qty:0, fa:2 });                     // フェイズBの記録なし → 出さない
  const r=(await asJson(await worker.fetch(new Request('https://x/pb/back',{ headers:{ 'X-PJ-Key':'k' } }),env))).body;
  const ids=r.rows.map((x)=>x.item_id);
  console.log('   '+JSON.stringify(r.rows.map((x)=>({ id:x.item_id.slice(-4), fba:x.fba, to:x.qty_to, mode:x.mode }))));
  ok(r.ok&&ids.indexOf(ID.p)>=0&&ids.indexOf(ID.q)>=0,'★★★フェイズBで0にしたあと FBA に在庫が戻った出品を出す');
  ok(ids.indexOf(ID.h)<0&&ids.indexOf(ID.m)<0&&ids.indexOf(ID.n)<0,'★★寝かせる（hold）・手で直した出品・フェイズBの記録が無い出品は出さない');
  const P=r.rows.find((x)=>x.item_id===ID.p), Q=r.rows.find((x)=>x.item_id===ID.q);
  ok(P.qty_to===2&&Q.qty_to===1,'★戻す数量は min(FBA の販売可能, 0にする前の数量)');
  const st=(await asJson(await worker.fetch(new Request('https://x/pb/back',{ headers:{ 'X-PJ-Key':'staff-key-123' } }),env))).status;
  ok(st===403,'管理者のキーでないと使えない');
}

console.log('=== ③ 戻す：写真の紐づけが残っていれば先に入れ替える ===');
{
  const post=async(b)=>(await asJson(await worker.fetch(new Request('https://x/pb/back',{ method:'POST', headers:{ 'X-PJ-Key':'k', 'content-type':'application/json' }, body:JSON.stringify(b) }),env))).body;
  const two=await post({ item_ids:[ID.p,ID.q] });
  ok(two.error==='need_confirm','★2件以上は confirm:true が要る');
  calls=[];
  const r=await post({ item_ids:[ID.p] });
  const P=r.items[0];
  const names=calls.map((c)=>c.name);
  console.log('   '+JSON.stringify({ done:P.done, pics:P.pics, names }));
  ok(P.done&&P.pics==='switched'&&listing[ID.p].ext.length===0,'★★★ExternalPictureURL が残っていたので、先に eBay 保管に入れ替えた');
  ok(names.indexOf('ReviseFixedPriceItem')>=0&&names.indexOf('ReviseFixedPriceItem')<names.lastIndexOf('ReviseInventoryStatus'),'写真を入れ替えてから数量を戻す');
  ok(listing[ID.p].qty===2&&(await row('B0BACK0001')).ebay_qty===2,'★★★eBay の数量を2に戻した（売値は変えない）');
  const lg=await q(`SELECT kind,from_qty,to_qty,ok FROM pb_log WHERE asin='B0BACK0001' ORDER BY id DESC LIMIT 1`).first();
  ok(lg.kind==='back'&&lg.to_qty===2&&lg.ok===1,'★戻した記録（pb_log の back）');
  /* 戻したら一覧から消える。 */
  const l2=(await asJson(await worker.fetch(new Request('https://x/pb/back',{ headers:{ 'X-PJ-Key':'k' } }),env))).body;
  ok(!l2.rows.some((x)=>x.item_id===ID.p),'戻した出品は一覧から消える');
  /* 終わった出品・すでに数量がある出品は戻さない。 */
  listing[ID.q].status='Completed';
  const r2=await post({ item_ids:[ID.q] });
  ok(!r2.items[0].done&&/終了/.test(r2.items[0].error),'終わった出品は戻さない');
  listing[ID.q].status='Active';
  /* 数量を戻せなかったとき（写真のエラーなど）は理由を返す。 */
  revInvFail[ID.q]=1;
  const r3=await post({ item_ids:[ID.q] });
  ok(!r3.items[0].done&&/Add at least 1 photo/.test(r3.items[0].error),'★戻せなかった理由を返す（数量は変えない）');
  delete revInvFail[ID.q];
}

console.log('=== ④ 自動で戻す（⚙ 既定 切・2回続けて1以上） ===');
{
  const run={ notes:[], errors:0 };
  await setSettings({ pbMode:'on', pbRestock:'confirm' });
  await W.jobPhaseB(env,{});
  ok(listing[ID.q].qty===0,'★★⚙が切なら自動では戻さない（数えるだけ）');
  const n1=(await row('B0BACK0002')).pb_back_n;
  await W.jobPhaseB(env,{});
  ok((await row('B0BACK0002')).pb_back_n===n1,'同じ FBA の取り込みは二度数えない');
  await setSettings({ pbMode:'on', pbRestock:'confirm', pbBackAuto:true });
  await q(`UPDATE fba_watch SET back_n=0, back_seen=NULL WHERE asin='B0BACK0002'`).run();
  await W.jobPhaseB(env,{});
  ok(listing[ID.q].qty===0&&(await row('B0BACK0002')).pb_back_n===1,'★★1回目は戻さない（1回だけ）');
  await q(`UPDATE items SET fba_seen_at=?1 WHERE asin='B0BACK0002'`).bind(new Date(Date.now()+1000).toISOString()).run();
  notes=[];
  await W.jobPhaseB(env,{});
  ok(listing[ID.q].qty===1&&(await row('B0BACK0002')).ebay_qty===1,'★★★⚙が入なら、FBA の販売可能が2回続けて1以上で自動で戻す');
  ok(notes.some((x)=>/自動で戻しました：1件/.test(x)),'自動で戻したら Discord に知らせる');
  await setSettings({ pbMode:'on', pbRestock:'confirm' });
}

console.log('=== ⑤ 写真の見回り・新しい出品の入れ替え・Actions の pics look／fix ===');
{
  /* 出品中の4件：紐づけあり2・EPS だけ1・終わった1（3日以内の新しい出品は1件だけ）。 */
  const pi=async(asin,o)=>{ const id=await item(asin,{ qty:1, fa:1, ext:o.ext||[] }); await q(`UPDATE items SET ebay_start=?2, pics_eps=0 WHERE asin=?1`).bind(asin,o.start).run(); if(o.ended)listing[id].status='Completed'; return id; };
  await q(`UPDATE items SET pics_eps=1`).run();                  // ここまでの行は対象外
  const x1=await pi('B0PIC00001',{ ext:[R2], start:ago(10) });   // 新しい・紐づけあり
  const x2=await pi('B0PIC00002',{ ext:[R2], start:ago(24*30) }); // 古い・紐づけあり
  const x3=await pi('B0PIC00003',{ ext:[], start:ago(24*30) });   // EPS だけ
  const x4=await pi('B0PIC00004',{ ext:[R2], start:ago(24*40), ended:true });
  /* 新しい出品（3日以内）は15分ごとに入れ替える。 */
  notes=[];
  const nw=await W.jobPicsNew(env);
  ok(nw.scan.n===1&&nw.fix.done===1&&listing[x1].ext.length===0,'★★★出してから3日以内の新しい出品は、紐づけが残っていれば eBay 保管に入れ替える');
  ok(notes.some((x)=>/新しい出品の写真を eBay 保管に入れ替えました：1件/.test(x)),'入れ替えたら知らせる');
  /* Actions の pics look：全部見回る（読むだけ）。 */
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','pics look',?1)`).bind(now).run();
  await W.jobCatFindKick(env);
  calls=[];
  await W.jobPicsKickTick(env);
  const last=JSON.parse((await q(`SELECT v FROM sync_state WHERE k=?1`,W.PICS_LAST).first()).v);
  console.log('   '+JSON.stringify(last.count));
  ok(!calls.some((c)=>/Revise/.test(c.name)),'★★pics look は読むだけ（eBay に書かない）');
  ok(last.count.ext===1&&last.count.ended===1&&last.count.unchecked===0,'★★★紐づけが残っている出品の数（1件）・終わった出品（1件）を数える');
  const r3=await q(`SELECT pics_eps FROM items WHERE asin='B0PIC00003'`).first();
  ok(r3.pics_eps===1,'EPS だけの出品は eBay 保管の印を立てる');
  /* pics fix N：件数が合わなければ何もしない。 */
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','pics fix 5',?1)`).bind(now).run();
  await W.jobCatFindKick(env); calls=[];
  await W.jobPicsKickTick(env);
  const l2=JSON.parse((await q(`SELECT v FROM sync_state WHERE k=?1`,W.PICS_LAST).first()).v);
  ok(l2.refused&&/件数が合いません（いま 1件/.test(l2.err)&&!calls.some((c)=>/Revise/.test(c.name)),'★★件数が合わなければ入れ替えない（件数を見てから実行）');
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','pics fix 1',?1)`).bind(now).run();
  await W.jobCatFindKick(env);
  await W.jobPicsKickTick(env);
  const l3=JSON.parse((await q(`SELECT v FROM sync_state WHERE k=?1`,W.PICS_LAST).first()).v);
  ok(l3.done===1&&l3.done_all&&listing[x2].ext.length===0&&listing[x4].ext.length===1,'★★★「pics fix 1」で見つかった1件を入れ替える（終わった出品は触らない）');
}

console.log('=== ⑥ Actions の「pb back 下4桁…」「pb why 下4桁」・pics fix の順番（12/11 カジの依頼） ===');
{
  await q(`UPDATE items SET ebay_qty=1`).run();                  // ここまでの行は対象外
  for (const k in listing) listing[k].qty=Math.max(1,listing[k].qty||0);
  const a=await item('B0KICK0001',{ qty:0, fa:2, ext:[R2] });     // 0にする前は5・FBA は2 → 2 に戻す（写真を先に入れ替える）
  await zeroLog('B0KICK0001',a,ago(300),5).run();
  const h=await item('B0KICKHOLD',{ qty:0, fa:2, mode:'hold' });  // hold → 戻さない
  await zeroLog('B0KICKHOLD',h,ago(300),1).run();
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?1,?2)`).bind('pb back '+a.slice(-4)+' '+h.slice(-4),now).run();
  calls=[];
  const out=await W.jobCatFindKick(env);
  const bk=JSON.parse((await q(`SELECT v FROM sync_state WHERE k='pb.kick.last.back'`).first()).v);
  console.log('   '+JSON.stringify({ done:bk.done, un:bk.unmatched, items:bk.items }));
  ok(bk.done===1&&listing[a].qty===2&&(await row('B0KICK0001')).ebay_qty===2,'★★★「pb back 下4桁」で画面の「数量を戻す」と同じ処理で戻す（FBA の販売可能 2 まで）');
  ok(listing[a].ext.length===0&&bk.items[0].pics==='switched','★★写真の紐づけを先に eBay 保管に入れ替えてから戻す');
  ok(listing[h].qty===0&&bk.unmatched.length===1&&bk.unmatched[0].n===0,'★★★hold の出品は戻さない');
  ok(/Actions から/.test((await q(`SELECT why FROM pb_log WHERE asin='B0KICK0001' AND kind='back'`).first()).why),'戻した記録に「Actions から」');
  ok(!JSON.stringify(out).match(/\d{9,}/)&&!JSON.stringify(bk).match(/\d{9,}/),'★結果には ItemID の下4桁だけ（公開のログに出る）');
  /* pb why：記録の無い0。GetItem と過去90日の eBay の販売を見る（読むだけ）。 */
  const w=await item('B0WHY00001',{ qty:0, fa:1, mode:'hold' });
  txnOf[w]=[{ at:new Date(Date.now()-40*86400000).toISOString(), qty:1 }];
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?1,?2)`).bind('pb why '+w.slice(-4),now).run();
  calls=[]; notes=[];
  await W.jobCatFindKick(env);
  const wy=JSON.parse((await q(`SELECT v FROM sync_state WHERE k='pb.kick.last.why'`).first()).v);
  console.log('   '+JSON.stringify(wy.items[0]||wy));
  ok(!calls.some((c)=>/Revise/.test(c.name))&&calls.filter((c)=>c.name==='GetItemTransactions').length===3,'★★pb why は読むだけ（GetItem と GetItemTransactions を30日ずつ3回）');
  ok(wy.items[0].txns.length===1&&/eBay で売れて数量0/.test(wy.items[0].guess),'★★過去90日の eBay の販売から「売れて0になった」と推定する');
  ok(notes.some((x)=>x.indexOf(w)>=0),'ItemID と商品名は社内の Discord にだけ送る');
  const { pbKickLines }=await import('file://'+process.cwd()+'/proxy-sync/fbazero-diag.mjs');
  const lines=pbKickLines(wy).concat(pbKickLines(bk)).join('\n');
  console.log(lines.split('\n').map((x)=>'   '+x).join('\n'));
  ok(!/\d{9,}/.test(lines)&&lines.indexOf('B0WHY')<0,'★★d1-diag の行は ItemID の下4桁だけ（商品名・ASIN は出さない）');
  /* pics fix の順番：数量0 → 過去90日に売れた → そのほか。 */
  await q(`UPDATE items SET pics_eps=1`).run();
  const o1=await item('B0ORD00001',{ qty:1, fa:1, ext:[R2] });   // そのほか（いちばん新しい）
  const o2=await item('B0ORD00002',{ qty:1, fa:1, ext:[R2] });   // 過去90日に売れた
  const o3=await item('B0ORD00003',{ qty:0, fa:0, ext:[R2] });   // 数量0
  await q(`UPDATE items SET pics_eps=0, ebay_start=?2 WHERE asin=?1`).bind('B0ORD00001',ago(1)).run();
  await q(`UPDATE items SET pics_eps=0, ebay_start=?2 WHERE asin=?1`).bind('B0ORD00002',ago(24*50)).run();
  await q(`UPDATE items SET pics_eps=0, ebay_start=?2 WHERE asin=?1`).bind('B0ORD00003',ago(24*80)).run();
  await order('B0ORD00002',ago(24*20)).run();
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','pics look',?1)`).bind(now).run();
  await W.jobCatFindKick(env); await W.jobPicsKickTick(env);
  await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','pics fix 3',?1)`).bind(now).run();
  await W.jobCatFindKick(env); calls=[];
  await W.jobPicsKickTick(env);
  const seq2=calls.filter((c)=>c.name==='ReviseFixedPriceItem').map((c)=>(/<ItemID>(\d+)/.exec(c.body)||[])[1]);
  console.log('   '+JSON.stringify(seq2.map((x)=>x.slice(-4)))+' 期待 '+JSON.stringify([o3,o2,o1].map((x)=>x.slice(-4))));
  ok(JSON.stringify(seq2)===JSON.stringify([o3,o2,o1]),'★★★入れ替える順番は「数量0 → 過去90日に売れた → そのほか」');
}
await T.done();
