/* 8.220（カジの報告・12/13）無在庫の「配送ポリシーが足りません」が MW 99営業日の品で何度も届く件の点検（読むだけ）。

   MW の在庫CSVの「出荷日」の文字は、shared/mwcsv.js の shipDays が営業日数に読む。
   99 は MW の文字そのものではなく「無在庫に使わない」印：空欄・読めない文字・日付だけ・週／曜日・入荷・予約・発売・再販・旬・月末・ヶ月。
   ここでは 99 の品の出荷日の文字がどの種類か（予約・入荷未定など）を分けて数える。

   ・cat_find「mw ship99」… 出品中（数量1以上）の W- で、MW の代表の行が 99 の品を種類ごとに数える
   ・「mw ship99 JAN JAN …」… 指定の JAN（W-<JAN>）ごとに、出品中か・数量・MW の全部の行の出荷日の種類
   ・ログは JAN と ItemID の下4桁・数量・出荷日数・種類だけ。英題・出荷日の文字・社のコードは社内の Discord にだけ。 */
/* エラーの文から長い数字（JAN・ItemID）を下4桁だけにする。 */
/* 8.220 の直し：Cloudflare の URL（アカウント・データベースの ID）は丸ごと伏せ、16進の長い ID・UUID も下4桁だけにする。 */
export const maskNums = (t) => String(t || "")
  .replace(/\(\/accounts\/[^)\s]*\)?/g, "(Cloudflare API)")
  .replace(/\/accounts\/\S*/g, "Cloudflare API")
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (m) => "…" + m.slice(-4))
  .replace(/[0-9a-f]{8,}/gi, (m) => "…" + m.slice(-4))
  .replace(/\d{5,}/g, (m) => "…" + m.slice(-4)).slice(0, 300);
const tail4 = (s) => { const t = String(s || ""); return t.length > 4 ? ("…" + t.slice(-4)) : t; };
import MWCSV from "../shared/mwcsv.js";
/* 出荷日の文字の種類（99 になる理由）。読み方は shared/mwcsv.js の1か所だけ。 */
export const shipKind = (t) => MWCSV.shipKind(t);
/* 予約・入荷未定の印か（カジの言う「実際の出荷日数ではない」もの）。 */
export const SHIP_HOLD_KINDS = ["予約", "入荷未定", "入荷待ち", "発売日", "再販"];
export function janList(v) {
  return String(v || "").split(/[\s,]+/).map((x) => x.replace(/^W-/i, "")).filter((x) => /^\d{13}$/.test(x))
    .filter((x, i, a) => a.indexOf(x) === i).slice(0, 30);
}
/* 出品中（数量1以上）の W- で MW の代表の行（pick=1・欠品でない）が 99 の品。 */
export const SHIP99_SQL = "SELECT i.ebay_sku AS sku, COALESCE(i.ebay_item_id,'') AS item_id, COALESCE(i.ebay_qty,0) AS qty,"
  + " COALESCE(i.title,'') AS title, COALESCE(i.ebay_ship_profile,'') AS prof, COALESCE(s.ship_text,'') AS ship_text, s.ship_days AS ship_days"
  + " FROM items i JOIN mw_stock s ON s.jan = substr(i.ebay_sku, 3) AND s.pick = 1 AND s.gone_at IS NULL"
  + " WHERE i.scope='ebay' AND COALESCE(i.ebay_item_id,'')<>'' AND COALESCE(i.ebay_qty,0) >= 1 AND i.ebay_sku LIKE 'W-%'"
  + " AND COALESCE(s.ship_days,99) >= 99 LIMIT 2000";
