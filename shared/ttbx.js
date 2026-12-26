/* ================= トレカの未開封 BOX（MW の機種 TTBX）の決まり（12/25 カジの依頼）=================
   ポケモン・ワンピースなどの人気 BOX は相場で売ると赤字になりやすいので、TTBX だけは
   ⚙「相場を見ずに出す」（mwNoGateOn）の対象外にし、「相場で黒字の品だけ」を出す。
   画面（候補の一覧・出品リストに入れるとき・mwApiRun で eBay に出す直前）と pj-sync（相場の調べ）が
   **この1か所**を使う。ほかの機種の動きは変えない。

   judge(o) … 候補にしてよいか。o は
     { kishu, stock, pre（予約品なら発売日の文字・違えば ''）,
       mkt: { at（調べた時刻）, n（出品数）, low（最安値の総額・ドル）, err（調べられなかった理由・'ttbx_chk:…' は要確認）},
       price（いつもの売値・商品代）, ship（米国向けの請求送料）,
       profitAt(商品代) → 円（関税・手数料・広告費を引いたあとの利益。米国と基準の地帯の低いほう）,
       minProfit（⚙ 既定 600・この額より大きいこと。12/26 カジの決定：段取り D に TTBX の決まりを入れるまでは 600）, mktDays（既定 7）, minStock（既定 2）, nowMs }
     返り { ok, k, why, price（出す商品代）, total, profit, low, capped（相場に合わせて下げたか）}
     k … ok／stock／pre／none（未調査）／err（調べられなかった）／chk（要確認）／nomkt（相場なし）／old（7日より古い）／noprice／loss
   pickMarket(itemSummaries) … eBay の検索結果（Browse API）から、未開封の日本語版 BOX だけで最安値を出す。
     1 パック・バラ・カートン・開封済み・英語版は使わない。見分けられない出品が最安の BOX より安ければ「要確認」で止める。 */
