/* バリエーション出品（1つの出品の中で、買い手に選択肢を選んでもらう形）の決まり（8.260・2027/1/1 カジの依頼）。
   画面と pj-sync が**この1か所**を使う。
   ・SKU は 出品が V-<日時10桁>、選択肢が V-<日時10桁>-<連番2桁>（E-／M-／W-／D-・せどりすとの SKU とぶつからない）
   ・使い道は2つ：
       color … 色違い（同じ品で、色や大きさだけが違う）。いつでも出せる
       diff  … 違うソフト（違う商品を1つの出品で選ばせる）。eBay の決まり（Search and browse manipulation policy）に
               「1つの出品で違う商品を選ばせるのは不可」とあるので、⚙ varDiffOk が入になるまで確かめ（Verify）まで
   ・eBay の決まり（Trading の書類）：1つの名前につき値は30まで・選択肢の組み合わせは重ねられない・選ぶ欄の名前は
     Item specifics の名前と同じにできない・作るときの数量は1以上・写真は1つにつき12枚まで（EPS） */
(function (root) {
  "use strict";
  var OPT_MIN = 2, OPT_MAX = 30, PIC_MAX = 12, NAME_MAX = 50, AXIS_MAX = 40, TITLE_MAX = 80, QTY_MAX = 999, SPEC_MAX = 65;
  var GAME_CAT = "139973";
  var KIND = { color: "色違い", diff: "違うソフト" };
  var SKU_RE = /^V-(\d{10})(?:-(\d{2}))?$/;
  var DIFF_WHY = "「違うソフト」は、⚙「違う商品をまとめる出品（eBay に確認済み）」が切のあいだは確かめまでです（eBay の決まりで、1つの出品で違う商品を選ばせるのは不可とされています）";

  function str(v) { return String(v === null || v === undefined ? "" : v); }
  function trim(v) { return str(v).replace(/\s+/g, " ").trim(); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  /* 名前を比べる形（全角半角・大文字小文字・空白の違いを見ない）。 */
  function key(v) { var t = trim(v); try { t = t.normalize("NFKC"); } catch (e) { /* そのまま */ } return t.toLowerCase(); }
  /* 日本語（かな・漢字・全角の記号）が入っているか。買い手に見える所は英語だけにする。 */
  function hasJa(v) { return /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(str(v)); }

  function skuOf(num, n) { return "V-" + str(num) + (n ? ("-" + pad2(+n || 0)) : ""); }
  /* 返り：{ num, n }（n＝0 は出品そのもの）。V- の形でなければ null。 */
  function skuParse(sku) {
    var m = SKU_RE.exec(trim(sku));
    return m ? { num: m[1], n: m[2] ? Number(m[2]) : 0 } : null;
  }
  /* 選ぶ欄の名前の初期値。ゲームは Game Name が Item specifics の必須なので、同じ名前にできない。 */
  function axisOf(kind) { return kind === "diff" ? "Game Title" : "Color"; }

  /* 「違うソフト」の Game Name の案：選択肢の名前に共通する言葉（例 Mario）→ 無ければ Multiple Titles。
     選択肢の「 - w/ Manual」のような付け足しは見ない。 */
  var WEAK = /^(the|of|and|for|with|w|a|an|to|in|on|new|used|japan|japanese|import|game|games|version|edition|nintendo|switch|sony|playstation|ps\d|3ds)$/i;
  function words(name) { return trim(str(name).split(/\s+[-–|]\s+/)[0]).split(/[\s:,()\[\]&+/]+/).filter(Boolean); }
  function commonName(names) {
    var list = (names || []).map(words).filter(function (a) { return a.length; });
    if (list.length < 2) return "";
    var a = list[0], best = "";
    for (var i = 0; i < a.length; i++) for (var j = a.length; j > i; j--) {
      var part = a.slice(i, j), k = " " + part.join(" ").toLowerCase() + " ";
      if (part.every(function (w) { return WEAK.test(w) || /^\d+$/.test(w); })) continue;
      if (part.join(" ").length <= best.length) continue;
      if (list.every(function (b) { return (" " + b.join(" ").toLowerCase() + " ").indexOf(k) >= 0; })) best = part.join(" ");
    }
    return best;
  }
  function gameNameIdeas(names) {
    var c = commonName(names), out = [];
    if (c) out.push({ v: c, why: "選択肢の名前に共通する言葉" });
    out.push({ v: "Multiple Titles", why: "いろいろなソフトが入っている" });
    return out;
  }

  /* 出してよいか（足りないもの・決まりに合わないもの）。画面と pj-sync の両方が使う。
     d：{ num, kind, title, cat, cond（new／used／cart）, cond_id, desc, axis, ship, location, specs:[{name,value}], pics:[…],
          opts:[{ n, name, jan, cost_yen, gram, ship_g, qty, price, pics:[…] }] }
     返り：[{ at, n, t }]（at … 欄の名前／n … 選択肢の番号・全体は 0／t … 理由） */
  function issues(d) {
    var x = d || {}, out = [], add = function (at, t, n) { out.push({ at: at, n: n || 0, t: t }); };
    var kind = str(x.kind), cat = trim(x.cat), title = trim(x.title), axis = trim(x.axis);
    if (!/^\d{10}$/.test(str(x.num))) add("num", "SKU の番号の形が違います（V-<日時10桁>）");
    if (!KIND[kind]) add("kind", "使い道（色違い／違うソフト）を選んでください");
    if (!title) add("title", "英題がありません");
    else if (title.length > TITLE_MAX) add("title", "英題が" + TITLE_MAX + "字を超えています（" + title.length + "字）");
    else if (hasJa(title)) add("title", "英題に日本語が入っています");
    if (!/^\d{2,9}$/.test(cat)) add("cat", "カテゴリを選んでください");
    if (kind === "color" && cat === GAME_CAT) add("kind", "ゲームソフトのカテゴリ（" + GAME_CAT + "）は「違うソフト」で出してください（ソフトが違えば、eBay では違う商品です）");
    if (!/^\d{4}$/.test(str(x.cond_id)) || !/^(new|used|cart)$/.test(str(x.cond))) add("cond", "状態を選んでください");
    else if ((str(x.cond) === "new") !== (str(x.cond_id) === "1000")) add("cond", "状態の番号と、新品／中古の区別が合っていません");
    if (str(x.cond) === "cart" && cat !== GAME_CAT) add("cond", "カートリッジのみは、ゲームソフトのカテゴリだけで使えます");
    if (!trim(x.desc)) add("desc", "説明文がありません");
    if (!trim(x.ship)) add("ship", "配送ポリシーを選んでください");
    if (!trim(x.location)) add("location", "⚙の「発送元（Location）」が空です");
    if (!axis) add("axis", "選ぶ欄の名前がありません");
    else if (axis.length > AXIS_MAX) add("axis", "選ぶ欄の名前が" + AXIS_MAX + "字を超えています");
    else if (hasJa(axis)) add("axis", "選ぶ欄の名前に日本語が入っています");
    (x.specs || []).forEach(function (s) {
      var nm = trim(s && s.name), v = trim(s && s.value);
      if (!nm || !v) return;
      if (axis && key(nm) === key(axis)) add("axis", "選ぶ欄の名前「" + axis + "」は Item specifics の項目と同じ名前です（eBay の決まりで同じにできません）");
      if (v.length > SPEC_MAX) add("specs", "Item specifics の「" + nm + "」が" + SPEC_MAX + "字を超えています");
    });
    var np = (x.pics || []).length;
    if (!np) add("pics", "代表写真がありません");
    else if (np > PIC_MAX) add("pics", "代表写真は" + PIC_MAX + "枚までです");
    var opts = x.opts || [], seen = {}, seenN = {}, seenJan = {};
    if (opts.length < OPT_MIN) add("opts", "選択肢は" + OPT_MIN + "つ以上入れてください");
    if (opts.length > OPT_MAX) add("opts", "選択肢は" + OPT_MAX + "個までです（いま " + opts.length + "個）");
    opts.forEach(function (o, i) {
      var n = Number(o && o.n) || (i + 1), nm = trim(o && o.name), jan = str(o && o.jan).replace(/\D/g, ""), p = ((o || {}).pics || []).length;
      if (seenN[n]) add("opts", "選択肢の番号が重なっています（" + n + "）", n); seenN[n] = 1;
      if (!(n >= 1 && n <= 99)) add("opts", "選択肢の番号の形が違います", n);
      if (!nm) add("name", "名前がありません", n);
      else if (nm.length > NAME_MAX) add("name", "名前が" + NAME_MAX + "字を超えています（" + nm.length + "字）", n);
      else if (hasJa(nm)) add("name", "名前に日本語が入っています（買い手に見えるので英語で）", n);
      if (nm) { var k = key(nm); if (seen[k]) add("name", "同じ名前の選択肢があります（" + seen[k] + " と " + n + "）", n); else seen[k] = n; }
      if (jan && !/^(\d{8}|\d{13})$/.test(jan)) add("jan", "JAN は8桁か13桁です", n);
      else if (jan) { if (seenJan[jan]) add("jan", "同じ JAN の選択肢があります（" + seenJan[jan] + " と " + n + "）", n); else seenJan[jan] = n; }
      if (!(Number(o && o.cost_yen) > 0)) add("cost", "仕入れ値がありません", n);
      if (!(Number(o && o.ship_g) > 0)) add("gram", "重さがありません", n);
      var q = Number(o && o.qty);
      if (!(q >= 1 && q <= QTY_MAX && Math.floor(q) === q)) add("qty", "数量は1〜" + QTY_MAX + "です（出品するときは1以上）", n);
      var pr = Number(o && o.price);
      if (!(pr > 0 && pr < 100000)) add("price", "売値がありません", n);
      if (!p) add("pics", "写真がありません", n);
      else if (p > PIC_MAX) add("pics", "写真は" + PIC_MAX + "枚までです", n);
    });
    return out;
  }
  /* 理由の1行（選択肢は番号と名前を付ける）。 */
  function issueText(it, opts) {
    if (!it || !it.n) return str((it || {}).t);
    var o = (opts || []).filter(function (x, i) { return (Number(x && x.n) || (i + 1)) === it.n; })[0] || {};
    return "選択肢" + it.n + (trim(o.name) ? ("（" + trim(o.name) + "）") : "") + "：" + it.t;
  }

  var API = { OPT_MIN: OPT_MIN, OPT_MAX: OPT_MAX, PIC_MAX: PIC_MAX, NAME_MAX: NAME_MAX, AXIS_MAX: AXIS_MAX, TITLE_MAX: TITLE_MAX, QTY_MAX: QTY_MAX,
    GAME_CAT: GAME_CAT, KIND: KIND, SKU_RE: SKU_RE, DIFF_WHY: DIFF_WHY,
    trim: trim, key: key, hasJa: hasJa, skuOf: skuOf, skuParse: skuParse, axisOf: axisOf,
    commonName: commonName, gameNameIdeas: gameNameIdeas, issues: issues, issueText: issueText };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_VARLIST = API;
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
