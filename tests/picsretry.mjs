/* Worker：写真の入れ替えでできなかった出品をもう1回だけやり直す（8.214 の続き・カジの依頼・2026-12-12）

   pics fix で6件が「createImageFromUrl が 400」で止まった。番号だけでは原因が分からない。
   ・400 のとき eBay が返したエラーの本文（errorId・message）を残す（mediaErrOf）
   ・cat_find「pics retry 下4桁…」：もう1回だけ入れ替えを試し、元の写真が開けるか（HTTP の状態・形式・大きさ）を控える
   ・預け直せない写真があれば Revise を送らない（出品は今の写真のまま・止めない）
   ・やり直した出品は pics fix の回で試さない（同じ出品を何度も試さない）
   ・Actions のログは下4桁・状態・大きさだけ（URL・ホスト名・商品名は出さない）。ItemID の全桁・英題・URL は社内の Discord にだけ
   **本物の eBay には書かない**（通信はすべて作り物）。 */
import { harness, makeEnv } from './lib.mjs';
const T=harness('Worker：写真の入れ替えのやり直し（pics retry・8.214 の続き）');
const ok=T.ok;
const m=await import('file://'+process.cwd()+'/proxy-sync/worker.js?picsretry=1');
const W=m.__test;
const D=await import('file://'+process.cwd()+'/proxy-sync/storecat-diag.mjs');
const DG=await import('file://'+process.cwd()+'/proxy-sync/d1-diag.mjs');
const env=makeEnv({ STAFF_KEY:'staff-key-123', EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec', EBAY_USER_REFRESH_TOKEN:'rt' });
const now=new Date().toISOString();
const B64=(w,h)=>Buffer.from(w+'X'+h,'utf8').toString('base64');
const NM={ ok1:'0001', bad2:'0bad', ok3:'0003', ok4:'0004', ok5:'0005', ok6:'0006', ok7:'0007', bad9:'9bad' };
const R2=(n)=>'https://pj-img.example.workers.dev/i/20261120/00000000-0000-0000-0000-00000000'+NM[n]+'.jpg';
const png=(w,h)=>{ const b=Buffer.alloc(32); Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(b,0); b.writeUInt32BE(13,8); b.write('IHDR',12); b.writeUInt32BE(w,16); b.writeUInt32BE(h,20); return b; };
const listing={};
let calls=[], notes=[], creates=[], newId=0;
const itemXml=(id)=>{ const l=listing[id];
  return '<GetItemResponse><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID><Title>'+l.title+'</Title><Quantity>1</Quantity>'
    +'<SellingStatus><QuantitySold>0</QuantitySold><CurrentPrice currencyID="USD">30</CurrentPrice><ListingStatus>Active</ListingStatus></SellingStatus>'
    +'<PictureDetails><PictureSource>'+(l.ext.length?'Vendor':'EPS')+'</PictureSource>'+(l.ext.length?l.ext:l.pics).map((u)=>'<PictureURL>'+u+'</PictureURL>').join('')
    +l.ext.map((u)=>'<ExternalPictureURL>'+u+'</ExternalPictureURL>').join('')+'</PictureDetails></Item></GetItemResponse>'; };
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  const body=String(o.body||'');
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{ status:200 });
  if(/ws\/api\.dll/.test(url)){
    const name=(o.headers||{})['X-EBAY-API-CALL-NAME'];
    const id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1]||'';
    calls.push({ name, id, body });
    if(name==='GetItem')return new Response(itemXml(id),{ status:200 });
    if(name==='ReviseFixedPriceItem'){
      const sent=[...body.matchAll(/<PictureURL>([^<]+)<\/PictureURL>/g)].map((x)=>x[1]);
      const l=listing[id]; if(l&&sent.length){ l.pics=sent; l.ext=[]; }
      return new Response('<ReviseFixedPriceItemResponse><Ack>Success</Ack></ReviseFixedPriceItemResponse>',{ status:200 });
    }
    throw new Error('想定外の呼び出し: '+name);
  }
  if(/create_image_from_url/.test(url)){
    const src=JSON.parse(body).imageUrl; creates.push(src);
    if(/bad/.test(src))return new Response(JSON.stringify({ errors:[{ errorId:190002, domain:'API_MEDIA', category:'REQUEST',
      message:'The image URL '+src+' could not be downloaded.', longMessage:'Image download failed (HTTP 404)', parameters:[{ name:'imageUrl', value:src }] }] }),{ status:400 });
    newId++; return new Response('',{ status:201, headers:{ location:'https://apim.ebay.com/commerce/media/v1_beta/image/NEW-'+newId } });
  }
  if(/\/image\/NEW-\d+$/.test(url)){ const n=url.split('-').pop();
    return new Response(JSON.stringify({ imageUrl:'https://i.ebayimg.com/00/s/'+B64(1600,1200)+'/z/new'+n+'/$_1.JPG', maxDimensionImageUrl:'https://i.ebayimg.com/00/s/'+B64(1600,1200)+'/z/new'+n+'/$_57.JPG' }),{ status:200 }); }
  if(/^https:\/\/i\.ebayimg\.com\//.test(url))return new Response(new Uint8Array([0xff,0xd8]),{ status:200, headers:{ 'content-type':'image/jpeg' } });
  if(/pj-img\.example\.workers\.dev/.test(url)){
    if(/bad/.test(url))return new Response('Not Found',{ status:404, headers:{ 'content-type':'text/plain' } });
    return new Response(png(1600,1200),{ status:200, headers:{ 'content-type':'image/png' } });
  }
  if(/discord/.test(url)){ notes.push(JSON.parse(body||'{}').content||''); return new Response(null,{ status:204 }); }
  throw new Error('想定外の通信: '+url);
};
const q=(sql)=>env.DB.prepare(sql);
let seq=0;
async function item(id,ext,title){
  seq++;
  const asin='B0RTRY'+String(seq).padStart(4,'0');
  await env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,ebay_seen_at,fba_available,fba_inbound,fba_reserved,
      fba_res_cust,fba_res_trans,fba_res_proc,fba_seen_at,on_hand,dropship,restocking,ebay_sale,pb_skip,pb_fail,one_off,one_off_known,updated_at,ebay_start,pics_eps)
    VALUES (?1,'new','ebay',?2,?3,?4,1,30,?5,1,0,0,0,0,0,?5,0,0,0,0,0,0,0,1,?5,?5,0)`).bind(asin,title,id,'E-'+asin,now).run();
  await env.DB.prepare(`INSERT INTO pics_chk (item_id,ext,chk_at) VALUES (?1,?2,?3)`).bind(id,ext.length,now).run();
  listing[id]={ ext:ext.slice(), pics:[], title };
}
const kick=async(v)=>{ await env.DB.prepare(`INSERT OR REPLACE INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick',?1,?2)`).bind(v,now).run(); await W.jobCatFindKick(env); };
const lastOf=async(k)=>JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(k).first()).v);

