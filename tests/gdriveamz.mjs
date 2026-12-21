/* Worker：Amazon の取得結果を Google Drive の amazon_jan_data.json に上書きする（8.247・12/22 カジの依頼）
   ・Amazon を呼んだ回が終わるたび（saveRun）に、mw_amz の全 JAN の最新の値を1ファイルにまるごと書く（1行＝1JAN・新品が基本・中古は used_*）。
   ・Drive は files.update（中身の差し替え）だけ。新しいファイルは作らない。鍵・トークン・Drive の応答の本文はどこにも残さない。
   ・Drive に書けなくても値段の更新は止めない（notes に1行）。⚙ に最後の書き出し（時刻・件数・成功/失敗・大きさ）。
   **Google・Amazon は本当には呼ばない**（通信はすべて作り物）。 */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
import { webcrypto } from 'node:crypto';
const T=harness('Worker：Amazon の取得結果を Google Drive に上書きする（8.247）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('gdriveamz');
W.SP_GAP.getItemOffersBatch=0;
const subtle=webcrypto.subtle;
/* サービスアカウントの鍵の作り物（本物と同じ形：PKCS#8 の PEM）。 */
const kp=await subtle.generateKey({ name:'RSASSA-PKCS1-v1_5', modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256' },true,['sign','verify']);
const der=Buffer.from(await subtle.exportKey('pkcs8',kp.privateKey));
const PEM='-----BEGIN PRIVATE KEY-----\n'+der.toString('base64').match(/.{1,64}/g).join('\n')+'\n-----END PRIVATE KEY-----\n';
const SA=JSON.stringify({ type:'service_account', project_id:'pj-test', private_key_id:'kid-SECRET-1234', private_key:PEM, client_email:'pj-drive@pj-test.iam.gserviceaccount.com', client_id:'1' });
const FILE_ID='1AbCdEfGhIjKlMnOpQrStUvWxYz_0123', GTOKEN='ya29.SECRET-GOOGLE-TOKEN-5555';
const b64u=(s)=>Buffer.from(s.replace(/-/g,'+').replace(/_/g,'/'),'base64');

let mode={ fail2:false, drive:200 }, nCall=0, gcalls=[], jwt=null;
const offersOf=(a)=>{
  const i=+a.slice(-3);
  if(i%7===3)return { body:{ payload:{ ASIN:a, Summary:{ TotalOfferCount:0 }, Offers:[] } } };
  return { body:{ payload:{ ASIN:a, Summary:{ TotalOfferCount:4, BuyBoxPrices:[{ condition:'New', LandedPrice:{ Amount:9200 } }] },
    Offers:[ { SubCondition:'new', SellerId:'AN1VRQENFRJN5', IsFulfilledByAmazon:true, ListingPrice:{ Amount:9000+i }, Shipping:{ Amount:0 } },
      { SubCondition:'new', ListingPrice:{ Amount:8500+i }, Shipping:{ Amount:350 } } ] } } };
};
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/discord/.test(url))return new Response(null,{status:204});
  if(/api\.amazon\.com\/auth\/o2\/token/.test(url))return new Response(JSON.stringify({ access_token:'Atza|x', expires_in:3600 }),{status:200});
  if(/oauth2\.googleapis\.com\/token/.test(url)){
    gcalls.push({ url, method:o.method, body:String(o.body||'') });
    const a=new URLSearchParams(String(o.body||'')).get('assertion')||'';
    const [h,c,sg]=a.split('.');
    const v=await subtle.verify('RSASSA-PKCS1-v1_5',kp.publicKey,b64u(sg),new TextEncoder().encode(h+'.'+c));
    jwt={ v, h:JSON.parse(b64u(h).toString()), c:JSON.parse(b64u(c).toString()), grant:new URLSearchParams(String(o.body||'')).get('grant_type') };
    return new Response(JSON.stringify({ access_token:GTOKEN, expires_in:3599, token_type:'Bearer' }),{status:200});
  }
  if(/googleapis\.com/.test(url)){
    gcalls.push({ url, method:o.method, auth:(o.headers||{}).authorization, ct:(o.headers||{})['content-type'], body:String(o.body||'') });
    if(mode.drive!==200)return new Response(JSON.stringify({ error:{ code:mode.drive, message:'SECRET-BODY-DETAIL insufficient permissions for file '+FILE_ID } }),{status:mode.drive});
    return new Response(JSON.stringify({ kind:'drive#file', id:FILE_ID, name:'amazon_jan_data.json' }),{status:200});
  }
  if(/batches\/products\/pricing\/v0\/itemOffers/.test(url)){
    nCall++;
    if(mode.fail2&&nCall===2)return new Response(JSON.stringify({ errors:[{ code:'InternalFailure', message:'x' }] }),{status:500});
    const reqs=(JSON.parse(String(o.body||'{}')).requests)||[];
    return new Response(JSON.stringify({ responses:reqs.map((q)=>{ const a=(/\/items\/([A-Z0-9]{10})\/offers/.exec(String(q.uri||''))||[])[1]||'';
      const x=offersOf(a); return { request:q, status:{ statusCode:200 }, body:x.body }; }) }),{status:200});
  }
  throw new Error('想定外の通信: '+url);
};
const env0=(extra)=>makeEnv(Object.assign({ STAFF_KEY:'staff-key-123', LWA_CLIENT_ID:'ci', LWA_CLIENT_SECRET:'cs', LWA_REFRESH_TOKEN:'rt', SP_SELLER_ID:'A1SELLER9999',
  GOOGLE_SA_KEY:SA, GDRIVE_AMZ_FILE_ID:FILE_ID },extra||{}));
const cfg=(env,o)=>env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES (?1,?2,?3) ON CONFLICT(k) DO UPDATE SET v=excluded.v`)
  .bind('ui.settings', JSON.stringify({ at:new Date().toISOString(), settings:o||{} }), new Date().toISOString()).run();
const janOf=(i)=>'49023705'+String(10000+i).slice(-5);
const asinOf=(i)=>'B0SEVEN'+String(100+i).slice(-3);
/* 45件は ASIN あり（値段を取る）、2件は ASIN なし（JAN から見つからない）。 */
const seed=async(env)=>{
  for(let i=0;i<47;i++){
    await env.DB.prepare(`INSERT INTO mw_stock (jan,sha,idx,kishu,name,list_price,release,cond,wholesale,stock,note,ship_text,ship_days,row_hash,seen_at,created_at,pick)
      VALUES (?1,'いろは商会',0,'NS2',?2,20000,'','新品',3000,9,'','即日',0,'h',?3,?3,1)`).bind(janOf(i),'商品'+i,'2026-11-09T00:00:00Z').run();
    await env.DB.prepare(`INSERT INTO mw_amz (jan,asin,name,checked_at,created_at,err) VALUES (?1,?2,?3,'2026-11-09T00:00:00Z','2026-11-09T00:00:00Z',?4)`)
      .bind(janOf(i),i<45?asinOf(i):null,i<45?'【新品】テスト商品 '+i:null,i<45?null:'Amazonのカタログにこの JAN がありません').run();
  }
  await env.DB.prepare(`UPDATE mw_amz SET used_low=4800, used_n=2, used_at='2026-12-20T01:00:00Z', rank=1234 WHERE jan=?1`).bind(janOf(0)).run();
  /* 卸：0＝Switch2・即日、1＝フィギュア・3日、2＝卸の一覧から消えた、3＝PS5。 */
  await env.DB.prepare(`UPDATE mw_stock SET kishu='b2cchara_figure', ship_days=3, ship_text='3営業日', wholesale=5000, stock=2 WHERE jan=?1`).bind(janOf(1)).run();
  await env.DB.prepare(`UPDATE mw_stock SET gone_at='2026-12-20T00:00:00Z' WHERE jan=?1`).bind(janOf(2)).run();
  await env.DB.prepare(`UPDATE mw_stock SET kishu='P5' WHERE jan=?1`).bind(janOf(3)).run();
  /* eBay：0＝W- の出品中、1＝W- の出品は終わった印あり。 */
  for(const [i,id] of [[0,'357700000001'],[1,'357700000002']])
    await env.DB.prepare(`INSERT INTO items (asin, cond, ebay_sku, ebay_item_id, updated_at) VALUES (?1,'new',?2,?3,'2026-12-20T00:00:00Z')`).bind('W'+janOf(i).slice(-9),'W-'+janOf(i),id).run();
  await env.DB.prepare(`INSERT INTO item_end (item_id, asin, cond, sku, status, at) VALUES ('357700000002','x','new','W-x','Ended','2026-12-20T00:00:00Z')`).run();
  try{ await env.DB.prepare(`INSERT INTO mw_amz_now (jan,low,self,fba,at) VALUES (?1,9100,1,1,'2026-12-21T00:00:00Z')`).bind(janOf(0)).run(); }catch(e){ console.log('   (mw_amz_now: '+e.message+')'); }
};
const lastDrive=()=>{ const g=gcalls.filter((x)=>/upload\/drive/.test(x.url)); return g[g.length-1]; };

console.log('=== ① 7分の回のあと：全 JAN をまるごと上書き ===');
let envA, fileA;
{
  envA=env0(); await cfg(envA,{ mwAutoMode:'100' }); await seed(envA);
  mode={ fail2:true, drive:200 }; nCall=0; gcalls=[];
  const r=await W.jobMwAutoPrice(envA,{ deadline: Date.now()+60000 });
  const d=lastDrive();
  ok(r.ok&&r.price_n===44,'値段は今までどおり取る（44件・卸の一覧から消えた1件は今までどおり取らない）');
  ok(!!d&&d.method==='PATCH'&&d.url==='https://www.googleapis.com/upload/drive/v3/files/'+FILE_ID+'?uploadType=media&supportsAllDrives=true','★★★Drive は files.update（PATCH・中身の差し替え）でファイル ID に書く');
  ok(!gcalls.some((x)=>/drive\/v3\/files(\?|$)/.test(x.url)&&x.method==='POST'),'★★★新しいファイルを作る呼び出しはしない');
  ok(d.auth==='Bearer '+GTOKEN&&/application\/json/.test(d.ct),'サービスアカウントで取ったトークンで書く');
  ok(jwt&&jwt.v&&jwt.h.alg==='RS256'&&jwt.c.iss==='pj-drive@pj-test.iam.gserviceaccount.com'&&jwt.c.scope==='https://www.googleapis.com/auth/drive'&&jwt.c.aud==='https://oauth2.googleapis.com/token'&&jwt.c.exp-jwt.c.iat===3600&&jwt.grant==='urn:ietf:params:oauth:grant-type:jwt-bearer','★★サービスアカウントの鍵で署名した JWT（RS256）でトークンを取る');
  fileA=JSON.parse(d.body);
  const keys=Object.keys(fileA);
  ok(keys.join(',')==='fields,updated_at,last_run,count,items','★★★先頭に "fields"、続いて updated_at・last_run・count・items');
  ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(fileA.updated_at),'updated_at は日本時間（+09:00）');
  const n=(await envA.DB.prepare('SELECT COUNT(*) AS n FROM mw_amz').first()).n;
  ok(fileA.count===n&&fileA.items.length===n&&n===47,'★★★count＝mw_amz の行数（1行＝1JAN・'+n+'）');
  const lr=fileA.last_run;
  console.log('   last_run '+JSON.stringify(lr));
  ok(lr.type==='mw-auto7'&&/\+09:00$/.test(lr.at)&&lr.asked===44&&lr.failed===20&&lr.ok===lr.asked-lr.failed-fileA.items.filter((x)=>x.status==='no_offer').length,'★★last_run：回の種類・時刻・件数・取れた数・失敗の数');
  const it0=fileA.items.find((x)=>x.jan===janOf(0));
  console.log('   '+JSON.stringify(it0));
  const want='jan,asin,title,kind,platform,rank,mw_price,mw_stock,mw_ship_today,ebay_listed,fetched_at,run_type,low,low_n,total_offers,now_low,amazon_self,fba_n,buybox,new_n,used_low,used_n,used_at,status,error';
  ok(fileA.items.every((x)=>Object.keys(x).join(',')===want),'★★★items の列（offers・low_body・low_ship は入れない）');
  ok(fileA.items.every((x)=>!('offers' in x)&&!('cond' in x)),'★★安い順の出品10件は入れない・1行＝1JAN（cond なし）');
  ok(Object.keys(fileA.fields).filter((k)=>want.split(',').includes(k)).length===25&&/新品の最安値/.test(fileA.fields.low)&&/no_asin/.test(fileA.fields.status),'★★fields に各キーの意味（日本語）');
  ok(it0.asin===asinOf(0)&&it0.title==='【新品】テスト商品 0'&&it0.status==='ok'&&it0.run_type==='mw-auto7'&&it0.total_offers===4&&it0.now_low===9100&&it0.amazon_self===1
    &&it0.used_low===4800&&it0.used_n===2&&it0.used_at==='2026-12-20T10:00:00+09:00'&&/\+09:00$/.test(it0.fetched_at)&&it0.error==='','★★1行の中身（商品名・回の種類・出品の数・すぐ発送・Amazon 本体・中古は used_*）');
  const it1=fileA.items.find((x)=>x.jan===janOf(1)), it2=fileA.items.find((x)=>x.jan===janOf(2)), it3=fileA.items.find((x)=>x.jan===janOf(3));
  ok(it0.kind==='game'&&it0.platform==='Switch2'&&it0.rank===1234&&it0.mw_price===3300&&it0.mw_stock===9&&it0.mw_ship_today===true&&it0.ebay_listed===true,
    '★★★卸値（税込 3,000×1.1）・卸の在庫数・即日発送・種類 game・機種 Switch2・ランキング・eBay に出品中');
  ok(it1.kind==='figure'&&it1.platform===''&&it1.mw_price===5500&&it1.mw_stock===2&&it1.mw_ship_today===false&&it1.ebay_listed===false&&it1.rank===null,
    '★★フィギュアは機種が空・3日発送は false・終わった出品は ebay_listed=false・ランキングが無ければ空');
  ok(it2.mw_stock===0&&it2.mw_ship_today===false&&it3.platform==='PS5'&&fileA.items.find((x)=>x.jan===janOf(45)).mw_price===3300,'卸の一覧から消えた JAN は在庫 0・PS5・ASIN の無い JAN にも卸の値');
  const db=Object.fromEntries((await envA.DB.prepare('SELECT jan, low FROM mw_amz').all()).results.map((x)=>[x.jan,x.low]));
  const okIt=fileA.items.filter((x)=>x.status==='ok');
  ok(okIt.length>0&&fileA.items.every((x)=>x.low===(db[x.jan]==null?null:db[x.jan])),'★★★low は同じ JAN の mw_amz.low と同じ（'+okIt.length+'件）');
  const st={}; for(const x of fileA.items)st[x.status]=(st[x.status]||0)+1;
  console.log('   status '+JSON.stringify(st));
  ok(st.failed===20&&fileA.items.filter((x)=>x.status==='failed').every((x)=>/HTTP 500/.test(x.error)&&x.low===null),'★★★取れなかった20件は status=failed（理由つき）');
  ok(st.no_offer>0&&fileA.items.filter((x)=>x.status==='no_offer').every((x)=>x.total_offers===0),'★★★出品が無い商品は no_offer（failed と分ける）');
  ok(st.no_asin===2&&fileA.items.filter((x)=>x.status==='no_asin').every((x)=>x.asin===''&&/ASIN|JAN/.test(x.error)),'★★★ASIN の無い JAN も asin 空・no_asin で入れる');
  const last=JSON.parse((await envA.DB.prepare(`SELECT v FROM sync_state WHERE k='gdrive.amz.last'`).first()).v);
  ok(last.ok===true&&last.count===47&&last.bytes===Buffer.byteLength(d.body)&&last.run_type==='mw-auto7'&&last.http===200,'★★最後の書き出し（時刻・件数・成功・大きさ）を控える');
  const allDb=JSON.stringify((await envA.DB.prepare(`SELECT k, v FROM sync_state`).all()).results)+JSON.stringify((await envA.DB.prepare(`SELECT note FROM sync_runs`).all()).results)
    +JSON.stringify([...envA.SYNC_CACHE._m.entries()].filter(([k])=>k!=='lwa:token'));
  ok(!/3300|5500|"mw_price"|wholesale/.test(allDb.replace(/"k":"ui\.settings"[^}]*/g,'')),'★★★卸値・卸の在庫は Drive のファイルの中だけ（D1 の控え・notes・KV に出さない）');
  ok(!allDb.includes(GTOKEN)&&!allDb.includes('SECRET-1234')&&!allDb.includes('PRIVATE KEY')&&!allDb.includes(FILE_ID)&&!d.body.includes(GTOKEN),'★★★鍵・トークン・ファイル ID は D1・KV・ファイルの中に残さない');
}

console.log('=== ② 次の回：前の回の結果は控えから引き継ぐ ===');
{
  mode={ fail2:false, drive:200 }; nCall=0; gcalls=[];
  const run=W.newRun('pricing'); run.amzKind='pricing-hot';
  await W.amazonLowest(envA,run,[{ asin:asinOf(1), cond:'new' }]);
  await W.saveRun(envA,run);
  const f=JSON.parse(lastDrive().body);
  ok(f.last_run.type==='pricing-hot'&&f.last_run.asked===1&&f.count===47,'★★Amazon を呼んだ回はどれも書き出す（3時間ごとの最安値の回も）');
  const a=f.items.filter((x)=>x.status==='failed').length, b=fileA.items.filter((x)=>x.status==='failed').length;
  ok(a===b&&f.items.find((x)=>x.jan===janOf(0)).run_type==='mw-auto7','前の回の結果（failed・回の種類）は控えから引き継ぐ（D1 の値が同じあいだ）');
  const run2=W.newRun('x'); gcalls=[]; await W.saveRun(envA,run2);
  ok(!gcalls.length,'Amazon を呼ばなかった回は書き出さない');
}

console.log('=== ③ Drive に書けない・鍵が無い：値段の更新は止めない ===');
for(const [lab,extra,dm,re] of [['Drive が 403',{},403,/書く権限がありません（HTTP 403/],['鍵の形が違う',{ GOOGLE_SA_KEY:'{"x":1}' },200,/鍵（GOOGLE_SA_KEY）の形が違います/]]){
  const env=env0(extra); await cfg(env,{ mwAutoMode:'100' }); await seed(env);
  mode={ fail2:true, drive:dm }; nCall=0; gcalls=[];
  const r=await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  const a=JSON.stringify((await env.DB.prepare('SELECT jan, low, err FROM mw_amz ORDER BY jan').all()).results);
  const b=JSON.stringify((await envA.DB.prepare('SELECT jan, low, err FROM mw_amz ORDER BY jan').all()).results);
  const note=String((await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind='mw-auto7' ORDER BY id DESC LIMIT 1`).first()).note);
  const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='gdrive.amz.last'`).first()).v);
  ok(r.ok&&r.price_n===44&&a===b,'★★★'+lab+'ときも mw_amz は同じに更新される');
  ok(re.test(note)&&(note.match(/Drive への書き出しに失敗/g)||[]).length===1&&!/SECRET|insufficient|PRIVATE/.test(note),'★★★'+lab+'：run.notes に1行（応答の本文・鍵は書かない）');
  ok(last.ok===false&&re.test(last.why)&&!/SECRET/.test(JSON.stringify(last)),'⚙ の1行に失敗と理由');
}
{
  const env=env0({ GOOGLE_SA_KEY:'', GDRIVE_AMZ_FILE_ID:'' }); await cfg(env,{ mwAutoMode:'100' }); await seed(env);
  mode={}; nCall=0; gcalls=[];
  await W.jobMwAutoPrice(env,{ deadline: Date.now()+60000 });
  const note=String((await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind='mw-auto7' ORDER BY id DESC LIMIT 1`).first()).note);
  const last=JSON.parse((await env.DB.prepare(`SELECT v FROM sync_state WHERE k='gdrive.amz.last'`).first()).v);
  ok(!gcalls.length&&!/Drive/.test(note)&&last.ok===false&&/まだ入っていません/.test(last.why)&&last.count===47,'鍵がまだ無いときは Drive を呼ばず、⚙ に「まだ入っていません」（notes には書かない）');
  ok(!/保存先|pj-amz-log|R2/.test(note),'★★R2 の「保存先が無い」の行も出ない（12/22 R2 は取りやめ）');
}

