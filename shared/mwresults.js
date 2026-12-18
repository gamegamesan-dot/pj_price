/* 8.242 MW で仕入れて Amazon で売れた品の「販売結果」（LP の販売結果のもと）。
   pj-sync の GET /mw/results（管理者だけ・読むだけ）と、週1回 LP のリポジトリの results-feed 枝に置く
   Actions（proxy-sync/results-feed.mjs）の**両方**がこの1ファイルを読む（式と選び方をずらさない）。

   対象：
     ・MW で仕入れた品 … pj の「仕入れる」の印（mw_buy）がある ASIN の SKU（印を付けた日の7日前より後の仕入日）、
                         または SKU の印が MW（buy_src='mw'・SKU の頭が mwgame／mwhobby）、
                         または（印が消えた品のため）SKU の JAN が**仕入日より前から** MW の在庫CSV（mw_stock）にある SKU
                         ＝ src 'mw_stock'（推定。印は外すと行ごと消えるので、12/18 の本番では mw_buy に1行も残っていなかった）
     ・Amazon の注文（channel='amazon'・kind='sale'）で、状態が発送済み（Shipped）のもの
     ・キャンセル・返送（removal）・MCF（kind='mcf'・出品者注文番号が PJ-）は入れない。eBay で売れた分も入れない
   まとめ方：同じ ASIN・同じ仕入日（・同じ状態・同じ仕入原価）を1件にして、その下に注文を並べる。
   返すもの：購入者の情報と注文番号は返さない（中では注文番号で数えるが、外へ出す形には入れない）。
   値段はどれも1個あたり・税込（円）。
     売れた値段 … 注文の明細の金額（ItemPrice・税込）÷ 個数
     手数料     … 販売手数料＋FBA（＋販売手数料の消費税）。実額（Amazon の売上明細）が無ければ計算値：
                    'estimate' Amazon の見積もり（mw_amz の fee_ref／fee_base を率に直す・FBA は見積もりの額）
                    'guess'    手数料の目安（shared/mwfee.js・⚙の率と FBA）
     仕入原価   … SKU の仕入原価（5番目・税込）
     差額       … 売れた値段 − 手数料 − 仕入原価 */
