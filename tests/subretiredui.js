/* 画面：プラン別のチャンネルは未使用（8.146・カジの連絡）

   ・⚙「全件のチャンネルに1本化する」が入のあいだ、モニター・ライト・スタンダード・プレミアムの
     チャンネルID と「◯◯に配信する」に「未使用」と出し、説明を出す（欄の id・保存の鍵・値は変えない）
   ・切にすると今までどおり
   ・プランの表（予定）も、4つのプランは未使用・チャンネルID は空 */
const { harness } = require('./lib');
const T = harness('画面：プラン別のチャンネルは未使用（8.146）');
const ok = T.ok;
(async()=>{
const p=await T.open();
await p.evaluate(()=>{ switchTab('G'); syncRole='admin'; roleApply(); });
await p.waitForTimeout(100);
{
  const t=await p.evaluate(()=>{
    const U=['Monitor','Light','Standard','Premium'];
    const tags=()=>U.map((u)=>[!$('subCh'+u+'Ret').hidden,!$('subOn'+u+'Ret').hidden]).join();
    const off0={ tags:tags(), note:$('subRetiredNote').style.display };
    $('subChLight').value='1110002';
    $('subAllOn').checked=true; $('subAllOn').dispatchEvent(new Event('change'));
    const on={ tags:tags(), note:$('subRetiredNote').style.display, txt:$('subRetiredNote').textContent,
      op:$('subChLight').closest('.row').style.opacity, keep:$('subChLight').value,
      plans:SUBPLAN.list(subCfgAll()).filter((x)=>x.key==='light').map((x)=>x.retired+':'+x.ch+':'+x.chOld).join(),
      saved:(document.documentElement.outerHTML.match(/'subChMonitor'/g)||[]).length };
    $('subAllOn').checked=false; $('subAllOn').dispatchEvent(new Event('change'));
    const off1={ tags:tags(), note:$('subRetiredNote').style.display, op:$('subChLight').closest('.row').style.opacity };
    $('subChLight').value='';
    return { off0, on, off1 };
  });
  console.log('   '+JSON.stringify(t.on.plans));
  ok(!/true/.test(t.off0.tags)&&t.off0.note==='none','★切（既定）のあいだは今までどおり（未使用と出さない）');
  ok(t.on.tags.split(',').every((x)=>x==='true')&&t.on.note===''&&t.on.op==='0.45','★★★入のあいだ、プラン別のチャンネルID と「配信する」に「未使用」');
  ok(/未使用/.test(t.on.txt)&&/エラーにせず飛ばします/.test(t.on.txt)&&/1週間に買える数/.test(t.on.txt),'★★説明（消した ID が残っていても・空でも飛ばす・上限は今までどおり使う）');
  ok(t.on.keep==='1110002'&&t.on.saved>=2,'★★欄の値・保存の鍵は変えない');
  ok(t.on.plans==='true::1110002','★★プランの表も未使用・チャンネルID は空（元の ID は残す）');
  ok(!/true/.test(t.off1.tags)&&t.off1.note==='none'&&t.off1.op==='','★切に戻したら今までどおり');
}
await T.done();
})();