(function () {
  "use strict";
  var KISHU = "TTBX";
  var DEF = { mktDays: 7, minStock: 2, minProfit: 600, weight: 600 };
  var CHK = "ttbx_chk:";

  function isTtbx(kishu) { return String(kishu === null || kishu === undefined ? "" : kishu).trim().toUpperCase() === KISHU; }
  function num(v, d) { var n = Number(v); return (v === "" || v === null || v === undefined || !isFinite(n)) ? d : n; }
  function r2(v) { return Math.round(v * 100) / 100; }

  /* ---- eBay の出品の題で見分ける ---- */
  var RE_CARTON = /\bcartons?\b|\bcases?\b|\b(?:[2-9]|1[0-9]|20)\s*(?:x\s*)?boxes\b|カートン/i;
  var RE_OPEN = /\bopened\b|\bunsealed\b|\bno\s*shrink|\bwithout\s*shrink|\bshrink\s*-?\s*less\b|\bre-?sealed\b|\bempty\s*box\b|開封済|開封品/i;
  var RE_ENG = /\benglish\b|\beng\b|\ben\s*ver(?:sion)?\b|英語版/i;
  var RE_JP = /\bjapanese\b|\bjapan\b|\bjpn?\b|日本語|日本版/i;
  var RE_SINGLE = /\bsingles?\b(?!\s*box)|\bpsa\s*\d|\bbgs\s*\d|\bcgc\s*\d|\bgraded\b|\bslab\b|\bfull\s*art\b|\bsar\b|\bsr\b\s*#?\d|\b\d{1,3}\s*\/\s*\d{2,3}\b/i;
  var RE_ONEPACK = /\b(?:1|one|single)\s*(?:booster\s*)?pack\b|\bloose\s*packs?\b|\bpack\s*only\b|\bblister\b|1パック|バラ/i;
  var RE_PACK = /\bpacks?\b|パック/i;
  var RE_BOX = /\bbooster\s*box\b|\bbox\b|\bboxes\b|ボックス|ＢＯＸ|BOX/i;

  /* { k: 'box'|'bad'|'unk', why } */
  function titleKind(title) {
    var t = String(title || "");
    try { t = t.normalize("NFKC"); } catch (e) { /* そのまま */ }
    if (!t.trim()) return { k: "unk", why: "題がありません" };
    if (RE_CARTON.test(t)) return { k: "bad", why: "カートン" };
    if (RE_OPEN.test(t)) return { k: "bad", why: "開封済み" };
    if (RE_ENG.test(t) && !RE_JP.test(t)) return { k: "bad", why: "英語版" };
    if (RE_ONEPACK.test(t)) return { k: "bad", why: "1パック" };
    if (RE_SINGLE.test(t) && !RE_BOX.test(t)) return { k: "bad", why: "バラ（カード）" };
    if (RE_PACK.test(t) && !RE_BOX.test(t)) return { k: "bad", why: "1パック" };
    if (!RE_BOX.test(t)) return { k: "unk", why: "BOX か分からない" };
    if (RE_ENG.test(t) && RE_JP.test(t)) return { k: "unk", why: "英語版か日本語版か分からない" };
    if (!RE_JP.test(t)) return { k: "unk", why: "日本語版か分からない" };
    return { k: "box", why: "" };
  }

  /* Browse API の itemSummaries（値段の安い順でなくてもよい）→ 相場。即決・新品だけを見る（呼ぶ側の検索と同じ）。 */
  function pickMarket(list) {
    var out = { n: 0, n_new: 0, n_box: 0, n_bad: 0, low: null, low_item: null, low_ship: null, low_any: null,
                cur: "", title: "", item_id: "", item_url: "", no_ship: 0, chk: "", bad: {} };
    var rows = [];
    (list || []).forEach(function (x) {
      var p = Number(((x && x.price) || {}).value);
      if (!isFinite(p) || p <= 0) return;
      var so = ((x && x.shippingOptions) || [])[0];
      var sc = so && so.shippingCost ? Number(so.shippingCost.value) : NaN;
      var ship = isFinite(sc) ? sc : 0;
      var isNew = String(x.condition || "") === "New" || String(x.conditionId || "") === "1000";
      out.n++;
      if (!isNew) return;
      out.n_new++;
      rows.push({ x: x, p: p, ship: ship, no_ship: !isFinite(sc), tot: r2(p + ship), kind: titleKind(x.title) });
    });
    rows.sort(function (a, b) { return a.tot - b.tot; });
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r.kind.k === "bad") { out.n_bad++; out.bad[r.kind.why] = (out.bad[r.kind.why] || 0) + 1; continue; }
      if (r.kind.k === "unk") {
        /* 最安の BOX より安い（＝先に来た）見分けられない出品があれば、最安値に使わずに止める。 */
        /* 12/26 カジの依頼：理由と、その出品の題も控える（画面・一覧で見せる）。 */
        if (out.low === null && !out.chk) { out.chk = r.kind.why + "（$" + r.tot.toFixed(2) + "）｜" + String(r.x.title || "").slice(0, 120); out.chk_title = String(r.x.title || "").slice(0, 120); }
        continue;
      }
      out.n_box++;
      if (out.low === null) {
        out.low = r.tot; out.low_item = r.p; out.low_ship = r.ship; out.low_any = r.tot;
        out.no_ship = r.no_ship ? 1 : 0;
        out.cur = String(((r.x.price) || {}).currency || "");
        out.title = String(r.x.title || "").slice(0, 200);
        out.item_id = String(r.x.itemId || "");
        out.item_url = String(r.x.itemWebUrl || "").slice(0, 300);
      }
    }
    if (out.chk) { out.low = null; out.low_item = null; out.low_ship = null; out.low_any = null; }
    return out;
  }
  function chkErr(why) { return CHK + String(why || "").slice(0, 240); }
  function isChk(err) { return String(err || "").indexOf(CHK) === 0; }
  function chkWhy(err) { return String(err || "").slice(CHK.length); }

  /* ---- 候補にしてよいか（1つの関数）---- */
  var WHY = {
    stock: "MW の在庫が2点未満", pre: "予約品（発売前）", none: "相場をまだ調べていません", err: "相場を調べられませんでした",
    chk: "要確認（同じ JAN の eBay の出品に 1 パック・バラ・カートン・開封済み・英語版が混じり、見分けられない）",
    nomkt: "相場なし（eBay に未開封の日本語版 BOX の出品がない）", old: "相場が7日より古い（調べ直し待ち）",
    noprice: "値段を出せません", loss: "相場の売値で利益が出ない"
  };
  function judge(o) {
    o = o || {};
    var res = { ok: false, k: "", why: "", price: 0, total: 0, profit: null, low: 0, capped: false };
    var no = function (k, extra) { res.k = k; res.why = WHY[k] + (extra ? ("：" + extra) : ""); return res; };
    var minStock = num(o.minStock, DEF.minStock), mktDays = num(o.mktDays, DEF.mktDays), minProfit = num(o.minProfit, DEF.minProfit);
    if (!(num(o.stock, 0) >= minStock)) return no("stock", "在庫 " + num(o.stock, 0) + "点");
    if (o.pre) return no("pre", String(o.pre));
    var m = o.mkt || {};
    if (isChk(m.err)) return no("chk", chkWhy(m.err));
    if (!m.at) return no(m.err ? "err" : "none");
    if (m.err) return no("err", String(m.err).slice(0, 60));
    var low = num(m.low, 0);
    if (!(num(m.n, 0) > 0) || !(low > 0)) return no("nomkt");
    res.low = r2(low);
    var t = Date.parse(String(m.at)), now = num(o.nowMs, Date.now());
    if (!t || now - t > mktDays * 86400000) return no("old", "調べた日 " + String(m.at).slice(0, 10));
    var price = num(o.price, 0), ship = num(o.ship, 0);
    if (!(price > 0)) return no("noprice");
    /* いつもの売値＋請求送料が相場の最安値を超えるなら、相場に合わせた売値（切り捨て＝総額が最安値を超えない）。 */
    if (r2(price + ship) > low + 1e-9) {
      price = Math.floor((low - ship) * 100 + 1e-6) / 100;
      res.capped = true;
      if (!(price > 0)) return no("loss", "請求送料が相場より高い");
    }
    res.price = r2(price); res.total = r2(price + ship);
    var pf = null;
    try { pf = typeof o.profitAt === "function" ? Number(o.profitAt(res.price)) : null; } catch (e) { pf = null; }
    if (pf === null || !isFinite(pf)) return no("noprice", "利益を出せません");
    res.profit = Math.round(pf);
    if (!(res.profit > minProfit)) return no("loss", "利益 ¥" + res.profit + "（下限 ¥" + minProfit + " より大きいこと）");
    res.ok = true; res.k = "ok"; res.why = "";
    return res;
  }

  var API = { KISHU: KISHU, DEF: DEF, WHY: WHY, isTtbx: isTtbx, titleKind: titleKind, pickMarket: pickMarket,
              chkErr: chkErr, isChk: isChk, chkWhy: chkWhy, judge: judge };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof globalThis !== "undefined") globalThis.PJ_TTBX = API;
})();
