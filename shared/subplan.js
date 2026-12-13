/* 会員向け Discord のプランの表（8.11・【Y】）
   画面（index.html）・pj-sync（proxy-sync/worker.js）・
   Discord の道具（discord/*.mjs）の**すべて**で使うので、
   表はこの1ファイルだけに置く（pricing.js・mwcsv.js・mwstat.js・shopcsv.js・
   subprice.js・mwfee.js・mwsite.js と同じ決まり）。

   いまはモニターだけ動かす。ライト・スタンダード・プレミアムは
   **設定だけ持って止めておく**（on を false にしてある）。

     key      … プランの記号（Discord のロール名と同じ）
     name     … 画面に出す名前
     ch       … 送り先のチャンネル（⚙ の subCh<Key> に Discord の ID を入れる）
     kinds    … 配信する商品の種類（'game' ＝ ゲームソフト通常版だけ／
                 'all' ＝ 全部／'one' ＝ 1点ものも先行で出す）
     n        … 1回に送る件数の上限
     q        … 1商品あたり買える数
     on       … いま動かすか（モニターだけ true）

   ⚙ で変えられるもの（Worker の subSettings が渡す）
     on<Key>  … そのプランを動かすか
     n<Key>   … 1回の件数　q<Key> … 1商品あたりの数　ch<Key> … チャンネルID
     ship<Key>… カードの「送料」の文（8.17）。空なら重さから出した文を使う
                （モニターは「4本以上 送料無料」など、プランごとに変えられる） */
