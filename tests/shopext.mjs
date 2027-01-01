/* Worker：Google & YouTube のアプリを入れた店で、オンラインストアを見分ける・
   会員用の商品を Google に出さない（8.261）

   2027/1/1、Google ショッピングのために Google & YouTube のアプリを入れたら、
   ① 「先の日付で公開できるチャネルは1つだけ」と決めていた pj-sync が、オンラインストアを
      見つけられなくなった（会員向けの自動配信・非公開の確かめ・海外向けの照合が止まる）
   ② Shopify が全商品を自動で Google のチャネルに入れ、**非公開の会員用の商品まで入った**
   ここで見ること：
   ・印（supportsFuturePublishing）が2つ以上でも、オンラインストアを選ぶ（名前 → 番号がいちばん小さいもの）
   ・会員用（sub-・one-）は、作るとき・非公開にそろえるときに Google からも外す
   ・毎時の見回りで、会員用の商品だけを外す（海外向け os-・ほかの商品は触らない）
   ・アプリが無い店では、今までと同じ（よけいな問い合わせをしない） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { harness, loadWorker, makeEnv, asJson, get, post } from './lib.mjs';
const T=harness('Worker：Google のアプリがある店のオンラインストアと会員用の商品（8.261）');
const ok=T.ok;
const { worker, T:W }=await loadWorker('shopext');
const HERE=path.dirname(fileURLToPath(import.meta.url));

/* ---- 作り物の Shopify（カジの店と同じ並び：オンラインストアの名前は返らない）---- */
const P=(n)=>'gid://shopify/Publication/'+n;
const ONLINE=P(121179635875), POS=P(121179668643), SHOP=P(121179701411), GOOGLE=P(153726976163), OVER=P(133353570467);
let gql=[], prods={}, google=true, stuck={}, ngUnpub='', extErr='', wide=false;
const J=(v,st)=>new Response(JSON.stringify(v),{status:st||200, headers:{'content-type':'application/json'}});
const inPub=(p,id)=>id===OVER?!!p.over:(id===GOOGLE?!!p.google:(id===ONLINE?p.online!==false:false));
globalThis.fetch=async(u,i)=>{
  const url=String(u), o=i||{};
  if(/myshopify\.com\/admin\/oauth\/access_token/.test(url))
    return J({ access_token:'shpat-SECRET', expires_in:86399,
      scope:'write_products,write_publications' });
  if(/myshopify\.com\/admin\/api\//.test(url)){
    const b=JSON.parse(String(o.body||'{}'));
    const name=(/(?:query|mutation)\s+(\w+)/.exec(b.query)||[])[1]||'';
    gql.push({ name, v:b.variables, q:b.query });
    if(name==='pjReady')return J({ data:{ shop:{ name:'店' },
      locations:{ nodes:[{ id:'gid://shopify/Location/1', name:'本店' }] },
      publications:{ nodes:(google?[{ id:GOOGLE, supportsFuturePublishing:true, catalog:null }]:[]).concat([
        { id:SHOP, supportsFuturePublishing:false, catalog:null },
        { id:ONLINE, supportsFuturePublishing:true, catalog:null },
        { id:POS, supportsFuturePublishing:false, catalog:null },
        { id:OVER, supportsFuturePublishing:false, catalog:{ title:'Overseas products' } }]) } } });
    if(name==='pjStat'){
      const h=b.variables.identifier.handle, p=prods[h];
      if(!p)return J({ data:{ productByIdentifier:null } });
      const out={ id:'gid://shopify/Product/'+h, handle:h, title:h, status:p.status, on:inPub(p,b.variables.on) };
      Object.keys(b.variables).filter((k)=>/^o\d+$/.test(k)).forEach((k)=>{ out['ov'+k.slice(1)]=inPub(p,b.variables[k]); });
      return J({ data:{ productByIdentifier:out } });
    }
    if(name==='pjUnlist'){ const h=b.variables.product.id.split('/').pop();
      prods[h].status=b.variables.product.status;
      return J({ data:{ productUpdate:{ product:{ id:b.variables.product.id, status:prods[h].status }, userErrors:[] } } }); }
    if(name==='pjPub'){ const h=b.variables.id.split('/').pop();
      if(prods[h]&&b.variables.pub===ONLINE)prods[h].online=true;
      if(prods[h]&&b.variables.pub===GOOGLE)prods[h].google=true;
      return J({ data:{ publishablePublish:{ userErrors:[] } } }); }
    if(name==='pjUnpub'){ const h=b.variables.id.split('/').pop(), id=b.variables.pub;
      if(ngUnpub&&id===ngUnpub)return J({ data:{ publishableUnpublish:{ userErrors:[{ field:null, message:'外せません（試験）' }] } } });
      if(prods[h]&&!stuck[h]){ if(id===OVER)prods[h].over=false; if(id===GOOGLE)prods[h].google=false; if(id===ONLINE)prods[h].online=false; }
      return J({ data:{ publishableUnpublish:{ userErrors:[] } } }); }
    if(name==='pjSet'){ const h=b.variables.input.handle;
      /* Shopify は、作った商品を自動で Google・海外向けカタログにも入れる。 */
      prods[h]={ status:'UNLISTED', over:true, online:false, google:google };
      return J({ data:{ productSet:{ product:{ id:'gid://shopify/Product/'+h, handle:h, status:'UNLISTED',
        variants:{ nodes:[{ id:'gid://v/'+h, inventoryItem:{ id:'gid://shopify/InventoryItem/'+h } }] } }, userErrors:[] } } }); }
    if(name==='pjExt'){
      if(extErr)return J({ errors:[{ message:extErr }] });
      const n=(/publication_ids:(\d+)/.exec(b.variables.q)||[])[1];
      const noExport=/-tag:export/.test(b.variables.q);
      /* wide … 絞り込みが効かず、全部の商品が返ったとき。 */
      const all=Object.keys(prods).filter((h)=>wide||(inPub(prods[h],P(n))&&!(noExport&&/^os-/.test(h))));
      const per=2, at=Number(b.variables.after||0), part=all.slice(at,at+per);
      return J({ data:{ products:{ pageInfo:{ hasNextPage:at+per<all.length, endCursor:String(at+per) },
        nodes:part.map((h)=>({ id:'gid://shopify/Product/'+h, handle:h, status:prods[h].status, on:inPub(prods[h],b.variables.p) })) } } });
    }
    if(name==='pjInv')return J({ data:{ inventorySetQuantities:{ userErrors:[] } } });
    if(name==='pjCats')return J({ data:{ catalogs:{ nodes:[] } } });
    return J({ data:{} });
  }
  if(/\/api\/webhooks\//.test(url))return new Response(null,{status:204});
  if(/discord\.com\/api/.test(url))return J({ id:String(900000+gql.length), name:'部屋', guild_id:'1' });
  return J({});
};
const reset=()=>{ gql=[]; prods={}; google=true; stuck={}; ngUnpub=''; extErr=''; wide=false; W.shopReset(); };
const NOW=new Date().toISOString();
const env0=(extra)=>makeEnv(Object.assign({ STAFF_KEY:'staff-key-123', DISCORD_BOT_TOKEN:'bot-token-xyz',
  SHOPIFY_CLIENT_ID:'cid', SHOPIFY_CLIENT_SECRET:'csec-SECRET' },extra||{}));
const setCfg=(env,o)=>env.DB.prepare(
  `INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)
   ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at`)
  .bind(JSON.stringify({ at:NOW, settings:Object.assign({ subOn:true, subChMonitor:'1234567890', subChPre:'777',
    gdIdxOn:false, subMonNote:false, subDomain:'omakase-ship.myshopify.com' },o||{}) }),NOW).run();
const api=async(env,p,body)=>(await asJson(await worker.fetch(body?post(p,body):get(p),env,{}))).body;
const sub=(env,jan)=>env.DB.prepare(
  `INSERT INTO mw_sub (jan,on_sale,max_qty,price,grades,put_at,loaded_at,at,created_at)
   VALUES (?1,1,1,3645,'',?2,?2,?2,?2)`).bind(jan,NOW).run();
const visOf=async(env,jan)=>String(((await env.DB.prepare(
  `SELECT shop_vis FROM mw_sub WHERE jan=?1`).bind(jan).first())||{}).shop_vis||'');
const unpubs=(id)=>gql.filter((x)=>x.name==='pjUnpub'&&x.v.pub===id).map((x)=>x.v.id.split('/').pop());
const A='4902370550467', B='4902370550474';

console.log('=== オンラインストアの見つけ方（shopOnlinePick）===');
{
  const f=(id,fut,title)=>({ id:P(id), supportsFuturePublishing:fut, catalog:title===undefined?null:{ title:title } });
  let r=W.shopOnlinePick([f(5,false),f(9,true,'オンラインストア'),f(3,false,'Overseas products')]);
  ok(r.pub===P(9)&&r.ext.length===0,'★★★印が1つ … 今までどおり（外す先は無い）');
  r=W.shopOnlinePick([f(153726976163,true),f(121179635875,true),f(121179668643,false)]);
  ok(r.pub===P(121179635875)&&r.ext.join()===P(153726976163),
     '★★★印が2つ・名前が返らない（カジの店）… 番号がいちばん小さいもの。残りは Google として返す');
  r=W.shopOnlinePick([f(200,true,'Online Store'),f(100,true,'ほかのアプリ')]);
  ok(r.pub===P(200)&&r.ext.join()===P(100),'★★印が2つ・名前で決まる … 名前が先');
  r=W.shopOnlinePick([f(7,false,'オンラインストア'),f(8,false)]);
  ok(r.pub===P(7)&&r.ext.length===0,'★印が無くても名前で決まる');
  r=W.shopOnlinePick([f(7,false),f(8,false)]);
  ok(r.pub===''&&r.ext.length===0,'★★決められないときは空（今までどおり「見つかりません」）');
  ok(W.shopOnlinePick(null).pub==='','★返事が空でも落ちない');
}

console.log('\n=== 非公開にそろえる（/shop/unlist）：Google からも外す ===');
{
  reset();
  const env=env0(); await setCfg(env,{}); await sub(env,A); await sub(env,B);
  prods={ ['sub-'+A]:{ status:'UNLISTED', google:true }, ['sub-'+B]:{ status:'UNLISTED', google:false },
          ['os-'+A]:{ status:'ACTIVE', over:true, google:true } };
  let r=await api(env,'/shop/unlist',{ kind:'sub', approve:false });
  console.log('   '+JSON.stringify({ ext_n:r.ext_n, ext_in:r.ext_in, need:r.need, vis:r.vis }));
  ok(r.ok===true&&r.ext_n===1&&r.ext_in===1&&r.over_in===0&&r.need===1,'★★★Google に入っている会員用の商品を見つける（確かめるだけ）');
  ok(r.vis['sub-'+A]==='ext'&&r.vis['sub-'+B]==='ok','★★★入っている品は ok にしない（配信しない）');
  ok(unpubs(GOOGLE).length===0&&prods['sub-'+A].google===true,'★★確かめるだけのときは何も変えない');
  ok(/Google/.test(W.shopVisJa('ext')),'★理由を日本語で出す');
  gql=[];
  r=await api(env,'/shop/unlist',{ kind:'sub', approve:true });
  ok(r.done===1&&r.fail===0&&r.ok_all===2&&unpubs(GOOGLE).join()==='sub-'+A,'★★★そろえると Google から外れる（入っている品だけ）');
  ok(prods['sub-'+A].google===false&&prods['sub-'+A].online!==false&&await visOf(env,A)==='ok','★★★オンラインストアには残る（リンクで開ける）');
  ok(prods['os-'+A].google===true&&prods['os-'+A].over===true,'★★★海外向け（os-）は触らない');
  /* 外したと返すのに外れていない。 */
  prods['sub-'+A].google=true; stuck['sub-'+A]=1;
  r=await api(env,'/shop/unlist',{ kind:'sub', approve:true });
  ok(r.fail===1&&r.vis['sub-'+A]==='ext'&&/Google/.test(r.errors.join('')),'★★★外れていなければ「Google に入っています」と出して配らない');
  /* 海外向けカタログと Google の両方。 */
  stuck={}; prods['sub-'+B]={ status:'DRAFT', over:true, google:true, online:false };
  gql=[];
  r=await api(env,'/shop/unlist',{ kind:'sub', approve:true });
  ok(r.fail===0&&prods['sub-'+B].status==='UNLISTED'&&prods['sub-'+B].over===false&&prods['sub-'+B].google===false
     &&prods['sub-'+B].online===true,'★★★下書きの品も、非公開・海外向けから外す・Google から外す・オンラインストアに公開');
  /* Google のアプリが無い店では、聞く数も今までと同じ。 */
  reset(); google=false;
  prods={ ['sub-'+A]:{ status:'UNLISTED' } };
  r=await api(env,'/shop/unlist',{ kind:'sub', approve:false, handles:['sub-'+A] });
  const st=gql.filter((x)=>x.name==='pjStat')[0];
  ok(r.ext_n===0&&r.vis['sub-'+A]==='ok'&&st&&st.v.o0===OVER&&st.v.o1===undefined,'★★アプリが無い店では、今までと同じ問い合わせ');
}

console.log('\n=== 自動配信で作る商品：Google から外せたときだけ配る ===');
{
  const G='4902370551235';
  const seed=async(env)=>{
    await setCfg(env,{ subAutoOn:true, subAutoHours:'12,20', subOn:true });
    await env.DB.prepare(
      `INSERT INTO mw_stock (jan,sha,idx,kishu,name,cond,wholesale,stock,ship_days,row_hash,pick,seen_at,created_at)
       VALUES (?1,'いろは商会',0,'NS',?2,'新品',3000,20,1,'h',1,?3,?3)`).bind(G,'テストのゲームソフト',NOW).run();
    await env.DB.prepare(
      `INSERT INTO mw_amz (jan,asin,name,price,fee_total,fee_ref,fee_fba,fee_tax,size_tier,size_long,size_wid,size_hei,
         size_g,size_cm3,rank,rank_cat,checked_at,basis,price_at)
       VALUES (?1,'B0D1GSZJ8T','テストのゲームソフト',9000,1200,700,420,80,'s',17,10.5,1.2,80,200,300,'ゲーム',?2,'カート',?2)`)
      .bind(G,NOW).run();
  };
  reset();
  const env=env0(); await seed(env);
  let r=await W.jobSubAuto(env,{ force:true });
  console.log('   作った '+r.shop.made+'・作れなかった '+r.shop.fail+'・送った '+r.sent+' '+JSON.stringify(r.errors||[]).slice(0,160));
  ok(r.shop.ready===true&&r.shop.made===1,'★★★Google のアプリがあっても、オンラインストアを見つけて商品を作る');
  ok(gql.some((x)=>x.name==='pjPub'&&x.v.pub===ONLINE)&&!gql.some((x)=>x.name==='pjPub'&&x.v.pub===GOOGLE),'★★★公開するのはオンラインストアだけ');
  ok(unpubs(GOOGLE).join()==='sub-'+G&&prods['sub-'+G].google===false&&prods['sub-'+G].online===true,'★★★Shopify が自動で入れた Google から外す');
  ok(r.sent>=1,'★★外せた品は配る');
  /* Google から外せない。 */
  reset(); ngUnpub=GOOGLE;
  const env2=env0(); await seed(env2);
  r=await W.jobSubAuto(env2,{ force:true });
  const posts=(await env2.DB.prepare(`SELECT COUNT(*) AS n FROM sub_post WHERE COALESCE(msg_id,'')<>''`).first()).n;
  console.log('   外せないとき：作れなかった '+r.shop.fail+'・送った '+r.sent);
  ok(r.shop.fail===1&&r.shop.made===0&&Number(posts)===0,'★★★Google から外せなければ、作れなかった扱いにして配らない（リストを外に出さない）');
  ok(/Google/.test(W.shopWhyJa({ why:'ext', msg:'外せません（試験）' })),'★理由に Google と出る');
}

console.log('\n=== 毎時の見回り（jobShopExt）===');
{
  reset();
  const env=env0(); await setCfg(env,{});
  prods={ ['sub-'+A]:{ status:'UNLISTED', google:true }, 'one-3':{ status:'UNLISTED', google:true },
          'plan-light':{ status:'UNLISTED', google:true }, ['sub-'+B]:{ status:'ACTIVE', google:true },
          ['os-'+A]:{ status:'ACTIVE', google:true }, 'mount-fuji-guide':{ status:'ACTIVE', google:true },
          'one-4':{ status:'UNLISTED', google:false } };
  let r=await W.jobShopExt(env);
  console.log('   '+JSON.stringify({ ext:r.ext, seen:r.seen, hit:r.hit, out:r.out, fail:r.fail }));
  ok(r.ok===true&&r.ext===1&&r.hit===4&&r.out===4&&r.fail===0,'★★★会員用（sub-・one-・非公開の月額の商品）だけを外す（2件ずつのページをめくる）');
  ok(!prods['sub-'+A].google&&!prods['one-3'].google&&!prods['plan-light'].google&&!prods['sub-'+B].google,'★★★会員用は active のままの品も外れる');
  ok(prods['os-'+A].google===true&&prods['mount-fuji-guide'].google===true,'★★★海外向け（os-）と、ほかの公開中の商品は触らない');
  ok(unpubs(ONLINE).length===0&&unpubs(SHOP).length===0&&unpubs(POS).length===0&&unpubs(OVER).length===0,'★★★オンラインストア・Shop・POS・海外向けカタログからは外さない');
  const run=await env.DB.prepare(`SELECT note FROM sync_runs WHERE kind='shop-ext'`).all();
  ok(run.results.length===1&&/4件/.test(run.results[0].note)&&!/sub-|one-|plan-|\d{13}/.test(run.results[0].note),'★★記録は件数だけ（商品名・JAN を残さない）');
  gql=[];
  r=await W.jobShopExt(env);
  const run2=await env.DB.prepare(`SELECT COUNT(*) AS n FROM sync_runs WHERE kind='shop-ext'`).first();
  ok(r.hit===0&&unpubs(GOOGLE).length===0&&Number(run2.n)===1,'★★何も入っていなければ、何も書かない（記録も増やさない）');
  /* 絞り込みが効かなかったとき。 */
  wide=true; gql=[];
  prods['one-4']={ status:'UNLISTED', google:false }; prods['one-3'].google=true;
  r=await W.jobShopExt(env);
  ok(r.out===1&&unpubs(GOOGLE).join()==='one-3','★★★絞り込みが効かなくても、本当に入っている品だけを外す');
  wide=false;
  /* 読めなかったとき。 */
  extErr='検索できません'; W.shopReset();
  r=await W.jobShopExt(env);
  ok(r.ok===false&&r.errors.length===1,'★★読めなければ理由を返す（次の回にまた見る）');
  extErr='';
  /* アプリが無い店・鍵が無い店。 */
  reset(); google=false;
  r=await W.jobShopExt(env);
  ok(r.ok===true&&r.ext===0&&!gql.some((x)=>x.name==='pjExt'),'★★★Google のアプリが無い店では、商品を読みにいかない');
  gql=[];
  const env3=makeEnv({ STAFF_KEY:'staff-key-123' }); await setCfg(env3,{});
  r=await W.jobShopExt(env3);
  ok(r.ok===true&&gql.length===0,'★★Shopify の鍵が無ければ何もしない');
  ok(W.shopExtOut({ handle:'os-1', status:'ACTIVE' })===false&&W.shopExtOut({ handle:'x', status:'DRAFT' })===false
     &&W.shopExtOut({ handle:'SUB-1', status:'ACTIVE' })===true,'★外す商品の決め方');
}

console.log('\n=== 毎時の回から呼ぶ ===');
{
  const src=fs.readFileSync(path.join(HERE,'../proxy-sync/worker.js'),'utf8');
  const a=src.indexOf('try { await jobSubNeg(env, {}); }'), b=src.indexOf('try { await jobShopExt(env); }');
  ok(a>0&&b>a&&b-a<400,'★★粗利マイナスの見回りのすぐあと（毎時7分の回）で見る');
  ok(!/fut\.length === 1\) pub = /.test(src),'★印が1つのときだけ、の古い決め方は残っていない');
}
await T.done();
