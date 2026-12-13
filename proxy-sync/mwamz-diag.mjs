/* 8.222（カジの依頼・12/13）MW 無在庫（W-）の数量0の点検（読むだけ）。

   cat_find「mw zero why」… 出品中（ItemID あり）で数量0の W- を、いまの状態ごとに数える
     ・MW：欠品（行が無い・gone_at）／在庫0／出荷日数 99／予約（発売日が今日＋2日以降・未定）／MW にあり
     ・0にした理由（mw_drop_log の最後の zero／sold）
     ・Amazon：新品の最安値があるか・取った時刻の古さ（24時間以内か）・Amazon 本体の出品・FBA の数
   「mw zero why ItemID ItemID …」… 指定の ItemID ごとに上の中身。
   ・ログは件数と ItemID・JAN の下4桁・種類・時間だけ。英題・値段は社内の Discord にだけ。 */
const tail4 = (s) => { const t = String(s || ""); return t.length > 4 ? ("…" + t.slice(-4)) : t; };
const MANUAL_SHA = "手動";
export function zeroIdList(v) {
  return String(v || "").split(/[\s,]+/).filter((x) => /^\d{9,13}$/.test(x)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 30);
}
/* 数量0の W- の出品（ItemID あり）。MW の代表の行（pick=1・手動の行は除く）と Amazon・最後の記録。? は使わない。 */
export const MW_ZERO_SQL = "SELECT i.ebay_sku AS sku, i.ebay_item_id AS item_id, COALESCE(i.ebay_qty,0) AS qty,"
  + " COALESCE(i.ebay_price,0) AS price, COALESCE(i.title,'') AS title, COALESCE(i.ebay_seen_at,'') AS seen,"
  + " s.gone_at AS gone_at, s.stock AS stock, s.ship_days AS ship_days, s.rel_ymd AS rel_ymd, s.sha AS sha,"
  + " a.low AS amz_low, a.price_at AS amz_at, a.amz AS amz_self, a.fba_n AS fba_n, a.new_n AS new_n, COALESCE(a.asin,'') AS asin,"
  + " (SELECT l.why_kind FROM mw_drop_log l WHERE l.jan=substr(i.ebay_sku,3,13) AND l.ok=1 AND l.act IN ('zero','sold') ORDER BY l.id DESC LIMIT 1) AS z_kind,"
  + " (SELECT l.at FROM mw_drop_log l WHERE l.jan=substr(i.ebay_sku,3,13) AND l.ok=1 AND l.act IN ('zero','sold') ORDER BY l.id DESC LIMIT 1) AS z_at,"
  + " (SELECT l.why FROM mw_drop_log l WHERE l.jan=substr(i.ebay_sku,3,13) AND l.ok=1 AND l.act IN ('zero','sold') ORDER BY l.id DESC LIMIT 1) AS z_why"
  + ", (SELECT 1 FROM auto_hold h WHERE h.item_id=i.ebay_item_id LIMIT 1) AS held,"
  + " (SELECT MAX(o.ordered_at) FROM orders o WHERE o.sku=i.ebay_sku AND o.channel='ebay') AS sold_at"
  + " FROM items i"
  + " LEFT JOIN mw_stock s ON s.jan=substr(i.ebay_sku,3,13) AND s.pick=1 AND s.sha<>'" + MANUAL_SHA + "'"
  + " LEFT JOIN mw_amz a ON a.jan=substr(i.ebay_sku,3,13)"
  + " WHERE i.ebay_sku LIKE 'W-%' AND COALESCE(i.ebay_item_id,'')<>'' AND COALESCE(i.ebay_qty,0)<=0"
  + " LIMIT 5000";