(function (root) {
  "use strict";
  var MF = (function () {
    if (root.PJ_MWFEE) return root.PJ_MWFEE;
    try { return require("./mwfee.js"); } catch (e) { return null; }
  })();
  var SINCE0 = "2026-10-15";             // リストを始めた日（since を渡さないとき）
  var TAX_PCT = 10;                       // 販売手数料の消費税（mwFeeAt と同じ）
  var MARK_DAYS = 7;                      // 印を付けた日の何日前からの仕入日を MW の仕入れとみなすか

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function str(v) { return v === undefined || v === null ? "" : String(v); }
  function okDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(str(v)); }
  /* 日本時間の日付（YYYY-MM-DD）。 */
  function jstDay(iso) {
    var t = Date.parse(str(iso));
    if (!isFinite(t)) return "";
    return new Date(t + 9 * 3600000).toISOString().slice(0, 10);
  }
  /* since（YYYY-MM-DD・日本時間の0時）→ UTC の ISO。 */
  function sinceIso(day) {
    var d = okDay(day) ? day : SINCE0;
    return new Date(Date.parse(d + "T00:00:00+09:00")).toISOString();
  }
  /* SKU の頭（mwgame-… など）。 */
  function skuHead(sku) { return str(sku).split("-")[0].toLowerCase(); }
  /* SKU の2番目（仕入日 8桁）と5番目（仕入原価）。skus に行が無いときの控え。 */
  function skuParts(sku) {
    var p = str(sku).split("-");
    var d = /^\d{8}$/.test(p[1] || "") ? (p[1].slice(0, 4) + "-" + p[1].slice(4, 6) + "-" + p[1].slice(6, 8)) : "";
    var c = /^\d+$/.test(p[4] || "") ? Number(p[4]) : 0;
    return { day: d, cost: c, cond: /^N$/i.test(p[2] || "") ? "new" : (p[2] ? "used" : "") };
  }
  function isMwSku(s) {
    if (str(s.buy_src) === "mw") return true;
    var h = str(s.prefix).toLowerCase() || skuHead(s.seller_sku);
    return /^mw(game|hobby)/.test(h) || /^mw(game|hobby)/.test(skuHead(s.seller_sku));
  }
  /* 種類（LP に出す短い呼び名）。名前に「ぬいぐるみ」があればそれを先に。 */
  var KIND = { NS: "Switch", SW: "Switch", NS2: "Switch 2", NS2H: "Switch 2", NSHD: "Switch 本体・周辺機器",
               P5: "PS5", PS5: "PS5", P4: "PS4", PS4: "PS4", P3: "PS3", "3DS": "3DS", PV: "PS Vita",
               XB: "Xbox", XBX: "Xbox", WIN: "PC", PCC: "PC", ETC_G: "ゲーム周辺機器",
               figure: "フィギュア", FIG: "フィギュア", GF: "フィギュア", b2cchara_figure: "フィギュア",
               plasticmodel: "プラモデル", plushtoy: "ぬいぐるみ" };
  function kindOf(kishu, name, prefix) {
    if (/ぬいぐるみ|ヌイグルミ|プラッシュ/.test(str(name))) return "ぬいぐるみ";
    var k = KIND[str(kishu)];
    if (k) return k;
    var h = str(prefix).toLowerCase().replace(/^mw/, "");
    if (h === "game") return "ゲーム";
    if (h === "hobby") return "フィギュア";
    if (h === "toy") return "おもちゃ";
    return "そのほか";
  }
  /* ⚙（ui.settings）→ 手数料の目安の設定（worker の mwNtFeeOpt と同じ）。 */
  function feeOptOf(st) {
    var o = st || {};
    return { feeGame: o.mwAmzFeeGame, feeHobby: o.mwAmzFeeHobby, feeOther: o.amzFeeRate,
             shipS: o.mwFbaShipS, storeS: o.mwFbaStoreS, shipM: o.mwFbaShipM, storeM: o.mwFbaStoreM,
             shipL: o.mwFbaShipL, storeL: o.mwFbaStoreL,
             fbaGame: o.mwAmzFbaGame, fbaHobby: o.mwAmzFbaHobby, fbaOther: o.amzFbaFee,
             sizeGame: o.mwFbaSizeGame, sizeHobby: o.mwFbaSizeHobby };
  }
  /* 1個あたりの手数料（計算値）。fee は Amazon の見積もり（mw_amz の行）。 */
  function feeCalc(sold, fee, kishu, opt) {
    var p = Math.round(num(sold));
    if (!(p > 0)) return null;
    var f = fee || {};
    var base = Math.round(num(f.fee_base)), ref0 = Math.round(num(f.fee_ref));
    if (base > 0 && ref0 > 0) {
      var rate = ref0 / base, ref = Math.round(p * rate), tax = Math.round(ref * TAX_PCT / 100);
      var fba = Math.round(num(f.fee_fba));
      var fbaSrc = "estimate";
      if (!(fba > 0) && MF) {
        var g0 = MF.guess({ kishu: kishu, price: p, size_tier: f.size_tier }, opt);
        fba = g0 ? g0.fba : 0; fbaSrc = "guess";
      }
      return { fee: ref + fba + tax, src: "estimate", ref: ref, fba: fba, tax: tax,
               rate: Math.round(rate * 1000) / 10, fba_src: fbaSrc, at: jstDay(f.fee_at) };
    }
    if (!MF) return null;
    var g = MF.guess({ kishu: kishu, price: p, size_tier: f.size_tier }, opt);
    if (!g) return null;
    return { fee: g.fee, src: "guess", ref: g.ref, fba: g.fba, tax: g.tax, rate: g.rate, fba_src: "guess", at: "" };
  }
  /* 実額（Amazon の売上明細・amz.fin.last の行）から、注文番号 → SKU → {sold, fee, qty}。
     いまは Finances の権限が無く（403）たいてい空。読めた行だけ使う。 */
  function finMapOf(fin) {
    var out = {};
    var rows = (fin && Array.isArray(fin.rows)) ? fin.rows : [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || !r.ok || !r.fin) continue;
      var ships = r.fin.ship || [];
      for (var j = 0; j < ships.length; j++) {
        var items = ships[j].items || [];
        for (var k = 0; k < items.length; k++) {
          var it = items[k], q = Math.max(1, num(it.qty));
          var sold = 0, fee = 0;
          (it.charges || []).forEach(function (c) { if (/^(Principal|Tax)$/i.test(str(c.type))) sold += num(c.amt); });
          (it.fees || []).forEach(function (c) { fee += -num(c.amt); });
          (it.promos || []).forEach(function (c) { sold += num(c.amt); });
          var key = str(r.id) + "|" + str(it.sku);
          var o = out[key] || { sold: 0, fee: 0, qty: 0 };
          o.sold += sold; o.fee += fee; o.qty += q;
          out[key] = o;
        }
      }
      /* 返金があった注文は実額にしない（売れた値段が変わる）。 */
      if ((r.fin.refund || []).length) for (var x in out) if (x.indexOf(str(r.id) + "|") === 0) out[x].refund = 1;
    }
    return out;
  }
  /* 対象の注文か（状態と種類）。 */
  function orderUse(o) {
    if (str(o.channel || "amazon") !== "amazon") return { ok: false, why: "eBay" };
    var kind = str(o.kind) || "sale";
    if (kind === "mcf" || /^PJ-/i.test(str(o.seller_order_id))) return { ok: false, why: "MCF" };
    if (kind !== "sale") return { ok: false, why: "返送" };
    if (o.sales_channel && !/^Amazon\.co\.jp$/i.test(str(o.sales_channel))) return { ok: false, why: "返送" };
    var st = str(o.status);
    if (/^Canceled$/i.test(st)) return { ok: false, why: "キャンセル" };
    if (!/^Shipped$/i.test(st)) return { ok: false, why: "未発送" };
    if (!(num(o.qty) > 0)) return { ok: false, why: "キャンセル" };
    return { ok: true };
  }

  /* 本体。d = { skus, orders, buy, amz, jan_map, stock, img, settings, fin, since, at }。
     返り値の rows／skipped には注文番号も購入者の情報も入れない。
     need_amount（注文番号つき）は pj-sync の中だけで使う（金額の読み直し）。外には出さない。 */
  function build(d) {
    d = d || {};
    var since = okDay(d.since) ? d.since : SINCE0;
    var sinceAt = sinceIso(since);
    var opt = feeOptOf(d.settings);
    var fin = finMapOf(d.fin);
    /* ASIN → JAN（mw_buy・mw_amz・jan_map の順）。 */
    var janOf = {}, buyAt = {}, nameOf = {}, buyName = {}, kishuOf = {}, feeOf = {}, imgOf = {}, stockOf = {};
    (d.stock || []).forEach(function (s) {
      var j = str(s.jan); if (!j) return;
      var o = stockOf[j] || (stockOf[j] = {});
      if (!o.name && s.name) o.name = str(s.name);
      if (!o.kishu && s.kishu) o.kishu = str(s.kishu);
      if (!o.cond && s.cond) o.cond = str(s.cond);
      if (s.first_at && (!o.first || str(s.first_at) < o.first)) o.first = str(s.first_at);
    });
    (d.jan_map || []).forEach(function (r) { var a = str(r.asin); if (a && r.jan && !janOf[a]) janOf[a] = str(r.jan); });
    (d.amz || []).forEach(function (r) {
      var a = str(r.asin); if (!a) return;
      if (r.jan) janOf[a] = str(r.jan);
      if (r.name && !nameOf[a]) nameOf[a] = str(r.name);
      if (!feeOf[a] || (num(r.fee_ref) > 0 && !(num(feeOf[a].fee_ref) > 0))) feeOf[a] = r;
    });
    (d.buy || []).forEach(function (b) {
      var a = str(b.asin);
      if (!a) { for (var x in janOf) if (janOf[x] === str(b.jan)) { a = x; break; } }
      if (!a) return;
      janOf[a] = str(b.jan) || janOf[a];
      var t = str(b.created_at || b.at);
      if (!buyAt[a] || (t && t < buyAt[a])) buyAt[a] = t || "0";
      if (b.name) buyName[a] = str(b.name);
      if (b.kishu) kishuOf[a] = str(b.kishu);
    });
    (d.img || []).forEach(function (r) { var j = str(r.jan); if (j && r.url && !imgOf[j]) imgOf[j] = str(r.url); });
    var skuBy = {};
    (d.skus || []).forEach(function (s) { skuBy[str(s.seller_sku)] = s; });

    /* その SKU が MW で仕入れた品か。 */
    function mwSku(s, asin) {
      if (isMwSku(s)) return "sku";
      var t = buyAt[asin];
      if (!t) return "";
      var day = str(s.purchased_on) || skuParts(s.seller_sku).day;
      var from = jstDay(t === "0" ? "" : t);
      if (!from) return "buy";
      var lim = new Date(Date.parse(from + "T00:00:00Z") - MARK_DAYS * 86400000).toISOString().slice(0, 10);
      return (!day || day >= lim) ? "buy" : "";
    }
    /* 印も SKU の印も無い品：JAN が仕入日より前から MW の在庫CSV にあれば、MW で仕入れたとみなす（推定）。 */
    function mwStock(s, asin) {
      var jan = str(s.jan) || janOf[asin] || "";
      var st = stockOf[jan];
      var day = str(s.purchased_on) || skuParts(s.seller_sku).day;
      if (!jan || !st || !st.first || !day) return "";
      var first = jstDay(st.first);
      return (first && first <= day) ? "mw_stock" : "";
    }

    var groups = {}, order = [], skipped = [], needAmt = [], seen = {};
    var cnt = { orders: 0, mw: 0, not_mw: 0, cancel: 0, removal: 0, mcf: 0, unshipped: 0, ebay: 0, old: 0, dup: 0 };
    (d.orders || []).forEach(function (o) {
      if (str(o.ordered_at) < sinceAt) { cnt.old++; return; }
      var u = orderUse(o);
      if (!u.ok) {
        if (u.why === "キャンセル") cnt.cancel++; else if (u.why === "返送") cnt.removal++;
        else if (u.why === "MCF") cnt.mcf++; else if (u.why === "eBay") cnt.ebay++; else cnt.unshipped++;
        return;
      }
      var key0 = str(o.order_id) + "|" + str(o.line_id) + "|" + str(o.sku);
      if (seen[key0]) { cnt.dup++; return; }
      seen[key0] = 1;
      var sku = str(o.sku), s = skuBy[sku] || { seller_sku: sku, asin: o.asin };
      var asin = str(s.asin || o.asin);
      var how = mwSku(s, asin) || mwStock(s, asin);
      if (!how) { cnt.not_mw++; return; }
      cnt.orders++; cnt.mw++;
      var srcName = how === "sku" ? "sku" : (how === "buy" ? "mw_buy" : "mw_stock");
      cnt["src_" + srcName] = (cnt["src_" + srcName] || 0) + 1;
      var sp = skuParts(sku);
      var jan = str(s.jan) || janOf[asin] || "";
      var st = stockOf[jan] || {};
      var kishu = kishuOf[asin] || st.kishu || "";
      /* 商品名は日本語を先に：印の控え → MW の行（日本語）→ Amazon（英語のこともある）→ SKU の題。 */
      var name = buyName[asin] || st.name || nameOf[asin] || str(s.title) || "";
      var bought = str(s.purchased_on) || sp.day;
      var cost = Math.round(num(s.cost)) || sp.cost;
      var cond = str(s.cond) || sp.cond || "new";
      var qty = Math.max(1, Math.round(num(o.qty)));
      var base = { asin: asin, jan: jan, src: srcName, name: name, kind: kindOf(kishu, name, s.prefix || skuHead(sku)),
                   cond: cond === "new" ? "新品" : "中古", bought_on: bought, ordered_on: jstDay(o.ordered_at), qty: qty };
      var why = [];
      if (!(cost > 0)) why.push("SKU に仕入原価が入っていません");
      if (!bought) why.push("SKU から仕入日が読めません");
      var f = fin[str(o.order_id) + "|" + sku];
      var sold = 0, fee = null, feeSrc = "";
      if (f && !f.refund && f.qty > 0 && f.sold > 0) {
        sold = Math.round(f.sold / f.qty);
        fee = { fee: Math.round(f.fee / f.qty), src: "actual" };
        feeSrc = "actual";
      } else {
        var amt = num(o.amount);
        if (amt > 0) sold = Math.round(amt / qty);
        else {
          why.push("売れた値段が分かりません（注文の金額がまだ読めていません）");
          needAmt.push(str(o.order_id));
        }
        if (sold > 0) {
          fee = feeCalc(sold, feeOf[asin], kishu, opt);
          if (!fee) why.push("手数料が出せません（Amazon の見積もりも目安も出せない）");
          else feeSrc = fee.src;
        }
      }
      if (why.length) { skipped.push(Object.assign(base, { why: why.join("・") })); return; }
      var key = [asin, bought, cond, cost].join("|");
      var g = groups[key];
      if (!g) {
        g = groups[key] = { asin: asin, jan: jan, name: name, kind: base.kind, cond: base.cond,
                            bought_on: bought, cost: cost, src: srcName,
                            img_url: imgOf[jan] || "", orders: [] };
        order.push(key);
      }
      g.orders.push({ ordered_on: base.ordered_on, qty: qty, sold: sold, fee: fee.fee,
                      fee_src: feeSrc, diff: sold - fee.fee - cost });
    });
    var rows = order.map(function (k) {
      var g = groups[k];
      g.orders.sort(function (a, b) { return a.ordered_on < b.ordered_on ? -1 : (a.ordered_on > b.ordered_on ? 1 : 0); });
      g.qty = g.orders.reduce(function (a, o) { return a + o.qty; }, 0);
      g.diff_total = g.orders.reduce(function (a, o) { return a + o.diff * o.qty; }, 0);
      g.sold_last_on = g.orders.length ? g.orders[g.orders.length - 1].ordered_on : "";
      return g;
    });
    rows.sort(function (a, b) { return a.sold_last_on > b.sold_last_on ? -1 : (a.sold_last_on < b.sold_last_on ? 1 : 0); });
    return { ok: true, since: since, at: str(d.at), n: rows.length,
             units: rows.reduce(function (a, g) { return a + g.qty; }, 0),
             rows: rows, skipped: skipped, counts: cnt,
             note: "値段はどれも1個あたり・税込（円）。差額＝売れた値段−手数料−仕入原価。fee_src：actual 実額（Amazon の売上明細）／estimate Amazon の見積もりから計算／guess 手数料の目安（⚙）。src：sku SKU の印が MW／mw_buy「仕入れる」の印／mw_stock JAN が仕入日より前から MW の在庫CSV にある（推定）",
             need_amount: needAmt };
  }
  /* 外へ出す形（注文番号の控えを落とす。画像の在りか（pj-img の URL）も落とし、LP 用の写真の置き場に替える）。 */
  function publicOf(res, imgs) {
    var r = res || {};
    var have = imgs || {};
    return { at: r.at, since: r.since, n: r.n, units: r.units, note: r.note,
             rows: (r.rows || []).map(function (g) {
               return { asin: g.asin, jan: g.jan, src: g.src, name: g.name, kind: g.kind, cond: g.cond, bought_on: g.bought_on,
                        cost: g.cost, qty: g.qty, diff_total: g.diff_total, sold_last_on: g.sold_last_on,
                        img: have[g.asin] ? ("img/res/" + g.asin + ".jpg") : "",
                        orders: g.orders.map(function (o) { return { ordered_on: o.ordered_on, qty: o.qty, sold: o.sold, fee: o.fee, fee_src: o.fee_src, diff: o.diff }; }) };
             }),
             skipped: (r.skipped || []).map(function (s) {
               return { asin: s.asin, jan: s.jan, src: s.src, name: s.name, kind: s.kind, cond: s.cond, bought_on: s.bought_on,
                        ordered_on: s.ordered_on, qty: s.qty, why: s.why };
             }) };
  }
  /* 読む SQL（pj-sync と Actions で同じもの）。since は YYYY-MM-DD だけ受ける。 */
  function sqlOf(since) {
    var at = sinceIso(since).replace(/[^0-9TZ:.\-]/g, "");
    var od = "(SELECT DISTINCT asin FROM orders WHERE channel='amazon' AND ordered_at>='" + at + "' AND COALESCE(asin,'')<>'')";
    var jn = "(SELECT jan FROM mw_amz WHERE asin IN " + od + " UNION SELECT jan FROM jan_map WHERE asin IN " + od
      + " UNION SELECT jan FROM mw_buy WHERE asin IN " + od
      + " UNION SELECT jan FROM skus WHERE asin IN " + od + " AND COALESCE(jan,'')<>'')";
    return {
      orders: "SELECT order_id, line_id, sku, asin, cond, qty, amount, ordered_at, status, kind, sales_channel, seller_order_id FROM orders WHERE channel='amazon' AND ordered_at>='" + at + "' LIMIT 20000",
      skus: "SELECT seller_sku, asin, cond, prefix, buy_src, jan, purchased_on, cost, title FROM skus WHERE asin IN " + od + " LIMIT 20000",
      buy: "SELECT jan, asin, name, kishu, cond, at, created_at FROM mw_buy LIMIT 20000",
      amz: "SELECT jan, asin, name, fee_ref, fee_fba, fee_base, fee_at, size_tier FROM mw_amz WHERE asin IN " + od + " LIMIT 20000",
      jan_map: "SELECT jan, asin FROM jan_map WHERE asin IN " + od + " LIMIT 20000",
      stock: "SELECT jan, MAX(name) AS name, MAX(kishu) AS kishu, MAX(cond) AS cond, MIN(created_at) AS first_at FROM mw_stock WHERE jan IN " + jn + " GROUP BY jan LIMIT 20000",
      img: "SELECT jan, url FROM mw_img WHERE pos=0 AND ok=1 AND COALESCE(url,'')<>'' AND jan IN " + jn + " LIMIT 20000",
      state: "SELECT k, v FROM sync_state WHERE k IN ('ui.settings','amz.fin.last')",
    };
  }
  /* sync_state の行 → settings と fin。 */
  function stateOf(rows) {
    var out = { settings: {}, fin: null };
    (rows || []).forEach(function (r) {
      try {
        if (r.k === "ui.settings") { var v = JSON.parse(r.v || "{}"); out.settings = v.settings || v; }
        if (r.k === "amz.fin.last") out.fin = JSON.parse(r.v || "null");
      } catch (e) {}
    });
    return out;
  }
  var API = { build: build, publicOf: publicOf, sqlOf: sqlOf, stateOf: stateOf, feeCalc: feeCalc, feeOptOf: feeOptOf,
              finMapOf: finMapOf, orderUse: orderUse, kindOf: kindOf, isMwSku: isMwSku, skuParts: skuParts,
              jstDay: jstDay, sinceIso: sinceIso, okDay: okDay, SINCE0: SINCE0, MARK_DAYS: MARK_DAYS };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_MWRES = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
