#!/usr/bin/env node
/* MW の在庫CSV の取り込みの様子を D1 から**読むだけ**の道具・いますぐ取り込む印（8.103）

   2026-11-26、自動の取り込みが 41時間止まっていた。原因を D1 の記録から
   確かめるため、GitHub Actions（deploy-pj-sync の「MW の取り込みの記録を見る」）
   から動かす。**このリポジトリは公開**なので、出すのは時刻・件数・理由だけ
   （商品名・URL・鍵は出さない）。

   使い方（proxy-sync で）:
     node d1-diag.mjs --mw-csv      # 取り込みの記録を出す（読むだけ）
     node d1-diag.mjs --title-len   # 出品済みの無在庫の題名の長さ（数だけ・8.108）
     node d1-diag.mjs --mw-zero     # 8.192 MW 無在庫（W-）の数量0の出品の区分（読むだけ・一覧は社内用の Discord）
     node d1-diag.mjs --kick        # 「いますぐ取り込む」の印を置く
                                    # （pj-sync の15分ごとの回が拾って取り込む）
     node d1-diag.mjs … --db pj-sync --local */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { findWrangler } from "./d1-exec.mjs";
import { runJson, parseJsonRows } from "./d1-migrate.mjs";
import { Q_ZERO, zeroAll, zeroLogLines, zeroDiscordMsgs, mapsOf } from "./mwzero-diag.mjs";
import { Q_FZ, fzAll, fzLines, pbKickLines } from "./fbazero-diag.mjs";
import { storeLines, storeSkipLines, STORE_SKIP_SQL, STORE_SKIP_EX_SQL, STORE_ERR_SQL, storeSkipDiscordMsgs, picsNgTails, picsNgSql, picsNgDiscordMsgs, picsRetryLines,
  catBooksReport, catBooksItems, bookIdsOf, bookItemsSql, BOOK_CAT_SQL, BOOK_MAP_SQL, BOOK_DIRECT_SQL, BOOK_STORE_SQL } from "./storecat-diag.mjs";
import { ship99Report, janList, janSql, SHIP99_SQL, maskNums, itemFixReport, mwZeroReport } from "./mwship-diag.mjs";
import { BRAND_CHECK_SQL, brandCheckReport } from "./brandcheck-diag.mjs";
import { MW_ZERO_SQL, zeroIdList, zeroIdsSql, mwZeroWhyReport, mwAmzPlanReport, mwAmzApplyReport } from "./mwamz-diag.mjs";
import { competeAmcdSet, COMPETE_ITEMS_SQL, COMPETE_MW_SQL, COMPETE_AMZ_SQL, COMPETE_SET_SQL, competeApplySql, competeArg, competeWhyArg, competeWhySql, competeSalesSql, competeRunsSql, cardStaleArg, cardStaleSql, competeLpSql, competeMwCostSql, lpImgUrlOk, competeFinOf, competeFinSql, competeKey, competeSeal, competeOpen, competeLines, competeMsgs, competePrioOf, competePrioSql, competeTitleOf, competeTitleSql, COMPETE_TITLE_SQL } from "./compete-diag.mjs";
const MWMATCH = createRequire(import.meta.url)("../shared/mwmatch.js");