/* 指定の ItemID（数量に関係なく）。 */
export function zeroIdsSql(ids) {
  const list = (ids || []).filter((x) => /^\d{9,13}$/.test(x));
  if (!list.length) return "";
  return MW_ZERO_SQL.replace(" AND COALESCE(i.ebay_qty,0)<=0", "")
    .replace("WHERE i.ebay_sku LIKE 'W-%' AND", "WHERE")
    .replace(" LIMIT 5000", " AND i.ebay_item_id IN (" + list.map((x) => "'" + x + "'").join(",") + ") LIMIT 200");
}
/* 今日（日本時間）＋n日（YYYY-MM-DD）。 */
export function jstPlus(now, n) {
  const d = new Date((Number(now) || Date.now()) + 9 * 3600000 + (Number(n) || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}
/* 1行のいまの状態。 */
export function zeroState(r, now, preCut) {
  const t = Number(now) || Date.now();
  const noRow = (r.sha === undefined || r.sha === null) && (r.stock === undefined || r.stock === null) && !r.gone_at;
  const mw = noRow ? "MW に行が無い"
    : (r.gone_at ? "MW で欠品"
      : (!(Number(r.stock) > 0) ? "MW の在庫0"
        : (Number(r.ship_days) >= 99 ? "MW の出荷日数 99" : "MW にあり")));
  const rel = String(r.rel_ymd || "");
  const pre = !!rel && (rel === "TBD" || (preCut && rel >= preCut));
  const at = Date.parse(String(r.amz_at || ""));
  const age = at ? Math.floor((t - at) / 3600000) : null;
  const low = Number(r.amz_low) || 0;
  const amz = low > 0 ? (age !== null && age <= 24 ? "Amazon 新品あり（24時間以内）" : "Amazon 新品あり（古い " + (age === null ? "?" : age) + "時間）") : (r.asin ? "Amazon 新品なし" : "Amazon 未調査（ASIN なし）");
  return { mw, pre, rel, amz, age, low, self: Number(r.amz_self) || 0, fba: Number(r.fba_n) || 0, newN: Number(r.new_n) || 0 };
}
/* 同じ ItemID の行が MW の代表の行ごとに重なったら、欠品でない・在庫の多い行を残す。 */
function dedupe(rows) {
  const by = {};
  for (const r of rows || []) {
    const k = String(r.item_id || "");
    const o = by[k];
    const score = (x) => (x.gone_at ? 0 : 1) * 100000 + (Number(x.stock) || 0);
    if (!o || score(r) > score(o)) by[k] = r;
  }
  return Object.values(by);
}
const KIND_JA = { gone: "MW で欠品", stock0: "MW の在庫0", ship99: "MW の出荷日数 99", loss: "赤字", duty: "関税の高い種類", sold: "売れた", none: "記録なし" };
/* 返り：{ lines, discord, counts } */
export function mwZeroWhyReport(rows, ids, idRows, now) {
  const t = Number(now) || Date.now(), preCut = jstPlus(t, 2);
  const lines = [], dis = ["**MW 無在庫の数量0の点検（mw zero why）**"];
  const list = dedupe(rows);
  const cnt = { mw: {}, last: {}, amz: {}, pre: 0, both: 0 };
  for (const r of list) {
    const s = zeroState(r, t, preCut);
    cnt.mw[s.mw] = (cnt.mw[s.mw] || 0) + 1;
    const lk = KIND_JA[String(r.z_kind || "")] || (r.z_kind ? String(r.z_kind) : "記録なし");
    cnt.last[lk] = (cnt.last[lk] || 0) + 1;
    const ak = s.low > 0 ? (s.age !== null && s.age <= 24 ? "新品あり（24時間以内）" : "新品あり（24時間より古い）") : (r.asin ? "新品なし" : "ASIN なし");
    cnt.amz[ak] = (cnt.amz[ak] || 0) + 1;
    if (s.pre) cnt.pre++;
    if (s.mw !== "MW にあり" && s.low > 0) cnt.both++;
  }
  const fmt = (o) => Object.keys(o).sort((a, b) => o[b] - o[a]).map((k) => k + " " + o[k] + "件").join("・") || "なし";
  lines.push("数量0の W- の出品（ItemID あり）：" + list.length + "件");
  lines.push("  いまの MW：" + fmt(cnt.mw));
  lines.push("  0にした理由（最後の記録）：" + fmt(cnt.last));
  lines.push("  Amazon：" + fmt(cnt.amz));
  lines.push("  予約品（発売日 " + preCut + " 以降・未定）：" + cnt.pre + "件／MW で買えず Amazon に新品の値段がある：" + cnt.both + "件");
  dis.push("数量0：" + list.length + "件", "MW：" + fmt(cnt.mw), "理由：" + fmt(cnt.last), "Amazon：" + fmt(cnt.amz));
  if ((ids || []).length) {
    const by = {};
    for (const r of dedupe(idRows)) by[String(r.item_id)] = r;
    lines.push("指定の ItemID：");
    dis.push("", "__指定の ItemID__");
    for (const id of ids) {
      const r = by[id];
      if (!r) { lines.push("  ItemID " + tail4(id) + "　pj の出品の控えにありません（W- 以外か、まだ取り込んでいない）"); dis.push("・ItemID " + id + "｜控えにありません"); continue; }
      const s = zeroState(r, t, preCut);
      const lk = KIND_JA[String(r.z_kind || "")] || (r.z_kind ? String(r.z_kind) : "記録なし");
      const jan = String(r.sku || "").slice(2);
      lines.push("  ItemID " + tail4(id) + "　JAN …" + jan.slice(-4) + "　数量 " + r.qty + "　" + s.mw + (s.pre ? "・予約品（" + s.rel + "）" : "")
        + "　0にした理由：" + lk + (r.z_at ? "（" + String(r.z_at).slice(0, 10) + "）" : "") + "　" + s.amz
        + (s.low > 0 ? ("・Amazon 本体 " + (s.self ? "あり" : "なし") + "・FBA " + s.fba + "・新品 " + s.newN + "人") : ""));
      dis.push("・ItemID " + id + "｜" + r.sku + "｜" + String(r.title || "").slice(0, 70) + "｜売値 $" + Number(r.price || 0).toFixed(2)
        + "｜" + s.mw + (s.pre ? "・予約品 " + s.rel : "") + "｜理由 " + lk + (r.z_why ? "（" + String(r.z_why).slice(0, 80) + "）" : "")
        + "｜" + s.amz + (s.low > 0 ? "・¥" + s.low.toLocaleString("en-US") : ""));
    }
  }
  /* 8.222 の続き（カジの依頼）「MW にあり（ほかの理由で0）」の品を1件ずつ。ログは下4桁・在庫・出荷日数・理由の種類・日付だけ。
     英題・ItemID の全桁・記録の文（金額が入ることがある）は社内の Discord にだけ。 */
  const ok = list.filter((r) => zeroState(r, t, preCut).mw === "MW にあり").sort((a, b) => String(a.z_at || "").localeCompare(String(b.z_at || "")));
  if (ok.length) {
    lines.push("MW にあり（ほかの理由で0）：" + ok.length + "件");
    dis.push("", "__MW にあり（ほかの理由で0）" + ok.length + "件__");
  }
  for (const r of ok) {
    const s = zeroState(r, t, preCut);
    const lk = KIND_JA[String(r.z_kind || "")] || (r.z_kind ? String(r.z_kind) : "記録なし");
    const jan = String(r.sku || "").slice(2);
    const extra = [r.held ? "手で直した出品（自動で戻さない）" : "", r.sold_at ? ("eBay で売れた " + String(r.sold_at).slice(0, 10)) : "", s.pre ? ("予約品 " + s.rel) : ""].filter(Boolean).join("・");
    lines.push("  ItemID " + tail4(r.item_id) + "　JAN …" + jan.slice(-4) + "　MW 在庫 " + (Number(r.stock) || 0) + "点・出荷 " + (r.ship_days === null || r.ship_days === undefined ? "?" : r.ship_days) + "日"
      + "　0にした理由：" + lk + (r.z_at ? "（" + String(r.z_at).slice(0, 10) + "）" : "") + (extra ? "　" + extra : "") + "　" + s.amz);
    dis.push("・ItemID " + r.item_id + "｜" + String(r.title || "").slice(0, 70) + "｜0にした理由 " + lk + (r.z_at ? "（" + String(r.z_at).slice(0, 10) + "）" : "")
      + (r.z_why ? "：" + String(r.z_why).slice(0, 90) : "") + (extra ? "｜" + extra : ""));
  }
  const out = []; let cur = "";
  for (const l of dis) { if ((cur + "\n" + l).length > 1900) { out.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) out.push(cur);
  return { lines, discord: out, counts: cnt };
}
/* 8.222「mw amz plan」の結果（mw.amz.plan）。ログは ItemID の下4桁・今の売値・新しい売値・見込みの利益・MW の状態だけ。
   英題と ItemID の全桁は社内の Discord にだけ（Amazon の仕入れ値は出さない）。 */
const ACT_JA = { relist: "数量1（売値そのまま）", restock: "数量1（売値を直す）" };
const SKIP_JA = { pre: "予約品", noasin: "Amazon の ASIN なし", noamz: "Amazon に本体・すぐ発送の新品なし", mis: "Amazon は商品違いの疑い" };
export function mwAmzPlanReport(v) {
  const o = v || {}, n = o.n || {}, lines = [], dis = ["**MW で買えない数量0の品を Amazon の新品で数量1にする下見（mw amz plan・まだ eBay は変えていません）**"];
  const usd = (x) => "$" + (Number(x) || 0).toFixed(2), yen = (x) => "¥" + Math.round(Number(x) || 0).toLocaleString("en-US");
  const rows = (o.rows || []).slice().sort((a, b) => (Number(b.profit) || 0) - (Number(a.profit) || 0));
  lines.push((o.at ? String(o.at).slice(0, 16) + "　" : "") + (o.done ? "見終わりました" : ("途中です（" + (n.seen || 0) + "／" + (n.cand || 0) + "件・15分ごとに続きを見ます）")));
  lines.push("  数量0の W-：" + (n.zero || 0) + "件（MW で買える品 " + (n.mw_ok || 0) + "件は今までの決まり）・MW で買えない品 " + (n.cand || 0) + "件を見ました " + (n.seen || 0) + "件");
  const kinds = o.kinds || {};
  lines.push("  数量1に戻る：" + rows.length + "件（" + ACT_JA.relist + " " + (kinds.relist || 0) + "件・" + ACT_JA.restock + " " + (kinds.restock || 0) + "件）"
    + "　数量0のまま：" + Object.keys(SKIP_JA).map((k) => SKIP_JA[k] + " " + (kinds[k] || 0) + "件").join("・"));
  dis.push("数量1に戻る " + rows.length + "件・数量0のまま " + (o.skip || []).length + "件（" + Object.keys(SKIP_JA).map((k) => SKIP_JA[k] + " " + (kinds[k] || 0)).join("・") + "）");
  for (const x of rows) {
    lines.push("    ItemID …" + String(x.item_id).slice(-4) + "　" + x.mw + "　今 " + usd(x.now) + " → " + usd(x.to) + "　見込みの利益 " + yen(x.profit)
      + "　" + (x.self ? "Amazon 本体" : (x.fba ? "FBA" : "すぐ発送の出品者")) + (x.hold ? "　手で直した出品" : ""));
    dis.push("・ItemID " + x.item_id + "｜" + x.title + "｜" + x.mw + "｜今 " + usd(x.now) + " → " + usd(x.to) + "｜見込みの利益 " + yen(x.profit)
      + "｜" + (x.self ? "Amazon 本体" : (x.fba ? "FBA" : "すぐ発送の出品者")) + (x.hold ? "｜手で直した出品" : ""));
  }
  const sk = o.skip || [];
  if (sk.length) dis.push("", "__数量0のまま__");
  for (const x of sk.slice(0, 120)) dis.push("・ItemID " + x.item_id + "｜" + x.title + "｜" + x.mw + "｜" + x.why);
  const out = []; let cur = "";
  for (const l of dis) { if ((cur + "\n" + l).length > 1900) { out.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) out.push(cur);
  return { lines, discord: out };
}

/* 8.222 の続き「mw amz apply」の進み具合（ログ用：件数と ItemID の下4桁・売値だけ。英題は社内の Discord に worker が送る）。 */
export function mwAmzApplyReport(kick, last) {
  const lines = [];
  if (kick) lines.push("進行中：" + (kick.phase === "fill" ? "Amazon の値段を取り直し中（" + (kick.fills || 0) + "回目まで）" : "段取り D を回し中（" + (kick.runs || 0) + "回目まで）")
    + "・始めた " + String(kick.at || "").slice(0, 16));
  if (last) {
    const a = last.amz || [], rs = a.filter((x) => x.act === "restock");
    lines.push("前回 " + String(last.done_at || "").slice(0, 16) + " 終了：数量1に戻した " + a.length + "件（売値そのまま " + (a.length - rs.length)
      + "件・売値を直して戻した " + rs.length + "件）・失敗 " + (Number(last.failed) || 0) + "件・段取り D " + (Number(last.runs) || 0) + "回" + (last.err ? "・" + last.err : ""));
    for (const x of rs) lines.push("  ItemID " + tail4(x.item_id) + "　$" + (Number(x.from) || 0).toFixed(2) + " → $" + (Number(x.to) || 0).toFixed(2));
  }
  if (!lines.length) lines.push("まだ頼まれていません");
  return lines;
}
