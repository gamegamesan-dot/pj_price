/* アメリカの関税が高い種類の決まり — 8.127（カジの依頼・2026-11-30）
   画面（index.html）と pj-sync（Worker）と試験が、この1ファイルを読む。

   ポーチ類（eBay カテゴリ 171831・中国製の布製ケース）は、アメリカの関税が約55%かかる。
   いつもの売値のままでは赤字になるので、種類ごとに次の3つを決める。
     ① 配送ポリシー … その種類の専用のもの（アメリカの送料を高くしてある）
     ② 値付け       … 「（アメリカの送料 ＋ 値上げ分）×（1 − eBay の手数料率）≧ 売値 × 関税率 ＋ 手数料」を満たす売値にする
                       値上げ分＝いつもの売値（pj の式の売値）に足すぶん
                       eBay の手数料率＝pj の値付けの「落札手数料＋国際手数料」（既定 13.6%＋1.35%＝14.95%）。
                       呼ぶ側が渡す（8.129・カジの依頼：送料と値上げ分にも eBay の手数料がかかる）
     ③ 満たせない   … 出品しない（値上げした売値が相場の上限を超える など）

   表（⚙ dutyKinds）：1行＝ カテゴリ番号|配送ポリシー名|アメリカの送料($)|関税率(%)|手数料($)
     初期値  171831|W2000-MW-POUCH|25|55|3
   ・**初期値に、⚙に書いた行を重ねる**（同じカテゴリ番号の行は⚙が勝つ。書いていない初期値は残る）
   ・関税率を 0 にした行は「その種類は決まりなし」（初期値を止めたいとき）

   値上げ分の式（r＝関税率・G＝アメリカの送料・c＝手数料($)・e＝eBay の手数料率・P0＝いつもの売値）
     (G ＋ up) × (1 − e) ≧ (P0 ＋ up) × r ＋ c   →   up ≧ (P0 × r ＋ c − G × (1 − e)) ÷ (1 − e − r)
     例：P0 $48.81・G $25・r 55%・c $3・e 14.95% → up $28.70・売値 $77.51
     1 − e − r が 0.01 以下のときは、どんな売値でも満たせない（priceOf は 0・check は ok:false）。 */
(function (root) {
  "use strict";
  function s(v) { return (v === null || v === undefined) ? "" : String(v); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  var DEF = "171831|W2000-MW-POUCH|25|55|3";
  var RATE_MAX = 95;                      // これより高い率は受けない（式が成り立たない）

  /* 表を読む。返り：{ カテゴリ番号: { cat, policy, ship, rate（0〜0.95）, fee } } */
  function parse(text) {
    var out = {};
    var read = function (t) {
      var lines = s(t).split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var a = lines[i].split("|");
        var cat = s(a[0]).replace(/\D/g, "");
        if (!cat || s(a[0]).trim().charAt(0) === "#") continue;
        var rate = num(s(a[3]).replace(/[%％\s]/g, ""));
        if (!(rate > 0)) { delete out[cat]; continue; }        // 0＝この種類は決まりなし
        if (rate > RATE_MAX) continue;
        out[cat] = { cat: cat, policy: s(a[1]).trim().slice(0, 60),
                     ship: Math.max(0, num(a[2])), rate: rate / 100, fee: Math.max(0, num(a[4])) };
      }
    };
    read(DEF);
    read(text);
    return out;
  }
  function norm(v) { return s(v).trim().toLowerCase(); }
  function ofCat(rules, cat) {
    var c = s(cat).replace(/\D/g, "");
    return (c && rules && rules[c]) ? rules[c] : null;
  }
  function ofPolicy(rules, name) {
    var n = norm(name);
    if (!n || !rules) return null;
    for (var k in rules) if (Object.prototype.hasOwnProperty.call(rules, k) && norm(rules[k].policy) === n) return rules[k];
    return null;
  }
  function samePolicy(rule, name) { return !!rule && !!norm(rule.policy) && norm(rule.policy) === norm(name); }
  function ceil2(v) { return Math.ceil(num(v) * 100 - 1e-9) / 100; }
  /* eBay の手数料率（0〜0.5）。おかしな値は 0。 */
  function feeOf(e) { var x = num(e); return (x > 0 && x < 0.5) ? x : 0; }
  /* どんな売値でも満たせないか（1 − e − r が小さすぎる）。 */
  function never(rule, e) { return !!rule && (1 - feeOf(e) - rule.rate) <= 0.01; }
  /* いつもの売値 p0 に足す値上げ分（$）。満たせないときは -1。 */
  function upOf(rule, p0, e) {
    if (!rule || !(num(p0) > 0)) return 0;
    var r = rule.rate, f = feeOf(e);
    if (!(r > 0) || r >= 1) return 0;
    if (never(rule, f)) return -1;
    return Math.max(0, (num(p0) * r + rule.fee - rule.ship * (1 - f)) / (1 - f - r));
  }
  /* 決まりを満たす売値（$・セント切り上げ）。決まりが無ければ p0 のまま。満たせないときは 0。 */
  function priceOf(rule, p0, e) {
    if (!rule || !(num(p0) > 0)) return num(p0);
    var up = upOf(rule, p0, e);
    if (up < 0) return 0;
    return ceil2(num(p0) + up);
  }
  /* その売値が決まりを満たすか。返り：{ ok, up, need, have, never }
     need＝売値×率＋手数料・have＝（送料＋値上げ分）×（1 − eBay の手数料率） */
  function check(rule, price, p0, e) {
    var p = num(price), b = num(p0), f = feeOf(e);
    if (!rule) return { ok: true, up: 0, need: 0, have: 0, never: false };
    var up = Math.max(0, p - b);
    var need = p * rule.rate + rule.fee, have = (rule.ship + up) * (1 - f);
    var nv = never(rule, f);
    return { ok: !nv && p > 0 && have + 0.005 >= need, up: Math.round(up * 100) / 100,
             need: Math.round(need * 100) / 100, have: Math.round(have * 100) / 100, never: nv };
  }
  function pct(x) { return Math.round(num(x) * 10000) / 100; }
  function text(rule, e) {
    if (!rule) return "";
    return "（アメリカの送料 $" + rule.ship + "＋値上げ分）×（1−eBay の手数料 " + pct(feeOf(e)) + "%）≧ 売値×"
      + Math.round(rule.rate * 1000) / 10 + "%＋$" + rule.fee;
  }

  var API = { DEF: DEF, RATE_MAX: RATE_MAX, parse: parse, ofCat: ofCat, ofPolicy: ofPolicy,
              samePolicy: samePolicy, upOf: upOf, priceOf: priceOf, check: check, text: text,
              feeOf: feeOf, never: never };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_DUTYRULE = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
