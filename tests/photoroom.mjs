/* Worker：写真の背景加工を Photoroom で（8.186・カジの依頼）

   ・POST /direct/photo/cutout … 画面が送った写真を sdk.photoroom.com/v1/segment に送り、背景を透明にした PNG をそのまま返す
   ・GET  /direct/photo/usage  … キーがあるか（sandbox か）と、今月（日本時間）使った枚数
   ・キーは Worker の秘密の値 PHOTOROOM_API_KEY。無いときは nokey（画面は「端末で」に戻す）
   ・キーはログ・返事に出さない。数えるのは PNG が返った回だけ（sandbox は分けて数える）
   ・⚙ ebayDirectOn が切なら使わない。管理者だけ */
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
const T=harness('Worker：写真の背景加工を Photoroom で（8.186）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('photoroom');
const KEY='pr_live_TESTKEY_abcd1234', SBX='sandbox_pr_TESTKEY_wxyz9876';
let calls=[], mode='ok';
const PNG=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3,4]);
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/photoroom/.test(url)){
    const fd=o.body, f=fd&&fd.get?fd.get('image_file'):null;
    calls.push({ url, method:o.method||'GET', key:(o.headers||{})['x-api-key']||'', file:f?{ size:f.size, type:f.type, name:f.name }:null, fields:fd&&fd.keys?[...fd.keys()]:[] });
    if(mode==='402')return new Response('{"detail":"not enough credits","status_code":402}',{ status:402, headers:{ 'content-type':'application/json' } });
    if(mode==='throw')throw new Error('network down');
    return new Response(PNG,{ status:200, headers:{ 'content-type':'image/png' } });
  }
  if(/discord/.test(url))return new Response(null,{ status:204 });
  throw new Error('外へ出てはいけない: '+url);
};
const mkEnv=async(extra,on)=>{
  const env=makeEnv(extra);
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
    .bind(JSON.stringify({ at:new Date().toISOString(), settings:{ ebayDirectOn:on!==false } }),new Date().toISOString()).run();
  return env;
};
const JPG=new Uint8Array(2048).fill(7);
const cut=async(env,body,type,key)=>worker.fetch(new Request('https://x/direct/photo/cutout',{ method:'POST', headers:{ 'X-PJ-Key':key||'k', 'content-type':type||'image/jpeg' }, body:body||JPG }),env,{ waitUntil(){} });
const usage=async(env)=>(await asJson(await worker.fetch(new Request('https://x/direct/photo/usage',{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
const runs=async(env)=>(await env.DB.prepare("SELECT kind, note, errors FROM sync_runs WHERE kind='direct-photo' ORDER BY rowid").all()).results;
const month=W.prMonth();

console.log('=== ① キーが無いとき ===');
{
  const env=await mkEnv({});
  const u=await usage(env);
  ok(u.ok&&u.key===false&&u.sandbox===false&&u.used===0&&u.month===month,'★usage：キーが無い（key:false）・今月 0枚');
  calls=[];
  const r=await cut(env); const b=JSON.parse(await r.text());
  ok(b.ok===false&&b.error==='nokey'&&/端末/.test(b.detail),'★cutout：nokey（画面は「端末で」に戻す）');
  ok(calls.length===0,'Photoroom は呼ばない');
}
console.log('=== ② キーがあるとき（本番） ===');
{
  const env=await mkEnv({ PHOTOROOM_API_KEY:KEY });
  calls=[]; mode='ok';
  const r=await cut(env);
  const buf=new Uint8Array(await r.arrayBuffer());
  ok(r.status===200&&r.headers.get('content-type')==='image/png'&&buf.length===PNG.length&&buf[1]===0x50,'★PNG をそのまま返す');
  ok(calls.length===1&&calls[0].url==='https://sdk.photoroom.com/v1/segment'&&calls[0].method==='POST','★sdk.photoroom.com/v1/segment に POST で1回');
  ok(calls[0].key===KEY,'キーは x-api-key で Photoroom にだけ送る');
  ok(calls[0].file&&calls[0].file.size===JPG.length&&calls[0].file.type==='image/jpeg'&&calls[0].file.name==='photo.jpg'&&calls[0].fields.join(',')==='image_file','★写真は image_file の1項目だけ（ほかの項目は送らない）');
  ok(r.headers.get('x-pr-used')==='1'&&r.headers.get('x-pr-sandbox')==='0'&&/x-pr-used/.test(r.headers.get('Access-Control-Expose-Headers')||''),'今月の枚数（1）を返す（画面が読めるように Expose）');
  await cut(env); await cut(env);
  const u=await usage(env);
  ok(u.key===true&&u.sandbox===false&&u.used===3&&u.sbx===0,'★usage：今月 3枚（本番）');
  const rs=await runs(env);
  ok(rs.length===3&&/Photoroom 1枚/.test(rs[0].note)&&/今月 3枚/.test(rs[2].note),'記録（sync_runs）に大きさ・時間・枚数');
  const all=JSON.stringify(rs)+JSON.stringify(u)+JSON.stringify((await env.DB.prepare('SELECT * FROM sync_state').all()).results);
  ok(all.indexOf('TESTKEY')<0&&all.indexOf('abcd1234')<0,'★★キーは記録・返事・D1 に出ない');
  /* 失敗は数えない */
  mode='402';
  const e=JSON.parse(await (await cut(env)).text());
  ok(e.ok===false&&e.error==='photoroom'&&e.status===402&&/クレジット/.test(e.detail),'★402 は「残りの枚数がありません」');
  mode='throw';
  const e2=JSON.parse(await (await cut(env)).text());
  ok(e2.ok===false&&/つながりません/.test(e2.detail),'つながらないとき');
  mode='ok';
  ok((await usage(env)).used===3,'★失敗した回は数えない');
  const rs2=await runs(env);
  ok(rs2.length===5&&rs2[3].errors===1&&/HTTP 402/.test(rs2[3].note)&&rs2[3].note.indexOf('credits')<0,'失敗も記録（番号だけ）');
}
console.log('=== ③ sandbox ===');
{
  const env=await mkEnv({ PHOTOROOM_API_KEY:SBX });
  calls=[];
  const r=await cut(env);
  ok(r.status===200&&r.headers.get('x-pr-sandbox')==='1','sandbox の印');
  const u=await usage(env);
  ok(u.key===true&&u.sandbox===true&&u.used===0&&u.sbx===1,'★sandbox は本番と分けて数える');
  ok(calls[0].key===SBX,'sandbox のキー（頭が sandbox_）のまま送る');
}
console.log('=== ④ 送ってよい写真だけ ===');
{
  const env=await mkEnv({ PHOTOROOM_API_KEY:KEY });
  calls=[];
  ok(JSON.parse(await (await cut(env,JPG,'text/plain')).text()).error==='bad_type','写真でないものは送らない');
  ok(JSON.parse(await (await cut(env,new Uint8Array(0))).text()).error==='empty','空は送らない');
  ok(JSON.parse(await (await cut(env,new Uint8Array(W.PR_MAX_BYTES+1))).text()).error==='too_big','12MB を超える写真は送らない');
  ok(calls.length===0,'★どれも Photoroom を呼ばない');
  const r=await cut(env,JPG,'image/webp');
  ok(r.status===200&&calls[0].file.name==='photo.webp','WEBP も送れる');
}
console.log('=== ⑤ 守り ===');
{
  const env=await mkEnv({ PHOTOROOM_API_KEY:KEY },false);
  calls=[];
  const b=JSON.parse(await (await cut(env)).text());
  ok(b.ok===false&&b.error==='off'&&calls.length===0,'★⚙ スマホで出品が切なら使わない');
  ok((await usage(env)).error==='off','usage も切');
  const env2=await mkEnv({ PHOTOROOM_API_KEY:KEY, STAFF_KEY:'s' });
  const r=await cut(env2,JPG,'image/jpeg','s');
  ok(r.status===403&&calls.length===0,'★作業者のキーでは使えない（管理者だけ）');
  let blocked=false; try{ W.assertReadOnly('https://sdk.photoroom.com/v1/segment','POST',{},false); }catch(e){ blocked=true; }
  ok(blocked,'★許可表：write を付けない呼び出しは通らない');
  let other=false; try{ W.assertReadOnly('https://sdk.photoroom.com/v2/edit','POST',{},true); }catch(e){ other=true; }
  ok(other,'許可表：ほかの Photoroom の口（v2/edit）は通らない');
  ok(W.prErrJa(403).indexOf('キー')>=0&&W.prErrJa(429).indexOf('混んで')>=0,'エラーの日本語');
}
await T.done();