console.log('=== ④ /amz/drive（⚙ の1行）・通り道の決まり ===');
{
  const d=(await asJson(await worker.fetch(new Request('https://x/amz/drive',{ headers:{ 'X-PJ-Key':'k' } }),envA,{}))).body;
  ok(d.ok&&d.last&&d.last.ok===true&&d.last.count===47&&d.last.bytes>0&&d.key_set===true&&d.file_set===true,'★★最後の書き出し（時刻・件数・成功/失敗・大きさ）と、鍵が入っているか（はい/いいえだけ）');
  ok(!JSON.stringify(d).includes(FILE_ID)&&!JSON.stringify(d).includes('PRIVATE'),'鍵・ファイル ID の値は返さない');
  const no=await worker.fetch(new Request('https://x/amz/drive'),envA,{});
  ok(no.status===401,'キーが無ければ 401');
  let blocked=0, passed=0;
  for(const [m,u,w] of [['POST','https://www.googleapis.com/upload/drive/v3/files?uploadType=media',true],['POST','https://www.googleapis.com/drive/v3/files',true],
    ['PATCH','https://www.googleapis.com/upload/drive/v3/files/'+FILE_ID+'?uploadType=media&supportsAllDrives=true',false],['DELETE','https://www.googleapis.com/drive/v3/files/'+FILE_ID,true],
    ['PATCH','https://www.googleapis.com/drive/v3/files/'+FILE_ID,true]]){
    try{ W.assertReadOnly(u,m,{},w); passed++; }catch(e){ if(/blocked_by_readonly_guard/.test(e.message))blocked++; }
  }
  try{ W.assertReadOnly('https://www.googleapis.com/upload/drive/v3/files/'+FILE_ID+'?uploadType=media&supportsAllDrives=true','PATCH',{},true); passed++; }catch(e){}
  ok(blocked===5&&passed===1,'★★★Drive に作る・消す呼び出しは通り道で止める（差し替えも write:true のときだけ）');
}
T.done();
