/* Worker：MW の小さい写真を拡大して使う・カテゴリ候補を調べる（8.179・カジの依頼）

   ・⚙ mwPicUpOn（既定 切）が切なら今までどおり（長辺 500px 未満は使わない）
   ・入なら、長辺 300〜499px の写真を「拡大して使う」（up=1・中身を返す）。300px 未満は今までどおり外す。500px 以上は今までどおり
   ・画面が長辺 1000px に拡大して上げた控え（saved に up・w・h）で、mw_img に up=1・up_from（元の長辺）・上げた大きさを控える
   ・GET /mw/img が up・up_from を返す（出品リストの「拡大」の印）。取り直したら印を消す
   ・migrate-0090（列を足すだけ・今ある行は up=0）
   ・Actions の cat_find：英語の言葉 → eBay の getCategorySuggestions の上位3件を控える（読むだけ） */
import fs from 'node:fs';
import { harness, loadWorker, makeEnv, asJson } from './lib.mjs';
import * as DIAG from '../proxy-sync/d1-diag.mjs';
const T=harness('Worker：MW の小さい写真の拡大・カテゴリ候補（8.179）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('mwpicup');
const env=makeEnv({ EBAY_CLIENT_ID:'cid', EBAY_CLIENT_SECRET:'sec' });
let calls=[], imgs={}, tax={};
globalThis.fetch=async(u,i)=>{
  const url=String(u); calls.push(url);
  if(/identity\/v1\/oauth2\/token/.test(url))return new Response(JSON.stringify({ access_token:'tok', expires_in:7200 }),{status:200});
  if(/get_category_suggestions/.test(url)){
    const q=new URL(url).searchParams.get('q');
    return new Response(JSON.stringify({ categorySuggestions:(tax[q]||[]).map((c)=>({ category:{ categoryId:c[0], categoryName:c[1] },
      categoryTreeNodeAncestors:[{ categoryName:'Video Games & Consoles' }] })) }),{status:200});
  }
  if(/matchingworld\.asia/.test(url)){
    const v=imgs[url]; if(!v)return new Response('nf',{status:404});
    return new Response(v,{status:200,headers:{'content-type':'image/jpeg'}});
  }
  if(/discord/.test(url))return new Response(null,{status:204});
  throw new Error('外へ出てはいけない: '+url);
};
function jpeg(w,h){
  const head=[0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,(h>>8)&255,h&255,(w>>8)&255,w&255,0x03,0x01,0x11,0x00,0x02,0x11,0x01,0x03,0x11,0x01];
  const a=new Uint8Array(head.length+40); a.set(head,0); return a;
}
const setCfg=async(set)=>{ const at=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2) ON CONFLICT(k) DO UPDATE SET v=excluded.v`)
    .bind(JSON.stringify({ at, settings:set||{} }),at).run(); };
const call=async(path,body)=>(await asJson(await worker.fetch(new Request('https://x'+path,
  body?{ method:'POST', headers:{ 'X-PJ-Key':'k','content-type':'application/json' }, body:JSON.stringify(body) }:{ headers:{ 'X-PJ-Key':'k' } }),env,{ waitUntil(){} }))).body;
const J='4902370550467';
const U=(id)=>W.mwImgUrl(id);
imgs[U(1001)]=jpeg(800,600);   // そのまま使える
imgs[U(1002)]=jpeg(400,300);   // 拡大の対象（300〜499）
imgs[U(1003)]=jpeg(250,250);   // 小さすぎる（300 未満）
imgs[U(1004)]=jpeg(300,200);   // ちょうど 300

console.log('=== ① 表（migrate-0090）===');
{
  const mg=fs.readFileSync(new URL('../proxy-sync/migrate-0090-mw-img-up.sql',import.meta.url),'utf8');
  ok(/ALTER TABLE mw_img ADD COLUMN up INTEGER NOT NULL DEFAULT 0/.test(mg)&&/ALTER TABLE mw_img ADD COLUMN up_from INTEGER/.test(mg)&&!/UPDATE |DELETE /.test(mg.replace(/^--.*$/mg,'')),'★列を足すだけ（今ある行は up=0）');
  ok(W.schemaFixOf('up_from')==='migrate-0090-mw-img-up.sql'&&W.MW_IMG_UP_MIN===300,'足りないときに流すファイル・拡大する下限 300px');
}

console.log('=== ② ⚙が切：今までどおり ===');
{
  await setCfg({});
  const r=await call('/mw/img',{ jan:J, ids:['1001','1002','1003','1004'] });
  const s=r.rows.map((x)=>[x.long,x.ok,x.up]);
  console.log('   '+JSON.stringify(s));
  ok(r.ok&&r.good===1&&r.rows[0].ok&&!r.rows[1].ok&&!r.rows[2].ok&&!r.rows[3].ok&&r.rows.every((x)=>!x.up),'★★★⚙が切なら、長辺 500px 未満は今までどおり使わない（拡大しない）');
  ok(/500px未満なので使えません/.test(r.rows[1].err)&&!r.rows[1].b64,'理由も今までどおり・中身は返さない');
  ok(r.up_on===false,'切と返す');
}

console.log('=== ③ ⚙が入：300〜499px は拡大して使う・300px 未満は外す ===');
{
  await setCfg({ mwPicUpOn:true });
  const r=await call('/mw/img',{ jan:J, ids:['1001','1002','1003','1004'] });
  console.log('   '+JSON.stringify(r.rows.map((x)=>[x.long,x.ok,x.up,x.err])));
  ok(r.up_on&&r.rows[0].ok&&!r.rows[0].up,'500px 以上は今までどおり（拡大しない）');
  ok(r.rows[1].ok&&r.rows[1].up===1&&!!r.rows[1].b64,'★★★長辺 400px は「拡大して使う」（中身を返す＝画面が拡大して上げる）');
  ok(r.rows[3].ok&&r.rows[3].up===1,'ちょうど 300px も拡大の対象');
  ok(!r.rows[2].ok&&/300px未満なので拡大もしません/.test(r.rows[2].err),'★★300px 未満は今までどおり外す');
  ok(r.good===3&&r.up_n===2,'使える 3枚（うち拡大 2枚）');
  const pr=await call('/mw/img',{ jan:J, ids:['1002'], probe:1 });
  ok(pr.rows[0].ok&&pr.rows[0].up===1&&!pr.rows[0].b64,'大きさだけ調べる（probe）も「拡大して使う」と返す（中身は返さない）');
}

console.log('=== ④ 拡大して上げた控え・GET で印を返す・取り直したら消す ===');
{
  const url=(n)=>'https://pj-img.example.workers.dev/i/20261206/0123abcd-4567-89ab-cdef-01234567890'+n+'.jpg';
  await call('/mw/img',{ jan:J, ids:['1001','1002','1003','1004'] });
  const s=await call('/mw/img',{ jan:J, saved:[{ pos:0, url:url(0) },{ pos:1, url:url(1), up:1, w:1000, h:1000 },{ pos:3, url:url(3), up:1, w:1000, h:667 }] });
  ok(s.ok&&s.n===3&&s.up_n===2,'控えた 3枚（拡大 2枚）');
  const g=await call('/mw/img?jan='+J+'&app=474');
  const by={}; g.rows.forEach((x)=>{ by[x.pos]=x; });
  console.log('   '+JSON.stringify(g.rows.map((x)=>[x.pos,x.ok,x.up,x.up_from,x.w,x.h,x.long_px])));
  ok(by[1].up===1&&by[1].up_from===400&&by[1].w===1000&&by[1].long_px===1000&&by[1].url===url(1),'★★拡大した写真は up=1・元の長辺（400）・上げた大きさ（1000px）を控える');
  ok(by[0].up===0&&by[0].long_px===800,'拡大していない写真はそのまま');
  ok(by[3].up===1&&by[3].up_from===300&&by[3].h===667,'もう1枚も控える');
  const bad=await call('/mw/img',{ jan:J, saved:[{ pos:2, url:url(2), up:1, w:1000, h:1000 }] });
  const g2=await call('/mw/img?jan='+J+'&app=474');
  ok(g2.rows.filter((x)=>x.pos===2)[0].up===0,'使えない写真（300px 未満）には拡大の印を付けない');
  await call('/mw/img',{ jan:J, ids:['1001','1001'] });
  const g3=await call('/mw/img?jan='+J+'&app=474');
  ok(g3.rows.filter((x)=>x.pos===1)[0].up===0,'取り直したら拡大の印を消す');
  await setCfg({});
  await call('/mw/img',{ jan:J, ids:['1002'] });
  const g4=await call('/mw/img?jan='+J+'&app=474');
  ok(g4.rows.filter((x)=>x.pos===0)[0].up===0&&!g4.rows.filter((x)=>x.pos===0)[0].ok,'⚙を切にして取り直すと、今までどおり使わない');
}

console.log('=== ⑤ カテゴリ候補（Actions の cat_find・読むだけ）===');
{
  tax['microSD card for Nintendo Switch']=[['96991','Memory Cards'],['171831','Other Video Game Accessories'],['182172','Memory Cards & Adapters']];
  tax['screen protector for Nintendo Switch']=[['171833','Screen Protectors'],['171831','Other Video Game Accessories']];
  const sql=DIAG.catFindKickSql("microSD card for Nintendo Switch| screen protector for Nintendo Switch |<script>'x",new Date().toISOString());
  ok(/'cat\.find\.kick','microSD card for Nintendo Switch\|screen protector for Nintendo Switch\|script x'/.test(sql),'言葉は英数字と少しの記号だけ（「|」区切り）');
  await env.DB.prepare(sql).run();
  calls=[];
  const r=await W.jobCatFindKick(env);
  console.log('   '+JSON.stringify(r.rows.map((x)=>[x.q,x.cands.map((c)=>c.code)])));
  ok(r.rows.length===3&&r.rows[0].cands.length===3&&r.rows[0].cands[0].code==='96991'&&r.rows[1].cands[0].code==='171833','★★上位3件を控える');
  ok(calls.every((u)=>/oauth2\/token|get_category_suggestions/.test(u)),'eBay へは認証とカテゴリ候補だけ（読むだけ）');
  const again=await W.jobCatFindKick(env);
  ok(again.skip==='no_kick','印は1回だけ');
  const v=(await env.DB.prepare(`SELECT v FROM sync_state WHERE k='cat.find.last'`).first()).v;
  const txt=DIAG.catFindText(v).join('\n');
  console.log(txt.split('\n').map((x)=>'   '+x).join('\n'));
  ok(/「microSD card for Nintendo Switch」/.test(txt)&&/1\. 96991　Memory Cards/.test(txt)&&/3\. 182172/.test(txt),'診断の文（言葉ごとに上位3件）');
}
await T.done();
