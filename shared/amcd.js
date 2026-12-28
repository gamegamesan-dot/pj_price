/* ================= amiibo と CD-GM（ゲーム音楽の CD）の決まり（8.253・12/27 カジの依頼）=================
   この2つの機種は、⚙「相場を見ずに出す」（mwNoGateOn）の対象外にし、次をぜんぶ満たす品だけを出す。
     ・相場（eBay の最安値・送料込み）を 7日以内に調べてある／出品が1件以上ある
     ・売値＋請求送料が相場の最安値の 115% 以内
     ・利益（関税・手数料・広告費を引いたあと。米国と基準の地帯の低いほう）がプラス
     ・MW の在庫 2点以上・出荷 4日以内・発売済み
     ・amiibo カードと BOX・パックは、カテゴリが決まるまで出さない
     ・CD は Artist を確かめた品だけ（⚙の表に JAN がある品。推測で入れない）
     ・⚙「amiibo・CD で出す品」にカジが選んだ JAN がある品だけ（12/28 カジの依頼。⚙「対象の機種」に入れると選んでいない品まで
       定期の出品で出るので、機種には入れない）。「JAN」だけなら写真の用意まで・「JAN,OK」で出品できる
   画面と pj-sync が**この1か所**を使う。ほかの機種の動きは変えない。 */
