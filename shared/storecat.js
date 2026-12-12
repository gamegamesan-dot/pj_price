/* eBay ストア（play-japan）のストアカテゴリの振り分け — 8.214（カジの依頼・2026-12-11）
   画面（index.html の CSV の StoreCategory 列・スマホで出品）と pj-sync（proxy-sync/worker.js の
   AddFixedPriceItem／AddItem と、今の出品の見回り・振り分け「store look／store fix N」）の**両方**で使うので、
   決まりはこの1ファイルだけに置く（pricing.js・mwfee.js と同じ決まり）。

   目的：今はほぼ全部が「Other items（未分類）」。ストアの店頭で機種ごとに見られるようにする。

   使うストアカテゴリ（Seller Hub で作成済み・StoreCategoryID）
     Videogames > Switch       27180643012
     Videogames > Switch 2     54855579012
     Videogames > PS5          54855580012
     Videogames > PS4          5858933012
     Videogames > 3DS          3855291012
     Videogames > Other Games  54855581012
     Videogames > Accessories  3859910012（8.214 の続き・12/12）
     Figures                   3210253012
     Arcade Parts              54855582012（トップ階層）
   ほかの古いカテゴリ（PS3・Wii など）は使わない。

   振り分け（上から順に、最初に当たったもの）
     1. eBay カテゴリが Video Games（139973）
        ・タイトルに「Switch 2」（大文字小文字・空白は問わない。「1-2-Switch」「1-2 Switch」は違う）→ Switch 2
          （Platform が「Nintendo Switch 2」のときも Switch 2）
        ・Platform が Nintendo Switch／Nintendo Switch Lite → Switch
        ・Platform が Sony PlayStation 5 → PS5／Sony PlayStation 4 → PS4／Nintendo 3DS → 3DS
        ・Platform が空のときだけ、タイトルの機種名で決める（カタログ出品など Platform を持たない行）
        ・それ以外 → Other Games
     2. アーケードのパーツ（三和電子・セイミツ工業などのボタン・レバー・レバーボール・スティック）→ Arcade Parts
        タイトル・ブランド・SKU と eBay カテゴリ（Replacement Parts・Arcade）で決める。
        確かでないもの（メーカー名だけ・部品の語だけ・カテゴリだけ）は振り分けない（unsure＝一覧で報告）
     3. フィギュア（eBay カテゴリが Animation Art & Merchandise 配下・Action Figures など、
        Toys & Hobbies:Models & Kits:Figures（262324）も）→ Figures
     4. ゲームの周辺機器（eBay カテゴリ 171831 Bags, Skins & Travel Cases／117042 Controllers & Attachments／
        171837 Screen Protectors／171858 Chargers & Charging Docks／171814 Cables & Adapters／171821 Headsets）→ Accessories
        （8.214 の続き・カジの依頼・12/12。アーケードのパーツの決まりのほうが先）
     5. それ以外 → 触らない（key ''）。108857・139971・180506・747 なども今のまま触らない

   classify(x) … x = { cat, catPath, title, platform, brand, sku }
                 返り { key, id, name, why, unsure }（key '' は触らない。unsure は迷ったもの） */
