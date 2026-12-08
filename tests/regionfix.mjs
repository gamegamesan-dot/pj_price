/* Worker：日本版でない W- の出品の Region Code（8.197・カジの依頼）

   ・判定は画面・診断と同じ（MW の商品名・備考と JAN）。日本版の出品は読まない・触らない
   ・GetItem（IncludeItemSpecifics）で読み、Region Code が NTSC-J の出品だけを直す：
     北米版・US版 → NTSC-U/C (US/Canada)／欧州版・EU版 → PAL／それ以外（英語版・アジア版・海外版・JAN が日本でない）→ 外す
   ・Revise は Item specifics だけを送る（ほかの項目はそのまま全部送り直す）。英題・売値・数量・配送設定は送らない
   ・「region look」は下見（eBay を変えない）・「region fix」で直す
   **eBay に本当には書き込まない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv } from './lib.mjs';
const T=harness('Worker：日本版でない W- の Region Code（8.197）');
const ok=T.ok;
const { T:W }=await loadWorker('regionfix');
const env=makeEnv({ EBAY_CLIENT_ID:'ci', EBAY_CLIENT_SECRET:'cs', EBAY_USER_REFRESH_TOKEN:'rt', EBAY_REFRESH_TOKEN:'rt' });
const SPEC={
  '880186890255':[['Game Name','MLB The Show 25'],['Platform','Sony PlayStation 5'],['Region Code','NTSC-J (Japan)'],['Language','English'],['Publisher','Sony & Co']],
  '880100000002':[['Platform','Sony PlayStation 4'],['Region Code','NTSC-J (Japan)'],['Features','Online','Single Player']],
  '880100000003':[['Platform','Nintendo Switch'],['Region Code','Region Free']],
  '880100000004':[['Platform','Sony PlayStation 5'],['Region Code','NTSC-J (Japan)']],
};
let sent=[], gets=[];
const xmlEsc=(v)=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
globalThis.fetch=async(u,i)=>{
  const url=String(u&&u.url?u.url:u), o=i||{};
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({access_token:'tok',expires_in:7200}),{status:200});
  if(/ws\/api\.dll/.test(url)){
    const call=(o.headers||{})['X-EBAY-API-CALL-NAME'], body=String(o.body||'');
    const id=(/<ItemID>(\d+)<\/ItemID>/.exec(body)||[])[1];
    if(call==='GetItem'){
      gets.push(id);
      const sp=SPEC[id]||[];
      return new Response('<?xml version="1.0"?><GetItemResponse><Ack>Success</Ack><Item><ItemID>'+id+'</ItemID><Title>TITLE '+id+'</Title>'
        +'<PrimaryCategory><CategoryID>139973</CategoryID></PrimaryCategory><SellingStatus><ListingStatus>Active</ListingStatus></SellingStatus>'
        +'<ItemSpecifics>'+sp.map((x)=>'<NameValueList><Name>'+xmlEsc(x[0])+'</Name>'+x.slice(1).map((v)=>'<Value>'+xmlEsc(v)+'</Value>').join('')+'</NameValueList>').join('')+'</ItemSpecifics></Item></GetItemResponse>',{status:200});
    }
    sent.push({ call, id, body });
    return new Response('<?xml version="1.0"?><ReviseFixedPriceItemResponse><Ack>Success</Ack></ReviseFixedPriceItemResponse>',{status:200});
  }
  if(/discord/.test(url))return new Response(null,{status:204});
  return new Response('{}',{status:200});
};
const mw=(jan,name,note)=>env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,cond,wholesale,stock,note,ship_days,row_hash,pick,seen_at,created_at)
  VALUES (?1,'M200',0,'PS5',?2,'新品',3000,5,?3,0,'h',1,'x','x')`).bind(jan,name,note||'').run();
const it=(id,jan)=>env.DB.prepare(`INSERT INTO items (asin,cond,scope,title,ebay_item_id,ebay_sku,ebay_qty,ebay_price,updated_at)
  VALUES (?1,'new','ebay','T',?2,?3,1,50,'x')`).bind('B'+id.slice(-9),id,'W-'+jan).run();
await mw('4988601000101','MLB The Show 25 英語版 - PS5'); await it('880186890255','4988601000101');
await mw('4988601000102','ソフト EU版 - PS4'); await it('880100000002','4988601000102');
await mw('0710425000103','ソフト - Switch'); await it('880100000003','0710425000103');      // JAN が日本でない・Region Free
await mw('4988601000104','日本のソフト - PS5'); await it('880100000004','4988601000104');   // 日本版（触らない）

console.log('=== ① 判定と直す値 ===');
ok(W.regionLangOf('MLB The Show 25 英語版 - PS5','','4988601000101')==='en'&&W.regionLangOf('日本のソフト','','4988601000104')==='','英語版 → en・日本版 → 空');
ok(W.regionTargetOf('ソフト 北米版','')==='NTSC-U/C (US/Canada)'&&W.regionTargetOf('ソフト EU版','')==='PAL'&&W.regionTargetOf('MLB 英語版','')==='','★北米版・EU版だけ値を入れ、ほかは外す（推測で入れない）');

console.log('=== ② 下見（region look）：eBay は変えない ===');
{
  const r=await W.regionFix(env,true);
  console.log('   '+JSON.stringify(r.n)+' '+JSON.stringify(r.rows.map((x)=>x.id+':'+x.act+':'+x.rc+'→'+x.to)));
  ok(r.n.all===3&&gets.indexOf('880100000004')<0,'★日本版でない3件だけ読む（日本版は読まない）');
  ok(r.n.plan===2&&r.n.ok===1&&!sent.length,'★★下見：NTSC-J の2件を直す予定・Region Free はそのまま・eBay に何も送らない');
  const m=r.rows.filter((x)=>x.id==='880186890255')[0];
  ok(m.rc==='NTSC-J (Japan)'&&m.to===''&&/Language=English/.test(m.other),'今の値と版に関わる項目（Language）を控える');
}

console.log('=== ③ 直す（region fix）===');
{
  const r=await W.regionFix(env,false);
  console.log('   '+JSON.stringify(r.n));
  ok(r.n.done===2&&sent.length===2&&sent.every((x)=>x.call==='ReviseFixedPriceItem'),'★★★NTSC-J の2件だけ Revise');
  const a=sent.filter((x)=>x.id==='880186890255')[0].body, b=sent.filter((x)=>x.id==='880100000002')[0].body;
  ok(!/Region Code/.test(a)&&/<Name>Language<\/Name><Value>English<\/Value>/.test(a)&&/<Name>Publisher<\/Name><Value>Sony &amp; Co<\/Value>/.test(a)&&/<Name>Game Name<\/Name>/.test(a),'★★英語版：Region Code を外し、ほかの Item specifics はそのまま送り直す（記号もそのまま）');
  ok(/<Name>Region Code<\/Name><Value>PAL<\/Value>/.test(b)&&/<Name>Features<\/Name><Value>Online<\/Value><Value>Single Player<\/Value>/.test(b),'EU版：PAL に直す・値が複数の項目もそのまま');
  ok(sent.every((x)=>!/<Title>|<StartPrice|<Quantity>|<SellerProfiles>|<ShippingDetails>/.test(x.body)),'★★★英題・売値・数量・配送設定は送らない');
  const last=await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.REGION_LAST).first();
  ok(last&&JSON.parse(last.v).n.done===2,'結果を region.fix.last に控える');
}

console.log('=== ④ ログと Discord ===');
{
  const dg=await import('../proxy-sync/d1-diag.mjs');
  const last=await env.DB.prepare(`SELECT v FROM sync_state WHERE k=?1`).bind(W.REGION_LAST).first();
  const lines=dg.regionText(last.v).join('\n');
  console.log(lines.split('\n').map((x)=>'   | '+x).join('\n'));
  ok(/880186890255/.test(lines)&&/NTSC-J \(Japan\)」→「外す」/.test(lines)&&/直した 2/.test(lines),'ログに ItemID・今の値・直した値・件数');
  ok(!/MLB|ソフト|TITLE/.test(lines),'★公開のログに商品名を出さない');
  const msgs=dg.regionDiscordMsgs(last.v).join('\n');
  ok(/MLB The Show 25/.test(msgs)&&/880186890255/.test(msgs),'社内用の Discord には商品名つき');
}

console.log('=== ⑤ cat_find の「region look」で頼める ===');
{
  sent=[];
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,'region look','x') ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(W.CAT_FIND_KICK).run();
  const out=await W.jobCatFindKick(env);
  ok(out.rows[0].q==='region look'&&out.rows[0].region.dry===true&&!sent.length,'★「region look」は下見（eBay を変えない）');
}
T.done();