(function () {
  "use strict";
  var KINDS = { "amiibo": "amiibo", "cd-gm": "CD" };
  var CAT = { "amiibo": "182180", "CD": "176984" };
  /* 重さ（g）。def … Amazon の重さが無いときの**梱包込みの総重量**（12/28 カジの確認。⚙の梱包マージンも pack も足さない）。
     pack … Amazon の重さがあるときだけ足す梱包（⚙の梱包マージンの代わり）。2体以上・大型の amiibo は⚙の既定重量のまま（isBig）。 */
  var W = { "amiibo": { def: 250, pack: 100 }, "CD": { def: 200, pack: 60 } };
  var DEF = { mktDays: 7, minStock: 2, over: 1.15, shipMax: 4 };

  function norm(v) {
    var t = String(v === null || v === undefined ? "" : v);
    try { t = t.normalize("NFKC"); } catch (e) { /* そのまま */ }
    return t.trim();
  }
  function kindOf(kishu) { return KINDS[norm(kishu).toLowerCase()] || ""; }
  function num(v, d) { var n = Number(v); return (v === "" || v === null || v === undefined || !isFinite(n)) ? d : n; }
  function r2(v) { return Math.round(v * 100) / 100; }
  /* amiibo カード・BOX・パック */
  function isCard(name) { return /カード|\bcards?\b|\bbox\b|ボックス|パック/i.test(norm(name)); }
  /* 2体以上のセット・乗り物つきなど、1体の既定の重さを当てない品 */
  function isBig(name) { return /セット|エアライダー|&|＆/.test(norm(name)); }
  function weightDef(kishu, name) {
    var k = kindOf(kishu);
    if (!k || (k === "amiibo" && isBig(name))) return 0;
    return W[k].def;
  }
  function packOf(kishu) { var k = kindOf(kishu); return k ? W[k].pack : null; }
  /* 発送の総重量（g）。amzG … Amazon の重さ。amiibo・CD でない・既定を当てない品は 0。 */
  function weightOf(kishu, name, amzG) {
    var k = kindOf(kishu), a = Math.round(num(amzG, 0));
    if (!k) return 0;
    return a > 0 ? a + W[k].pack : weightDef(kishu, name);
  }

  /* ⚙の表（1行に「JAN,Artist」）から Artist を読む。無ければ ''。 */
  function artistOf(text, jan) {
    var j = String(jan || "").replace(/\D/g, ""), hit = "";
    if (j.length !== 13) return "";
    String(text || "").split(/\r?\n/).forEach(function (ln) {
      var m = /^\s*(\d{13})\s*[,，、\t]\s*(.+?)\s*$/.exec(ln);
      if (m && m[1] === j) hit = m[2];
    });
    return hit;
  }

  /* ⚙の表（1行に「JAN」か「JAN,OK」。後ろに「|英題|項目=値|項目=値…」で、カジが確かめた英題と Item Specifics）。
     { JAN: { st: "wait"（出品の OK 待ち）| "ok", title, specs } }。 */
  function pickRows(text) {
    var o = {};
    String(text || "").split(/\r?\n/).forEach(function (ln) {
      var a = ln.split("|"), m = /^\s*(\d{13})\s*(?:[,，、\t]\s*(\S*)\s*)?$/.exec(a[0]);
      if (!m) return;
      var sp = {};
      a.slice(2).forEach(function (t) { var i = t.indexOf("="); if (i > 0 && t.slice(i + 1).trim()) sp[t.slice(0, i).trim()] = t.slice(i + 1).trim(); });
      o[m[1]] = { st: /^ok$/i.test(norm(m[2])) ? "ok" : "wait", title: String(a[1] || "").trim(), specs: sp };
    });
    return o;
  }
  function pickInfo(text, jan) { return pickRows(text)[String(jan || "").replace(/\D/g, "")] || null; }
  function pickOf(text, jan) { var x = pickInfo(text, jan); return x ? x.st : ""; }

  /* 12/28（カジの依頼）相場に混ざった別の品を見分ける。name … MW の商品名（どのシリーズの amiibo か）、title … eBay の題。
     返り '' なら同じ品とみなす。それ以外は外す理由（smash … スマブラ版・series … 別のシリーズ・game … 別の作品の版・card … カードやタグ・part … 箱やケースだけ）。
     題に手がかりが無い出品は外さない。 */
  var SERIES = [["smash", /スマッシュ|スマブラ/, /\bsmash\b|\bssbu?\b/i], ["mario", /スーパーマリオ/, /\bsuper mario\b(?![^,]*\bsmash\b)[^,]*\bseries\b|\bmario (?:party|odyssey)\b/i],
    ["zelda", /ゼルダ/, /\bzelda\b[^,]*\bseries\b/i], ["kirby", /カービィ/, /\bkirby\b[^,]*\bseries\b/i], ["splatoon", /スプラトゥーン/, /\bsplatoon\b/i]];
  function mktOther(name, title) {
    var n = norm(name), t = norm(title), me = "", i;
    if (/\bnfc\b|\bcards?\b|\btags?\b|\bcoins?\b/i.test(t)) return "card";
    if (/\b(?:empty|box only|no figure|case for|protector|display stand)\b/i.test(t)) return "part";
    for (i = 0; i < SERIES.length; i++) if (SERIES[i][1].test(n)) { me = SERIES[i][0]; break; }
    if (!me) return "";
    if (me !== "smash" && SERIES[0][2].test(t)) return "smash";
    if (!SERIES.some(function (s) { return s[0] === me && s[2].test(t); }))
      for (i = 1; i < SERIES.length; i++) if (SERIES[i][0] !== me && SERIES[i][2].test(t)) return "series";
    if (/ティアーズ/.test(n) && !/\btears\b|\btotk\b/i.test(t)
      && /\b(?:twilight|ocarina|wind waker|skyward|majora|breath of the wild|botw|link's awakening)\b/i.test(t)) return "game";
    return "";
  }

  var WHY = {
    pick: "選んだ品ではありません（⚙「amiibo・CD で出す品」にある JAN だけ出します）", wait: "出品の OK 待ち（⚙「amiibo・CD で出す品」に「JAN,OK」と入れると出せます）",
    card: "amiibo カード・BOX はカテゴリが決まるまで出しません", stock: "MW の在庫が2点未満", ship: "出荷が4日を超える", pre: "予約品（発売前）",
    none: "相場をまだ調べていません", err: "相場を調べられませんでした", nomkt: "相場なし（eBay に出品がない）",
    old: "相場が7日より古い（調べ直し待ち）", noprice: "値段を出せません", high: "相場の115%を超える", loss: "利益が出ない",
    artist: "Artist を確かめていません（⚙「CD の Artist」に JAN と名前を入れると出せます）"
  };
  /* o … { kishu, name, stock, shipDays, pre, artist, pick（'ok'｜'wait'｜''）, mkt:{at,n,low,err}, price（いつもの売値）, ship（請求送料）, profitAt(商品代)→円, nowMs }
     返り { ok, k, why, price, total, pct, profit, low } */
  function judge(o) {
    o = o || {};
    var res = { ok: false, k: "", why: "", price: 0, total: 0, pct: 0, profit: null, low: 0 };
    var no = function (k, extra) { res.k = k; res.why = WHY[k] + (extra ? ("：" + extra) : ""); return res; };
    var kind = kindOf(o.kishu);
    if (kind === "amiibo" && isCard(o.name)) return no("card");
    if (o.pick !== "ok" && o.pick !== "wait") return no("pick");
    if (!(num(o.stock, 0) >= DEF.minStock)) return no("stock", "在庫 " + num(o.stock, 0) + "点");
    if (!(num(o.shipDays, 99) <= DEF.shipMax)) return no("ship");
    if (o.pre) return no("pre", String(o.pre));
    var m = o.mkt || {};
    if (m.err) return no("err", String(m.err).slice(0, 60));
    if (!m.at) return no("none");
    var low = num(m.low, 0);
    if (!(num(m.n, 0) > 0) || !(low > 0)) return no("nomkt");
    res.low = r2(low);
    var t = Date.parse(String(m.at)), now = num(o.nowMs, Date.now());
    if (!t || now - t > DEF.mktDays * 86400000) return no("old", "調べた日 " + String(m.at).slice(0, 10));
    var price = num(o.price, 0), ship = num(o.ship, 0);
    if (!(price > 0)) return no("noprice");
    res.price = r2(price); res.total = r2(price + ship); res.pct = Math.round(res.total / low * 100);
    if (Math.round(res.total * 100) > Math.floor(low * DEF.over * 100 + 1e-6)) return no("high", res.pct + "%");
    var pf = null;
    try { pf = typeof o.profitAt === "function" ? Number(o.profitAt(res.price)) : null; } catch (e) { pf = null; }
    if (pf === null || !isFinite(pf)) return no("noprice", "利益を出せません");
    res.profit = Math.round(pf);
    if (!(res.profit > 0)) return no("loss", "利益 ¥" + res.profit);
    if (kind === "CD" && !norm(o.artist)) return no("artist");
    if (o.pick === "wait") return no("wait");
    res.ok = true; res.k = "ok";
    return res;
  }

  var API = { KISHU: ["amiibo", "CD-GM"], CAT: CAT, W: W, DEF: DEF, WHY: WHY, kindOf: kindOf, isCard: isCard, isBig: isBig,
              weightDef: weightDef, weightOf: weightOf, packOf: packOf, artistOf: artistOf, pickRows: pickRows, pickInfo: pickInfo, pickOf: pickOf, mktOther: mktOther, judge: judge };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof globalThis !== "undefined") globalThis.PJ_AMCD = API;
})();