(function (root) {
  "use strict";
  var IDS = {
    switch2: "54855579012", "switch": "27180643012", ps5: "54855580012", ps4: "5858933012",
    "3ds": "3855291012", othergame: "54855581012", figure: "3210253012", arcade: "54855582012",
    accessory: "3859910012"
  };
  var NAMES = {
    switch2: "Videogames > Switch 2", "switch": "Videogames > Switch", ps5: "Videogames > PS5",
    ps4: "Videogames > PS4", "3ds": "Videogames > 3DS", othergame: "Videogames > Other Games",
    figure: "Figures", arcade: "Arcade Parts", accessory: "Videogames > Accessories"
  };
  var GAME_CAT = "139973";
  /* pj の出品で使うフィギュアのカテゴリ（CSV の型・8.33）。カテゴリの道筋が分からないときに使う。 */
  var FIG_CATS = { "261068": 1, "261055": 1, "262324": 1 };
  /* ゲームの周辺機器のカテゴリ（8.214 の続き・12/12）。番号だけで決める（CSV の行は道筋を持たないことがある）。 */
  var ACC_CATS = { "171831": 1, "117042": 1, "171837": 1, "171858": 1, "171814": 1, "171821": 1 };
  var FIG_PATH = /Animation Art\s*&(?:amp;)?\s*Merchandise|Action Figures/i;
  var ARC_PATH = /Replacement Parts|Arcade/i;
  var ARC_BRAND = /\b(?:sanwa|seimitsu)\b|三和|セイミツ/i;
  var ARC_PART = /\b(?:push ?buttons?|buttons?|levers?|joysticks?|sticks?|ball ?tops?|bat ?tops?|balltop|battop|microswitch(?:es)?|restrictor|jlf|jlw|jlx|obsf|obsc|obsn|obsj|ls-?\d{2}|ps-?\d{2}|gt-?y)\b|レバー|ボタン|レバーボール/i;

  function s(v) { return String(v == null ? "" : v).trim(); }
  /* タイトルに Switch 2 があるか（1-2-Switch・1-2 Switch は除く）。 */
  function isSwitch2(title) {
    var t = s(title).replace(/1\s*-\s*2\s*-?\s*switch/ig, " ");
    return /switch\s*2(?![\d.])/i.test(t);
  }
  function platKey(p) {
    var x = s(p).toLowerCase().replace(/\s+/g, " ");
    if (!x) return "";
    if (/switch\s*2/.test(x)) return "switch2";
    if (x === "nintendo switch" || x === "nintendo switch lite") return "switch";
    if (x === "sony playstation 5") return "ps5";
    if (x === "sony playstation 4") return "ps4";
    if (x === "nintendo 3ds") return "3ds";
    return "other";
  }
  /* Platform が空のときだけ使う：タイトルの機種名。 */
  function titleKey(t) {
    var x = s(t);
    if (/\b(?:PS5|PlayStation\s*5)\b/i.test(x)) return "ps5";
    if (/\b(?:PS4|PlayStation\s*4)\b/i.test(x)) return "ps4";
    if (/\b(?:New\s+)?(?:Nintendo\s+)?3DS\b/i.test(x) && !/\b2DS\b/i.test(x)) return "3ds";
    if (/\bSwitch\b/i.test(x)) return "switch";
    return "other";
  }
  function out(key, why, unsure) {
    return { key: key, id: key ? IDS[key] : "", name: key ? NAMES[key] : "", why: why || "", unsure: !!unsure };
  }
  function classify(x) {
    var o = x || {};
    var cat = s(o.cat), path = s(o.catPath), title = s(o.title), brand = s(o.brand), sku = s(o.sku);
    if (cat === GAME_CAT) {
      if (isSwitch2(title)) return out("switch2", "タイトルに Switch 2");
      var pk = platKey(o.platform);
      if (pk === "switch2") return out("switch2", "Platform が Switch 2");
      if (pk && pk !== "other") return out(pk, "Platform");
      if (!pk) {
        var tk = titleKey(title);
        if (tk !== "other") return out(tk, "Platform が空なのでタイトルの機種名");
      }
      return out("othergame", "Platform が上の機種でない");
    }
    var text = title + " " + brand + " " + sku;
    var hasBrand = ARC_BRAND.test(text), hasPart = ARC_PART.test(title), arcPath = ARC_PATH.test(path);
    if (hasBrand && hasPart) return out("arcade", "メーカー（三和・セイミツ）と部品の語");
    if (arcPath && (hasBrand || (hasPart && /arcade/i.test(title)))) return out("arcade", "カテゴリ（Replacement Parts）とタイトル");
    if (hasBrand || (arcPath && hasPart) || (/arcade/i.test(title) && hasPart))
      return out("", "アーケードのパーツかもしれない（確かでないので振り分けない）", true);
    if (FIG_CATS[cat] || FIG_PATH.test(path)) return out("figure", "カテゴリ（フィギュア）");
    if (ACC_CATS[cat]) return out("accessory", "カテゴリ（ゲームの周辺機器）");
    return out("", "対象外のカテゴリ");
  }
  var API = { IDS: IDS, NAMES: NAMES, GAME_CAT: GAME_CAT, FIG_CATS: FIG_CATS, ACC_CATS: ACC_CATS,
              isSwitch2: isSwitch2, platKey: platKey, titleKey: titleKey, classify: classify };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_STORECAT = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
