/* 会員向け Discord の商品カード（8.11・【Y】）
   pj-sync（配信）と discord/test-post.mjs（形の確認）の**両方**で使うので、
   作り方はこの1ファイルだけに置く（pricing.js・subprice.js などと同じ決まり）。

   出すもの
     商品名（Amazon の商品ページへのリンク）／JAN／販売価格（税込）／
     会員の粗利の目安／残り数／送料の区分／購入リンク
   **出さないもの**（§8.2）
     卸値・社・MW在庫・MW の画像・備考・MW の商品番号・
     MW や pj の URL・仕入原価・上乗せの額

   販売価格は **Shopify に入っている値**（mw_sub.price）をそのまま出す。
   上乗せ（¥10〜150 の乱数）は「Shopify 用 CSV を書き出したとき」に決めて
   pj に控えてあるので、配信のときに引き直さない（6.178／8.11）。

   機種は **正式な呼び名**（NS → Nintendo Switch）で出す（8.15・【返事】）。
   呼び名の表は `shared/mwfee.js` の1か所だけ（Shopify の説明文と同じもの）。
   呼び名が分からない記号（NS2H・PP・GF・68）は記号のまま出す。 */
(function (root) {
  "use strict";
  /* カードの**形の版**（8.17）。ここを上げると、すでに送ったカードも
     次の配信で**新しい形に書き換わる**（pj-sync が見ている）。 */
  /* 6.197（8.34）カードから「出品できるか」の行を外した
     （同じ注意は #はじめに の共通の文に入る）。ここを上げたので、
     すでに送ったカードも次の配信・書き直しで**その行が消える**。 */
  /* 8.37（v296）「赤字にならない売値」を**売り方ごと**に出し、
     「見込みの粗利」にどの売り方の計算かを書いた。ここを上げたので、
     すでに送ったカードも次の配信・書き直しで**新しい形に書き換わる**。 */
  /* 8.52（カジの決定）カードに「売った場合の手残りの目安」を足したので
     版を上げる（送ったぶんも次の配信で書き換わる）。 */
  var CARD_V = "8.119";     // 8.119 送料をプランごとの1つの書き方にした（出ているカードも書き換える）
  var EMB_MAX = 10;                // 1通に入れられる箱の数
  var EMB_CHARS = 5600;            // 1通の字数（6,000 の手前）
  var COLOR = 0x1f8a3d;            // 会員用のカードの色（緑）
  var SOLD_COLOR = 0x8a8a8a;       // 完売の色（灰）
  /* 8.162（カジの依頼）無料の人に見せるカード（#試し-無料10点）の「購入」の文。
     前は「有料プランの会員になると購入できます」。 */
  var FREE_BUY_DEF = "モニター会員は全てのリストを閲覧いただけます。有料会員になるとご購入いただけます。";
  /* 会員用では出してはいけない項目（§8.2 の NT_MEMBER_NG と同じ）。
     うっかり足さないように名前で持つ。テストで見張る。 */
  var MEMBER_NG = ["卸値", "社", "MW在庫", "備考", "画像"];
  /* 送料の区分（既定の言い方）。⚙ や config で変えられる。 */
  var SHIP_JA = {
    s: "小型（クリックポスト相当）",
    m: "レターパックプラス相当",
    l: "宅配便（箱）",
    unknown: "—（まだ採寸していません）"
  };
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function s(v) { return (v === null || v === undefined) ? "" : String(v); }
  /* 機種の正式な呼び名（8.15）。表は shared/mwfee.js の1か所だけ。
     読めないときは記号のまま出す（欄が消えないように）。
     ブラウザ … index.html が <script src> で読む（globalThis.PJ_MWFEE）
     pj-sync  … worker.js が import している（同じく globalThis に入る）
     Node     … require で読む */
  /* 送料の段の表（8.17）。shared/shopcsv.js の1か所だけに置いてある。
     読めないときは今までどおり「区分の名前」で出す。 */
  /* 8.29（カジの依頼）買うかどうかの目安。決まりは shared/subguide.js の
     1か所だけ（pj-sync・画面・テストが同じものを読む）。
     読めないときは目安を出さない（カードはいままでの形になる）。 */
  function guideMod() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_SUBGUIDE) return g.PJ_SUBGUIDE;
    if (typeof require === "function") {
      try { return require("./subguide.js"); } catch (e) { return null; }
    }
    return null;
  }
  function shopMod() {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    if (g && g.PJ_SHOPCSV) return g.PJ_SHOPCSV;
    if (typeof require === "function") {
      try { return require("./shopcsv.js"); } catch (e) { return null; }
    }
    return null;
  }
  /* 6.194（【3】）商品名から MW・Amazon の付け足し（【特典】…・SW版・
     [Switch] など）を外す。掃除の決まりは shared/shopcsv.js の1か所だけ
     （Shopify の Title と**同じ名前**がカードに出るようにする）。
     読めないときは元の名前をそのまま出す（名前が消えないように）。 */
  /* ===== 8.147（カジの依頼）#欠品のお知らせ に流す1行 =====
     会員全員が見るチャンネルなので、注文者の名前・数量・注文番号は書かない。
     商品名はカードと同じ（nameJa）。JAN は末尾4桁だけ。仕入れ先の名前は書かない。 */
  var GONE_CH_DEF = "1569350940765454346";      // #欠品のお知らせ（⚙ subChGone で変えられる）
  function last4(jan) { var d = s(jan).replace(/\D/g, ""); return d.slice(-4); }
  function goneText(name, jan) {
    return "【欠品】" + nameJa(name).slice(0, 80) + "（JAN 末尾" + last4(jan) + "）— 仕入れ先で品切れになりました。"
      + "ご注文済みの方はキャンセル・返金とし、個別にご連絡します。";
  }
  function backText(name, jan) {
    return "【再入荷】" + nameJa(name).slice(0, 80) + "（JAN 末尾" + last4(jan) + "）— 仕入れ先で在庫が戻りました。";
  }
  function nameJa(v) {
    var S = shopMod();
    var t = (S && typeof S.titleOf === "function") ? S.titleOf(v, 200) : s(v);
    return t || s(v);
  }
  function kishuJa(v) {
    var g = (typeof globalThis !== "undefined") ? globalThis : root;
    var F = (g && g.PJ_MWFEE) ? g.PJ_MWFEE : null;
    if (!F && typeof require === "function") {
      try { F = require("./mwfee.js"); } catch (e) { F = null; }
    }
    if (F && typeof F.kishuJa === "function") return F.kishuJa(v);
    return s(v).trim();
  }
  function yen(n) {
    return "¥" + Math.round(num(n)).toLocaleString("en-US");
  }
  /* Amazon の商品ページ（ASIN が分かれば dp、無ければ JAN の検索）。 */
  function amzUrl(jan, asin) {
    return /^B[0-9A-Z]{9}$/.test(s(asin))
      ? ("https://www.amazon.co.jp/dp/" + asin)
      : ("https://www.amazon.co.jp/s?k=" + encodeURIComponent(s(jan)));
  }
  /* 送料の区分。Amazon のサイズ区分（size_tier）をそのまま使い、
     無ければ重さで見る。 */
  function shipTier(r) {
    var t = s((r || {}).size_tier).toLowerCase();
    if (t === "s" || t === "m" || t === "l") return t;
    var g = num((r || {}).size_g);
    if (!g) return "unknown";
    return g <= 250 ? "s" : (g <= 9000 ? "m" : "l");
  }
  function shipJa(r, map) {
    var m = {}, k;
    for (k in SHIP_JA) if (SHIP_JA.hasOwnProperty(k)) m[k] = SHIP_JA[k];
    for (k in (map || {})) if ((map || {}).hasOwnProperty(k)) m[k] = map[k];
    return m[shipTier(r)] || m.unknown;
  }
  /* 8.17 Amazon の値段を取った日時（「（カート・11月13日 14時 時点）」）。
     基準（カート／最安）が分かっていればそれも出す。 */
  function amzWhen(x) {
    var r = x || {};
    var b = s(r.amz_basis).trim();
    var t = jstShort(r.amz_at);
    if (!b && !t) return "";
    return "（" + [b, t ? (t + " 時点") : ""].filter(function (v) {
      return !!v; }).join("・") + "）";
  }
  /* 日本時間の「11月13日 14時」。読めなければ空。 */
  function jstShort(v) {
    var t = Date.parse(s(v));
    if (!isFinite(t)) return "";
    var d = new Date(t + 9 * 3600000);
    return (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日 "
      + d.getUTCHours() + "時";
  }
  /* 8.27（カジの依頼1）送料は**商品ごと**に出す。
     送り方（区分）と金額の決まりは shared/shopcsv.js の1か所だけ
     （8.17 では重さの段の名前をそのまま出していたので、フィギュアの箱にも
      「クリックポスト」と出てしまった）。
       opt.shipText  … プランごとの⚙（**薄物だけ**に使う）か、
                       1点ものでカジが選んだ区分の名前
       opt.gameG     … ゲームソフト1本の重さ（⚙ mwSubGameG）
       opt.addG      … Shopify に出す重さの足し分（⚙ mwSubAddG）
       opt.thinKishu … 薄物とみなす機種（⚙ mwSubThinKishu）
       opt.tiers     … 会員便の段（⚙ mwSubTiers。金額はここから取る）
       opt.free      … この点数以上は送料無料（プランごと）
       opt.grams     … 1点の重さを直に渡すとき（既定は CSV と同じ決まり）
     大きさが分からない行は区分を名乗らず、
     「送料はお会計で表示（会員便・重さで計算）」と出す。 */
  function shipText(x, o) {
    var opt = o || {};
    /* 8.119（カジの依頼）プランごとに1つの書き方（shopcsv.planShipText）を渡されたら、
       商品ごとに変えずにそれだけを出す。 */
    if (s(opt.shipFixed).trim()) return s(opt.shipFixed).trim().slice(0, 1000);
    var S = shopMod();
    var t = s(opt.shipText).trim();
    /* 8.27（カジの依頼1）⚙の文は**薄物（クリックポストに入る商品）だけ**に
       使う。プランの⚙に「クリックポスト（…）」と入れてあると、
       フィギュアの箱にもその文が出てしまっていたため。
       1点もの（カジが区分を選んだ行）は、その区分の名前をそのまま出す。 */
    if (t) {
      var ok = !(S && typeof S.shipWay === "function");
      if (!ok) {
        var w0 = S.shipWay(x || {}, opt);
        ok = (w0.thin && w0.sure) || !!s((x || {}).ship_kind).trim();
      }
      if (ok) return t.slice(0, 300);
    }
    /* 送り方（区分）と金額は shared/shopcsv.js の1か所だけで決める。
       金額は Shopify の会員便の段（⚙ opt.tiers）から取る。 */
    if (S && typeof S.shipLine === "function") {
      var line = S.shipLine(x || {}, opt);
      if (line) return line;
    }
    var g = Math.round(num(opt.grams) || num(opt.oneG)
                       || num((x || {}).size_g));
    if (g > 0 && S && typeof S.shipSteps === "function") {
      var st = S.shipSteps(g, { free: opt.free });
      if (st) return st.name + "（" + st.text + "）";
    }
    return shipJa(x, opt.shipJa);
  }
  /* 購入リンク（Shopify の商品ページ）。ドメインが無ければ空。 */
  /* Shopify のドメインを整える（8.16・【3】）。
     ⚙に `https://omakase-ship.myshopify.com/` と入れられても受け付ける。
     入り口が画面・pj-sync・テストと3つあるので、整え方はここの1か所だけ。
       ・前後の空白と途中の空白を取る
       ・`https://`（どの scheme でも）を外す
       ・`/` から後ろ（末尾の / や path）を落とす
       ・小文字にそろえる（ホスト名は大小を区別しない） */
  function domainOf(v) {
    return s(v).replace(/\s+/g, "").replace(/^[A-Za-z][A-Za-z0-9+.-]*:\/\//, "")
      .replace(/\/.*$/, "").toLowerCase();
  }
  function buyUrl(domain, jan) {
    var d = domainOf(domain);
    var j = s(jan).replace(/\D/g, "");
    if (!d || j.length < 8) return "";
    return "https://" + d + "/products/sub-" + j;
  }
  /* 8.22（【2】）1点ものの購入リンク（Handle は one-<連番>）。 */
  function oneUrl(domain, id) {
    var d = domainOf(domain);
    var i = s(id).replace(/\D/g, "");
    if (!d || !i) return "";
    return "https://" + d + "/products/one-" + i;
  }
  /* 残りの文。0 なら「完売」。 */
  /* 8.136（段C）全件のチャンネルは、プランごとの上限を1行で（maxText＝「お一人 ライト1点・スタンダード2点・プレミアム5点まで」）。 */
  /* 8.176 手動追加の品の最低購入数（2以上のときだけ・ほかの品は出さない）。 */
  function moqText(x) {
    var n = Math.round(num((x || {}).moq));
    return n >= 2 ? ("最低購入数 " + n + "点") : "";
  }
  function leftText(left, qty, maxQty, maxText) {
    var n = Math.max(0, Math.round(num(left)));
    if (!n) return "**完売しました**";
    if (s(maxText).trim()) return s(maxText).trim().slice(0, 200) + "／残り " + n + "点";
    return (num(maxQty) > 0 ? ("お一人 " + Math.round(num(maxQty)) + "点まで／") : "")
      + "残り " + n + "点";
  }
  /* ===== 8.141（カジの依頼）短いカード（⚙「カードの共通の説明文を外す」がオンのとき・opt.compact）=====
     1項目1行・数字だけ。前提の説明（粗利・赤字にならない売値・手残りの前提、会員便の重さ別の表）は
     #はじめに の「カードの読み方」に1回だけ載せる（shared/subguide.js の pinCommon）。
       商品名（見出し）／JAN／ジャンル／仕入れ価格／Amazon（カート・12/1 21時）／粗利の目安（率）／
       値動き／ライバル／赤字にならない売値／手残りの目安／購入できる数／送料（1点の会員便の額だけ）／購入リンク
     ・機種の記号（ACCE など）は出さない（会員には意味が分からないため）。ジャンルは opt.genreJa
     ・総合の札・売れ行きは「粗利の目安」のすぐ下に1行ずつ（カジの依頼・札が出ない品は行を出さない）
     ・1点ものは 状態・メモ も1行ずつ（写真は今までどおり）
     ・8.204 無料の人に見せるカード（opt.free）もここを通る（ジャンルのチャンネルと同じ形）。JAN・見出しのリンク・購入リンクは出さず、
       最後の行は「🛒 」＋無料の案内（8.132） */
  function mdShort(t) {   // 1行に収める（改行を空白に）
    return s(t).replace(/[\r\n]+/g, " ").trim();
  }
  function amzShort(x) {
    var r = x || {};
    var b = s(r.amz_basis).trim();
    var t = Date.parse(s(r.amz_at));
    var w = "";
    if (isFinite(t)) {
      var d = new Date(t + 9 * 3600000);
      w = (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + " " + d.getUTCHours() + "時";
    }
    var a = [b, w].filter(function (v) { return !!v; });
    return a.length ? ("（" + a.join("・") + "）") : "";
  }
  /* 送料：この品を1点買ったときの会員便の額だけ。プレミアムは「送料無料」。 */
  function shipOne(x, opt) {
    var o = opt || {};
    var k = s(o.planKey);
    if (k === "premium" || k === "one_pre") return "送料無料";
    var S = shopMod();
    var yen1 = 0;
    if (S && typeof S.weightOf === "function" && typeof S.shipSteps === "function") {
      var w = S.shipWay(x || {}, o);
      var g = Math.round(S.weightOf(x || {}, o));
      if (g > 0 && (w.sure || g)) {
        var st = S.shipSteps(g, { tiers: o.tiers, unit: S.shipUnit(x || {}, o) });
        yen1 = st ? Math.round(num(st.yen1)) : 0;
      }
    }
    if (!(yen1 > 0)) return "送料はお会計で表示";
    var all = (k === "all" || k.indexOf("all_") === 0);
    return "会員便 " + yen(yen1) + (all ? "（プレミアム会員は送料無料）" : "");
  }
  function cardShort(it, o) {
    var x = it || {}, opt = o || {};
    var jan = s(x.jan);
    var left = Math.max(0, Math.round(
      (x.left === undefined || x.left === null) ? num(x.qty) : num(x.left)));
    var L = [];
    if (jan && !opt.free) L.push("JAN `" + jan + "`");
    if (s(opt.genreJa).trim()) L.push("ジャンル：" + s(opt.genreJa).trim());
    if (s(x.cond).trim())
      L.push("状態：" + mdShort(s(x.cond).trim() + (s(x.cond_note).trim() ? ("（" + s(x.cond_note).trim() + "）") : "")).slice(0, 200));
    L.push("仕入れ価格 " + yen(x.price));
    if (num(x.amz_price) > 0) L.push("Amazon " + yen(x.amz_price) + amzShort(x));
    if (x.gross !== null && x.gross !== undefined) {
      var pct = (num(x.price) > 0) ? Math.round(num(x.gross) / num(x.price) * 100) : null;
      L.push("粗利の目安 " + yen(x.gross) + ((pct === null) ? "" : ("（" + pct + "%）")));
    }
    var G = guideMod();
    var gopt = opt.guide || {};
    var S2 = shopMod();
    if (S2 && typeof S2.shipWay === "function") {
      var w2 = S2.shipWay(x, opt), g2 = {};
      for (var gk in gopt) if (Object.prototype.hasOwnProperty.call(gopt, gk)) g2[gk] = gopt[gk];
      g2.shipKey = w2.key; g2.shipName = w2.name; g2.shipSure = !!w2.sure;
      gopt = g2;
    }
    /* 8.141（カジの依頼）総合の札と売れ行きは「粗利の目安」のすぐ下に1行ずつ（⚙「プランごとに出す項目」に入っているとき）。
       札が出ない品（材料が足りない・データが古い）は行を出さない。
       売れ行きは「3か月で約◯回」（Amazon の順位からの推定・opt.sellQ3）。推定が無ければ言葉だけ。 */
    var want = (G && typeof G.itemsOf === "function") ? G.itemsOf(s(opt.planKey), gopt) : [];
    if (G && want.indexOf("badge") >= 0 && typeof G.badgeOf === "function") {
      var bd = G.badgeOf(x, gopt, opt.now);
      if (bd && bd.ok && s(bd.mark))
        L.push(bd.mark + " " + s(bd.name) + (s(bd.why) ? ("（" + s(bd.why).replace(/、/g, "・") + "）") : ""));
    }
    if (G && want.indexOf("sell") >= 0) {
      var q3 = Math.round(num(opt.sellQ3));
      if (q3 > 0) L.push("売れ行き：3か月で約 " + (q3 >= 20 ? Math.round(q3 / 10) * 10 : q3) + "回");
      else if (typeof G.sellOf === "function") {
        var so = G.sellOf(x, gopt);
        if (so && so.ok && s(so.why)) L.push("売れ行き：" + s(so.why));
      }
    }
    var sl = (G && typeof G.shortOf === "function") ? G.shortOf(x, gopt, s(opt.planKey), opt.now) : [];
    for (var i = 0; i < sl.length; i++) L.push(sl[i].name + "：" + mdShort(sl[i].value).slice(0, 300));
    /* 8.234 値段が古い品は、消した行の代わりに「値段の確認中」を1行。 */
    var stl = (G && typeof G.staleLine === "function") ? G.staleLine(x, gopt, s(opt.planKey), opt.now) : "";
    if (stl) L.push(stl);
    L.push("購入できる数：" + mdShort(leftText(left, x.qty, opt.maxQty, opt.maxText)));
    if (moqText(x)) L.push(moqText(x));
    L.push("送料：" + shipOne(x, opt));
    if (s(x.note).trim()) L.push("メモ：" + mdShort(x.note).slice(0, 300));
    var u = x.one_id ? oneUrl(opt.domain, x.one_id) : buyUrl(opt.domain, jan);
    if (opt.free) L.push("🛒 " + mdShort(s(opt.freeBuy || FREE_BUY_DEF)).slice(0, 300));
    else L.push(left ? (u ? ("[購入する](" + u + ")") : "**準備中**（本番はここに購入リンクが入ります）")
                : "**完売しました**（次の配信をお待ちください）");
    var mark = s(opt.mark);
    var e = {
      title: ((mark ? (mark + "｜") : "") + nameJa(x.name) || jan).slice(0, 200),
      description: L.join("\n").slice(0, 4000),
      /* 8.132 無料の人に見せるカードは見出しのリンクを付けない（JAN が URL に入るため）。 */
      url: (!opt.free && (jan || x.asin)) ? amzUrl(jan, x.asin) : undefined,
      color: left ? (num(opt.color) || COLOR) : SOLD_COLOR,
      fields: [],
      footer: opt.note ? { text: s(opt.note).slice(0, 2048) } : undefined
    };
    if (s(opt.picUrl).trim()) e.image = { url: s(opt.picUrl).trim() };
    return e;
  }
  /* ===== 8.160（カジの依頼・モニターの声「強弱がなく、どこを見たら良いか分からない」）強弱のあるカード =====
     ⚙ subCardBold（既定は切）。配信の中身（どの品・値段・数）は変えず、見た目だけ変える。
     Discord の埋め込みは行ごとの背景色や罫線が使えないので、
       ① 並べ方：いちばん上に判断に使う数字（見込みの Amazon 粗利・利益率・購入できる数）、区切りの線の下に補足
       ② 太字：粗利と利益率だけ
       ③ 枠：粗利の金額はインラインコード（`¥2,506`）
       ④ 目印の絵文字：💰 粗利／📈 利益率／📦 購入できる数／🚚 送料／🛒 購入 の5つだけ
       ⑤ 左端の色の帯：利益率で3段（高い＝緑／ふつう＝青／Amazon 未確認・送料が目安の品＝灰）。境目は ⚙ subCardRateHi（既定 50%）
       ⑥ ANSI の色付きコードブロックは使わない（スマホで色が出ない）
     すべて本文（description）に1行ずつ置く（inline の項目はスマホで1列に崩れるため使わない）。
     JAN の形（短いカードはインラインコード・今までの形はコードブロック）はそのまま。 */
  var BOLD_HI_DEF = 50;              // 利益率（%）がこれ以上なら緑（⚙ subCardRateHi）
  var BOLD_COLOR = { hi: 0x1f8a3d, mid: 0x2f6fde, unsure: 0x9aa3ad };
  var BOLD_SEP = "──────────";
  var BOLD_EMOJI = ["💰", "📈", "📦", "🚚", "🛒"];
  function rateHiOf(v) {
    var n = Number(v);
    return (v === undefined || v === null || s(v).trim() === "" || !isFinite(n) || n < 0) ? BOLD_HI_DEF : Math.round(n);
  }
  function pctOf(x) {
    var r = x || {};
    if (r.gross === null || r.gross === undefined || !isFinite(Number(r.gross))) return null;
    return (num(r.price) > 0) ? Math.round(num(r.gross) / num(r.price) * 100) : null;
  }
  /* 色の段：'hi'（高い）／'mid'（ふつう）／'unsure'（Amazon 未確認・送料が目安）。 */
  function toneOf(it, o) {
    var x = it || {}, opt = o || {};
    var pct = pctOf(x);
    if (pct === null || !(num(x.amz_price) > 0)) return "unsure";
    var S = shopMod();
    if (S && typeof S.shipWay === "function" && S.shipWay(x, opt).guess) return "unsure";
    return pct >= rateHiOf(opt.rateHi) ? "hi" : "mid";
  }
  function cardBold(it, o) {
    var x = it || {}, opt = o || {};
    var jan = s(x.jan);
    var left = Math.max(0, Math.round(
      (x.left === undefined || x.left === null) ? num(x.qty) : num(x.left)));
    var top = [], sub = [];
    var pct = pctOf(x);
    /* ① いちばん上：判断に使う数字。 */
    if (pct !== null || (x.gross !== null && x.gross !== undefined)) {
      top.push("💰 見込みの Amazon 粗利 **`" + yen(x.gross) + "`**");
      if (pct !== null) top.push("📈 利益率 **" + pct + "%**");
    } else {
      top.push("💰 見込みの Amazon 粗利 確認中（Amazon の値段を確かめています）");
    }
    /* 手残りの目安（メルカリ）。出せない品・⚙で手残りを出さないプランは行を出さない。 */
    var G = guideMod();
    var gopt = opt.guide || {};
    var S2 = shopMod();
    if (S2 && typeof S2.shipWay === "function") {
      var w2 = S2.shipWay(x, opt), g2 = {};
      for (var gk in gopt) if (Object.prototype.hasOwnProperty.call(gopt, gk)) g2[gk] = gopt[gk];
      g2.shipKey = w2.key; g2.shipName = w2.name; g2.shipSure = !!w2.sure;
      gopt = g2;
    }
    var want = (G && typeof G.itemsOf === "function") ? G.itemsOf(s(opt.planKey), gopt) : [];
    var stale = !!(G && typeof G.badgeOf === "function" && (G.badgeOf(x, gopt, opt.now) || {}).stale);
    var nm = (!stale && want.indexOf("net") >= 0 && G && typeof G.netMercari === "function") ? G.netMercari(x, gopt) : 0;
    if (nm > 0) top.push("手残りの目安：メルカリ 約 " + yen(nm));
    /* 📦 は「残り◯点」だけ（お一人の上限は #はじめに と各リストの説明に載せる・カジの依頼）。 */
    top.push("📦 " + (left ? ("残り " + left + "点") : "**完売しました**"));
    if (moqText(x)) top.push("📦 " + moqText(x));
    /* ② 区切りの下：補足（普通の太さ）。 */
    var px = "仕入れ価格 " + yen(x.price);
    if (num(x.amz_price) > 0) px += "／Amazon " + yen(x.amz_price) + amzShort(x);
    sub.push(px);
    if (jan && !opt.free) sub.push(opt.compact ? ("JAN `" + jan + "`") : ("JAN\n```\n" + jan + "\n```"));
    var gj = s(opt.genreJa).trim();
    var kj = gj ? "" : kishuJa(x.kishu);
    if (gj) sub.push("ジャンル：" + gj);
    else if (kj) sub.push("機種：" + s(kj).slice(0, 60));
    if (s(x.cond).trim())
      sub.push("状態：" + mdShort(s(x.cond).trim() + (s(x.cond_note).trim() ? ("（" + s(x.cond_note).trim() + "）") : "")).slice(0, 200));
    if (G && want.indexOf("badge") >= 0 && typeof G.badgeOf === "function") {
      var bd = G.badgeOf(x, gopt, opt.now);
      if (bd && bd.ok && s(bd.mark))
        sub.push(bd.mark + " " + s(bd.name) + (s(bd.why) ? ("（" + s(bd.why).replace(/、/g, "・") + "）") : ""));
    }
    if (G && want.indexOf("sell") >= 0) {
      var q3 = Math.round(num(opt.sellQ3));
      if (q3 > 0) sub.push("売れ行き：3か月で約 " + (q3 >= 20 ? Math.round(q3 / 10) * 10 : q3) + "回");
      else if (typeof G.sellOf === "function") {
        var so = G.sellOf(x, gopt);
        if (so && so.ok && s(so.why)) sub.push("売れ行き：" + s(so.why));
      }
    }
    var sl = (G && typeof G.shortOf === "function") ? G.shortOf(x, gopt, s(opt.planKey), opt.now) : [];
    /* 手残りの目安は上の段に出したので、区切りの下には出さない（2回出さない）。 */
    for (var i = 0; i < sl.length; i++) if (s(sl[i].name) !== "手残りの目安") sub.push(sl[i].name + "：" + mdShort(sl[i].value).slice(0, 300));
    /* 8.234 値段が古い品は、消した行（手残りの目安も）の代わりに「値段の確認中」を1行。 */
    var stl = (stale && typeof G.staleLine === "function") ? G.staleLine(x, gopt, s(opt.planKey), opt.now) : "";
    if (stl) sub.push(stl);
    sub.push("🚚 送料：" + mdShort(opt.compact ? shipOne(x, opt) : shipText(x, opt)).slice(0, 300));
    if (s(x.note).trim()) sub.push("メモ：" + mdShort(x.note).slice(0, 300));
    if (!opt.slim && pct !== null && G && typeof G.grossNote === "function")
      sub.push("※" + mdShort(G.grossNote()).replace(/^（|）$/g, ""));
    var u = x.one_id ? oneUrl(opt.domain, x.one_id) : buyUrl(opt.domain, jan);
    if (opt.free) sub.push("🛒 " + mdShort(s(opt.freeBuy || FREE_BUY_DEF)).slice(0, 300));
    else sub.push("🛒 " + (left ? (u ? ("[購入する](" + u + ")") : "**準備中**（本番はここに購入リンクが入ります）")
                                : "**完売しました**（次の配信をお待ちください）"));
    var mark = s(opt.mark);
    var tone = toneOf(x, opt);
    var e = {
      title: ((mark ? (mark + "｜") : "") + nameJa(x.name) || jan).slice(0, 200),
      description: (top.join("\n") + "\n" + BOLD_SEP + "\n" + sub.join("\n")).slice(0, 4000),
      url: (!opt.free && (jan || x.asin)) ? amzUrl(jan, x.asin) : undefined,
      color: left ? BOLD_COLOR[tone] : SOLD_COLOR,
      fields: [],
      footer: opt.note ? { text: s(opt.note).slice(0, 2048) } : undefined
    };
    if (s(opt.picUrl).trim()) e.image = { url: s(opt.picUrl).trim() };
    return e;
  }
  /* 1商品ぶんの箱。
     it … { jan, name, asin, price, gross, left, qty, size_tier, size_g }
     o  … { domain, maxQty, shipJa, head, color, mark, note } */
  /* ===== 8.169（カジの依頼）粗利の目安がマイナスになった品のカード =====
     出ているカードを書き換えるとき、粗利の目安が⚙の線（既定 0円）を下回った品は、この形にする
     （x.neg_out を呼ぶ側が立てる）。値段・粗利・購入リンクは出さない。Shopify の在庫は呼ぶ側が 0 にする。
     粗利が戻れば、次の配信で元のカードに戻る（中身の指紋が変わるため）。 */
  var NEG_HEAD = "いまは仕入れ対象外です";
  var NEG_TEXT = "Amazon の販売価格が下がり、見込みの粗利が出なくなったため、いまはご購入いただけません。\n"
    + "価格が戻れば、次の配信でまた購入できるようになります。";
  function cardNeg(it, o) {
    var x = it || {}, opt = o || {};
    var jan = s(x.jan);
    var d = ["⏸ **" + NEG_HEAD + "**", NEG_TEXT];
    /* 無料の人に見せるカードは JAN を出さない（8.132）。 */
    if (jan && !opt.free) d.push("JAN `" + jan + "`");
    return {
      title: (nameJa(x.name) || jan).slice(0, 200),
      description: d.join("\n").slice(0, 4000),
      color: SOLD_COLOR,
      fields: [],
      footer: opt.note ? { text: s(opt.note).slice(0, 2048) } : undefined
    };
  }
  function card(it, o) {
    var x = it || {}, opt = o || {};
    /* 8.169 粗利の目安がマイナスの品（1点ものは見ない）。 */
    if (x.neg_out && !x.one_id) return cardNeg(x, opt);
    /* 8.160 強弱のあるカード（⚙ subCardBold・既定は切）。無料の人に見せるカードも同じ形（JAN・購入リンクは出さない）。 */
    if (opt.bold) return cardBold(x, opt);
    /* 8.141 短いカード。8.204 無料の人に見せるカードも同じ（ジャンルのチャンネルと同じ形・JAN と購入リンクは出さない）。 */
    if (opt.compact) return cardShort(x, opt);
    var jan = s(x.jan);
    /* left（残り）が無ければ qty をそのまま残りとする（配信したて）。 */
    var left = Math.max(0, Math.round(
      (x.left === undefined || x.left === null) ? num(x.qty) : num(x.left)));
    var f = [];
    /* JAN は**コードの書式で1行に単独**（長押しでコピーできる形・§8.2）。
       8.22（【2】）1点ものは JAN が無いことがあるので、そのときは出さない。 */
    /* 8.132 無料の人に見せるカード（opt.free）は JAN を出さない
       （会員用の商品の住所が JAN から分かるため。カードは見るだけ）。 */
    if (jan && !opt.free) f.push({ name: "JAN", value: "```\n" + jan + "\n```",
                      inline: false });
    /* 8.22（【2】）1点ものは**状態**を先に出す（中古が混ざるため）。 */
    if (s(x.cond).trim())
      f.push({ name: "状態",
               value: (s(x.cond).trim()
                 + (s(x.cond_note).trim()
                     ? ("（" + s(x.cond_note).trim() + "）") : "")).slice(0, 200),
               inline: true });
    /* 8.15（【返事】）記号ではなく正式な呼び名で出す（会員が読むので）。 */
    var kishu = kishuJa(x.kishu);
    if (kishu) f.push({ name: "機種", value: kishu.slice(0, 60),
                        inline: true });
    /* 8.17（会員の目線）**会員が当社から買う値段**だと分かる呼び名にする。
       送料は別（下の「送料」に本数ごとの額を出す）。 */
    f.push({ name: "仕入れ価格（税込・送料別）", value: yen(x.price),
             inline: true });
    /* 8.17 Amazon の販売価格（いくらで売れるかの目安）と、取った日時。 */
    if (num(x.amz_price) > 0)
      f.push({ name: "Amazon の販売価格",
               value: yen(x.amz_price) + amzWhen(x), inline: true });
    /* 8.29 目安の決まり（shared/subguide.js）。粗利の説明の文もここから。 */
    var G = guideMod();
    if (x.gross !== null && x.gross !== undefined) {
      /* 8.17 利益率＝見込みの粗利 ÷ 仕入れ価格。 */
      var pct = (num(x.price) > 0)
        ? Math.round(num(x.gross) / num(x.price) * 100) : null;
      f.push({ name: "見込みの Amazon 粗利",
               value: yen(x.gross)
                 + ((pct === null) ? "" : ("（利益率 " + pct + "%）"))
                 /* 小さく添える（Discord の「小さい文字」(-#) は
                    この環境から確かめられないので、ふつうの括弧で出す）。
                    8.37（v296・カジの依頼3）**どの売り方の計算か**を書く。
                    Amazon が返す手数料は FBA の見積もり（IsAmazonFulfilled）
                    なので、FBA で売った場合の粗利になる。 */
                 /* 8.86（カジの依頼）この説明は全カード共通なので、
                    #はじめに の「カードの読み方」に移せる（opt.slim）。
                    数字はそのまま残す。文は shared/subguide.js の1か所。 */
                 + (opt.slim ? ""
                    : ((G && typeof G.grossNote === "function")
                       ? G.grossNote()
                       : "\n（**Amazon FBA で売った場合**・Amazon の手数料を"
                         + "引いたあと・送料と倉庫までの送料は別）")),
               inline: true });
    }
    /* 8.29（カジの依頼）買うかどうかの目安（1項目1行）。
       プランごとに出す項目を⚙で選べる。取れていない項目は出さない。
       決まりは shared/subguide.js の1か所だけ。 */
    /* 8.37（v296）「赤字にならない売値」は**送料**も引くので、
       その商品の送り方の区分を目安に渡す（決めるのは shopcsv.js）。 */
    var gopt = opt.guide || {};
    var S2 = shopMod();
    if (S2 && typeof S2.shipWay === "function") {
      var w2 = S2.shipWay(x, opt);
      var g2 = {};
      for (var gk in gopt) if (Object.prototype.hasOwnProperty.call(gopt, gk))
        g2[gk] = gopt[gk];
      g2.shipKey = w2.key; g2.shipName = w2.name; g2.shipSure = !!w2.sure;
      gopt = g2;
    }
    var gd = (G && typeof G.cardOf === "function")
      ? G.cardOf(x, gopt, s(opt.planKey), opt.now) : null;
    if (gd) for (var gi = 0; gi < gd.lines.length; gi++)
      f.push({ name: gd.lines[gi].name,
               value: s(gd.lines[gi].value).slice(0, 300), inline: false });
    f.push({ name: "購入できる数",
             value: leftText(left, x.qty, opt.maxQty, opt.maxText), inline: true });
    if (moqText(x)) f.push({ name: "最低購入数", value: Math.round(num(x.moq)) + "点", inline: true });
    f.push({ name: "送料", value: shipText(x, opt), inline: true });
    /* 8.22（【2】）メモ（カジが書いた一言）。 */
    if (s(x.note).trim())
      f.push({ name: "メモ", value: s(x.note).trim().slice(0, 300),
               inline: false });
    var u = x.one_id ? oneUrl(opt.domain, x.one_id) : buyUrl(opt.domain, jan);
    /* 8.132 無料の人に見せるカードは、購入リンクの代わりに案内だけ（住所は出さない）。 */
    if (opt.free)
      f.push({ name: "購入", value: s(opt.freeBuy || FREE_BUY_DEF).slice(0, 300),
               inline: false });
    else
    f.push({ name: "購入リンク",
             value: left
               ? (u ? ("[購入する](" + u + ")")
                    : "**準備中**（本番はここに購入リンクが入ります）")
               : "**完売しました**（次の配信をお待ちください）",
             inline: false });
    var mark = s(opt.mark);
    /* 8.29 総合の札は**見出しのすぐ下に1行**で出す（いちばん目につく所）。
       「データ確認中」の行も出す（なぜ札が無いかが分かるように）。 */
    var bt = (gd && gd.badge && G && typeof G.badgeText === "function")
      ? G.badgeText(gd.badge) : "";
    var e = {
      title: ((mark ? (mark + "｜") : "") + nameJa(x.name) || jan).slice(0, 200),
      /* 8.234 値段が古い品は札の代わりに「値段の確認中」の1行。 */
      description: bt ? bt.slice(0, 400) : ((gd && gd.stale) ? s(gd.stale) : undefined),
      /* 8.132 無料の人に見せるカードは見出しのリンクも付けない（JAN が URL に入るため）。 */
      url: (!opt.free && (jan || x.asin)) ? amzUrl(jan, x.asin) : undefined,
      color: left ? (num(opt.color) || COLOR) : SOLD_COLOR,
      fields: f.slice(0, 25),
      footer: opt.note ? { text: s(opt.note).slice(0, 2048) } : undefined
    };
    /* 8.22（【2】）写真（カジが撮った写真）。Discord に一緒に送った
       添付を指す（attachment://…）か、そのままの URL。
       **Amazon・MW の画像は使わない**（この欄に入れない）。 */
    if (s(opt.picUrl).trim()) e.image = { url: s(opt.picUrl).trim() };
    return e;
  }
  function cardLen(e) {
    var o = e || {}, n = s(o.title).length + s(o.description).length
      + s((o.footer || {}).text).length;
    for (var i = 0; i < (o.fields || []).length; i++)
      n += s(o.fields[i].name).length + s(o.fields[i].value).length;
    return n;
  }
  /* 箱を 10個ずつ・5,600字ずつに分けて、送る通に組み立てる。 */
  function split(list, head) {
    var out = [], cur = [], len = 0;
    for (var i = 0; i < (list || []).length; i++) {
      var n = cardLen(list[i]);
      if (cur.length && (cur.length >= EMB_MAX || len + n > EMB_CHARS)) {
        out.push(cur); cur = []; len = 0;
      }
      cur.push(list[i]); len += n;
    }
    if (cur.length) out.push(cur);
    return out.map(function (es, i) {
      return { content: i === 0 ? s(head) : "", embeds: es };
    });
  }
  var API = {
    nameJa: nameJa, oneUrl: oneUrl, card: card, cardNeg: cardNeg, NEG_HEAD: NEG_HEAD, cardLen: cardLen, split: split, kishuJa: kishuJa,
    /* 8.141 短いカード。 */
    cardShort: cardShort, shipOne: shipOne, amzShort: amzShort,
    /* 8.160 強弱のあるカード。 */
    cardBold: cardBold, toneOf: toneOf, pctOf: pctOf, rateHiOf: rateHiOf,
    BOLD_HI_DEF: BOLD_HI_DEF, BOLD_COLOR: BOLD_COLOR, BOLD_SEP: BOLD_SEP, BOLD_EMOJI: BOLD_EMOJI,
    goneText: goneText, backText: backText, GONE_CH_DEF: GONE_CH_DEF,
              buyUrl: buyUrl, domainOf: domainOf, shipText: shipText,
              amzWhen: amzWhen, jstShort: jstShort, CARD_V: CARD_V, amzUrl: amzUrl, shipTier: shipTier,
              shipJa: shipJa, leftText: leftText, yen: yen,
              EMB_MAX: EMB_MAX, EMB_CHARS: EMB_CHARS, COLOR: COLOR,
              SOLD_COLOR: SOLD_COLOR, MEMBER_NG: MEMBER_NG, SHIP_JA: SHIP_JA, FREE_BUY_DEF: FREE_BUY_DEF };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_SUBCARD = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