/* 指定の JAN の出品と MW の行（全部の社）。 */
export function janSql(jans) {
  const s = (jans || []).filter((x) => /^\d{13}$/.test(String(x))).map((x) => "'W-" + x + "'").join(",");
  const j = (jans || []).filter((x) => /^\d{13}$/.test(String(x))).map((x) => "'" + x + "'").join(",");
  if (!s) return { items: "", mw: "" };
  return {
    items: "SELECT ebay_sku AS sku, COALESCE(ebay_item_id,'') AS item_id, COALESCE(ebay_qty,0) AS qty, COALESCE(title,'') AS title,"
      + " COALESCE(ebay_ship_profile,'') AS prof FROM items WHERE ebay_sku IN (" + s + ")",
    mw: "SELECT jan, sha, pick, COALESCE(ship_text,'') AS ship_text, ship_days, COALESCE(stock,0) AS stock, gone_at, COALESCE(release,'') AS rel_txt"
      + " FROM mw_stock WHERE jan IN (" + j + ") ORDER BY jan, pick DESC",
  };
}
function chunks(lines) {
  const out = []; let cur = "";
  for (const l of lines) { if ((cur + "\n" + l).length > 1900) { out.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) out.push(cur);
  return out;
}
/* 返り：{ lines（ログ）, discord } */
export function ship99Report(rows, jans, items, mw) {
  const lines = [], dis = ["**MW 99営業日（無在庫に使わない印）の点検（mw ship99）**"];
  const by = {};
  for (const r of rows || []) { const k = shipKind(r.ship_text); by[k] = (by[k] || 0) + 1; }
  const hold = (rows || []).filter((r) => SHIP_HOLD_KINDS.indexOf(shipKind(r.ship_text)) >= 0).length;
  lines.push("出品中（数量1以上）の W- で、MW の代表の行が 99 の品 " + (rows || []).length + " 件（うち予約・入荷未定など " + hold + " 件）");
  for (const k of Object.keys(by)) lines.push("  " + k + "：" + by[k] + "件");
  /* 8.220 品ごと（JAN と ItemID の下4桁・数量・種類だけ）。 */
  for (const r of rows || []) lines.push("  JAN " + tail4(String(r.sku || "").replace(/^W-/, "")) + "　ItemID " + tail4(r.item_id) + "　数量 " + (Number(r.qty) || 0) + "　" + shipKind(r.ship_text) + "　" + String(r.prof || "").slice(0, 20));
  if ((rows || []).length) {
    dis.push("", "__出品中で 99 の品__");
    for (const r of rows) dis.push(r.sku + "｜" + r.item_id + "｜数量 " + r.qty + "｜" + shipKind(r.ship_text) + "「" + String(r.ship_text).slice(0, 40) + "」｜" + String(r.title).slice(0, 70));
  }
  if ((jans || []).length) {
    lines.push("指定の JAN " + jans.length + " 件");
    dis.push("", "__指定の JAN__");
    for (const j of jans) {
      const it = (items || []).filter((x) => String(x.sku) === "W-" + j)[0] || null;
      const ms = (mw || []).filter((x) => String(x.jan) === j);
      const pk = ms.filter((x) => Number(x.pick) === 1 && !x.gone_at)[0] || null;
      const live = !!(it && String(it.item_id || "").trim());
      lines.push("  JAN " + tail4(j) + "：" + (it ? (live ? ("出品中 ItemID " + tail4(it.item_id) + "・数量 " + (Number(it.qty) || 0)) : "eBay の出品なし（ItemID 無し）") : "pj に行がありません")
        + "　MW の行 " + ms.length + "（欠品でない " + ms.filter((x) => !x.gone_at).length + "）"
        + (pk ? ("・代表の行 " + (pk.ship_days == null ? "?" : pk.ship_days) + "営業日（" + (Number(pk.ship_days) >= 99 ? shipKind(pk.ship_text) : "数字") + "）・MW在庫 " + (Number(pk.stock) || 0)) : "・代表の行なし")
        + (ms.length > 1 ? ("・ほかの行 " + ms.filter((x) => x !== pk).map((x) => (x.gone_at ? "欠品" : ((x.ship_days == null ? "?" : x.ship_days) + "日"))).join("/")) : ""));
      dis.push("W-" + j + "｜" + (it ? (it.item_id || "出品なし") + "｜数量 " + (Number(it.qty) || 0) + "｜" + String(it.title || "").slice(0, 70) : "行なし")
        + ms.map((x) => "\n　　" + x.sha + (Number(x.pick) === 1 ? "（代表）" : "") + (x.gone_at ? "・欠品" : "") + "・" + (x.ship_days == null ? "?" : x.ship_days) + "日「" + String(x.ship_text).slice(0, 40) + "」・在庫 " + (Number(x.stock) || 0) + (x.rel_txt ? ("・発売日 " + x.rel_txt) : "")).join(""));
    }
  }
  return { lines, discord: chunks(dis) };
}

/* 8.221「item fix／item look」の結果（item.fix.last）。
   ログ：ItemID の下4桁・出品の状態・Brand（前／後）・直した項目の名前・英題の字数・Amazon のブランド欄とメーカー欄。
   Discord：英題（前／後）・日本語名・SKU。 */
export function itemFixReport(v) {
  const o = v || {}, lines = [], dis = ["**出品の英題と Brand（item " + (o.brand ? "fix" : "look") + "）**"];
  const b = o.before || {}, a = o.after || {};
  lines.push((o.at ? String(o.at).slice(0, 16) + "　" : "") + "ItemID " + tail4(o.item_id) + "　" + (o.ok ? "できた" : ("できなかった：" + maskNums(o.err || ""))) + (o.dry ? "（下見）" : ""));
  if (b.status !== undefined) lines.push("  直す前：" + (b.status || "?") + "・カテゴリ " + (b.cat || "?") + "・Brand「" + (b.brand || "なし") + "」・英題 " + String(b.title || "").length + "字"
    + ((b.others || []).length ? ("・ほかの項目 " + b.others.map((x) => String(x).slice(0, 60)).join("／")) : ""));
  if (o.amz) lines.push("  Amazon のブランド欄「" + (o.amz.brand || "なし") + "」・メーカー欄「" + (o.amz.manufacturer || "なし") + "」");
  if ((o.changed || []).length) lines.push("  直した項目：" + o.changed.join("・") + "（前の Brand「" + (o.old || []).join(" / ") + "」→「" + o.brand + "」）");
  if (a.title !== undefined || a.err) lines.push("  eBay から読み直し：" + (a.err ? ("読めませんでした " + maskNums(a.err)) : ("Brand「" + (a.brand || "なし") + "」・英題 " + String(a.title || "").length + "字・" + (a.status || ""))));
  if ((o.warn || []).length) lines.push("  eBay の注意：" + o.warn.map((x) => maskNums(x)).join("／"));
  dis.push("ItemID " + (o.item_id || "") + (o.sku ? ("｜" + o.sku) : "") + (o.title_ja ? ("｜" + o.title_ja) : ""));
  if (b.title !== undefined) dis.push("直す前：" + (b.title || "") + "｜Brand " + (b.brand || "なし"));
  if (a.title !== undefined) dis.push("eBay から読み直し：" + (a.title || "") + "｜Brand " + (a.brand || "なし"));
  if (o.amz) dis.push("Amazon：ブランド欄 " + (o.amz.brand || "なし") + "｜メーカー欄 " + (o.amz.manufacturer || "なし"));
  return { lines, discord: chunks(dis) };
}
/* 8.220 の続き「mw zero」（数量0にするだけを今すぐ）の結果。ログは件数と JAN・ItemID の下4桁だけ。英題は社内の Discord にだけ。 */
export function mwZeroReport(v) {
  const o = v || {}, lines = [], dis = ["**MW 無在庫：数量0にするだけを今すぐ（mw zero）**"];
  const z9 = o.ship99 || [];
  lines.push((o.at ? String(o.at).slice(0, 16) + "　" : "") + (o.ok ? "できた" : ("できなかった：" + maskNums(o.err || o.guard || "")))
    + "　数量0にした " + (Number(o.zero) || 0) + "件（うち出荷日数 99 の品 " + z9.length + "件）・失敗 " + (Number(o.failed) || 0) + "件");
  for (const x of z9) lines.push("  JAN …" + String(x.jan || "").slice(-4) + "　ItemID " + tail4(x.item_id));
  dis.push((o.at ? String(o.at).slice(0, 16) + "　" : "") + "数量0 " + (Number(o.zero) || 0) + "件（出荷日数 99 の品 " + z9.length + "件）" + (o.ok ? "" : ("・できなかった：" + (o.err || o.guard || ""))));
  for (const x of z9) dis.push("・ItemID " + (x.item_id || "") + "｜W-" + (x.jan || "") + "｜" + (x.title || ""));
  return { lines, discord: chunks(dis) };
}
