/* 確認用テストの共通部分（ブラウザで動かすもの）。
   どの端末でも同じコマンドで走るように、次の3つをここで吸収する。
   ・リポジトリの場所（このファイルの1つ上）
   ・playwright の置き場所（NODE_PATH が通っていない環境でも探す）
   ・Chromium の実行ファイル（PLAYWRIGHT_BROWSERS_PATH に入っているもの） */
const fs=require('fs');
const path=require('path');

/* ===== 時計を先に進めて流す（日付の固定で、日がたつと落ちる試験を見つけるため）=====
   PJ_TEST_DAYS=60 sh tests/run.sh のように流すと、試験の中の「いま」が◯日先になる
   （new Date()・Date.now() だけ。日付を渡した new Date(x) はそのまま）。
   ふだん（変数なし）は何もしない。 */
const SHIFT_MS=Math.round((Number(process.env.PJ_TEST_DAYS)||0)*86400000);
/* 同じ中身を Node とページの両方に入れる（ページには文字のまま渡す）。 */
const SHIFT_SRC='(function(g,ms){ if(!ms||g.__pjClock)return; var D=g.Date;'
  +' class ShiftDate extends D{ constructor(){ var a=arguments;'
  +' if(a.length===0)super(D.now()+ms); else super(...a); }'
  +' static now(){ return D.now()+ms; } }'
  +' g.Date=ShiftDate; g.__pjClock=ms; })';
if(SHIFT_MS)(0,eval)(SHIFT_SRC)(globalThis,SHIFT_MS);

const ROOT=path.resolve(__dirname,'..');
const PAGE='file://'+path.join(ROOT,'index.html');

// playwright は端末ごとに置き場所が違うので、よくある場所を順に見る
function loadPlaywright(){
  const tries=['playwright'];
  const globals=['/opt/node22/lib/node_modules','/usr/lib/node_modules',
    '/usr/local/lib/node_modules','/opt/homebrew/lib/node_modules'];
  globals.forEach(function(d){ tries.push(path.join(d,'playwright')); });
  for(const t of tries){ try{ return require(t); }catch(e){} }
  throw new Error('playwright が見つかりません。'
    +'npm i -g playwright するか、NODE_PATH に置き場所を入れてください。');
}
/* Chromium の実行ファイル。PJ_CHROME で明示できる。
   見つからなければ playwright に任せる（undefined を返す）。 */
function chromePath(){
  if(process.env.PJ_CHROME)return process.env.PJ_CHROME;
  const base=process.env.PLAYWRIGHT_BROWSERS_PATH||'/opt/pw-browsers';
  const names=['chrome-linux/chrome','chrome-mac/Chromium.app/Contents/MacOS/Chromium',
    'chrome-win/chrome.exe'];
  let dirs=[];
  try{ dirs=fs.readdirSync(base).filter(function(d){ return /^chromium/.test(d); }).sort(); }
  catch(e){ return undefined; }
  for(let i=dirs.length-1;i>=0;i--)
    for(const n of names){
      const p=path.join(base,dirs[i],n);
      if(fs.existsSync(p))return p;
    }
  return undefined;
}

/* テスト1本の入り口。
   open() でページを開き、ok() で1項目ずつ確かめ、done() で後片付けと集計をする。
   ❌ が1つでもあれば終了コードを1にするので、まとめ実行で落ちたことが分かる。 */
