/* 画面：英題に版を入れる・80字を超えても版は残す・版が無い／同じ英題は出品前に止める（8.254・12/27 カジの依頼）。 */
const { harness } = require('./lib');
const T = harness('画面：英題の版と同じ英題');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.waitForTimeout(300);
const v=await p.evaluate(()=>{
  const g=(ja,name,o)=>gameTitleFrom(false,'PS5',name,false,Object.assign({ isNew:true, ja:ja },o||{})).text;
  const f=(ja,x)=>figTitleFrom(false,Object.assign({ brand:'Good Smile Company', series:'Foo Bar', chara:'Alice', variant:'', scale:'', line:'', itemType:'figure', ja:ja },x||{}),false,{ isNew:true }).text;
  const L='Super Long Game Name That Goes On And On With Many Many Words';
  const o={ plain:g('ソフト','Foo Bar'), lim:g('ソフト 限定版','Foo Bar'), dup:g('ソフト 限定版','Foo Bar Limited Edition'), jp:g('ソフト 日本限定版','Foo Bar'), bonus:g('ソフト（初回限定特典付き）','Foo Bar'),
    mk8:gameTitleFrom(false,'Nintendo Switch','Mario Kart 8 Deluxe',false,{ isNew:true, ja:'マリオカート8 デラックス' }).text,
    long:g('ソフト 限定版',L), long2:g('ソフト 限定版',L+' And More Words Limited Edition'), longPlain:g('ソフト',L), en:g('ソフト 英語版 限定版','Foo Bar',{ lang:'en' }),
    fig:f('フィギュア 限定版'), figp:f('フィギュア'), figl:f('フィギュア 限定版',{ series:'A Very Long Series Name That Takes Space', chara:'Alice In Wonderland The Second', variant:'Limited Edition', scale:'1/7' }) };
  o.bp=g('ソフト Best Price','Foo Bar Collection'); o.bp2=g('ソフト Best Price','Foo Bar Collection Best Price'); o.bp3=g('ソフト Best Price','Foo Bar Collection Best Price Edition');
  o.ch=f('フー デフォルメフィギュア'); o.ch2=f('フー デフォルメフィギュア',{ variant:'Deformed Ver.' }); o.ch3=f('フー デフォルメフィギュア',{ chara:'', series:'', itemName:'Foo Super Deformed Figure', itemType:'other' }); o.ch4=f('フー Deformed',{ variant:'Deformed Ver.' });
  const row=(id,jan,ja,en,item)=>({ id:id, src:'mw', dropship:true, buySource:'mw', jan:jan, asin:'', titleJa:ja, titleEn:en, cat:'139973', itemId:item||'', specs:{}, pics:[] });
  const keep=csvList;
  const a=row('a','4900000000001','ソフト 限定版','PS5 Foo Japan Import');
  o.i1=csvIssues(a).filter(x=>x.indexOf('英題：')===0).join();
  o.i2=csvIssues(Object.assign({},a,{ titleEn:'PS5 Foo Limited Edition Japan Import' })).filter(x=>x.indexOf('英題：')===0).join();
  o.i3=csvIssues(Object.assign({},a,{ itemId:'960000000001' })).filter(x=>x.indexOf('英題：')===0).join();
  const b=row('b','4900000000002','ソフト2','PS5 FOO, Japan Import');
  csvList=[a,b]; o.s1=csvTitleSame(b);
  { const iss=csvIssues; csvIssues=function(){ return []; }; const x1=row('x1','4900000000011','甲','PS5 Same Title'), x2=row('x2','4900000000012','乙','PS5 Same: Title'); csvList=[x1,x2]; const sp=csvExportSplit(); csvIssues=iss; o.two=sp.rows.map(r=>r.id).join()+'|'+sp.bad.map(x=>x.r.id+' '+x.why).join(); }
  csvList=[Object.assign({},a,{ itemId:'960000000001', qty:0 }),b]; o.s2=csvTitleSame(b);
  csvList=[b,row('c','4900000000002','同じ品','PS5 Foo Japan Import')]; o.s3=csvTitleSame(b);
  csvList=[b,row('d','4900000000003','別','PS5 Foo 2 Japan Import')]; o.s4=csvTitleSame(b);
  csvList=keep;
  const sent=[], k0=dpPost; dpPost=function(u,x){ sent.push([u,x]); return Promise.resolve({ ok:true }); };
  const res={ failed:[{ jan:'4900000000002', why:'英題：別の品と同じ英題です' },{ jan:'4900000000009', why:'写真なし' }] };
  mwTitleStopTell({ bad:[{ r:a, why:'写真なし・'+o.i1 },{ r:b, why:'写真なし' }] },res); dpPost=k0;
  o.sent=sent; return o;
});
console.log('   '+JSON.stringify(v,null,1));
ok(v.plain==='PS5 Foo Bar Japanese Ver. Japan Import New','版が無い品は今までどおり');
ok(v.lim==='PS5 Foo Bar Limited Edition Japan Import New','★★★限定版は商品名のすぐ後ろに Limited Edition・Japanese Ver. は付けない');
ok(v.dup===v.lim,'もう書いてあれば重ねない');
ok(v.jp==='PS5 Foo Bar Japan Limited Edition Import New','★日本限定版');
ok(v.bonus===v.plain,'★★★特典だけの「初回限定」は版にしない');
ok(!/Edition/.test(v.mk8),'★★★マリオカート8 デラックスに版を足さない（'+v.mk8+'）');
ok([v.long,v.long2,v.figl].every((x)=>x.length<=80&&/Limited Edition/.test(x)),'★★★80字を超えるときも版は残す');
ok(!/New$/.test(v.long),'New から先に削る');
ok(/Limited Edition English Ver\./.test(v.en),'英語版は English Ver. も残す');
ok(/Figure Limited Edition/.test(v.fig)&&!/Edition/.test(v.figp),'フィギュアも版を入れる');
ok(/Limited Edition/.test(v.i1)&&v.i2===''&&v.i3==='','★★★日本語に版があるのに英題に無ければ止める（出品中の行は対象外）');
ok(v.s1===''&&/^x1\|x2 英題：別の品と同じ英題/.test(v.two),'★出品待ちどうしは先の1件だけ通す（'+v.two+'）');
ok(/ItemID 960000000001/.test(v.s2)&&v.s3===''&&v.s4==='','★★★別の品と同じ英題は止める（数量0も・同じ JAN は別の品としない）');
ok(v.sent.length===1&&v.sent[0][0]==='/direct/mw/titlestop'&&v.sent[0][1].rows.length===2,'★★英題で止めた品だけを知らせる');
ok([v.bp,v.bp2,v.bp3].every(x=>x==='PS5 Foo Bar Collection Best Price Edition Japan Import New'),'★★★Best Price は Best Price Edition・重ねない（宣伝の言葉として消さない）');
ok(/ Chibi Figure Japan Import New$/.test(v.ch)&&!/Deformed/i.test(v.ch),'★★★デフォルメは Chibi Figure');
ok(/Chibi Ver\./.test(v.ch2)&&(v.ch2.match(/Chibi/g)||[]).length===1&&/Foo Chibi Figure/.test(v.ch3)&&!/Deformed/.test(v.ch2+v.ch3),'★★★Deformed を Chibi にする・重ねない');
ok(/Deformed Ver\./.test(v.ch4),'★日本語にデフォルメが無ければ変えない');
await T.done();
})();
