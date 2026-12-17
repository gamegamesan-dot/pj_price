/* 画面：部品（shared/*.js）が読み込めなかったときの備え（8.237・カジの報告 12/17）

   版が上がった直後の読み込みで、iPhone で shared/shopcsv.js だけが落ち、仕入れタブに
   「Can't find variable: PJ_SHOPCSV」と出た（開き直すまで直らず、画面からは原因が分からなかった）。
   ・部品の名前の決まり：shared/abc.js は、読み込むと globalThis.PJ_ABC に入る（全部を見張る）
   ・1つでも落ちていたら、落ちた部品を取り直してから、1回だけ自分で読み込み直す
   ・2回目も落ちていたら、もう読み込み直さず、上に赤い帯で知らせる（「読み込み直す」でもう一度試せる）
   ・そろっていれば何もしない（控えを消す）
   読み込み直し・通信・控え（sessionStorage）はすべて作り物を渡して確かめる（本当には読み込み直さない）。 */
const { harness } = require('./lib');
const T = harness('画面：部品が読み込めなかったときの備え（8.237）');
const ok = T.ok;
(async()=>{
const p=await T.open();

console.log('=== ① 部品の名前の決まり（shared/abc.js → PJ_ABC）===');
{
  const t=await p.evaluate(()=>{ const out=[];
    document.querySelectorAll('script[src^="./shared/"]').forEach((s)=>{ const f=s.getAttribute('src').replace(/^.*\//,'');
      const g='PJ_'+f.replace(/\.js$/,'').toUpperCase(); out.push([f,g,typeof window[g]]); });
    const tags=[...document.querySelectorAll('script')];
    const lastPart=tags.map((s,i)=>s.getAttribute('src')&&/^\.\/shared\//.test(s.getAttribute('src'))?i:-1).filter((i)=>i>=0).pop();
    const guard=tags.findIndex((s)=>!s.getAttribute('src')&&/function pjPartGuard/.test(s.textContent));
    const main=tags.findIndex((s)=>!s.getAttribute('src')&&/shared\/pricing\.js が読み込めていません/.test(s.textContent));
    return { out, lastPart, guard, main, part:window.PJ_PART, bar:!!document.getElementById('partMissBar') }; });
  console.log('   部品 '+t.out.length+' 個');
  ok(t.out.length>=22&&t.out.every((x)=>x[2]==='object'),'★★★部品はすべて「shared/abc.js → PJ_ABC」の名前で入っている（'+t.out.filter((x)=>x[2]!=='object').map((x)=>x[0]).join('・')+'）');
  ok(t.guard>t.lastPart&&t.guard<t.main,'★★★備えは、部品より後・本体より前に置いてある');
  ok(t.part&&t.part.miss.length===0&&t.part.act===''&&t.bar===false,'★★そろっているときは何もしない（帯も出さない）');
}

/* 作り物：落ちた部品・控え・読み込み直し・通信。 */
const run=(o)=>p.evaluate((o)=>{
  const st=window.__st||(window.__st={ m:{} });
  if(o.clear)st.m={};
  const store={ getItem:(k)=>(k in st.m)?st.m[k]:null, setItem:(k,v)=>{ st.m[k]=String(v); }, removeItem:(k)=>{ delete st.m[k]; } };
  const log={ reload:0, fetched:[] };
  const lost=o.lost||[];
  const r=pjPartGuard({ has:(g)=>lost.indexOf(g)<0, store:o.noStore?{ getItem(){ throw new Error('x'); }, setItem(){ throw new Error('x'); }, removeItem(){} }:store,
    reload:()=>{ log.reload++; },
    fetch:(u,i)=>{ log.fetched.push([u,(i||{}).cache]); return o.fetchFail?Promise.reject(new Error('net')):Promise.resolve({ ok:true }); } });
  return new Promise((res)=>setTimeout(()=>{ const bar=document.getElementById('partMissBar');
    res({ r, log, flag:st.m['pj:partretry']||'', bar:bar?bar.textContent:'', go:!!document.getElementById('partMissGo'), first:bar?(document.body.firstElementChild===bar):false }); },80));
},o);

console.log('=== ② 1つ落ちていたら：取り直してから、1回だけ読み込み直す ===');
{
  const a=await run({ clear:true, lost:['PJ_SHOPCSV'] });
  console.log('   '+JSON.stringify(a));
  ok(a.r.act==='reload'&&a.r.miss.join()==='shopcsv.js'&&a.log.reload===1,'★★★落ちた部品（shopcsv.js）を見つけて、読み込み直す');
  ok(a.log.fetched.length===1&&a.log.fetched[0][0]==='./shared/shopcsv.js'&&a.log.fetched[0][1]==='reload','★★先に、落ちた部品だけをキャッシュを通さずに取り直す');
  ok(a.flag==='1'&&a.bar==='','★★読み込み直したことを控える（帯はまだ出さない）');
}

console.log('=== ③ 読み込み直しても落ちていたら：もう読み込み直さず、赤い帯で知らせる ===');
{
  const b=await run({ lost:['PJ_SHOPCSV','PJ_SUBPLAN'] });
  console.log('   '+JSON.stringify(b));
  ok(b.r.act==='bar'&&b.log.reload===0&&b.log.fetched.length===0,'★★★2回目は読み込み直さない（読み込み直しの繰り返しにしない）');
  ok(/アプリの部品を読み込めませんでした/.test(b.bar)&&/shopcsv\.js・subplan\.js/.test(b.bar)&&/一部が動きません/.test(b.bar)&&b.first,'★★★いちばん上に赤い帯で、どの部品かを出す');
  ok(b.go,'「読み込み直す」を押せる');
  const c=await p.evaluate(()=>{ let n=0; const st=window.__st; const a=document.getElementById('partMissGo');
    /* 帯のボタンは、控えを消してから読み込み直す（もう一度だけ自分で試せるように）。作り物の読み込み直しは ③ で渡したもの。 */
    a.click(); return { flag:st.m['pj:partretry']||'' }; });
  ok(c.flag==='','★★「読み込み直す」を押すと控えを消す（次の読み込みで、もう一度だけ自分で試す）');
}

console.log('=== ④ そろったら：控えも帯も消す ===');
{
  await run({ clear:true, lost:['PJ_SHOPCSV'] });
  await run({ lost:['PJ_SHOPCSV'] });                         // 帯が出ている状態
  const d=await run({ lost:[] });
  ok(d.r.act===''&&d.r.miss.length===0&&d.flag===''&&d.bar===''&&d.log.reload===0,'★★★部品がそろっていれば、控えを消し、帯も消す');
}

console.log('=== ⑤ 取り直しに失敗しても・控えが使えなくても止まらない ===');
{
  const e=await run({ clear:true, lost:['PJ_MWFEE'], fetchFail:true });
  ok(e.r.act==='reload'&&e.log.reload===1,'★取り直しが失敗しても、読み込み直しはする');
  const f=await run({ clear:true, lost:['PJ_MWFEE'], noStore:true });
  ok(f.r.act==='bar'&&f.log.reload===0&&/mwfee\.js/.test(f.bar),'★★控え（sessionStorage）が使えない端末では、読み込み直さずに帯で知らせる（繰り返しを防ぐ）');
  await run({ clear:true, lost:[] });
}

T.done();
})();