/* 出してよい形に整える（URL・長すぎる文を落とす）。 */
/* 社内用の Discord に送る（送れた数／全部の数）。鍵が無ければ送らない。 */
export function discordSend(msgs) {
  const hook = process.env.DISCORD_WEBHOOK_URL || "";
  if (!hook) return "鍵が無いので送っていません";
  let sent = 0;
  for (const body of msgs || []) {
    const r = spawnSync("curl", ["-sS", "-f", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", hook],
      { input: JSON.stringify({ content: body, allowed_mentions: { parse: [] } }), encoding: "utf8" });
    if (r.status === 0) sent++;
  }
  return sent + "/" + (msgs || []).length + "通";
}
export function clean(v, n) {
  return String(v == null ? "" : v)
    .replace(/https?:\/\/\S+/g, "（URL）")
    .replace(/[\r\n]+/g, " ")
    .slice(0, n || 160);
}
export const Q_RUNS = "SELECT at, src, http, changed, took, bytes, rows_in, added, "
  + "changed_rows, gone, elapsed_ms, ok, why FROM mw_csv_runs ORDER BY id DESC LIMIT 30";
export const Q_STATE = "SELECT k, v, updated_at FROM sync_state WHERE k LIKE 'mwcsv.%' "
  + "OR k IN ('mw.stale.notified') ORDER BY k";
export const Q_IMPORTS = "SELECT at, rows_in, added, changed, gone, back, picked, warn, src "
  + "FROM mw_runs ORDER BY id DESC LIMIT 8";
export const Q_JOBS = "SELECT kind, started_at, elapsed_ms, errors, note FROM sync_runs "
  + "WHERE kind IN ('mw-csv','mw-stock','mw-drop','mw-stale') "
  + "ORDER BY id DESC LIMIT 40";
/* 欠品なのに eBay で在庫ありのまま残っている無在庫の出品（数だけ）。 */
export const Q_LEFT = "SELECT COUNT(*) AS n FROM items i "
  + "WHERE i.ebay_sku LIKE 'W-%' AND COALESCE(i.ebay_item_id,'') <> '' "
  + "AND COALESCE(i.ebay_qty,0) > 0 AND NOT EXISTS (SELECT 1 FROM mw_stock s "
  + "WHERE s.jan = substr(i.ebay_sku,3) AND s.gone_at IS NULL AND COALESCE(s.stock,0) > 0)";
/* 8.105 商品違いの疑いを、仕入れタブ「刈取」と同じ行（MW の代表の行で Amazon の値段がある行）に
   当てて数える。見立ては画面と同じ shared/mwmatch.js。 */
export const Q_MATCH = "SELECT s.jan AS jan, s.name AS mw_name, s.list_price AS list_price, "
  + "s.wholesale AS wholesale, a.asin AS asin, a.name AS amz_name, a.price AS price, "
  + "(SELECT ms.asin FROM mw_same ms WHERE ms.jan = s.jan) AS same_asin "
  + "FROM mw_stock s JOIN mw_amz a ON a.jan = s.jan "
  + "WHERE s.pick = 1 AND s.gone_at IS NULL AND COALESCE(a.price,0) > 0";
export const Q_X = "SELECT v FROM sync_state WHERE k = 'ui.settings'";
/* 8.108 出品済みの無在庫（W-・ItemID あり）の題名の長さ（**数だけ**）。
   売れた実績（eBay の注文に同じ SKU か同じ商品がある・その出品で売れた数）で分けて数える。
   題名そのものは出さない（公開のログ）。stat＝true のときは、いまの eBay の題名
   （ebay_stat.title・migrate-0075）を使い、無い行は最初に取り込んだ題名（items.title）。 */
export function qTitleLen(stat) {
  const t = stat ? "COALESCE(NULLIF(t.title,''), i.title, '')" : "COALESCE(i.title,'')";
  const sold = stat ? " OR COALESCE(t.sold,0) > 0" : "";
  return "SELECT CASE WHEN length(" + t + ") < 40 THEN 'a' WHEN length(" + t + ") < 60 THEN 'b' "
    + "WHEN length(" + t + ") <= 80 THEN 'c' ELSE 'd' END AS band, "
    + "CASE WHEN EXISTS (SELECT 1 FROM orders o WHERE o.channel = 'ebay' "
    + "AND (o.sku = i.ebay_sku OR (o.asin = i.asin AND o.cond = i.cond)))" + sold + " THEN 1 ELSE 0 END AS won, "
    + "COUNT(*) AS n, ROUND(AVG(length(" + t + ")),1) AS avg_len "
    + "FROM items i" + (stat ? " LEFT JOIN ebay_stat t ON t.asin = i.asin AND t.cond = i.cond" : "")
    + " WHERE i.ebay_sku LIKE 'W-%' AND COALESCE(i.ebay_item_id,'') <> '' "
    + "GROUP BY band, won ORDER BY band, won";
}
/* 8.112 会員の Shopify のタグの様子（会員番号は**下4桁だけ**・氏名やメールは持っていない）。 */
export const Q_MEM_TAGS = "SELECT substr(cust,-4) AS c4, plan, state, COALESCE(shop_tags,'') AS tags, "
  + "COALESCE(shop_tag_err,'') AS err, COALESCE(shop_tag_at,'') AS at, COALESCE(shop_tag_off,0) AS off "
  + "FROM mem ORDER BY at DESC LIMIT 50";
export const TITLE_BAND = { a: "40字未満", b: "40〜59字", c: "60〜80字", d: "81字以上" };
/* 帯ごとの件数にまとめる。{ a:{all,sold,unsold,avg}, … , total } */
export function titleLenSum(rows) {
  const o = { total: 0 };
  for (const k of Object.keys(TITLE_BAND)) o[k] = { all: 0, sold: 0, unsold: 0 };
  for (const r of rows || []) {
    const b = o[r.band]; if (!b) continue;
    const n = Number(r.n) || 0;
    b.all += n; o.total += n;
    if (Number(r.won) === 1) b.sold += n; else b.unsold += n;
  }
  return o;
}
/* 数える（理由ごと）。examples は入り数違いの例（卸値は入れない）。 */
export function matchCount(rows, x) {
  const o = { rows: 0, bad: 0, name: 0, name_price: 0, qty: 0, same: 0, qtyWords: {}, examples: [] };
  for (const r of rows || []) {
    o.rows++;
    const j = MWMATCH.judge(r, { x: x });
    if (j.same) o.same++;
    if (!j.bad) continue;
    o.bad++;
    const k = MWMATCH.kindOf(j);
    if (o[k] !== undefined) o[k]++;
    if (k === "qty") {
      for (const w of (j.qty_amz.length ? j.qty_amz : j.qty_mw))
        o.qtyWords[w.replace(/^\d+/, "N")] = (o.qtyWords[w.replace(/^\d+/, "N")] || 0) + 1;
      if (o.examples.length < 12)
        o.examples.push({ mw: String(r.mw_name || "").slice(0, 70), amz: String(r.amz_name || "").slice(0, 90),
          list: Number(r.list_price) || 0, price: Number(r.price) || 0, why: MWMATCH.whyText(j) });
    }
  }
  return o;
}
export function kickSql(at) {
  const q = (x) => "'" + String(x).replace(/'/g, "''") + "'";
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('mwcsv.kick'," + q(at) + ","
    + q(at) + ") ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}

/* 8.116 会員のカードを「いますぐ配る」の印（pj-sync の15分ごとの回が拾う）。 */
export function subKickSql(at) {
  const q = (x) => "'" + String(x).replace(/'/g, "''") + "'";
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.kick'," + q(at) + ","
    + q(at) + ") ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
/* 8.116 会員のカードの数（チャンネルは下4桁だけ・商品名・値段は出さない）。 */
export const Q_SUB_CARDS =
  "SELECT substr(ch,-4) AS c4, COUNT(*) AS n FROM sub_post "
  + "WHERE COALESCE(msg_id,'')<>'' AND COALESCE(off_at,'')='' AND jan NOT LIKE 'one-%' "
  + "GROUP BY ch ORDER BY ch";
/* 8.167 出せる数の⚙（pj-sync が読む値）と、いま出ている品の上限の分布（数だけ・商品の中身は読まない）。
   8.168 数を手で直した行（qty_hand=1・migrate-0087）だけが、計算し直しで変わらない。
   mark＝カジが印を付けた行（auto_at が空）は参考の数（印は配信する品を選んだ印で、数は⚙の計算に従う）。 */
export const Q_SUB_QTY =
  "SELECT max_qty, COUNT(*) AS n, "
  + "SUM(CASE WHEN COALESCE(auto_at,'')='' THEN 1 ELSE 0 END) AS mark "
  + "FROM mw_sub WHERE COALESCE(on_sale,0)=1 AND COALESCE(loaded_at,'')<>'' "
  + "AND COALESCE(price,0)>0 AND COALESCE(max_qty,0)>0 GROUP BY max_qty ORDER BY max_qty";
/* 列（migrate-0087）が無い D1 では読めない（そのときは「まだありません」と出す）。 */
export const Q_SUB_QTY_HAND =
  "SELECT COUNT(*) AS n FROM mw_sub WHERE COALESCE(on_sale,0)=1 AND COALESCE(loaded_at,'')<>'' "
  + "AND COALESCE(price,0)>0 AND COALESCE(max_qty,0)>0 AND COALESCE(qty_hand,0)=1";
export function subQtyCfgText(set, rows, handN) {
  const o = set || {};
  const po = SUBPLAN_D.pickOpt(o);
  const has = (k) => !(o[k] === undefined || o[k] === null || o[k] === "");
  const src = (k) => has(k) ? ("⚙ " + clean(String(o[k]), 6)) : "⚙に値なし＝既定";
  const out = [];
  out.push("pj-sync が読む値：MW在庫の " + po.stockPct + "%（" + src("subStockPct") + "）・想定購入数 "
    + po.wantQty + "点（" + src("subWantQty") + "）・MW が先に売る " + po.qtyDays + "日ぶんを引く（" + src("subQtyDays") + "）");
  let all = 0, mark = 0;
  const by = [];
  for (const r of (rows || [])) {
    const n = Number(r.n) || 0;
    all += n; mark += Number(r.mark) || 0;
    by.push((Number(r.max_qty) || 0) + "点：" + n + "件");
  }
  out.push("いま出ている品 " + all + "件（うち カジが印を付けた行 " + mark + "件＝数は⚙の計算に従う）");
  out.push((handN === null || handN === undefined)
    ? "数を手で直した行（計算し直しで変えない）：列がまだありません（migrate-0087）"
    : ("数を手で直した行（計算し直しで変えない）：" + (Number(handN) || 0) + "件"));
  if (by.length) out.push("控えた上限ごとの件数：" + by.join("・"));
  return out;
}
/* 8.169 いま出ている品のうち、粗利の目安（Amazon の販売価格 − 手数料 − 会員価格）がマイナスの品（数だけ）。
   式は pj-sync（shared/subprice.js の grossOf・手数料は subFeeSel と同じ読み方）と同じ。
   ログに出すのは 件数・JAN の下4桁・粗利の段だけ（商品名・値段・卸値は出さない）。
   線は ⚙ subNegCut（既定 0円）。pj-sync は新しい順に 200件までを見る（ここも同じ並びで 200件）。 */
/* REQ はこの下で作るので、使うときに読む。 */
const subpxD = () => REQ("../shared/subprice.js");
export const Q_SUB_NEG =
  "SELECT b.jan AS jan, b.price AS price, a.price AS amz_price, "
  + "CASE WHEN COALESCE(a.fee_total,0) <= 0 AND COALESCE(a.fee_kind,'')='fba_ng' AND COALESCE(a.fee_mfn,0)=1 "
  + "AND COALESCE(a.fee_ref,0) > 0 THEN COALESCE(a.fee_ref,0) + COALESCE(a.fee_tax,0) ELSE a.fee_total END AS fee_total, "
  + "COALESCE(b.shop_zero_at,'') AS shop_zero_at, "
  + "(SELECT COUNT(*) FROM sub_post p WHERE p.jan = b.jan AND COALESCE(p.msg_id,'')<>'' AND COALESCE(p.off_at,'')='') AS cards "
  + "FROM mw_sub b LEFT JOIN mw_amz a ON a.jan = b.jan "
  + "WHERE COALESCE(b.on_sale,0)=1 AND COALESCE(b.loaded_at,'')<>'' AND COALESCE(b.price,0)>0 AND COALESCE(b.max_qty,0)>0 "
  + "ORDER BY b.at DESC, b.jan ASC LIMIT 200";
export function subNegCutD(set) {
  const v = (set || {}).subNegCut;
  if (v === undefined || v === null || String(v).trim() === "") return 0;
  const n = Number(v);
  return (isFinite(n) && Math.abs(n) <= 999999) ? Math.round(n) : 0;
}
export function subNegLook(rows, set) {
  const cut = subNegCutD(set);
  const out = { cut: cut, all: 0, unknown: 0, neg: 0, zeroed: 0, todo: 0, cards: 0, with_cards: 0, items: [] };
  for (const r of (rows || [])) {
    out.all++;
    const g = subpxD().grossOf(Number(r.amz_price) || 0, Number(r.fee_total) || 0, Number(r.price) || 0);
    if (g === null || g === undefined) { out.unknown++; continue; }
    if (!(g < cut)) continue;
    out.neg++;
    const z = !!String(r.shop_zero_at || "");
    const c = Number(r.cards) || 0;
    if (z) out.zeroed++; else out.todo++;
    out.cards += c;
    if (c) out.with_cards++;
    out.items.push({ j4: String(r.jan || "").slice(-4), cards: c, zeroed: z,
      band: g <= -1000 ? "−1,000円以下" : (g <= -500 ? "−500〜−999円" : (g < 0 ? "−1〜−499円" : "0円以上（線より下）")) });
  }
  return out;
}
export function subNegLookText(o) {
  const x = o || {};
  const out = [];
  out.push("線：粗利の目安が ¥" + (Number(x.cut) || 0) + " を下回った品（⚙ subNegCut・既定 0）");
  out.push("いま出ている品 " + (x.all || 0) + "件のうち、粗利の目安がマイナスの品：" + (x.neg || 0) + "件"
    + "（粗利が分からない品 " + (x.unknown || 0) + "件は数えない）");
  out.push("うち カードが出ている品 " + (x.with_cards || 0) + "件（カード " + (x.cards || 0) + "枚）・Shopify の在庫を 0 にしてある "
    + (x.zeroed || 0) + "件・まだ " + (x.todo || 0) + "件");
  for (const it of (x.items || []).slice(0, 60))
    out.push("NEG …" + clean(it.j4, 4) + " " + it.band + "・カード " + it.cards + "枚・Shopify " + (it.zeroed ? "在庫 0 済み" : "まだ"));
  if ((x.items || []).length > 60) out.push("ほか " + ((x.items || []).length - 60) + "件");
  return out;
}
/* ===== 8.170 無料の10点（毎朝の入れ替えの様子・数だけ）=====
   ⚙（入／切・チャンネルは下4桁・入れ替えの時刻の元）と、控え（sync_state 'sub.free'・'sub.free.last'）、
   実行の記録（sync_runs の sub-free）を読む。商品名・JAN・値段は出さない（品は数だけ）。 */
export const Q_SUB_FREE =
  "SELECT k, v, updated_at FROM sync_state WHERE k IN ('sub.free','sub.free.last','sub.free.kick','sub.neg.free')";
export const Q_SUB_FREE_RUNS =
  "SELECT kind, started_at, errors, note FROM sync_runs WHERE kind IN ('sub-free','sub-free-retext') ORDER BY id DESC LIMIT 12";
export function subFreeKickSql(at) {
  const q = (x) => "'" + String(x).replace(/'/g, "''") + "'";
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.free.kick'," + q(at) + ","
    + q(at) + ") ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export function subFreeLookText(set, rows, runs, nowIso) {
  const o = set || {};
  const out = [];
  const on = !!o.subFreeOn;
  const ch = String(o.subFreeCh == null ? "" : o.subFreeCh).replace(/\D/g, "");
  out.push("⚙「無料のチャンネルを毎日入れ替える」：" + (on ? "入" : "切（切のあいだは自動では入れ替えません）")
    + "・チャンネル …" + (ch ? clean(ch.slice(-4), 4) : "（空）"));
  out.push("入れ替えの時刻の元：自動配信 " + (o.subAutoOn ? "入" : "切") + "・" + (String(o.subAutoEvery || "") === "week" ? "毎週" : "毎日")
    + "・時刻（毎日）" + clean(String(o.subAutoHours == null ? "" : o.subAutoHours), 30) + "・時刻（毎週）" + clean(String(o.subAutoWeekHour == null ? "" : o.subAutoWeekHour), 4)
    + "・手の配信の時刻 " + clean(String(o.subHour == null ? "" : o.subHour), 4) + "（その30分前に入れ替える）");
  const by = {};
  for (const r of (rows || [])) by[String(r.k)] = r;
  let st = null, last = null;
  try { st = JSON.parse(String((by["sub.free"] || {}).v || "null")); } catch (e) { st = null; }
  try { last = JSON.parse(String((by["sub.free.last"] || {}).v || "null")); } catch (e) { last = null; }
  const today = new Date(Date.parse(nowIso || new Date().toISOString()) + 9 * 3600000).toISOString().slice(0, 10);
  if (!st) out.push("控え（いま出している10点）：まだありません");
  else {
    const hist = (st.hist && typeof st.hist === "object") ? st.hist : {};
    const days = Object.keys(hist).sort();
    out.push("控え：出している日 " + clean(String(st.day || ""), 10) + "（今日は " + today + "）・メッセージ "
      + (Array.isArray(st.msgs) ? st.msgs.filter(Boolean).length : 0) + "通・チャンネル …" + clean(String(st.ch || "").slice(-4), 4)
      + "・最後に書いた " + clean(String(st.at || ""), 20));
    out.push("出した日ごとの品の数：" + (days.length ? days.map((d) => clean(d, 10) + "＝" + (Array.isArray(hist[d]) ? hist[d].length : 0) + "点").join("・") : "（なし）"));
    if (String(st.day || "") && String(st.day) !== today)
      out.push("⚠ 今日の入れ替えがまだです（出している日が今日ではありません）");
  }
  if (by["sub.free.kick"]) out.push("いますぐ入れ替える印：残っています（まだ拾われていません）" + clean(String(by["sub.free.kick"].v || ""), 30));
  if (!last) out.push("最後の回：記録がありません");
  else out.push("最後の回：" + clean(String(last.at || ""), 20) + " 日付 " + clean(String(last.day || ""), 10)
    + (last.skip ? ("・しなかった（" + clean(String(last.skip), 20) + "）") : "")
    + "・" + (last.ok ? "できた" : "できなかった") + "・出した " + (Number(last.n) || 0) + "点（新しく送った " + (Number(last.posted) || 0)
    + "通・書き換えた " + (Number(last.edited) || 0) + "通・失敗 " + (Number(last.fail) || 0) + "）"
    + "・候補 " + (Number(last.cand) || 0) + "件（真ん中 " + (Number(last.band) || 0) + "件・前の日までに出した " + (Number(last.recent) || 0) + "件）"
    + (last.refill !== undefined ? ("・前に出した品で埋めた " + (Number(last.refill) || 0) + "点") : "")
    + (last.same_prev !== undefined ? ("・前の回（" + clean(String(last.prev_day || ""), 10) + "）と同じ品 " + (Number(last.same_prev) || 0) + "点") : "")
    + (last.neg !== undefined ? ("・粗利がマイナスで外した " + (Number(last.neg) || 0) + "件") : "")
    + (last.forced ? "・いますぐ入れ替え" : "")
    + (last.error ? ("・エラー：" + clean(String(last.error), 120)) : "") + (last.why ? ("・" + clean(String(last.why), 80)) : ""));
  if (!(runs || []).length) out.push("実行の記録（sub-free）：ありません（入れ替えの処理が1回も走っていません）");
  else for (const r of runs) out.push("RUN " + clean(String(r.kind || ""), 20) + " " + clean(String(r.started_at || ""), 20)
    + " エラー " + (Number(r.errors) || 0) + " " + clean(String(r.note || ""), 80));
  return out;
}
/* 8.172 #はじめに のボタンのメッセージを、いまの文に書き換える印（pj-sync の15分ごとの回が拾う・書き換えだけ）。 */
export const Q_MON_POST = "SELECT k, v FROM sync_state WHERE k IN ('mon.post.kick','mon.post.last','mon.msg')";
export function monPostKickSql(at) {
  const q = (x) => "'" + String(x).replace(/'/g, "''") + "'";
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('mon.post.kick'," + q(at) + ","
    + q(at) + ") ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export function monPostText(rows) {
  const by = {};
  for (const r of (rows || [])) by[String(r.k)] = r;
  const out = [];
  let ms = null, last = null;
  try { ms = JSON.parse(String((by["mon.msg"] || {}).v || "null")); } catch (e) { ms = null; }
  try { last = JSON.parse(String((by["mon.post.last"] || {}).v || "null")); } catch (e) { last = null; }
  out.push(ms && String(ms.id || "")
    ? ("ボタンのメッセージの控え：あり（チャンネル …" + clean(String(ms.ch || "").slice(-4), 4) + "・最後に出した／書き換えた " + clean(String(ms.at || ""), 20) + "）")
    : "ボタンのメッセージの控え：ありません");
  if (by["mon.post.kick"]) out.push("書き換える印：残っています（まだ拾われていません）" + clean(String(by["mon.post.kick"].v || ""), 30));
  if (!last) out.push("最後の書き換え（Actions から）：記録がありません");
  else out.push("最後の書き換え（Actions から）：" + clean(String(last.at || ""), 20) + "・" + (last.ok ? "できた" : "できなかった")
    + (last.edited ? "・いまのメッセージを書き換えた（新しく出していない）" : "")
    + "・文の長さ " + (Number(last.len) || 0) + "字・ボタン " + (Number(last.btns) || 0) + "個"
    + "・申し込みの入口の文：" + (last.pass_how ? "入っている" : "入っていない")
    + (last.error ? ("・理由：" + clean(String(last.detail || last.error), 160)) : ""));
  return out;
}
export const Q_SUB_KICK =
  "SELECT k, v, updated_at FROM sync_state WHERE k IN ('sub.kick','sub.kick.last')";
/* Amazon の値段で、カートが新品の最安値より大きく下のまま残っている行の数（直したら 0）。 */
export const Q_AMZ_CART_LOW =
  "SELECT COUNT(*) AS n FROM mw_amz WHERE basis='カート' AND COALESCE(low,0)>0 "
  + "AND COALESCE(price,0)>0 AND price < low * 0.9";
/* 8.122 ⚙の仕分けの裏づけ：設定の書き込み履歴から、**どの欄を何回変えたか**だけを数える。
   読むのは時刻と欄の名前（keys）だけ。**値（before_json／after_json）は読まない。** */
/* 8.177 ⚙の保存（pj-sync 側の保存時刻・スマホで出品／手動追加の値・書き込みの履歴の項目名だけ）。 */
export const Q_CFG_SAVE = "SELECT v FROM sync_state WHERE k = 'ui.settings'";
export const Q_CFG_LOG10 = "SELECT at, role, keys FROM settings_log ORDER BY id DESC LIMIT 10";
export function cfgSaveText(v, logRows, nowIso) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { o = {}; }
  const st = o.settings || {};
  const at = String(o.at || "");
  const now = String(nowIso || new Date().toISOString());
  const b = (x) => (x === true ? "入" : (x === false ? "切" : "無い（まだ届いていない）"));
  const out = ["pj-sync の⚙の保存時刻 " + (clean(at, 30) || "—") + (at && at > now ? "　**いまより先の時刻**（遅れた時計の端末からの保存を退けてしまう）" : "")];
  out.push("スマホから eBay に直接出品（ebayDirectOn）：" + b(st.ebayDirectOn) + "・手動追加の商品を配信候補に含める（mwManualOn）：" + b(st.mwManualOn));
  for (const r of (logRows || [])) {
    const ks = String(r.keys || "").split(",").filter(Boolean);
    const hit = ks.filter((k) => k === "ebayDirectOn" || k === "mwManualOn");
    out.push("  " + clean(r.at, 24) + "・" + (clean(r.role, 8) || "—") + "・" + ks.length + "項目" + (hit.length ? ("（" + hit.join("・") + " を含む）") : ""));
  }
  return out;
}
export const Q_CFG_KEYS = "SELECT at, keys FROM settings_log ORDER BY id DESC LIMIT 1000";
export function cfgKeysSum(rows) {
  const by = {};
  let writes = 0, first = "", last = "";
  for (const r of (rows || [])) {
    const at = String(r.at || "");
    writes++;
    if (!last || at > last) last = at;
    if (!first || at < first) first = at;
    for (const k of String(r.keys || "").split(",")) {
      const key = k.trim();
      if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(key)) continue;
      const o = by[key] || (by[key] = { key: key, n: 0, last: "" });
      o.n++;
      if (at > o.last) o.last = at;
    }
  }
  const list = Object.keys(by).map((k) => by[k]).sort((a, b) => (b.n - a.n) || (a.key < b.key ? -1 : 1));
  return { writes: writes, first: first, last: last, list: list };
}
/* 8.121 半額コードを API で作れるかの試し（印と結果）。 */
export function discKickSql(at) {
  const q = (x) => "'" + String(x).replace(/'/g, "''") + "'";
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('shop.discount.kick'," + q(at) + ","
    + q(at) + ") ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export const Q_DISC_TEST =
  "SELECT k, v, updated_at FROM sync_state WHERE k IN ('shop.discount.kick','shop.discount.test')";
export function discTestText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const out = ["試した時刻 " + clean(o.at, 30) + "　API の版 " + clean(o.api, 12),
    "結果：" + (o.ok ? "✅ " : "⚠ ") + clean(o.why, 200)];
  if (o.miss) out.push("足りない権限：" + ((o.miss || []).join("・") || "なし"));
  for (const t of (o.tries || []))
    out.push("　書き方 " + clean(t.how, 20) + "：" + (t.ok ? "作れた" : "だめ")
      + ((t.errors || []).length ? "（" + t.errors.map((e) => clean(e, 200)).join(" / ") + "）" : ""));
  if (o.read) out.push("読み返した中身：" + clean(JSON.stringify(o.read), 400));
  if (o.created) out.push("試しのコードを消した：" + (o.deleted ? "はい" : ("いいえ（10分で切れます）" + clean(o.del_why, 200))));
  return out;
}
/* 8.120 会員用の商品の注文の控え（週ごと・会員番号は下4桁・商品名は出さない）。 */
export const Q_SUB_WEEK =
  "SELECT week, substr(cust,-4) AS c4, COALESCE(plan,'') AS plan, COUNT(DISTINCT order_id) AS orders, "
  + "SUM(MAX(0, qty - back)) AS n, SUM(CASE WHEN COALESCE(canceled_at,'')<>'' THEN 1 ELSE 0 END) AS canceled "
  + "FROM sub_buy GROUP BY week, cust ORDER BY week DESC, n DESC LIMIT 40";
/* ===== 8.138（カジの依頼）送料が足りないまま売れた注文 =====
   会員用の商品の注文（sub_order＝注文CSV・sub_buy＝webhook）の品ごとに、いまの⚙で
   「会員から受け取る額（会員便の段・1点）」と「実際の送料（⚙ 売り方ごとの送料）」を比べる。
   決まりは pj-sync の subShipInfo と同じ（shared/shopcsv.js・shared/sellway.js）。
   ・売れたときの⚙（箱ものの送料用の重さの入／切・段）が今と違えば、そのときの額とは違う（目安）
   ・注文は Shopify では**合計の重さ**で送料が決まるので、1点ずつの比べは目安
   ・ログに出すのは 注文番号・日付・送り方・額だけ（商品名・JAN・お客さんの情報は出さない） */
const REQ = createRequire(import.meta.url);
const SHOPCSV = REQ("../shared/shopcsv.js");
const SELLWAY = REQ("../shared/sellway.js");
export const Q_SHIP_SHORT_ORDERS =
  "SELECT o.order_no AS order_no, substr(COALESCE(o.at,o.created_at,''),1,10) AS day, o.jan AS jan, o.qty AS qty, "
  + "COALESCE(b.ship_way,'') AS ship_way, a.size_tier AS size_tier, a.size_cm3 AS size_cm3, a.size_long AS size_long, "
  + "a.size_wid AS size_wid, a.size_hei AS size_hei, a.size_g AS size_g, "
  + "(SELECT s.kishu FROM mw_stock s WHERE s.jan=o.jan LIMIT 1) AS kishu "
  + "FROM (SELECT order_no, jan, SUM(qty) AS qty, MIN(at) AS at, MIN(created_at) AS created_at FROM sub_order GROUP BY order_no, jan "
  + "UNION SELECT order_no, jan, SUM(qty) AS qty, MIN(at) AS at, MIN(created_at) AS created_at FROM sub_buy "
  + "WHERE COALESCE(canceled_at,'')='' GROUP BY order_no, jan) o "
  + "LEFT JOIN mw_sub b ON b.jan=o.jan LEFT JOIN mw_amz a ON a.jan=o.jan "
  + "WHERE o.jan GLOB '[0-9]*' ORDER BY day DESC LIMIT 1000";
export function shipShortRows(rows, st) {
  const o = st || {};
  const gd = {};
  for (const k of Object.keys(o)) if (/^gd[A-Z_]/.test(k)) gd[k] = o[k];
  const gameV = o.mwSubGameG;
  const gameG = (gameV === undefined || gameV === null || gameV === "") ? 100
    : (isFinite(Number(gameV)) && Number(gameV) >= 0 ? Math.round(Number(gameV)) : 100);
  const addG = (isFinite(Number(o.mwSubAddG)) && Number(o.mwSubAddG) > 0) ? Math.round(Number(o.mwSubAddG)) : 0;
  const boxOn = !!o.subBoxOn;
  const tiers = boxOn ? SHOPCSV.tiersBox(SHOPCSV.tiersOf(o.mwSubTiers || ""), SELLWAY.boxCosts(gd))
    : SHOPCSV.tiersOf(o.mwSubTiers || "");
  const opt = { gameG: gameG, addG: addG, thinKishu: String(o.mwSubThinKishu || ""), tiers: tiers, boxOn: boxOn };
  const seen = {}, line = {}, out = { orders: 0, lines: 0, short: [], box_on: boxOn };
  for (const r of (rows || [])) {
    const no = String(r.order_no || "");
    /* 同じ注文が注文CSV と webhook の両方に入っていることがある（1行にまとめる）。 */
    const lk = no + "|" + String(r.jan || "");
    if (line[lk]) continue;
    line[lk] = 1;
    if (!seen[no]) { seen[no] = 1; out.orders++; }
    out.lines++;
    const w = SHOPCSV.shipWay(r, opt);
    const g = Math.round(SHOPCSV.weightOf(r, opt));
    const s1 = g > 0 ? SHOPCSV.shipSteps(g, { tiers: tiers, unit: SHOPCSV.shipUnit(r, opt) }) : null;
    const got = s1 ? (Number(s1.yen1) || 0) : 0;
    const sh = SELLWAY.shortOf(w.key, got, Object.assign({}, gd, { shipName: w.name }));
    if (!(w.sure && w.name && !w.thin && sh.short)) continue;
    out.short.push({ order_no: no, day: String(r.day || ""), qty: Number(r.qty) || 0,
                     way: w.name, got: got, cost: sh.cost, gap: sh.gap });
  }
  return out;
}
function yenT(v) { return "\u00a5" + Math.round(Number(v) || 0).toLocaleString("en-US"); }
export function shipShortText(x) {
  const o = x || {}, out = [];
  out.push("注文 " + (o.orders || 0) + "件（会員用の商品の行 " + (o.lines || 0) + "）を、いまの⚙で比べました"
    + "（箱ものの送料用の重さ：" + (o.box_on ? "入" : "切") + "）。");
  const by = {};
  for (const r of (o.short || [])) (by[r.order_no] = by[r.order_no] || []).push(r);
  const nos = Object.keys(by);
  if (!nos.length) { out.push("送料が足りないまま売れた注文：0件"); return out; }
  out.push("送料が足りないまま売れた注文：" + nos.length + "件（1点ずつの目安。Shopify は注文の合計の重さで送料を決めます）");
  for (const no of nos.slice(0, 60)) {
    const a = by[no];
    out.push("・注文 " + clean(no, 20) + "（" + clean(a[0].day, 10) + "）" + a.map((r) =>
      clean(r.way, 20) + " " + r.qty + "点：会員から " + yenT(r.got) + "／実際 " + yenT(r.cost) + "・不足 " + yenT(r.gap)).join("／"));
  }
  if (nos.length > 60) out.push("ほか " + (nos.length - 60) + "件");
  return out;
}
/* ===== 8.139（カジの依頼・設計のための数）全件の候補をジャンルで分けたときの件数 =====
   会員に配れる品（mw_sub の印あり・読み込み済み）を、分け方の元ごとに数える（読むだけ）。
   ・元の候補：MW の機種の記号（kishu）／Amazon の大分類（rank_cat）／Amazon の商品の種類（ptype）／商品名の言葉（shared/shipguess.js）
   ・ログに出すのは 記号・分類の名前・件数だけ（商品名・JAN は出さない） */
const MWFEE_D = REQ("../shared/mwfee.js");
const SUBPLAN_D = REQ("../shared/subplan.js");
const SHIPGUESS_D = REQ("../shared/shipguess.js");
export const Q_GENRE_ROWS =
  "SELECT b.jan AS jan, COALESCE(b.ship_way,'') AS ship_way, b.price AS price, "
  + "s.kishu AS kishu, s.stock AS stock, s.gone_at AS gone_at, COALESCE(a.name, s.name, '') AS name, "
  + "a.price AS amz_price, a.fee_total AS fee_total, COALESCE(a.rank_cat,'') AS rank_cat, COALESCE(a.ptype,'') AS ptype, "
  + "a.size_tier AS size_tier, a.size_cm3 AS size_cm3, a.size_long AS size_long, a.size_wid AS size_wid, a.size_hei AS size_hei, a.size_g AS size_g "
  + "FROM mw_sub b LEFT JOIN mw_stock s ON s.id = (SELECT t.id FROM mw_stock t WHERE t.jan = b.jan "
  + "ORDER BY CASE WHEN t.pick=1 AND t.gone_at IS NULL THEN 0 WHEN t.gone_at IS NULL THEN 1 ELSE 2 END, t.id ASC LIMIT 1) "
  + "LEFT JOIN mw_amz a ON a.jan = b.jan "
  + "WHERE COALESCE(b.on_sale,0)=1 AND COALESCE(b.loaded_at,'') <> '' AND COALESCE(b.price,0) > 0 AND COALESCE(b.max_qty,0) > 0";
/* 案：機種の記号 → 商品名の言葉 → Amazon の商品の種類 の順に見る。 */
export function genreProp(r) {
  const k = String((r || {}).kishu || "");
  const up = {};
  for (const x of Object.keys(MWFEE_D.GAME)) up[x.toLowerCase()] = "game";
  for (const x of Object.keys(MWFEE_D.HOBBY)) up[x.toLowerCase()] = "figure";
  if (up[k.toLowerCase()]) return { g: up[k.toLowerCase()], by: "機種" };
  const kd = SHIPGUESS_D.kindOf(String((r || {}).name || ""), {});
  if (kd && kd.ja === "フィギュア") return { g: "figure", by: "商品名" };
  if (kd) return { g: "goods", by: "商品名" };
  const pt = String((r || {}).ptype || "").toUpperCase();
  if (/FIGURE|STATUE|DOLL/.test(pt)) return { g: "figure", by: "商品の種類" };
  if (/VIDEO_GAME|GAME_SOFTWARE|SOFTWARE/.test(pt)) return { g: "game", by: "商品の種類" };
  if (pt) return { g: "goods", by: "商品の種類" };
  return { g: "other", by: "" };
}
/* ===== 8.148（カジの依頼）自動配信の候補が少ない件：外れる理由の内訳（読むだけ・数だけ）=====
   MW の候補（選んだ仕入れ元の行・在庫あり）を、ジャンル（8.139 の案と同じ見方）ごとに数える。
   ・ASIN：結び付いていない（JAN から引けなかった・JAN 重複で人が選ぶまで）
   ・値段（no_px の元）：まだ取っていない／新品の出品が無い／赤（出品できない）で値段を取る対象から外れている／
     3日より古い（後回し）／値段はあるが手数料がまだ
   ・採寸（no_dim の元）：3辺あり／容積だけ／重さだけ／何も無い（ゲームの薄物は採寸なしでも送り方が決まる）
   ログに出すのは件数だけ（商品名・JAN・卸値は出さない）。 */
export const Q_AUTO_ROWS =
  "SELECT s.jan AS jan, s.kishu AS kishu, COALESCE(a.name, s.name, '') AS name, COALESCE(a.ptype,'') AS ptype, "
  + "COALESCE(a.asin,'') AS asin, COALESCE(a.err,'') AS err, a.asin_at AS asin_at, "
  + "a.price AS price, a.price_at AS price_at, a.new_n AS new_n, a.fee_total AS fee_total, a.fee_at AS fee_at, "
  + "COALESCE(a.fee_kind,'') AS fee_kind, COALESCE(a.fee_mfn,0) AS fee_mfn, COALESCE(a.fee_ref,0) AS fee_ref, "
  + "a.size_long AS size_long, a.size_wid AS size_wid, a.size_hei AS size_hei, a.size_cm3 AS size_cm3, a.size_g AS size_g, "
  + "COALESCE(r.state,'') AS rst, COALESCE(u.ship_way,'') AS ship_way "
  + "FROM mw_stock s LEFT JOIN mw_amz a ON a.jan = s.jan "
  + "LEFT JOIN mw_restrict r ON r.asin = a.asin AND r.cond = 'new_new' "
  + "LEFT JOIN mw_sub u ON u.jan = s.jan "
  + "WHERE s.pick = 1 AND s.gone_at IS NULL AND COALESCE(s.stock,0) > 0";
/* 8.148 数千行あるので、ページに分けて読む（1回の出力が大きすぎると切れて 0件に見えた）。読めない・JSON が壊れたら ok:false。 */
export const AUTO_PAGE = 1500;
export function autoRowsSql(off) {
  return Q_AUTO_ROWS + " ORDER BY s.id ASC LIMIT " + AUTO_PAGE + " OFFSET " + Math.max(0, Math.round(Number(off) || 0));
}
export function autoRowsAll(q) {
  const rows = [];
  for (let off = 0; off < 60000; off += AUTO_PAGE) {
    const r = q(autoRowsSql(off));
    if (!r.ok || r.err) return { ok: false, rows: rows, err: (r.err || "読めませんでした") + "（" + off + "行目から）" };
    rows.push(...(r.rows || []));
    if ((r.rows || []).length < AUTO_PAGE) break;
  }
  return { ok: true, rows: rows, err: "" };
}
/* ===== 8.154（カジの相談）自動配信の止まった理由の内訳（pj-sync が最後の回に控えた数）と、
   #その他 の機種の記号ごとの商品名の言葉（数だけ・商品名は出さない） ===== */
export const Q_AUTO_WHY = "SELECT v FROM sync_state WHERE k = 'sub.auto.why'";
const Q3_BINS = [["none", "分からない"], ["q1", "1〜2"], ["q3", "3〜9"], ["q10", "10〜29"], ["q30", "30以上"]];
/* 8.245 届け先が D1 に残っていないかを数える（件数とキーの名前だけ・中身は出さない）。
   runs：ship_track_check / ship_track_send の sync_runs（note だけ）。state：sync_state の行（k・v）。 */
export const SHIP_PII_WORDS = ["addressLine", "fullName", "full_name", "contactAddress", "primaryPhone", "phoneNumber", "postalCode", "stateOrProvince", "shipTo", "ship_to"];
export const SHIP_PII_RE = new RegExp(SHIP_PII_WORDS.join("|"), "i");
/* sync_state のキーを出すとき、注文番号らしい数字は下4桁だけにする。 */
export function shipKeyMask(k) { return String(k || "").replace(/\d[\d-]{5,}(\d{4})/g, "…$1").replace(/[^A-Za-z0-9_.…-]/g, "").slice(0, 60); }
export const SHIP_TRACK_REC_KEYS = ["order_id", "carrier", "tracking", "at", "at_jst", "result", "ack", "force", "err", "confirmed"];
export function shipPiiCount(runs, state, piiRows, stateN) {
  const out = { check: 0, send: 0, note_ok: 0, note_odd: 0, note_pii: 0, state_n: Number(stateN || 0), state_pii: (piiRows || []).length,
    state_pii_keys: (piiRows || []).map((r) => shipKeyMask(r.k) + (r.w != null ? "［" + SHIP_PII_WORDS.filter((w, i) => Number(r["w" + i])).join("・")
      + (r.updated_at ? "・" + String(r.updated_at).replace(/[^0-9TZ:.-]/g, "").slice(0, 19) : "") + "］" : "")).slice(0, 20), last4: {}, track_n: 0, track_odd_keys: [], track_bad: 0 };
  const CHK = /^ship track check …?\d{4} lines=\d+ tracking=\d+$/, SND = /^ship track send …?\d{4} \S+ …?\S{1,4} -> \S+$/;
  for (const r of runs || []) {
    const kind = String(r.kind || ""), note = String(r.note || "");
    if (kind === "ship_track_check") out.check++; else if (kind === "ship_track_send") out.send++; else continue;
    if (SHIP_PII_RE.test(note)) out.note_pii++;
    const m4 = /^ship track (?:check|send) …?(\d{4})/.exec(note.split(" / ").find((x) => /^ship track /.test(x)) || "");
    if (m4) out.last4[m4[1]] = (out.last4[m4[1]] || 0) + 1;
    const parts = note.split(" / ").filter(Boolean);
    const mine = parts.filter((x) => /^ship track /.test(x));
    if (mine.length && mine.every((x) => CHK.test(x) || SND.test(x))) out.note_ok++; else out.note_odd++;
  }
  const odd = new Set();
  for (const r of state || []) {
    const k = String(r.k || ""), v = String(r.v == null ? "" : r.v);
    if (SHIP_PII_RE.test(v) && !(piiRows || []).find((x) => x.k === k)) { out.state_pii++; out.state_pii_keys.push(shipKeyMask(k)); }
    if (!/^ship\.track\./.test(k) || /^ship\.track\.lock\./.test(k)) continue;
    out.track_n++;
    let j = null; try { j = JSON.parse(v); } catch (e) { out.track_bad++; continue; }
    const recs = Array.isArray(j) ? j : [j];
    for (const x of recs) {
      if (!x || typeof x !== "object") continue;
      for (const key of Object.keys(x)) if (!SHIP_TRACK_REC_KEYS.includes(key)) odd.add(String(key).replace(/[^A-Za-z0-9_]/g, "").slice(0, 30));
    }
  }
  out.track_odd_keys = [...odd];
  return out;
}
export function shipPiiText(c, since) {
  return [
    "  対象：" + since + " から。sync_runs の ship_track_check " + c.check + "回・ship_track_send " + c.send + "回",
    "  注文番号の下4桁ごとの回数：" + (Object.keys(c.last4).map((k) => k + " " + c.last4[k] + "回").join("・") || "なし"),
    "  run.notes：決まった形（注文番号の下4桁・件数だけ）" + c.note_ok + "回・それ以外 " + c.note_odd + "回・届け先らしい言葉 " + c.note_pii + "回",
    "  sync_state：" + c.state_n + "行のうち、届け先の項目名（addressLine・fullName・primaryPhone・postalCode・shipTo など）を含む行 " + c.state_pii + "行"
      + (c.state_pii_keys.length ? "（キー " + c.state_pii_keys.join(",") + "）" : ""),
    "  追跡番号の控え（ship.track.*・lock を除く）：" + c.track_n + "行・決まった項目以外のキー " + (c.track_odd_keys.length ? c.track_odd_keys.join(",") : "なし") + "・読めない行 " + c.track_bad,
  ];
}
function q3Text(m) {
  const x = m || {};
  if (!Object.keys(x).length) return "（控えなし）";
  return Q3_BINS.map(([k, ja]) => ja + " " + (x[k] || 0)).join("／");
}
function srcText(m) {
  const x = m || {}, ja = { mw: "MW の在庫の減り", amz: "Amazon の順位", none: "なし" };
  const ks = Object.keys(x);
  return ks.length ? ks.map((k) => (ja[k] || k) + " " + x[k]).join("／") : "（控えなし）";
}
const SELL_KIND = [["mw_amz", "MW の在庫の減り（Amazon の順位からも出せる）"], ["mw_only", "MW の在庫の減りだけ（Amazon の順位からは出せない）"],
  ["amz", "Amazon の順位から"], ["rank_out", "分からない：Amazon の順位が表より下（0個に近い）"],
  ["mw_flat", "分からない：順位なし・MW の在庫が7日以上減っていない（0個に近い）"],
  ["mw_new", "分からない：順位なし・MW の記録が7日未満（まだ分からない）"], ["none", "分からない：順位も MW の記録もない"]];
function kindText(m) {
  const x = m || {};
  if (!Object.keys(x).length) return "（控えなし）";
  return SELL_KIND.map(([k, ja]) => ja + " " + (x[k] || 0)).join("／");
}
export function autoWhyDetailText(v) {
  let o = null;
  try { o = JSON.parse(String(v || "") || "null"); } catch (e) { o = null; }
  if (!o) return ["（まだ控えがありません。pj の「自動配信を試す」を押すか、次の自動配信のあとにもう一度見てください）"];
  const ja = { game: "ゲーム", acce: "周辺機器", figure: "フィギュア", goods: "グッズ", other: "その他" };
  const nm = o.name || {}, d = o.no_dim || {}, l = o.loss || {};
  const byg = (m, f) => Object.keys(m || {}).map((k) => (ja[k] || k) + " " + f(m[k])).join("／");
  return [
    "最後の回：" + clean(String(o.at || ""), 30) + (o.dry ? "（試し）" : "") + "・候補 " + (o.cand_n || 0) + "・通った " + (o.ok_n || 0) + "（うち送料の目安 " + (o.guess_n || 0) + "）",
    "name " + (nm.n || 0) + "件：短すぎる " + (nm.short || 0) + "・日本語なし " + (nm.ascii || 0)
      + "（うち Amazon の名前は英語だけで MW の名前なら日本語がある " + (nm.mw_ok || 0) + "）／" + byg(nm.by_g, (x) => x),
    "no_dim " + (d.n || 0) + "件：採寸だけで止まった " + (d.only || 0) + "・粗利の目安 1,000円以上 " + (d.g1000 || 0) + "／500〜999 " + (d.g500 || 0)
      + "／500未満 " + (d.glow || 0) + "／分からない " + (d.gnull || 0),
    "　採寸だけで止まって粗利 1,000円以上 " + (d.only_g1000 || 0) + "件（うち BOX・大・ぬいぐるみ など大きさに幅がある言葉 " + (d.big_only_g1000 || 0) + "）／"
      + byg(d.by_g, (x) => (x.only_g1000 || 0) + "（no_dim " + (x.n || 0) + "）"),
    "loss " + (l.n || 0) + "件（うち「自分で発送」の手数料で見た品 " + (l.mfn || 0) + "）",
    /* 8.156 MW の日本語の名前で確かめた品・BOX・大型の目安（⚙を入にしたら） */
    "8.156 MW の日本語の名前で確かめて name で止めなかった " + ((o.name_mw || {}).mw || 0) + "件・うち通った " + ((o.name_mw || {}).mw_ok_n || 0)
      + "（" + (byg((o.name_mw || {}).by_g, (x) => x) || "なし") + "）・海外版の言葉で止めた " + ((o.name_mw || {}).oversea || 0),
    "8.156 BOX・大型の目安（80サイズ）：いま通った " + (o.guess_big_n || 0) + "件／⚙を入にしたら通る " + (d.big_if || 0) + "件（"
      + (byg(d.big_if_by_g, (x) => x) || "なし") + "）・80サイズの送料を引くと粗利が足りない " + (d.big_if_low || 0) + "件",
    /* 8.158 売れ行き（3か月の販売数の目安）の段ごと。くらべる用にいま通った品も。 */
    "8.158 入にしたら通る品の売れ行き（3か月の販売数の目安）：" + q3Text(d.big_if_q3) + "　出どころ：" + srcText(d.big_if_src),
    "8.158 くらべる用・いま通った品の売れ行き：" + q3Text(o.ok_q3),
    /* 8.159 出どころの中身と「分からない」のわけ。 */
    "8.159 入にしたら通る品の出どころとわけ：" + kindText(d.big_if_kind),
    "8.159 くらべる用・いま通った品の出どころとわけ：" + kindText(o.ok_kind),
    "　（MW の在庫の減り＝MW の卸の在庫が1日に減った点数×90日。Amazon の3か月の販売数ではない。1日 1.1点なら 99・1.0点なら 90）"
  ];
}
/* ===== 8.157（カジの依頼）自動配信で通った品の増え方（数だけ）=====
   pj-sync が回ごとに控える「通った品の JAN」（sync_state 'sub.auto.ok'・その前の回は 'sub.auto.ok.prev'）を読み、
   基準の時刻（Actions の入力 auto_since・空ならその前の回の時刻）からの変化で分ける。
     name_mw … 8.156 MW の日本語の名前で確かめて通った品
     cand    … 基準のあとに MW に載った品・欠品から戻った品（候補が増えた分）
     px      … 基準のあとに値段・手数料を取り込んだ品
     dim     … 基準のあとに採寸が入った品
     other   … そのほか（会員価格の付け直し・在庫や上限・決まりの変化など）
   前の回の控えがあるときは、前の回に無かった品（増えた）・前の回にあって今回ない品（減った）も数える。
   JAN・商品名はログに出さない。 */
export const Q_AUTO_OK = "SELECT k, v FROM sync_state WHERE k IN ('sub.auto.ok','sub.auto.ok.prev')";
export function sinceOk(v) {
  const s0 = String(v || "").trim();
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(s0) ? s0 : "";
}
export function autoOkSql(jans) {
  const list = (jans || []).filter((j) => /^\d{8,14}$/.test(String(j))).map((j) => "'" + j + "'").join(",");
  if (!list) return "";
  return "SELECT s.jan AS jan, MIN(s.created_at) AS created_at, MAX(COALESCE(s.back_at,'')) AS back_at, "
    + "MAX(COALESCE(a.price_at,'')) AS price_at, MAX(COALESCE(a.fee_at,'')) AS fee_at, MAX(COALESCE(a.dim_at,'')) AS dim_at "
    + "FROM mw_stock s LEFT JOIN mw_amz a ON a.jan = s.jan WHERE s.jan IN (" + list + ") GROUP BY s.jan";
}
export function autoOkGrow(cur, prev, rows, since) {
  const c = cur || {}, p = prev || null;
  const base = sinceOk(since) || (p && sinceOk(p.at)) || "";
  const by = {};
  for (const r of (rows || [])) by[String(r.jan)] = r;
  const mw = new Set((c.mw || []).map(String));
  const prevSet = p ? new Set((p.jans || []).map(String)) : null;
  const out = { at: String(c.at || ""), dry: !!c.dry, n: (c.jans || []).length, base: base,
                prev_at: p ? String(p.at || "") : "", prev_n: p ? (p.jans || []).length : null,
                all: { name_mw: 0, cand: 0, px: 0, dim: 0, other: 0 },
                added: p ? { n: 0, name_mw: 0, cand: 0, px: 0, dim: 0, other: 0 } : null,
                lost: p ? 0 : null };
  const after = (v) => !!(base && String(v || "") && String(v) > base);
  for (const j0 of (c.jans || [])) {
    const j = String(j0), r = by[j] || {};
    const k = mw.has(j) ? "name_mw"
      : ((after(r.created_at) || after(r.back_at)) ? "cand"
        : ((after(r.price_at) || after(r.fee_at)) ? "px"
          : (after(r.dim_at) ? "dim" : "other")));
    out.all[k]++;
    if (prevSet && !prevSet.has(j)) { out.added.n++; out.added[k]++; }
  }
  if (prevSet) { const cs = new Set((c.jans || []).map(String)); for (const j of prevSet) if (!cs.has(j)) out.lost++; }
  return out;
}
export function autoOkGrowText(g) {
  if (!g || !g.at) return ["（まだ控えがありません。v409 のデプロイのあとに「自動配信を試す」を押してください）"];
  const a = g.all || {};
  const cat = (x) => "MW の日本語の名前で確かめた（8.156）" + (x.name_mw || 0) + "・候補が増えた（MW に載った・欠品から戻った）" + (x.cand || 0)
    + "・値段や手数料を取り込んだ " + (x.px || 0) + "・採寸が入った " + (x.dim || 0) + "・そのほか " + (x.other || 0);
  const L = ["最後の回：" + clean(g.at, 30) + (g.dry ? "（試し）" : "") + "・通った " + g.n + "件"
    + "／基準の時刻：" + (g.base ? clean(g.base, 30) : "なし（時刻で分けられません）")];
  L.push("通った品の内訳（基準の時刻のあとに起きたこと）：" + cat(a));
  if (g.added) L.push("その前の回（" + clean(g.prev_at, 30) + "・通った " + g.prev_n + "件）から：増えた " + g.added.n + "件（" + cat(g.added) + "）・減った " + g.lost + "件");
  else L.push("その前の回の控えはまだありません（もう1回試すと、前の回との差が出ます）");
  return L;
}
export const KISHU_LOOK = ["MH4", "ETC", "GA", "MOBE", "NSHD", "STAT", "STOW", "TTBK"];
export function kishuLookSql(off) {
  return "SELECT s.kishu AS kishu, COALESCE(a.name, s.name, '') AS name, COALESCE(a.ptype,'') AS ptype, COALESCE(a.rank_cat,'') AS rank_cat "
    + "FROM mw_stock s LEFT JOIN mw_amz a ON a.jan = s.jan WHERE s.pick = 1 AND s.gone_at IS NULL AND UPPER(s.kishu) IN ("
    + KISHU_LOOK.map((k) => "'" + k + "'").join(",") + ") ORDER BY s.id ASC LIMIT 1500 OFFSET " + Math.max(0, Math.round(Number(off) || 0));
}
const KISHU_WORDS = { "本体": ["本体", "有機EL", "コンソール"], "ソフト": ["ソフト", "パッケージ版", "ダウンロード版"],
  "コントローラー・周辺機器": ["コントローラ", "ヘッドセット", "充電", "ケーブル", "アダプタ", "保護フィルム", "ドック"],
  "スマホ": ["スマホ", "iPhone", "Android", "モバイル"], "ケース・収納": ["ケース", "ポーチ", "収納", "カバー"],
  "カード": ["カード", "スリーブ", "トレカ"], "文具": ["ペン", "ノート", "文具", "ファイル", "シール"],
  "ぬいぐるみ・グッズ": ["ぬいぐるみ", "缶バッジ", "アクリル", "キーホルダー"] };
export function kishuLook(rows) {
  const out = {};
  for (const r of (rows || [])) {
    const k = String(r.kishu || "").toUpperCase();
    const o = out[k] = out[k] || { n: 0, words: {}, genre: {}, cat: {} };
    o.n++;
    const nm = String(r.name || "");
    for (const w of Object.keys(KISHU_WORDS)) if (KISHU_WORDS[w].some((x) => nm.indexOf(x) >= 0)) o.words[w] = (o.words[w] || 0) + 1;
    const g = SUBPLAN_D.genreOf(r, SUBPLAN_D.genreMap({})).g;
    o.genre[g] = (o.genre[g] || 0) + 1;
    if (r.rank_cat) o.cat[r.rank_cat] = (o.cat[r.rank_cat] || 0) + 1;
  }
  return out;
}
export function kishuLookText(x) {
  const out = [];
  const top = (m) => Object.keys(m || {}).sort((a, b) => m[b] - m[a]).slice(0, 6).map((k) => clean(k, 20) + " " + m[k]).join("／") || "なし";
  for (const k of KISHU_LOOK) {
    const o = (x || {})[k];
    if (!o) { out.push("・" + k + "：MW に在庫のある品なし"); continue; }
    out.push("・" + k + " " + o.n + "件：言葉 " + top(o.words) + "　Amazon の大分類 " + top(o.cat) + "　いまのジャンル " + top(o.genre));
  }
  return out;
}
/* 直近24時間の Amazon の取り込み（mw_amz_runs）。 */
export const Q_AUTO_RUNS =
  "SELECT COUNT(*) AS n, SUM(COALESCE(done,0)) AS done, SUM(COALESCE(priced,0)) AS priced, "
  + "SUM(COALESCE(none,0)) AS none, SUM(COALESCE(calls_prc,0)) AS calls_prc, MAX(COALESCE(left_n,0)) AS left_max "
  + "FROM mw_amz_runs WHERE at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')";
export function autoWhy(rows, st, now) {
  const o = st || {};
  const t = Date.parse(String(now || "")) || Date.now();
  const d3 = t - 3 * 86400000;
  const G = ["game", "figure", "goods", "other"];
  const mk = () => ({ all: 0, no_asin: 0, asin_dup: 0, has_asin: 0,
    px_ok: 0, px_never: 0, px_none: 0, px_red: 0, px_old: 0, px_other: 0, fee_miss: 0, fee_mfn: 0, fee_kind: {},
    dim3: 0, dim_cm3: 0, dim_g: 0, dim_none: 0, dim_thin: 0, dim_hand: 0, dim_guess: 0, dim_guess_used: 0 });
  const out = { n: 0, by: {} };
  for (const g of G) out.by[g] = mk();
  for (const r of (rows || [])) {
    const g = genreProp(r).g;
    const x = out.by[g] || out.by.other;
    out.n++; x.all++;
    if (!r.asin) { if (/JAN重複/.test(String(r.err || ""))) x.asin_dup++; else x.no_asin++; continue; }
    x.has_asin++;
    const px = Number(r.price) > 0;
    const pAt = Date.parse(String(r.price_at || ""));
    if (px && Number(r.fee_total) > 0) x.px_ok++;
    else if (px) {
      x.fee_miss++;
      /* 8.152 手数料がまだの理由（FBA 不可で「自分で発送」の実額がある品は、v404 から会員向けにはそれを使う）。 */
      const fk = String(r.fee_kind || "") || "未分類";
      x.fee_kind[fk] = (x.fee_kind[fk] || 0) + 1;
      if (fk === "fba_ng" && Number(r.fee_mfn) === 1 && Number(r.fee_ref) > 0) x.fee_mfn++;
    }
    else if (String(r.rst) === "blocked") x.px_red++;
    else if (!r.price_at) x.px_never++;
    else if (/新品の出品がありません/.test(String(r.err || "")) || Number(r.new_n) === 0) x.px_none++;
    else if (isFinite(pAt) && pAt < d3) x.px_old++;
    else x.px_other++;
    /* 採寸（送り方が決まるか：shared/shopcsv.js の shipWay と同じ見方）。 */
    const w = SHOPCSV.shipWay({ ship_way: r.ship_way, kishu: r.kishu, size_long: r.size_long, size_wid: r.size_wid,
      size_hei: r.size_hei, size_cm3: r.size_cm3, size_g: r.size_g, name: r.name }, { thinKishu: o.mwSubThinKishu,
      /* 8.153 送料の目安（⚙ subGuess*）。目安で出す品は別に数える。 */
      guess: SHOPCSV.guessOptOf(o), tiers: SHOPCSV.tiersOf(o.mwSubTiers || "") });
    if (w.guess) { x.dim_guess_used++; continue; }
    const n3 = [r.size_long, r.size_wid, r.size_hei].filter((v) => Number(v) > 0).length;
    if (r.ship_way && w.sure) x.dim_hand++;
    else if (n3 >= 3) x.dim3++;
    else if (w.sure) x.dim_thin++;
    else if (Number(r.size_cm3) > 0) x.dim_cm3++;
    else if (Number(r.size_g) > 0) x.dim_g++;
    else x.dim_none++;
    /* 送料の目安（商品名の言葉・shared/shipguess.js）で送り方を出せるか（採寸が無い品だけ）。 */
    if (!w.sure && SHIPGUESS_D.kindOf(String(r.name || ""), {})) x.dim_guess++;
  }
  return out;
}
export function autoWhyText(x, runs) {
  const o = x || {}, out = [];
  const ja = { game: "ゲーム", figure: "フィギュア", goods: "グッズ", other: "どれにも当たらない" };
  out.push("MW の候補（選んだ仕入れ元・在庫あり）" + (o.n || 0) + "件");
  for (const k of ["game", "figure", "goods", "other"]) {
    const b = (o.by || {})[k]; if (!b || !b.all) { out.push("・" + ja[k] + " 0件"); continue; }
    out.push("・" + ja[k] + " " + b.all + "件：ASIN なし " + b.no_asin + "（JAN 重複で人が選ぶまで " + b.asin_dup + "）／ASIN あり " + b.has_asin);
    out.push("　　手数料がまだの内訳：" + (Object.keys(b.fee_kind || {}).map((k) => k + " " + b.fee_kind[k]).join("／") || "なし")
      + "（うち FBA 不可で自分で発送の実額がある " + (b.fee_mfn || 0) + "）");
    out.push("　　値段：取れている " + b.px_ok + "・値段はあるが手数料がまだ " + b.fee_miss + "・まだ取っていない " + b.px_never
      + "・新品の出品なし " + b.px_none + "・赤（出品できない）で対象外 " + b.px_red + "・3日より古い " + b.px_old + "・そのほか " + b.px_other);
    out.push("　　採寸：3辺あり " + b.dim3 + "・手で選んだ " + b.dim_hand + "・ゲームの薄物 " + b.dim_thin + "・容積だけ " + b.dim_cm3
      + "・重さだけ " + b.dim_g + "・何も無い " + b.dim_none + "（採寸が無い品のうち商品名の言葉で送り方の目安が出せる " + b.dim_guess + "）"
      + "・8.153 送料の目安で出す " + (b.dim_guess_used || 0));
  }
  const r = ((runs || [])[0]) || null;
  if (r) out.push("直近24時間の Amazon の取り込み：" + (r.n || 0) + "回・値段を聞いた " + (r.done || 0) + "件（取れた " + (r.priced || 0)
    + "・新品なし " + (r.none || 0) + "）・getItemOffersBatch " + (r.calls_prc || 0) + "回・残りの最大 " + (r.left_max || 0) + "件");
  return out;
}
/* いまの全件のチャンネル（⚙ subChAll）に出ているカード（JAN だけ・ログには出さない）。 */
export function genrePostedSql(ch) {
  const c = String(ch || "").replace(/\D/g, "");
  return "SELECT jan FROM sub_post WHERE ch = '" + c + "' AND COALESCE(msg_id,'') <> ''";
}
/* ===== 8.164（カジの報告）#周辺機器 に出ているカードの決めた元（数・記号・当たった言葉・JAN の下4桁だけ）=====
   作品名「忘却バッテリー」が周辺機器の言葉「バッテリー」に当たって #周辺機器 に入っていた。
   いま #周辺機器 に出ているカードを、いまの決まり（shared/subplan.js の genreOf）で見直して、
     ・周辺機器のまま（決めた元：機種／商品名（当たった言葉）／eBay のカテゴリ／商品の種類）
     ・ほかのジャンルに変わる（次の配信で #周辺機器 のカードを片づけて、正しいチャンネルに出し直す）
   を出す。商品名は出さない（公開のログのため）。JAN は下4桁（カードの JAN と見比べる用）。 */
export function accePostedSql(ch) {
  const c = String(ch == null ? "" : ch).replace(/\D/g, "");
  if (!c) return "";
  return "SELECT p.jan AS jan, s.kishu AS kishu, COALESCE(a.name, s.name, '') AS name, COALESCE(a.ptype,'') AS ptype "
    + "FROM sub_post p LEFT JOIN mw_stock s ON s.id = (SELECT t.id FROM mw_stock t WHERE t.jan = p.jan "
    + "ORDER BY CASE WHEN t.pick=1 AND t.gone_at IS NULL THEN 0 WHEN t.gone_at IS NULL THEN 1 ELSE 2 END, t.id ASC LIMIT 1) "
    + "LEFT JOIN mw_amz a ON a.jan = p.jan WHERE p.ch = '" + c + "' AND COALESCE(p.msg_id,'') <> '' ORDER BY p.at ASC LIMIT 500";
}
export function acceLook(rows, st) {
  const o = st || {};
  const gmap = SUBPLAN_D.genreMap(o);
  const out = { n: 0, stay: 0, move: 0, rows: [] };
  for (const r of (rows || [])) {
    const jan = String(r.jan || "");
    if (!/^[0-9]{8,}$/.test(jan)) continue;          // 1点ものは別の決まり
    out.n++;
    const g = SUBPLAN_D.genreOf(r, gmap, o);
    if (g.g === "acce") out.stay++; else out.move++;
    out.rows.push({ j4: jan.slice(-4), kishu: String(r.kishu || "（なし）"), g: g.g, by: String(g.by || "なし"), word: String(g.word || "") });
  }
  return out;
}
export function acceLookText(x) {
  const o = x || { n: 0, rows: [] };
  const ja = { game: "ゲーム", acce: "周辺機器", figure: "フィギュア", goods: "グッズ", other: "その他" };
  const out = ["#周辺機器 に出ているカード " + o.n + "枚：いまの決まりで 周辺機器のまま " + o.stay + "・ほかのジャンルに変わる " + o.move];
  for (const r of (o.rows || []))
    out.push("・JAN 下4桁 " + clean(r.j4, 4) + "／記号 " + clean(r.kishu, 30) + "／" + (ja[r.g] || r.g)
      + "（決めた元：" + clean(r.by, 20) + (r.word ? ("・言葉「" + clean(r.word, 20) + "」") : "") + "）"
      + (r.g === "acce" ? "" : " ← 変わる"));
  return out;
}
/* ===== 8.165（カジの依頼）一覧だけのチャンネルに残っているカードが、なぜジャンルのチャンネルに移らないか（数だけ）=====
   ジャンルのチャンネルに**新しく出す**条件（pj-sync の subPick・jobSubAuto）に当てて分ける（先に当たったものに数える）。
     no_cand … 候補から外れた（配信の印・読み込み・値段・数のどれかが無い）
     mw_out  … MW の在庫が無い・欠品
     stop    … 自動配信の配信前のチェックで止めている（sub_stop・理由ごと）
     low     … 粗利の目安が全件の下限（⚙ subAllGrossMin・既定 ¥300）に満たない・分からない
     vis     … Shopify で非公開を確かめていない（⚙ subVisGate が入のとき）
     wait    … 条件は合っている（次の配信で移る見込み・1回の上限待ち）
   商品名・JAN は出さない。 */
export function idxLeftSql(ch) {
  const c = String(ch == null ? "" : ch).replace(/\D/g, "");
  if (!c) return "";
  const mfn = "COALESCE(a.fee_total,0) <= 0 AND COALESCE(a.fee_kind,'')='fba_ng' AND COALESCE(a.fee_mfn,0)=1 AND COALESCE(a.fee_ref,0) > 0";
  return "SELECT p.jan AS jan, p.at AS at, COALESCE(b.on_sale,0) AS on_sale, COALESCE(b.loaded_at,'') AS loaded_at, COALESCE(b.price,0) AS price, "
    + "COALESCE(b.max_qty,0) AS max_qty, COALESCE(b.shop_vis,'') AS shop_vis, s.kishu AS kishu, COALESCE(a.name, s.name, '') AS name, COALESCE(a.ptype,'') AS ptype, "
    + "COALESCE(s.stock,0) AS stock, COALESCE(s.gone_at,'') AS gone_at, a.price AS amz_price, "
    + "CASE WHEN " + mfn + " THEN COALESCE(a.fee_ref,0) + COALESCE(a.fee_tax,0) ELSE a.fee_total END AS fee_total, "
    + "COALESCE(st.why,'') AS stop_why, COALESCE(st.off_at,'') AS stop_off, CASE WHEN st.jan IS NULL THEN 0 ELSE 1 END AS stop_has, "
    + "(SELECT COUNT(*) FROM sub_post g WHERE g.jan = p.jan AND g.ch <> p.ch AND COALESCE(g.msg_id,'') <> '') AS other_n "
    + "FROM sub_post p LEFT JOIN mw_sub b ON b.jan = p.jan "
    + "LEFT JOIN mw_stock s ON s.id = (SELECT t.id FROM mw_stock t WHERE t.jan = p.jan "
    + "ORDER BY CASE WHEN t.pick=1 AND t.gone_at IS NULL THEN 0 WHEN t.gone_at IS NULL THEN 1 ELSE 2 END, t.id ASC LIMIT 1) "
    + "LEFT JOIN mw_amz a ON a.jan = p.jan LEFT JOIN sub_stop st ON st.jan = p.jan "
    + "WHERE p.ch = '" + c + "' AND COALESCE(p.msg_id,'') <> '' ORDER BY p.at ASC LIMIT 500";
}
export function idxLeft(rows, st) {
  const o = st || {};
  const gmin = SUBPLAN_D.allGrossMin(o);
  const visOn = (o.subVisGate === undefined) ? true : !!o.subVisGate;
  const gmap = SUBPLAN_D.genreMap(o);
  const routed = {};
  for (const g of SUBPLAN_D.GENRES) if (String(o[g.cfgCh] == null ? "" : o[g.cfgCh]).replace(/\D/g, "")) routed[g.g] = 1;
  const out = { n: 0, one: 0, moved: 0, why: { no_cand: 0, mw_out: 0, stop: 0, low: 0, vis: 0, no_ch: 0, wait: 0 }, stop_by: {}, genre: {}, old: {},
                gmin: gmin, lim_n: String(o.subLimNAll == null ? "" : o.subLimNAll), auto_max: String(o.subAutoMax == null ? "" : o.subAutoMax) };
  const add = (m, k) => { m[k] = (m[k] || 0) + 1; };
  for (const r of (rows || [])) {
    const jan = String(r.jan || "");
    if (!/^[0-9]{8,}$/.test(jan)) { out.one++; continue; }     // 1点ものは別の決まり
    out.n++;
    add(out.old, String(r.at || "").slice(0, 10) || "（なし）");
    if (Number(r.other_n) > 0) { out.moved++; continue; }      // もうジャンルのチャンネルにカードがある（片づけのボタンで消える）
    const g = SUBPLAN_D.genreOf(r, gmap, o).g;
    let k = "wait";
    if (!(Number(r.on_sale) === 1 && String(r.loaded_at || "") && Number(r.price) > 0 && Number(r.max_qty) > 0)) k = "no_cand";
    else if (String(r.gone_at || "") || !(Number(r.stock) > 0)) k = "mw_out";
    else if (Number(r.stop_has) === 1 && !String(r.stop_off || "") && String(r.stop_why || "")) { k = "stop"; add(out.stop_by, String(r.stop_why).split(",")[0]); }
    else {
      const gr = (Number(r.amz_price) > 0 && Number(r.fee_total) > 0 && Number(r.price) > 0)
        ? Math.round(Number(r.amz_price) - Number(r.fee_total) - Number(r.price)) : null;
      if (gr === null || gr < gmin) k = "low";
      else if (visOn && String(r.shop_vis || "") !== "ok") k = "vis";
      else if (!routed[g]) k = "no_ch";
    }
    out.why[k]++;
    add(out.genre, g);
  }
  return out;
}
export function idxLeftText(x) {
  const o = x || { n: 0, why: {} };
  const ja = { game: "ゲーム", acce: "周辺機器", figure: "フィギュア", goods: "グッズ", other: "その他" };
  const sj = { no_stock: "MW で在庫切れ", mis: "商品違いの疑い", no_px: "相場が取れていない", loss: "利益がマイナス", low: "目標利益の下限を下回る",
               name: "商品名が崩れている", poster: "ポスター", ng_kind: "出さない種類", no_dim: "採寸がない", no_pic: "写真がない", shop: "Shopify に商品を作れなかった" };
  const top = (m, f) => Object.keys(m || {}).sort((a, b) => m[b] - m[a]).map((k) => (f ? f(k) : k) + " " + m[k]).join("／");
  const w = o.why || {};
  return [
    "一覧だけのチャンネルに残っているカード " + o.n + "枚" + (o.one ? ("（ほかに1点もの " + o.one + "枚）") : "")
      + "：最初に出した日 " + (top(o.old) || "なし"),
    "・もうジャンルのチャンネルにカードがある（片づけのボタンで消える） " + (o.moved || 0),
    "・候補から外れた（配信の印・読み込み・値段・数が無い） " + (w.no_cand || 0),
    "・MW の在庫が無い・欠品 " + (w.mw_out || 0),
    "・配信前のチェックで止めている（新しくは出さない） " + (w.stop || 0) + (w.stop ? ("：" + top(o.stop_by, (k) => clean(sj[k] || k, 20))) : ""),
    "・粗利の目安が下限（¥" + o.gmin + "）に満たない・分からない " + (w.low || 0),
    "・Shopify で非公開を確かめていない " + (w.vis || 0),
    "・ジャンルのチャンネルID が空 " + (w.no_ch || 0),
    "・条件は合っている（次の配信で移る見込み） " + (w.wait || 0),
    "移らない品のジャンル：" + (top(o.genre, (k) => ja[k] || k) || "なし"),
    "⚙ 1回に新しく出す件数（全件・ジャンルごと） " + (clean(o.lim_n, 6) || "空（既定 20）") + "／自動配信の1回の上限 " + (clean(o.auto_max, 6) || "空（既定 20）")
  ];
}
export function genreCount(rows, st, posted) {
  const o = st || {};
  const ps = {};
  for (const r of (posted || [])) ps[String(r.jan || "")] = 1;
  const ss = shipShortRows([], o);           // ⚙の読み方を合わせるため（箱ものの入／切）
  const out = { n: 0, kishu: {}, rank_cat: {}, ptype: {}, prop: {}, by: {}, box_on: ss.box_on, posted: {}, posted_n: Object.keys(ps).length,
    /* 8.151 新しいジャンルの決まり（周辺機器を足した・shared/subplan.js の genreOf）で、チャンネルごとの見込み。 */
    ch: {}, ch_ok: {}, ch_posted: {}, ch_by: {}, ch_other_kishu: {} };
  const gmap = SUBPLAN_D.genreMap(o);
  const add = (m, k) => { m[k] = (m[k] || 0) + 1; };
  for (const r of (rows || [])) {
    const ng = SHIPGUESS_D.ngOf(String(r.name || ""), o);
    if (ng) continue;                          // 出さない種類（ポスター・タペストリー）は候補にならない
    out.n++;
    add(out.kishu, String(r.kishu || "（なし）"));
    add(out.rank_cat, String(r.rank_cat || "（なし）"));
    add(out.ptype, String(r.ptype || "（なし）"));
    const gp = genreProp(r);
    const g = (Number(r.amz_price) > 0 && Number(r.fee_total) > 0 && Number(r.price) > 0)
      ? Math.round(Number(r.amz_price) - Number(r.fee_total) - Number(r.price)) : null;
    const live = !r.gone_at && Number(r.stock) > 0;
    const sh = shipShortRows([{ order_no: "x", jan: r.jan, qty: 1, ship_way: r.ship_way, kishu: r.kishu,
      size_tier: r.size_tier, size_cm3: r.size_cm3, size_long: r.size_long, size_wid: r.size_wid, size_hei: r.size_hei, size_g: r.size_g }], o).short.length > 0;
    const p = out.prop[gp.g] = out.prop[gp.g] || { all: 0, ok: 0, low: 0, short: 0, out: 0 };
    p.all++;
    if (!live) p.out++;
    else if (g === null || g < 300) p.low++;
    else if (sh) p.short++;
    else p.ok++;
    add(out.by, gp.g + "|" + (gp.by || "なし"));
    if (ps[String(r.jan || "")]) add(out.posted, gp.g);
    const g2 = SUBPLAN_D.genreOf(r, gmap, o);
    add(out.ch, g2.g);
    add(out.ch_by, g2.g + "|" + (g2.by || "なし"));
    if (live && g !== null && g >= 300 && !sh) add(out.ch_ok, g2.g);
    if (ps[String(r.jan || "")]) add(out.ch_posted, g2.g);
    if (g2.g === "other") add(out.ch_other_kishu, String(r.kishu || "（なし）"));
  }
  return out;
}
export function genreText(x) {
  const o = x || {}, out = [];
  const ja = { game: "ゲーム", figure: "フィギュア", goods: "グッズ", other: "どれにも当たらない" };
  const top = (m, n) => Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, n).map((k) => clean(k, 40) + " " + m[k]).join("／");
  out.push("候補 " + (o.n || 0) + "件（出さない種類を除く・箱ものの送料用の重さ：" + (o.box_on ? "入" : "切") + "）");
  out.push("MW の機種の記号：" + top(o.kishu || {}, 30));
  out.push("Amazon の大分類：" + top(o.rank_cat || {}, 20));
  out.push("Amazon の商品の種類：" + top(o.ptype || {}, 20));
  out.push("案（機種 → 商品名の言葉 → 商品の種類）：");
  for (const k of ["game", "figure", "goods", "other"]) {
    const p = (o.prop || {})[k];
    if (!p) { out.push("・" + ja[k] + " 0件"); continue; }
    out.push("・" + ja[k] + " " + p.all + "件（いま新しく出せる " + p.ok + "・粗利 ¥300 未満／分からない " + p.low
      + "・送料が足りない " + p.short + "・MW の在庫なし " + p.out + "）");
  }
  out.push("決めた元：" + top(o.by || {}, 20));
  out.push("いま全件のチャンネルに出ているカード " + (o.posted_n || 0) + "件：" + ["game", "figure", "goods", "other"]
    .map((k) => ja[k] + " " + ((o.posted || {})[k] || 0)).join("／"));
  /* 8.151 ジャンル別のチャンネル（周辺機器を足した決まり）に入る見込み。 */
  const ja2 = { game: "#ゲーム", acce: "#周辺機器", figure: "#フィギュア", goods: "#グッズ", other: "#その他" };
  out.push("8.151 ジャンル別のチャンネルに入る見込み（周辺機器 → 機種の記号 → 商品名の言葉 → 商品の種類）：");
  for (const k of ["game", "acce", "figure", "goods", "other"])
    out.push("・" + ja2[k] + " " + ((o.ch || {})[k] || 0) + "件（いま新しく出せる " + ((o.ch_ok || {})[k] || 0)
      + "・いま全件に出ているカード " + ((o.ch_posted || {})[k] || 0) + "）");
  out.push("決めた元（8.151）：" + top(o.ch_by || {}, 20));
  out.push("#その他 に入る品の機種の記号：" + (top(o.ch_other_kishu || {}, 20) || "なし"));
  return out;
}
/* 8.125 モニター（ボタンで始める）の数（状態ごと・数だけ。Discord の番号・コードは出さない）。 */
export const Q_MON_COUNT =
  "SELECT COALESCE(state,'') AS state, COUNT(*) AS n, "
  + "SUM(CASE WHEN COALESCE(code,'')<>'' THEN 1 ELSE 0 END) AS code, "
  + "SUM(CASE WHEN COALESCE(used_order,'')<>'' THEN 1 ELSE 0 END) AS used, "
  + "SUM(CASE WHEN dm_ok=0 THEN 1 ELSE 0 END) AS dm_ng FROM mon GROUP BY state ORDER BY state";
export function monCountText(rows) {
  const ja = { active: "モニター中", ended: "終了", joined: "入会した", retry: "やり直せる" };
  if (!(rows || []).length) return ["（まだモニターを始めた人がいません）"];
  return rows.map((r) => (ja[String(r.state || "")] || clean(r.state, 12) || "（状態なし）") + " " + (Number(r.n) || 0) + "人"
    + " | コードあり " + (Number(r.code) || 0) + " | コードを使った " + (Number(r.used) || 0)
    + " | DM が届かない " + (Number(r.dm_ng) || 0));
}
/* 8.129（カジの依頼）手で直した出品（自動で触らない）を Actions から登録する・出品の様子を見る。
   ItemID は 9〜14桁の数字だけを拾う（文に埋め込むので、数字以外は通さない）。
   出すのは ItemID・登録の有無・数量・eBay の売値・配送ポリシー・カテゴリ番号だけ（商品名・卸値は出さない）。 */
export function itemIdsOf(v) {
  const out = [];
  for (const m of (String(v == null ? "" : v).match(/\d{9,14}/g) || [])) if (out.indexOf(m) < 0) out.push(m);
  return out;
}
export function holdAddSql(ids, note, now) {
  const n = String(note == null ? "" : note).replace(/[^0-9A-Za-z\u3000-\u30ff\u4e00-\u9fff\uff01-\uff5e /._-]/g, "").slice(0, 60);
  const t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO auto_hold (item_id,note,at,created_at) VALUES "
    + ids.map((id) => "('" + id + "','" + n + "','" + t + "','" + t + "')").join(",")
    + " ON CONFLICT(item_id) DO NOTHING";
}
/* 8.130 直し：前は ItemID を UNION ALL で並べていたが、D1 は並べられる数が少なく
   「too many terms in compound SELECT」で落ちた。表ごとに IN で読んで、ここで突き合わせる。 */
export function itemCheckSqls(ids) {
  const inl = ids.map((id) => "'" + id + "'").join(",");
  return {
    items: "SELECT ebay_item_id AS id, ebay_qty AS qty, ebay_price AS price, COALESCE(ebay_ship_profile,'') AS prof "
      + "FROM items WHERE ebay_item_id IN (" + inl + ")",
    hold: "SELECT item_id AS id FROM auto_hold WHERE item_id IN (" + inl + ")",
    cat: "SELECT item_id AS id, cat FROM ship_cat WHERE item_id IN (" + inl + ")",
  };
}
/* q(sql) → { ok, rows, err }。返り：{ ok, rows:[{ id, held, qty, price, prof, cat, known }], err } */
export function itemCheckRows(q, ids) {
  const s = itemCheckSqls(ids);
  const a = q(s.items), h = q(s.hold), c = q(s.cat);
  const bad = [a, h, c].filter((x) => !x.ok)[0];
  if (bad) return { ok: false, rows: [], err: bad.err };
  const it = {}, hd = {}, ct = {};
  for (const r of a.rows || []) it[String(r.id)] = r;
  for (const r of h.rows || []) hd[String(r.id)] = 1;
  for (const r of c.rows || []) ct[String(r.id)] = String(r.cat || "");
  return { ok: true, rows: ids.map((id) => {
    const r = it[id];
    return { id: id, held: hd[id] ? 1 : 0, known: r ? 1 : 0, qty: r ? r.qty : null, price: r ? r.price : null,
             prof: r ? r.prof : "", cat: ct[id] || "" };
  }) };
}
/* 8.130 pj-sync に「出品の様子を見る」を頼む印（15分ごとの回が1回だけ拾う）。 */
export function itemLookKickSql(ids, now) {
  const t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('item.look.kick','" + ids.join(" ") + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
/* 8.131 関税の高い種類の出品の配送ポリシーを書き換える印（dry なら下見だけ）。 */
export function shipPolKickSql(ids, dry, now) {
  const t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('ship.policy.kick','" + (dry ? "dry:" : "") + ids.join(" ") + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export const Q_SHIP_POL = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ship.policy.kick','ship.policy.last')";
export function shipPolText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const n = o.n || {};
  const ja = { done: "変えた", plan: "変える予定", same: "もう変わっている", skip: "対象外", fail: "変えられなかった" };
  const out = ["見た時刻 " + clean(o.at, 30) + (o.dry ? "　**下見（eBay に書き込んでいません）**" : "　eBay に書き込みました")
    + "　変えた " + (Number(n.done) || 0) + "・予定 " + (Number(n.plan) || 0) + "・もう " + (Number(n.same) || 0)
    + "・対象外 " + (Number(n.skip) || 0) + "・変えられなかった " + (Number(n.fail) || 0)
    + (o.err ? ("　エラー " + clean(o.err, 120)) : "")];
  for (const x of (o.rows || []))
    out.push(clean(x.id, 14) + " | " + (ja[x.act] || clean(x.act, 10)) + " | " + (clean(x.from, 40) || "—") + " → " + (clean(x.to, 40) || "—")
      + " | " + clean(x.why, 260));
  return out;
}
/* 8.175 JAN を1つ渡すと、配信の判定の結果を全部出す。pj-sync の15分ごとの回が sub.why.kick を拾い、
   自動配信と同じ計算で判定して sub.why.last に控える（次にこの口を流すと出る）。
   ログに出すのは JAN の下4桁・判定の記号と理由・数字だけ（商品名・卸値・仕入れの原価・備考の中身は出さない）。 */
export function janWhyOf(v) {
  const d = String(v || "").replace(/\D/g, "");
  return /^(\d{8}|\d{13})$/.test(d) ? d : "";
}
export function janWhyKickSql(jan, now) {
  const t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('sub.why.kick','" + janWhyOf(jan) + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export const Q_SUB_WHY = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('sub.why.kick','sub.why.last','mw.manual.kick','mw.manual.last')";
/* 8.176 Actions から手動追加を頼む印。入力は「JAN moq=5 stock=130 kishu=P5」（卸値は受け取らない＝ログに出さない）。 */
export function mwManualAddOf(v) {
  const t = String(v || "");
  const jan = janWhyOf((/(?:^|\s)(\d{8}|\d{13})(?=\s|$)/.exec(t) || [])[1] || "");
  const num = (k) => { const m = new RegExp("(?:^|\\s)" + k + "=(\\d{1,6})(?=\\s|$)").exec(t); return m ? Number(m[1]) : null; };
  const km = /(?:^|\s)kishu=([^\s'"\\]{1,40})(?=\s|$)/.exec(t);
  if (!jan) return null;
  const o = { jan: jan };
  if (num("moq") !== null) o.moq = num("moq");
  if (num("stock") !== null) o.stock = num("stock");
  if (km) o.kishu = km[1];
  return o;
}
export function mwManualKickSql(o, now) {
  const t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  const v = JSON.stringify(o).replace(/'/g, "''");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('mw.manual.kick','" + v + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export function mwManualLastText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  if (!o.ok) return ["手動追加（Actions）：" + clean(o.at, 30) + "　JAN …" + clean(o.jan4, 4) + "　できませんでした：" + clean(o.error, 40) + " " + clean(o.detail, 160)];
  return ["手動追加（Actions）：" + clean(o.at, 30) + "　JAN …" + clean(o.jan4, 4) + "　足しました（卸値は在庫CSV に " + clean(o.wholesale_from, 10)
    + " に出ていた値・値はログに出さない）・最低購入数 " + (Number(o.moq) || 0) + "・在庫 " + (o.stock === null || o.stock === undefined ? "—（1 として扱う）" : o.stock)
    + "・ASIN " + (clean(o.asin, 12) || ("なし" + (o.asin_err ? ("（" + clean(o.asin_err, 60) + "）") : "")))
    + "・値段 " + (o.price ? "取れた" : "まだ") + "・手数料 " + (o.fee ? "取れた" : "まだ") + "・" + clean(o.why, 80)];
}
const GATE_JA = { no_stock: "MW で在庫切れ", mis: "商品違いの疑い", no_px: "相場が取れていない", loss: "利益がマイナス",
  low: "目標利益の下限を下回る", name: "商品名が崩れている", poster: "ポスター", ng_kind: "出さない種類",
  no_dim: "採寸がない", no_pic: "写真がない", shop: "Shopify に商品を作れなかった" };
export function subWhyText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const yn = (b) => (b ? "はい" : "いいえ");
  const yen = (n) => (n === null || n === undefined) ? "—" : ("¥" + Number(n).toLocaleString("en-US"));
  const out = ["見た時刻 " + clean(o.at, 30) + "　JAN …" + clean(o.jan4, 4) + (o.error ? ("　エラー " + clean(o.error, 160)) : "")];
  if (!o.ok) return out;
  out.push("① 候補の条件（Amazon 刈取の条件・mwWhere）：MW の行 " + (o.mw ? "あり" : "なし")
    + (o.mw ? ("・MW の在庫 " + (Number(o.stock) || 0) + "・出荷日数 " + (o.ship_days === null || o.ship_days === undefined ? "—" : o.ship_days)) : ""));
  if ((o.mw_rows || []).length) out.push("   MW の行（仕入れ元ごと・名前は出さない）" + o.mw_rows.length + "行："
    + o.mw_rows.map((r, i) => (i + 1) + ")" + (r.manual ? "手動追加の行・" : "") + (r.pick ? "選んだ行" : "選んでいない") + "・" + (r.gone ? ("欠品 " + clean(r.gone, 10)) : "在庫表にある")
      + "・在庫 " + (Number(r.stock) || 0) + "・出荷 " + (r.ship_days === null || r.ship_days === undefined ? "—" : r.ship_days) + "日・"
      + (clean(r.cond, 4) || "—") + "・最後に見た " + (clean(r.seen, 10) || "—")).join("／"));
  if (o.manual) out.push("   手動追加（8.176）：" + ({ on: "使う", off: "停止中" }[o.manual.state] || clean(o.manual.state, 8))
    + "・最低購入数 " + (Number(o.manual.moq) || 0) + "・" + (o.manual.csv ? "在庫CSV に出てきたので無効" : (o.manual.live ? "MW の表に入っている" : "MW の表に入っていない"))
    + "・⚙「手動追加の商品を配信候補に含める」" + (o.manual.on ? "入" : "切"));
  if (o.mw) out.push("   Amazon（mw_amz）：" + (o.amz_row ? ("行あり・ASIN " + (o.amz_row.asin ? "あり" : "**なし**")
    + (o.amz_row.err ? ("・取れなかった理由 " + clean(o.amz_row.err, 80)) : "")
    + "・JAN→ASIN を試した " + (clean(o.amz_row.asin_at, 16) || "—") + "・最後に見た " + (clean(o.amz_row.checked_at, 16) || "—"))
    : "**行が無い**（まだ JAN→ASIN を引いていない）"));
  out.push("   " + ((o.cand_fail || []).length ? ("外れた条件：" + o.cand_fail.map((x) => clean(x, 80)).join("／")) : "外れた条件：なし"));
  if (o.what_if) {
    out.push("   ⚙「手動追加の商品を配信候補に含める」が切なので、**⚙を入にした場合**の判定です（MW の表・配信は変えていません）");
    if ((o.virt_fail || []).length) out.push("   入にしても外れる条件：" + o.virt_fail.map((x) => clean(x, 80)).join("／"));
    out.push("   入にした場合、自動配信の候補に" + (o.cand ? "入る" : "**入らない**"));
  } else
  out.push("   自動配信の候補（" + (Number(o.cand_n) || 0) + "件）に" + (o.cand ? "入っている" : "**入っていない**"));
  if (!o.cand) return out;
  const g = o.gate || [];
  out.push("② 配信前のチェック（shared/subauto.js の gate）：" + (g.length
    ? (g.map((c) => clean(c, 12) + "＝" + (GATE_JA[c] || "?")).join("・") + "（" + clean(o.gate_ja, 160) + "）")
    : "当たらない（通る）"));
  out.push("③ 振り分けの決まり（shared/subplan.js の whyNot）：" + (o.why_not ? clean(o.why_not, 120) : "当たらない（通る）"));
  const x = o.v || {};
  out.push("④ 値：amz（Amazon 本体あり）" + yn(x.amz) + "・buy_qty " + (Number(x.buy_qty) || 0)
    + "・ship_sure " + yn(x.ship_sure) + "（送り方 " + (clean(x.ship, 40) || "—") + (x.ship_guess ? "・目安" : "") + (x.ship_big ? "・BOX大型の目安" : "")
    + (x.ship_short ? ("・会員便の送料不足 " + clean(x.ship_short, 40)) : "") + "）");
  out.push("   fit（会員向き）" + yn(x.fit) + "・gross（粗利の目安）" + yen(x.gross) + "・net（手残り）" + yen(x.net)
    + (x.net_unknown ? "（出せない）" : "") + "・手残りの下限 " + yen(x.net_min)
    + "・率 " + (x.rate === null || x.rate === undefined ? "—" : (x.rate + "%")));
  out.push("   price（会員価格）" + yen(x.price) + "・Amazon の販売価格 " + yen(x.amz_price) + "・手数料 " + yen(x.fee_total)
    + "・出せる数 " + (Number(x.qty) || 0) + "・売れる速さ " + (Number(x.speed) || 0)
    + (Number(x.moq) > 0 ? ("・最低購入数 " + Number(x.moq) + "（表示だけ）") : ""));
  out.push("   商品違いの疑い " + yn(x.mis) + "・出さない種類 " + (clean(x.ng_kind, 30) || "—") + "・名前 " + (clean(x.name_bad, 10) || "ok")
    + "・写真 " + (Number(x.pics_ok) || 0) + "枚・出品の制限 " + (clean(x.rst, 12) || "—") + "・ゲーム " + yn(x.is_game)
    + "・配信中の印（on_sale）" + yn(x.on));
  const op = o.opt || {};
  out.push("⑤ ⚙：Amazon 本体ありを外す " + yn(op.noAmz) + "・仕入れる印の品を外す " + yn(op.skipBuy)
    + "・送料不足を外す " + yn(op.shipShortOff) + "・写真が無い品を止める " + yn(op.needPic) + "・手残りで見る " + yn(op.netOn));
  out.push("⑥ プランごと（向き／カード）：" + ((o.plans || []).length ? (o.plans.map((p) => clean(p.name || p.key, 30)
    + "（" + (p.fits ? "向き" : "向きでない") + "／" + ({ live: "出ている", off: "受付終了", row: "控えだけ" }[p.posted] || "出ていない") + "）").join("・"))
    : "（入のプランがありません）"));
  return out;
}
/* 8.256「so look」の結果（件数だけ。商品名・ItemID・仕入れ値は Worker が控えていない）。 */
export function soLookLines(L) {
  if (!L) return ["  前の一覧：まだありません"];
  if (L.err) return ["  前の一覧：作れませんでした（" + maskNums(L.err) + "）"];
  const cnt = (o) => Object.keys(o || {}).sort((a, b) => o[b] - o[a]).map((k) => k + " " + o[k] + "件").join("／") || "なし";
  const ids = (a) => ((a || []).length ? (a.length + "件（" + a.join("・") + "）") : "なし");
  return ["  作った時刻：" + L.at + "・⚙「FBA で売り切れたとき」＝" + L.mode,
    "  数量0（W- 以外）" + L.n + "件（" + cnt(L.cond) + "）",
    "  対象外：" + cnt(L.skip), "  売り切れではない・様子見：" + cnt(L.temp),
    "  対象 " + L.target + "件 → 数量1にできる " + L.ok + "件（MW 基準 " + L.mw + "／Amazon 基準 " + L.amz + "）・できない " + L.ng_n + "件",
    "  できない理由：" + cnt(L.ng),
    "  新品で MW 基準にしなかった理由：" + cnt(L.mw_ng) + (L.jan ? ("・カタログに JAN を聞いた " + L.jan.asked + "件→分かった " + L.jan.got + "件") : ""),
    "  中古（ゲームソフト）で数量1にできる " + (L.used_ok || 0) + "件・中古フィギュアなどで外した：" + ids(L.used_ng),
    "  Amazon の出品者が1人だけ：2番目の値段でも赤字なし " + (L.two_ok || 0) + "件／2番目の値段を仕入れ値にした " + ids(L.two_ids) + "／2番目がいない（数量0のまま）" + ids(L.one_ids),
    "  同じ商品の W- が出品中（数量0のまま）：" + ids(L.dup_ids),
    "  FBA に在庫があるので売値を変えずに数量1に戻す：" + ids(L.back) + "／記録が無いので戻さない：" + ids(L.back_no),
    "  売値：上がる " + L.up + "／下がる " + L.down + "／同じ " + L.same + "／30%を超えて下がる（売値はそのまま）" + L.big + "・配送ポリシーも直す " + L.ship,
    "  最安値の取り直し：要る " + ((L.low && L.low.need) || 0) + "／取れた " + ((L.low && L.low.got) || 0) + "／出品なし " + ((L.low && L.low.none) || 0) + "／答えなし " + ((L.low && L.low.failed) || 0),
    "  社内の Discord：" + L.sent + "／" + L.parts + "通"];
}
/* 8.179 カテゴリ候補（英語の言葉 → eBay の上位3件）。言葉は「|」で区切る（商品名・卸値は入れない）。 */
export function catFindKickSql(v, now) {
  /* 8.214 の続き：「store skip」「pics ng」は Discord に送るだけ（pj-sync に頼むことは無い）。 */
  if (/^\s*(store\s+skip|pics\s+ng)\s*$/i.test(String(v || ""))) return "";
  /* 8.249 sold test・12/23 keys look はそれぞれの口で扱う（カテゴリ候補の印は置かない）。 */
  if (/^\s*(sold\s+test\s*$|keys\s+look\b)/i.test(String(v || ""))) return "";
  /* 12/24「jpfix look <公開鍵>」「jpfix ok」もそれぞれの口で扱う。 */
  if (/^\s*jpfix\s+(look|ok|dump)\b/i.test(String(v || ""))) return "";
  /* 8.256「so look」（FBA で売り切れて数量0の出品の一覧）もその口で扱う。 */
  if (/^\s*so\s+look\s*$/i.test(String(v || ""))) return "";
  /* 12/25「ttbx look <公開鍵>」・8.253「amcd look <公開鍵>」も読むだけ。 */
  if (/^\s*(?:ttbx|amcd)\s+look\b/i.test(String(v || ""))) return "";
  /* 8.217「cat books [SKU]」も読むだけ。 */
  if (/^\s*cat\s+books\b/i.test(String(v || ""))) return "";
  /* 8.221「item show」は読むだけ（前の item fix の結果を Discord に送り直す）。 */
  if (/^\s*item\s+show\s*$/i.test(String(v || ""))) return "";
  /* 8.220「mw ship99 [JAN …]」も読むだけ。 */
  if (/^\s*mw\s+ship99\b/i.test(String(v || ""))) return "";
  /* 8.220 の続き「mw zero show」は読むだけ（前の mw zero の結果を Discord に送り直す）。 */
  if (/^\s*mw\s+zero\s+show\s*$/i.test(String(v || ""))) return "";
  /* 8.222「mw amz plan show」も読むだけ（「mw amz plan」は pj-sync に下見を頼む）。 */
  if (/^\s*mw\s+amz\s+plan\s+show\s*$/i.test(String(v || ""))) return "";
  /* 8.222 の続き「mw amz apply show」も読むだけ（「mw amz apply」は pj-sync に適用を頼む）。 */
  if (/^\s*mw\s+amz\s+apply\s+show\s*$/i.test(String(v || ""))) return "";
  /* 8.222「mw zero why [ItemID …]」も読むだけ。 */
  if (/^\s*mw\s+zero\s+why\b/i.test(String(v || ""))) return "";
  /* 8.221「brand check」も読むだけ。 */
  if (/^\s*brand\s+check\s*$/i.test(String(v || ""))) return "";
  /* 8.243「gql item 下4桁 <公開鍵>」「gql look <公開鍵>」は読むだけ（暗号化して出すだけ）。 */
  if (/^\s*gql\s+(item|look)\b/i.test(String(v || ""))) return "";
  /* 8.223「compete dump／send」も読むだけ（D1 にも eBay にも書かない）。 */
  if (/^\s*compete\s/i.test(String(v || ""))) return "";
  const qs = String(v || "").split("|").map((x) => x.replace(/[^A-Za-z0-9 .,&()\/+-]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
  const t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  return qs.length ? ("INSERT INTO sync_state (k,v,updated_at) VALUES ('cat.find.kick','" + qs.join("|").replace(/'/g, "''") + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at") : "";
}
/* ===== 8.194（カジの報告）英題の言語・相場の未調査（読むだけ）=====
   英題の言語の判定は画面（index.html の csvLangOf）と同じ言葉の表。ログは件数と JAN の下4桁・ItemID だけ（商品名は出さない）。 */
export const LANG_EN = /英語版|英語パッケージ|アジア版|北米版|ＵＳ版|US版|English\s*(?:ver|version|edition|版)|\bEnglish\b|\bAsia(?:n)?\s*(?:ver|version|edition)/i;
export const LANG_FOREIGN = /中国語版|中文版|繁体字|簡体字|韓国版|韓国語版|海外版|輸入版|欧州版|EU版|\bimport\b/i;
export function langOf(name, note, jan) {
  const t = String(name || "") + " " + String(note || "");
  if (LANG_EN.test(t)) return "en";
  if (LANG_FOREIGN.test(t)) return "foreign";
  const j = String(jan || "").replace(/\D/g, "");
  if (j.length === 13 && !/^(45|49)/.test(j)) return "foreign";
  return "";
}
export const Q_LANG = "SELECT i.ebay_sku AS sku, i.ebay_item_id AS item, i.title AS title, COALESCE(i.ebay_qty,0) AS qty,"
  + " (SELECT s.name FROM mw_stock s WHERE s.jan = substr(i.ebay_sku,3,13) ORDER BY s.pick DESC, s.gone_at IS NULL DESC LIMIT 1) AS name,"
  + " (SELECT s.note FROM mw_stock s WHERE s.jan = substr(i.ebay_sku,3,13) ORDER BY s.pick DESC, s.gone_at IS NULL DESC LIMIT 1) AS note"
  + " FROM items i WHERE i.ebay_sku LIKE 'W-%' AND COALESCE(i.ebay_item_id,'')<>''";
export function langSummary(rows) {
  const o = { n: 0, en: 0, foreign: 0, bad: [], badLive: 0, badJanOnly: 0 };
  for (const r of rows || []) {
    o.n++;
    const jan = String(r.sku || "").slice(2, 15);
    const lg = langOf(r.name, r.note, jan);
    if (!lg) continue;
    o[lg]++;
    if (/\bJapanese Ver\./.test(String(r.title || ""))) {
      const janOnly = !langOf(r.name, r.note, "");
      o.bad.push({ jan4: jan.slice(-4), item: String(r.item || ""), lg, qty: Number(r.qty) || 0, janOnly });
      if (Number(r.qty) > 0) o.badLive++;
      if (janOnly) o.badJanOnly++;
    }
  }
  return o;
}
export function langText(o) {
  const out = ["W- の出品 " + o.n + "件のうち、日本版でないと判定した品 " + (o.en + o.foreign) + "件（英語版・アジア版 " + o.en + "・ほかの海外の版 " + o.foreign + "）",
    "うち eBay の英題が「Japanese Ver.」のまま（Revise が要る）：" + o.bad.length + "件（数量1以上 " + o.badLive + "・JAN だけで日本版でないと判定 " + o.badJanOnly + "）"];
  for (const b of o.bad.slice(0, 60)) out.push("  JAN …" + clean(b.jan4, 4) + "　ItemID " + clean(b.item, 14) + "　" + (b.lg === "en" ? "英語版" : "海外の版") + (b.janOnly ? "（JAN から）" : "") + "　数量 " + b.qty);
  return out;
}
/* 相場の未調査が減らない件：候補（代表・生きている・新品）の相場の控えの状態と、最近の相場調べの回。 */
export const Q_MKT = {
  state: "SELECT CASE WHEN m.jan IS NULL THEN 'never' WHEN COALESCE(m.err,'')<>'' THEN 'err' WHEN m.checked_at < ?1 THEN 'stale' ELSE 'fresh' END AS k,"
    + " CASE WHEN (SELECT COUNT(*) FROM mw_img g WHERE g.jan = s.jan AND g.ok = 1) > 0 THEN 1 ELSE 0 END AS pics, COUNT(*) AS n"
    + " FROM mw_stock s LEFT JOIN mw_market m ON m.jan = s.jan WHERE s.gone_at IS NULL AND s.pick = 1 AND s.cond = '新品' GROUP BY k, pics",
  /* 12/26 TTBX の要確認（ttbx_chk:…）は理由の後ろに eBay の出品の題が入るので、ログには「TTBX 要確認」とだけ数える。 */
  errs: "SELECT CASE WHEN m.err LIKE 'ttbx_chk:%' THEN 'TTBX 要確認' ELSE m.err END AS err, COUNT(*) AS n FROM mw_stock s JOIN mw_market m ON m.jan = s.jan WHERE s.gone_at IS NULL AND s.pick = 1 AND COALESCE(m.err,'')<>'' GROUP BY 1 ORDER BY n DESC LIMIT 10",
  runs: "SELECT at, asked, done, hit, none, failed, left_n, note FROM mw_mkt_runs ORDER BY rowid DESC LIMIT 10",
  dup: "SELECT COUNT(*) AS n FROM (SELECT jan FROM mw_stock WHERE gone_at IS NULL AND pick = 1 GROUP BY jan HAVING COUNT(*) > 1)",
};

/* ===== 8.197 日本版でない W- の Region Code（region look／region fix の結果）=====
   公開のログは ItemID・JAN の下4桁・値だけ。商品名つきの一覧は社内用の Discord。 */
export const Q_REGION = "SELECT v, updated_at FROM sync_state WHERE k='region.fix.last'";
/* ===== 8.204 #お試しリスト-10件 の書き換え（free look／free retext）の結果 =====
   ログは件数・list_n・見出しの文・1枚目のカードの文（商品名は「（商品名）」に伏せる。JAN・リンクはもともと入っていない）。
   商品名つきの1枚目と、外した品の名前は社内用の Discord に送る。 */
export const Q_FREE_RT = "SELECT v, updated_at FROM sync_state WHERE k='sub.free.retext.last'";
export function freeRtText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const out = ["時刻 " + clean(o.at, 30) + "・" + (o.go ? "書き換えた回（PATCH・通知は鳴らない）" : "下見（Discord には送っていない）")
    + "・" + (o.ok ? "成功" : ("できませんでした：" + clean(o.detail || o.error, 160)))];
  out.push("見出しの日 " + clean(o.day, 10) + "・カード " + (Number(o.n) || 0) + "枚（粗利の目安がマイナスで外した品 " + (Number(o.neg) || 0) + "点）・メッセージ "
    + (Number(o.msgs) || 0) + "通・書き換え " + (Number(o.edited) || 0) + "・空にした " + (Number(o.blank) || 0) + "・失敗 " + (Number(o.fail) || 0));
  out.push("list_n（今日、モニターが全件のチャンネルで見られて買える品）：" + (o.list_n === null || o.list_n === undefined ? "数えられませんでした" : o.list_n)
    + "（出ているカード " + (o.list_cards == null ? "?" : o.list_cards) + "枚・チャンネル " + (o.list_chs == null ? "?" : o.list_chs) + "本）");
  if (o.card1) {
    out.push("--- 1枚目のカード（商品名は伏せる）---");
    out.push("見出し：（商品名）" + (o.card1.url ? "　※見出しにリンクがあります" : "（見出しのリンクなし）"));
    for (const l of String(o.card1.description || "").split("\n")) out.push("  " + String(l).replace(/https?:\/\/\S+/g, "（URL）"));
  }
  return out;
}
export function freeRtDiscordMsgs(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return []; }
  const lines = ["**#お試しリスト-10件 の書き換え**（" + (o.go ? "書き換えた回" : "下見") + "・" + String(o.at || "").slice(0, 16) + "）"];
  if ((o.neg_names || []).length) lines.push("外した品（粗利の目安がマイナス）：" + o.neg_names.join("／"));
  if (o.card1) lines.push("1枚目のカード：**" + String(o.card1.title || "") + "**\n" + String(o.card1.description || ""));
  const msgs = []; let cur = "";
  for (const l of lines) { if ((cur + "\n" + l).length > 1900) { msgs.push(cur); cur = l.slice(0, 1900); } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) msgs.push(cur);
  return msgs;
}
const REGION_ACT = { ok: "直さない", plan: "直す予定（下見）", done: "直した", fail: "失敗" };
export function regionText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const n = o.n || {};
  const out = ["見た時刻 " + clean(o.at, 30) + "（" + (o.dry ? "下見・eBay は変えていない" : "直した回") + "）" + (o.err ? ("　エラー " + clean(o.err, 120)) : ""),
    "日本版でない W- の出品 " + (n.all || 0) + "件：Region Code が NTSC-J で直す予定 " + (n.plan || 0) + "・直した " + (n.done || 0)
      + "・直さない " + (n.ok || 0) + "・失敗 " + (n.fail || 0) + (o.more ? ("（ほか " + o.more + "件は次の回）") : "")];
  for (const x of o.rows || [])
    out.push("  " + clean(x.id, 14) + "　JAN …" + clean(x.jan4, 4) + "　" + (x.lang === "en" ? "英語版・アジア版" : "海外の版")
      + "　Region Code「" + clean(x.rc || "なし", 40) + "」→「" + clean((x.act === "plan" || x.act === "done") ? (x.to || "外す") : (x.rc || "なし"), 40) + "」"
      + "　" + (REGION_ACT[x.act] || x.act) + (x.act === "fail" ? ("（" + clean(x.why, 120) + "）") : "")
      + (x.other ? ("　［" + clean(x.other, 100) + "］") : ""));
  return out;
}
/* 社内用の Discord に送る文（商品名つき）。 */
export function regionDiscordMsgs(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return []; }
  const lines = ["**日本版でない W- の Region Code**（" + (o.dry ? "下見" : "直した回") + "・" + String(o.at || "").slice(0, 16) + "）"];
  for (const x of o.rows || [])
    lines.push(String(x.id) + "｜" + String(x.name || x.title || "").slice(0, 60) + "｜" + (x.rc || "なし") + " → "
      + ((x.act === "plan" || x.act === "done") ? (x.to || "外す") : (x.rc || "なし")) + "｜" + (REGION_ACT[x.act] || x.act));
  const msgs = []; let cur = "";
  for (const l of lines) { if ((cur + "\n" + l).length > 1900) { msgs.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) msgs.push(cur);
  return msgs;
}
/* ===== 8.203 いま eBay に出ている MW 無在庫（W-）のうち、予約品（発売日が今日＋⚙日数 以降・未定）（読むだけ）=====
   発売日は mw_stock の release（空なら備考）を pj-sync と同じ読み方（mwRelYmd）で読む。
   ログには ItemID・JAN の下4桁・発売日・数量だけ。商品名つきの一覧は社内用の Discord に送る。数量は変えない。 */
const PRE_WJ = "(SELECT substr(ebay_sku,3) FROM items WHERE ebay_sku LIKE 'W-%' AND COALESCE(ebay_item_id,'')<>'')";
export const Q_PRE = {
  items: "SELECT ebay_item_id AS id, ebay_sku AS sku, ebay_qty AS qty, title FROM items "
    + "WHERE COALESCE(ebay_item_id,'')<>'' AND ebay_sku LIKE 'W-%'",
  mw: "SELECT jan, pick, gone_at, name, release, note FROM mw_stock WHERE jan IN " + PRE_WJ,
  settings: "SELECT v FROM sync_state WHERE k = 'ui.settings'",
};
export function preList(W, st, items, mw, nowMs) {
  const cut = W.mwPreCutOf(st || {}, nowMs || Date.now());
  const days = W.mwPreDaysOf(st || {});
  const by = {};
  for (const r of mw || []) {
    const j = String(r.jan || ""); const o = by[j];
    /* 選んだ仕入れ元（pick=1）で生きている行を先に。無ければほかの行（同じ JAN の発売日）。 */
    const score = (x) => (Number(x.pick) === 1 ? 2 : 0) + (x.gone_at ? 0 : 1);
    if (!o || score(r) > score(o)) by[j] = r;
  }
  const out = { cut: cut, days: days, all: 0, live: 0, rows: [], zero: [],
                /* 確かめ用：出ている（数量1以上）W- の発売日の区分ごとの件数。 */
                by: { nomw: 0, blank: 0, unread: 0, past: 0, soon: 0, pre: 0, tbd: 0 }, soon: [], unread: {} };
  const today = new Date((nowMs || Date.now()) + 9 * 3600000).toISOString().slice(0, 10);
  for (const it of items || []) {
    const m = /^W-(\d{13})$/.exec(String(it.sku || "").trim());
    if (!m) continue;
    out.all++;
    const qty = Number(it.qty) || 0;
    if (qty > 0) out.live++;
    const s = by[m[1]];
    if (!s) { if (qty > 0) out.by.nomw++; continue; }
    const rel = W.mwRelYmd(s.release, s.note);
    if (qty > 0) {
      const raw = String(s.release || "").trim() || String(s.note || "").trim();
      const k = rel === "TBD" ? "tbd" : !rel ? (raw ? "unread" : "blank") : rel < today ? "past" : rel < cut ? "soon" : "pre";
      out.by[k]++;
      /* 読めなかった発売日の書き方（release だけ。備考は出さない）。 */
      if (k === "unread" && String(s.release || "").trim()) { const t = String(s.release).trim().slice(0, 16); out.unread[t] = (out.unread[t] || 0) + 1; }
      if (k === "soon") out.soon.push({ id: String(it.id || ""), jan4: m[1].slice(-4), rel: rel });
    }
    if (!W.mwRelIsPre(rel, cut)) continue;
    const row = { id: String(it.id || ""), jan: m[1], jan4: m[1].slice(-4), qty: qty, rel: rel,
                  from: String(s.release || "").trim() ? "発売日" : "備考",
                  name: String(s.name || ""), title: String(it.title || "") };
    (qty > 0 ? out.rows : out.zero).push(row);
  }
  const k = (x) => (x.rel === "TBD" ? "9999" : x.rel) + x.id;
  out.rows.sort((a, b) => (k(a) < k(b) ? -1 : 1));
  out.zero.sort((a, b) => (k(a) < k(b) ? -1 : 1));
  return out;
}
const preRel = (r) => (r === "TBD" ? "未定" : String(r || "").replace(/-/g, "/"));
export function preText(o) {
  const out = ["W- の出品 " + o.all + "件（数量1以上 " + o.live + "）。発売日が " + preRel(o.cut) + " 以降（今日＋" + o.days
    + "日）または未定の品：数量1以上 " + o.rows.length + "件・数量0 " + o.zero.length + "件（数量は変えていません）"];
  if (o.by) out.push("（確かめ）数量1以上の W- の発売日：発売済み " + o.by.past + "・今日〜" + o.days + "日以内（残す） " + o.by.soon
    + "・予約品 " + o.by.pre + "・未定 " + o.by.tbd + "・空欄 " + o.by.blank + "・日付として読めない（発売中など） " + o.by.unread
    + "・MW の行が無い " + o.by.nomw);
  const ur = Object.entries(o.unread || {}).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (ur.length) out.push("  読めなかった発売日の書き方：" + ur.map(([t, n]) => "「" + clean(t, 16) + "」" + n).join("・"));
  for (const x of o.soon || []) out.push("  （今日〜" + o.days + "日以内に発売・残す）" + clean(x.id, 14) + "　JAN …" + clean(x.jan4, 4) + "　発売日 " + preRel(x.rel));
  for (const x of o.rows)
    out.push("  " + clean(x.id, 14) + "　JAN …" + clean(x.jan4, 4) + "　発売日 " + preRel(x.rel) + "（" + x.from + "から）　数量 " + x.qty);
  if (o.zero.length) out.push("  （数量0：" + o.zero.map((x) => clean(x.id, 14) + " " + preRel(x.rel)).join("・") + "）");
  return out;
}
export function preDiscordMsgs(o) {
  const lines = ["**いま eBay に出ている MW 無在庫の予約品**（発売日が " + preRel(o.cut) + " 以降・未定／数量は変えていません）",
    "数量1以上 " + o.rows.length + "件・数量0 " + o.zero.length + "件"];
  for (const x of o.rows.concat(o.zero))
    lines.push(x.id + "｜JAN " + x.jan + "｜発売日 " + preRel(x.rel) + "（" + x.from + "）｜数量 " + x.qty + "｜" + String(x.name || x.title).slice(0, 60));
  const msgs = []; let cur = "";
  for (const l of lines) { if ((cur + "\n" + l).length > 1900) { msgs.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) msgs.push(cur);
  return msgs;
}
export const Q_CAT_FIND = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('cat.find.kick','cat.find.last')";
/* 8.225「duty look」の結果は件数だけ（品名・ItemID・売値は Actions のログに出さない。一覧は社内の Discord）。 */
export const Q_DUTY_LOOK = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('duty.look.kick','duty.look.last','duty.apply.kick','duty.apply.last','item.end.kick','item.end.last','price.check.last','restock.off.last','amz.fin.kick','amz.fin.last')";
/* 8.227 ゲームソフトの値下げ（duty apply game）と、終わっていた出品の確かめの進み具合（件数だけ）。 */
export function dutyApplyText(by) {
  const o = by || {}, out = [], n = (x) => Number(x) || 0;
  const js = (k) => { try { return o[k] ? (JSON.parse(String(o[k])) || null) : null; } catch (e) { return null; } };
  const plat = (b) => ["NS", "NS2", "P5", "P4"].map((p) => ({ NS: "Switch", NS2: "Switch 2", P5: "PS5", P4: "PS4" })[p] + " " + n((b || {})[p])).join("・");
  const ak = js("duty.apply.kick"), al = js("duty.apply.last"), ek = js("item.end.kick"), el = js("item.end.last");
  if (ak) out.push("ゲームソフトの値下げ：途中 " + n(ak.i) + "／" + n((ak.todo || []).length) + "件（下げた " + n(ak.lowered) + "件・失敗 " + n(ak.failed) + "件）"
    + (ak.err ? "　止まった理由：" + clean(ak.err, 120) : ""));
  if (al) out.push("ゲームソフトの値下げ（終わった時刻 " + clean(al.done_at, 30) + "）：下げた " + n(al.lowered) + "件（" + plat(al.low_by) + "）／予定 " + n(al.plan)
    + "件・今の売値が新しい推奨以下 " + (n(al.keep) + n(al.already)) + "件・セール中 " + n(al.sale) + "件・終わっていた " + n(al.ended) + "件・出品が変わった " + n(al.gone)
    + "件・失敗 " + n(al.failed) + "件　印を付けた " + n(al.flagged) + "件　ゲーム以外の Japan " + n(al.jp_other) + "件・ほかの機種 " + n(al.game_other) + "件（下げない）");
  if (ek) out.push("終わった出品の確かめ：途中 " + n(ek.i) + "／" + n((ek.ids || []).length) + "件（終了扱い " + n((ek.ended || []).length) + "件）");
  const pc = js("price.check.last");
  if (pc) {
    const g = pc.game || {}, t = pc.other || {}, u = pc.us || {};
    out.push("推奨売値より高い出品（price check・" + clean(pc.at, 30) + "）：ゲームソフト " + n(g.above) + "／" + n(g.n) + "件・ゲーム以外 " + n(t.above) + "／" + n(t.n)
      + "件（手で直した " + n(pc.held) + "件は除く）　米国あての送料 $" + n(pc.ship_from) + "→$" + n(pc.ship_to) + "：下限利益を割る " + n(u.below_now) + "→" + n(u.below_new)
      + "件（新しく " + n(u.newly) + "件：ゲーム " + n(u.newly_game) + "・それ以外 " + n(u.newly_other) + "）・推奨売値が上がる " + n(u.rec_up) + "件");
  }
  const rsc = pc && pc.rs;
  if (rsc) out.push("再調達中のゲームソフト " + n(rsc.n) + "件のうち在庫がありそうな出品 " + n(rsc.hit) + "件（推奨売値より高い " + n(rsc.above)
    + "件・仕入値で計算すると下がる " + n(rsc.lower) + "件／FBA " + n(rsc.fba) + "・手元の印 " + n(rsc.hand) + "・MW の仕入れ " + n(rsc.mw) + "）");
  const ro = js("restock.off.last");
  if (ro) out.push("再調達中を外して値下げ（restock off …" + clean(ro.tail, 4) + "・" + clean(ro.at, 30) + "）："
    + (ro.ok ? ((ro.lowered ? "下げました" : "売値はそのまま") + "・再調達中を外して手元在庫の印" + (ro.bo_min ? "・自動拒否額も直しました" : "")) : ("していません（" + clean(ro.why, 120) + "）")));
  const fk = js("amz.fin.kick"), fl = js("amz.fin.last");
  if (fk) out.push("Amazon の売上明細を読む：途中 " + n(fk.i) + "／" + n((fk.ids || []).length) + "件" + (fk.err ? "　止まった理由：" + clean(maskNums(fk.err), 160) : ""));
  if (fl) out.push("Amazon の売上明細（" + clean(fl.done_at, 30) + "）：" + n(fl.read) + "／" + n(fl.n) + "件を読んだ・売上明細が取れた " + n(fl.fin_ok) + "件"
    + (fl.err ? "　止まった理由：" + clean(maskNums(fl.err), 160) : ""));
  if (el) out.push("終わった出品の確かめ（" + clean(el.done_at, 30) + "）：一覧に無かった " + n(el.n) + "件 → 終了扱い " + n(el.ended) + "件・出品中 " + n(el.live)
    + "件・確かめられなかった " + n(el.err) + "件");
  return out;
}
export function dutyLookText(kick, last) {
  const out = [];
  if (kick) {
    let k = {}; try { k = JSON.parse(String(kick || "{}")) || {}; } catch (e) { k = {}; }
    out.push("読んでいるところ：" + (Number(k.page) || 1) + "ページ目" + (k.pages ? "／" + (Number(k.pages) || 0) + "ページ" : "")
      + (k.err ? "　止まった理由：" + clean(k.err, 120) : ""));
  }
  if (!last) { out.push("（まだ一覧を作っていません）"); return out; }
  let o = {}; try { o = JSON.parse(String(last || "{}")) || {}; } catch (e) { out.push("（読めませんでした）"); return out; }
  const n = (x) => Number(x) || 0;
  out.push("作った時刻 " + clean(o.at, 30) + "　出ている品 " + n(o.n) + "件：Japan " + n(o.jp) + "・China " + n(o.cn) + "・ほかの国 " + n(o.other)
    + "・原産国なし " + n(o.none) + "　→ 推奨売値が下がる品 " + n(o.down) + "件（変わらない " + n(o.same) + "件・関税の高い種類 " + n(o.rule)
    + "件・手で直した出品 " + n(o.held) + "件は除く）" + (o.on ? "" : "　※⚙ 原産国で分ける は切"));
  return out;
}
export function catFindText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const out = ["調べた時刻 " + clean(o.at, 30)];
  for (const r of (o.rows || [])) {
    out.push("「" + clean(r.q, 120) + "」" + (r.ok ? "" : ("　調べられませんでした：" + clean(r.err, 120))));
    /* 8.243 の続き「catalog check」：使えるときも中身（状態の番号だけ）を出す。 */
    if (r.ok && /^catalog check$/.test(String(r.q || ""))) out.push("   カタログが使えます：" + clean(r.err, 120));
    /* 8.243 gql check の結果（権限ごとの ok／エラーの名前だけ）。 */
    if (r.info && /^gql check$/.test(String(r.q || ""))) out.push("   " + clean(r.info, 300));
    /* 12/20 gspec audit（出品中のゲームの Item specifics の見回り）：件数だけ。 */
    if (r.info && /^gspec audit$/.test(String(r.q || ""))) out.push("   " + clean(r.info, 700));
    /* 8.193 JAN の Item specifics（段ごとの返事の番号・取れた値と取った先。Video Game Series は値を出さない）。 */
    if (r.gspec) {
      const g = r.gspec;
      out.push("   段ごとの返事：" + ((g.steps || []).map((x) => clean(x.step, 20) + " " + (x.skip ? clean(x.skip, 12) : (Number(x.status) || 0))).join("・") || "なし"));
      /* スコープの名前は https:// を外して出す（clean は URL を伏せるため）。 */
      if (g.need_scope) out.push("   ⚠ eBay カタログが使えません。必要なスコープ：" + clean(String(g.need_scope).replace(/^https?:\/\//, ""), 100));
      for (const k of ["Publisher", "Genre", "Release Year", "Sub-Genre", "Rating", "Video Game Series"]) {
        const v = (g.vals || {})[k], src = (g.src || {})[k];
        out.push("   " + k + "：" + (v ? ((k === "Video Game Series" ? "（値は出さない）" : clean(v, 65)) + "（" + clean(src, 10) + "）") : "取れず"));
      }
    }
    (r.cands || []).forEach((c, i) => out.push("   " + (i + 1) + ". " + clean(c.code, 12) + "　" + clean(c.name, 80) + (c.path ? ("（" + clean(c.path, 200) + "）") : "")));
    /* 12/25「cat need」：必須の項目と候補の値・そのほかの項目の名前。 */
    if (r.need) {
      out.push("   必須：" + (r.need.length ? r.need.map((x) => clean(x, 40)).join("・") : "なし"));
      for (const v of (r.vals || [])) out.push("     " + clean(v.name, 40) + " の候補：" + (v.vals || []).map((x) => clean(x, 40)).join("／"));
      if ((r.opt || []).length) out.push("   そのほか：" + r.opt.map((x) => clean(x, 40)).join("・"));
    }
  }
  return out;
}
/* 8.241 eBay の手数料（GetAccount）を読む印と、読んだ合計の控え。控えに ItemID・英題は入っていない（合計と件数だけ）。 */
export const Q_EBAY_FEES = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ebay.fees.kick','ebay.fees.last','ebay.caps.last')";
export function feesMonthOf(v) { const m = String(v || "").trim(); return /^20\d{2}-(0[1-9]|1[0-2])$/.test(m) ? m : ""; }
export function feesKickSql(month, now) {
  const m = feesMonthOf(month), t = String(now).replace(/[^0-9TZ:.\-]/g, "");
  if (!m) return "";
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('ebay.fees.kick','" + m + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
/* 控えを行にする（金額と件数・種類の名前だけ。ItemID・英題は出さない）。 */
export function feesText(rows) {
  const out = [], by = {};
  for (const r of rows || []) by[r.k] = r;
  const js = (v) => { try { return JSON.parse(String(v || "")); } catch (e) { return null; } };
  const money = (v) => "$" + (Number(v) || 0).toFixed(2);
  if (by["ebay.fees.kick"]) out.push("（前に頼んだ " + clean(by["ebay.fees.kick"].v, 7) + " を、まだ読んでいません：" + clean(by["ebay.fees.kick"].updated_at, 30) + "）");
  const f = by["ebay.fees.last"] ? js(by["ebay.fees.last"].v) : null;
  if (!f) out.push("（まだ読んでいません）");
  else if (!f.ok) out.push(clean(f.month, 7) + " は読めませんでした：" + clean(f.error, 30) + " " + clean(f.detail, 300) + "（" + clean(f.at, 30) + "）");
  else {
    const s = f.sums || {}, c = f.counts || {};
    out.push(clean(f.month, 7) + "（" + clean(f.at, 30) + " に読んだ）明細 " + (Number(f.n) || 0) + "件・合計 " + money(s.total));
    out.push("  出品手数料 " + money(s.insertion) + "（" + (Number(c.insertion) || 0) + "件）・無料枠で出した（$0）" + (Number(c.insertion_free) || 0) + "件");
    out.push("  ストアの月額 " + money(s.store) + "（" + (Number(c.store) || 0) + "件）");
    out.push("  プロモーテッドリスティング " + money(s.promoted) + "（" + (Number(c.promoted) || 0) + "件）");
    out.push("  そのほか " + money(s.other) + "（" + (Number(c.other) || 0) + "件）");
    for (const t of (f.types || []).slice(0, 30)) out.push("    " + clean(t.type, 60) + "（" + clean(t.kind, 12) + "）" + (Number(t.n) || 0) + "件 " + money(t.usd)
      + (t.desc ? "「" + clean(t.desc, 60) + "」" : "") + (t.memo ? "［" + clean(t.memo, 60) + "］" : "")
      + ((Number(t.n) || 0) <= 3 && t.first ? "（" + clean(t.first, 30) + (t.last && t.last !== t.first ? "〜" + clean(t.last, 30) : "") + "・ItemID あり " + (Number(t.items) || 0) + "件）" : ""));
    if (f.caps) out.push("  無料枠：指定カテゴリ（A）" + (Number(f.caps.a) || 0) + "件／10000・全カテゴリ（B）" + (Number(f.caps.b) || 0) + "件／1000・分からない（C）" + (Number(f.caps.c) || 0) + "件");
  }
  const k = by["ebay.caps.last"] ? js(by["ebay.caps.last"].v) : null;
  if (k) out.push("6時間ごとの数え（" + clean(k.at, 30) + "）：A " + (Number(k.a) || 0) + "件・B " + (Number(k.b) || 0) + "件・C " + (Number(k.c) || 0) + "件・オークション " + (Number(k.auc) || 0) + "件");
  return out;
}
export const Q_ITEM_LOOK = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('item.look.kick','item.look.last')";
const ACT_JA = { "": "何もしない", zero: "数量0", up: "値上げ", relist: "数量1に戻す", restock: "売値を直して数量1に戻す",
                 hold: "手で直した出品なので触らない" };
export function itemLookText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const usd = (x) => (Number(x) > 0) ? ("$" + Number(x).toFixed(2)) : "—";
  const out = ["見た時刻 " + clean(o.at, 30) + "　eBay の手数料率（決まりの式）" + clean(o.fee, 8) + "%"
    + (o.err ? ("　エラー " + clean(o.err, 120)) : "")];
  for (const x of (o.rows || [])) {
    const t = [clean(x.id, 14), x.held ? "登録あり" : "登録なし"];
    if (x.eb) {
      const e = x.eb;
      t.push("eBay：" + clean(e.status, 12) + "・数量 " + (Number(e.qty) || 0) + "・" + usd(e.price)
        + "・ポリシー " + (clean(e.prof, 40) || (e.profiles ? "（名前なし）" : "（ビジネスポリシーを使っていない）"))
        + "・カテゴリ " + (clean(e.cat, 12) || "—")
        + (e.oos ? "・在庫切れでも残す" : "") + (e.hide ? ("・検索から隠す（" + (clean(e.hide_why, 40) || "理由なし") + "）") : "")
        + (e.vars ? "・バリエーションあり" : "") + (e.type ? ("・" + clean(e.type, 20)) : "")
        + (e.bo ? "・Best Offer" : "") + (e.end ? ("・終了 " + clean(e.end, 20)) : ""));
    } else t.push("eBay：" + clean(x.eb_err, 80));
    if (x.pj) {
      const p = x.pj;
      t.push("pj：いつもの売値 " + usd(p.p0) + (p.rule ? ("・決まりの売値 " + usd(p.pr) + "（下限 " + usd(p.pf) + "）") : "")
        + "・相場の上限 " + usd(p.cap) + "・MW " + ({ ok: "在庫あり", zero: "在庫0", gone: "欠品", none: "なし" }[p.mw] || "—")
        + "・次の回：" + (ACT_JA[p.act] || clean(p.act, 12)) + (p.to > 0 ? (" → " + usd(p.to)) : "")
        + (p.duty === "policy" ? "（ポリシーが専用のものではない）" : ""));
    } else if (!x.known) t.push("pj：出品の取り込みにありません");
    out.push(t.join(" | "));
  }
  return out;
}
export function itemCheckText(rows) {
  const n = (x) => (x === null || x === undefined || x === "") ? "—" : x;
  return (rows || []).map((r) => clean(r.id, 14) + " | " + (Number(r.held) ? "自動で触らない" : "登録なし")
    + " | " + (Number(r.known) ? ("数量 " + n(r.qty) + " | $" + (r.price === null || r.price === undefined ? "—" : Number(r.price).toFixed(2))
      + " | " + (clean(r.prof, 40) || "（ポリシー名なし）")) : "pj の出品の取り込みにありません")
    + " | カテゴリ " + (clean(r.cat, 12) || "未確認"));
}
/* sub.kick.last の中身（数だけ）を1行ずつの文にする。 */
export function subKickText(v) {
  let o = {};
  try { o = JSON.parse(String(v || "{}")) || {}; } catch (e) { return ["（読めませんでした）"]; }
  const n = (x) => Number(x) || 0;
  const out = ["配った時刻 " + clean(o.at, 30)];
  if (o.amz) out.push("Amazon の値段を新品の最安値に直した行 " + n(o.amz.n));
  if (o.box) out.push("Shopify の会員用の商品を直した " + n(o.box.done) + "／対象 " + n(o.box.todo)
    + "（失敗 " + n(o.box.fail) + "・残り " + n(o.box.left) + "）" + (o.box.err ? " 理由 " + clean(o.box.err, 60) : ""));
  if (o.px) out.push("配る前に Amazon の値段を取り直した " + n(o.px.done) + "／対象 " + n(o.px.todo)
    + "（60分以内に取った品 " + n(o.px.fresh) + "・取れなかった " + n(o.px.none) + "・残り " + n(o.px.left) + "）");
  if (o.send) {
    out.push("カード：新しく " + n(o.send.sent) + "・書き換え " + n(o.send.edited) + "・失敗 " + n(o.send.fail)
      + "・残り " + n(o.send.left) + (o.send.why ? " 理由 " + clean(o.send.why, 60) : ""));
    if ((o.send.edit_only || []).length)
      out.push("　配信を止めているので書き換えだけ：" + o.send.edit_only.map((k) => clean(k, 12)).join("・"));
    for (const p of (o.send.plans || []))
      out.push("　" + clean(p.key, 12) + "：新しく " + n(p.add) + "・書き換え " + n(p.edit)
        + "・そのまま " + n(p.keep) + "・失敗 " + n(p.fail));
  }
  if (o.index) out.push("今週の一覧：ページ " + n(o.index.pages) + "・新しく " + n(o.index.add) + "・書き換え "
    + n(o.index.edit) + "・同じ " + n(o.index.same) + "・失敗 " + n(o.index.fail)
    + (o.index.why ? " 理由 " + clean(o.index.why, 60) : ""));
  for (const k of Object.keys(o.ship || {})) out.push("カードの送料 " + clean(k, 12) + "：" + clean(o.ship[k], 300));
  for (const c of (o.chs || [])) out.push("出ているカード " + clean(c.key, 12) + "：" + n(c.cards) + "件");
  for (const c of (o.idx || [])) out.push("今週の一覧 " + clean(c.key, 12) + "：" + n(c.n) + "件（" + n(c.pages) + "ページ）");
  for (const k of ["amz_err", "box_err", "send_err", "index_err", "count_err"])
    if (o[k]) out.push(k + "：" + clean(o[k], 120));
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const at = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : ""; };
  const here = path.dirname(fileURLToPath(import.meta.url));
  const db = at("--db") || "pj-sync";
  const local = args.includes("--local");
  const how = findWrangler(here);
  if (how.kind !== "node") { console.log("wrangler が見つかりません"); process.exit(1); }
  const q = (sql) => runJson(how, db, local, sql);
  if (args.includes("--kick")) {
    const now = new Date().toISOString();
    const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
      local ? "--local" : "--remote", "--command", kickSql(now)],
      { encoding: "utf8", windowsHide: true });
    console.log(r.status === 0
      ? ("いますぐ取り込む印を置きました（" + now + "）。pj-sync の15分ごとの回が拾います。")
      : ("印を置けませんでした（終了コード " + r.status + "）"));
    if (r.status !== 0) process.exit(1);
  }
  if (args.includes("--sub-free-kick")) {
    const now = new Date().toISOString();
    const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
      local ? "--local" : "--remote", "--command", subFreeKickSql(now)],
      { encoding: "utf8", windowsHide: true });
    console.log(r.status === 0
      ? ("無料の10点をいますぐ入れ替える印を置きました（" + now + "）。pj-sync の15分ごとの回が拾います。")
      : ("印を置けませんでした（終了コード " + r.status + "）"));
    if (r.status !== 0) process.exit(1);
  }
  if (args.includes("--sub-kick")) {
    const now = new Date().toISOString();
    const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
      local ? "--local" : "--remote", "--command", subKickSql(now)],
      { encoding: "utf8", windowsHide: true });
    console.log(r.status === 0
      ? ("会員のカードをいますぐ配る印を置きました（" + now + "）。pj-sync の15分ごとの回が拾います。")
      : ("印を置けませんでした（終了コード " + r.status + "）"));
    if (r.status !== 0) process.exit(1);
  }
  if (args.includes("--hold-add")) {
    const ids = itemIdsOf(process.env.HOLD_ADD || at("--hold-add"));
    console.log("\n=== 手で直した出品（自動で触らない）を登録する ===");
    if (!ids.length) console.log("ItemID がありません（9〜14桁の数字）");
    else if (ids.length > 500) { console.log("1回に登録できるのは500件までです"); process.exit(1); }
    else {
      const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
        local ? "--local" : "--remote", "--command", holdAddSql(ids, process.env.HOLD_NOTE || "", new Date().toISOString())],
        { encoding: "utf8", windowsHide: true });
      if (r.status !== 0) { console.log("登録できませんでした（終了コード " + r.status + "・表 auto_hold が無いかもしれません）"); process.exit(1); }
      const c = q("SELECT COUNT(*) AS n FROM auto_hold WHERE item_id IN (" + ids.map((id) => "'" + id + "'").join(",") + ")");
      console.log("受け取った ItemID " + ids.length + "件 → 登録済み " + (c.ok ? (Number(((c.rows || [])[0] || {}).n) || 0) : "?") + "件");
    }
  }
  if (args.includes("--item-check")) {
    const ids = itemIdsOf(process.env.ITEM_CHECK || at("--item-check")).slice(0, 200);
    console.log("\n=== 出品の様子（ItemID・登録・数量・売値・配送ポリシー・カテゴリ）===");
    if (!ids.length) console.log("ItemID がありません");
    else {
      const c = itemCheckRows(q, ids);
      if (!c.ok) console.log("読めませんでした：" + clean(c.err, 200));
      else for (const line of itemCheckText(c.rows)) console.log(line);
      const h = q("SELECT COUNT(*) AS n FROM auto_hold");
      if (h.ok) console.log("自動で触らない出品の登録：全部で " + (Number(((h.rows || [])[0] || {}).n) || 0) + "件");
      /* 8.130 前の回に頼んだ「出品の様子」（eBay の様子・pj の判定）。 */
      const l = q(Q_ITEM_LOOK);
      console.log("\n=== 出品の様子（eBay・pj-sync の判定）===");
      if (!l.ok) console.log("読めませんでした：" + clean(l.err, 200));
      else {
        const wait = (l.rows || []).filter((r) => r.k === "item.look.kick")[0];
        const last = (l.rows || []).filter((r) => r.k === "item.look.last")[0];
        if (wait) console.log("（前に頼んだぶんを、まだ見ていません：" + clean(wait.updated_at, 30) + "）");
        if (!last) console.log("（まだ見ていません）");
        else for (const line of itemLookText(last.v)) console.log(line);
      }
      if (process.env.ITEM_KICK === "true") {
        const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
          local ? "--local" : "--remote", "--command", itemLookKickSql(ids, new Date().toISOString())],
          { encoding: "utf8", windowsHide: true });
        console.log(r.status === 0 ? "\n出品の様子を見る印を置きました。pj-sync の15分ごとの回が拾います（次に item_check を流すと出ます）。"
          : ("\n印を置けませんでした（終了コード " + r.status + "）"));
      }
    }
  }
  if (args.includes("--ebay-fees")) {
    /* 8.241 eBay の手数料（GetAccount・読むだけ）。前に読んだ合計を出し、dry_run でなければ「読む印」を置く。 */
    console.log("\n=== 8.241 eBay の手数料と無料枠（読むだけ・合計と件数だけ）===");
    const l = q(Q_EBAY_FEES);
    if (!l.ok) console.log("読めませんでした：" + clean(l.err, 200));
    else for (const line of feesText(l.rows)) console.log(line);
    const m = feesMonthOf(process.env.EBAY_FEES || at("--ebay-fees"));
    if (!m) console.log("月（YYYY-MM）がありません");
    else if (process.env.EBAY_FEES_KICK === "true") {
      const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
        local ? "--local" : "--remote", "--command", feesKickSql(m, new Date().toISOString())], { encoding: "utf8", windowsHide: true });
      console.log(r.status === 0 ? ("\n" + m + " の手数料を読む印を置きました。pj-sync の15分ごとの回が1回だけ読みます（次に ebay_fees を流すと出ます）。")
        : ("\n印を置けませんでした（終了コード " + r.status + "）"));
    }
  }
  if (args.includes("--cat-find")) {
    console.log("\n=== 8.179 カテゴリ候補（英語の言葉 → eBay の上位3件・読むだけ）===");
    const l = q(Q_CAT_FIND);
    if (!l.ok) console.log("読めませんでした：" + clean(l.err, 200));
    else {
      const wait = (l.rows || []).filter((r) => r.k === "cat.find.kick")[0];
      const last = (l.rows || []).filter((r) => r.k === "cat.find.last")[0];
      if (wait) console.log("（前に頼んだぶんを、まだ調べていません：" + clean(wait.updated_at, 30) + "）");
      if (!last) console.log("（まだ調べていません）");
      else for (const line of catFindText(last.v)) console.log(line);
    }
    /* 12/21 MW の自動の値段の取り直し（37分の回＋7分の回）：1時間ごとの値段の件数と、いちばん新しい残りの件数（件数だけ）。 */
    {
      const since = new Date(Date.now() - 24 * 3600000).toISOString();
      const ar = q("SELECT substr(at,1,13) AS h, kind, COUNT(*) AS n, SUM(price_n) AS p, MAX(id) AS mid FROM mw_auto_runs WHERE at >= '" + since + "' GROUP BY substr(at,1,13), kind ORDER BY h DESC");
      const lr = q("SELECT kind, at, price_n, left_n, stopped, ms FROM mw_auto_runs WHERE id IN (SELECT MAX(id) FROM mw_auto_runs GROUP BY kind)");
      if (ar.ok) {
        console.log("\n--- MW の自動の値段の取り直し（24時間・件数だけ）---");
        const byH = {};
        for (const r of (ar.rows || [])) { const h = String(r.h || "").replace(/[^0-9T-]/g, ""); const b = byH[h] || (byH[h] = {}); b[String(r.kind || "").replace(/[^a-z0-9]/g, "")] = Number(r.p || 0); }
        const hs = Object.keys(byH).sort().reverse();
        let tot = 0;
        for (const h of hs) { const b = byH[h]; const t = Object.keys(b).reduce((a, k) => a + b[k], 0); tot += t; console.log("  " + h + "時（UTC）：値段 " + t + "件（" + Object.keys(b).map((k) => k + " " + b[k]).join("・") + "）"); }
        console.log("  24時間の合計：値段 " + tot + "件（" + hs.length + "時間ぶん）");
      }
      if (lr.ok) for (const r of (lr.rows || [])) console.log("  いちばん新しい回 " + String(r.kind || "").replace(/[^a-z0-9]/g, "") + "：" + String(r.at || "").slice(0, 19) + "Z・値段 " + Number(r.price_n || 0) + "件・残り " + Number(r.left_n || 0) + "件・" + Math.round(Number(r.ms || 0) / 1000) + "秒" + (r.stopped ? "・止まった理由 " + String(r.stopped).replace(/[^A-Za-z0-9:\u3040-\u30ff\u4e00-\u9fff／]/g, "").slice(0, 40) : ""));
    }
    /* 8.247 Google Drive への書き出しの記録（読むだけ）。理由はこちらで決めた文だけ。長い英数字（ID・鍵らしいもの）は下4桁にする。 */
    {
      console.log("\n--- 8.247 Google Drive への書き出し（読むだけ）---");
      const m4 = (t) => String(t || "").replace(/\b(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}/g, (x) => "…" + x.slice(-4)).slice(0, 200);
      const g = q("SELECT v, updated_at FROM sync_state WHERE k = 'gdrive.amz.last'");
      const v = g.ok && g.rows && g.rows[0] ? g.rows[0] : null;
      if (!v) console.log("  最後の書き出しの記録：まだありません（Drive の書き出しを持つ版で、Amazon を呼んだ回がまだ終わっていない）" + (g.ok ? "" : "：" + clean(g.err, 160)));
      else {
        let l = null; try { l = JSON.parse(v.v); } catch (e) { l = null; }
        if (!l) console.log("  最後の書き出しの記録が読めません");
        else console.log("  最後の書き出し：" + String(l.at || "").slice(0, 19) + "Z・回 " + String(l.run_type || "").replace(/[^a-z0-9-]/g, "")
          + "・" + (l.ok ? "成功" : "失敗") + "・" + Number(l.count || 0) + "件・" + Math.round(Number(l.bytes || 0) / 1024) + " KB・HTTP " + Number(l.http || 0)
          + (l.why ? "・理由 " + m4(l.why) : ""));
      }
      const since = new Date(Date.now() - 12 * 3600000).toISOString().slice(0, 19);
      const rr = q("SELECT kind, started_at, note FROM sync_runs WHERE started_at >= '" + since + "' AND note LIKE '%Drive%' ORDER BY id DESC LIMIT 400");
      if (!rr.ok) console.log("  sync_runs が読めません：" + clean(rr.err, 160));
      else {
        const by = {};
        for (const r of rr.rows || []) for (const n of String(r.note || "").split(" / ")) {
          const mm = /Drive への書き出しに失敗[^]*/.exec(n); if (!mm) continue;
          const k = m4(mm[0]); by[k] = (by[k] || 0) + 1;
        }
        console.log("  12時間の sync_runs で Drive の失敗の行がある回：" + (rr.rows || []).length + "回");
        for (const k of Object.keys(by)) console.log("    " + by[k] + "回：" + k);
        const first = (rr.rows || []).slice(-1)[0], lastR = (rr.rows || [])[0];
        if (lastR) console.log("    いちばん古い " + String(first.started_at).slice(0, 19) + "Z（" + clean(first.kind, 30) + "）・いちばん新しい " + String(lastR.started_at).slice(0, 19) + "Z（" + clean(lastR.kind, 30) + "）");
      }
      const ar = q("SELECT kind, created_at, price_n, calls FROM mw_auto_runs WHERE created_at >= '" + since + "' ORDER BY id DESC LIMIT 4");
      if (ar.ok) for (const r of ar.rows || []) console.log("  MW の自動の回 " + String(r.kind || "").replace(/[^a-z0-9]/g, "") + "：" + String(r.created_at || "").slice(0, 19) + "Z・値段 " + Number(r.price_n || 0) + "件・呼び出し " + Number(r.calls || 0));
    }
    /* 8.245 届け先が D1 に残っていないか（24時間・件数だけ）。 */
    {
      const since = new Date(Date.now() - 24 * 3600000).toISOString().slice(0, 19);
      const rr = q("SELECT kind, note FROM sync_runs WHERE kind IN ('ship_track_check','ship_track_send') AND started_at >= '" + since + "'");
      const sr = q("SELECT k, v FROM sync_state WHERE k LIKE 'ship.track.%' AND k NOT LIKE 'ship.track.lock.%'");
      const like = SHIP_PII_WORDS.map((w) => "v LIKE '%" + w + "%'").join(" OR ");
      const sp = q("SELECT k, updated_at, 1 AS w, " + SHIP_PII_WORDS.map((w, i) => "(v LIKE '%" + w + "%') AS w" + i).join(", ") + " FROM sync_state WHERE " + like);
      const sn = q("SELECT COUNT(*) AS n FROM sync_state");
      console.log("\n--- 8.245 届け先が D1 に残っていないか（件数だけ）---");
      const bad = [rr, sr, sp, sn].find((x) => !x.ok);
      if (bad) console.log("  読めませんでした：" + clean(bad.err, 200));
      else for (const line of shipPiiText(shipPiiCount(rr.rows || [], sr.rows || [], sp.rows || [], Number(((sn.rows || [])[0] || {}).n || 0)), since + "Z")) console.log(line);
    }
    const dl = q(Q_DUTY_LOOK);
    if (dl.ok && (dl.rows || []).length) {
      console.log("\n--- 8.225 関税を原産国で分けたときの推奨売値（duty look・件数だけ）---");
      const dk = (dl.rows || []).filter((r) => r.k === "duty.look.kick")[0], dz = (dl.rows || []).filter((r) => r.k === "duty.look.last")[0];
      for (const line of dutyLookText(dk ? dk.v : "", dz ? dz.v : "")) console.log(line);
      const by = {};
      for (const r of (dl.rows || [])) by[r.k] = r.v;
      for (const line of dutyApplyText(by)) console.log(line);
    }
    /* 8.197 日本版でない W- の Region Code（region look／region fix の結果）。 */
    const rgq = q(Q_REGION);
    const rg = rgq.ok ? (rgq.rows || [])[0] : null;
    if (rg) {
      console.log("\n--- 8.197 日本版でない W- の Region Code ---");
      for (const line of regionText(rg.v)) console.log(line);
      const hook = process.env.DISCORD_WEBHOOK_URL || "";
      if (hook && /region/i.test(String(process.env.CAT_FIND || ""))) {
        let sent = 0; const msgs = regionDiscordMsgs(rg.v);
        for (const body of msgs) {
          const r = spawnSync("curl", ["-sS", "-f", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", hook],
            { input: JSON.stringify({ content: body, allowed_mentions: { parse: [] } }), encoding: "utf8" });
          if (r.status === 0) sent++;
        }
        console.log("商品名つきの一覧を社内用の Discord に送りました：" + sent + "/" + msgs.length + "通");
      }
    }
    /* 8.212 写真の紐づけ（pics look／pics fix N）の進み具合（件数と ItemID の下4桁だけ）。 */
    const pcq = q("SELECT k, v, updated_at FROM sync_state WHERE k IN ('pics.scan.last','pics.scan.kick')");
    if (pcq.ok && (pcq.rows || []).length) {
      console.log("\n--- 8.212 出品中の写真の紐づけ（ExternalPictureURL）---");
      for (const r of pcq.rows) {
        let v = {}; try { v = JSON.parse(String(r.v || "{}")) || {}; } catch (e) { v = {}; }
        if (r.k === "pics.scan.kick") { console.log("（まだ進めているところ：" + clean(v.mode, 10) + (v.want != null ? (" " + v.want) : "") + "・頼んだ " + clean(r.updated_at, 30) + "）"); continue; }
        const c = v.count || {};
        console.log(clean(v.at, 30) + "　" + (v.mode === "fix" ? "入れ替え" : "見回り") + (v.running ? "（途中）" : "") + (v.refused ? "（実行しませんでした）" : ""));
        console.log("  まだ eBay 保管の印が無い出品 " + (c.all || 0) + "件：紐づけが残っている " + (c.ext || 0) + "件（うち数量0 " + (c.ext_qty0 || 0) + "件）・まだ見ていない " + (c.unchecked || 0) + "件・終わった出品 " + (c.ended || 0) + "件");
        if (v.mode === "fix") console.log("  入れ替えた " + (v.done || 0) + "件・できなかった " + (v.fail || 0) + "件" + ((v.fails || []).length ? ("（" + v.fails.map((x) => clean(x, 80)).join("／") + "）") : ""));
        if (v.err) console.log("  " + clean(v.err, 160));
        /* 「pics ng」：できなかった出品の ItemID と英題は社内の Discord にだけ送る（ログは下4桁のまま）。 */
        if (r.k === "pics.scan.last" && /^\s*pics\s+ng\s*$/i.test(String(process.env.CAT_FIND || ""))) {
          const sql = picsNgSql(picsNgTails(v.fails || []));
          const pr = sql ? q(sql) : { ok: true, rows: [] };
          const n = discordSend(picsNgDiscordMsgs(v.fails || [], pr.ok ? (pr.rows || []) : []));
          console.log("  できなかった出品の ItemID と英題を社内用の Discord に送りました：" + n);
        }
      }
    }
    /* 8.214 の続き：「pics retry 下4桁…」（もう1回だけやり直す）の結果。下4桁・状態・大きさだけ。 */
    const prq = q("SELECT v FROM sync_state WHERE k='pics.retry.last'");
    if (prq.ok && (prq.rows || []).length) {
      let v = null; try { v = JSON.parse(String(prq.rows[0].v || "null")); } catch (e) { v = null; }
      const lines = picsRetryLines(v);
      if (lines.length) { console.log("\n--- 8.214 の続き 写真の入れ替えのやり直し（pics retry）---"); for (const line of lines) console.log(clean(line, 400)); }
    }
    /* 8.214 ストアカテゴリの振り分け（store look／store fix N）の進み具合（件数と ItemID の下4桁だけ）。 */
    const stq = q("SELECT k, v FROM sync_state WHERE k IN ('store.last','store.kick')");
    if (stq.ok && (stq.rows || []).length) {
      console.log("\n--- 8.214 ストアカテゴリの振り分け ---");
      let sl = null, sk = null;
      for (const r of stq.rows) { let v = null; try { v = JSON.parse(String(r.v || "null")); } catch (e) { v = null; } if (r.k === "store.last") sl = v; else sk = v; }
      for (const line of storeLines(sl, sk)) console.log(clean(line, 400));
      /* 8.214 の続き：「触らない」出品の eBay カテゴリごとの件数（番号と名前・件数だけ）。 */
      const ssq = q(STORE_SKIP_SQL);
      if (ssq.ok) for (const line of storeSkipLines(ssq.rows || [])) console.log(clean(line, 400));
      /* 「store skip」：例（ItemID と英題）と、store fix でできなかった出品は社内の Discord にだけ送る。 */
      if (/^\s*store\s+skip\s*$/i.test(String(process.env.CAT_FIND || ""))) {
        const ex = q(STORE_SKIP_EX_SQL), er = q(STORE_ERR_SQL);
        const n = discordSend(storeSkipDiscordMsgs(ex.ok ? (ex.rows || []) : [], er.ok ? (er.rows || []) : []));
        console.log("  商品名つきの例を社内用の Discord に送りました：" + n);
      }
    }
    /* 8.217「cat books [SKU]」：本のカテゴリの点検（読むだけ。英題と SKU の全部は社内の Discord にだけ）。 */
    /* 8.219 SKU のあとに ItemID を並べてもよい（cat books [SKU] [ItemID …]）。 */
    const cbm = /^\s*cat\s+books(?:\s+(D-[A-Za-z0-9-]{6,60}))?((?:\s+\d{9,13}){0,10})\s*$/i.exec(String(process.env.CAT_FIND || ""));
    if (cbm) {
      const a = q(BOOK_CAT_SQL), b = q(BOOK_MAP_SQL), c = q(BOOK_DIRECT_SQL), d = q(BOOK_STORE_SQL);
      const rep = catBooksReport(a.ok ? (a.rows || []) : [], b.ok && (b.rows || []).length ? b.rows[0].v : "{}",
        c.ok ? (c.rows || []) : [], d.ok ? (d.rows || []) : [], cbm[1] || "");
      console.log("\n--- 8.217 本のカテゴリの点検（cat books）---");
      if (!a.ok || !c.ok || !d.ok) console.log("  読めなかった表があります：" + [a.ok ? "" : "ebay_cat", c.ok ? "" : "direct_list", d.ok ? "" : "store_cat"].filter(Boolean).join("・"));
      for (const line of rep.lines) console.log(clean(line, 300));
      console.log("  社内用の Discord に送りました：" + discordSend(rep.discord));
      const ids = bookIdsOf(cbm[2] || "");
      if (ids.length) {
        const sq = bookItemsSql(ids), e = q(sq.direct), f = q(sq.store);
        if (!e.ok || !f.ok) console.log("  読めなかった表があります：" + [e.ok ? "" : "direct_list", f.ok ? "" : "store_cat"].filter(Boolean).join("・"));
        const it = catBooksItems(a.ok ? (a.rows || []) : [], e.ok ? (e.rows || []) : [], f.ok ? (f.rows || []) : [], ids);
        for (const line of it.lines) console.log(clean(line, 300));
        console.log("  社内用の Discord に送りました：" + discordSend(it.discord));
      }
    }
    /* 8.221「item fix／item look」（出品中の1件の英題と Brand）の結果。ログは ItemID の下4桁・ブランド・項目名・字数だけ。英題は社内の Discord にだけ。 */
    const ifq = q("SELECT v FROM sync_state WHERE k='item.fix.last'");
    if (ifq.ok && (ifq.rows || []).length) {
      let v = null; try { v = JSON.parse(String(ifq.rows[0].v || "null")); } catch (e) { v = null; }
      if (v) {
        const it = itemFixReport(v);
        console.log("\n--- 8.221 出品の英題と Brand（item fix／item look）---");
        for (const line of it.lines) console.log(clean(line, 400));
        if (/^\s*item\s+(fix|look|show)\b/i.test(String(process.env.CAT_FIND || ""))) console.log("  英題つきを社内用の Discord に送りました：" + discordSend(it.discord));
      }
    }
    /* 8.220 の続き「mw zero」（数量0にするだけを今すぐ）の結果。 */
    const mzq = q("SELECT v FROM sync_state WHERE k='mw.zero.last'");
    if (mzq.ok && (mzq.rows || []).length) {
      let v = null; try { v = JSON.parse(String(mzq.rows[0].v || "null")); } catch (e) { v = null; }
      if (v) {
        const it = mwZeroReport(v);
        console.log("\n--- 8.220 数量0にするだけを今すぐ（mw zero）---");
        for (const line of it.lines) console.log(clean(line, 300));
        if (/^\s*mw\s+zero\b/i.test(String(process.env.CAT_FIND || ""))) console.log("  英題つきを社内用の Discord に送りました：" + discordSend(it.discord));
      }
    }
    /* 8.222「mw amz plan」の下見の結果（数量1に戻る品の一覧）。 */
    /* 8.222 の続き「mw amz apply」の進み具合（頼んだ回と show のときだけ）。 */
    if (/^\s*mw\s+amz\s+apply\b/i.test(String(process.env.CAT_FIND || ""))) {
      const ak = q("SELECT k, v FROM sync_state WHERE k IN ('mw.amz.apply.kick','mw.amz.apply.last')");
      const by = {}; for (const r of (ak.ok ? ak.rows : []) || []) { try { by[r.k] = JSON.parse(String(r.v || "null")); } catch (e) {} }
      console.log("\n--- 8.222 の続き Amazon 基準で数量1に戻す（mw amz apply）---");
      for (const line of mwAmzApplyReport(by["mw.amz.apply.kick"] || null, by["mw.amz.apply.last"] || null)) console.log("  " + clean(line, 300));
    }
    const apq = q("SELECT v FROM sync_state WHERE k='mw.amz.plan'");
    if (apq.ok && (apq.rows || []).length) {
      let v = null; try { v = JSON.parse(String(apq.rows[0].v || "null")); } catch (e) { v = null; }
      if (v) {
        const it = mwAmzPlanReport(v);
        console.log("\n--- 8.222 MW で買えない数量0の品を Amazon の新品で数量1にする下見（mw amz plan）---");
        for (const line of it.lines) console.log(clean(line, 300));
        if (/^\s*mw\s+amz\s+plan\b/i.test(String(process.env.CAT_FIND || ""))) console.log("  英題つきを社内用の Discord に送りました：" + discordSend(it.discord));
      }
    }
    /* 8.222「mw zero why [ItemID …]」：数量0の W- の出品の、いまの状態と0にした理由（読むだけ）。 */
    const zwm = /^\s*mw\s+zero\s+why\b(.*)$/i.exec(String(process.env.CAT_FIND || ""));
    if (zwm) {
      const ids = zeroIdList(zwm[1]), a0 = q(MW_ZERO_SQL), sq = zeroIdsSql(ids), b0 = sq ? q(sq) : { ok: true, rows: [] };
      console.log("\n--- 8.222 MW 無在庫の数量0（mw zero why）---");
      if (!a0.ok || !b0.ok) console.log("  読めなかった表があります：" + [a0.ok ? "" : ("数量0 " + maskNums(a0.err)), b0.ok ? "" : ("指定 " + maskNums(b0.err))].filter(Boolean).join("／"));
      const rep = mwZeroWhyReport(a0.ok ? (a0.rows || []) : [], ids, b0.ok ? (b0.rows || []) : [], Date.now());
      for (const line of rep.lines) console.log(clean(line, 400));
      console.log("  英題・値段つきを社内用の Discord に送りました：" + discordSend(rep.discord));
    }
    /* 8.223「compete dump <公開鍵>」「compete send <暗号文>」：よそのセラーとの突き合わせ（読むだけ）。
       ログには件数と暗号文だけ。英題・値段は暗号文の中か、社内の Discord にだけ。 */
    /* 8.228「compete why <下4桁> <公開鍵>」：1件の売値の決まり方を調べる材料（読むだけ・ログは件数だけ）。 */
    /* 8.233「card stale」：出ている会員カードで、Amazon の値段が古くて値動きなどの行が消えている枚数（読むだけ・件数だけ）。 */
    if (cardStaleArg(process.env.CAT_FIND)) {
      console.log("\n--- 8.233 会員カードの値動き・ライバル・赤字にならない売値・総合の札が消えている枚数（card stale）---");
      let days = 14;
      try {
        const sr = q("SELECT v FROM sync_state WHERE k='ui.settings'");
        const sv = JSON.parse(String(((sr.rows || [])[0] || {}).v || "{}"));
        const n0 = Number(((sv && sv.settings) || {}).gdOldDays);
        if (isFinite(n0) && n0 > 0) days = n0;
      } catch (e) { /* 既定の14日 */ }
      const sq = cardStaleSql(days);
      const r = {};
      for (const k of Object.keys(sq)) { const x = q(sq[k]); r[k] = x.ok ? (x.rows || []) : null; if (!x.ok) console.log("  読めませんでした：" + k + " " + maskNums(x.err)); }
      const m = (r.sum && r.sum[0]) || {};
      const nn = (v) => Number(v) || 0;
      console.log("  ⚙「データが古いとみなす日数」：" + days + "日（Amazon の値段の日時からこの日数を過ぎると、カードを組み立てるときに4つの行を出さない）");
      console.log("  出ているカード " + nn(m.n) + "枚（品 " + nn(m.jans) + "件・うち完売 " + nn(m.sold_out) + "枚）");
      console.log("  ★いま行が消えているカード " + nn(m.gone_now) + "枚（完売を除くと " + nn(m.gone_sale) + "枚）・うち値段の日時が無い " + nn(m.no_at) + "枚");
      console.log("  次に書き換えると消えるカード " + nn(m.gone_next) + "枚（いまの時点で " + days + "日を過ぎている品 " + nn(m.jans_old) + "件・うち ASIN が無い品 " + nn(m.jans_no_asin) + "件）");
      console.log("  あと3日以内に " + days + "日を過ぎるカード " + nn(m.soon3) + "枚");
      const lab = { a_1: "1日以内", b_3: "1〜3日", c_7: "3〜7日", z_none: "日時なし", e_30: days + "〜30日", f_60: "30〜60日", g_more: "60日より前" };
      lab["d_" + days] = "7〜" + days + "日";
      if (r.age) console.log("  値段の日時の古さ（いま）：" + r.age.map((x) => (lab[x.b] || x.b) + " 品" + nn(x.jans) + "件・" + nn(x.cards) + "枚").join("／"));
      const lr = { a_1: "1日以内", b_7: "1〜7日", c_30: "7〜30日", d_more: "30日より前" };
      if (r.rend) console.log("  カードを最後に組み立てた日：" + r.rend.map((x) => (lr[x.b] || x.b) + " " + nn(x.cards) + "枚").join("／"));
      if (r.plan) console.log("  プランごと：" + r.plan.map((x) => String(x.plan).replace(/[^a-z_]/g, "") + " " + nn(x.gone) + "／" + nn(x.n) + "枚").join("・"));
    }
    const cwa = competeWhyArg(process.env.CAT_FIND);
    if (cwa) {
      console.log("\n--- 8.228 売値の決まり方（compete why …" + cwa.tail + "）---");
      const sq = competeWhySql(cwa.tail);
      const got = {}, bad = [];
      for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
      if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
      let box = "";
      try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), cwa.arg); }
      catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
      console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
      if (box) for (const line of competeLines(box)) console.log(line);
    }
    /* 8.243 Listing API（GraphQL）の下調べ。
       「gql item 7683 <公開鍵>」… その出品の AddFixedPriceItem の控え（direct_list）と items の行を暗号化して出す（読むだけ）
       「gql look <公開鍵>」     … pj-sync が控えた ebay.gql.*（plan の中身・VALIDATE の結果）を暗号化して出す（読むだけ）
       ログには件数・種類・違反の番号だけ（英題・売値・ItemID は出さない）。 */
    const gqa = /^\s*gql\s+(item|look)\s+(?:(\d{4})\s+)?([A-Za-z0-9+\/=_-]{100,})\s*$/i.exec(String(process.env.CAT_FIND || ""));
    if (gqa) {
      const op = gqa[1].toLowerCase(), tail = String(gqa[2] || "");
      console.log("\n--- 8.243 Listing API の下調べ（gql " + op + (tail ? " " + tail : "") + "・読むだけ）---");
      const sq = op === "item" && /^\d{4}$/.test(tail)
        ? { direct: "SELECT id, state, sku, item_id, title, price, qty, item_xml, eps_json, made_at, added_at, at FROM direct_list WHERE item_id LIKE '%" + tail + "' ORDER BY at DESC LIMIT 3",
            items: "SELECT asin, cond, ebay_item_id, ebay_sku, ebay_qty, ebay_price, ebay_ship_profile, title FROM items WHERE ebay_item_id LIKE '%" + tail + "' LIMIT 3" }
        : op === "look" ? { state: "SELECT k, v, updated_at FROM sync_state WHERE k LIKE 'ebay.gql.%' OR k = 'catalog.preview' OR k = 'gspec.audit'" } : null;
      if (!sq) console.log("  形が違います（gql item 下4桁 <公開鍵>／gql look <公開鍵>）");
      else {
        const got = {}, bad = [];
        for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
        if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
        for (const r of (got.state || [])) {
          let v = null;
          try { v = JSON.parse(String(r.v || "")); } catch (e) { v = null; }
          if (!v) continue;
          if (r.k === "ebay.gql.check") console.log("  権限（" + String(v.src || "") + "）：" + Object.keys(v.groups || {}).map((g) => g + "=" + String(v.groups[g]).replace(/[^a-z_0-9]/g, "")).join(" ")
            + "・EBAY_USER_REFRESH_TOKEN=" + String(v.user || "-").replace(/[^a-z_0-9-]/g, "") + "・2つの鍵が同じ値=" + (v.same ? "はい" : "いいえ")
            + (v.catalog_read ? "・カタログを1件読む=" + String(v.catalog_read).replace(/[^a-z_0-9]/g, "") : ""));
          if (r.k === "ebay.gql.plan") console.log("  plan：hash " + String(v.hash || "").slice(0, 8) + "・足りないもの " + (v.need || []).length + "件・対応表 " + (v.map || []).length + "行・行き先の無い項目 " + (v.gaps || []).length + "件");
          if (r.k === "ebay.gql.validated" || r.k === "ebay.gql.last")
            console.log("  " + r.k + "：HTTP " + Number(v.http || 0) + "・" + String(v.type || "-").replace(/[^A-Za-z]/g, "") + "・違反 "
              + (v.violations || []).map((x) => String(x.code || "").replace(/[^A-Z0-9_]/g, "") + "(" + (x.path || []).join(",").replace(/[^A-Za-z0-9_.,\[\]]/g, "") + ")").join(" ")
              + "・警告 " + (v.warnings || []).map((x) => String(x.code || "").replace(/[^A-Z0-9_]/g, "")).join(" "));
          /* 8.243 の続き：カタログの下見（JAN は下4桁・項目の名前と数だけ。値・英題は暗号化の中）。 */
          if (r.k === "catalog.preview") {
            console.log("  カタログの下見（" + String(v.at || "").slice(0, 19) + "Z）：" + (v.rows || []).length + "件" + (v.ok ? "" : "・失敗 " + String(v.error || "").replace(/[^A-Za-z0-9_ ]/g, "").slice(0, 60)));
            for (const x of (v.rows || [])) {
              const nN = Object.keys((x.now || {}).vals || {}).length, nC = Object.keys((x.catalog || {}).vals || {}).length, c = (x.catalog || {}).cat;
              console.log("    JAN …" + String(x.jan || "").slice(-4) + "：いま " + nN + "項目・カタログあり " + nC + "項目・違う項目 " + ((x.diff || []).join(",").replace(/[^A-Za-z ,-]/g, "") || "なし")
                + (c ? "・カタログ " + Number(c.n || 0) + "件 JAN一致=" + (c.exact ? "はい" : "いいえ") : "・カタログで見つからない"));
            }
            for (const w of ["app", "user"]) {
              const L = (v.limits || {})[w]; if (!L) continue;
              console.log("    上限（" + (w === "app" ? "アプリ" : "ユーザー") + "）：" + (L.error ? "取れない " + String(L.error).replace(/[^a-z_0-9]/g, "") : "HTTP " + Number(L.http || 0) + "・"
                + ((L.rates || []).map((x) => String(x.res).replace(/[^A-Za-z0-9_.\/-]/g, "") + " " + Number(x.limit) + "回/" + Number(x.window) + "秒（残り " + Number(x.remaining) + "）").join("・") || "項目なし")));
            }
          }
          if (r.k === "gspec.audit") console.log("  ゲームの Item specifics の見回り（" + String(v.at || "").slice(0, 19) + "Z）：出品中のゲーム " + Number(v.games || 0) + "件・引っかかった " + Number(v.flagged || 0) + "件・見本 " + Number((v.sample || {}).n || 0) + "件" + (v.ok ? "" : "・失敗"));
          if (r.k === "ebay.gql.read") console.log("  read：HTTP " + Number(v.http || 0) + "・読めた " + (v.found ? "はい" : "いいえ") + (v.same ? "・GetItem と違う項目 " + Object.keys(v.same).filter((x) => !v.same[x]).join(",") : ""));
        }
        /* 12/20 カジの依頼：入れ替えの後、eBay を呼ぶ回が新しい鍵で止まらずに動いたか（3時間・種類ごとの回数とエラーの数だけ）。 */
        if (op === "look") {
          const since = new Date(Date.now() - 3 * 3600000).toISOString();
          const jr = q("SELECT kind, started_at, errors, note FROM sync_runs WHERE started_at >= '" + since + "' ORDER BY id DESC LIMIT 500");
          if (!jr.ok) console.log("  実行の記録を読めませんでした：" + maskNums(jr.err));
          else {
            const by = {};
            for (const r of (jr.rows || [])) {
              const k = String(r.kind || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 30);
              const b = by[k] || (by[k] = { n: 0, err: 0, tok: 0, alt: 0, last: "" });
              const note = String(r.note || "");
              b.n++; b.err += Number(r.errors) || 0;
              if (/ebay_token|失効/.test(note)) b.tok++;
              if (/EBAY_GQL_REFRESH_TOKEN で取った/.test(note)) b.alt++;
              if (!b.last || String(r.started_at) > b.last) b.last = String(r.started_at).slice(0, 19);
            }
            const ks = Object.keys(by).sort();
            const tokAll = ks.reduce((a, k) => a + by[k].tok, 0), altAll = ks.reduce((a, k) => a + by[k].alt, 0);
            console.log("  実行の記録（3時間・" + (jr.rows || []).length + "回）：eBay のトークンのエラー " + tokAll + "回・EBAY_GQL_REFRESH_TOKEN で取り直した回 " + altAll + "回");
            for (const k of ks) console.log("    " + k + "：" + by[k].n + "回・エラー " + by[k].err + (by[k].tok ? "・トークンのエラー " + by[k].tok : "") + "・最後 " + by[k].last + "Z");
          }
          /* 12/20 GetSellerList が Item specifics を返さなくなった疑い：原産国の控え（ship_cat）を、読んだ日ごとに件数だけ。 */
          const oc = q("SELECT substr(at,1,10) AS d, COUNT(*) AS n, SUM(CASE WHEN COALESCE(origin,'')<>'' THEN 1 ELSE 0 END) AS has, SUM(CASE WHEN COALESCE(platform,'')<>'' THEN 1 ELSE 0 END) AS plat FROM ship_cat GROUP BY substr(at,1,10) ORDER BY d DESC LIMIT 10");
          if (!oc.ok) console.log("  原産国の控えを読めませんでした：" + maskNums(oc.err));
          else for (const r of (oc.rows || [])) console.log("  原産国の控え " + String(r.d || "").replace(/[^0-9-]/g, "") + "：" + Number(r.n || 0) + "件・原産国あり " + Number(r.has || 0) + "・Platform あり " + Number(r.plat || 0));
          const sa = q("SELECT k, updated_at FROM sync_state WHERE k IN ('duty.scan.at','store.last','duty.look.last')");
          if (sa.ok) for (const r of (sa.rows || [])) console.log("  " + String(r.k).replace(/[^a-z.]/g, "") + " の更新 " + String(r.updated_at || "").slice(0, 19));
        }
        let box = "";
        try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), gqa[3]); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      }
    }
    /* 12/25（カジの依頼）「ttbx look <公開鍵>」（読むだけ）：トレカの未開封 BOX（MW の機種 TTBX）の候補の材料。
       画面の /mw/list と同じ形の行（MW・相場・Amazon・写真の数）と ⚙・為替を暗号化して出す。値付けと判定は手元で画面の関数（shared/ttbx.js）で行う。
       ログには件数だけ（商品名・JAN・卸値・値段は暗号文の中だけ）。 */
    const tta = /^\s*(ttbx|amcd)\s+look\s+([A-Za-z0-9+\/=_-]{100,})\s*$/i.exec(String(process.env.CAT_FIND || ""));
    if (tta) {
      /* 8.253「amcd look <公開鍵>」… amiibo と CD-GM の行を同じ形で出す。 */
      const am = tta[1].toLowerCase() === "amcd", KN = am ? "amiibo・CD-GM" : "TTBX", KQ = am ? "('amiibo','CD-GM')" : "('TTBX')";
      console.log("\n--- " + KN + " の候補の材料（" + tta[1].toLowerCase() + " look・読むだけ）---");
      const sq = {
        rows: "SELECT s.jan AS jan, s.sha AS sha, s.idx AS idx, s.kishu AS kishu, s.name AS name, s.list_price AS list_price, s.release AS release,"
          + " s.rel_ymd AS rel_ymd, s.cond AS cond, s.wholesale AS wholesale, s.stock AS stock, s.note AS note, s.ship_text AS ship_text, s.ship_days AS ship_days, s.seen_at AS seen_at,"
          + " m.n AS mkt_n, m.n_new AS mkt_n_new, m.low AS mkt_low, m.low_any AS mkt_low_any, m.low_ship AS mkt_ship, m.cur AS mkt_cur, m.item_url AS mkt_url,"
          + " m.no_ship AS mkt_no_ship, m.err AS mkt_err, m.checked_at AS mkt_at, m.title AS mkt_title,"
          + " a.asin AS asin, a.low AS amz_low, a.price_at AS amz_at, a.new_n AS amz_new_n, a.size_g AS amz_g, a.size_src AS amz_g_src, a.name AS amz_name, a.price AS amz_price,"
          + " (SELECT ms.asin FROM mw_same ms WHERE ms.jan = s.jan) AS same_asin,"
          + " (SELECT COUNT(*) FROM mw_img g WHERE g.jan = s.jan AND g.ok = 1) AS pics_ok"
          + " FROM mw_stock s LEFT JOIN mw_market m ON m.jan = s.jan LEFT JOIN mw_amz a ON a.jan = s.jan"
          + " WHERE s.gone_at IS NULL AND s.pick = 1 AND s.kishu IN " + KQ + " ORDER BY s.jan LIMIT 2000",
        live: "SELECT ebay_sku AS sku, ebay_item_id AS item_id, ebay_qty AS qty FROM items WHERE ebay_sku LIKE 'W-%' AND COALESCE(ebay_item_id,'')<>''"
          + " AND substr(ebay_sku,3,13) IN (SELECT jan FROM mw_stock WHERE kishu IN " + KQ + ")",
        set: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ui.settings','fx.usdjpy')",
        runs: "SELECT at, asked, done, hit, none, failed, left_n, note FROM mw_mkt_runs ORDER BY id DESC LIMIT 20",
        list: "SELECT v FROM sync_state WHERE k='amcd.mkt.list'",
        cats: "SELECT * FROM ebay_cat WHERE code IN ('182180','176984')",
        img: "SELECT g.* FROM mw_img g JOIN mw_stock s ON s.jan=g.jan WHERE s.pick=1 AND s.kishu IN " + KQ + " ORDER BY g.jan, g.pos LIMIT 400",
        png: "SELECT * FROM mw_pic_ng WHERE jan IN (SELECT jan FROM mw_stock WHERE kishu IN " + KQ + ")",
      };
      const got = {}, bad = [];
      for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
      if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
      const rows = got.rows, wk = Date.now() - 7 * 86400000;
      const s2 = rows.filter((r) => Number(r.stock) >= 2);
      const has = s2.filter((r) => r.mkt_at && !r.mkt_err && Number(r.mkt_n) > 0);
      console.log("  " + KN + " " + rows.length + "行（在庫2点以上 " + s2.length + "行）・相場あり " + has.length + "行（7日以内 " + has.filter((r) => Date.parse(r.mkt_at) >= wk).length + "行）"
        + "・要確認 " + s2.filter((r) => /^ttbx_chk:/.test(String(r.mkt_err || ""))).length + "行・未調査 " + s2.filter((r) => !r.mkt_at).length + "行・出品中の W- " + got.live.length + "件");
      let box = "";
      try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), tta[2]); }
      catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
      if (box) { console.log("  材料を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）"); for (const line of competeLines(box)) console.log(line); }
    }
    /* 12/24（カジの依頼）Japan の 0% をゲームソフトだけにした直しで売値が変わる W- の一覧。
       「jpfix look <公開鍵>」… dry_run でなければ一覧を作る印を置く（15分ごとの回が作る・eBay には書かない）。前の一覧があれば暗号化して出す（ログには件数だけ）。
       「jpfix ok」… カジの OK のあと。dry_run でなければ duty.jpfix.ok を置く（段取り D がこの品も新しい式で判断する＝売値を上げる・数量0がありうる）。 */
    const jfa = /^\s*jpfix\s+(look|ok|dump)(?:\s+([A-Za-z0-9+\/=_-]{100,}))?\s*$/i.exec(String(process.env.CAT_FIND || ""));
    /* 「jpfix dump <公開鍵>」（読むだけ）：pj-sync をまだ出していないときに、同じ一覧を手元で作るための控え
       （W- の出品・ship_cat・MW・相場・Amazon・手で直した出品・⚙）。ログには件数だけ・中身は暗号文の中だけ。 */
    if (jfa && jfa[1].toLowerCase() === "dump" && jfa[2]) {
      console.log("\n--- 12/24 Japan でゲームソフトでない W- の一覧を手元で作る控え（jpfix dump・読むだけ）---");
      const W_ = "(SELECT ebay_sku FROM items WHERE scope='ebay' AND COALESCE(ebay_item_id,'')<>'' AND ebay_sku LIKE 'W-%')";
      const hasJ = (t) => "EXISTS (SELECT 1 FROM items i WHERE i.scope='ebay' AND COALESCE(i.ebay_item_id,'')<>'' AND i.ebay_sku LIKE 'W-' || " + t + ".jan || '%')";
      const sq = {
        items: "SELECT * FROM items WHERE ebay_sku IN " + W_ + " AND scope='ebay' AND COALESCE(ebay_item_id,'')<>''",
        ship_cat: "SELECT * FROM ship_cat WHERE item_id IN (SELECT ebay_item_id FROM items WHERE ebay_sku LIKE 'W-%' AND COALESCE(ebay_item_id,'')<>'')",
        mw_stock: "SELECT * FROM mw_stock m WHERE " + hasJ("m"),
        mw_market: "SELECT * FROM mw_market m WHERE " + hasJ("m"),
        mw_amz: "SELECT * FROM mw_amz m WHERE " + hasJ("m"),
        mw_amz_now: "SELECT * FROM mw_amz_now m WHERE " + hasJ("m"),
        mw_same: "SELECT * FROM mw_same m WHERE " + hasJ("m"),
        skus: "SELECT * FROM skus WHERE asin IN (SELECT asin FROM items WHERE ebay_sku LIKE 'W-%')",
        auto_hold: "SELECT * FROM auto_hold",
        sync_state: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ui.settings','settings','fx.usdjpy','duty.jpfix.ok','mw.prio')",
      };
      const got = {}, bad = [];
      for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
      if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
      let box = "";
      try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), jfa[2]); }
      catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
      console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
      if (box) for (const line of competeLines(box)) console.log(line);
    }
    if (jfa && jfa[1].toLowerCase() !== "dump") {
      console.log("\n--- 12/24 Japan でゲームソフトでない W- の売値の直し（jpfix " + jfa[1].toLowerCase() + "）---");
      const exec = (sql, json) => spawnSync(process.execPath, [how.path, "d1", "execute", db, local ? "--local" : "--remote"].concat(json ? ["--json"] : []).concat(["--command", sql]), { encoding: "utf8", windowsHide: true });
      const q = exec("SELECT k, v, updated_at FROM sync_state WHERE k IN ('duty.jpfix.kick','duty.jpfix.last','duty.jpfix.ok')", true);
      let rows = [];
      try { rows = (JSON.parse(q.stdout)[0] || {}).results || []; } catch (e) { rows = []; }
      const by = {};
      for (const r of rows) by[r.k] = r;
      console.log("  カジの OK：" + (by["duty.jpfix.ok"] ? ("あり（" + by["duty.jpfix.ok"].updated_at + "）") : "まだ（段取り D はこの品を今までの計算のまま）"));
      if (by["duty.jpfix.kick"]) console.log("  一覧を作る印が残っています（" + by["duty.jpfix.kick"].updated_at + "）");
      let L = null;
      try { L = by["duty.jpfix.last"] ? JSON.parse(by["duty.jpfix.last"].v || "null") : null; } catch (e) { L = null; }
      if (L && L.err) console.log("  前の一覧：作れませんでした（" + maskNums(L.err) + "）");
      else if (L) {
        const ups = (L.rows || []).filter((x) => x.fix && (x.fix.act === "up" || x.fix.act === "restock")).length;
        const zs = (L.rows || []).filter((x) => x.fix && x.fix.act === "zero").length;
        console.log("  前の一覧：" + L.at + "・W- " + L.n + "件のうち Japan " + L.jp + "件（ゲームソフト " + L.game + "件・関税の高い種類 " + L.rule + "件）・直しの対象 " + (L.rows || []).length + "件（売値を上げる " + ups + "件・数量0 " + zs + "件）");
      }
      if (jfa[1].toLowerCase() === "look") {
        if (L && jfa[2]) {
          let box = "";
          try { box = competeSeal(L, jfa[2]); } catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
          if (box) { console.log("  一覧を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）"); for (const line of competeLines(box)) console.log(line); }
        }
        if (process.env.CAT_KICK === "false") console.log("  一覧を作る印：dry_run なので置きませんでした");
        else {
          const r = exec("INSERT INTO sync_state (k,v,updated_at) VALUES ('duty.jpfix.kick','1','" + new Date().toISOString() + "') ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at");
          console.log(r.status === 0 ? "  一覧を作る印を置きました（15分ごとの回が作ります・eBay には書きません）" : ("  印を置けませんでした（終了コード " + r.status + "）"));
        }
      } else if (process.env.CAT_KICK === "false") console.log("  OK の印：dry_run なので置きませんでした");
      else {
        const r = exec("INSERT INTO sync_state (k,v,updated_at) VALUES ('duty.jpfix.ok','1','" + new Date().toISOString() + "') ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at");
        console.log(r.status === 0 ? "  OK の印を置きました（次の段取り D から、この品も新しい式で判断します）" : ("  印を置けませんでした（終了コード " + r.status + "）"));
      }
    }
    /* 8.256（カジの依頼・12/31）「so look」：FBA で売り切れて数量0の出品を、MW と Amazon の安いほうで数量1にできるかの一覧。
       dry_run でなければ印を置く（15分ごとの回が作る・eBay には書かない）。前の結果は件数だけ出す（商品名・売値・ItemID の一覧は社内の Discord）。 */
    if (/^\s*so\s+look\s*$/i.test(String(process.env.CAT_FIND || ""))) {
      console.log("\n--- 8.256 FBA で売り切れて数量0の出品（so look）---");
      const exec = (sql, json) => spawnSync(process.execPath, [how.path, "d1", "execute", db, local ? "--local" : "--remote"].concat(json ? ["--json"] : []).concat(["--command", sql]), { encoding: "utf8", windowsHide: true });
      const q = exec("SELECT k, v, updated_at FROM sync_state WHERE k IN ('so.kick','so.last')", true);
      let rows = [];
      try { rows = (JSON.parse(q.stdout)[0] || {}).results || []; } catch (e) { rows = []; }
      const by = {};
      for (const r of rows) by[r.k] = r;
      let L = null;
      try { L = by["so.last"] ? JSON.parse(by["so.last"].v || "null") : null; } catch (e) { L = null; }
      for (const line of soLookLines(L)) console.log(line);
      if (by["so.kick"]) console.log("  一覧を作る印が残っています（" + by["so.kick"].updated_at + "）");
      if (process.env.CAT_KICK === "false") console.log("  一覧を作る印：dry_run なので置きませんでした");
      else {
        const r = exec("INSERT INTO sync_state (k,v,updated_at) VALUES ('so.kick','1','" + new Date().toISOString() + "') ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at");
        console.log(r.status === 0 ? "  一覧を作る印を置きました（15分ごとの回が作ります・eBay には書きません）" : ("  印を置けませんでした（終了コード " + r.status + "）"));
      }
    }
    /* 8.249「sold test」：売れた知らせの専用チャンネルに試しの1通（dry_run でなければ印を置く）と、前の試しの結果。
       宛先（URL）は出さない（D1 にも無い）。 */
    if (/^\s*sold\s+test\s*$/i.test(String(process.env.CAT_FIND || ""))) {
      console.log("\n--- 8.249 売れた知らせの専用チャンネル（sold test）---");
      const q = spawnSync(process.execPath, [how.path, "d1", "execute", db, local ? "--local" : "--remote", "--json", "--command",
        "SELECT k, v, updated_at FROM sync_state WHERE k IN ('sold.test.kick','sold.test.last')"], { encoding: "utf8", windowsHide: true });
      let rows = [];
      try { rows = (JSON.parse(q.stdout)[0] || {}).results || []; } catch (e) { rows = []; }
      for (const r of rows) {
        if (r.k === "sold.test.kick") console.log("  印が残っています（" + r.updated_at + "・15分ごとの回がまだ拾っていません）");
        else {
          let o = {};
          try { o = JSON.parse(r.v || "{}"); } catch (e) { o = {}; }
          console.log("  前の試し：" + (o.at || r.updated_at) + "・宛先 " + (o.has ? "あり" : "なし") + "・" + (o.sent ? ("届けました（Discord の返事 " + (o.status || "?") + "・送った時刻 " + (o.sent_at || "?") + "）") : ("送れませんでした" + (o.why ? "（" + String(o.why).replace(/https?:\/\/\S+/g, "（URL）") + "）" : ""))));
        }
      }
      if (!rows.length) console.log("  まだ試していません");
      if (process.env.CAT_KICK === "false") console.log("  印：dry_run なので置きませんでした");
      else {
        const r = spawnSync(process.execPath, [how.path, "d1", "execute", db, local ? "--local" : "--remote", "--command",
          "INSERT INTO sync_state (k,v,updated_at) VALUES ('sold.test.kick','1','" + new Date().toISOString() + "') ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at"],
          { encoding: "utf8", windowsHide: true });
        console.log(r.status === 0 ? "  試しの1通の印を置きました（15分ごとの回が送ります）" : ("  印を置けませんでした（終了コード " + r.status + "）"));
      }
    }
    /* 12/23 カジの依頼「keys look <公開鍵>」（読むだけ）：
       ・Brand が Keys Factory（キーズファクトリー）の出品（ship_cat の Brand・原産国と items の ItemID・SKU・売値・数量・配送ポリシー）
       ・写真なしの記録（mw_pic_ng）と、12/22 15:00Z（12/23 0:00 JST）からの写真の取り込み（mw_img・mw-img の実行の記録）
       ログには件数だけ（JAN・ItemID・売値・英題は暗号文の中だけ）。 */
    const kla = /^\s*keys\s+look\s+([A-Za-z0-9+\/=_-]{100,})\s*$/i.exec(String(process.env.CAT_FIND || ""));
    if (kla) {
      console.log("\n--- 12/23 キーズファクトリーの出品と、写真なしの記録（keys look・読むだけ）---");
      const since = "2026-12-22T15:00:00";
      const sq = {
        kf: "SELECT i.ebay_item_id AS item_id, s.brand, s.sku AS sc_sku, s.scan, c.origin, c.title AS sc_title, c.at AS sc_at, i.ebay_sku, i.ebay_qty, i.ebay_price, i.ebay_ship_profile, i.title, i.asin"
          + " FROM items i LEFT JOIN store_cat s ON s.item_id = i.ebay_item_id LEFT JOIN ship_cat c ON c.item_id = i.ebay_item_id"
          + " WHERE COALESCE(i.ebay_item_id,'') <> '' AND (lower(COALESCE(s.brand,'')) LIKE '%keys%factory%' OR COALESCE(s.brand,'') LIKE '%キーズ%'"
          + " OR lower(COALESCE(c.title,'')) LIKE '%keys factory%' OR lower(COALESCE(i.title,'')) LIKE '%keys factory%' OR COALESCE(i.title,'') LIKE '%キーズファクトリー%') LIMIT 2000",
        picng: "SELECT jan, why, long_px, n, at, created_at FROM mw_pic_ng ORDER BY at DESC LIMIT 2000",
        img: "SELECT jan, pos, ok, long_px, at FROM mw_img WHERE at >= '" + since + "' ORDER BY at LIMIT 5000",
        runs: "SELECT kind, started_at, note FROM sync_runs WHERE started_at >= '" + since + "' AND kind IN ('mw-img','mw-img-del') ORDER BY id LIMIT 2000",
        /* 出品の様子（GetItem・読むだけ）の結果。Brand・原産国も入る（12/23）。 */
        look: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('item.look.kick','item.look.last')",
      };
      const got = {}, bad = [];
      for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
      if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
      const live = got.kf.filter((r) => Number(r.ebay_qty) > 0);
      const jp = got.kf.filter((r) => /japan/i.test(String(r.origin || "")));
      console.log("  Keys Factory の出品の控え " + got.kf.length + "件（数量1以上 " + live.length + "件）・原産国 Japan " + jp.length + "件（数量1以上 " + jp.filter((r) => Number(r.ebay_qty) > 0).length + "件）");
      /* dry_run でなければ、Keys Factory の出品（ItemID）を「出品の様子を見る」（GetItem・読むだけ）に置く。15分ごとの回が1回だけ読む。 */
      const kids = [...new Set(got.kf.map((r) => String(r.item_id || "")).filter((x) => /^\d{9,15}$/.test(x)))].slice(0, 40);
      if (process.env.CAT_KICK === "false") console.log("  出品の様子を見る印：dry_run なので置きませんでした（" + kids.length + "件）");
      else if (kids.length) {
        const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
          local ? "--local" : "--remote", "--command", itemLookKickSql(kids, new Date().toISOString())], { encoding: "utf8", windowsHide: true });
        console.log(r.status === 0 ? ("  出品の様子を見る印を " + kids.length + "件置きました（GetItem・読むだけ。15分ごとの回が拾います）") : ("  印を置けませんでした（終了コード " + r.status + "）"));
      }
      const pn = got.picng.filter((r) => String(r.at || "") >= since);
      console.log("  写真なしの記録 " + got.picng.length + "件（うち 12/23 0:00 JST 以降 " + pn.length + "件）・12/23 0:00 JST 以降の写真の取り込み " + new Set(got.img.map((r) => r.jan)).size + "JAN・mw-img の実行 " + got.runs.length + "回");
      let box = "";
      try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), kla[1]); }
      catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
      console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
      if (box) for (const line of competeLines(box)) console.log(line);
    }
    const cpa = competeArg(process.env.CAT_FIND);
    if (cpa) {
      console.log("\n--- 8.223 よそのセラーとの突き合わせ（compete " + cpa.op + "）---");
      const key = competeKey(process.env.CLOUDFLARE_API_TOKEN || "");
      if (!key) console.log("  鍵を作れませんでした（秘密の値が無い）");
      else if (cpa.op === "dump") {
        const it = q(COMPETE_ITEMS_SQL), mw = q(COMPETE_MW_SQL), az = q(COMPETE_AMZ_SQL), st = q(COMPETE_SET_SQL);
        const bad = [["出品", it], ["MW", mw], ["Amazon", az], ["設定", st]].filter((x) => !x[1].ok);
        if (bad.length) console.log("  読めなかった表があります：" + bad.map((x) => x[0] + " " + maskNums(x[1].err)).join("／"));
        let box = "";
        try {
          box = competeSeal({ at: new Date().toISOString(), key: key.toString("base64"),
            items: it.rows || [], mw: mw.rows || [], amz: az.rows || [], set: st.rows || [] }, cpa.arg);
        } catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  出品 " + (it.rows || []).length + "行・MW " + (mw.rows || []).length + "行・Amazon " + (az.rows || []).length + "行を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "runs") {
        /* 8.257「compete runs <公開鍵>」：15分ごとの回がどこまで進んだかを見る（読むだけ・暗号化）。 */
        const sq = competeRunsSql(Date.now()), got = {};
        for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) console.log("  読めませんでした：" + k + " " + maskNums(r.err)); }
        let box = "";
        try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), cpa.arg); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  実行の記録 " + got.runs.length + "行を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "sales") {
        /* 8.230「compete sales <公開鍵>」：MW で仕入れた品の販売の記録（読むだけ）。 */
        const sq = competeSalesSql();
        const got = {}, bad = [];
        for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
        if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
        let box = "";
        try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), cpa.arg); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "lp") {
        /* 8.231「compete lp <公開鍵>」：LP の販売結果の材料（読むだけ）。画像の中身も暗号文の中にだけ入れる。 */
        const sq = competeLpSql();
        const got = {}, bad = [];
        for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
        if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
        let ok = 0, ng = 0;
        for (const r of got.img) {
          if (!lpImgUrlOk(r.url)) { ng++; continue; }
          try {
            const resp = await fetch(r.url, { redirect: "error" });
            const buf = Buffer.from(await resp.arrayBuffer());
            if (resp.ok && buf.length > 0 && buf.length <= 5 * 1024 * 1024) { r.b64 = buf.toString("base64"); ok++; } else ng++;
          } catch (e) { ng++; }
        }
        let box = "";
        try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), cpa.arg); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "・画像 取れた " + ok + "枚／取れない " + ng + "枚を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "mwcost") {
        /* 8.235「compete mwcost <公開鍵>」：出品中の W- の仕入値の見直しの材料（読むだけ）。為替は pj-sync の控え（KV）。 */
        const sq = competeMwCostSql();
        const got = {}, bad = [];
        for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
        if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
        let fx = 0;
        try {
          const k = spawnSync(process.execPath, [how.path, "kv", "key", "get", "fx.usdjpy", "--binding", "SYNC_CACHE", local ? "--local" : "--remote"],
            { encoding: "utf8", windowsHide: true, cwd: here });
          const t2 = String(k.stdout || ""); const i2 = t2.indexOf("{");
          if (k.status === 0 && i2 >= 0) { const o2 = JSON.parse(t2.slice(i2)); if (Number(o2.rate) > 50) fx = Number(o2.rate); }
        } catch (e) { fx = 0; }
        let box = "";
        try { box = competeSeal(Object.assign({ at: new Date().toISOString(), fx: fx }, got), cpa.arg); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "・為替 " + (fx ? "控えあり" : "控えなし") + " を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "apply") {
        /* 8.222 の続き「compete apply <公開鍵>」：適用の失敗・残り・手で直した出品の材料（直近2日の記録・読むだけ）。 */
        const sq = competeApplySql(new Date(Date.now() - 2 * 86400000).toISOString());
        const got = {}, bad = [];
        for (const k of Object.keys(sq)) { const r = q(sq[k]); got[k] = r.ok ? (r.rows || []) : []; if (!r.ok) bad.push(k + " " + maskNums(r.err)); }
        if (bad.length) console.log("  読めなかった表があります：" + bad.join("／"));
        let box = "";
        try { box = competeSeal(Object.assign({ at: new Date().toISOString() }, got), cpa.arg); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  " + Object.keys(got).map((k) => k + " " + got[k].length + "行").join("・") + "を暗号化しました（中身は渡された公開鍵の持ち主だけが読めます）");
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "fin") {
        /* 8.230「compete fin <暗号文>」：売上明細を読む Amazon の注文を D1 に置くだけ（注文番号はログに出さない）。 */
        let o = null;
        try { o = competeOpen(cpa.arg, key); } catch (e) { o = null; }
        if (!o) console.log("  開けませんでした（鍵がちがうか、暗号文が途中で切れています）");
        else {
          const v = competeFinOf(o, new Date().toISOString());
          if (!v.ids.length) console.log("  注文番号がありません（形を確かめてください）");
          else if (process.env.CAT_KICK === "false") console.log("  売上明細を読む注文 " + v.ids.length + "件（dry_run なので置きませんでした）");
          else {
            const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
              local ? "--local" : "--remote", "--command", competeFinSql(v)], { encoding: "utf8", windowsHide: true });
            console.log(r.status === 0 ? ("  売上明細を読む注文 " + v.ids.length + "件を置きました。pj-sync の15分ごとの回が " + 6 + "件ずつ読みます。")
              : ("  置けませんでした（終了コード " + r.status + "）"));
          }
        }
      } else if (cpa.op === "title") {
        /* 12/27「compete title <暗号文>」：英題と見出しを直す予定を D1 に置くだけ（英題はログに出さない・件数だけ）。 */
        let o = null;
        try { o = competeOpen(cpa.arg, key); } catch (e) { o = null; }
        if (!o) console.log("  開けませんでした（鍵がちがうか、暗号文が途中で切れています）");
        else {
          const v = competeTitleOf(o, new Date().toISOString());
          if (v.bad.length) console.log("  形が合わないので外した行 " + v.bad.length + "件（ItemID 下4桁 " + v.bad.join("・") + "）");
          if (!v.rows.length) console.log("  直す行がありません");
          else if (process.env.CAT_KICK === "false") console.log("  " + v.mode + " " + v.rows.length + "件（dry_run なので置きませんでした）");
          else {
            const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
              local ? "--local" : "--remote", "--command", competeTitleSql(v)], { encoding: "utf8", windowsHide: true });
            console.log(r.status === 0 ? ("  " + v.mode + " " + v.rows.length + "件（ItemID 下4桁 " + v.rows.map((x) => x.id.slice(-4)).join("・") + "）を置きました。pj-sync の15分ごとの回が読み直して進めます。")
              : ("  置けませんでした（終了コード " + r.status + "）"));
          }
        }
      } else if (cpa.op === "amcdset") {
        /* 12/28「compete amcdset <暗号文>」：⚙の CD の Artist と amiibo・CD で出す品（ログは件数だけ）。 */
        let o = null;
        try { o = competeOpen(cpa.arg, key); } catch (e) { o = null; }
        const g = o ? q("SELECT v FROM sync_state WHERE k='ui.settings'") : null;
        const v = !o ? { err: "開けませんでした（鍵がちがうか、暗号文が途中で切れています）" } : !g.ok ? { err: "⚙を読めませんでした" }
          : competeAmcdSet(o, ((g.rows || [])[0] || {}).v, new Date().toISOString());
        if (v.err) console.log("  " + v.err);
        else if (process.env.CAT_KICK === "false") console.log("  Artist " + v.na + "件・出す品 " + v.np + "件（dry_run なので書きませんでした）");
        else {
          const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
            local ? "--local" : "--remote", "--command", v.sql], { encoding: "utf8", windowsHide: true });
          const c = q("SELECT v FROM sync_state WHERE k='ui.settings'");
          let done = false;
          try { const st = JSON.parse(c.rows[0].v).settings; done = Object.keys(v.after).every((k) => st[k] === v.after[k]); } catch (e) { done = false; }
          console.log(r.status === 0 && done ? ("  Artist " + v.na + "件・出す品 " + v.np + "件を⚙に入れて、読み直して確かめました")
            : ("  書けませんでした（終了コード " + r.status + "・⚙が同時に変わったときはもう一度）"));
        }
      } else if (cpa.op === "titlelook") {
        /* 12/27「compete titlelook <公開鍵>」：英題の直しの結果（読むだけ・暗号化して出す）。 */
        const r = q(COMPETE_TITLE_SQL);
        let box = "";
        try { box = competeSeal({ at: new Date().toISOString(), rows: r.ok ? (r.rows || []) : [] }, cpa.arg); }
        catch (e) { console.log("  暗号化できませんでした（公開鍵の形を確かめてください）"); }
        console.log("  " + (r.ok ? ((r.rows || []).length + "行を暗号化しました") : ("読めませんでした：" + maskNums(r.err))));
        if (box) for (const line of competeLines(box)) console.log(line);
      } else if (cpa.op === "prio") {
        /* 8.225「compete prio <暗号文>」：作業 PC の無在庫出品で先に出す品（D1 の mw.prio に置くだけ・ログは件数だけ）。 */
        let o = null;
        try { o = competeOpen(cpa.arg, key); } catch (e) { o = null; }
        if (!o) console.log("  開けませんでした（鍵がちがうか、暗号文が途中で切れています）");
        else {
          const v = competePrioOf(o, new Date().toISOString());
          if (!v.rows.length) console.log("  先に出す品がありません（JAN と相手の売値の形を確かめてください）");
          else if (process.env.CAT_KICK === "false") console.log("  先に出す品 " + v.rows.length + "件（dry_run なので置きませんでした）");
          else {
            const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
              local ? "--local" : "--remote", "--command", competePrioSql(v)], { encoding: "utf8", windowsHide: true });
            console.log(r.status === 0 ? ("  先に出す品 " + v.rows.length + "件を置きました（" + v.until.slice(0, 10) + " まで）。画面の「候補一覧を取り込む」で先頭に並びます。")
              : ("  置けませんでした（終了コード " + r.status + "）"));
          }
        }
      } else {
        let o = null;
        try { o = competeOpen(cpa.arg, key); } catch (e) { o = null; }
        if (!o) console.log("  開けませんでした（鍵がちがうか、暗号文が途中で切れています）");
        else {
          const ms = competeMsgs(o);
          console.log("  社内用の Discord に送りました：" + discordSend(ms));
        }
      }
    }
    /* 8.221「brand check」：スマホで出品した品の Brand と日本語名の食い違い（読むだけ・直さない）。 */
    if (/^\s*brand\s+check\s*$/i.test(String(process.env.CAT_FIND || ""))) {
      const bc = q(BRAND_CHECK_SQL);
      console.log("\n--- 8.221 Brand の点検（brand check）---");
      if (!bc.ok) console.log("  読めませんでした：" + maskNums(bc.err));
      else {
        const rep = brandCheckReport(bc.rows || []);
        for (const line of rep.lines) console.log(clean(line, 300));
        console.log("  日本語名・SKU つきを社内用の Discord に送りました：" + discordSend(rep.discord));
      }
    }
    /* 8.220「mw ship99 [JAN …]」：MW 99営業日（無在庫に使わない印）の品の出荷日の種類（読むだけ）。 */
    const msm = /^\s*mw\s+ship99\b(.*)$/i.exec(String(process.env.CAT_FIND || ""));
    if (msm) {
      const jans = janList(msm[1]), a9 = q(SHIP99_SQL), sq = janSql(jans);
      const it = sq.items ? q(sq.items) : { ok: true, rows: [] }, mw = sq.mw ? q(sq.mw) : { ok: true, rows: [] };
      console.log("\n--- 8.220 MW 99営業日の品（mw ship99）---");
      if (!a9.ok || !it.ok || !mw.ok) console.log("  読めなかった表があります："
        + [a9.ok ? "" : ("99 の品 " + maskNums(a9.err)), it.ok ? "" : ("出品 " + maskNums(it.err)), mw.ok ? "" : ("MW の行 " + maskNums(mw.err))].filter(Boolean).join("／"));
      const rep = ship99Report(a9.ok ? (a9.rows || []) : [], jans, it.ok ? (it.rows || []) : [], mw.ok ? (mw.rows || []) : []);
      for (const line of rep.lines) console.log(clean(line, 400));
      console.log("  社内用の Discord に送りました：" + discordSend(rep.discord));
    }
    /* 8.212 の続き：pb back（数量を戻す）／pb why（数量0の理由）の結果（ItemID は下4桁だけ）。 */
    const pkq = q("SELECT k, v FROM sync_state WHERE k IN ('pb.kick.last.back','pb.kick.last.why')");
    if (pkq.ok && (pkq.rows || []).length) {
      console.log("\n--- 8.212 数量を戻す（pb back）／数量0の理由（pb why）---");
      for (const r of pkq.rows) {
        let v = {}; try { v = JSON.parse(String(r.v || "{}")) || {}; } catch (e) { v = {}; }
        for (const line of pbKickLines(v)) console.log(clean(line, 300));
      }
    }
    /* 8.204 #お試しリスト-10件 の書き換え（free look／free retext）。 */
    const frq = q(Q_FREE_RT);
    const fr0 = frq.ok ? (frq.rows || [])[0] : null;
    if (fr0) {
      console.log("\n--- 8.204 #お試しリスト-10件 の書き換え ---");
      for (const line of freeRtText(fr0.v)) console.log(line);
      const hook = process.env.DISCORD_WEBHOOK_URL || "";
      if (hook && /free/i.test(String(process.env.CAT_FIND || ""))) {
        let sent = 0; const msgs = freeRtDiscordMsgs(fr0.v);
        for (const body of msgs) {
          const r = spawnSync("curl", ["-sS", "-f", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", hook],
            { input: JSON.stringify({ content: body, allowed_mentions: { parse: [] } }), encoding: "utf8" });
          if (r.status === 0) sent++;
        }
        console.log("商品名つきの1枚目を社内用の Discord に送りました：" + sent + "/" + msgs.length + "通");
      }
    }
    const sql = catFindKickSql(process.env.CAT_FIND || at("--cat-find"), new Date().toISOString());
    if (sql && process.env.CAT_KICK !== "false") {
      const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
        local ? "--local" : "--remote", "--command", sql], { encoding: "utf8", windowsHide: true });
      console.log(r.status === 0 ? "\nカテゴリ候補を調べる印を置きました。pj-sync の15分ごとの回が調べます（次に cat_find を流すと出ます）。"
        : ("\n印を置けませんでした（終了コード " + r.status + "）"));
    }
  }
  if (args.includes("--mw-manual-add")) {
    const o = mwManualAddOf(process.env.MW_MANUAL_ADD || at("--mw-manual-add"));
    console.log("\n=== 8.176 手動追加（Actions から・卸値は在庫CSV の最後の値）===");
    if (!o) console.log("JAN（8桁か13桁）がありません。例：4571442048159 moq=5 stock=130");
    else {
      const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
        local ? "--local" : "--remote", "--command", mwManualKickSql(o, new Date().toISOString())],
        { encoding: "utf8", windowsHide: true });
      console.log(r.status === 0 ? ("JAN …" + o.jan.slice(-4) + " を手動追加する印を置きました（最低購入数 " + (o.moq || 1) + "・在庫 "
          + (o.stock === undefined ? "—" : o.stock) + "）。pj-sync の15分ごとの回が足して、ASIN を引き直します。")
        : ("印を置けませんでした（終了コード " + r.status + "）"));
      if (r.status !== 0) process.exit(1);
    }
  }
  if (args.includes("--fba-zero")) {
    /* 8.212 FBA に在庫があるのに eBay の数量0の出品（読むだけ・下4桁と処理・時刻だけ）。 */
    console.log("\n=== 8.212 FBA に在庫があるのに eBay の数量0（読むだけ・数量は変えない）===");
    const q = {}; let bad = "";
    for (const k of Object.keys(Q_FZ)) { const r = runJson(how, db, local, Q_FZ[k]); if (!r.ok) { bad = k + "：" + clean(r.err, 160); q[k] = []; } else q[k] = r.rows; }
    if (bad) console.log("読めなかった表があります：" + bad);
    /* 詳しく出す出品（ItemID の下4桁・カジの報告にあったもの）。 */
    const focus = String(process.env.FBA_ZERO_IDS || "0603 0604 6729 0030 8549 7688").split(/[\s,]+/).filter((x) => /^\d{4,15}$/.test(x));
    for (const line of fzLines(fzAll(q, Date.now()), focus)) console.log(line);
  }
  if (args.includes("--game-lang")) {
    console.log("\n=== 8.194 英題の言語（英語版なのに Japanese Ver. など・読むだけ・eBay は変えない）===");
    const r = runJson(how, db, local, Q_LANG);
    if (!r.ok) console.log("読めませんでした：" + clean(r.err, 200));
    else for (const line of langText(langSummary(r.rows))) console.log(line);
  }
  if (args.includes("--mw-pre")) {
    console.log("\n=== 8.203 いま eBay に出ている MW 無在庫の予約品（読むだけ・数量は変えない）===");
    const it = runJson(how, db, local, Q_PRE.items), mw = runJson(how, db, local, Q_PRE.mw);
    if (!it.ok || !mw.ok) console.log("読めませんでした：" + clean((it.ok ? mw : it).err, 200));
    else {
      let st = {};
      const sr = runJson(how, db, local, Q_PRE.settings);
      try { st = ((JSON.parse(((sr.rows || [])[0] || {}).v || "{}")) || {}).settings || {}; } catch (e) { st = {}; }
      const W = (await import("./worker.js")).__test;
      const o = preList(W, st, it.rows, mw.rows, Date.now());
      for (const line of preText(o)) console.log(line);
      const hook = process.env.DISCORD_WEBHOOK_URL || "";
      if (hook && (o.rows.length || o.zero.length)) {
        let sent = 0; const msgs = preDiscordMsgs(o);
        for (const body of msgs) {
          const r = spawnSync("curl", ["-sS", "-f", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", hook],
            { input: JSON.stringify({ content: body, allowed_mentions: { parse: [] } }), encoding: "utf8" });
          if (r.status === 0) sent++;
        }
        console.log("商品名つきの一覧を社内用の Discord に送りました：" + sent + "/" + msgs.length + "通");
      }
    }
  }
  if (args.includes("--mw-mkt")) {
    console.log("\n=== 8.194 MW 候補の相場の控え（未調査が減らない件・読むだけ）===");
    const old = new Date(Date.now() - 7 * 86400000).toISOString();
    const st = runJson(how, db, local, Q_MKT.state.replace("?1", "'" + old + "'"));
    if (!st.ok) console.log("読めませんでした：" + clean(st.err, 200));
    else {
      const c = {}; for (const x of st.rows || []) c[x.k + (x.pics ? "+写真" : "")] = Number(x.n) || 0;
      console.log("代表の行（生きている・新品・条件の絞り込み前）：一度も調べていない " + ((c.never || 0) + (c["never+写真"] || 0))
        + "（うち写真あり " + (c["never+写真"] || 0) + "）／7日より古い " + ((c.stale || 0) + (c["stale+写真"] || 0))
        + "（うち写真あり " + (c["stale+写真"] || 0) + "）／調べられなかった " + ((c.err || 0) + (c["err+写真"] || 0))
        + "／新しい " + ((c.fresh || 0) + (c["fresh+写真"] || 0)));
    }
    const er = runJson(how, db, local, Q_MKT.errs);
    if (er.ok) for (const x of er.rows || []) console.log("  調べられなかった理由 " + clean(x.err, 40) + "：" + x.n + "件");
    const dp = runJson(how, db, local, Q_MKT.dup);
    if (dp.ok) console.log("代表が2行ある JAN：" + (((dp.rows || [])[0] || {}).n || 0) + "件");
    const rn = runJson(how, db, local, Q_MKT.runs);
    if (rn.ok) for (const x of rn.rows || []) console.log("  " + clean(x.at, 19) + " 頼んだ " + x.asked + "・調べた " + x.done + "・相場あり " + x.hit
      + "・なし " + x.none + "・失敗 " + x.failed + "・残り " + x.left_n + "　" + clean(x.note, 60));
  }
  if (args.includes("--mw-zero")) {
    console.log("\n=== 8.192 MW 無在庫（W-）の数量0の出品（読むだけ・eBay は変えない）===");
    const big = (sql) => runJson(how, db, local, sql);
    const need = (k, sql) => { const r = big(sql); if (!r.ok) console.log("（" + k + " を読めませんでした：" + clean(r.err, 160) + "）"); return r.ok ? (r.rows || []) : []; };
    const q = {};
    q.items = need("items", Q_ZERO.items);
    q.mw = need("mw_stock", Q_ZERO.mw);
    q.market = need("mw_market", Q_ZERO.market);
    let az = big(Q_ZERO.amz); if (!az.ok) az = big(Q_ZERO.amzNoSame);
    q.amz = az.ok ? (az.rows || []) : [];
    q.orders = need("orders", Q_ZERO.orders);
    q.moves = need("mw_move", Q_ZERO.moves);
    const lg = big(Q_ZERO.log); q.log = lg.ok ? (lg.rows || []) : [];
    console.log("記録の表（mw_drop_log）：" + (lg.ok ? ("あり（" + q.log.length + "品）") : "まだ無い（migrate-0092 の前）"));
    const hd = big(Q_ZERO.hold);
    let st = {};
    try { st = ((JSON.parse(((need("settings", Q_ZERO.settings)[0]) || {}).v || "{}")) || {}).settings || {}; } catch (e) { st = {}; }
    /* 為替は pj-sync の控え（KV）。読めなければ⚙の値。 */
    let fx = 0, fxFrom = "⚙";
    try {
      const k = spawnSync(process.execPath, [how.path, "kv", "key", "get", "fx.usdjpy", "--binding", "SYNC_CACHE", local ? "--local" : "--remote"],
        { encoding: "utf8", windowsHide: true, cwd: here });
      const t = String(k.stdout || ""); const i = t.indexOf("{");
      if (k.status === 0 && i >= 0) { const o = JSON.parse(t.slice(i)); if (Number(o.rate) > 50) { fx = Number(o.rate); fxFrom = "pj-sync の控え"; } }
    } catch (e) { fx = 0; }
    const W = (await import("./worker.js")).__test;
    const S = W.pricingS(st, fx || undefined);
    console.log("為替 " + (fx || S.fx) + " 円（" + fxFrom + "）");
    const res = zeroAll(W, S, st, q.items, mapsOf(q, hd.ok ? hd.rows : []), Date.now());
    const focus = String(process.env.MW_ZERO_JANS || at("--mw-zero-jans") || "").split(/[\s,]+/).filter((x) => /^\d{13}$/.test(x));
    for (const line of zeroLogLines(res, focus)) console.log(line);
    /* 直近の回（件数と時刻だけ）。 */
    const runs = need("sync_runs", Q_ZERO.runs);
    console.log("\n直近の MW 無在庫の回（日本時間・件数だけ）：");
    const jst = (v) => { const t = Date.parse(String(v || "")); return t ? new Date(t + 9 * 3600000).toISOString().slice(5, 16).replace("T", " ") : "?"; };
    for (const r of runs.filter((x) => x.kind === "mw-drop").slice(0, 30))
      console.log("  " + jst(r.started_at) + " mw-drop " + clean(r.note, 200));
    for (const r of runs.filter((x) => x.kind === "mw-auto" || x.kind === "mw-amz").slice(0, 12))
      console.log("  " + jst(r.started_at) + " " + r.kind + " " + clean(String(r.note || "").replace(/Amazonで調べる/g, "Amazon"), 160));
    for (const r of need("mw_runs", Q_ZERO.imports)) console.log("  在庫CSV の取り込み " + jst(r.at));
    /* JAN を全部並べた一覧（と金額）は社内用の Discord へ。 */
    const hook = process.env.DISCORD_WEBHOOK_URL || "";
    if (hook && res.list.length) {
      const msgs = zeroDiscordMsgs(res);
      let sent = 0;
      for (const body of msgs) {
        const r = spawnSync("curl", ["-sS", "-f", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", hook],
          { input: JSON.stringify({ content: body, allowed_mentions: { parse: [] } }), encoding: "utf8" });
        if (r.status === 0) sent++;
        spawnSync("sleep", ["1"]);
      }
      console.log("\n一覧（JAN を全部・金額つき）を社内用の Discord に送りました：" + sent + "/" + msgs.length + "通");
    } else console.log("\n一覧は Discord に送っていません（宛先が無いか、数量0の出品がありません）");
  }
  if (args.includes("--jan-why")) {
    const jan = janWhyOf(process.env.JAN_WHY || at("--jan-why"));
    console.log("\n=== 8.175 JAN の配信の判定（全件・プラン別とも）===");
    if (!jan) console.log("JAN（8桁か13桁）がありません");
    else {
      const l = q(Q_SUB_WHY);
      if (!l.ok) console.log("読めませんでした：" + clean(l.err, 200));
      else {
        const ml = (l.rows || []).filter((r) => r.k === "mw.manual.last")[0];
        const mk = (l.rows || []).filter((r) => r.k === "mw.manual.kick")[0];
        if (mk) console.log("（前に頼んだ手動追加を、まだしていません：" + clean(mk.updated_at, 30) + "）");
        if (ml) { let mj = ""; try { mj = String((JSON.parse(String(ml.v || "{}")) || {}).jan4 || ""); } catch (e) { mj = ""; }
          if (mj === jan.slice(-4)) for (const line of mwManualLastText(ml.v)) console.log(line); }
        const wait = (l.rows || []).filter((r) => r.k === "sub.why.kick")[0];
        const last = (l.rows || []).filter((r) => r.k === "sub.why.last")[0];
        if (wait) console.log("（前に頼んだぶんを、まだ見ていません：" + clean(wait.updated_at, 30) + "）");
        if (!last) console.log("（まだ見ていません）");
        else {
          let j4 = "";
          try { j4 = String((JSON.parse(String(last.v || "{}")) || {}).jan4 || ""); } catch (e) { j4 = ""; }
          if (j4 && j4 !== jan.slice(-4)) console.log("（前の回は別の JAN …" + clean(j4, 4) + " の結果です）");
          for (const line of subWhyText(last.v)) console.log(line);
        }
      }
      if (process.env.JAN_KICK !== "false") {
        const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
          local ? "--local" : "--remote", "--command", janWhyKickSql(jan, new Date().toISOString())],
          { encoding: "utf8", windowsHide: true });
        console.log(r.status === 0 ? ("\nJAN …" + jan.slice(-4) + " の判定を頼む印を置きました。pj-sync の15分ごとの回が拾います（次に同じ JAN で流すと出ます）。")
          : ("\n印を置けませんでした（終了コード " + r.status + "）"));
      }
    }
  }
  if (args.includes("--ship-policy")) {
    console.log("\n=== 関税の高い種類の出品の配送ポリシー（前の回の結果）===");
    const l = q(Q_SHIP_POL);
    if (!l.ok) console.log("読めませんでした：" + clean(l.err, 200));
    else {
      const wait = (l.rows || []).filter((r) => r.k === "ship.policy.kick")[0];
      const last = (l.rows || []).filter((r) => r.k === "ship.policy.last")[0];
      if (wait) console.log("（前に頼んだぶんを、まだ見ていません：" + clean(wait.updated_at, 30) + "）");
      if (!last) console.log("（まだありません）");
      else for (const line of shipPolText(last.v)) console.log(line);
    }
    const ids = itemIdsOf(process.env.SHIP_POLICY || at("--ship-policy")).slice(0, 40);
    if (ids.length) {
      const dry = process.env.SHIP_POLICY_DRY === "true";
      const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
        local ? "--local" : "--remote", "--command", shipPolKickSql(ids, dry, new Date().toISOString())],
        { encoding: "utf8", windowsHide: true });
      console.log(r.status === 0
        ? ("\n" + ids.length + "件の配送ポリシーを" + (dry ? "下見する" : "書き換える") + "印を置きました。pj-sync の15分ごとの回が拾います"
          + "（次に ship_policy を空のまま流すと、結果が出ます）。")
        : ("\n印を置けませんでした（終了コード " + r.status + "）"));
    }
  }
  if (args.includes("--sub-count")) {
    console.log("\n=== 会員のカード（出ている数・チャンネルは下4桁）===");
    const c = q(Q_SUB_CARDS);
    if (!c.ok) console.log("読めませんでした：" + clean(c.err, 200));
    else if (!c.rows.length) console.log("（なし）");
    else for (const r of c.rows) console.log("…" + clean(r.c4, 4) + "：" + (Number(r.n) || 0) + "件");
    const a2 = q(Q_AMZ_CART_LOW);
    if (a2.ok) console.log("カートが新品の最安値より大きく下のままの行：" + (Number(((a2.rows || [])[0] || {}).n) || 0) + "件");
    {
      console.log("\n=== 8.167 出せる数の⚙と、いま出ている品の上限（数だけ）===");
      const st0 = q(Q_X);
      let set0 = {};
      try { set0 = (JSON.parse(((st0.rows || [])[0] || {}).v || "{}").settings) || {}; } catch (e) { set0 = {}; }
      const qr = q(Q_SUB_QTY);
      if (!st0.ok) console.log("⚙を読めませんでした：" + clean(st0.err, 200));
      else {
        const qh = q(Q_SUB_QTY_HAND);
        for (const line of subQtyCfgText(set0, qr.ok ? qr.rows : [], qh.ok ? Number(((qh.rows || [])[0] || {}).n) || 0 : null)) console.log(line);
      }
      if (!qr.ok) console.log("上限の分布は読めませんでした：" + clean(qr.err, 200));
    }
    {
      console.log("\n=== 8.169 粗利の目安がマイナスの品（いま出ている品・数だけ）===");
      const st1 = q(Q_X);
      let set1 = {};
      try { set1 = (JSON.parse(((st1.rows || [])[0] || {}).v || "{}").settings) || {}; } catch (e) { set1 = {}; }
      const nr = q(Q_SUB_NEG);
      if (!nr.ok) console.log("読めませんでした：" + clean(nr.err, 200));
      else for (const line of subNegLookText(subNegLook(nr.rows, set1))) console.log(line);
    }
    {
      console.log("\n=== 8.170 無料の10点（毎朝の入れ替えの様子・数だけ）===");
      const st2 = q(Q_X);
      let set2 = {};
      try { set2 = (JSON.parse(((st2.rows || [])[0] || {}).v || "{}").settings) || {}; } catch (e) { set2 = {}; }
      const fr = q(Q_SUB_FREE), rr = q(Q_SUB_FREE_RUNS);
      if (!fr.ok) console.log("読めませんでした：" + clean(fr.err, 200));
      else for (const line of subFreeLookText(set2, fr.rows, rr.ok ? rr.rows : [], new Date().toISOString())) console.log(line);
    }
    const k = q(Q_SUB_KICK);
    console.log("\n=== いますぐ配るの記録（数だけ）===");
    if (!k.ok) console.log("読めませんでした：" + clean(k.err, 200));
    else {
      const wait = (k.rows || []).filter((r) => r.k === "sub.kick")[0];
      if (wait) console.log("印が残っています（まだ拾われていません）：" + clean(wait.v, 30));
      const last = (k.rows || []).filter((r) => r.k === "sub.kick.last")[0];
      if (!last) console.log("（まだ配っていません）");
      else for (const line of subKickText(last.v)) console.log(line);
    }
  }
  if (args.includes("--cfg-keys")) {
    const res = q(Q_CFG_KEYS);
    console.log("\n=== ⚙の欄を変えた回数（設定の書き込み履歴・値は読まない）===");
    if (!res.ok) console.log("読めませんでした：" + clean(res.err, 200));
    else {
      const c = cfgKeysSum(res.rows);
      console.log("書き込み " + c.writes + "回（" + clean(c.first, 10) + " 〜 " + clean(c.last, 10) + "）・変えたことのある欄 " + c.list.length);
      for (const x of c.list) console.log("CFGKEY " + clean(x.key, 40) + " " + x.n + " " + clean(x.last, 10));
    }
  }
  if (args.includes("--discount-kick")) {
    const now = new Date().toISOString();
    const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
      local ? "--local" : "--remote", "--command", discKickSql(now)],
      { encoding: "utf8", windowsHide: true });
    console.log(r.status === 0
      ? ("半額コードの試しの印を置きました（" + now + "）。pj-sync の15分ごとの回が拾います。")
      : ("印を置けませんでした（終了コード " + r.status + "）"));
    if (r.status !== 0) process.exit(1);
  }
  if (args.includes("--discount-test")) {
    const k = q(Q_DISC_TEST);
    console.log("\n=== 半額コードを API で作れるかの試し ===");
    if (!k.ok) console.log("読めませんでした：" + clean(k.err, 200));
    else {
      if ((k.rows || []).some((r) => r.k === "shop.discount.kick")) console.log("印が残っています（まだ拾われていません）");
      const last = (k.rows || []).filter((r) => r.k === "shop.discount.test")[0];
      if (!last) console.log("（まだ試していません）");
      else for (const line of discTestText(last.v)) console.log(line);
    }
  }
  if (args.includes("--auto-why")) {
    const w = autoRowsAll(q);
    const st = q(Q_X);
    const rn = q(Q_AUTO_RUNS);
    console.log("\n=== 8.148 自動配信の候補が外れる理由の内訳（数だけ）===");
    if (!w.ok) console.log("読めませんでした：" + clean(w.err, 200));
    else {
      let set = {};
      try { set = (JSON.parse(((st.rows || [])[0] || {}).v || "{}").settings) || {}; } catch (e) { set = {}; }
      for (const line of autoWhyText(autoWhy(w.rows, set, new Date().toISOString()), rn.ok ? rn.rows : [])) console.log(line);
    }
    const wd = q(Q_AUTO_WHY);
    console.log("\n=== 8.154 自動配信の止まった理由の内訳（最後の回・数だけ）===");
    for (const line of autoWhyDetailText(wd.ok ? (((wd.rows || [])[0]) || {}).v : "")) console.log(line);
    /* 8.157 通った品の増え方（数だけ）。 */
    console.log("\n=== 8.157 自動配信で通った品の増え方（数だけ）===");
    const ko = q(Q_AUTO_OK);
    let cur = null, prev = null;
    for (const r of ((ko.ok && ko.rows) || [])) {
      try { if (r.k === "sub.auto.ok") cur = JSON.parse(r.v); else prev = JSON.parse(r.v); } catch (e) { /* 読めない控えは無いものとする */ }
    }
    if (!cur) for (const line of autoOkGrowText(null)) console.log(line);
    else {
      const rows = [];
      let bad = "";
      const js = (cur.jans || []).map(String);
      for (let i = 0; i < js.length; i += 300) {
        const sql = autoOkSql(js.slice(i, i + 300));
        if (!sql) continue;
        const r = q(sql);
        if (!r.ok) { bad = r.err; break; }
        rows.push(...(r.rows || []));
      }
      if (bad) console.log("読めませんでした：" + clean(bad, 200));
      else for (const line of autoOkGrowText(autoOkGrow(cur, prev, rows, process.env.AUTO_SINCE || ""))) console.log(line);
    }
    const kl = [];
    for (let off = 0; off < 30000; off += 1500) {
      const r = q(kishuLookSql(off));
      if (!r.ok || r.err) break;
      kl.push(...(r.rows || []));
      if ((r.rows || []).length < 1500) break;
    }
    console.log("\n=== 8.154 #その他 の機種の記号の中身（MW に在庫のある品・商品名の言葉の数だけ）===");
    for (const line of kishuLookText(kishuLook(kl))) console.log(line);
  }
  if (args.includes("--genre-count")) {
    const w = q(Q_GENRE_ROWS);
    const st = q(Q_X);
    console.log("\n=== 全件の候補をジャンルで分けたときの件数（数だけ）===");
    if (!w.ok) console.log("読めませんでした：" + clean(w.err, 200));
    else {
      let set = {};
      try { set = (JSON.parse(((st.rows || [])[0] || {}).v || "{}").settings) || {}; } catch (e) { set = {}; }
      const pw = q(genrePostedSql(set.subChAll));
      for (const line of genreText(genreCount(w.rows, set, pw.ok ? pw.rows : []))) console.log(line);
      /* 8.165 一覧だけのチャンネルに残っているカードが移らないわけ。 */
      console.log("\n=== 8.165 一覧だけのチャンネルに残っているカード（移らないわけ・数だけ）===");
      const lsql = idxLeftSql(SUBPLAN_D.idxOnlyCh(set));
      if (!lsql) console.log("⚙に一覧だけを出すチャンネルID が入っていません");
      else {
        const lw = q(lsql);
        if (!lw.ok) console.log("読めませんでした：" + clean(lw.err, 200));
        else for (const line of idxLeftText(idxLeft(lw.rows, set))) console.log(line);
      }
      /* 8.164 #周辺機器 に出ているカードの決めた元。 */
      console.log("\n=== 8.164 #周辺機器 に出ているカード（決めた元・商品名は出さない）===");
      const asql = accePostedSql(set.subChAllAcce);
      if (!asql) console.log("⚙に周辺機器のチャンネルID が入っていません");
      else {
        const aw = q(asql);
        if (!aw.ok) console.log("読めませんでした：" + clean(aw.err, 200));
        else for (const line of acceLookText(acceLook(aw.rows, set))) console.log(line);
      }
    }
  }
  if (args.includes("--ship-short")) {
    const w = q(Q_SHIP_SHORT_ORDERS);
    const st = q(Q_X);
    console.log("\n=== 送料が足りないまま売れた注文（会員用の商品・いまの⚙で比べた目安）===");
    if (!w.ok) console.log("読めませんでした：" + clean(w.err, 200));
    else {
      let set = {};
      try { set = (JSON.parse(((st.rows || [])[0] || {}).v || "{}").settings) || {}; } catch (e) { set = {}; }
      for (const line of shipShortText(shipShortRows(w.rows, set))) console.log(line);
    }
  }
  if (args.includes("--mon-count")) {
    const w = q(Q_MON_COUNT);
    console.log("\n=== モニター（ボタンで始める）の数（状態ごと）===");
    if (!w.ok) console.log("読めませんでした（表がまだ無いかもしれません）：" + clean(w.err, 200));
    else for (const line of monCountText(w.rows)) console.log(line);
  }
  if (args.includes("--mon-count")) {
    console.log("\n=== 8.177 ⚙の保存（pj-sync 側の値・保存時刻・書き込みの履歴）===");
    const cs = q(Q_CFG_SAVE), cl = q(Q_CFG_LOG10);
    if (!cs.ok) console.log("読めませんでした：" + clean(cs.err, 200));
    else for (const line of cfgSaveText(((cs.rows || [])[0] || {}).v, cl.ok ? cl.rows : [], new Date().toISOString())) console.log(line);
  }
  if (args.includes("--mon-count")) {
    const mp = q(Q_MON_POST);
    console.log("\n=== 8.172 #はじめに のボタンのメッセージ（書き換えの記録）===");
    if (!mp.ok) console.log("読めませんでした：" + clean(mp.err, 200));
    else for (const line of monPostText(mp.rows)) console.log(line);
  }
  if (args.includes("--mon-post-kick")) {
    const now = new Date().toISOString();
    const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
      local ? "--local" : "--remote", "--command", monPostKickSql(now)],
      { encoding: "utf8", windowsHide: true });
    console.log(r.status === 0
      ? ("ボタンのメッセージを書き換える印を置きました（" + now + "）。pj-sync の15分ごとの回が拾います。")
      : ("印を置けませんでした（終了コード " + r.status + "）"));
    if (r.status !== 0) process.exit(1);
  }
  if (args.includes("--sub-week")) {
    const w = q(Q_SUB_WEEK);
    console.log("\n=== 会員用の商品の注文の控え（週ごと・会員番号は下4桁）===");
    if (!w.ok) console.log("読めませんでした：" + clean(w.err, 200));
    else if (!w.rows.length) console.log("（まだ注文の控えがありません）");
    else for (const r of w.rows)
      console.log("週 " + clean(r.week, 10) + "〜 | …" + clean(r.c4, 4) + " | " + (clean(r.plan, 12) || "プラン不明")
        + " | 注文 " + (Number(r.orders) || 0) + "件 | " + (Number(r.n) || 0) + "点"
        + (Number(r.canceled) ? " | 取り消した行 " + Number(r.canceled) : ""));
  }
  if (args.includes("--mw-match")) {
    /* 行が多いので、wrangler の出力を大きめに受ける（既定の 1MB では切れる）。 */
    const big = (sql) => {
      const r = spawnSync(process.execPath, [how.path, "d1", "execute", db,
        local ? "--local" : "--remote", "--json", "--command", sql],
        { encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
      if (r.status !== 0) return { ok: false, rows: [], err: "終了コード " + r.status };
      return Object.assign({ ok: true }, parseJsonRows(String(r.stdout || "")));
    };
    let x = "";
    try { const st = big(Q_X); x = ((JSON.parse(((st.rows || [])[0] || {}).v || "{}").settings) || {}).mwMisX || ""; }
    catch (e) { x = ""; }
    const res = big(Q_MATCH);
    if (!res.ok) { console.log("読めませんでした：" + clean(res.err, 200)); process.exit(1); }
    const c = matchCount(res.rows, x);
    /* 公開のログには**件数だけ**（商品名は出さない）。 */
    console.log("\n=== 商品違いの疑い（shared/mwmatch.js・倍率 " + MWMATCH.xOf(x) + "）===");
    console.log("見た行 " + c.rows + "（MW の代表の行で Amazon の値段がある行）");
    console.log("疑い " + c.bad + "件：名前 " + c.name + "／名前と値段 " + c.name_price
      + "／入り数 " + c.qty + "（「同じ商品」と控えた行 " + c.same + "件は疑わない）");
    console.log("入り数違いに使われた言葉：" + JSON.stringify(c.qtyWords));
    /* 8.105 報告のために、例を1回だけログにも出す（--show-examples のときだけ）。
       卸値・仕入れ先の社名は出さない。読み終わったらその実行のログを消す。 */
    if (args.includes("--show-examples"))
      for (const e of c.examples)
        console.log("例：" + clean(e.mw, 70) + " ／ " + clean(e.amz, 90) + " ／ 定価 " + e.list
          + " ／ 売値 " + e.price + " ／ " + clean(e.why, 80));
    /* 例は社内用の Discord へ（卸値・仕入れ先は入れない）。 */
    const hook = process.env.DISCORD_WEBHOOK_URL || "";
    if (hook && c.examples.length) {
      const lines = ["🔎 **商品違いの疑い（入り数違いで残ったもの）の例** " + c.examples.length + "件"
        + "（全体 " + c.bad + "件：名前 " + c.name + "／名前と値段 " + c.name_price + "／入り数 " + c.qty + "）"];
      for (const e of c.examples)
        lines.push("・MW：" + e.mw + "\n　Amazon：" + e.amz + "\n　定価 ¥" + e.list.toLocaleString("en-US")
          + "／売値 ¥" + e.price.toLocaleString("en-US") + "　" + e.why);
      let body = lines.join("\n");
      if (body.length > 1900) body = body.slice(0, 1900) + "…";
      const r = spawnSync("curl", ["-sS", "-X", "POST", "-H", "Content-Type: application/json",
        "--data-binary", "@-", hook], { input: JSON.stringify({ content: body,
          allowed_mentions: { parse: [] } }), encoding: "utf8" });
      console.log(r.status === 0 ? "例を社内用の Discord に送りました（" + c.examples.length + "件）"
                                 : "例を Discord に送れませんでした");
    } else console.log("例は Discord に送っていません（宛先が無いか、例がありません）");
  }
  if (args.includes("--title-len")) {
    /* 8.108 eBay の題名の長さ（いまの題名の表があればそれ、無ければ最初に取り込んだ題名）。 */
    let res = q(qTitleLen(true)), col = "いまの題名（ebay_stat）";
    if (!res.ok) { col = "最初に取り込んだ題名（items.title）"; res = q(qTitleLen(false)); }
    console.log("\n=== 出品済みの無在庫（W-・ItemID あり）の題名の長さ（" + col + "）===");
    if (!res.ok) console.log("読めませんでした：" + clean(res.err, 200));
    else {
      const c = titleLenSum(res.rows);
      console.log("合計 " + c.total + "件");
      for (const k of Object.keys(TITLE_BAND))
        console.log(TITLE_BAND[k] + "：" + c[k].all + "件（売れた実績あり " + c[k].sold
          + "／なし " + c[k].unsold + "）");
      for (const r of res.rows)
        console.log("平均の長さ " + TITLE_BAND[r.band] + (Number(r.won) ? "・売れた" : "・未売") + " " + r.avg_len);
    }
  }
  if (args.includes("--mem-tags")) {
    const res = q(Q_MEM_TAGS);
    console.log("\n=== 会員の Shopify のタグ（会員番号は下4桁だけ）===");
    if (!res.ok) console.log("読めませんでした：" + clean(res.err, 200));
    else if (!res.rows.length) console.log("（会員がいません）");
    else for (const r of res.rows)
      console.log("…" + clean(r.c4, 4) + " | " + clean(r.plan, 12) + " | " + clean(r.state, 12)
        + " | タグ " + (clean(r.tags, 80) || "（なし）") + " | 確かめた " + (clean(r.at, 25) || "まだ")
        + (Number(r.off) ? " | つなぎを外した" : "") + (r.err ? " | 理由 " + clean(r.err, 120) : ""));
  }
  if (!args.includes("--mw-csv")) return;
  const show = (title, res, cols) => {
    console.log("\n=== " + title + " ===");
    if (!res.ok) { console.log("読めませんでした：" + clean(res.err, 200)); return; }
    for (const r of res.rows)
      console.log(cols.map((c) => c + "=" + clean(r[c], c === "note" ? 300 : 160)).join(" | "));
    if (!res.rows.length) console.log("（なし）");
  };
  show("自動取り込みの記録（mw_csv_runs・新しい順）", q(Q_RUNS),
    ["at", "src", "http", "changed", "took", "bytes", "rows_in", "added", "gone",
     "elapsed_ms", "ok", "why"]);
  show("取り込みの控え（sync_state）", q(Q_STATE), ["k", "v", "updated_at"]);
  show("取り込めた回（mw_runs）", q(Q_IMPORTS),
    ["at", "src", "rows_in", "added", "changed", "gone", "back", "picked", "warn"]);
  show("実行の記録（sync_runs）", q(Q_JOBS), ["kind", "started_at", "elapsed_ms", "errors", "note"]);
  show("欠品なのに eBay で在庫ありの無在庫の出品（件数）", q(Q_LEFT), ["n"]);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
