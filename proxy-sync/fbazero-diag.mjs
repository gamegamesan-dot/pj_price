/* 8.212（カジの報告・12/11）FBA に在庫があるのに eBay の数量が0の出品を、本番の D1 から**読むだけ**で調べる（d1-diag.mjs --fba-zero）。

   起きたこと：168874750603（3DS・SKU mwgame-…-B01G1JR1B4-…・FBA 品）が数量0。FBA の販売可能は4。
   ・対象：scope='ebay'・出品中（ItemID あり）・eBay の数量0・FBA の販売可能が1以上（/status は500件までなので D1 で数える）
   ・品ごとに「いつ・どの処理が0にしたか」：pb_log（フェイズB）・sk_log（在庫補充）・rv_log（自動の見直し）・rk_log（再調達の追従）・
     mw_drop_log（MW 無在庫）の「数量0」の記録のうち、いちばん新しいもの。あわせて FBA の注文（orders）・events・FBA の個体（skus）
   **公開の Actions のログには ItemID・ASIN の下4桁・処理の名前・時刻・mode・件数だけ**（商品名・金額は出さない）。eBay・D1 には何も書かない。 */

const COLS = "i.asin AS asin, i.cond AS cond, i.ebay_item_id AS item_id, i.ebay_sku AS sku, i.ebay_qty AS ebay_qty, "
  + "i.fba_available AS fa, i.fba_inbound AS fi, i.fba_reserved AS fr, i.fba_res_cust AS frc, i.fba_res_trans AS frt, i.fba_res_proc AS frp, "
  + "i.fba_seen_at AS fba_at, i.ebay_seen_at AS ebay_at, COALESCE(i.mode,'') AS mode, i.one_off AS one_off, i.on_hand AS on_hand, "
  + "i.dropship AS dropship, i.pb_act AS pb_act, i.pb_why AS pb_why, i.pb_at AS pb_at, i.pb_done_at AS pb_done_at, i.pb_fail AS pb_fail, "
  + "i.sk_act AS sk_act, i.sk_at AS sk_at, i.rv_kind AS rv_kind";