console.log('=== ① eBay のエラーの本文（mediaErrOf） ===');
{
  const e=W.mediaErrOf(JSON.stringify({ errors:[{ errorId:190002, message:'The image could not be downloaded.', longMessage:'HTTP 404', parameters:[{ name:'imageUrl', value:'x' }] }] }));
  ok(e.errorId==='190002'&&/could not be downloaded/.test(e.message)&&e.longMessage==='HTTP 404'&&e.params==='imageUrl=x'&&/^errorId 190002：/.test(e.text),'★★★errorId・message・longMessage・parameters を取り出す');
  ok(W.mediaErrOf('')===null&&W.mediaErrOf('<html>bad gateway</html>').text==='<html>bad gateway</html>','本文が無ければ null・JSON でなければ先頭だけ');
}

console.log('=== ② pics retry 下4桁（もう1回だけ） ===');
{
  await item('168800008125',[R2('ok1'),R2('bad2'),R2('ok3')],'Bad Photo Item');
  await item('168800008336',[R2('ok4')],'Good Photo Item');
  await item('168800000534',[R2('ok5')],'Twin A');
  await item('168811110534',[R2('ok6')],'Twin B');
  await item('168800009080',[R2('ok7')],'Still Waiting Item');
  ok(DG.catFindKickSql('pics retry 8125 8336 0534 9999','2026-12-12T00:00:00Z').indexOf("'pics retry 8125 8336 0534 9999'")>=0,'Actions の cat_find に「pics retry 下4桁…」を書ける');
  calls=[]; notes=[]; creates=[];
  await kick('pics retry 8125 8336 0534 9999');
  const r=await lastOf(W.PICS_RETRY_LAST);
  console.log('   '+JSON.stringify({ done:r.done, failed:r.failed, unmatched:r.unmatched, items:r.items.map((x)=>({ id:x.id, done:x.done, ebay:x.ebay&&x.ebay.errorId, bad_n:x.bad_n, photos:x.photos.map((p)=>p.n+':'+p.http+':'+p.w+'x'+p.h) })) }));
  const a=r.items.find((x)=>x.id==='168800008125'), b=r.items.find((x)=>x.id==='168800008336');
  ok(r.done===1&&r.failed===1&&b.done&&!a.done,'★★★1件は入れ替えられた・1件はできなかった');
  ok(a.ebay&&a.ebay.errorId==='190002'&&/could not be downloaded/.test(a.ebay.message)&&/errorId 190002/.test(a.error),'★★★できなかった理由に eBay のエラーの本文（errorId・message）が入る');
  ok(a.bad_n===2&&a.photos.length===3&&a.photos[1].http===404&&a.photos[1].w===0&&a.photos[0].http===200&&a.photos[0].w===1600&&a.photos[0].h===1200&&a.photos[0].bytes>0,
    '★★★元の写真を開いてみる：HTTP の状態・大きさ（預けられなかった2枚目は 404・ほかは 200・1600×1200）');
  ok(!calls.some((c)=>c.name==='ReviseFixedPriceItem'&&c.id==='168800008125')&&listing['168800008125'].ext.length===3,'★★★直せない出品は Revise を送らない（今の写真のまま・出品は止めない）');
  ok(calls.some((c)=>c.name==='ReviseFixedPriceItem'&&c.id==='168800008336')&&listing['168800008336'].ext.length===0,'入れ替えられた出品は eBay 保管になる');
  const c2=await env.DB.prepare(`SELECT ext FROM pics_chk WHERE item_id='168800008336'`).first();
  ok(c2.ext===0,'入れ替えられた出品は紐づけ無しの印');
  ok(r.unmatched.some((x)=>/…0534（下4桁が同じ出品が 2件）/.test(x))&&r.unmatched.some((x)=>/…9999（出品に見当たりません）/.test(x))
    &&!calls.some((c)=>/0534$/.test(c.id)),'★★下4桁が2件以上合う・見当たらない出品は試さない');
  ok(creates.filter((u)=>u===R2('bad2')).length===1,'★★試すのは1回だけ');
  const n=notes.join('\n');
  ok(/写真の入れ替えのやり直し（1回だけ）：入れ替えた 1件・できなかった 1件/.test(n)&&n.indexOf('168800008125｜Bad Photo Item')>=0&&/errorId 190002/.test(n)&&n.indexOf(R2('bad2'))>=0&&/HTTP 404/.test(n),
    '★★社内の Discord に ItemID の全桁・英題・eBay のエラー・写真の URL と状態');
  const lines=D.picsRetryLines(r).join('\n');
  console.log(lines.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/…8125　できなかった/.test(lines)&&/eBay のエラー：errorId 190002／/.test(lines)&&/写真2（預けられなかった）：預け ng 400・元の写真 HTTP 404/.test(lines)&&/写真1：預け ok・元の写真 HTTP 200・image\/png・32B・1600×1200（pj-img）/.test(lines),
    '★★Actions のログ：下4桁・eBay のエラー・写真ごとの HTTP の状態・形式・大きさ');
  ok(!/https?:\/\//.test(lines)&&!/workers\.dev|example/.test(lines)&&!/\d{9,}/.test(lines)&&!/Bad Photo|Good Photo/.test(lines),'★★★ログに URL・ホスト名・ItemID の全桁・商品名は出さない');
  ok(D.hostKind('i.ebayimg.com')==='eBay'&&D.hostKind('pj-img.gamegamesan.workers.dev')==='pj-img'&&D.hostKind('example.asia')==='そのほかの置き場','置き場は区分だけ');
}

console.log('=== ②b 印が変わっていても下4桁で選ぶ（12/12 の1回目は6件とも見当たらなかった） ===');
{
  await item('168800008192',[R2('bad2')],'Mark Changed Item');
  await env.DB.prepare(`UPDATE items SET pics_eps=1, pics_eps_at='2026-12-11T05:00:00Z' WHERE ebay_item_id='168800008192'`).run();
  await env.DB.prepare(`UPDATE pics_chk SET ext=0 WHERE item_id='168800008192'`).run();
  calls=[]; notes=[];
  await kick('pics retry 8192');
  const r=await lastOf(W.PICS_RETRY_LAST);
  const x=r.items[0]||{};
  ok(r.items.length===1&&x.id==='168800008192'&&!x.done&&x.ebay&&x.ebay.errorId==='190002','★★★印が eBay 保管済み・紐づけ0でも、下4桁で選んでやり直す（eBay のエラーの本文が取れる）');
  ok(x.state&&x.state.eps===1&&x.state.ext===0&&!x.state.live,'前の印（eBay 保管・紐づけの数・出品中か）を控える');
  const lines=D.picsRetryLines(r).join('\n');
  ok(/前の印：eBay 保管 済み（2026-12-11T05:00）・紐づけ 0（.+）・出品中の一覧に無い/.test(lines),'★ログにも前の印を出す');
  ok(!calls.some((c)=>c.name==='ReviseFixedPriceItem'),'直せないので Revise は送らない');
}

console.log('=== ③ pics fix はやり直した出品を試さない ===');
{
  const c=await W.picsRetrySkipIds(env);
  ok(c.indexOf('168800008125')>=0&&c.indexOf('168800008192')>=0,'★やり直した出品の一覧は、やり直すたびに足していく（前の回の分も残る）');
  const cnt=(await env.DB.prepare(`SELECT COUNT(*) AS n FROM items i JOIN pics_chk c ON c.item_id=i.ebay_item_id WHERE c.ext>0 AND i.pics_eps=0`).first()).n;
  calls=[]; creates=[];
  await kick('pics fix '+cnt);
  await W.jobPicsKickTick(env);
  const l=await lastOf('pics.scan.last');
  console.log('   '+JSON.stringify({ cnt, done:l.done, fail:l.fail, creates:creates.length }));
  ok(!creates.some((u)=>u===R2('ok1')||u===R2('bad2')||u===R2('ok3'))&&!calls.some((c)=>c.id==='168800008125'),'★★★やり直した出品（…8125）は pics fix の回で試さない（同じ出品を何度も試さない）');
  ok(listing['168800009080'].ext.length===0&&listing['168800000534'].ext.length===0,'ほかの出品は今までどおり入れ替える');
}

console.log('=== ④ pics fix の失敗にも eBay のエラーの本文が入る ===');
{
  await item('168800002570',[R2('bad9')],'Another Bad');
  await env.DB.prepare(`UPDATE pics_chk SET ext=0 WHERE item_id<>'168800002570'`).run();
  await env.DB.prepare(`DELETE FROM sync_state WHERE k IN ('pics.retry.last','pics.retry.skip')`).run();
  await kick('pics fix 1');
  await W.jobPicsKickTick(env);
  const l=await lastOf('pics.scan.last');
  ok((l.fails||[]).some((x)=>/^…2570 写真を預け直せませんでした：createImageFromUrl が 400（errorId 190002：/.test(x)),'★★pics fix の「できなかった」にも errorId と message が入る');
  ok(!calls.some((c)=>c.name==='ReviseFixedPriceItem'&&c.id==='168800002570'),'できなかった出品には Revise を送らない');
}
await T.done();