function harness(title){
  let ng=0, okN=0;
  const errs=[];
  const say=(s)=>console.log(s);
  const ok=(b,l)=>{ if(b)okN++; else ng++; console.log('  '+(b?'✅':'❌')+' '+l); };
  let browser=null, page=null;
  async function open(opt){
    const {chromium}=loadPlaywright();
    browser=await chromium.launch({executablePath:chromePath()});
    const ctx=await browser.newContext(Object.assign({viewport:{width:390,height:900}},
      (opt&&opt.context)||{}));
    if(SHIFT_MS)await ctx.addInitScript(SHIFT_SRC+'(window,'+SHIFT_MS+');');
    /* 8.224 年明けの広告料率の切り替え（2027-01-01 0:00 日本時間）。今までの試験は 6% のまま見るので遠い先にずらす
       （opt.adSwitchAt を渡した試験だけ、その時刻で切り替える）。 */
    await ctx.addInitScript('window.PJ_AD_SWITCH_AT='+JSON.stringify(String((opt&&opt.adSwitchAt)||'9999-01-01T00:00:00.000Z'))+';');
    /* 12/24 米国関税の通常の式の切り替え（2027-01-21）。今までの確認は 13.74%＋¥562 のまま見るので遠い先にずらす。 */
    await ctx.addInitScript('window.PJ_US_DUTY_AT='+JSON.stringify(String((opt&&opt.usDutyAt)||'9999-01-01'))+';');
    /* 8.124：⚙は「ふだん使う」が既定で、固定の設定の欄は隠れている。
       今までの確認は**欄そのものの動き**を見るものなので、既定は「すべて」にして開く
       （まだ何も控えていないときだけ入れる＝試験が自分で入れた値は消さない）。
       既定の表示（ふだん使う）そのものは tests/cfgviewui.js が { cfgView:false } で見る。
       **ページの準備が終わってから**入れる（DOMContentLoaded）。ページを開いた瞬間に localStorage を読むと、
       開き直しの直前に書いた値がまだ届いておらず、古い中身を読むことがあるため。 */
    if(!(opt&&opt.cfgView===false))await ctx.addInitScript(
      "document.addEventListener('DOMContentLoaded',function(){ try{"
      +" if(typeof cfgViewSet==='function'&&localStorage.getItem('pj:cfgview:v1')===null)cfgViewSet('"
      +String((opt&&opt.cfgView)||'all')+"'); }catch(e){} });");
    /* 8.237：ふだん使わない道具（.rare）は既定で隠れている（⚙「ふだん使わない道具も出す」）。
       試験も既定（隠した状態）で走らせる。**隠した欄そのものの動き**を見る試験だけ { rare:true } で出して開く。 */
    if(opt&&opt.rare)await ctx.addInitScript(
      "document.addEventListener('DOMContentLoaded',function(){ try{"
      +" var el=document.getElementById('uiShowRare');"
      +" if(el&&!el.checked){ el.checked=true; if(typeof rareApply==='function')rareApply(); } }catch(e){} });");
    page=await ctx.newPage();
    page.on('pageerror',(e)=>errs.push(e.message));
    await page.goto(PAGE);
    /* 8.260 端末の保存（IndexedDB）を読み終わって、出品リストなどを当て直す（pjStoreInit → pjStoreApply）まで待つ。
       待たないと、試験が入れた行があとから空の控えで上書きされて、ときどき落ちていた（mwcatacc・jandup・dpqueueui）。 */
    try{
      await page.waitForFunction(()=>typeof pjStoreReady==='undefined'||pjStoreReady===true,null,{timeout:5000});
      await page.evaluate(()=>new Promise((r)=>setTimeout(r,0)));
    }catch(e){}
    return page;
  }
  async function done(){
    console.log('\npageerror: '+JSON.stringify(errs));
    if(errs.length)ng+=errs.length;
    // まとめ実行（tests/run.sh）が読む行。✅❌の文字は数えさせないので入れない
    console.log('RESULT '+okN+' '+ng+' '+title);
    if(browser)await browser.close();
    if(ng)process.exitCode=1;
  }
  return { ok:ok, say:say, open:open, done:done, errs:errs,
           get page(){ return page; } };
}
/* 畳んである欄を開く（出品CSVタブの「その他」・一覧、販売連携タブの価格の操作など）。
   ボタンは畳まれていると Playwright から押せないので、押す前に呼ぶ。
   カードの「計算の詳細」（6.48）もここで開く（仕入値・英題・数量の欄が中にある）。 */