const TGT = "FROM items i WHERE i.scope='ebay' AND COALESCE(i.ebay_item_id,'')<>'' AND COALESCE(i.ebay_qty,0)=0 AND COALESCE(i.fba_available,0)>=1";
const AS = "(SELECT i.asin " + TGT + ")";
export const Q_FZ = {
  items: "SELECT " + COLS + " " + TGT + " ORDER BY i.fba_available DESC",
  pb: "SELECT asin, cond, item_id, at, kind, from_qty, to_qty, ok, why FROM pb_log WHERE asin IN " + AS + " ORDER BY id",
  sk: "SELECT asin, cond, item_id, at, kind, ok, why FROM sk_log WHERE asin IN " + AS + " ORDER BY id",
  rv: "SELECT asin, cond, item_id, at, kind, ok, why FROM rv_log WHERE asin IN " + AS + " ORDER BY id",
  rk: "SELECT asin, cond, item_id, at, kind, ok, why FROM rk_log WHERE asin IN " + AS + " ORDER BY id",
  mw: "SELECT item_id, at, act, why_kind, src, ok FROM mw_drop_log WHERE item_id IN (SELECT i.ebay_item_id " + TGT + ") ORDER BY id",
  orders: "SELECT asin, cond, channel, ordered_at, qty, sku FROM orders WHERE asin IN " + AS + " ORDER BY ordered_at",
  events: "SELECT asin, cond, type, created_at FROM events WHERE asin IN " + AS + " ORDER BY id",
  skus: "SELECT asin, cond, prefix, fba_available, fba_inbound, fba_reserved, fba_seen_at, active FROM skus WHERE asin IN " + AS,
  hold: "SELECT item_id FROM auto_hold",
};
export const FZ_SRC = { pb: "フェイズB（FBAで売れたら数量0）", sk: "在庫補充", rv: "自動の見直し（見送りで数量0）", rk: "再調達の追従", mw: "MW 無在庫" };
function t(v) { const x = Date.parse(String(v || "")); return isFinite(x) ? x : 0; }
export function id4(v) { return "…" + String(v || "").slice(-4); }
export function jst(v) {
  const x = t(v); if (!x) return "—";
  const d = new Date(x + 9 * 3600000);
  return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + " " + String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0");
}
function cut(v, n) { return String(v == null ? "" : v).replace(/https?:\/\/\S+/g, "（URL）").replace(/[\r\n]+/g, " ").slice(0, n || 60); }
/* 「数量0にした」記録か。 */
export function isZeroLog(src, x) {
  if (!x || !Number(x.ok)) return false;
  if (src === "pb") return String(x.kind) === "zero" || Number(x.to_qty) === 0;
  if (src === "rv" || src === "rk") return String(x.kind) === "zero";
  if (src === "mw") return String(x.act) === "zero";
  return false;                                  // 在庫補充は数量を戻す処理
}
/* 品ごとにまとめる。q … { items, pb, sk, rv, rk, mw, orders, events, skus, hold } の行 */
export function fzAll(q, nowMs) {
  const key = (a, c) => String(a) + "|" + String(c);
  const by = (rows, kf) => { const o = {}; for (const r of rows || []) (o[kf(r)] = o[kf(r)] || []).push(r); return o; };
  const logs = {};
  for (const s of ["pb", "sk", "rv", "rk"]) logs[s] = by(q[s], (r) => key(r.asin, r.cond));
  const mwBy = by(q.mw, (r) => String(r.item_id));
  const ordBy = by(q.orders, (r) => key(r.asin, r.cond));
  const evBy = by(q.events, (r) => key(r.asin, r.cond));
  const skBy = by(q.skus, (r) => key(r.asin, r.cond));
  const hold = {}; for (const h of q.hold || []) hold[String(h.item_id)] = 1;
  const out = [];
  for (const r of q.items || []) {
    const k = key(r.asin, r.cond), iid = String(r.item_id || "");
    const zs = [];
    for (const s of ["pb", "rv", "rk"]) for (const x of (logs[s][k] || [])) if ((!x.item_id || String(x.item_id) === iid) && isZeroLog(s, x)) zs.push({ src: s, at: x.at, why: x.why, from: x.from_qty });
    for (const x of (mwBy[iid] || [])) if (isZeroLog("mw", x)) zs.push({ src: "mw", at: x.at, why: x.why_kind });
    zs.sort((a, b) => t(a.at) - t(b.at));
    const last = zs[zs.length - 1] || null;
    /* 0にしたあとに、数量を戻した記録（在庫補充・フェイズBの再調達）があるか。 */
    const back = (logs.sk[k] || []).concat(logs.pb[k] || []).filter((x) => Number(x.ok) && last && t(x.at) > t(last.at)
      && ((x.kind && /relist|restock|up|back/.test(String(x.kind))) || Number(x.to_qty) > 0));
    const ords = ordBy[k] || [];
    const fbaSales = ords.filter((o) => String(o.channel) === "amazon");
    const before = last ? fbaSales.filter((o) => t(o.ordered_at) <= t(last.at) && t(o.ordered_at) > t(last.at) - 3 * 86400000) : [];
    out.push({ item: iid, asin: String(r.asin), cond: String(r.cond), mode: String(r.mode || ""), hold: !!hold[iid],
      fa: Number(r.fa) || 0, fi: Number(r.fi) || 0, fr: Number(r.fr) || 0, frc: r.frc, frt: r.frt, frp: r.frp,
      fbaAt: r.fba_at, ebayAt: r.ebay_at, prefix: ((skBy[k] || [])[0] || {}).prefix || "",
      zeros: zs, last, back: back.length,
      fbaSalesBefore: before.length, ebaySales: ords.filter((o) => String(o.channel) === "ebay").length,
      events: (evBy[k] || []).map((e) => e.type + "@" + jst(e.created_at)).slice(-6),
      pb: { act: r.pb_act || "", why: r.pb_why || "", at: r.pb_at || "", done: r.pb_done_at || "" },
      skus: (skBy[k] || []).map((x) => ({ p: x.prefix, a: Number(x.fba_available) || 0, i: Number(x.fba_inbound) || 0, r: Number(x.fba_reserved) || 0, at: x.fba_seen_at, on: Number(x.active) })) });
  }
  const sum = { n: out.length, by: {}, mode: {}, noLog: 0 };
  for (const o of out) {
    const s = o.last ? o.last.src : "none";
    sum.by[s] = (sum.by[s] || 0) + 1;
    sum.mode[o.mode || "（なし）"] = (sum.mode[o.mode || "（なし）"] || 0) + 1;
    if (!o.last) sum.noLog++;
  }
  return { rows: out, sum };
}
/* 公開のログに出す行（下4桁・処理・時刻・mode・FBA の数だけ）。 */
export function fzLines(res, focus) {
  const L = [];
  const s = res.sum;
  L.push("FBA に在庫（販売可能1以上）があるのに eBay の数量0の出品：" + s.n + "件");
  L.push("  最後に数量0にした処理：" + Object.keys(s.by).map((k) => (k === "none" ? "記録なし（アプリ・CSV・eBay の画面などで0にしたと推定）" : FZ_SRC[k]) + " " + s.by[k] + "件").join("・"));
  L.push("  mode：" + Object.keys(s.mode).map((k) => k + " " + s.mode[k] + "件").join("・"));
  const f = (focus || []).map(String);
  const isF = (o) => f.some((x) => String(o.item).slice(-x.length) === x);      // 下4桁でも全部でも
  const rows = res.rows.slice().sort((a, b) => isF(b) - isF(a));
  for (const o of rows) {
    const z = o.last;
    L.push("・" + id4(o.item) + "（ASIN " + id4(o.asin) + "・" + o.cond + (o.prefix ? ("・" + o.prefix) : "") + "）mode=" + (o.mode || "なし") + (o.hold ? "・手で直した出品" : "")
      + "／FBA 販売可能 " + o.fa + "・入庫中 " + o.fi + "・予約 " + o.fr + "（客 " + (o.frc == null ? "?" : o.frc) + "・移動 " + (o.frt == null ? "?" : o.frt) + "・処理中 " + (o.frp == null ? "?" : o.frp) + "）"
      + "・FBA を見た " + jst(o.fbaAt));
    L.push("    0にした：" + (z ? (FZ_SRC[z.src] + " " + jst(z.at) + "（" + cut(z.why, 40) + "）" + (o.zeros.length > 1 ? ("・ほかに " + (o.zeros.length - 1) + "回") : "")) : "記録なし")
      + "／その前3日の FBA の注文 " + o.fbaSalesBefore + "件・eBay の注文 " + o.ebaySales + "件"
      + "／0のあとに戻した記録 " + o.back + "件"
      + (o.pb.act || o.pb.why ? ("／フェイズBの判定 " + (o.pb.act || "—") + "（" + cut(o.pb.why, 30) + "・" + jst(o.pb.at) + "）") : ""));
    if (isF(o)) {
      for (const x of o.zeros) L.push("    　記録：" + FZ_SRC[x.src] + " " + jst(x.at) + "（" + cut(x.why, 50) + (x.from != null ? ("・" + x.from + "→0") : "") + "）");
      L.push("    　FBA の個体：" + o.skus.map((x) => (x.p || "?") + " 販売可能" + x.a + "・入庫中" + x.i + "・予約" + x.r + "（" + jst(x.at) + (x.on ? "" : "・無効") + "）").join("／"));
      L.push("    　events：" + (o.events.join("・") || "なし"));
    }
  }
  return L;
}
/* 8.212 の続き：pb.kick.last.back／pb.kick.last.why を行にする（ItemID は下4桁・商品名は無い）。 */
export function pbKickLines(v) {
  const o = v || {}, L = [];
  const tail = (s) => String(s || "").replace(/\b\d{9,}\b/g, (m) => "…" + m.slice(-4));
  if (o.mode === "back") {
    L.push(jst(o.at) + "　数量を戻す（頼んだ " + (o.asked || []).join(" ") + "）：戻した " + (o.done || 0) + "件・戻せなかった " + (o.failed || 0) + "件・とばした " + (o.skipped || 0) + "件" + (o.ok === false ? "（失敗：" + tail(o.err) + "）" : ""));
    for (const u of o.unmatched || []) L.push("  " + u.id4 + "　戻せる一覧で " + u.n + "件に当たったので戻していません（hold・手で直した出品・数量がある出品は一覧に出ません）");
    for (const x of o.items || []) L.push("  " + x.id4 + "　" + (x.done ? ("数量 " + x.qty_to + " に戻した") : "戻していない") + (x.pics === "switched" ? "・写真を eBay 保管に入れ替えた" : x.pics === "ok" ? "・写真はそのまま" : "") + (x.error ? ("・" + tail(x.error)) : ""));
  } else if (o.mode === "why") {
    L.push(jst(o.at) + "　数量0の理由（頼んだ " + (o.asked || []).join(" ") + "）" + (o.ok === false ? "（失敗：" + tail(o.err) + "）" : ""));
    for (const u of o.unmatched || []) L.push("  " + u.id4 + "　数量0の出品で " + u.n + "件に当たりました");
    for (const x of o.items || []) {
      L.push("  " + x.id4 + "　mode=" + (x.mode || "なし") + (x.hold ? "・手で直した出品" : "") + "／eBay：" + (x.status || "?") + "・数量 " + x.quantity + "・売れた " + x.sold + "・残り " + x.avail + (x.get_err ? ("（GetItem：" + tail(x.get_err) + "）") : ""));
      L.push("    過去90日の eBay の販売 " + (x.txns || []).length + "件" + ((x.txns || []).length ? ("（" + x.txns.map((t) => jst(t.at) + " " + t.qty + "個").join("・") + "）") : "") + (x.txn_ok === false ? ("（取れなかった期間あり：" + (x.txn_err || []).map(tail).join("／") + "）") : ""));
      L.push("    出品 " + jst(x.start) + "・初めて見た " + jst(x.first) + "・最後に eBay を見た " + jst(x.seen) + "・行の更新 " + jst(x.upd) + (x.pb_act || x.pb_why ? ("・フェイズB " + (x.pb_act || "—") + " " + jst(x.pb_at) + " " + tail(x.pb_why).slice(0, 80)) : "") + (x.mark_at ? ("・印 " + jst(x.mark_at)) : ""));
      L.push("    推定：" + tail(x.guess));
    }
  }
  return L;
}
