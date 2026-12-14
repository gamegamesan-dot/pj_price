/* 画面：年明けの広告料率の切り替え（8.224・カジの依頼・12/14）
   ・2027-01-01 0:00（日本時間）を過ぎて、この端末の⚙「自動処理の広告料率」が 6% のままなら 8% に書き替える（端末ごとに1回）
   ・書き替えたあとに人が 6% に戻したら、そのまま 6%（上書きしない）
   ・時刻の前は 6% のまま（今は変えない）
   ・6% 以外（人が先に変えた）なら変えない
   ・出品CSV・販売連携が使う値付けの設定（pricingSettings）も 8% になる。計算機（eBayタブ）の広告料率は別のまま */
const { harness } = require('./lib');
const T = harness('画面：年明けの広告料率の切り替え（8.224）');
const ok = T.ok;
(async()=>{
console.log('=== ① 時刻の前（今）：6% のまま ===');
const p=await T.open();
await p.waitForTimeout(300);
let v=await p.evaluate(()=>({ ad:autoAdRate(), el:$('autoAdRate').value, set:pricingSettings().adRate, mark:localStorage.getItem('pj:adswitch:v1') }));
console.log('   '+JSON.stringify(v));
ok(v.ad===6&&v.el==='6'&&v.set===6&&v.mark===null,'★★時刻の前は 6% のまま（⚙も印も変えない）');
const real=await p.evaluate(()=>{ const s=document.documentElement.outerHTML; return /'2026-12-31T15:00:00\.000Z'/.test(s); });
ok(real,'★★本番の切り替えは 2026-12-31T15:00Z（＝2027-01-01 0:00 日本時間）');

console.log('\n=== ② 時刻を過ぎた：⚙ を 8% に（1回だけ） ===');
v=await p.evaluate(()=>{ AD_SWITCH.at=Date.parse('2020-01-01T00:00:00.000Z'); return { ad:autoAdRate(), el:$('autoAdRate').value, set:pricingSettings().adRate, calc:calcSettings().adRate,
  mark:localStorage.getItem('pj:adswitch:v1'), keyJa:PJ_KEY_JA['pj:adswitch:v1']||'' }; });
console.log('   '+JSON.stringify(v));
ok(v.ad===8&&v.el==='8'&&v.set===8,'★★時刻を過ぎて 6% のままなら ⚙ を 8% に（出品CSV・販売連携の値付けも 8%）');
ok(v.mark==='20270101','★この端末に「切り替え済み」の印（localStorage）');
ok(!!v.keyJa,'印の名前は⚙「この端末の保存」の一覧に載る');
const calcAd=await p.evaluate(()=>+$('adRate').value);
ok(v.calc===calcAd,'計算機（eBayタブ）の広告料率は今までどおりその場の欄');
v=await p.evaluate(()=>{ $('autoAdRate').value='6'; return { ad:autoAdRate(), ad2:autoAdRate(), el:$('autoAdRate').value }; });
ok(v.ad===6&&v.ad2===6&&v.el==='6','★★切り替えのあとに人が 6% に戻したら 6% のまま（上書きしない）');

console.log('\n=== ③ 6% 以外なら変えない ===');
v=await p.evaluate(()=>{ localStorage.removeItem('pj:adswitch:v1'); $('autoAdRate').value='7'; return { ad:autoAdRate(), el:$('autoAdRate').value, mark:localStorage.getItem('pj:adswitch:v1') }; });
ok(v.ad===7&&v.el==='7'&&v.mark==='20270101','★⚙が 7% なら 7% のまま（印だけ付ける）');
await p.waitForTimeout(200);
await T.done();
})();
