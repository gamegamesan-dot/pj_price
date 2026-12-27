/* Worker・点検：出品中の品の英題と出品文の見出しだけを直す（12/27・カジの依頼）

   起きたこと：ムーミントロール 冬のぬくもり 限定版の英題が通常版と同じ（Limited Edition が無い）。
   ・「compete title <暗号文>」で { mode:'look'|'fix', rows:[{ id, old, new }] } を D1 に置く（ログに英題を出さない）
   ・15分ごとの回が GetItem で読み直し、出品中で・今の英題と見出しが控えと同じ・新しい英題が80字以内のときだけ直す
   ・ReviseFixedPriceItem には ItemID・Title・Description だけ（値段・数量・写真・カテゴリ・配送は送らない）
   ・直したら読み直して、英題・見出しが新しいもの、値段・数量・写真・カテゴリ・配送が同じかを控える
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import * as C from '../proxy-sync/compete-diag.mjs';
const T=harness('英題と出品文の見出しだけを直す（12/27）');
const ok=T.ok;
const { T:W }=await loadWorker('titlerevise');
const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt' });

const OLD="Nintendo Switch Moomintroll: Winter's Warmth Japanese Ver. Japan Import New";
const NEW="Nintendo Switch Moomintroll Winter's Warmth Limited Edition Japan Import New";
const x=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const ux=(s)=>String(s).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const descOf=(t)=>'<div><h1><!--TITLE-->'+x(t)+'<!--/TITLE--></h1></div><p>About Play Japan &amp; more</p>';
const mk=(id,t,st)=>({ id, title:t, status:st||'Active', desc:descOf(t), price:'111.78', qty:1, sold:0, cat:'139973', pics:['https://i/a.jpg','https://i/b.jpg'], ship:'2470001234', sku:'W-4570035830102' });
const items={
  '960316297335':mk('960316297335',OLD),
  '880145144612':mk('880145144612','PS5 Super Bomberman Collection Japan Import'),
  '168879509444':mk('168879509444','Nintendo Switch Touhou Shoujo Kisoutan Japan Import','Completed'),
  '960236766933':Object.assign(mk('960236766933','PS5 Culdcept The First Japan Import'),{ desc:'<p>no mark</p>' }),
};
let sent=[], cdata=true;
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'], body=String(o.body||'');
    const id=/<ItemID>(\d+)<\/ItemID>/.exec(body)[1], it=items[id];
    sent.push({ call, id, body });
    if(!it)return new Response('<?xml version="1.0"?><R><Ack>Failure</Ack><Errors><ErrorCode>17</ErrorCode><ShortMessage>not found</ShortMessage></Errors></R>',{status:200});
    if(call==='GetItem')return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID>'
      +'<Title>'+x(it.title)+'</Title><SKU>'+it.sku+'</SKU><StartPrice currencyID="USD">'+it.price+'</StartPrice><Quantity>'+it.qty+'</Quantity>'
      +'<Description>'+(cdata?x(it.desc):x(it.desc))+'</Description>'
      +'<PrimaryCategory><CategoryID>'+it.cat+'</CategoryID></PrimaryCategory>'
      +'<PictureDetails>'+it.pics.map((p)=>'<PictureURL>'+p+'</PictureURL>').join('')+'</PictureDetails>'
      +'<SellerProfiles><SellerShippingProfile><ShippingProfileID>'+it.ship+'</ShippingProfileID></SellerShippingProfile></SellerProfiles>'
      +'<SellingStatus><ListingStatus>'+it.status+'</ListingStatus><QuantitySold>'+it.sold+'</QuantitySold></SellingStatus>'
      +'</Item></GetItemResponse>',{status:200});
    if(call==='ReviseFixedPriceItem'){
      const t=/<Title>([\s\S]*?)<\/Title>/.exec(body); if(t)it.title=ux(t[1]);
      const d=/<Description><!\[CDATA\[([\s\S]*?)\]\]><\/Description>/.exec(body); if(d)it.desc=d[1];
      return new Response('<?xml version="1.0"?><ReviseFixedPriceItemResponse><Ack>Success</Ack></ReviseFixedPriceItemResponse>',{status:200});
    }
  }
  return new Response('{}',{status:200});
};

console.log('=== ① 見出しの読み方・置き換え ===');
{
  const h=W.titleHeadOf(descOf(OLD));
  ok(h.n===1&&h.text===OLD,'★★見出しの印の中を読む（&amp; などを戻す）');
  const nd=W.titleDescNew(descOf(OLD),NEW);
  ok(nd===descOf(NEW),'★★★見出しの中だけを新しい英題にする（ほかの出品文はそのまま）');
  const b=W.titleReviseBody('960316297335',NEW,nd);
  ok(/<ItemID>960316297335<\/ItemID>/.test(b)&&/<Title>/.test(b)&&/<Description><!\[CDATA\[/.test(b),'送るのは ItemID・Title・Description');
  ok(!/StartPrice|Quantity|PictureDetails|PrimaryCategory|SellerProfiles|Shipping|ItemSpecifics/.test(b),'★★★値段・数量・写真・カテゴリ・配送・項目は送らない');
}

console.log('=== ② 暗号文の中身の形（compete title）===');
{
  ok(C.competeArg('compete title ab_C=').op==='title'&&C.competeArg('compete titlelook QUJD').op==='titlelook','title・titlelook を読む');
  const v=C.competeTitleOf({ mode:'fix', rows:[{ id:'960316297335', old:OLD, new:NEW },{ id:'12', old:'a', new:'b' },{ id:'960260492229', old:'x', new:'y'.repeat(81) }] },'2026-12-27T00:00:00Z');
  ok(v.mode==='fix'&&v.rows.length===1&&v.bad.length===2,'★★ItemID の形・81字の英題は外す');
  const sql=C.competeTitleSql(v);
  ok(/title\.fix\.kick/.test(sql)&&sql.indexOf("Winter''s")>0,'SQL の引用符を二重にする');
}

async function kick(mode,rows){
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('title.fix.kick',?1,'x') ON CONFLICT(k) DO UPDATE SET v=excluded.v`)
    .bind(JSON.stringify({ at:new Date().toISOString()+Math.random(), mode, rows, i:0 })).run();
}
const last=async()=>JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='title.fix.last'`).first()).v);

console.log('=== ③ look は読むだけ ===');
{
  await kick('look',[{ id:'960316297335', old:OLD, new:NEW },{ id:'168879509444', old:'Nintendo Switch Touhou Shoujo Kisoutan Japan Import', new:'a' },
    { id:'960236766933', old:'PS5 Culdcept The First Japan Import', new:'b' },{ id:'880145144612', old:'changed', new:'c' }]);
  sent=[];
  await W.jobTitleFixTick(env);
  const L=await last();
  ok(sent.every((s)=>s.call==='GetItem')&&sent.length===4,'★★★look は GetItem だけ（eBay に書かない）');
  ok(L.rows.length===4&&L.done&&L.rows[0].ok&&L.rows[0].before.head===OLD&&L.rows[0].before.qty===1,'今の英題・見出し・状態・数量を控える');
  ok(/出品中ではありません/.test(L.rows[1].why),'★★終わった出品は印');
  ok(/見出しの印が 0個/.test(L.rows[2].why),'見出しの印が無い出品文は印');
  ok(/控えと違います/.test(L.rows[3].why),'★★12/24 の控えと違う英題は印');
  sent=[]; await W.jobTitleFixTick(env);
  ok(sent.length===0,'終わった予定はもう読まない');
}

console.log('=== ④ fix：1件だけ直して読み直す ===');
{
  await env.DB.prepare(`INSERT INTO ship_cat (item_id,cat,at,origin,title) VALUES ('960316297335','139973','x','',?1)`).bind(OLD).run();
  await kick('fix',[{ id:'960316297335', old:OLD, new:NEW }]);
  sent=[];
  await W.jobTitleFixTick(env);
  const L=await last(), r=L.rows[0];
  ok(sent.map((s)=>s.call).join()==='GetItem,ReviseFixedPriceItem,GetItem','★★GetItem → Revise → GetItem');
  ok(r.ok&&r.after.title===NEW&&r.after.head===NEW&&r.after.diff.length===0,'★★★英題と見出しが新しくなり、値段・数量・写真・カテゴリ・配送は同じ');
  ok(r.rest_same===true,'見出しのほかの出品文は同じ');
  ok(items['960316297335'].price==='111.78'&&items['960316297335'].qty===1,'値段・数量はそのまま');
  const sc=await env.DB.prepare(`SELECT title FROM ship_cat WHERE item_id='960316297335'`).first();
  ok(sc.title===NEW,'pj の控え（ship_cat）の英題もそろえる');
}

console.log('=== ⑤ fix：控えと違う・終わった・印が無い・80字超は送らない ===');
{
  await kick('fix',[{ id:'960316297335', old:OLD, new:NEW },{ id:'168879509444', old:'Nintendo Switch Touhou Shoujo Kisoutan Japan Import', new:'Nintendo Switch Touhou Shoujo Kisoutan Limited Edition Japan Import New' },
    { id:'960236766933', old:'PS5 Culdcept The First Japan Import', new:'PS5 Culdcept The First Limited Edition Japan Import New' },
    { id:'880145144612', old:'PS5 Super Bomberman Collection Japan Import', new:'z'.repeat(81) }]);
  sent=[];
  await W.jobTitleFixTick(env);
  const L=await last();
  ok(sent.every((s)=>s.call==='GetItem'),'★★★どれも Revise を送らない');
  ok(L.rows.every((r)=>!r.ok&&/直していません/.test(r.why)),'理由と「直していません」を控える');
  ok(/控えと違います/.test(L.rows[0].why)&&/出品中ではありません/.test(L.rows[1].why)&&/印が 0個/.test(L.rows[2].why)&&/81字/.test(L.rows[3].why),'理由がそれぞれ正しい');
}

console.log('=== ⑥ 1回の件数は4件まで（続きは次の回）===');
{
  const rows=[]; for(let i=0;i<6;i++){ const id='9603162973'+(40+i); items[id]=mk(id,'T'+i); rows.push({ id, old:'T'+i, new:'N'+i }); }
  await kick('fix',rows);
  sent=[]; await W.jobTitleFixTick(env);
  let L=await last();
  ok(L.rows.length===4&&!L.done&&sent.filter((s)=>s.call==='ReviseFixedPriceItem').length===4,'1回目は4件');
  await W.jobTitleFixTick(env); L=await last();
  ok(L.rows.length===6&&L.done&&L.rows.every((r)=>r.ok),'2回目で残り2件・ぜんぶ直る');
}
T.done();
