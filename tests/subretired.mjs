/* 決まり＋Worker：プラン別のチャンネルは未使用（8.146・カジの連絡 2026-12-02）

   Discord の #リスト-モニター／ライト／スタンダード／プレミアム を消した。配信先は #リスト-全件 だけ（#目玉商品-先行 は残す）。
   ・全件に1本化しているあいだは、4つのプランを「未使用」（retired）にしてチャンネルID を空にする（元の ID は chOld）
   ・⚙に ID が残っていても（消したチャンネルでも）、空でも、エラーにせず飛ばす
     （配信・書き換え・トピック・一覧・予告・注文を取り込んだときのカードの書き換え・古いカードを消す処理）
   ・先行・全件と同じ ID は未使用にしない
   ・上限（お一人◯点・1週間に◯点）は今までどおり読む */
import { harness, loadWorker, makeEnv } from './lib.mjs';
import SUBPLAN from '../shared/subplan.js';
const T=harness('決まり＋Worker：プラン別のチャンネルは未使用（8.146）');
const ok=T.ok;
const { T:W }=await loadWorker('subretired');

const ST={ subAllOn:true, subChAll:'5550001', subChPre:'7770001',
  subOnMonitor:true, subChMonitor:'1110001', subOnLight:true, subChLight:'1110002',
  subChStandard:'', subOnPremium:true, subChPremium:'1110004', subLimQStandard:'2', subLimWLight:'7' };

console.log('=== ① 決まり（shared/subplan.js）===');
{
  const l=SUBPLAN.list(ST);
  const by={}; l.forEach((p)=>{ by[p.key]=p; });
  ok(['monitor','light','standard','premium'].every((k)=>by[k].retired&&!by[k].on&&by[k].ch===''),'★★★全件のあいだ、4つのプランは未使用・チャンネルID は空（⚙に ID が残っていても）');
  ok(by.monitor.chOld==='1110001'&&by.premium.chOld==='1110004'&&by.standard.chOld==='','★元の ID は chOld に残す');
  ok(by.all.on&&by.all.ch==='5550001'&&SUBPLAN.active(ST).map((p)=>p.key).join()==='all','★★配るのは全件だけ');
  ok(by.standard.q===2&&by.light.w===7&&by.all.qText==='お一人 ライト1点・スタンダード2点・プレミアム5点まで','★★上限（お一人◯点・1週間に◯点）は今までどおり読む（全件のカードの書き方）');
  ok(SUBPLAN.whyNone(by.light,[],()=>false)===SUBPLAN.RETIRED_JA&&/未使用/.test(SUBPLAN.RETIRED_JA),'★★0件の理由は「未使用（全件のチャンネルに1本化しています）」（「チャンネルID が入っていません」と出さない）');
  const rc=SUBPLAN.retiredChs(ST);
  ok(JSON.stringify(rc)==='{"1110001":"monitor","1110002":"light","1110004":"premium"}','★★★使わないチャンネル（空の ID は入れない）');
  ok(!SUBPLAN.retiredChs(Object.assign({},ST,{ subChPremium:'7770001' }))['7770001']&&!SUBPLAN.retiredChs(Object.assign({},ST,{ subChLight:'5550001' }))['5550001'],'★★先行・全件と同じ ID は未使用にしない');
  const off=SUBPLAN.list(Object.assign({},ST,{ subAllOn:false }));
  ok(off.every((p)=>!p.retired)&&off.filter((p)=>p.key==='light')[0].ch==='1110002'&&JSON.stringify(SUBPLAN.retiredChs(Object.assign({},ST,{ subAllOn:false })))==='{}','★1本化を切ったら今までどおり');
  ok(SUBPLAN.oneList(ST)[0].ch==='7770001'&&SUBPLAN.oneList(ST)[1].ch==='5550001','★★1点ものは今までどおり（先行は #目玉商品-先行・先行のあとは全件）');
}

console.log('=== ② pj-sync：消したチャンネルに触らない ===');
const calls=[];
globalThis.fetch=async(u,i)=>{ calls.push(String((i||{}).method||'GET')+' '+String(u)); return new Response(JSON.stringify({ code:10003, message:'Unknown Channel' }),{ status:404 }); };
const env=makeEnv({ DISCORD_BOT_TOKEN:'x' });
const at=new Date().toISOString();
await env.DB.prepare(`INSERT INTO sync_state (k,v,updated_at) VALUES ('ui.settings',?1,?2)`)
  .bind(JSON.stringify({ at:at, settings:Object.assign({ subTopicOn:true }, ST) }),at).run();
const J='4902370550901', K='4902370550902';
for(const [jan,ch,plan] of [[J,'1110002','light'],[J,'1110004','premium'],[K,'5550001','all'],[J,'1110001','monitor']])
  await env.DB.prepare(`INSERT INTO sub_post (jan,ch,plan,msg_id,qty,sold,sold_out,at,off_at,created_at) VALUES (?1,?2,?3,'m'||?2,3,0,0,?4,?4,?4)`)
    .bind(jan,ch,plan,at).run();
{
  const cfg=await W.subSettings(env);
  ok(JSON.stringify(cfg.oldChs)==='{"1110001":"monitor","1110002":"light","1110004":"premium"}'&&cfg.active.map((p)=>p.key).join()==='all','★★⚙の読み方（使わないチャンネル・配るのは全件だけ）');
  const tw=W.subTopicWant(cfg).map((x)=>x.ch);
  ok(tw.join()==='5550001','★★★チャンネルのトピックを合わせるのは全件だけ（消したチャンネルを読みに行かない）');
  const pl=await W.subPruneList(env,cfg,[],{});
  ok(pl.length>=1&&pl.every((x)=>x.ch==='5550001'),'★★★古いカードを消す処理は、消したチャンネルのカードに触らない（'+pl.map((x)=>x.ch).join()+'）');
  calls.length=0;
  const e=await W.subEditLeft(env,W.newRun('t'),[J]);
  ok(e.old_skip===3&&e.edited===0&&!calls.some((c)=>/1110001|1110002|1110004/.test(c)),'★★★注文を取り込んだときのカードの書き換えも、消したチャンネルは飛ばす（Discord に聞かない・エラーにしない）');
}
{
  /* ⚙に ID が空でも同じ。 */
  const cfg=await W.subSettings(env);
  const plans=(cfg.plans||[]).filter((p)=>p.on&&p.ch);
  ok(plans.map((p)=>p.key).join()==='all','★★一覧・予告・配信の対象（on かつ ID あり）は全件だけ');
}
await T.done();