(function (root) {
  "use strict";
  /* 8.45（段②・カジの依頼）n は **1回に「新しく出す」件数**。
     すでに出してあるカードは数に入れない（値段と残り数の書き換えだけ）。

     8.82（カジの依頼・料金表の見直し）**上限の数字はこの表の1か所**。
       モニター     … 1回のリスト 5件まで／1商品 1点まで（今のまま）
       ライト       … 5件まで／1点まで
       スタンダード … 20件まで／2点まで
       プレミアム   … 50件まで／5点まで
     ⚙で変えられる（下の limIds の名前）。月額の金額は pj に持たせない。 */
  var PLANS = [
    { key: "monitor",  name: "モニター",     kinds: "game", n: 5, q: 1, w: 5,
      /* 8.21（【1】）normal … **通常版だけ**のプラン（限定版・特装版などを外す）。
         8.45 モニターは⚙でクリックポストで送れる品まで広げられる。 */
      normal: true,
      on: true,  note: "通常版のゲーム（⚙でクリックポストの品まで）"
        + "・1回に新しく5件・1商品1点まで" },
    { key: "light",    name: "ライト",       kinds: "game", n: 5, q: 1, w: 5,
      on: false, note: "ゲームソフト全件（いまは止めています）" },
    { key: "standard", name: "スタンダード", kinds: "all",  n: 20, q: 2, w: 20,
      on: false, note: "全部（いまは止めています）" },
    { key: "premium",  name: "プレミアム",   kinds: "one",  n: 50, q: 5, w: 50,
      on: false, note: "全部＋1点もの（先行）（いまは止めています）" }
  ];
  /* ===== 8.21（【1】）通常版かどうか =====
     モニターは「ゲームソフト通常版のみ」なのに、限定版・初回生産の商品が
     案に入っていた（2026-11-14・カジの報告）。
     **言葉の表はここ1か所だけ**。⚙「通常版でない言葉」（subNormalNg）で
     足せる（読点・カンマ・改行・空白で区切る）。

     見分け方
       ① 下の言葉が商品名にあれば「通常版ではない」
       ② 無くて「通常版」と書いてあれば通常版
       ③ 無くて「版」が入っているだけなら **通常版か要確認**（印を出す）
          … 「薔薇と椿 〜お豪華絢爛版〜」のように作品名に「版」が入るものは
            通常版なので、外さずに印だけ出す
     見るのは**掃除したあとの名前**（6.194 の titleOf）。
     【特典】…の中の「限定版特典」「同梱」で外さないため。 */
  var NORMAL_NG = [
    "限定版", "特装版", "初回限定", "初回生産", "完全生産限定", "数量限定",
    "豪華版", "コレクターズ", "コレクター", "同梱", "セット", "BOX",
    "ＢＯＸ", "ボックス", "DXパック", "DX パック", "デラックスエディション",
    "プレミアムエディション", "アニバーサリーエディション", "特別版",
    "ツインパック", "ダブルパック", "トリプルパック"
  ];
  /* 8.82 より前に出したカードに書いてある「お一人◯点まで」（前の既定）。
     出ているカードの数字は、カジが決めるまで書き換えない（下の keepQ）。 */
  var LEGACY_Q = { monitor: 1, light: 2, standard: 5, premium: 5 };
  var N_MAX = 200;                 // 1回に送れる件数の上限の上限
  var Q_MAX = 99;                  // 1商品あたりの数の上限
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function s(v) { return (v === null || v === undefined) ? "" : String(v); }
  function keyUp(k) { return s(k).charAt(0).toUpperCase() + s(k).slice(1); }
  /* 商品名の掃除（6.194）は shared/shopcsv.js の1か所だけ。
     読めないときは元の名前で見る（判定が消えないように）。 */
  function shopMod() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_SHOPCSV) return g.PJ_SHOPCSV;
    if (typeof require === "function") {
      try { return require("./shopcsv.js"); } catch (e) { return null; }
    }
    return null;
  }
  function cleanName(v) {
    var S = shopMod();
    var t = (S && typeof S.titleOf === "function") ? S.titleOf(v, 200) : s(v);
    return t || s(v);
  }
  /* ⚙ で足した言葉を入れた表。 */
  function ngWords(cfg) {
    var add = s((cfg || {}).subNormalNg).split(/[,、\s\n]+/)
      .map(function (x) { return x.trim(); }).filter(Boolean);
    var out = NORMAL_NG.slice();
    for (var i = 0; i < add.length; i++)
      if (out.indexOf(add[i]) < 0) out.push(add[i]);
    return out;
  }
  /* 通常版か。{ ok, hit, maybe } を返す。
     ok=false … 通常版ではない（hit がその言葉）
     maybe=true … 通常版か要確認（名前に「版」が入っているだけ） */
  /* big を渡すと（＝採寸がクリックポストに入らないゲーム）、商品名に
     「限定版」が無くても**限定版とみなす**（8.58・決まりは
     shared/shopcsv.js の bigGame の1か所）。 */
  function normalOf(name, words, big) {
    if (big) return { ok: false, hit: "採寸から（箱）", maybe: false,
                      big: true };
    var t = cleanName(name);
    var up = t.toUpperCase();
    var list = (words && words.length) ? words : NORMAL_NG;
    for (var i = 0; i < list.length; i++) {
      var w = s(list[i]).trim();
      if (!w) continue;
      if (up.indexOf(w.toUpperCase()) >= 0)
        return { ok: false, hit: w, maybe: false };
    }
    if (t.indexOf("通常版") >= 0) return { ok: true, hit: "", maybe: false };
    return { ok: true, hit: "", maybe: t.indexOf("版") >= 0 };
  }
  function plan(key) {
    for (var i = 0; i < PLANS.length; i++)
      if (PLANS[i].key === s(key)) return PLANS[i];
    return null;
  }
  /* ⚙（settings）を当てたプランの表。cfg は画面の⚙の値をそのまま渡す。 */
  /* ===== 8.136（段C・カジの決定）全件のチャンネル1本 =====
     ⚙「全件のチャンネルに1本化」（subAllOn）を入にすると、会員の配信は**全件のチャンネル**（⚙ subChAll）
     だけになる。モニター・ライト・スタンダード・プレミアムのチャンネルには**新しく出さない**（on を切にする）。
       ・全件のチャンネルには、配れる商品を**どのプランにも同じ**に出す（grades は見ない・1点ものは出さない）
       ・1回に新しく出す件数は ⚙ subLimNAll（既定20・1〜200）
       ・カードの上限は「お一人 ライト1点・スタンダード2点・プレミアム5点まで／残り◯点」（qText）
       ・1点ものは今までどおり #目玉商品-先行（プレミアム）に先に出し、時間が来たら全件のチャンネルに出す
     切のあいだは今までと同じ（表は4つのプランのまま）。 */
  /* 8.137（カジの依頼）全件のチャンネルに**新しく出す**のは、粗利の目安（Amazon の実売 − 手数料 − 会員価格）が
     ⚙ subAllGrossMin（既定 ¥300）以上の品だけ。粗利が分からない品も新しくは出さない。出ているカードは今までどおり書き換える。 */
  var ALL_GROSS_MIN = 300;
  function allGrossMin(cfg) {
    var v = s((cfg || {}).subAllGrossMin).trim();
    if (v === "") return ALL_GROSS_MIN;
    var n = Math.round(Number(v));
    return (isFinite(n) && n >= 0 && n <= 99999) ? n : ALL_GROSS_MIN;
  }
  var ALL = { key: "all", name: "全件", kinds: "all", n: 20,
              note: "配れる商品の全部（どのプランも同じチャンネル）" };
  var PAID = ["light", "standard", "premium"];
  function allOn(cfg) { return bool((cfg || {}).subAllOn, false); }
  /* 「お一人 ライト1点・スタンダード2点・プレミアム5点まで」（プランの表の上限から）。 */
  function qAllText(plans) {
    var a = [];
    for (var i = 0; i < PAID.length; i++) {
      var h = (plans || []).filter(function (p) { return p.key === PAID[i]; })[0];
      if (h && num(h.q) > 0) a.push(s(h.name) + Math.round(num(h.q)) + "点");
    }
    return a.length ? ("お一人 " + a.join("・") + "まで") : "";
  }
  /* 8.139（カジの依頼）「1回に新しく出す件数」の 0 は**全部**（まだ出していない品を全部出す）。 */
  var N_ALL = 9999;
  function allN(cfg) {
    var v = s((cfg || {}).subLimNAll).trim();
    if (v === "") return ALL.n;
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < 0) return ALL.n;
    return (n === 0) ? N_ALL : Math.min(N_MAX, n);
  }
  function allPlan(cfg, plans) {
    var o = cfg || {};
    var n = allN(o);
    return { key: ALL.key, name: ALL.name, kinds: ALL.kinds, note: ALL.note,
             w: 0, q: 0, on: true, all: true, grossMin: allGrossMin(o),
             n: n, nAll: n === N_ALL,
             qText: qAllText(plans || list4(o)),
             ship: "", normal: false, ng: ngWords(o),
             ch: s(o.subChAll).replace(/\D/g, "") };
  }
  /* ===== 8.139（カジの決定）全件をジャンル別のチャンネルに分ける =====
     ⚙のゲーム・フィギュア・グッズのチャンネルID（subChAllGame／subChAllFigure／subChAllGoods）が1つでも入っていれば、
     全件のチャンネル1本の代わりに**ジャンルごとのチャンネル**に出す（中身・上限・下限・並びは全件と同じ）。
     ジャンルの決め方（ここ1か所・pj-sync と画面が同じものを読む）
       ① MW の機種の記号（⚙ subGenreMap「記号=ゲーム」の表。大文字小文字は見ない）
       ② 商品名の言葉（shared/shipguess.js の種類の表。フィギュア → フィギュア、ほかの種類 → グッズ）
       ③ Amazon の商品の種類（FIGURE → フィギュア・VIDEO_GAME → ゲーム）
       ④ どれにも当たらない → 「その他」。⚙ subChAllOther が空ならグッズ（カジの決定）
     ACCE・accessory などの記号は表に入れない（アクリルペンスタンドのようなグッズも入っているため・カジの決定）。
     1点ものは機種が無いので、②からで決める（分からなければグッズ）。 */
  /* 8.151（カジの依頼）「周辺機器」（acce）を足した。並びは Discord のチャンネルと同じ
     （#ゲーム／#周辺機器／#フィギュア／#グッズ／#その他）。 */
  var GENRES = [
    { g: "game", key: "all_game", name: "ゲーム", cfgCh: "subChAllGame" },
    { g: "acce", key: "all_acce", name: "周辺機器", cfgCh: "subChAllAcce" },
    { g: "figure", key: "all_figure", name: "フィギュア", cfgCh: "subChAllFigure" },
    { g: "goods", key: "all_goods", name: "グッズ", cfgCh: "subChAllGoods" },
    { g: "other", key: "all_other", name: "その他", cfgCh: "subChAllOther" }
  ];
  var GENRE_JA = { game: "ゲーム", acce: "周辺機器", figure: "フィギュア", goods: "グッズ", other: "その他", all: "全件" };
  /* ===== 8.151 周辺機器の見分け方 =====
     会員向けの品（MW の候補）は eBay のカテゴリ番号を D1 に持っていない（出品リストの行だけが持つ）ので、
       ① eBay のカテゴリ番号（行に cat があるとき）：117042 コントローラー・171831 ケース・171821 ヘッドセット・
          171837 画面保護フィルム・171858 充電器・ドック・171814 ケーブル・アダプター
       ② 商品名の言葉（強い言葉）：コントローラー・ヘッドセット・保護フィルム・充電器・ケーブル など → 機種に関係なく周辺機器
       ③ 商品名の言葉（弱い言葉）：ケース・ポーチ・カバー・グリップ・スタンド など → 機種がゲーム機か ACCE／accessory のときだけ
          （「アクリルスタンド」「ペンケース」のようなグッズを周辺機器にしないため）
       ④ Amazon の商品の種類（コントローラー・ゲームの周辺機器・ヘッドホン・ケーブル・充電器）
     で見分ける。⚙ subAcceWords で強い言葉を足せる（読点・改行区切り）。 */
  var ACCE_CATS = ["117042", "171831", "171821", "171837", "171858", "171814"];
  var ACCE_STRONG = ["コントローラ", "プロコン", "ジョイコン", "Joy-Con", "ヘッドセット", "イヤホン", "ヘッドホン",
    "保護フィルム", "液晶保護", "ガラスフィルム", "充電器", "充電スタンド", "充電ドック", "ドック", "ケーブル",
    "アダプタ", "ACアダプター", "バッテリー", "メモリーカード", "microSD", "キャリングケース"];
  var ACCE_WEAK = ["ケース", "ポーチ", "カバー", "グリップ", "スタンド", "バッグ", "収納", "ハンドル", "スキンシール"];
  var ACCE_KISHU = ["acce", "accessory"];
  /* 弱い言葉があっても周辺機器にしない言葉（アクリルペンスタンド・キーホルダーのようなグッズ）。 */
  var ACCE_NOT = ["アクリル", "ペン", "キーホルダー", "ぬいぐるみ", "缶バッジ", "ラバー", "ステッカー", "ポスター", "タペストリー"];
  var ACCE_PT = /VIDEO_GAME_CONTROLLER|VIDEO_GAME_ACCESSOR|HEADPHONES|ELECTRONIC_CABLE|CHARGING_ADAPTER|POWER_BANK|SCREEN_PROTECTOR|CARRYING_CASE/;
  function hontaiOf(name, cfg) {
    var nm = s(name);
    if (nm.indexOf("本体") < 0) return false;
    return !hasWord(nm, acceWords(cfg)) && !hasWord(nm, ACCE_WEAK) && !hasWord(nm, ["フィルム", "保護"]);
  }
  /* ===== 8.164（カジの報告）作品名が周辺機器の言葉に当たる =====
     「忘却バッテリー おやすみアクリルストラップ BOX」が、強い言葉「バッテリー」で #周辺機器 に入っていた。
       ① 作品名など、周辺機器の言葉を含むが周辺機器でない言葉（ACCE_TITLE_NOT・⚙ subAcceNot で足せる）は、
          商品名から外してから言葉を見る
       ② MW の機種の記号がグッズ・フィギュアの記号（⚙の表・既定の表）の品は、商品名の言葉で周辺機器にしない
          （記号を優先。eBay のカテゴリ・Amazon の商品の種類は今までどおり見る）
       ③ ゲーム機の記号でない品は、商品名にグッズの言葉（ACCE_GOODS：アクリル・キーホルダー・缶バッジ など）が
          あれば、強い言葉があっても周辺機器にしない
     ゲーム機の記号（NS・P5 など）の品の見分け方は変えない。 */
  var ACCE_TITLE_NOT = ["忘却バッテリー"];
  var ACCE_GOODS = ["アクリル", "キーホルダー", "ぬいぐるみ", "缶バッジ", "缶バッヂ", "ステッカー", "ポスター", "タペストリー",
    "ラバーストラップ", "ラバスト", "ブロマイド", "クリアファイル"];
  function acceNotWords(cfg) {
    var add = s((cfg || {}).subAcceNot).split(/[、,\n\r]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return ACCE_TITLE_NOT.concat(add);
  }
  /* 商品名から、周辺機器でない言葉（作品名など）を外す（大文字小文字は見ない）。 */
  function acceName(name, cfg) {
    var t = s(name), ws = acceNotWords(cfg);
    for (var i = 0; i < ws.length; i++) {
      var w = s(ws[i]);
      if (!w) continue;
      var lo = t.toLowerCase(), wl = w.toLowerCase(), at = lo.indexOf(wl);
      while (at >= 0) { t = t.slice(0, at) + " " + t.slice(at + w.length); lo = t.toLowerCase(); at = lo.indexOf(wl); }
    }
    return t;
  }
  function acceWords(cfg) {
    var add = s((cfg || {}).subAcceWords).split(/[、,\n\r]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return ACCE_STRONG.concat(add);
  }
  function hasWord(name, words) {
    var t = s(name).toLowerCase();
    for (var i = 0; i < words.length; i++) if (words[i] && t.indexOf(s(words[i]).toLowerCase()) >= 0) return words[i];
    return "";
  }
  /* 周辺機器か（{ by } か null）。gameKishu … 機種がゲーム機か。 */
  /* goodsKishu … 8.164 機種の記号がグッズ・フィギュアの記号か（商品名の言葉で周辺機器にしない）。 */
  function acceOf(r, gameKishu, cfg, goodsKind, goodsKishu) {
    var cat = s(r.cat || r.ebay_cat).replace(/\D/g, "");
    if (cat && ACCE_CATS.indexOf(cat) >= 0) return { by: "eBay のカテゴリ" };
    /* 8.164 ① 作品名などを外してから言葉を見る。 */
    var nm = acceName(r.name, cfg);
    var k = s(r.kishu).trim().toLowerCase();
    if (!goodsKishu) {
      /* 8.164 ③ ゲーム機の記号でない品は、グッズの言葉があれば強い言葉でも周辺機器にしない。 */
      var sw = hasWord(nm, acceWords(cfg));
      if (sw && (gameKishu || !hasWord(nm, ACCE_GOODS))) return { by: "商品名", word: sw };
      /* 弱い言葉は、商品名でグッズの種類（アクリル・缶バッジ など・shared/shipguess.js）と分かる品には使わない。 */
      var ww = (!goodsKind && (gameKishu || ACCE_KISHU.indexOf(k) >= 0) && !hasWord(nm, ACCE_NOT)) ? hasWord(nm, ACCE_WEAK) : "";
      if (ww) return { by: "商品名", word: ww };
    }
    if (ACCE_PT.test(s(r.ptype).toUpperCase())) return { by: "商品の種類" };
    return null;
  }
  function feeMod() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_MWFEE) return g.PJ_MWFEE;
    if (typeof require === "function") { try { return require("./mwfee.js"); } catch (e) { return null; } }
    return null;
  }
  function sgMod() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_SHIPGUESS) return g.PJ_SHIPGUESS;
    if (typeof require === "function") { try { return require("./shipguess.js"); } catch (e) { return null; } }
    return null;
  }
  /* 機種の記号 → ジャンルの表の既定（⚙ subGenreMap が空のとき）。 */
  function genreMapDef() {
    var F = feeMod(), out = [];
    if (F) {
      Object.keys(F.GAME || {}).forEach(function (k) { out.push(k + "=ゲーム"); });
      Object.keys(F.HOBBY || {}).forEach(function (k) { out.push(k + "=フィギュア"); });
    }
    out.push("b2cchara_goods=グッズ");
    out.push("character goods=グッズ");
    /* 8.155（カジの決定・2026-12-03）#その他 に入っていた記号の寄せ先。
       STAT（キャラものの文具）・MOBE（スマホ用のキャラグッズ）はグッズ、NSHD（Switch の本体・周辺機器）は周辺機器
       （本体は genreOf の「本体」の決まりで #ゲーム）。TTBK・GA・STOW・MH4・ETC はそのまま（#その他）。 */
    out.push("STAT=グッズ");
    out.push("MOBE=グッズ");
    out.push("NSHD=周辺機器");
    return out.join("\n");
  }
  function genreWord(v) {
    var x = s(v).trim().toLowerCase();
    if (x === "ゲーム" || x === "game") return "game";
    if (x === "フィギュア" || x === "figure") return "figure";
    if (x === "グッズ" || x === "goods") return "goods";
    if (x === "周辺機器" || x === "acce" || x === "accessory") return "acce";
    if (x === "その他" || x === "other") return "other";
    return "";
  }
  /* 「記号=ジャンル」の表（1行1つ・# で始まる行は飛ばす）→ { 小文字の記号: ジャンル }。 */
  function genreMap(cfg) {
    var raw = s((cfg || {}).subGenreMap);
    if (!raw.trim()) raw = genreMapDef();
    var m = {};
    raw.split(/[\n\r]+/).forEach(function (line) {
      var l = line.trim();
      if (!l || l.charAt(0) === "#") return;
      var i = l.indexOf("=");
      if (i < 0) return;
      var k = l.slice(0, i).trim().toLowerCase(), g = genreWord(l.slice(i + 1));
      if (k && g) m[k] = g;
    });
    return m;
  }
  /* その品のジャンル（{ g, by }）。map … genreMap の返り。 */
  function genreOf(row, map, cfg) {
    var r = row || {};
    var m = map || genreMap({});
    var k = s(r.kishu).trim().toLowerCase();
    /* 8.151 周辺機器を先に見る（ゲーム機の記号で売られているコントローラーなどがあるため）。
       ⚙の表で「記号=周辺機器」と決めた記号は、表のとおり。 */
    /* 8.155（カジの決定）周辺機器の記号（NSHD など）でも、**本体**（Switch 本体・Switch 2 本体 など）は #ゲーム。
       「本体カバー」「本体保護フィルム」「本体収納ケース」のような周辺機器の言葉がある品は周辺機器のまま。 */
    if (k && m[k] === "acce" && hontaiOf(r.name, cfg)) return { g: "game", by: "商品名（本体）" };
    if (k && m[k] === "acce") return { g: "acce", by: "機種" };
    var S = sgMod();
    var kd0 = (S && typeof S.kindOf === "function") ? S.kindOf(s(r.name), {}) : null;
    if (!(kd0 && kd0.ja === "フィギュア")) {
      var ac = acceOf(r, !!(k && m[k] === "game"), cfg, !!kd0, !!(k && (m[k] === "goods" || m[k] === "figure")));
      if (ac) return { g: "acce", by: ac.by, word: ac.word || "" };
    }
    if (k && m[k]) return { g: m[k], by: "機種" };
    var kd = (S && typeof S.kindOf === "function") ? S.kindOf(s(r.name), {}) : null;
    if (kd && kd.ja === "フィギュア") return { g: "figure", by: "商品名" };
    if (kd) return { g: "goods", by: "商品名" };
    var pt = s(r.ptype).toUpperCase();
    if (/FIGURE|STATUE/.test(pt)) return { g: "figure", by: "商品の種類" };
    if (/VIDEO_GAME/.test(pt)) return { g: "game", by: "商品の種類" };
    /* 8.152（カジの確認）MW の機種 ACCE・accessory はアニメグッズ（缶バッジ・アクスタ・キーホルダーなど）なので、
       周辺機器の言葉が無ければ #その他 ではなくグッズに寄せる。 */
    if (ACCE_KISHU.indexOf(k) >= 0) return { g: "goods", by: "機種（ACCE）" };
    return { g: "other", by: "" };
  }
  /* 行き先のジャンル。8.151 からは**チャンネルID が空のジャンルは 'all'**（#リスト-全件 に出す・移行のあいだ困らないように）。
     p.routed … チャンネルID の入っているジャンル（{ game:1 … }）。 */
  function genreTo(row, plan) {
    var p = plan || {};
    var g = genreOf(row, p.gmap, p.gcfg).g;
    if (p.routed && !p.routed[g]) return "all";
    return g;
  }
  function genreRouted(cfg) {
    var o = cfg || {}, out = {};
    GENRES.forEach(function (x) { if (s(o[x.cfgCh]).replace(/\D/g, "")) out[x.g] = 1; });
    return out;
  }
  function genreOn(cfg) {
    var o = cfg || {};
    if (!allOn(o)) return false;
    return Object.keys(genreRouted(o)).length > 0;
  }
  /* チャンネルID の入っているジャンルのプランと、残り（ID が空のジャンル）を出す #リスト-全件（key 'all'・fallback）。 */
  function genrePlans(cfg, plans) {
    var o = cfg || {};
    var base = allPlan(o, plans);
    var gm = genreMap(o);
    var routed = genreRouted(o);
    var out = GENRES.filter(function (x) { return routed[x.g]; }).map(function (x) {
      var p = {};
      for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) p[k] = base[k];
      p.key = x.key; p.name = x.name; p.genre = x.g; p.gmap = gm; p.gcfg = o; p.routed = routed;
      p.otherOn = !!routed.other;
      p.note = x.name + "（全件のジャンル別）";
      p.ch = s(o[x.cfgCh]).replace(/\D/g, "");
      return p;
    });
    if (Object.keys(routed).length < GENRES.length) {
      var f = {};
      for (var k2 in base) if (Object.prototype.hasOwnProperty.call(base, k2)) f[k2] = base[k2];
      f.genre = "all"; f.gmap = gm; f.gcfg = o; f.routed = routed; f.fallback = true;
      f.note = "チャンネルID が空のジャンル（" + GENRES.filter(function (x) { return !routed[x.g]; })
        .map(function (x) { return x.name; }).join("・") + "）";
      out.push(f);
    }
    return out;
  }
  /* 全件のチャンネル（1本・ジャンル別）のプランか。 */
  function isAll(key) { var k = s(key); return k === ALL.key || k.indexOf(ALL.key + "_") === 0; }
  /* 8.146（カジの連絡・2026-12-02）プラン別のチャンネル（#リスト-モニター／ライト／スタンダード／プレミアム）は
     Discord から消した。全件に1本化しているあいだは、この4つを「未使用」（retired）にして
     **チャンネルID を空にする**（⚙に残っている ID・消したチャンネルの ID でも、配信・書き換え・トピック・
     一覧・予告のどれもそのチャンネルに触らない）。元の ID は chOld に残す（pj-sync が古いカードを飛ばすのに使う）。
     上限（お一人◯点・1週間に◯点）は全件のカードの書き方と1週間の上限に使うので、そのまま残す。 */
  /* ===== 8.163（カジの依頼）一覧だけを出すチャンネル（⚙ subChIdxOnly・既定は空）=====
     入っているときは、そのチャンネルには**カードを出さず**、一覧（ピン留め）と「今週の新着」だけを出す
     （一覧はジャンルのチャンネルのカードをまとめ、ジャンルごとに見出しを分ける・pj-sync の subIndexAll）。
     カードはジャンルのチャンネル（#ゲーム／#フィギュア／#グッズ／#周辺機器／#その他）にだけ出す。
     ジャンルのチャンネルが1つも入っていないときは効かない（カードの行き先が無くなるため）。 */
  var IDX_CATS = ["ゲーム", "フィギュア", "グッズ", "周辺機器", "その他"];
  function idxOnlyCh(cfg) {
    var o = cfg || {};
    if (!genreOn(o)) return "";
    return s(o.subChIdxOnly).replace(/\D/g, "");
  }
  /* 一覧だけのチャンネルと同じ ID のプランは、カードを出さない（ch を空に・元は chOld）。 */
  function idxOnlyOff(plans, cfg) {
    var io = idxOnlyCh(cfg);
    if (!io) return plans;
    (plans || []).forEach(function (p) {
      if (p && s(p.ch) === io) { p.chOld = p.ch; p.ch = ""; p.on = false; p.idxOnly = true; }
    });
    return plans;
  }
  function list(cfg) {
    var base = list4(cfg);
    if (!allOn(cfg)) return base;
    for (var i = 0; i < base.length; i++) {
      base[i].on = false; base[i].retired = true;
      base[i].chOld = base[i].ch; base[i].ch = "";
    }
    if (genreOn(cfg)) return idxOnlyOff(base.concat(genrePlans(cfg, base)), cfg);
    base.push(allPlan(cfg, base));
    return base;
  }
  var RETIRED_JA = "未使用（全件のチャンネルに1本化しています）";
  /* 全件のあいだ使わない（消した）プラン別のチャンネルの ID。{ ID: プランの key }。
     全件・ジャンル・先行など、いま使っているチャンネルと同じ ID は入れない。 */
  function retiredChs(cfg) {
    var out = {};
    if (!allOn(cfg)) return out;
    var a = list(cfg), used = {};
    for (var i = 0; i < a.length; i++) if (a[i].ch) used[a[i].ch] = 1;
    var o = cfg || {};
    ["subChPre", "subChHot", "subChAll"].forEach(function (k) { var v = s(o[k]).replace(/\D/g, ""); if (v) used[v] = 1; });
    for (var j = 0; j < a.length; j++) {
      var c = s(a[j].chOld);
      if (a[j].retired && c && !used[c]) out[c] = a[j].key;
    }
    return out;
  }
  function list4(cfg) {
    var o = cfg || {};
    return PLANS.map(function (p) {
      var U = keyUp(p.key);
      var on = o["subOn" + U];
      /* 8.53（カジの確認）モニターの「1回に新しく出す件数」は
         ⚙ subMonNew（モニターの決まりの囲み）の**1か所だけ**。
         プランの表の箱（subNMonitor）は見ない（同じ名前の箱が2つあって、
         どちらが効くのか分からなくなっていた）。 */
      /* 8.82 ⚙の名前は limIds の1か所。ライト・スタンダード・プレミアムは
         **新しい名前**（subLimN◯／subLimQ◯）で読む。前の名前（subN◯／subQ◯）に
         残っている値は使わない（料金表を見直したので、新しい上限から始める）。 */
      var ids = limIds(p.key);
      var n = (p.key === "monitor") ? num(pickOpt(o).monNew)
                                    : num(o[ids.n]);
      var q = num(o[ids.q]);
      /* 8.120 1週間に買える数（お一人・会員用の商品の合計）。 */
      var w = num(o[ids.w]);
      return { key: p.key, name: p.name, kinds: p.kinds, note: p.note,
               w: (w > 0) ? Math.min(W_MAX, Math.round(w)) : p.w,
               on: (on === undefined || on === null || on === "")
                 ? p.on : !!(on === true || on === 1 || on === "1"),
               n: (n > 0) ? Math.min(N_MAX, Math.round(n)) : p.n,
               q: (q > 0) ? Math.min(Q_MAX, Math.round(q)) : p.q,
               /* 8.17 カードの「送料」の文（プランごと・空なら既定）。 */
               ship: s(o["subShip" + U]).trim().slice(0, 300),
               /* 8.21（【1】）通常版だけのプランと、⚙で足した言葉。 */
               normal: !!p.normal, ng: ngWords(o),
               ch: s(o["subCh" + U]).replace(/\D/g, "") };
    });
  }
  /* 8.82 上限の⚙の名前（画面・pj-sync・テストが同じものを読む）。
       n … 1回のリストの件数（1回に新しく出す件数）
       q … 1商品で買える数（お一人◯点まで）
     モニターは今までの名前のまま（件数は subMonNew・点数は subQMonitor）。 */
  function limIds(key) {
    var U = keyUp(key);
    /* 8.120 w … 1週間に買える数。モニター（いまの2人）はライト相当なのでライトの欄を読む。 */
    if (s(key) === "monitor") return { n: "subMonNew", q: "subQMonitor", w: "subLimWLight" };
    return { n: "subLimN" + U, q: "subLimQ" + U, w: "subLimW" + U };
  }
  /* ===== 8.120（カジの方針）「買える数」は1週間でも数える =====
     ・プランごとに「1週間に◯点まで」（⚙ subLimW◯。既定 ライト5・スタンダード20・プレミアム50）
     ・週の区切りは**締めの曜日（⚙ gdCloseDay・既定 月曜）の次の日の 0:00（日本時間）**
       ＝ 月曜 23:59 が締めなら、火曜 0:00 から次の月曜 23:59 までが1週間
     ・週の名前（weekKey）は、その週の**最初の日**（日本時間の YYYY-MM-DD） */
  var W_MAX = 999;
  var DAY_JA = ["日", "月", "火", "水", "木", "金", "土"];
  function closeDow(v) {
    var x = s(v).trim();
    if (x === "") return 1;                                  // 既定は月曜
    var n = Number(x);
    if (isFinite(n) && n >= 0 && n <= 6) return Math.round(n);
    for (var i = 0; i < DAY_JA.length; i++) if (x.indexOf(DAY_JA[i]) === 0) return i;
    return 1;
  }
  function weekStartMs(at, closeDay) {
    var t = (at instanceof Date) ? at.getTime()
      : (typeof at === "number" ? at : Date.parse(s(at)));
    if (!isFinite(t)) return NaN;
    var j = new Date(t + 9 * 3600000);                       // 日本時間に直した時計
    var start = (closeDow(closeDay) + 1) % 7;                // 週の最初の曜日
    var back = (j.getUTCDay() - start + 7) % 7;
    var d0 = Date.UTC(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate() - back);
    return d0 - 9 * 3600000;                                 // その日の 0:00（日本時間）
  }
  function weekKey(at, closeDay) {
    var ms = weekStartMs(at, closeDay);
    if (!isFinite(ms)) return "";
    return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
  }
  /* そのプランの1週間の上限（知らないプランは 0＝数えない）。 */
  function weekCap(planKey, cfg) {
    var a = list(cfg || {});
    for (var i = 0; i < a.length; i++) if (a[i].key === s(planKey)) return a[i].w;
    return 0;
  }
  /* 8.82 より前に出したカードに書いてある「お一人◯点まで」。
     前の⚙（subQ◯）に値が残っていればそれ、無ければ前の既定。 */
  function legacyQ(cfg, key) {
    var v = Math.round(num((cfg || {})["subQ" + keyUp(key)]));
    if (v > 0) return Math.min(Q_MAX, v);
    return LEGACY_Q[s(key)] || 0;
  }
  /* 出ているカードの「お一人◯点まで」を決める。**ここ1か所**。
       nowQ  … いまの上限（⚙）
       shown … そのカードにいま書いてある数（出していなければ 0）
       fix   … ⚙「出ているカードも新しい上限に書き換える」
     新しい上限のほうが小さいときは、カジが決める（fix）まで前の数のまま。
     上限を増やしたとき・新しく出すカードは、いまの上限。 */
  function keepQ(nowQ, shown, fix) {
    var a = Math.round(num(nowQ)), b = Math.round(num(shown));
    if (!fix && b > a) return b;
    return a;
  }
  /* いま配信するプラン（動かす印があり、チャンネルIDが入っているもの）。 */
  function active(cfg) {
    return list(cfg).filter(function (p) { return p.on && p.ch; });
  }
  /* ===== 8.35（カジの依頼）プランは「積み上げ型」=====
     いままでは mw_sub.grades に1つのプランだけを入れていたので、
     ライトに振り分けた商品はモニターにもプレミアムにも出なかった
     （「ほかのプランに振り分けてあります」）。そのため
     ・ライトにはゲームソフトが1件しか残らない
     ・プレミアムでもモニターの商品が見られない
     ということになっていた。

     これからは**下のプランに出す商品は、上のプランにも出す**。
       モニター  < ライト < スタンダード < プレミアム
     ・ライト      … モニターの商品＋ゲームソフト全部（限定版も）
     ・スタンダード … ゲームソフト全部＋ほかの商品
     ・プレミアム  … 全部＋1点ものの先行

     やり方は「**grades にそのプランから上を全部入れる**」だけ
     （fitWhy は今までどおり「自分のキーが grades にあるか」を見る）。
     1人あたりの購入数・1回の件数は**プランごと**のまま（上限は積み上げない）。 */
  var ORDER = ["monitor", "light", "standard", "premium"];
  function rankOf(key) { return ORDER.indexOf(s(key).trim()); }
  /* そのプランから**上を全部**（例 light → light,standard,premium）。 */
  function upFrom(key) {
    var i = rankOf(key);
    return (i < 0) ? [] : ORDER.slice(i);
  }
  /* 画面の「出すプラン」で選んだ値 → grades の文字。
       'monitor'      … モニターから上（monitor,light,standard,premium）
       'only:monitor' … モニターだけ（monitor）
       'all' / ''     … ぜんぶのプラン（grades は空＝どのプランにも出す）
     ここ1か所だけに置く（画面・pj-sync・テストが同じものを読む）。 */
  function gradesOf(choice) {
    var v = s(choice).trim();
    if (!v || v === "all") return "";
    var m = /^only:(.+)$/.exec(v);
    if (m) return (rankOf(m[1]) >= 0) ? m[1].trim() : "";
    return upFrom(v).join(",");
  }
  /* grades（文字）→ **いちばん下のプラン**（画面に「◯◯から上」と出す用）。 */
  function lowestOf(grades) {
    var g = s(grades).split(",").map(function (x) { return x.trim(); })
      .filter(Boolean);
    for (var i = 0; i < ORDER.length; i++)
      if (g.indexOf(ORDER[i]) >= 0) return ORDER[i];
    return "";
  }
  /* その grades が「積み上げ型」になっているか
     （いちばん下のプランから上が全部入っているか）。
     空（ぜんぶのプラン）は積み上げ型として扱う。 */
  function stacked(grades) {
    var g = s(grades).split(",").map(function (x) { return x.trim(); })
      .filter(Boolean);
    if (!g.length) return true;
    var lo = lowestOf(g);
    if (!lo) return true;                 // 知らないプランだけ（触らない）
    var want = upFrom(lo);
    for (var i = 0; i < want.length; i++)
      if (g.indexOf(want[i]) < 0) return false;
    return true;
  }
  /* 画面の「出すプラン」の選択肢（並びと言い方もここ1か所）。 */
  function picks(cfg) {
    var l = list(cfg || {});
    var nameOf = function (k) {
      var h = l.filter(function (p) { return p.key === k; })[0];
      return h ? h.name : k;
    };
    var out = [];
    ORDER.forEach(function (k) {
      var up = upFrom(k);
      out.push({ v: k, label: nameOf(k)
        + ((up.length > 1) ? ("から上（" + up.map(nameOf).join("・") + "）")
                           : "だけ") });
    });
    ORDER.slice(0, ORDER.length - 1).forEach(function (k) {
      out.push({ v: "only:" + k, label: nameOf(k) + "だけ" });
    });
    out.push({ v: "all", label: "ぜんぶのプラン" });
    return out;
  }
  /* その商品をこのプランに出すか。
     ・grades（mw_sub.grades）が入っていれば、その中にプランがあること
     ・kinds が 'game' のプランは**ゲームソフトだけ**
     ・1点もの（one_off）は 'one' のプランだけ */
  function fits(plan, row, isGame) {
    return !fitWhy(plan, row, isGame);
  }
  /* 8.20（【6】）**出さない理由**。'' なら出す。
     プランごとの予定が0件のときに「なぜ0件か」を出すのに使う
     （画面も pj-sync も同じこの文を使う）。 */
  /* 8.35 理由の文に出すプランの名前（表から引く。無ければキーのまま）。 */
  function nameJaOf(plan, key) {
    var l = PLANS.filter(function (p) { return p.key === key; })[0];
    return l ? l.name : key;
  }
  function fitWhy(plan, row, isGame) {
    var p = plan || {}, r = row || {};
    var g = s(r.grades).split(",").map(function (x) { return x.trim(); })
      .filter(Boolean);
    /* 8.136 全件のチャンネルは、出すプラン（grades）を見ない（どのプランにも同じに出す）。 */
    if (isAll(p.key)) g = [];
    /* 8.139 ジャンル別のチャンネルは、そのジャンルの品だけ。 */
    if (p.genre && !r.one_off && genreTo(r, p) !== p.genre)
      return "ほかのジャンルの品です（" + GENRE_JA[genreTo(r, p)] + "）";
    if (g.length && g.indexOf(p.key) < 0) {
      /* 8.35 積み上げ型：下のプランに出す商品は上にも出る。
         ここに来るのは「このプランより上から出す」か「◯◯だけ」の行。 */
      var lo = lowestOf(g);
      if (lo && rankOf(lo) > rankOf(p.key))
        return s(nameJaOf(p, lo)) + "から上に出す商品です";
      return "このプランには出さない商品です（" + g.join("・") + "）";
    }
    if (r.one_off && p.kinds !== "one")
      return "1点ものはこのプランに出しません";
    if (p.kinds === "game" && !isGame)
      return "ゲームソフトだけのプランです";
    /* 8.21（【1】）通常版だけのプラン（モニター）。 */
    if (p.normal) {
      var nm = normalOf(r.name, p.ng, r.big_box);
      if (!nm.ok) return "通常版ではありません（" + nm.hit + "）";
    }
    return "";
  }
  /* そのプランが0件になる理由（まとめて1行にする）。
     rows … 配信できる商品（「読み込みました」の印が付いた行）
     isGameOf … 行がゲームソフトかを返す関数（手数料の区分は mwfee.js） */
  function whyNone(plan, rows, isGameOf) {
    var p = plan || {};
    if (p.retired) return RETIRED_JA;
    if (!p.on) return "⚙で「配信する」が入っていません";
    if (!p.ch) return "⚙にチャンネルID が入っていません";
    var list = rows || [];
    if (!list.length)
      return "配信できる商品がありません"
        + "（「会員に出す」の印と「Shopify に読み込みました」の印が要ります）";
    var tally = {}, keys = [];
    for (var i = 0; i < list.length; i++) {
      var w = fitWhy(p, list[i],
        (typeof isGameOf === "function") ? !!isGameOf(list[i]) : false);
      if (!w) continue;
      if (tally[w] === undefined) keys.push(w);
      tally[w] = (tally[w] || 0) + 1;
    }
    if (!keys.length) return "";
    return keys.map(function (k) { return k + " " + tally[k] + "件"; })
      .join("／");
  }
  /* ===== 8.22（【2】）1点もの（秋葉原などで仕入れた商品）=====
     MW の無在庫とは別に、カジが手で登録した1点ものを配信する。
     ・#目玉商品-先行（プレミアム）に**先に**出す
     ・⚙の時間（既定 24時間）のあと #目玉商品（スタンダード以上）に出す
     チャンネルID は ⚙（subChPre／subChHot）。表はここ1か所だけ。 */
  var ONE_PLANS = [
    { key: "one_pre", name: "目玉商品-先行（プレミアム）",
      cfgCh: "subChPre", grade: "premium", pre: true,
      note: "プレミアムだけに先に出す" },
    { key: "one_open", name: "目玉商品（スタンダード以上）",
      cfgCh: "subChHot", grade: "standard", pre: false,
      note: "先行から⚙の時間がたった商品を出す" }
  ];
  var ONE_PRE_HOURS = 24;          // ⚙ subPreHours … 先行だけに出す時間
  var ONE_OPEN_GRADES = "standard,premium";   // ⚙ subOneOpenGrades
  function oneHours(cfg) {
    var v = num((cfg || {}).subPreHours);
    return (v > 0 && v <= 24 * 30) ? v : ONE_PRE_HOURS;
  }
  /* Shopify のタグに入れるグレード。
     先行のあいだは premium だけ、あいたら ⚙ の分（既定 standard・premium）。 */
  function oneGrades(cfg, open) {
    if (!open) return "premium";
    /* 8.136 全件のチャンネルに1本化しているあいだは、先行のあとは**ぜんぶのプラン**（'' ＝ 全プランのタグ）。 */
    if (allOn(cfg)) return "";
    var v = s((cfg || {}).subOneOpenGrades).trim();
    return v || ONE_OPEN_GRADES;
  }
  function oneList(cfg) {
    var o0 = cfg || {};
    var base0 = oneList1(o0);
    if (!genreOn(o0)) return base0;
    /* 8.139 ジャンル別：先行のあとは、商品名の言葉でジャンルのチャンネルに出す（分からなければグッズ）。 */
    var out = base0.filter(function (p) { return p.pre; });
    genrePlans(o0, null).forEach(function (g) {
      /* 8.163 一覧だけのチャンネル（#リスト-一覧）には1点もののカードも出さない。 */
      if (idxOnlyCh(o0) && s(g.ch) === idxOnlyCh(o0)) return;
      out.push({ key: "one_open_" + g.genre, name: g.name + "（1点もの・先行のあと）", note: "先行から⚙の時間がたった商品を出す",
                 grade: "", pre: false, ch: g.ch, on: !!g.ch, hours: oneHours(o0), one: true,
                 genre: g.genre, gmap: g.gmap, otherOn: g.otherOn, routed: g.routed, gcfg: g.gcfg, fallback: !!g.fallback });
    });
    return out;
  }
  function oneList1(cfg) {
    var o = cfg || {};
    var all = allOn(o);
    return ONE_PLANS.map(function (p) {
      var ch = s(o[p.cfgCh]).replace(/\D/g, "");
      /* 8.136 全件のチャンネルに1本化しているあいだは、先行のあとは全件のチャンネルに出す
         （⚙ subChHot は見ない。先行（subChPre）は今までどおり）。 */
      if (all && !p.pre) {
        return { key: p.key, name: "全件（1点もの・先行のあと）", note: p.note, grade: "",
                 pre: p.pre, ch: s(o.subChAll).replace(/\D/g, ""), on: !!s(o.subChAll).replace(/\D/g, ""),
                 hours: oneHours(o), one: true };
      }
      return { key: p.key, name: p.name, note: p.note, grade: p.grade,
               pre: p.pre, ch: ch, on: !!ch, hours: oneHours(o),
               one: true };
    });
  }
  /* その1点ものをこのプランに出すか。'' なら出す。
     row … { off, loaded_at, qty, sold, pre_at }
     now … いまの時刻（ISO。テストで固定できるように渡す） */
  function oneWhy(plan, row, now) {
    var p = plan || {}, r = row || {};
    if (num(r.off)) return "取り下げています";
    /* 8.139 ジャンル別：そのジャンルの1点ものだけ（商品名の言葉で決める）。 */
    if (p.genre && genreTo(r, p) !== p.genre) return "ほかのジャンルの品です";
    if (!s(r.loaded_at).trim())
      return "Shopify に読み込みました の印がありません";
    if (p.pre) return "";
    /* #目玉商品（スタンダード以上）は、先行から⚙の時間がたってから。 */
    if (!s(r.pre_at).trim()) return "まだ先行に出していません";
    var t0 = Date.parse(s(r.pre_at)), t1 = Date.parse(s(now) || "");
    if (!isFinite(t0)) return "先行に出した時刻が読めません";
    if (!isFinite(t1)) t1 = Date.now();
    var h = (t1 - t0) / 3600000;
    if (h < num(p.hours))
      return "先行のあと " + Math.ceil(num(p.hours) - h) + "時間待ちです";
    return "";
  }
  function oneFits(plan, row, now) { return !oneWhy(plan, row, now); }
  /* そのプランが0件になる理由（8.20 と同じ出し方）。 */
  function oneWhyNone(plan, rows, now) {
    var p = plan || {};
    if (!p.ch) return "⚙にチャンネルID が入っていません";
    var list = rows || [];
    if (!list.length)
      return "1点ものがありません（仕入れタブの「1点ものを登録する」で"
        + "登録し、Shopify 用 CSV を読み込んでから「読み込みました」を"
        + "押してください）";
    var tally = {}, keys = [];
    for (var i = 0; i < list.length; i++) {
      var w = oneWhy(p, list[i], now);
      if (!w) continue;
      if (tally[w] === undefined) keys.push(w);
      tally[w] = (tally[w] || 0) + 1;
    }
    if (!keys.length) return "";
    return keys.map(function (k) { return k + " " + tally[k] + "件"; })
      .join("／");
  }

  /* ===== 8.18 今日の配信の案（振り分けの決まり）=====
     仕入れタブの候補（刈取の一覧）を、プランごとに自動で振り分ける。
     決まりはここ1か所だけ（画面・pj-sync が同じこれを読む）。

     共通の条件
       ・会員向きの判定（粗利の下限、または利益率の下限と最低額）を満たす
         … 判定は shared/subprice.js の fitOf（6.188）
       ・出品できる（Amazon の出品制限が ok）
       ・Amazon 本体ありは除く（⚙ subPickNoAmz・既定オン）
       ・カジが「仕入れる」の印を付けた商品は外す（⚙ subPickSkipBuy・既定オン）
       ・在庫処分・再入荷なしの商品を**優先**（並びの点数を上げる）
     並び順
       会員の粗利 × 売れる速さ の大きい順（売れる速さが出せない行は
       1日 0.3点とみなす＝出さないほどではないが後ろに回る）
     販売数の上限のおすすめ
       MW 在庫から「MW 自身がこれから売る分」（売れる速さ × ⚙日数）を引き、
       その ⚙% と、会員の想定購入数の小さいほう */
  var PICK = {
    noAmz: true,        // ⚙ subPickNoAmz   … Amazon 本体ありを除く
    skipBuy: true,      // ⚙ subPickSkipBuy … 「仕入れる」印を外す
    stockPct: 30,       // ⚙ subStockPct    … MW 在庫の何%まで出すか
    wantQty: 5,         // ⚙ subWantQty     … 会員の想定購入数（1商品あたり）
    qtyDays: 2,         // ⚙ subQtyDays     … MW 自身がこれから売る日数
    saleBoost: 1.5      // 在庫処分・再入荷なしの点数の倍率（優先）
  };
  /* ===== 8.43（カジの依頼1）モニターは「3週間・週1回・毎回新しい5件」=====
     モニターは**お試し**の枠なので、ほかのプランとは選び方を分ける。
       ・1回に**新しく**出すのは monNew 件（前から出している品は数えない）
       ・購入期限は monLimitDays 日。次の回で前の週のカードを
         「受付終了」に**書き換える**（消さない＝履歴に残る）
       ・候補は**通常版のゲーム**で、**速く売れる品**だけ
         速さの下限 ＝ ⚙（monSpeedMin）／空なら **人数 ÷ 日数**
         （5人・2日なら 1日 2.5点以上＝全員ぶんが1〜2日で売れる速さ）
       ・**前の週までにモニターへ出した品は選ばない**
       ・**1週目は速い順**（いちばん速く売れる品を先に届ける）、
         2週目からは候補から**ランダム**
       ・ランダムは「週＋JAN」から決まる数なので、**押し直しても同じ5件**
       ・候補が足りない週は、**下限を一段下げて埋める**（⚙ monShort・
         既定 50%）。下げて入れた品には印（low）を付ける。
         それでも足りなければ**そのまま少なく出す** */
  var MON = {
    monNew: 5,          // ⚙ subMonNew       … 1回に新しく出す件数
    monPeople: 10,      // ⚙ subMonPeople    … モニターの人数（お一人1点）
    monLimitDays: 7,    // ⚙ subMonLimitDays … 購入期限（日）
    /* 8.45（カジの決めたこと2）速さの下限は**⚙の固定値**。
       8.47（カジの①）単位を**3か月の個数**にした（既定 10個）。
       0.5点/日＝3か月45個は厳しすぎたため。中では 個÷90日 に直す。
       値崩れは「お一人1点」と「出せる数」と
       「全会員ぶんの合計の上限（8.47 の4）」で抑える。 */
    monQ3: 10,          // ⚙ subMonQ3        … 3か月の個数の下限
    monSpeedMin: 0,     // ⚙ subMonSpeedMin  … 点/日で直に決めるとき（空なら上）
    monShort: 50,       // ⚙ subMonShort     … 足りないとき下限を下げる%
    monFrom: "",        // ⚙ subMonFrom      … モニターの開始日（空なら今まで）
    /* 8.45（カジの決めたこと1）通常版のゲームだけでなく、
       **クリックポストで送れる品**まで候補に入れる。 */
    monWide: true       // ⚙ subMonWide
  };
  function bool(v, dflt) {
    if (v === undefined || v === null || v === "") return dflt;
    return !!(v === true || v === 1 || v === "1" || v === "true");
  }
  function pickOpt(cfg) {
    var o = cfg || {};
    var n = function (k, d, lo, hi) {
      var v = Number(o[k]);
      if (!isFinite(v) || v < lo || v > hi) return d;
      return v;
    };
    return {
      noAmz: bool(o.subPickNoAmz, PICK.noAmz),
      skipBuy: bool(o.subPickSkipBuy, PICK.skipBuy),
      stockPct: n("subStockPct", PICK.stockPct, 0, 100),
      wantQty: Math.round(n("subWantQty", PICK.wantQty, 0, 999)),
      qtyDays: n("subQtyDays", PICK.qtyDays, 0, 60),
      saleBoost: PICK.saleBoost,
      /* 8.43 モニターの決まり（⚙）。 */
      monNew: Math.round(n("subMonNew", MON.monNew, 1, 50)),
      monPeople: Math.round(n("subMonPeople", MON.monPeople, 1, 999)),
      monLimitDays: Math.round(n("subMonLimitDays", MON.monLimitDays, 1, 90)),
      monQ3: n("subMonQ3", MON.monQ3, 0, 100000),
      monSpeedMin: n("subMonSpeedMin", MON.monSpeedMin, 0, 999),
      monWide: bool(o.subMonWide, MON.monWide),
      /* 8.52（カジの決定）並びを手残りで決めるか（既定オン）。 */
      sortNet: bool(o.subSortNet, true),
      /* 8.57（カジの依頼）送料が足りない品を自動では出さないか（既定オフ）。 */
      shipShortOff: bool(o.subShipShortOff, false),
      monShort: n("subMonShort", MON.monShort, 0, 90),
      /* 8.44（カジの確認3）モニターの開始日（'YYYY-MM-DD'）。
         入れた日より前に出したカードは「前の週に出した品」に数えず、
         週の数え直しもこの日から始める（空なら今までどおり）。 */
      monFrom: monDay(o.subMonFrom),
      /* 8.116（カジの依頼）モニターにはライトと同じ品を配る（既定オン）。
         購入の制限（お一人1点・購入期限）はモニターのまま。 */
      monSame: bool(o.subMonSame, true),
      /* 8.148（カジの依頼）全件のチャンネル1本のとき、新しく出す品のジャンルの最低件数（1回ぶん）。 */
      genreMin: genreMinOf(o), gmap: genreMap(o), gcfg: { subAcceWords: o.subAcceWords }
    };
  }
  /* ===== 8.148（カジの依頼）自動配信・全件の選ぶ順にジャンルの偏りを減らす =====
     全件のチャンネル1本（key 'all'）で新しく出す品を選ぶとき、⚙のジャンルごとの最低件数を
     **先に**（ゲーム → フィギュア → グッズの順・それぞれ粗利の大きい順）取り、残りを粗利の大きい順に足す。
     既定はゲーム 8・フィギュア 4・グッズ 0（＝ゲームとフィギュアを優先）。⚙ subGenreMinGame／Figure／Goods。
     ジャンルは genreOf（機種の記号 → 商品名の言葉 → Amazon の商品の種類。どれにも当たらない品はグッズ）。
     ジャンル別のチャンネル（all_game など）は、チャンネルごとに選ぶので使わない。 */
  var GENRE_MIN_DEF = { game: 8, figure: 4, acce: 0, goods: 0, other: 0 };
  var GENRE_MIN_KEYS = { game: "subGenreMinGame", figure: "subGenreMinFigure", acce: "subGenreMinAcce", goods: "subGenreMinGoods", other: "subGenreMinOther" };
  function genreMinOf(cfg) {
    var o = cfg || {}, out = {};
    Object.keys(GENRE_MIN_DEF).forEach(function (g) {
      var v = s(o[GENRE_MIN_KEYS[g]]).trim(), n = Math.round(Number(v));
      out[g] = (v === "" || !isFinite(n) || n < 0) ? GENRE_MIN_DEF[g] : Math.min(N_MAX, n);
    });
    return out;
  }
  /* list は粗利の大きい順に並んでいるもの。出していない品（sent でない）だけを数える。 */
  function genreBalance(list, opt) {
    var o = opt || {};
    var mins = o.genreMin || GENRE_MIN_DEF;
    var a = list || [];
    var rowOf = function (x) { return (x && x.x) ? x.x : (x || {}); };
    var isNew = function (x) { return !(rowOf(x).sent || (x && x.sent)); };
    var gOf = function (x) { return genreOf(rowOf(x), o.gmap, o.gcfg).g; };
    var head = [], used = [];
    ["game", "figure", "acce", "goods", "other"].forEach(function (g) {
      var want = Math.max(0, Math.round(num(mins[g])));
      for (var i = 0; i < a.length && want > 0; i++) {
        if (used[i] || !isNew(a[i]) || gOf(a[i]) !== g) continue;
        used[i] = true; head.push(a[i]); want--;
      }
    });
    if (!head.length) return a;
    var rest = [];
    for (var j = 0; j < a.length; j++) if (!used[j]) rest.push(a[j]);
    var out = head.concat(rest);
    for (var k = 0; k < out.length; k++) a[k] = out[k];
    return a;
  }
  /* 8.47（カジの①）モニターの下限は **3か月の個数**（⚙・既定10個）。
     8.45 では 0.5点/日（＝3か月45個）だったが厳しすぎた。
     返すのは今までどおり**1日あたり**（個 ÷ 90日）。
     ⚙ subMonSpeedMin に数を入れたときだけ、そちらを使う。 */
  var MON_DAYS = 90;
  function monSpeed(opt, lowered) {
    var o = opt || pickOpt(null);
    var v = num(o.monSpeedMin);
    if (!(v > 0)) {
      var q = num(o.monQ3);
      if (!(q > 0)) q = MON.monQ3;
      v = q / MON_DAYS;
    }
    if (lowered) v = v * (1 - Math.max(0, Math.min(90, num(o.monShort))) / 100);
    return Math.max(0, v);
  }
  /* 下限を「3か月の個数」で見るとき（画面に出す数）。 */
  function monQ3Of(opt, lowered) {
    return Math.round(monSpeed(opt, lowered) * MON_DAYS * 10) / 10;
  }
  /* 8.44 開始日の読み方（'YYYY-MM-DD' だけ。それ以外は空）。 */
  function monDay(v) {
    var t = s(v).trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : "";
  }
  /* 8.44 開始日の 0時（JST）を時刻にする。読めなければ null。 */
  function monFromMs(from) {
    var d = monDay(from);
    if (!d) return null;
    var t = Date.parse(d + "T00:00:00+09:00");
    return isFinite(t) ? t : null;
  }
  /* 8.43 「週」。JST の日曜はじまりで数える（押し直しても同じ数になる）。
     8.44 開始日（⚙）があれば、**その日から数えた週**（0・1・2…）。 */
  function monWeek(now, from) {
    var t = (now === undefined || now === null) ? Date.now()
      : (typeof now === "number" ? now : Date.parse(String(now)));
    if (!isFinite(t)) t = Date.now();
    var t0 = monFromMs(from);
    if (t0 !== null) return Math.max(0, Math.floor((t - t0) / 604800000));
    return Math.floor((t + 9 * 3600000) / 604800000);
  }
  /* 8.43 「週＋JAN」から決まる数（0〜1）。同じ週なら何度押しても同じ。 */
  function monRand(week, jan) {
    var t = String(week) + "|" + String(jan);
    var h = 0x811c9dc5;
    for (var i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h / 4294967296;
  }
  /* 8.43 モニターに出す品を選ぶ。
       rows … 案の候補（subDraftRows と同じ形）
       sent … **前の週までにモニターへ出した JAN**（配列）
     返り { items, low, short, min, week, first, n }
       low   … 下限を下げて埋めた件数
       short … それでも足りなかった件数
       first … 1週目（モニターに1枚も出していない）か */
  function monPick(rows, plan, opt, sent, now) {
    var o = opt || pickOpt(null), p = plan || plan_("monitor");
    var was = {};
    (sent || []).forEach(function (j) { was[String(j)] = 1; });
    var week = monWeek(now, o.monFrom);
    /* 8.44 開始日があれば「開始日から1週間」が1週目
       （それより前のテスト配信は数えない）。 */
    var first = o.monFrom ? (week === 0) : !(sent || []).length;
    var want = Math.max(1, Math.round(num(o.monNew)));
    var min = monSpeed(o, false), min2 = monSpeed(o, true);
    /* 8.47（カジの①）**MW の減りがある品を先に**使い、足りない分だけ
       Amazon の順位からの**推定**で埋める（推定の品には印を付ける）。
         ok   … MW の減りが下限を通る
         okE  … 推定が下限を通る（MW の減りが無い品）
         low  … 下げた下限を MW の減りが通る
         lowE … 下げた下限を推定が通る */
    var ok = [], okE = [], low = [], lowE = [];
    (rows || []).forEach(function (r) {
      if (was[String(r.jan)]) return;                 // 前の週までに出した
      if (whyNot(r, o)) return;                       // 共通の条件
      if (monKind(r, p, o)) {                         // 8.45 種類（⚙で広げる）
        if (!(num(r.qty) > 0)) return;                // 出せる数が無い
        var sp = num(r.speed), es = num(r.est);
        if (sp > 0) {
          if (sp >= min) ok.push(r);
          else if (sp >= min2) low.push(r);
        } else if (es > 0) {
          if (es >= min) okE.push(r);
          else if (es >= min2) lowE.push(r);
        }
      }
    });
    /* 1週目は速い順。2週目からは「週＋JAN」で決まる順（ランダム）。 */
    var spdOf = function (r) {
      return num(r.speed) > 0 ? num(r.speed) : num(r.est);
    };
    var sortBy = function (a) {
      a.sort(function (x, y) {
        if (first) return spdOf(y) - spdOf(x);
        return monRand(week, x.jan) - monRand(week, y.jan);
      });
      return a;
    };
    sortBy(ok); sortBy(okE); sortBy(low); sortBy(lowE);
    var out = [], lowN = 0, estN = 0;
    var take = function (a, est, lowered) {
      for (var i = 0; i < a.length && out.length < want; i++) {
        var r = a[i];
        if (est) estN++;
        if (lowered) lowN++;
        out.push(Object.assign({}, r, { score: scoreOf(r, o), plan: p.key,
          maybe: !!normalOf(r.name, p.ng, r.big_box).maybe,
          slow: !(spdOf(r) > 0),
          mon_low: !!lowered, mon_est: !!est }));
      }
    };
    take(ok, false, false);
    take(okE, true, false);
    take(low, false, true);
    take(lowE, true, true);
    return { items: out, low: lowN, est: estN,
             short: Math.max(0, want - out.length),
             min: min, min2: min2, week: week, first: first, n: want,
             okN: ok.length, okEN: okE.length,
             lowN: low.length + lowE.length };
  }
  /* 8.43（カジの依頼）線引きを決めるための**分布**。
     粗利・売れる速さ・粗利×速さ の 下位25%／中央／上位25% を返す。 */
  function quart(a) {
    var v = (a || []).filter(function (x) { return isFinite(x); })
      .sort(function (x, y) { return x - y; });
    if (!v.length) return { n: 0, q1: 0, med: 0, q3: 0 };
    var at = function (q) {
      var i = Math.min(v.length - 1, Math.max(0,
        Math.round((v.length - 1) * q)));
      return v[i];
    };
    return { n: v.length, q1: at(0.25), med: at(0.5), q3: at(0.75) };
  }
  function statsOf(rows, opt) {
    var o = opt || pickOpt(null);
    var g = [], sp = [], gs = [];
    (rows || []).forEach(function (r) {
      if (whyNot(r, o)) return;
      var gross = num(r.gross), speed = num(r.speed);
      g.push(gross); sp.push(speed); gs.push(gross * speed);
    });
    var mon = monPick(rows, plan_("monitor"), o, [], null);
    return { gross: quart(g), speed: quart(sp), gxs: quart(gs),
             n: g.length, monOk: mon.okN, monLow: mon.lowN,
             monMin: mon.min, monMin2: mon.min2 };
  }
  /* ===== 8.44（カジの確認1・2）売れる速さの内訳 =====
     カジの報告（2026-11-16）「売れる速さ 0／0／0 点/日」。
     **データが取れていない行を 0点と同じに数えていた**ので、分けて出す。
       speed_ok … 速さの元データ（MW の在庫の減り）が取れた行か
                   （shared/mwstat.js の speedSrc が付いた行）
     帯は 0.1未満／0.1〜0.5／0.5〜1／1〜2.5／2.5以上（カジの確認2）。 */
  var SPEED_BANDS = [0.1, 0.5, 1, 2.5];
  function speedBand(sp) {
    for (var i = 0; i < SPEED_BANDS.length; i++)
      if (num(sp) < SPEED_BANDS[i]) return i;
    return SPEED_BANDS.length;
  }
  /* 8.45（カジの確認4・5）速さが出せない行は2つに分ける。
       new    … 記録が1日ぶんも無い（はじめて見た品・取り込み1回目）
       nodown … 記録はあるが**まだ減っていない**（売れていない）
     MW の減りは「前の数がある記録」からしか出ないので、
     取り込み2回目から減りが付き、**減っていない品は何日たっても
     速さが出ない**（8.44 の「データなし」はこの2つが混ざっていた）。 */
  function speedMix(rows, opt) {
    var o = opt || pickOpt(null);
    var out = { n: 0, none: 0, zero: 0, pos: 0, bands: [] };
    for (var i = 0; i <= SPEED_BANDS.length; i++) out.bands.push(0);
    (rows || []).forEach(function (r) {
      if (whyNot(r, o)) return;
      out.n++;
      var sp = num(r.speed);
      /* speed_ok を付けていない古い行は、速さ>0 なら取れていたと見る。 */
      var ok = (r.speed_ok === undefined) ? (sp > 0) : !!r.speed_ok;
      if (ok && sp > 0) { out.pos++; out.bands[speedBand(sp)]++; return; }
      /* speed_why が無い行は、分けられないので「記録が足りない」に数える。 */
      if (s(r.speed_why) === "nodown") out.zero++;
      else out.none++;
    });
    return out;
  }
  /* ===== 8.44（カジの相談4）下限・対象を変えたときの件数 =====
     min  … 速さの下限（点/日）
     wide … true なら「通常版ゲーム」だけでなく
            **クリックポストで送れる品**まで広げる（送り方は shopcsv の1か所）
     ※ 数えるだけ（いまの配信の決まりは変えない）。 */
  function shipMod() {
    if (typeof PJ_SHOPCSV !== "undefined" && PJ_SHOPCSV) return PJ_SHOPCSV;
    if (root && root.PJ_SHOPCSV) return root.PJ_SHOPCSV;
    try { return require("./shopcsv.js"); } catch (e) { return null; }
  }
  function cpJa() {
    var M = shipMod();
    try { return s(M.wayOf("cp").name) || "クリックポスト"; }
    catch (e) { return "クリックポスト"; }
  }
  /* 8.45（カジの決めたこと1）モニターに出せる種類か。
     ・通常版のゲーム（8.21）
     ・⚙ monWide なら **クリックポストで送れる品**も
       （ゲームソフトは広げても通常版だけ・送り方は shopcsv の1か所） */
  /* isGame・ship は、行に入っていないとき（pj-sync）に外から渡す。 */
  function monKind(row, plan, opt, wide, isGame, ship) {
    var r = row || {}, p = plan || plan_("monitor"), o = opt || pickOpt(null);
    var w = (wide === undefined || wide === null) ? !!o.monWide : !!wide;
    var g = (isGame === undefined || isGame === null) ? !!r.is_game : !!isGame;
    var sh = (ship === undefined || ship === null) ? s(r.ship) : s(ship);
    if (fits(p, r, g)) return true;
    if (!w || sh !== cpJa()) return false;
    /* 広げるのは**種類の決まりだけ**（「ゲームソフトだけのプラン」）。
       グレード（積み上げ型）と1点ものの決まりはそのまま見る。
       「通常版だけ」はゲームソフトのときだけ見る
       （フィギュアの「◯◯セット」を限定版と間違えないため）。 */
    var p2 = { key: p.key, name: p.name, kinds: "all", ng: p.ng,
               normal: g ? !!p.normal : false };
    return fits(p2, r, g);
  }
  /* min は**1日あたり**。8.47 から、MW の減りが無い品は
     Amazon の順位からの**推定**（r.est）で見る（monPick と同じ）。 */
  function monCount(rows, opt, min, wide) {
    var o = opt || pickOpt(null), p = plan_("monitor");
    var n = 0;
    (rows || []).forEach(function (r) {
      if (whyNot(r, o)) return;
      if (!(num(r.qty) > 0)) return;
      if (!monKind(r, p, o, wide)) return;
      var sp = num(r.speed) > 0 ? num(r.speed) : num(r.est);
      if (sp < num(min)) return;
      n++;
    });
    return n;
  }
  /* 試算の表。8.47 から**3か月の個数**で並べる
     （いまの下限＋30／10／5／2個 × 通常版ゲーム／広げた場合）。 */
  var MON_TRY = [30, 10, 5, 2];
  function monTable(rows, opt) {
    var o = opt || pickOpt(null);
    var q3s = [monQ3Of(o, false)];
    for (var i = 0; i < MON_TRY.length; i++)
      if (q3s.indexOf(MON_TRY[i]) < 0) q3s.push(MON_TRY[i]);
    return q3s.map(function (q, i) {
      var m = num(q) / MON_DAYS;
      return { q3: Math.round(num(q) * 10) / 10,
               min: Math.round(m * 1000) / 1000, now: i === 0,
               game: monCount(rows, o, m, false),
               wide: monCount(rows, o, m, true) };
    });
  }
  /* 販売数の上限のおすすめ（8.18 の2）。0 なら案に出さない。
     row … { stock, speed }（speed は shared/mwstat.js の「1日あたり」） */
  function qtyOf(row, plan, opt) {
    var r = row || {}, p = plan || {}, o = opt || pickOpt(null);
    var stock = Math.max(0, num(r.stock));
    if (!stock) return 0;
    var speed = Math.max(0, num(r.speed));
    /* MW 自身がこれから売る分を引く（売れる速さ × 日数）。 */
    var left = Math.max(0, stock - speed * num(o.qtyDays));
    var n = Math.floor(left * num(o.stockPct) / 100);
    var q = Math.min(n, Math.max(0, Math.round(num(o.wantQty))));
    /* 1点も出せないときは 0（案に出さない）。 */
    return Math.max(0, Math.round(q));
  }
  /* ===== 8.167（カジの依頼）いま出ている品の上限を、いまの⚙で計算し直す =====
     ⚙（MW在庫の何%・想定購入数・MW が先に売る日数）を変えても、もう出している品は
     控えた上限のまま。ボタンで、いまの⚙の式（上の qtyOf）で出し直す。
       ・**増える方向だけ**（減らすと、カートに入れた会員が買えなくなる）
       ・手で上限を決めた行（hand）は変えない
       ・MW で在庫が切れている行（out）は変えない（戻ったときは今までどおり残りの数に戻る）
     rows … [{ jan, max, sold, stock, speed, hand, out }]
     返り … { all, up:[{ jan, now, next, sold, left_now, left_next }], up_n, add, same, down, hand, out } */
  function qtyRedo(rows, opt, cap) {
    var o = opt || pickOpt(null);
    var lim = Math.max(0, Math.round(num(cap)));
    var res = { all: 0, up: [], up_n: 0, add: 0, same: 0, down: 0, hand: 0, out: 0 };
    (rows || []).forEach(function (r0) {
      var r = r0 || {};
      var now = Math.max(0, Math.round(num(r.max)));
      if (!s(r.jan) || !(now > 0)) return;
      res.all++;
      if (r.hand) { res.hand++; return; }
      if (r.out || !(num(r.stock) > 0)) { res.out++; return; }
      var next = qtyOf({ stock: r.stock, speed: r.speed }, null, o);
      if (lim > 0) next = Math.min(next, lim);
      if (next < now) { res.down++; return; }
      if (next === now) { res.same++; return; }
      var sold = Math.max(0, Math.round(num(r.sold)));
      res.up.push({ jan: s(r.jan), now: now, next: next, sold: sold,
                    left_now: Math.max(0, now - sold), left_next: Math.max(0, next - sold) });
      res.add += next - now;
    });
    res.up_n = res.up.length;
    return res;
  }
  /* 並びの点数（大きいほど先）。会員の粗利 × 売れる速さ。 */
  var SPEED_MIN = 0.3;             // 売れる速さが出せない行の見なし
  function scoreOf(row, opt) {
    var r = row || {}, o = opt || pickOpt(null);
    var g = Math.max(0, num(r.gross));
    var sp = num(r.speed);
    if (!(sp > 0)) sp = SPEED_MIN;
    var sc = g * sp;
    /* 在庫処分・再入荷なしは優先（刈り切る候補）。 */
    if (r.no_back) sc *= num(o.saleBoost) || 1;
    return sc;
  }
  /* 共通の条件。通らない理由を返す（通れば ''）。 */
  function whyNot(row, opt) {
    var r = row || {}, o = opt || pickOpt(null);
    /* 8.49（カジの③）⚙「出さない種類（言葉）」に当たった品は、
       **案にも配信にも入れない**（既定：ポスター）。
       言葉の表は shared/shipguess.js の1か所。 */
    if (s(r.ng_kind)) return "出さない種類（" + s(r.ng_kind) + "）";
    /* 8.57（カジの依頼）**会員便の送料が足りない品**（会員から受け取る額が
       実際の送料より安い）。⚙「送料が足りない品は自動では出さない」を
       入れたときだけ外す（既定は出す＝いまの箱ものが消えないように）。
       文は shared/sellway.js の shortOf が作る1か所。
       カジが送り方を直せば（手で上書き・採寸の取り直し）すぐ戻る。 */
    if (o.shipShortOff && s(r.ship_short))
      return "会員便の送料が足りません（" + s(r.ship_short) + "）";
    if (!r.fit) return "会員向きではありません";
    if (s(r.rst) === "blocked") return "出品できません";
    if (o.noAmz && r.amz) return "Amazon 本体あり";
    if (o.skipBuy && num(r.buy_qty) > 0) return "仕入れる印が付いています";
    if (!(num(r.price) > 0)) return "販売価格が出せません";
    return "";
  }
  /* プランごとの案（件数の上限まで）。
     rows は画面・pj-sync が作った行の配列（下の項目を入れておく）
       jan, name, kishu, stock, speed, gross, price, qty（上限のおすすめ）,
       fit（会員向きか）, rst, amz, buy_qty, no_back, one_off, grades */
  /* 8.52（カジの決定）**プランの並び**（案・pj-sync の1か所）。
       下のプラン（モニター・ライト）… **早い品から**（同じなら手残り）
       上のプラン（スタンダード・プレミアム）… **手残りの大きい順**
     ・速さ 0点の行（slow）は、今までどおり**いちばん後ろ**
     ・⚙ subSortNet を切ると、今までの「粗利×速さ」（score）の順に戻る
     ・手残り（net）が取れていない行は 0 として見る（当てずっぽうは出さない）
     list をその場で並べ替えて返す。 */
  /* 8.137（カジの依頼）全件のチャンネルは**粗利の目安の大きい順**（粗利が分からない品はいちばん後ろ）。
     粗利が同じなら今までの点数（粗利×売れる速さ）の順。 */
  function grossOfCand(c) {
    var g = (c && c.x) ? c.x.gross : (c || {}).gross;
    return (g === null || g === undefined || !isFinite(Number(g))) ? null : Number(g);
  }
  /* 8.216 同点（並べる数がすべて同じ）のときは JAN の小さい順。
     今までは並べる前の順のまま（安定ソート）だったため、案（JAN 順の行から作る）と
     本番のカード（送った控えの順など）で同点の品の順が入れ替わることがあった。
     同点でないときの並びは変わらない。全件のチャンネルで粗利が分からない品どうしは今までどおり。 */
  function janOfCand(c) { return String((c && c.x) ? c.x.jan : (c || {}).jan || ""); }
  function janCmp(a, b) {
    var ja = janOfCand(a), jb = janOfCand(b);
    return ja < jb ? -1 : (ja > jb ? 1 : 0);
  }
  function sortPick(list, key, opt) {
    var o = opt || {};
    if (isAll(key)) {
      (list || []).sort(function (a, b) {
        var ga = grossOfCand(a), gb = grossOfCand(b);
        if ((ga === null) !== (gb === null)) return ga === null ? 1 : -1;
        if (ga !== null && gb !== ga) return gb - ga;
        /* 粗利が分からない品どうしは今までどおり（並べる前の順・8.148 のジャンルの最低件数がこの順を使う） */
        if (ga === null) return num(b.score) - num(a.score);
        return (num(b.score) - num(a.score)) || janCmp(a, b);
      });
      /* 8.148 全件のチャンネル1本のときだけ、ジャンルの最低件数を先に取る。 */
      if (s(key) === ALL.key) genreBalance(list || [], o);
      return list || [];
    }
    var upper = (key === "standard" || key === "premium");
    var spd = function (r) {
      return num(r.speed) > 0 ? num(r.speed) : num(r.est);
    };
    (list || []).sort(function (a, b) {
      if (!!a.slow !== !!b.slow) return a.slow ? 1 : -1;
      if (!o.sortNet) return (num(b.score) - num(a.score)) || janCmp(a, b);
      if (upper) {
        var dn = num(b.net) - num(a.net);
        if (dn) return dn;
        return (num(b.score) - num(a.score)) || janCmp(a, b);
      }
      var ds = spd(b) - spd(a);
      if (ds) return ds;
      var dn2 = num(b.net) - num(a.net);
      if (dn2) return dn2;
      return (num(b.score) - num(a.score)) || janCmp(a, b);
    });
    return list || [];
  }
  function draft(rows, plans, cfg, monSent, now) {
    var o = pickOpt(cfg);
    var out = [];
    (plans || []).forEach(function (p) {
      /* 8.43 モニターだけは「新しく◯件・速く売れる品・前の週は選ばない」。 */
      if (p.key === "monitor") {
        var mp = monPick(rows, p, o, monSent || [], now);
        out.push({ key: p.key, name: p.name, n: mp.n, on: p.on, ch: p.ch,
                   items: mp.items,
                   over: Math.max(0, (mp.okN + mp.lowN) - mp.items.length),
                   skip: 0, mon: mp });
        return;
      }
      var pick = [], skip = [];
      (rows || []).forEach(function (r) {
        var why = whyNot(r, o);
        if (!why && !fits(p, r, !!r.is_game)) why = (p.kinds === "game")
          ? "ゲームソフト通常版ではありません" : "このプラン向きではありません";
        if (!why && !(num(r.qty) > 0)) why = "出せる数がありません";
        if (why) { skip.push({ jan: r.jan, why: why }); return; }
        /* 8.21（【1】）案に出す印
             maybe … 通常版か要確認（名前に「版」が入っているだけ）
             slow  … 売れる速さが 1日 0点（後ろに回す） */
        var nm = normalOf(r.name, p.ng, r.big_box);
        pick.push(Object.assign({}, r, { score: scoreOf(r, o), plan: p.key,
                                         maybe: !!nm.maybe,
                                         slow: !(num(r.speed) > 0) }));
      });
      /* 8.52（カジの決定）並びはプランで変える（決まりは sortPick の1か所）。 */
      sortPick(pick, p.key, o);
      out.push({ key: p.key, name: p.name, n: p.n, on: p.on, ch: p.ch,
                 items: pick.slice(0, p.n), over: Math.max(0, pick.length - p.n),
                 skip: skip.length });
    });
    /* 8.116 モニターにはライトと同じ品（案でも同じ）。 */
    if (o.monSame) {
      var li = out.filter(function (x) { return x.key === "light"; })[0];
      var mo = out.filter(function (x) { return x.key === "monitor"; })[0];
      if (li && mo) {
        mo.items = li.items.map(function (x) { return Object.assign({}, x, { plan: "monitor" }); });
        mo.n = li.items.length; mo.over = 0; mo.same = true;
      }
    }
    return { plans: out, opt: o };
  }
  /* 8.116 モニターにはライトと同じ品を配る：grades に light があって monitor が無い品は、
     モニターにも出す品として扱う（Shopify の grade-monitor のタグ・カードの振り分けも同じ）。
     grades が空（ぜんぶのプラン）の品はもともとモニターにも出る。 */
  function monSameGrades(grades, on) {
    var g = s(grades).split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    if (!on || !g.length) return s(grades);
    if (g.indexOf("light") >= 0 && g.indexOf("monitor") < 0) return ["monitor"].concat(g).join(",");
    return s(grades);
  }
  function plan_(k) { return plan(k); }
  var API = { PLANS: PLANS, N_MAX: N_MAX, Q_MAX: Q_MAX, MON: MON,
              monSpeed: monSpeed, monWeek: monWeek, monRand: monRand,
              monPick: monPick, statsOf: statsOf, quart: quart,
              monDay: monDay, monFromMs: monFromMs,
              MON_DAYS: MON_DAYS, monQ3Of: monQ3Of,
              SPEED_BANDS: SPEED_BANDS, speedBand: speedBand, monKind: monKind,
              speedMix: speedMix, monCount: monCount,
              MON_TRY: MON_TRY, monTable: monTable, cpJa: cpJa,
              plan: plan, list: list, active: active, fits: fits,
              /* 8.136 全件のチャンネル1本。 */
              ALL: ALL, PAID: PAID, allOn: allOn, N_ALL: N_ALL, allN: allN,
              /* 8.139 ジャンル別のチャンネル。 */
              GENRES: GENRES, GENRE_JA: GENRE_JA, genreMapDef: genreMapDef, genreMap: genreMap, genreOf: genreOf,
              genreTo: genreTo, genreOn: genreOn, genrePlans: genrePlans, idxOnlyCh: idxOnlyCh, IDX_CATS: IDX_CATS,
              ACCE_TITLE_NOT: ACCE_TITLE_NOT, ACCE_GOODS: ACCE_GOODS, acceName: acceName, acceNotWords: acceNotWords, isAll: isAll, ALL_GROSS_MIN: ALL_GROSS_MIN, allGrossMin: allGrossMin, allPlan: allPlan, qAllText: qAllText, genreBalance: genreBalance, genreMinOf: genreMinOf, GENRE_MIN_DEF: GENRE_MIN_DEF, list4: list4, retiredChs: retiredChs, RETIRED_JA: RETIRED_JA,
    fitWhy: fitWhy, whyNone: whyNone,
    NORMAL_NG: NORMAL_NG, ngWords: ngWords, normalOf: normalOf,
    cleanName: cleanName,
    ONE_PLANS: ONE_PLANS, ONE_PRE_HOURS: ONE_PRE_HOURS,
    ONE_OPEN_GRADES: ONE_OPEN_GRADES, oneHours: oneHours,
    /* 8.35 積み上げ型（上のプランは下の商品も見られる）。 */
    ORDER: ORDER, rankOf: rankOf, upFrom: upFrom,
    gradesOf: gradesOf, lowestOf: lowestOf, stacked: stacked, picks: picks,
    oneGrades: oneGrades, oneList: oneList, oneWhy: oneWhy,
    oneFits: oneFits, oneWhyNone: oneWhyNone,
              keyUp: keyUp, PICK: PICK, pickOpt: pickOpt, qtyOf: qtyOf, qtyRedo: qtyRedo,
              /* 8.82 上限の⚙の名前・前の数・出ているカードの数の決め方。 */
              limIds: limIds, LEGACY_Q: LEGACY_Q, legacyQ: legacyQ,
              /* 8.120 */
              W_MAX: W_MAX, closeDow: closeDow, weekStartMs: weekStartMs, weekKey: weekKey,
              weekCap: weekCap,
              keepQ: keepQ,
              scoreOf: scoreOf, whyNot: whyNot, draft: draft,
              monSameGrades: monSameGrades,
              sortPick: sortPick,
              SPEED_MIN: SPEED_MIN };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_SUBPLAN = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
