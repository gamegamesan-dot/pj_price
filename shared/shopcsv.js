/* Shopify の商品CSV（会員向けサブスク）を作る。**この1か所だけ**に置く
   （2026-11-10・【U の改】）。

   読み込み方
     ブラウザ … <script src="./shared/shopcsv.js"></script>（素のスクリプト）
                 読み込むと globalThis.PJ_SHOPCSV に入る
     テスト   … require('../shared/shopcsv.js')

   列の名前は Shopify の公式（Using CSV files to import and export products・
   2026-11-10 に確認）の**今の名前**にそろえてある。古い名前（Handle /
   Body (HTML) / Variant Price …）も Shopify は後方互換で読むが、
   公式が「今の形に更新したほうがよい」と書いているので今の名前で出す。

   公式の落とし穴（必ず守る）
   ・`Option1 name` と `Option1 value` を入れないと、**既存のバリアントが
     消えて既定バリアントが作り直される**。だから必ず入れる
   ・読み込みで「Overwrite products with matching handles」を使うと、
     **CSV に入れた列が空欄なら空で上書きされる**。触りたくない項目は
     列ごと出さない（ここでは出す列を COLS で決め打ちにしてある）
   ・`Collection` 以外の列は足せない
   ・`Inventory quantity` はロケーションが**1つ**の店だけ。2つ以上の店では
     在庫CSV（Products > Inventory の Import）を使う

   決まり
   ・画面の欄（$('…')）も Worker の設定（env）もここでは読まない。
     入れるのは「品物の配列と設定」だけ、出すのは「CSV の文字列」だけ
   ・**画像は入れない**（MW の画像・Amazon の画像は使わない）
   ・MW の商品番号・卸値・社・MW在庫・備考は**出さない**（会員に見せない） */