async function openCsvBoxes(page){
  await page.evaluate(()=>{
    ['csvListBox','csvTrashBox','syncPriceBox','syncMoreBox',
     'syncListBox','csvStockBox','csvReviewBox','syncHistBox'].forEach(function(id){
      var el=document.getElementById(id); if(el)el.open=true;
    });
    Array.prototype.forEach.call(document.querySelectorAll('details[data-det]'),
      function(d){ d.open=true; });
    /* 6.182：刈取の一覧は 1商品＝1行（畳んである）のが既定。
       今までの確認は**中身を見る**ものばかりなので、ここで開いておく。
       畳んだ状態そのものは tests/mwrowui.js で見る。 */
    try{ if(typeof mwOpenAll!=='undefined'){ mwOpenAll=1; mwOpenSave(); } }catch(e){}
    Array.prototype.forEach.call(document.querySelectorAll('details.mwrow'),
      function(d){ d.open=true; });
    // ⚙設定のグループ（6.50）も開く
    /* 開いたことを端末に覚えさせない（data-cfgauto はアプリ側の仕組み）。 */
    /* 6.150：⚙にも「説明 ▸」（details.exp）が入ったので、
       グループだけを開く（説明は畳んだままが既定）。 */
    Array.prototype.forEach.call(
      document.querySelectorAll('#tabCfg details:not(.exp)'),
      function(d){ if(!d.open){ d.setAttribute('data-cfgauto','1'); d.open=true; } });
  });
  await page.waitForTimeout(80);
}
/* カードの「計算の詳細」だけを開く（一覧を作り直したあとに呼ぶ）。 */
async function openRowDet(page){
  await page.evaluate(()=>{
    Array.prototype.forEach.call(document.querySelectorAll('details[data-det]'),
      function(d){ d.open=true; });
    /* 6.182：一覧の行（1商品＝1行）も開く。 */
    Array.prototype.forEach.call(document.querySelectorAll('details.mwrow'),
      function(d){ d.open=true; });
  });
  await page.waitForTimeout(60);
}
/* ⚙設定に移したボタン（6.46：英題の作り直し・無在庫オンオフ・配送ポリシー変更CSV・
   数量更新CSV・ゴミ箱）を押す。畳んであるタブのボタンは Playwright から押せないので、
   設定画面を出して押し、終わったら元のタブ（既定は出品CSV）に戻す。
   動きは画面の置き場所が変わっただけで、ボタン自体は今までと同じ。
   back に false を渡すと設定画面に残る（出品CSVタブに戻ると一覧と結果の文を
   作り直すので、結果の文を読みたいときはこちらを使う）。 */
async function clickCfg(page,sel,back){
  await page.evaluate(()=>{
    switchTab('G');
    /* ⚙設定は使う頻度でグループに畳んである（6.50）。
       押したいボタンが中にあるので、設定画面の折りたたみは全部開く。 */
    /* 開いたことを端末に覚えさせない（data-cfgauto はアプリ側の仕組み）。 */
    Array.prototype.forEach.call(document.querySelectorAll('#tabCfg details'),
      function(d){ if(!d.open){ d.setAttribute('data-cfgauto','1'); d.open=true; } });
  });
  // 設定画面とボタンが出るのを待ってから押す（遅い端末でも落ちないように）
  await page.waitForSelector('#tabCfg',{state:'visible'});
  await page.waitForSelector(sel,{state:'visible'});
  await page.click(sel);
  await page.waitForTimeout(120);
  if(back!==false){
    await page.evaluate((b)=>{ switchTab(b); },back||'D');
    await page.waitForTimeout(80);
  }
}
module.exports={ ROOT, PAGE, harness, loadPlaywright, chromePath, openCsvBoxes,
                 openRowDet, clickCfg };
