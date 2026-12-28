/* 日本語の商品名にある「版」を英題に入れる決まり（8.254・12/27 カジの依頼）。画面と試験・pj-sync が**この1か所**を使う。
   ・版の言葉だけを見る。特典だけを指す「初回限定特典（付き）」「数量限定特典」は版にしない
   ・商品名そのものに入っている言葉（マリオカート8 デラックス など）は版にしない（「デラックス」だけでは見ない）
   ・同じ英題かは、大文字小文字・記号・空白を見ないで比べる */
(function (root) {
  "use strict";
  /* 特典の言葉が続く「限定」は、特典の話（版の話ではない）。 */
  var NOT_BONUS = "(?![\\s・の]*(?:封入|購入|予約|早期|店舗|オリジナル|ダウンロード|DL)?\\s*(?:特典|ボーナス|グッズ|DLC|コード|価格|セール))";
  /* 先に細かい版を見る（「コレクターズエディション（初回限定版）」は Collector's Edition）。 */
  var RULES = [
    [/コレクターズ[\s・]*(?:エディション|ボックス|BOX|版)|collector'?s\s+(?:edition|box)/i, "Collector's Edition"],
    [/豪華版|デラックス[\s・]*(?:エディション|版)|deluxe\s+edition/i, "Deluxe Edition"],
    [/スペシャル[\s・]*エディション|special\s+edition/i, "Special Edition"],
    [/プレミアム[\s・]*エディション|premium\s+edition/i, "Premium Edition"],
    /* 12/28（カジの依頼）廉価版の「Best Price」。 */
    [/best\s*price(?!\s*guarantee)|ベスト[\s・]*プライス/i, "Best Price Edition"],
    [/日本限定版/, "Japan Limited Edition"],
    [new RegExp("限定版(?![\\s・の]*(?:では|じゃ)ない)|特装版|(?:初回生産限定|完全生産限定|限定生産|初回限定|数量限定)" + NOT_BONUS + "|リミテッド[\\s・]*エディション|limited\\s+edition", "i"), "Limited Edition"]
  ];
  /* 商品名そのものに版の言葉が入っている品（ここに足す）。この言葉を外してから版を見る。 */
  var NAMES = [/マリオカート\s*8\s*デラックス/g, /U\s*デラックス/g, /Wii\s*デラックス/g];
  /* 英題にその版が書いてあるか（書き方の違いは同じとみなす）。 */
  var HAS = {
    "Collector's Edition": /\bcollector'?s?\b/i,
    "Deluxe Edition": /\bdeluxe\s+(?:edition|ver)/i,
    "Special Edition": /\bspecial\s+(?:edition|box|pack)\b/i,
    "Premium Edition": /\bpremium\s+(?:edition|box)\b/i,
    "Japan Limited Edition": /\blimited\b/i,
    "Best Price Edition": /\bbest\s+price\s+edition\b/i,
    /* 特装版などは Special Edition と書いてある英題もあるので、それも版が書いてあるとみなす（重ねない）。 */
    "Limited Edition": /\blimited\b|\bspecial\s+edition\b|\bfirst\s+(?:press|print|production)\b|\bcollector'?s?\b/i
  };
  /* 英題の中の版の書き方（まとめて動かすとき用）。 */
  var PHRASE = /\s*[-–:(\[]?\s*((?:japan\s+)?(?:first\s+(?:press|print|production)\s+)?(?:limited|deluxe|special|premium|best\s+price|collector'?s)\s+edition)\s*[)\]]?\s*$/i;

  function nfkc(s) { var t = String(s === null || s === undefined ? "" : s); try { t = t.normalize("NFKC"); } catch (e) { /* そのまま */ } return t; }
  /* 日本語の商品名 → 版の英語（無ければ ''）。 */
  function editionOf(ja) {
    var t = nfkc(ja);
    for (var k = 0; k < NAMES.length; k++) t = t.replace(NAMES[k], " ");
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(t)) return RULES[i][1];
    return "";
  }
  function has(en, ed) { return !ed || !!(HAS[ed] && HAS[ed].test(String(en || ""))); }
  /* 英語の商品名の終わりに版が書いてあれば外す。{ name, ed }（ed＝名前のすぐ後ろに置く版。'' なら足さない）。 */
  function split(name, ed) {
    var n = String(name || "").trim();
    if (!ed) return { name: n, ed: "" };
    var m = PHRASE.exec(n);
    if (m && m.index > 0 && has(m[1], ed))
      return { name: n.slice(0, m.index).trim(), ed: (ed === "Japan Limited Edition") ? ed : m[1].replace(/\s+/g, " ") };
    return { name: n, ed: has(n, ed) ? "" : ed };
  }
  /* 日本語に版があるのに英題に無ければ、その版（出品を止める理由に使う）。 */
  function missing(ja, en) { var ed = editionOf(ja); return (ed && !has(en, ed)) ? ed : ""; }
  /* 英題を比べる形（大文字小文字・記号・空白を見ない）。 */
  function key(en) { return nfkc(en).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); }

  var API = { editionOf: editionOf, has: has, split: split, missing: missing, key: key };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_EDITION = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