(function () {
  "use strict";

  /* ---- 出す列（Shopify の今の名前）---- */
  var COLS = [
    "URL handle",            // 旧 Handle
    "Title",
    "Description",           // 旧 Body (HTML)
    "Vendor",
    "Type",
    "Tags",
    "Published on online store",
    /* 8.41（カジの依頼）**Status の列は出しません**。
       会員用の商品は Shopify で「**非公開（Unlisted）**」にします
       （一覧・検索・サイトマップ・/products.json に出ないが、
       カードのリンク /products/sub-… からは開けて買える）。
       商品CSV の Status に入れられるのは **active／draft／archived の3つだけ**
       で、unlisted は入れられません（Shopify のヘルプ・2026-11-15 に確認）。
       列を出して active と書くと、**上書き取り込みのたびに非公開が
       解けてしまう**ので、この列ごと出しません。
       新しく作った商品の非公開は、Shopify の管理画面で付けます（手順書 §13）。 */
    "Option1 name",
    "Option1 value",
    "SKU",                   // 旧 Variant SKU
    "Barcodes",              // 旧 Barcode（単数）とは併用できない
    "Price",                 // 旧 Variant Price
    "Charge tax",            // 旧 Variant Taxable
    "Inventory tracker",
    "Inventory quantity",    // ロケーションが1つの店だけ
    "Continue selling when out of stock",
    "Weight value (grams)",  // 旧 Variant Grams
    "Weight unit for display",
    "Requires shipping",
    "Fulfillment service",
    "Gift card",
    "SEO title",
    "SEO description",
    "Cost per item",         // 仕入原価（6.178・管理画面だけに入る。客には出ない）
    "Collection"             // 読み込みのときだけ足せる唯一の列
  ];
  /* ---- 列名の形（6.176）----
     Shopify は列名を新しい名前に変えたが、**ストアの「商品のエクスポート」が
     返す形は古い名前のまま**のことがある（omakase-ship で確認：Handle /
     Body (HTML) / Variant Price … ）。
     上書き（Overwrite products with matching handles）のときに列名が違うと
     ずれるので、**ストアが書き出す形に合わせる**のを既定にする。

     どちらの名前でも Shopify は読み込める（公式が後方互換を明記）。
     **古い名前でしか／新しい名前でしか入らない項目は無い**
     （下の表のすべてに両方の名前がある）。 */
  var COL_OLD = {
    "URL handle": "Handle",
    "Description": "Body (HTML)",
    "Product category": "Product Category",
    "Published on online store": "Published",
    "Option1 name": "Option1 Name",
    "Option1 value": "Option1 Value",
    "SKU": "Variant SKU",
    "Barcodes": "Variant Barcodes",
    "Price": "Variant Price",
    "Compare-at price": "Variant Compare At Price",
    "Charge tax": "Variant Taxable",
    "Inventory tracker": "Variant Inventory Tracker",
    "Inventory quantity": "Variant Inventory Qty",
    "Continue selling when out of stock": "Variant Inventory Policy",
    "Weight value (grams)": "Variant Grams",
    "Weight unit for display": "Variant Weight Unit",
    "Requires shipping": "Variant Requires Shipping",
    "Fulfillment service": "Variant Fulfillment Service",
    "Gift card": "Gift Card",
    "SEO title": "SEO Title",
    "SEO description": "SEO Description",
    "Product image URL": "Image Src",
    "Image position": "Image Position",
    "Image alt text": "Image Alt Text",
    "Variant image URL": "Variant Image",
    "Packed product length": "Variant Packed Length",
    "Packed product width": "Variant Packed Width",
    "Packed product height": "Variant Packed Height",
    "Packed product dimension unit": "Variant Packed Dimension Unit"
    /* Title / Vendor / Type / Tags / Status / Cost per item / Collection は
       どちらの形でも同じ名前。 */
  };
  /* 'old'（既定）＝ストアの書き出しに合わせる／'new'＝Shopify の今の名前。 */
  function colName(c, style) {
    return (String(style || "old") === "new") ? c : (COL_OLD[c] || c);
  }
  function headers(cols, style) {
    return (cols || []).map(function (c) { return colName(c, style); });
  }
  /* 1商品＝1バリアントなので、オプションはこの決まった値を入れる。
     ※ 公式の2ページで書き方が食い違っている（商品CSVのページは
       「1つしかオプションが無いなら Default Title」、在庫CSVのページは
       「Option 1 Name は Title、Option 1 Value は Default Title」）。
       Shopify のエクスポートに合わせて Title / Default Title を既定にし、
       設定（opt.option1）で変えられるようにしてある。 */
  var OPT1 = { name: "Title", value: "Default Title" };
  /* ===== 8.88（カジの依頼）会員用・1点ものの Status =====
     8.41 では Status の列を出さなかった（上書きで非公開が解けないように）。
     ところが Shopify は **Status の列が無いと新しい商品を active にする**ので、
     取り込んだ商品がストアの一覧・検索・海外向けカタログに出てしまった。
     CSV の Status に入れられるのは active／draft／archived だけ（unlisted は
     入れられない・Shopify の説明）なので、**まだ Shopify に入れていない商品は
     draft** で出す（取り込んだ直後から、どこにも出ない）。取り込んだあと、
     pj の「非公開（Unlisted）にそろえる」で管理 API から UNLISTED にする。
     もう読み込んだ商品は Status の列を出さない別のファイルにする（いまの
     非公開を CSV で崩さない）。
     opt.status … 出す値（'draft'）。空なら列ごと出さない。 */
  var MEMBER_STATUS = "draft";
  var STATUS_OK = ["active", "draft", "archived"];
  function statusOf(opt) {
    var v = s((opt || {}).status).trim().toLowerCase();
    return STATUS_OK.indexOf(v) >= 0 ? v : "";
  }
  /* Status の列を足した列の並び（Published on online store のうしろ）。 */
  function statusColsAdd(cols, opt) {
    if (!statusOf(opt) || cols.indexOf("Status") >= 0) return cols;
    var c = cols.slice(), at = c.indexOf("Published on online store");
    if (at < 0) return c.concat(["Status"]);
    return c.slice(0, at + 1).concat(["Status"]).concat(c.slice(at + 1));
  }

  var TAG_MEMBER = "member-list";
  var GRADES = ["monitor", "light", "standard", "premium"];
  /* 送料の区分のタグ。1点で送ったときにどの送り方になるかを表す。
     何本まとめるかで実際の送り方が変わるぶんは、Shopify 側の
     「重さの段」で決める（ここでは決めない）。 */
  var SHIP_SMALL = "ship-small";   // クリックポストに入る（薄い・軽い）
  var SHIP_BOX = "ship-box";       // 入らない（レターパックプラス・宅配便）
  /* クリックポストの決まり（日本郵便・2026-11 時点）：
     長辺 34cm・短辺 25cm・厚さ 3cm 以内、1kg 以内。
     ゲームソフト通常版は 1本 約1.5cm・約110g なので 1〜2本は入る。 */
  var CP = { len: 34, wid: 25, hei: 3, g: 1000 };
  /* 送料の段（Shopify の「重さの段」。6.183／8.17）。
     Shopify は**本数ではなく合計の重さ**で送料が変わるので、
     ゲームソフト1本の重さ（⚙ mwSubGameG・既定100g）から
     「1〜2本 ¥200／3本 ¥300／4本以上 ¥600」を出せる。
     会員用カードの「送料」もここから作る（表はこの1か所だけ）。
     g は「この重さまで」。最後の 0 は「それより上はぜんぶ」。 */
  /* クリックポストに入る重さの目安（g）。ここと shipTag の見方を同じにする。 */
  var THIN_G = 250;
  var SHIP_TIERS = [{ g: 250, yen: 200, name: "クリックポスト" },
                    { g: 350, yen: 300, name: "クリックポスト" },
                    { g: 0, yen: 600, name: "宅配便" }];
  var SHIP_MAX_N = 12;             // 何本ぶんまで見るか
  /* 1本 oneG の商品を n 本買ったときの段。 */
  function tierOf(grams, tiers) {
    var g = num(grams);
    var a = (tiers && tiers.length) ? tiers : SHIP_TIERS;
    for (var i = 0; i < a.length; i++) {
      var t = a[i];
      if (!t.g || g <= t.g) return t;
    }
    return a[a.length - 1];
  }
  /* 8.27 ⚙の「会員便の段」（例 `250:200／350:300／0:600`）を表にする。
     読めない・空のときは既定（SHIP_TIERS）をそのまま返す。
     **金額を増やすのはここだけ**（カードも CSV のメモも同じ表を読む）。 */
  function tiersOf(text) {
    var a = s(text).replace(/[\uff0f,]/g, "/").split("/");
    var out = [], i, m;
    for (i = 0; i < a.length; i++) {
      m = /^\s*(\d+)\s*[:\uff1a]\s*(\d+)\s*$/.exec(a[i]);
      if (!m) continue;
      out.push({ g: Math.round(Number(m[1])), yen: Math.round(Number(m[2])),
                 name: "" });
    }
    if (!out.length) return SHIP_TIERS;
    /* 「この重さまで」の小さい順。最後の 0（上限なし）はいちばん後ろ。 */
    out.sort(function (x, y) {
      return (x.g || Infinity) - (y.g || Infinity); });
    if (out[out.length - 1].g) out.push({ g: 0, yen: out[out.length - 1].yen,
                                          name: "" });
    for (i = 0; i < out.length; i++)
      if (!out[i].name) out[i].name = SHIP_TIERS[Math.min(i, SHIP_TIERS.length - 1)].name;
    return out;
  }
  /* 本数ごとの送料を「1〜2本 ¥200／3本 ¥300／4本以上 ¥600」の形にする。
     opt.free … この本数以上は送料無料（プランごとに変えられる・8.17）
     opt.max  … 何本ぶんまで見るか（既定 12） */
  function shipSteps(oneG, opt) {
    var o = opt || {};
    var g = Math.round(num(oneG));
    if (!(g > 0)) return null;
    var free = Math.round(num(o.free));
    var max = Math.round(num(o.max)) || SHIP_MAX_N;
    /* 8.27 単位。ゲームソフトは「本」、それ以外は「点」（カジの依頼1）。 */
    var u = s(o.unit) || "本";
    /* 8.27 段の表は⚙で直せる（Shopify の会員便の段と合わせるため）。 */
    var tiers = (o.tiers && o.tiers.length) ? o.tiers : SHIP_TIERS;
    var steps = [], cur = null, i, t, yen;
    for (i = 1; i <= max; i++) {
      if (free > 0 && i >= free) { yen = 0; t = { name: "送料無料" }; }
      else { t = tierOf(g * i, tiers); yen = t.yen; }
      if (cur && cur.yen === yen) { cur.to = i; continue; }
      cur = { from: i, to: i, yen: yen, name: t.name };
      steps.push(cur);
    }
    /* いちばん上の段は「◯本以上」にする。 */
    if (steps.length) steps[steps.length - 1].to = 0;
    var txt = steps.map(function (x) {
      var n = (x.to === 0) ? (x.from + u + "以上")
        : ((x.from === x.to) ? (x.from + u) : (x.from + "〜" + x.to + u));
      return n + " " + (x.yen ? ("\u00a5" + x.yen) : "送料無料");
    }).join("／");
    return { steps: steps, text: txt, name: steps[0].name, oneG: g,
             unit: u, yen1: steps[0].yen };
  }

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function s(v) { return (v === null || v === undefined) ? "" : String(v); }
  function digits(v) { return s(v).replace(/\D/g, ""); }

  /* ===== 8.27（カジの依頼）送り方（送料の区分）=====
     8.17 までは、会員カードの送料を**重さの段だけ**で出していた。
     段の名前が「クリックポスト」だったので、S.H.Figuarts のような
     **箱もの**にも「クリックポスト（1点 \u00a5200…）」と出てしまった。
     クリックポストは **34\u00d725cm・厚さ3cm・1kg まで**なので箱は送れない。

     直し方
       ・**送り方（区分）は商品の形で決める**（この表）
       ・**金額は Shopify の会員便の段から取る**（SHIP_TIERS・⚙で直せる）
       ・大きさが分からない行は、送り方を**名乗らない**
         （カードは「送料はお会計で表示（会員便・重さで計算）」）
     表はこの1か所だけ（カード・CSV のタグ・画面の案がぜんぶここを読む）。

     列の意味（0 は「制限なし」）
       len/wid/hei … 長辺・短辺・厚さ（cm）
       sum         … 三辺の合計（cm。宅配便のサイズ）
       g           … 重さ（g）
       thin        … 1（薄物）＝ CSV のタグが ship-small になる */
  var SHIP_WAYS = [
    { key: "cp", name: "クリックポスト", thin: 1,
      len: 34, wid: 25, hei: 3, sum: 0, g: 1000 },
    /* レターパックプラス（\u00a5600・4kg まで）。A4 の封筒に入る大きさなら
       箱より安い。厚さは公称「制限なし」だが、封筒が閉まる厚さまでなので
       **目安 7cm** で切る（ここを変えるときは README の送料の表も直す）。 */
    { key: "letter", name: "レターパックプラス", thin: 0,
      len: 34, wid: 24.8, hei: 7, sum: 0, g: 4000 },
    /* 宅急便コンパクト（専用箱 25\u00d720\u00d75cm）。重さの制限は無い。 */
    { key: "compact", name: "宅急便コンパクト", thin: 0,
      len: 25, wid: 20, hei: 5, sum: 0, g: 0 },
    { key: "box60", name: "宅配便（60サイズ）", thin: 0,
      len: 0, wid: 0, hei: 0, sum: 60, g: 2000 },
    { key: "box80", name: "宅配便（80サイズ）", thin: 0,
      len: 0, wid: 0, hei: 0, sum: 80, g: 5000 },
    { key: "box", name: "宅配便（100サイズ以上）", thin: 0,
      len: 0, wid: 0, hei: 0, sum: 0, g: 0 }
  ];
  /* 1点ものの区分（ONE_SHIP）の言い方も受け取れるようにする。 */
  var WAY_ALIAS = { small: "cp", box: "box60", "宅配便": "box60" };
  /* 大きさが分からないときの文（カジの依頼1）。 */
  var SHIP_UNSURE = "送料はお会計で表示（会員便・重さで計算）";
  function wayOf(key) {
    var k = s(key).trim();
    if (!k) return null;
    if (WAY_ALIAS[k]) k = WAY_ALIAS[k];
    for (var i = 0; i < SHIP_WAYS.length; i++)
      if (SHIP_WAYS[i].key === k || SHIP_WAYS[i].name === k) return SHIP_WAYS[i];
    return null;
  }
  /* 採寸（3辺・cm）。長い順。3つそろっていないときは空。 */
  function dimsOf(it) {
    var r = it || {};
    var a = [num(r.size_long), num(r.size_wid), num(r.size_hei)]
      .filter(function (x) { return x > 0; })
      .sort(function (x, y) { return y - x; });
    return (a.length >= 3) ? a.slice(0, 3) : [];
  }
  /* その送り方に入るか。0 の欄は見ない（制限なし）。 */
  function wayFits(w, cm, g) {
    if (w.g && g && g > w.g) return false;
    if (w.sum) {
      if (!cm.length) return false;
      return (cm[0] + cm[1] + cm[2]) <= w.sum;
    }
    if (!cm.length) return false;
    if (w.len && cm[0] > w.len) return false;
    if (w.wid && cm[1] > w.wid) return false;
    if (w.hei && cm[2] > w.hei) return false;
    return true;
  }
  /* ---- クリックポストに入る大きさか（8.79・出品文の「Shipping」の出し分け）----
     決まりは上の表（SHIP_WAYS の cp：34×25cm・厚さ3cm・1kg）の1か所。
     3辺そろっていないときは null（分からない＝呼ぶ側が種類で決める）。
     g が 0（分からない）のときは重さを見ない。 */
  function cpFits(dims, g) {
    var a = (dims || []).map(num).filter(function (x) { return x > 0; })
      .sort(function (x, y) { return y - x; });
    if (a.length < 3) return null;
    return wayFits(SHIP_WAYS[0], a.slice(0, 3), num(g));
  }
  /* 出品文に書く「入れ物」の文（eBay の出品文と海外向け Shopify の説明で同じ文）。
     env … 緩衝材＋封筒（クリックポストに入る大きさ）／ box … 段ボール */
  var PACK_TXT = {
    env: "Tracking is included on every parcel. Each item is wrapped in "
       + "protective cushioning and shipped in a padded envelope.",
    box: "Tracking is included on every parcel, and each item is cushioned "
       + "and boxed inside a separate shipping carton."
  };
  /* 採寸から、入るいちばん小さい送り方。 */
  function fitWay(cm, g) {
    for (var i = 0; i < SHIP_WAYS.length; i++)
      if (wayFits(SHIP_WAYS[i], cm, g)) return SHIP_WAYS[i];
    return SHIP_WAYS[SHIP_WAYS.length - 1];
  }
  /* ⚙「薄物とみなす機種」（カンマ区切り）。空なら機種の表（mwfee.js）で見る。 */
  function thinKishu(opt) {
    return s((opt || {}).thinKishu).split(/[,\s\u3001\uff0c\uff0f\/]+/)
      .map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  }
  /* 薄物（ゲームソフトのパッケージ版など）か。
     ⚙の機種に入っていれば薄物。入っていなければ機種の表（ゲーム＝薄物）。 */
  function isThinKind(it, opt) {
    var r = it || {};
    var k = s(r.kishu).trim().toLowerCase();
    var list = thinKishu(opt);
    if (k && list.length && list.indexOf(k) >= 0) return true;
    if (k && list.length && list.indexOf("-" + k) >= 0) return false;
    return isGame(r);
  }
  /* 8.58（カジの依頼）**機種がゲームなのに、採寸がクリックポストに入らない**品。
     商品名に「限定版」などが無くても、**採寸から限定版とみなす**
     （ぬいぐるみやブックレットが付いた箱など。カジが実物で確かめた
      JAN 4589864470205 がこれ）。
     ・手で送り方を上書きした行は**カジの判断に従う**（みなさない）
     ・採寸が無い行は false（当てずっぽうにしない）
     ・機種がゲームでない品（フィギュアなど）は、もともと通常版の話ではない */
  function bigGame(it, opt) {
    var r = it || {}, o = opt || {};
    if (!isThinKind(r, o)) return false;
    if (wayOf(r.ship_way || r.ship_kind)) return false;
    var cm = dimsOf(r);
    if (!cm.length) return false;
    var g = num(r.size_g) || num(o.grams) || 0;
    var w = fitWay(cm, g);
    return !w.thin;
  }
  /* その行の送り方。
       sure … true＝名乗ってよい（カードに区分の名前を出す）
       why  … どこで決めたか（画面に出す）
     ① 手で上書き（mw_sub.ship_way・1点ものの ship_kind）
     ② 採寸（3辺）があれば、入るいちばん小さい送り方
     ③ ゲームソフト（薄物）… 機種で見る（⚙で足せる）
     ④ 容積（cm3）しか無いときは**目安**（sure は false）
     ⑤ 何も無ければ名乗らない */
  function shipWay(it, opt) {
    var r = it || {}, o = opt || {};
    var g = Math.round(num(r.size_g) || num(o.grams) || 0);
    var hand = wayOf(r.ship_way || r.ship_kind);
    if (hand) return { key: hand.key, name: hand.name, thin: !!hand.thin,
                       sure: true, why: "手で選びました", way: hand };
    /* 採寸があればそれがいちばん強い。**機種がゲームでも、限定版の箱は
       クリックポストに入らない**ので、ここで箱と決まる（カジの依頼1）。 */
    var cm = dimsOf(r);
    if (cm.length) {
      var w = fitWay(cm, g);
      return { key: w.key, name: w.name, thin: !!w.thin, sure: true,
               why: "採寸から（" + cm.join("\u00d7") + "cm"
                 + (g ? ("・" + g + "g") : "") + "）", way: w };
    }
    if (isThinKind(r, o)) {
      var cp = SHIP_WAYS[0];
      return { key: cp.key, name: cp.name, thin: true, sure: true,
               why: "ゲームソフト（薄物）", way: cp };
    }
    /* 容積だけのとき。厚さが分からないのでクリックポストは名乗らない。 */
    var cm3 = num(r.size_cm3);
    /* 8.153 容積だけの行も、小さくて軽いグッズなら目安を使う（容積の目安は sure にならないため）。 */
    if (cm3 > 0 && guessWay(r, o)) return guessWay(r, o);
    /* 8.156 容積だけの行も、BOX・大型の目安（⚙ 既定は切）。80サイズに入らない容積なら使わない。 */
    if (cm3 > 0 && guessBigWay(r, o)) return guessBigWay(r, o);
    if (cm3 > 0) {
      var e = cm3 <= 2500 ? SHIP_WAYS[2]
        : (cm3 <= 8000 ? SHIP_WAYS[3]
          : (cm3 <= 19000 ? SHIP_WAYS[4] : SHIP_WAYS[5]));
      if (e.g && g && g > e.g) e = fitWay([], g) || e;
      return { key: e.key, name: e.name, thin: false, sure: false,
               why: "容積の目安（" + Math.round(cm3) + "cm3・厚さが分かりません）",
               way: e };
    }
    /* 8.153（カジの依頼）採寸が無い**小さくて軽いグッズ**は、商品名の言葉で送り方の目安を出す（⚙ guess）。 */
    var gw = guessWay(r, o);
    if (gw) return gw;
    /* 8.156（カジの依頼）採寸が無い **BOX・大型の品** は、80サイズ（重さ1段階上）の目安（⚙ subGuessBigOn・既定は切）。 */
    var gb = guessBigWay(r, o);
    if (gb) return gb;
    /* 何も分からない。タグだけは今までどおり重さで分ける。 */
    return { key: "", name: "", thin: !!(g && g <= 250), sure: false,
             why: g ? ("重さ " + g + "g だけ（採寸がありません）")
                    : "大きさも重さも分かりません", way: null };
  }
  /* ===== 8.153（カジの依頼）採寸が無い小さくて軽いグッズの送料の目安 =====
     opt.guess … { on, ok:[言葉], ng:[言葉] }（⚙ subGuessOn・subGuessOk・subGuessNg・pj-sync の guessOptOf）
       ・使うのは商品名に ok の言葉（缶バッジ・アクリルキーホルダー・ステッカー・ブロマイド・マグネット・アクリルスタンド など）があって、
         ng の言葉（BOX・大・ぬいぐるみ・タペストリー・クッション など大きさに幅がある品）が無い品だけ
       ・送り方は shared/shipguess.js の種類（無ければクリックポスト）から**1段階大きい送り方**、
         重さは会員便の段の**1段階上**（取り違えで赤字にしないため）
       ・返りは sure:true・guess:true（診断と画面で「目安」と分かる） */
  var GUESS_OK = ["缶バッジ", "缶バッヂ", "カンバッジ", "アクリルキーホルダー", "アクキー", "アクリルスタンド", "アクスタ",
    "アクリルチャーム", "ステッカー", "ブロマイド", "マグネット", "キーホルダー", "ラバーストラップ", "ラバスト", "ポストカード"];
  var GUESS_NG = ["BOX", "ＢＯＸ", "ボックス", "セット", "コンプリート", "全種", "アソート", "大", "BIG", "ビッグ",
    "ぬいぐるみ", "タペストリー", "クッション", "抱き枕", "フィギュア"];
  /* 8.156（カジの依頼）BOX・大型の品の送料の目安（⚙ subGuessBigOn・既定は切）。
       ・使うのは BIG_OK の言葉（BOX・セット・ぬいぐるみ など）があって、BIG_NG の言葉
         （特大・BIG・メガ など 80サイズに収まらなさそうな言葉）が無い品だけ
       ・ぬいぐるみ・クッションに「大」「L」が付く品（大きいぬいぐるみ）、商品名に 40cm 以上の寸法がある品、
         容積が 80サイズを超える品、重さが 5kg を超える品も外す
       ・送り方は宅配便（80サイズ）、重さは会員便の段の1段階上
       ・自動配信では、80サイズの送料を引いても粗利の最低ラインを超える品だけ通す（pj-sync） */
  var BIG_OK = ["BOX", "ＢＯＸ", "ボックス", "セット", "コンプリート", "全種", "アソート", "大", "ぬいぐるみ",
    "タペストリー", "クッション", "フィギュア"];
  var BIG_NG = ["特大", "超特大", "BIG", "ＢＩＧ", "ビッグ", "メガ", "ジャンボ", "ギガ", "等身大", "抱き枕", "大型",
    "カートン"];
  var BIG_CM = 40;                 // 商品名にこれ以上の寸法（cm）があれば外す
  var BIG_CM3 = 19000;             // 容積がこれを超えれば外す（80サイズ＝3辺の合計 80cm の目安）
  var BIG_G = 5000;                // 重さがこれを超えれば外す（80サイズの重さの上限）
  /* 大きいぬいぐるみ・クッション（「大」「L」「Ｌ」が付く）。 */
  function plushBig(nm) {
    var t0 = s(nm);
    if (!/ぬいぐるみ|クッション/.test(t0)) return false;
    return /大|(^|[^A-Za-z])L($|[^A-Za-z])|Ｌ/.test(t0);
  }
  /* 大きいサイズの記号（XL・XXL・LL）と大きなスケール（1/2・1/3・1/4・1/6）。
     言葉の一覧（部分一致）では「Collection」の ll や「1/24」に当たるので、ここで区切って見る。 */
  function sizeBig(nm) {
    var t0 = s(nm);
    return /(^|[^A-Za-z])(XXL|XL|LL)($|[^A-Za-z])/.test(t0)
      || /(^|[^0-9])1\s*\/\s*[2346]($|[^0-9])/.test(t0);
  }
  function cmOver(nm) {
    var re = /(\d{2,3}(?:\.\d+)?)\s*(?:cm|ｃｍ|センチ)/gi, m;
    var t0 = s(nm).replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    while ((m = re.exec(t0))) if (num(m[1]) >= BIG_CM) return true;
    return false;
  }
  function guessBigWay(it, opt) {
    var o = opt || {}, gp = o.guess, bp = gp && gp.big;
    if (!bp || !bp.on) return null;
    var r = it || {};
    var nm = s(r.name);
    if (!nm || hasAny(nm, bp.ng) || !hasAny(nm, bp.ok)) return null;
    if (plushBig(nm) || sizeBig(nm) || cmOver(nm)) return null;
    if (num(r.size_cm3) > BIG_CM3) return null;
    if (num(r.size_g) > BIG_G) return null;
    var w = wayOf("box80");
    var g0 = Math.round(num(r.size_g) || 2000);
    var g1 = Math.round(tierUp(g0, o.tiers));
    return { key: w.key, name: w.name, thin: false, sure: true, guess: true, big: true, g: g1,
             why: "送料の目安（商品名「" + hasAny(nm, bp.ok) + "」・80サイズ・採寸が取れるまで）", way: w };
  }
  function guessWords(v, d) {
    /* 空（未設定・消した）は既定の言葉。⚙では一覧を書き換えて足し引きする。 */
    if (v === undefined || v === null || !s(v).trim()) return d.slice();
    return s(v).split(/[、,\n\r]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function guessOptOf(cfg) {
    var o = cfg || {};
    var on = (o.subGuessOn === undefined || o.subGuessOn === null || o.subGuessOn === "") ? true
      : !!(o.subGuessOn === true || o.subGuessOn === 1 || o.subGuessOn === "1" || o.subGuessOn === "true");
    /* 8.156 BOX・大型の目安は**既定は切**（⚙ subGuessBigOn を入にしたときだけ）。 */
    var bon = !!(o.subGuessBigOn === true || o.subGuessBigOn === 1 || o.subGuessBigOn === "1" || o.subGuessBigOn === "true");
    return { on: on, ok: guessWords(o.subGuessOk, GUESS_OK), ng: guessWords(o.subGuessNg, GUESS_NG),
             big: { on: bon, ok: guessWords(o.subGuessBigOk, BIG_OK), ng: guessWords(o.subGuessBigNg, BIG_NG) } };
  }
  function sgMod2() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_SHIPGUESS) return g.PJ_SHIPGUESS;
    if (typeof require === "function") { try { return require("./shipguess.js"); } catch (e) { return null; } }
    return null;
  }
  function hasAny(name, words) {
    var t0 = s(name).toLowerCase();
    for (var i = 0; i < (words || []).length; i++) if (words[i] && t0.indexOf(s(words[i]).toLowerCase()) >= 0) return words[i];
    return "";
  }
  function tierUp(grams, tiers) {
    var a = (tiers && tiers.length) ? tiers : SHIP_TIERS, g0 = num(grams);
    for (var i = 0; i < a.length; i++) {
      if (!a[i].g || g0 <= a[i].g) {
        var nx = a[i + 1];
        if (nx) return nx.g ? nx.g : (a[i].g ? a[i].g + 1 : g0);
        return a[i].g ? a[i].g : g0;
      }
    }
    return g0;
  }
  function guessWay(it, opt) {
    var o = opt || {}, gp = o.guess;
    if (!gp || !gp.on) return null;
    var nm = s((it || {}).name);
    if (!nm || hasAny(nm, gp.ng) || !hasAny(nm, gp.ok)) return null;
    var S = sgMod2();
    var k = (S && typeof S.kindOf === "function") ? S.kindOf(nm, {}) : null;
    var base = wayOf(k && k.way) || SHIP_WAYS[0];
    var idx = 0;
    for (var i = 0; i < SHIP_WAYS.length; i++) if (SHIP_WAYS[i].key === base.key) idx = i;
    var w = SHIP_WAYS[Math.min(SHIP_WAYS.length - 1, idx + 1)];
    var g0 = Math.round(num((it || {}).size_g) || num(k && k.g) || 100);
    var g1 = Math.round(tierUp(g0, o.tiers));
    return { key: w.key, name: w.name, thin: !!w.thin, sure: true, guess: true, g: g1,
             why: "送料の目安（商品名「" + hasAny(nm, gp.ok) + "」・1段階大きめ・採寸が取れるまで）", way: w };
  }
  /* 単位。ゲームソフトは「本」、それ以外は「点」（カジの依頼1）。 */
  function shipUnit(it, opt) {
    return isThinKind(it, opt) ? "本" : "点";
  }
  /* カードに出す送料の文。
       opt.grams … 1点の重さ（無ければ weightOf で出す＝CSV と同じ重さ）
       opt.free  … この点数以上は送料無料（プランごと）
       opt.tiers … 会員便の段（⚙）
     大きさが分からない行は区分を名乗らず、「お会計で表示」と出す。 */
  function shipLine(it, opt) {
    var r = it || {}, o = opt || {};
    var w = shipWay(r, o);
    /* 8.81 箱もの（送料用の重さの行）は、**送り方と実額**をそのまま出す
       （例「宅配便（60サイズ） ¥800（実費）」）。プランごとの送料の特典は
       クリックポストの品だけの話なので、箱ものは全プラン同じ文になる。 */
    var bw = boxWayOf(r, o);
    if (bw) {
      var bt = tierOf(boxG(bw.key), o.tiers);
      return bw.name + " \u00a5" + Math.round(num(bt.yen))
        .toLocaleString("en-US") + "（実費）";
    }
    var g = Math.round(num(o.grams) || weightOf(r, o));
    if (!w.sure || !w.name || !(g > 0)) return SHIP_UNSURE;
    var st = shipSteps(g, { free: o.free, tiers: o.tiers,
                            unit: shipUnit(r, o) });
    if (!st) return SHIP_UNSURE;
    return w.name + "（" + st.text + "）";
  }

  /* ---- Handle と SKU ---- */
  /* 同じ商品を出し直すときは**同じ Handle**で上書きする。 */
  function handleOf(jan) { return "sub-" + digits(jan); }
  /* MW の商品番号は使わない（会員に見せないため）。日付は出した日。 */
  function ymdOf(d) {
    var t = (d instanceof Date) ? d : (d ? new Date(d) : new Date());
    if (isNaN(t.getTime())) t = new Date();
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return String(t.getFullYear()) + p(t.getMonth() + 1) + p(t.getDate());
  }
  function skuOf(jan, d) { return "SUB-" + digits(jan) + "-" + ymdOf(d); }

  /* ---- 商品名 ----
     MW の名前の癖（【新品】【即納】などの角かっこ、「★」、
     末尾の「 ※…」の但し書き、連続する空白）を外す。
     備考の文は入れない。 */
  var NAME_NG = [
    /[【\[][^】\]]{0,20}[】\]]/g,          // 【新品】[即納] など
    /[★☆◎●■◆▼▲!！]+/g,
    /\s*※[^\n]*$/,                         // 末尾の但し書き
    /\s*\((?:新品|中古|未開封|即日|予約)\)\s*/g
  ];
  /* ---- 機種の付け足し（6.194・【3】）----
     MW・Amazon の名前には「SW版」「[Switch]」「-Switch」のような
     機種の付け足しが入っている。機種は別の欄（Tags・説明）に出すので、
     商品名からは外す。 */
  var PLAT_NG = [
    /(?:^|[\s　])(?:SW|NS2?|PS[45]|PSV|PSVita|3DS|XB|Switch|スイッチ)版(?=[\s　]|$)/g,
    /[\s　]*[-ー−—]\s*(?:Nintendo\s*Switch\s*2?|Switch|PS[45]|PSVita|3DS|Xbox[^\s　]*)[\s　]*$/i
  ];
  /* ---- 特典の付け足し（6.194・【3】）----
     「【特典】お表裏ジャケット…」「【メーカー特典あり】」
     「(パッケージ版特典(ゲーム内アイテム) 同梱)」のような書き足しは、
     **商品名から外して説明文の「特典：…」に移す**。
     いちばん最初の特典の印より後ろは、ぜんぶ特典の中身として扱う。 */
  var TOKU_RE = /(?:【[^】]*特典[^】]*】|\[[^\]]*特典[^\]]*\]|[（(][^）)]*特典[^）)]*[）)](?:[\s　]*同梱[）)]?)?)/;
  function splitToku(name) {
    var t = s(name);
    var m = TOKU_RE.exec(t);
    if (!m) return { name: t, toku: "" };
    var head = t.slice(0, m.index);
    var mark = m[0].replace(/^[【\[（(]/, "").replace(/[】\]）)]$/, "").trim();
    var rest = t.slice(m.index + m[0].length).trim();
    /* 「【特典】ジャケット」のように中身が後ろに続くときは、そちらが中身。 */
    var toku = rest ? (/^特典/.test(mark) ? rest : (mark + "：" + rest)) : mark;
    return { name: head.trim(), toku: tidy(toku) };
  }
  /* 特典の中身（説明文の「特典：…」に出す）。無ければ空。 */
  function tokuOf(it) {
    var r = it || {};
    if (s(r.toku).trim()) return tidy(r.toku);
    return splitToku(r.name).toku;
  }
  /* 制御文字・改行は CSV を壊す（Shopify が読めない形になる）ので落とす。 */
  function tidy(v) {
    return s(v).replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/[　]/g, " ").replace(/\s+/g, " ").trim();
  }
  function titleOf(name, max) {
    var t = splitToku(name).name;
    for (var i = 0; i < NAME_NG.length; i++) t = t.replace(NAME_NG[i], " ");
    for (var j = 0; j < PLAT_NG.length; j++) t = t.replace(PLAT_NG[j], " ");
    t = tidy(t);
    var n = num(max) || 180;
    return t.length > n ? t.slice(0, n).trim() : t;
  }

  /* ---- 説明（Body (HTML) → Description）----
     JAN・機種・Amazon の商品ページへのリンク・上限と返金の文。
     卸値・社・MW在庫・備考・MW の商品番号は入れない。

     6.186（【2】）お客さまに見せる文なので
     ・「仕入れ先の都合で」とは書かない（**仕入れ先のことは出さない**）
     ・機種は記号（NS）ではなく正式な呼び名（Nintendo Switch）で出す
       （呼び名の表は shared/mwfee.js の1か所だけ） */
  var NOTE_JA = "販売数に上限があります。"
    + "在庫の都合で用意できない場合は、全額返金します。";
  function amzUrl(jan, asin) {
    return /^B[0-9A-Z]{9}$/.test(s(asin).toUpperCase())
      ? ("https://www.amazon.co.jp/dp/" + s(asin).toUpperCase())
      : ("https://www.amazon.co.jp/s?k=" + encodeURIComponent(digits(jan)));
  }
  function esc(t) {
    return s(t).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function bodyOf(it, opt) {
    var o = opt || {};
    var jan = digits((it || {}).jan);
    var h = [];
    h.push("<ul>");
    h.push("<li>JAN：" + esc(jan) + "</li>");
    var kishu = kishuJa(it.kishu);
    if (kishu) h.push("<li>機種：" + esc(kishu) + "</li>");
    h.push('<li><a href="' + esc(amzUrl(jan, it.asin)) + '"'
      + ' target="_blank" rel="noopener">Amazon の商品ページ</a></li>');
    /* 6.194（【3】）商品名から外した特典の中身は、ここに移す。
       「何が付くか」はお客さまに要る話なので、消さずに説明文へ。 */
    var toku = tokuOf(it);
    if (toku) h.push("<li>特典：" + esc(toku) + "</li>");
    h.push("</ul>");
    h.push("<p>" + esc(o.note || NOTE_JA) + "</p>");
    return h.join("");
  }

  /* ---- 重さ（6.173）----
     Shopify は**重さの段**で送料を決めるので、ここがずれると送料がずれる。
     使うのは **Amazon の梱包重量（なければ商品の重量）**。
     `size_g` は mw_amz の列で、Amazon の Catalog の package を優先して
     入っている（取れなければ item の重量・7.112 の size_src が 'pkg'/'item'）。
     そこに ⚙「Shopify に出す重さの足し分」（既定 0g）を足す。

     ⚠ pj の⚙「梱包マージン（ゲーム60g／フィギュア250g）」は
     **eBay の送料計算用**なので、ここには足さない（別の欄）。
     Shopify 自身の「既定の梱包の重さ」も段をずらすので 0g にしてもらう。 */
  /* 手数料の区分（ゲーム／フィギュア／その他）は shared/mwfee.js の1か所だけ。
     画面・pj-sync と同じ見分け方を使う（6.183）。 */
  function feeMod() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_MWFEE) return g.PJ_MWFEE;
    if (typeof require === "function") {
      try { return require("./mwfee.js"); } catch (e) { /* 無くても止めない */ }
    }
    return null;
  }
  /* 機種の正式な呼び名（6.186・【2】）。表は shared/mwfee.js の1か所だけ。
     mwfee.js を読めないときは記号のまま出す（文が消えないように）。 */
  function kishuJa(v) {
    var F = feeMod();
    if (F && typeof F.kishuJa === "function") return F.kishuJa(v);
    return s(v).trim();
  }
  /* ゲームソフトかどうか（機種で見る）。限定版・通常版の区別は pj に
     データが無いので、**機種がゲームなら一律**として扱う。 */
  function isGame(r) {
    var F = feeMod();
    return !!F && F.genreOf(r || {}) === "ゲーム";
  }
  /* ===== 8.81（カジの依頼）箱ものの「送料用の重さ」=====
     会員便（Shopify：マーケット → 日本 → 配送）は**重さの段**で送料が決まる。
     実際の重さのままだと、宅配便やレターパックプラスで送る箱ものが
     クリックポストの段（¥200〜）に入ってしまい、送料が足りなかった。
     段を上げるだけでは、ゲームソフトをまとめ買いしたときまで高くなる。

     そこで、**箱ものだけ**は実際の重さの代わりに「送料用の重さ」を
     Shopify に入れる（送り方ごとに決めた重さ）。会員便の段を上に足せば、
       ・ゲームソフト（100g）の送料は今のまま
       ・箱もの1点は、その送り方の実額ちょうど
       ・箱ものが複数あれば**合計の重さ**で段が決まる（1点ずつ足し上げない）
       ・ゲームソフト＋箱ものでも、箱ものの段に収まる（足し上げにならない）
     **実際の重さは pj が持ったまま**（D1 の採寸は書き換えない・realG で出す）。
     表はこの1か所だけ（カード・CSV・管理 API・足りない品の判定が同じものを読む）。
       g … Shopify に入れる重さ。次の段の手前までがその送り方の料金になる */
  var BOX_FROM = 2000;             // ここから上が箱ものの段（薄物は 1,999g まで）
  var BOX_G = [
    { key: "compact", g: 2000 },   // 宅急便コンパクト
    { key: "letter", g: 3000 },    // レターパックプラス
    { key: "box60", g: 4000 },     // 宅配便（60サイズ）
    { key: "box80", g: 6000 },     // 宅配便（80サイズ）
    { key: "box", g: 9000 }        // 宅配便（100サイズ以上）
  ];
  function boxG(key) {
    for (var i = 0; i < BOX_G.length; i++)
      if (BOX_G[i].key === s(key)) return BOX_G[i].g;
    return 0;
  }
  /* その行が「送料用の重さ」になるか。なるなら送り方（shipWay の返り）。
     ⚙（opt.boxOn）がオンで、送り方が決まっていて、薄物でない行だけ。
     送り方が決まらない行（採寸がない）は今までどおり実際の重さ。 */
  function boxWayOf(it, opt) {
    var o = opt || {};
    if (!o.boxOn) return null;
    var w = shipWay(it, o);
    if (!w.sure || w.thin || !boxG(w.key)) return null;
    return w;
  }
  /* 会員便の段（⚙）に、箱ものの段を足した表。
       tiers … 薄物の段（tiersOf の返り）。2,000g より下の段だけ使う
       costs … 送り方ごとの実額（円）{ compact, letter, box60, box80, box }
               （⚙ gdShip*・shared/sellway.js の boxCosts）
     Shopify の「マーケット → 日本 → 配送」の会員便も**この表と同じ**にする。 */
  function tiersBox(tiers, costs) {
    var a = (tiers && tiers.length) ? tiers : SHIP_TIERS, c = costs || {};
    var out = [], cap = null, i;
    for (i = 0; i < a.length; i++) {
      if (a[i].g && a[i].g < BOX_FROM) {
        out.push({ g: a[i].g, yen: a[i].yen, name: a[i].name });
        cap = a[i];
      } else { cap = a[i]; break; }
    }
    /* 薄物のいちばん上の段は 1,999g で切る（そこから上は箱ものの段）。 */
    if (!out.length || out[out.length - 1].g !== BOX_FROM - 1)
      out.push({ g: BOX_FROM - 1, yen: cap ? cap.yen : SHIP_TIERS[2].yen,
                 name: cap ? cap.name : "" });
    /* 名前は表の区分キーで**そのまま**引く（wayOf は 1点ものの言い方も
       受けるので、"box" が宅配便60サイズに読み替えられてしまう）。 */
    var byKey = function (k) {
      for (var j = 0; j < SHIP_WAYS.length; j++)
        if (SHIP_WAYS[j].key === k) return SHIP_WAYS[j];
      return null;
    };
    for (i = 0; i < BOX_G.length; i++) {
      var w = byKey(BOX_G[i].key);
      out.push({ g: (i + 1 < BOX_G.length) ? (BOX_G[i + 1].g - 1) : 0,
                 yen: Math.max(0, Math.round(num(c[BOX_G[i].key]))),
                 name: w ? w.name : BOX_G[i].key, box: BOX_G[i].key,
                 from: BOX_G[i].g });
    }
    return out;
  }
  /* 段の表を⚙の書き方（250:200／…／0:1200）に戻す。 */
  function tiersText(tiers) {
    return (tiers || []).map(function (t) {
      return Math.round(num(t.g)) + ":" + Math.round(num(t.yen));
    }).join("\uff0f");
  }
  /* 段の表を「◯g から ◯g まで ¥◯」の行にする（画面と報告に出す）。 */
  function tiersRows(tiers) {
    var out = [], from = 0;
    (tiers || []).forEach(function (t) {
      out.push({ from: from, to: Math.round(num(t.g)),
                 yen: Math.round(num(t.yen)), name: s(t.name),
                 box: s(t.box) });
      from = Math.round(num(t.g)) + 1;
    });
    return out;
  }
  /* ===== 8.119（カジの依頼）カードの「送料」はプランごとに1つの書き方 =====
     Shopify の設定（2026-11-29）：
       ・会員便（コレクション「会員リスト」）… 重さの段で ¥200〜（⚙「会員便の段」と同じ表）
       ・プレミアム会員（タグ grade-premium）… 自動割引「プレミアム会員 送料無料」で会員便が ¥0
     なので、カードの送料は**商品ごとに変えず**、プランごとに次の1つだけ：
       ・プレミアム（#リスト-プレミアム・目玉商品-先行（プレミアム））… 「送料無料（プレミアム会員）」
       ・モニター・ライト・スタンダード（目玉商品（スタンダード以上）も）… 会員便の段をそのまま
         「会員便・重さで ¥200〜¥1,200（〜250g ¥200／〜350g ¥300／…／9,000g〜 ¥1,200）」
     「◯本以上 送料無料」のような Shopify に無い特典は書かない。
     段の表は呼ぶ側が渡す（pj-sync の subSettings の tiers＝Shopify の会員便と同じ表）。 */
  var SHIP_FREE_PLANS = { premium: 1, one_pre: 1 };
  var SHIP_FREE_TEXT = "送料無料（プレミアム会員）";
  function gramsJa(g) { return Math.round(num(g)).toLocaleString("en-US") + "g"; }
  function yenJa(y) { return "\u00a5" + Math.round(num(y)).toLocaleString("en-US"); }
  function planShipText(planKey, tiers) {
    if (SHIP_FREE_PLANS[s(planKey)] === 1) return SHIP_FREE_TEXT;
    /* 8.136 全件のチャンネル（どのプランも同じカード）：会員便の段＋プレミアムは送料無料。 */
    if (s(planKey) === "all" || s(planKey).indexOf("all_") === 0) {
      var tx = planShipText("light", tiers);
      return (tx === SHIP_UNSURE) ? tx : (tx + "・プレミアム会員は送料無料");
    }
    var a = (tiers && tiers.length) ? tiers : SHIP_TIERS;
    /* 同じ金額が続く段は1つにまとめる（「〜1,999g ¥600」のように上の重さで出す）。 */
    var rows = [], i;
    for (i = 0; i < a.length; i++) {
      var y = Math.round(num(a[i].yen)), g = Math.round(num(a[i].g));
      var last = rows[rows.length - 1];
      if (last && last.yen === y) { last.g = g; continue; }
      rows.push({ g: g, yen: y });
    }
    var lo = Infinity, hi = 0, parts = [], from = 0;
    for (i = 0; i < rows.length; i++) {
      var r = rows[i];
      lo = Math.min(lo, r.yen); hi = Math.max(hi, r.yen);
      parts.push((r.g ? ("〜" + gramsJa(r.g)) : (gramsJa(from) + "〜")) + " " + yenJa(r.yen));
      from = r.g + 1;
    }
    if (!parts.length) return SHIP_UNSURE;
    var range = (lo === hi) ? yenJa(lo) : (yenJa(lo) + "〜" + yenJa(hi));
    return "会員便・重さで " + range + "（" + parts.join("／") + "）";
  }
  /* 8.134（カジの依頼）無料の人に見せるカードの送料は、重さごとの段を出さずに「会員便 ¥200〜¥1,200」の1行だけ。
     段の表は planShipText と同じ（⚙ mwSubTiers・無ければ既定）。 */
  function planShipRange(tiers) {
    var a = (tiers && tiers.length) ? tiers : SHIP_TIERS;
    var lo = Infinity, hi = 0;
    for (var i = 0; i < a.length; i++) {
      var y = Math.round(num(a[i].yen));
      if (!(y >= 0)) continue;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (!isFinite(lo)) return SHIP_UNSURE;
    return "会員便 " + ((lo === hi) ? yenJa(lo) : (yenJa(lo) + "〜" + yenJa(hi)));
  }
  /* Shopify に入れる重さ。箱もの（⚙オン）は「送料用の重さ」、
     それ以外は今までどおり（realG）。 */
  function weightOf(r, opt) {
    var b = boxWayOf(r, opt);
    if (b) return boxG(b.key);
    /* 8.153 送料の目安で出す品は、目安の重さ（会員便の段の1段階上）。 */
    var w0 = shipWay(r, opt);
    if (w0 && w0.guess) return w0.g;
    return realG(r, opt);
  }
  /* **実際の重さ**（8.81 より前の weightOf）。 */
  function realG(r, opt) {
    var o = opt || {};
    /* 6.183：**ゲームソフトは一律の重さ**（⚙ mwSubGameG・既定 100g）。
       Shopify の送料は本数ではなく**合計の重さ**で段が変わるので、
       Amazon の梱包重量（1本ごとにばらつく）のままだと本数と段が
       合わなかった。ゲームソフト以外は今までどおり
       「Amazon の梱包重量（なければ商品の重量）＋足し分」。 */
    var gg = Math.round(num(o.gameG));
    /* 8.27（カジの依頼1）**採寸で箱と分かった行は一律にしない**。
       限定版の大きな箱まで 100g で出していたので、Shopify の送料の段が
       実際の送り方（宅配便）と合わなかった。 */
    /* 8.59（カジの依頼）**重さが取れていて、クリックポストの目安（250g）より
       重い行**は、3辺が取れていなくても一律にしない。
       採寸の3辺が入る前（取り直す前）は shipTag が ship-small になるので、
       **900g の限定版の箱が 100g で Shopify に出て**、段がずれていた。 */
    var own = Math.round(num((r || {}).size_g));
    if (gg > 0 && isGame(r) && shipTag(r, o) === SHIP_SMALL
        && !(own > THIN_G)) return gg;
    var g = Math.round(num((r || {}).size_g) || num(o.grams) || 0);
    if (g <= 0) return 0;              // 取れていない行は 0（画面が注意を出す）
    /* 足し分は0以上だけ（負の値で軽くはしない）。 */
    var add = Math.round(num(o.addG));
    return g + (add > 0 ? add : 0);
  }
  /* ---- 送料の区分 ----
     採寸（cm・g）があればクリックポストに入るかで見る。
     無ければ Amazon のサイズ区分（size_tier：s/m/l）で代わりに見る。 */
  function shipTag(it, opt) {
    var o = opt || {};
    var r = it || {};
    /* 8.27 送り方（shipWay）から出す。カードの文と**同じ1か所**で決める
       ので、「カードはクリックポスト／タグは ship-box」のような
       食い違いが起きない（tests/ship.mjs が見張る）。
       機種で薄物と決まる行（ゲームソフト）より**採寸のほうが強い**
       （限定版の箱は ship-box）。 */
    var cm = dimsOf(r);
    var g = num(r.size_g) || num(o.grams) || 0;
    if (cm.length) return fitWay(cm, g).thin ? SHIP_SMALL : SHIP_BOX;
    var t = s(r.size_tier).toLowerCase();
    if (t === "s") return SHIP_SMALL;
    if (t === "m" || t === "l") return SHIP_BOX;
    var w = shipWay(r, o);
    if (w.sure) return w.thin ? SHIP_SMALL : SHIP_BOX;
    /* 採寸も区分も無いときは重さで見る（ゲームソフトは 250g 以内）。 */
    if (g) return g <= THIN_G ? SHIP_SMALL : SHIP_BOX;
    return SHIP_SMALL;
  }
  /* 見せるプランのタグ。'' や未指定のときは**全プラン**に見せる。 */
  function gradeTags(grades) {
    var want = s(grades).split(/[,\s]+/).map(function (x) {
      return x.trim().toLowerCase();
    }).filter(Boolean);
    var use = want.length ? want : GRADES;
    var out = [];
    for (var i = 0; i < GRADES.length; i++)
      if (use.indexOf(GRADES[i]) >= 0) out.push("grade-" + GRADES[i]);
    return out;
  }
  /* ===== 8.83（カジの依頼）お一人の上限のタグ =====
     会員用の商品は JAN ごとに1つで、どのプランの会員も同じ商品ページから
     買う。プランごとの「お一人◯点まで」を Shopify に伝えるために、
     商品に **qty-<プラン>-<点数>** のタグを付ける（例 qty-light-1）。
     テーマのスニペット（shopify/snippets/member-qty.liquid）が、買う人の
     プランのタグ（grade-◯◯）と突き合わせて数量を抑える。
       opt.qtyBy … { monitor:1, light:1, standard:2, premium:5 }
                   （無ければ付けない。数の元は shared/subplan.js と、
                     出ているカードに書いてある数。決めるのは pj-sync）
     その商品のプラン（grade-◯◯ を付けるプラン）のぶんだけ付ける。 */
  var QTY_PRE = "qty-";
  function qtyTags(it, opt) {
    var by = (opt || {}).qtyBy;
    if (!by) return [];
    /* 8.136 全件のチャンネル（opt.noGrade）：商品は grade を持たないので、上限は**全プランぶん**付ける。 */
    var gs = (opt || {}).noGrade ? gradeTags("") : gradeTags((it || {}).grades), out = [];
    for (var i = 0; i < gs.length; i++) {
      var k = gs[i].slice("grade-".length);
      var n = Math.round(num(by[k]));
      if (n > 0) out.push(QTY_PRE + k + "-" + n);
    }
    return out;
  }
  /* タグの並びから、上限のタグだけを「light-1,standard-2」の形にする
     （Shopify に入れた中身の控え。D1 の mw_sub.shop_q に入れて比べる）。 */
  function qtyText(tags) {
    var out = [];
    for (var i = 0; i < (tags || []).length; i++) {
      var t = s(tags[i]).trim().toLowerCase();
      if (t.slice(0, QTY_PRE.length) === QTY_PRE)
        out.push(t.slice(QTY_PRE.length));
    }
    return out.join(",");
  }
  function tagsOf(it, opt) {
    var o = opt || {};
    var t = [TAG_MEMBER];
    /* 8.136（段C）全件のチャンネルに1本化しているあいだ（opt.noGrade）は、grade-◯ を付けない
       （テーマの鍵は「grade が1つも無ければ、会員ならだれでも見られる」）。上限のタグ（qty-）は残す。 */
    if (!o.noGrade) t = t.concat(gradeTags((it || {}).grades));
    t.push(shipTag(it, o));
    t = t.concat(qtyTags(it, o));
    for (var i = 0; i < (o.tags || []).length; i++) {
      var x = s(o.tags[i]).trim();
      if (x && t.indexOf(x) < 0) t.push(x);
    }
    return t;
  }

  /* ---- 残り数（6.194・【4】）----
     すでに注文がある商品を出し直すときは、CSV の在庫を
     **上限 − 取り込んだ注文の点数**にする（pj の残りと Shopify を合わせる）。
     注文の点数（sold）は pj-sync が返す。無ければ上限のまま。 */
  function maxOf(it) {
    return Math.max(0, Math.round(num((it || {}).max_qty)));
  }
  function leftOf(it) {
    var r = it || {};
    var sold = Math.max(0, Math.round(num(r.sold)));
    return Math.max(0, maxOf(r) - sold);
  }

  /* ---- 出せない行の理由（6.194・【1】【2】）----
     '' を返したら出せる。**黙って外さない**ために、画面がこの文を出す。
     Shopify が読み込めない形（名前が空・値段0・同じ Handle）もここで止める。 */
  function whyNot(it, opt) {
    var r = it || {};
    if (!/^\d{8,14}$/.test(digits(r.jan))) return "JAN がありません";
    if (!titleOf(r.name)) return "商品名がありません";
    if (Math.round(num(r.price)) <= 0) return "販売価格が入っていません";
    if (maxOf(r) <= 0) return "販売数の上限が入っていません";
    return "";
  }
  /* 出す行・外す行に分ける（画面のまとめに使う）。
     同じ JAN が2行あると Shopify は**同じ Handle の別バリアント**として
     読んでしまい、その商品がまるごと入らないことがある（6.194・【2】）。
     ここで1行にまとめ、外したほうを理由つきで返す。 */
  function split(items, opt) {
    var go = [], no = [], seen = {};
    for (var i = 0; i < (items || []).length; i++) {
      var r = items[i] || {};
      var why = whyNot(r, opt);
      if (why) { no.push({ it: r, why: why }); continue; }
      var h = handleOf(r.jan);
      if (seen[h]) {
        no.push({ it: r, why: "同じ JAN が2行あります（" + h + "）" });
        continue;
      }
      seen[h] = 1;
      go.push(r);
    }
    return { go: go, no: no };
  }

  /* ---- 1行 ---- */
  function rowOf(it, opt) {
    var o = opt || {};
    var r = it || {};
    var jan = digits(r.jan);
    var o1 = o.option1 || OPT1;
    var row = {};
    row["URL handle"] = handleOf(jan);
    row["Title"] = titleOf(r.name);
    row["Description"] = bodyOf(r, o);
    row["Vendor"] = s(o.vendor);
    row["Type"] = s(r.type || o.type);
    row["Tags"] = tagsOf(r, o).join(", ");
    /* 販売チャネルはオンラインストアだけ。CSV でほかのチャネルは触れない。 */
    row["Published on online store"] = "true";
    /* 8.41 Status は出さない（上の COLS のところに理由）。
       8.88 ただし opt.status（まだ入れていない商品＝draft）のときだけ出す。 */
    if (statusOf(o)) row["Status"] = statusOf(o);
    row["Option1 name"] = s(o1.name);
    row["Option1 value"] = s(o1.value);
    row["SKU"] = skuOf(jan, o.date);
    row["Barcodes"] = jan;
    row["Price"] = String(Math.round(num(r.price)));
    row["Charge tax"] = "true";
    row["Inventory tracker"] = "shopify";
    /* 6.194（【4】）在庫は **上限 − 取り込んだ注文の点数**。 */
    row["Inventory quantity"] = String(leftOf(r));
    row["Continue selling when out of stock"] = "deny";
    row["Weight value (grams)"] = String(weightOf(r, o));
    row["Weight unit for display"] = "g";
    row["Requires shipping"] = "true";
    row["Fulfillment service"] = "manual";
    row["Gift card"] = "false";
    row["SEO title"] = titleOf(r.name, 70);
    row["SEO description"] = "";
    /* 6.178（【2】）仕入原価（卸値×1.1＋MW送料）。Shopify の Cost per item は
       **管理画面と利益レポートだけ**に出る列で、客には見えない。
       行に cost が入っていなければ空にする（0 を入れて上書きしない）。 */
    row["Cost per item"] = costOf(r);
    row["Collection"] = s(o.collection);
    return row;
  }
  /* ===== 8.80 Shopify の管理 API（productSet）に渡す形 =====
     pj-sync が会員用の商品を**自動で作る**ときに使う。中身は上の rowOf
     （商品CSV の1行）と**同じ**にする（名前・説明・タグ・SKU・値段・
     重さ・在庫・仕入原価）。違うのは次の2つだけ。
       ・status は **UNLISTED**（非公開）。CSV では入れられなかった（8.41）
       ・在庫の置き場所（locationId）は pj-sync が Shopify に聞いて入れる
     **画像は入れない**（MW・Amazon の画像は使わない）。
     MW の商品番号・卸値・社・MW在庫・備考も入れない。
     返り { handle, input }。input.variants[0].inventoryQuantities は
     opt.locationId があるときだけ入れる。 */
  var API_STATUS = "UNLISTED";
  function apiOf(it, opt) {
    var o = opt || {};
    var r = it || {};
    var jan = digits(r.jan);
    var o1 = o.option1 || OPT1;
    var g = weightOf(r, o);
    var inv = { tracked: true, requiresShipping: true };
    var cost = costOf(r);
    if (cost) inv.cost = cost;
    if (g > 0) inv.measurement = { weight: { unit: "GRAMS", value: g } };
    var v = {
      optionValues: [{ optionName: s(o1.name), name: s(o1.value) }],
      sku: skuOf(jan, o.date),
      barcode: jan,
      price: String(Math.round(num(r.price))),
      taxable: true,
      inventoryPolicy: "DENY",
      inventoryItem: inv
    };
    if (s(o.locationId))
      v.inventoryQuantities = [{ locationId: s(o.locationId),
                                 name: "available", quantity: leftOf(r) }];
    var input = {
      handle: handleOf(jan),
      title: titleOf(r.name),
      descriptionHtml: bodyOf(r, o),
      productType: s(r.type || o.type),
      tags: tagsOf(r, o),
      status: API_STATUS,
      seo: { title: titleOf(r.name, 70) },
      productOptions: [{ name: s(o1.name), values: [{ name: s(o1.value) }] }],
      variants: [v]
    };
    /* 空で上書きしない（CSV の Vendor と同じ扱い：入れたときだけ送る）。 */
    if (s(o.vendor)) input.vendor = s(o.vendor);
    return { handle: handleOf(jan), input: input };
  }
  /* 仕入原価。式は shared/subprice.js（画面が cost を入れて渡す）。 */
  function costOf(r) {
    var c = Math.round(num((r || {}).cost));
    return c > 0 ? String(c) : "";
  }
  function rowsOf(items, opt) {
    var go = split(items, opt).go, out = [];
    for (var i = 0; i < go.length; i++) out.push(rowOf(go[i], opt));
    return out;
  }

  /* ===== 8.22（【2】）1点もの（秋葉原などで仕入れた商品）=====
     MW の無在庫（sub-<JAN>）とは**別の商品**として出す。
     ・Handle は one-<連番>／SKU は ONE-<連番>-<YYYYMMDD>
     ・タグは member-list と grade-*（先行のあいだは grade-premium だけ）
     ・**画像は入れない**（カジが Shopify の商品ページで入れる）
     ・仕入原価は Cost per item（管理画面だけ・客には見えない） */
  /* ===== 8.87（カジの依頼）1点ものの写真を複数枚 =====
     写真はカジが撮った実物の写真だけ（Amazon・メーカーの画像は入れない）。
     画面が縮めて（長辺 1600px・JPEG）、横長は正方形にしてから pj-img（R2）に
     上げ、その公開 URL を並べて持つ。**1枚目がメイン**（Discord のカードと
     Shopify の商品の最初の写真）。
       pics … [{ url, key, w, h }]（並べた順のまま）
     Shopify の CSV は、2枚目から**同じ Handle の行**に Image Src と
     Image Position（1, 2, 3…）を並べる（Shopify の決まり）。 */
  var ONE_PICS_MAX = 10;
  var ONE_PIC_MIN = 500;          // 長辺がこれ未満の写真は付けるときに注意を出す
  var PIC_URL_RE = /^https:\/\/[A-Za-z0-9.-]+\/i\/\d{8}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
  /* pj-img に上げた写真の URL か（ほかの URL は持たない・CSV に出さない）。 */
  function onePicOk(u) { return PIC_URL_RE.test(s(u).trim()); }
  /* 写真の並びを読む（配列でも JSON の文字でも）。おかしな行は落とす。 */
  function onePicsOf(v) {
    var a = v;
    if (typeof a === "string") {
      try { a = a ? JSON.parse(a) : []; } catch (e) { a = []; }
    }
    var out = [], seen = {};
    for (var i = 0; i < (Array.isArray(a) ? a : []).length; i++) {
      var p = a[i] || {};
      var u = s(typeof p === "string" ? p : p.url).trim();
      if (!onePicOk(u) || seen[u]) continue;
      seen[u] = 1;
      out.push({ url: u, key: s(p.key).slice(0, 120),
                 w: Math.max(0, Math.round(num(p.w))),
                 h: Math.max(0, Math.round(num(p.h))) });
      if (out.length >= ONE_PICS_MAX) break;
    }
    return out;
  }
  /* 長辺が ONE_PIC_MIN 未満と分かっている写真か（大きさが分からなければ false）。 */
  function onePicSmall(p) {
    var lg = Math.max(num((p || {}).w), num((p || {}).h));
    return lg > 0 && lg < ONE_PIC_MIN;
  }
  /* 並びの指紋（いまの写真と、Shopify に読み込んだときの写真を比べる）。 */
  function onePicsSig(pics) {
    return onePicsOf(pics).map(function (p) { return p.url; }).join("|");
  }
  function oneHandleOf(id) { return "one-" + digits(id); }
  function oneSkuOf(id, d) { return "ONE-" + digits(id) + "-" + ymdOf(d); }
  function isOne(h) { return s(h).toLowerCase().indexOf("one-") === 0; }
  /* 送料の区分。**重さは Shopify の送料の段を当てるためだけ**に使う
     （カジが選んだ区分の名前は、会員のカードにそのまま出す）。 */
  var ONE_SHIP = [
    { key: "small", name: "クリックポスト", g: 200 },
    { key: "letter", name: "レターパックプラス", g: 800 },
    { key: "box", name: "宅配便", g: 2000 }
  ];
  function oneShipOf(key) {
    var k = s(key).trim();
    for (var i = 0; i < ONE_SHIP.length; i++)
      if (ONE_SHIP[i].key === k || ONE_SHIP[i].name === k) return ONE_SHIP[i];
    return null;
  }
  function oneShipName(key) {
    var o = oneShipOf(key);
    return o ? o.name : s(key).trim();
  }
  function oneGramsOf(it) {
    var r = it || {};
    var g = Math.round(num(r.grams));
    if (g > 0) return g;
    var o = oneShipOf(r.ship_kind);
    return o ? o.g : 0;
  }
  function oneLeftOf(it) {
    var r = it || {};
    return Math.max(0, Math.round(num(r.qty)) - Math.max(0, Math.round(num(r.sold))));
  }
  function oneWhyNot(it) {
    var r = it || {};
    if (!titleOf(r.name)) return "商品名がありません";
    if (Math.round(num(r.price)) <= 0) return "販売価格が入っていません";
    if (Math.round(num(r.qty)) <= 0) return "数量が0です";
    if (num(r.off)) return "取り下げています";
    return "";
  }
  /* 説明（1点もの）。状態・メモ・特典は会員に要る話なので出す。
     仕入原価・仕入れ先・MW のことは出さない（§8.2）。 */
  function oneBodyOf(it, opt) {
    var o = opt || {};
    var r = it || {};
    var h = [];
    h.push("<ul>");
    if (s(r.cond).trim()) h.push("<li>状態：" + esc(tidy(r.cond)
      + (s(r.cond_note).trim() ? ("（" + tidy(r.cond_note) + "）") : "")) + "</li>");
    if (digits(r.jan)) h.push("<li>JAN：" + esc(digits(r.jan)) + "</li>");
    var kishu = kishuJa(r.kishu);
    if (kishu) h.push("<li>機種：" + esc(kishu) + "</li>");
    if (/^B[0-9A-Z]{9}$/.test(s(r.asin).toUpperCase()))
      h.push('<li><a href="' + esc(amzUrl(digits(r.jan), r.asin)) + '"'
        + ' target="_blank" rel="noopener">Amazon の商品ページ</a></li>');
    if (s(r.note).trim()) h.push("<li>メモ：" + esc(tidy(r.note)) + "</li>");
    h.push("</ul>");
    h.push("<p>" + esc(o.oneNote || ONE_NOTE_JA) + "</p>");
    return h.join("");
  }
  var ONE_NOTE_JA = "1点ものです。売り切れの場合はご容赦ください。"
    + "用意できない場合は、全額返金します。";
  function oneRowOf(it, opt) {
    var o = opt || {};
    var r = it || {};
    var o1 = o.option1 || OPT1;
    var row = {};
    row["URL handle"] = oneHandleOf(r.id);
    row["Title"] = titleOf(r.name);
    row["Description"] = oneBodyOf(r, o);
    row["Vendor"] = s(o.vendor);
    row["Type"] = s(r.type || o.type);
    /* タグ。grades は「先行のあいだは premium だけ」を入れて渡す。 */
    row["Tags"] = [TAG_MEMBER].concat(gradeTags(r.grades)).join(", ");
    row["Published on online store"] = "true";
    /* 8.41 Status は出さない（1点ものも同じ・上の COLS のところに理由）。
       8.88 opt.status（まだ入れていない商品＝draft）のときだけ出す。 */
    if (statusOf(o)) row["Status"] = statusOf(o);
    row["Option1 name"] = s(o1.name);
    row["Option1 value"] = s(o1.value);
    row["SKU"] = oneSkuOf(r.id, o.date);
    row["Barcodes"] = digits(r.jan);
    row["Price"] = String(Math.round(num(r.price)));
    row["Charge tax"] = "true";
    row["Inventory tracker"] = "shopify";
    row["Inventory quantity"] = String(oneLeftOf(r));
    row["Continue selling when out of stock"] = "deny";
    row["Weight value (grams)"] = String(oneGramsOf(r));
    row["Weight unit for display"] = "g";
    row["Requires shipping"] = "true";
    row["Fulfillment service"] = "manual";
    row["Gift card"] = "false";
    row["SEO title"] = titleOf(r.name, 70);
    row["SEO description"] = "";
    row["Cost per item"] = costOf(r);
    row["Collection"] = s(o.collection);
    /* 8.87 写真の1枚目は商品の行に入れる（opt.images のときだけ）。 */
    if (o.images) {
      var ps = onePicsOf(r.pics);
      row["Product image URL"] = ps.length ? ps[0].url : "";
      row["Image position"] = ps.length ? "1" : "";
    }
    return row;
  }
  /* 8.87 2枚目からの写真の行（同じ Handle・写真の列だけ）。 */
  function oneImgRows(it) {
    var r = it || {}, ps = onePicsOf(r.pics), out = [];
    for (var i = 1; i < ps.length; i++)
      out.push({ "URL handle": oneHandleOf(r.id),
                 "Product image URL": ps[i].url,
                 "Image position": String(i + 1), _img: true });
    return out;
  }
  var IMG_COLS = ["Product image URL", "Image position"];
  /* 写真の列を足した列の並び（Gift card のうしろ）。 */
  function imgColsAdd(cols) {
    var c = cols.slice(), at = c.indexOf("Gift card");
    if (at < 0) return c.concat(IMG_COLS);
    return c.slice(0, at + 1).concat(IMG_COLS).concat(c.slice(at + 1));
  }
  /* 8.87 写真だけの直しCSV（Handle と写真の列だけ）。もう Shopify にある
     1点ものの写真を、いまの並びに置き換えるときに使う（カジが決めて作る）。
     写真が1枚も無い品は入れない（写真の列を空で読み込むと、Shopify の
     写真が消えるかどうかが公式の説明から読み切れないため）。 */
  function oneImgCsv(items, opt) {
    var o = opt || {}, rows = [], seen = {};
    for (var i = 0; i < (items || []).length; i++) {
      var r = items[i] || {}, ps = onePicsOf(r.pics);
      var h = oneHandleOf(r.id);
      if (!digits(r.id) || !ps.length || seen[h]) continue;
      seen[h] = 1;
      for (var j = 0; j < ps.length; j++)
        rows.push({ "URL handle": h, "Product image URL": ps[j].url,
                    "Image position": String(j + 1) });
    }
    return toCsv(["URL handle"].concat(IMG_COLS), rows, o.style);
  }
  function oneSplit(items, opt) {
    var go = [], no = [], seen = {};
    for (var i = 0; i < (items || []).length; i++) {
      var r = items[i] || {};
      var why = oneWhyNot(r);
      if (why) { no.push({ it: r, why: why }); continue; }
      var h = oneHandleOf(r.id);
      if (seen[h]) { no.push({ it: r, why: "同じ番号が2行あります（" + h + "）" });
                     continue; }
      seen[h] = 1;
      go.push(r);
    }
    return { go: go, no: no };
  }
  function oneRowsOf(items, opt) {
    var go = oneSplit(items, opt).go, out = [];
    for (var i = 0; i < go.length; i++) {
      out.push(oneRowOf(go[i], opt));
      if ((opt || {}).images) out = out.concat(oneImgRows(go[i]));
    }
    return out;
  }
  /* opt.images … 写真の列を出すか。出さないときは列ごと出さない
     （列が無ければ、Shopify にある写真はそのまま残る＝公式の説明）。 */
  function oneBuild(items, opt) {
    var o = opt || {};
    var cols = COLS.slice();
    if (!s(o.collection)) cols = cols.filter(function (c) {
      return c !== "Collection";
    });
    if (o.images) cols = imgColsAdd(cols);
    cols = statusColsAdd(cols, o);
    var rows = oneRowsOf(items, o);
    cols = seoAdd(cols, rows, o);
    return toCsv(cols, rows, o.style);
  }

  /* ---- CSV の文字 ---- */
  function q(v) {
    var t = s(v);
    return /[",\r\n]/.test(t) ? ('"' + t.replace(/"/g, '""') + '"') : t;
  }
  function toCsv(cols, rows, style) {
    var out = [headers(cols, style).map(q).join(",")];
    for (var i = 0; i < (rows || []).length; i++) {
      var r = rows[i] || {};
      var line = [];
      for (var j = 0; j < cols.length; j++) line.push(q(r[cols[j]]));
      out.push(line.join(","));
    }
    /* 公式どおり UTF-8・LF で保存する（画面側で BOM は付けない）。 */
    return out.join("\n") + "\n";
  }
  /* ---- 8.24 検索・サイトマップから隠す（seo.hidden）----
     会員用の商品は、ストアの検索・サイトマップ・検索エンジンに出したくない。
     Shopify は商品のメタフィールド `seo.hidden` に 1 を入れると外してくれる。
     **列の名前はストアの書き出しに合わせる**ので ⚙ で入れてもらう
     （空のときは列を出さない＝今までどおり）。
     ⚠ メタフィールドの定義（設定→カスタムデータ→商品）を先に作ること。 */
  function seoCol(opt) { return s((opt || {}).seoHidden).trim(); }
  function seoAdd(cols, rows, opt) {
    var c = seoCol(opt);
    if (!c) return cols;
    for (var i = 0; i < (rows || []).length; i++) {
      /* 画像だけの行（Handle だけの行）には入れない。 */
      if (rows[i] && rows[i]._img) continue;
      if (rows[i] && (rows[i]["Title"] !== undefined
                      || rows[i]["URL handle"] !== undefined
                      || rows[i]["Handle"] !== undefined)) rows[i][c] = "1";
    }
    return cols.concat([c]);
  }
  function build(items, opt) {
    var o = opt || {};
    var cols = COLS.slice();
    /* Collection を使わないときは列ごと外す（空で上書きしないため）。 */
    if (!s(o.collection)) cols = cols.filter(function (c) {
      return c !== "Collection";
    });
    cols = statusColsAdd(cols, o);
    var rows = rowsOf(items, o);
    cols = seoAdd(cols, rows, o);
    return toCsv(cols, rows, o.style);
  }

  /* ---- 在庫CSV（ロケーションが2つ以上の店）----
     Handle / Location / Option1 Value が必須。On hand (current) を空に
     しておくと「うっかり上書きを防ぐ検査」が外れるので、新しく置くときの
     Not stocked だけを入れる。 */
  /* 在庫CSV は商品CSV と**別の形**。公式（Exporting and importing inventory
     with a CSV file・2026-11-10 に確認）の表どおり、オプションの列名は
     **`Option 1 Name` / `Option 1 Value`（数字の前後に空き）**。
     商品CSV の `Option1 Name`（空きなし）とは違うので混ぜない。 */
  var INV_COLS = ["Handle", "Title", "Option 1 Name", "Option 1 Value", "SKU",
                  "Location", "On hand (current)", "On hand (new)"];
  function invCsv(items, opt) {
    var o = opt || {};
    var loc = s(o.location);
    var o1 = o.option1 || OPT1;
    var rows = [];
    for (var i = 0; i < (items || []).length; i++) {
      var r = items[i] || {};
      var jan = digits(r.jan);
      if (!/^\d{8,14}$/.test(jan)) continue;
      if (maxOf(r) <= 0) continue;
      rows.push({
        "Handle": handleOf(jan), "Title": titleOf(r.name),
        "Option 1 Name": s(o1.name), "Option 1 Value": s(o1.value),
        "SKU": skuOf(jan, o.date), "Location": loc,
        /* 置いていない場所に新しく置くときは Not stocked（公式の例）。 */
        "On hand (current)": o.first ? "Not stocked" : "",
        /* 6.194（【4】）在庫は上限 − 取り込んだ注文の点数。 */
        "On hand (new)": String(leftOf(r))
      });
    }
    return toCsv(INV_COLS, rows);
  }

  /* ================= 英語（翻訳CSV）=================
     Shopify の翻訳CSVは **設定→言語** の Export / Import で出し入れする
     （Translate & Adapt アプリ自体に CSV は無い・2026-11-10 に確認）。
     行を特定する Identification 列は **Shopify の内部ID**で、JAN も
     Handle も入っていないので、**pj が先に作ることはできない**。
     そこで「Shopify から出した CSV を読み、Default content（日本語）で
     突き合わせて Translated content に英題を入れて返す」形にする。 */
  function splitCsv(text) {
    var rows = [], row = [], cur = "", qd = false;
    var t = s(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (qd) {
        if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else qd = false; }
        else cur += c;
        continue;
      }
      if (c === '"') { qd = true; continue; }
      if (c === ",") { row.push(cur); cur = ""; continue; }
      if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; continue; }
      cur += c;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  /* 翻訳CSV の列（Shopify のエクスポートの並び）。名前で引くので順は見ない。 */
  var TR_DEF = "Default content";
  var TR_OUT = "Translated content";
  var TR_FIELD = "Field";
  var TR_TYPE = "Type";
  /* map … { 日本語の商品名: 英語の商品名 }。
     opt.fields … 入れる項目（既定は title だけ）。
     返り：{ text, n（入れた行数）, miss（map にあって使われなかった名前）,
             rows（CSV の行数）, cols（列が見つかったか）} */
  function transFill(text, map, opt) {
    var o = opt || {};
    var rows = splitCsv(text);
    var out = { text: s(text), n: 0, miss: [], rows: 0, cols: false, hit: {} };
    if (!rows.length) return out;
    var head = rows[0].map(function (x) { return s(x).trim(); });
    var iDef = head.indexOf(TR_DEF), iOut = head.indexOf(TR_OUT);
    var iField = head.indexOf(TR_FIELD), iType = head.indexOf(TR_TYPE);
    if (iDef < 0 || iOut < 0) return out;
    out.cols = true;
    var fields = (o.fields && o.fields.length) ? o.fields : ["title"];
    var m = map || {};
    /* 突き合わせは**癖を外した名前**でも効くようにする。
       map の鍵が MW のままの名前（【新品】…★）でも、CSV 側の
       Default content（Shopify に入れた名前）と結びつくように。 */
    var norm = {};
    for (var k0 in m) if (Object.prototype.hasOwnProperty.call(m, k0)) {
      var t0 = titleOf(k0);
      if (t0 && norm[t0] === undefined) norm[t0] = k0;
    }
    for (var r = 1; r < rows.length; r++) {
      var line = rows[r];
      if (!line || line.length < head.length) continue;
      out.rows++;
      if (iField >= 0) {
        var f = s(line[iField]).trim().toLowerCase();
        if (fields.indexOf(f) < 0) continue;
      }
      if (iType >= 0 && o.type && s(line[iType]).trim() !== o.type) continue;
      var ja = s(line[iDef]).trim();
      if (!ja) continue;
      var key = (m[ja] !== undefined) ? ja
        : ((m[titleOf(ja)] !== undefined) ? titleOf(ja)
          : (norm[titleOf(ja)] !== undefined ? norm[titleOf(ja)] : null));
      if (key === null) continue;
      var en = m[key];
      if (!en) continue;
      line[iOut] = s(en);
      out.hit[key] = 1;
      out.n++;
    }
    for (var k in m) if (Object.prototype.hasOwnProperty.call(m, k))
      if (!out.hit[k]) out.miss.push(k);
    out.text = rows.map(function (l) { return l.map(q).join(","); }).join("\n") + "\n";
    return out;
  }

  var API = {
    isGame: isGame, weightOf: weightOf,
    /* 8.81 箱ものの「送料用の重さ」と、会員便の段に足す箱ものの段。 */
    BOX_G: BOX_G, BOX_FROM: BOX_FROM, boxG: boxG, boxWayOf: boxWayOf,
    realG: realG, tiersBox: tiersBox, tiersText: tiersText,
    tiersRows: tiersRows,
    /* 8.119 カードの送料はプランごとに1つの書き方。 */
    planShipText: planShipText, planShipRange: planShipRange, SHIP_FREE_TEXT: SHIP_FREE_TEXT, SHIP_FREE_PLANS: SHIP_FREE_PLANS,
    COLS: COLS, INV_COLS: INV_COLS, OPT1: OPT1, GRADES: GRADES,
    COL_OLD: COL_OLD, colName: colName, headers: headers,
    TAG_MEMBER: TAG_MEMBER, SHIP_SMALL: SHIP_SMALL, SHIP_BOX: SHIP_BOX,
    SHIP_TIERS: SHIP_TIERS, tierOf: tierOf, shipSteps: shipSteps,
    tiersOf: tiersOf, SHIP_WAYS: SHIP_WAYS, SHIP_UNSURE: SHIP_UNSURE,
    wayOf: wayOf, dimsOf: dimsOf, wayFits: wayFits, fitWay: fitWay,
    thinKishu: thinKishu, isThinKind: isThinKind, shipWay: shipWay, guessWay: guessWay, guessOptOf: guessOptOf, GUESS_OK: GUESS_OK, GUESS_NG: GUESS_NG,
    guessBigWay: guessBigWay, BIG_OK: BIG_OK, BIG_NG: BIG_NG, BIG_CM: BIG_CM,
    cpFits: cpFits, PACK_TXT: PACK_TXT,
    shipUnit: shipUnit, shipLine: shipLine,
    CP: CP, NOTE_JA: NOTE_JA, kishuJa: kishuJa,
    NAME_NG: NAME_NG, PLAT_NG: PLAT_NG, TOKU_RE: TOKU_RE,
    splitToku: splitToku, tokuOf: tokuOf, tidy: tidy,
    handleOf: handleOf, skuOf: skuOf, ymdOf: ymdOf, titleOf: titleOf,
    bodyOf: bodyOf, amzUrl: amzUrl, shipTag: shipTag, gradeTags: gradeTags,
    /* 8.83 お一人の上限のタグ。 */
    QTY_PRE: QTY_PRE, qtyTags: qtyTags, qtyText: qtyText,
    tagsOf: tagsOf, rowOf: rowOf, rowsOf: rowsOf, toCsv: toCsv, build: build,
    /* 8.80 Shopify の管理 API に渡す形（自動配信）。 */
    apiOf: apiOf, API_STATUS: API_STATUS, costOf: costOf,
    bigGame: bigGame, THIN_G: THIN_G,
    maxOf: maxOf, leftOf: leftOf, whyNot: whyNot, split: split,
    seoCol: seoCol, seoAdd: seoAdd,
    ONE_SHIP: ONE_SHIP, ONE_NOTE_JA: ONE_NOTE_JA,
    oneHandleOf: oneHandleOf, oneSkuOf: oneSkuOf, isOne: isOne,
    oneShipOf: oneShipOf, oneShipName: oneShipName, oneGramsOf: oneGramsOf,
    oneLeftOf: oneLeftOf, oneWhyNot: oneWhyNot, oneBodyOf: oneBodyOf,
    oneRowOf: oneRowOf, oneSplit: oneSplit, oneRowsOf: oneRowsOf,
    oneBuild: oneBuild,
    /* 8.88 会員用・1点ものの Status（まだ入れていない商品は draft）。 */
    MEMBER_STATUS: MEMBER_STATUS, statusOf: statusOf, statusColsAdd: statusColsAdd,
    /* 8.87 1点ものの写真（複数枚）。 */
    ONE_PICS_MAX: ONE_PICS_MAX, ONE_PIC_MIN: ONE_PIC_MIN, onePicOk: onePicOk,
    onePicsOf: onePicsOf, onePicSmall: onePicSmall, onePicsSig: onePicsSig,
    oneImgRows: oneImgRows, oneImgCsv: oneImgCsv, IMG_COLS: IMG_COLS,
    invCsv: invCsv, splitCsv: splitCsv, transFill: transFill,
    weightOf: weightOf,
    TR_DEF: TR_DEF, TR_OUT: TR_OUT
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof globalThis !== "undefined") globalThis.PJ_SHOPCSV = API;
})();
