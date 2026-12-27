/* MW（マッチングワールド）の在庫CSVの読み方。**この1か所だけ**に置く
   （2026-11-08・【P】）。

   読み込み方
     ブラウザ … <script src="./shared/mwcsv.js"></script>（素のスクリプト）
                 読み込むと globalThis.PJ_MWCSV に入る
     Worker   … import "../shared/mwcsv.js"（wrangler が module.exports を取り込む）
     テスト   … require('../shared/mwcsv.js')

   なぜ共通化したか（【P】）
     いままで CSV の読み込みは画面（index.html）だけが持っていた。
     pj-sync が stocks.csv を自分で取りに行くようになると、
     **同じ読み方**でないと画面と Worker で行数や出荷日数がずれる。
     そこで読み込みと行の作り方をここに出し、両方から呼ぶ。

   決まり
   ・画面の欄（$('…')）も、Worker の設定（env）もここでは読まない。
     入れるのは「CSV の文字列」だけ、出すのは「行の配列と数え上げ」だけ。
   ・差分の書き込み・欠品の判定・3割の歯止めは Worker（mwStockPut）の役目。
     ここでは一切しない。 */
(function () {
  "use strict";

  /* ---- 出荷日の文字 → 営業日数（仕様 3章）----
     即日=0／翌営業日=1／「1~2営業日」=2／「2.3営業日」=3／「3.4営業日」=4／
     「5.6」=6／「7.8」=8／日付・週単位・予約・2週間などは 99（無在庫に使わない）。
     読めなかった文字は null を返し、呼ぶ側が 99 として扱い、一覧に残す。 */
  function norm(t) {
    return String(t || "").trim()
      .replace(/[０-９]/g, function (c) {
        return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．｡。]/g, ".").replace(/[～〜]/g, "~").replace(/[－ー―]/g, "-")
      .replace(/[･・､]/g, ",").replace(/　/g, " ").trim();
  }
  function shipDays(t) {
    var z = norm(t);
    /* 空欄は 99（無在庫に使わない）。読めない文字とは分けて数える（仕様3章）。 */
    if (!z) return 99;
    if (/即日|当日出荷|即出荷|12時締め/.test(z)) return 0;
    if (/翌営業日|翌日/.test(z)) return 1;
    /* 「0716 出荷」のような日付だけの書き方は無在庫に使わない。 */
    if (/^\d{3,4}\s*出荷/.test(z)) return 99;
    /* 「2.3営業日」「3~4営業日」「2,3営業日」… 大きい方を採る。
       「ご注文後2〜3営業」のように「日」が落ちている書き方も読む。 */
    var m = /(\d+)\s*[.~,\-]\s*(\d+)\s*営業日?/.exec(z);
    if (m) return Math.max(+m[1], +m[2]);
    m = /(\d+)\s*営業日?/.exec(z);
    if (m) return +m[1];
    /* 日付・週単位・予約・入荷予定・再販は無在庫に使わない。
       **数字＋日を読む前に**ここで弾く（「29日（木）」を29営業日と読まないため）。 */
    if (/週|[月火水木金土日]曜|入荷|予約|発売|再販|中旬|上旬|下旬|月末|ヶ月|か月|箇月/.test(z)
        || /\d+\s*\/\s*\d+/.test(z)
        || /\d+\s*日\s*[（(]/.test(z)
        || /\d+\s*月/.test(z))
      return 99;
    /* 「営業日」が無い「N〜M日」「N日以内」も大きい方を採る */
    m = /(\d+)\s*[.~,\-]\s*(\d+)\s*日/.exec(z);
    if (m) return Math.max(+m[1], +m[2]);
    m = /(\d+)\s*日/.exec(z);
    if (m) return +m[1];
    return null;                                         // 読めない
  }
  /* ===== 8.252（カジの依頼・12/27）出荷日が「12/29」「1/7(木)」のように**日付1つだけ**の品 =====
     shipDays は今までどおり 99 を返す（CSV を読んだときの値・行のハッシュは変えない）。
     日付から出す営業日数は毎日変わるので、pj-sync が shipDateDays で計算して ship_days に入れる。
     ・読むのは「12/29」「1/7(木)」「2027/1/25」と、その後ろに「出荷」「発送」が付いたものだけ。
       「頃」「予定」「以降」「入荷」「中旬」などほかの文字が1つでも付いたら読まない（99 のまま）
     ・年が無いときは今日以降でいちばん近い年。半年より先になるもの＝過ぎた日付とみなして 99
     ・曜日が書いてあって日付と合わないものは 99
     ・休みは土日・日本の祝日・年末年始（12/30〜1/3）。書いてある日そのものは、休みでも出荷する日として数える
     ・祝日の表（2028年まで）を越える日付は 99（推測で数えない） */
  var SHIP_HOL = ("2026-12-31 2027-01-01 2027-01-11 2027-02-11 2027-02-23 2027-03-22 2027-04-29 2027-05-03 2027-05-04 2027-05-05 "
    + "2027-07-19 2027-08-11 2027-09-20 2027-09-23 2027-10-11 2027-11-03 2027-11-23 "
    + "2028-01-10 2028-02-11 2028-02-23 2028-03-20 2028-05-03 2028-05-04 2028-05-05 "
    + "2028-07-17 2028-08-11 2028-09-18 2028-09-22 2028-10-09 2028-11-03 2028-11-23").split(" ");
  var SHIP_HOL_END = "2028-12-31";
  var SHIP_DATE_RE = /^(?:(20\d\d)\s*\/\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:\(\s*([日月火水木金土])(?:曜日?)?\s*\))?\s*(?:に?\s*(?:出荷|発送))?$/;
  function shipDateM(t) {
    return SHIP_DATE_RE.exec(norm(t).replace(/／/g, "/").replace(/（/g, "(").replace(/）/g, ")"));
  }
  function isShipDate(t) { return !!shipDateM(t); }
  function dayStr(ms) { return new Date(ms).toISOString().slice(0, 10); }
  /* 日本時間の今日（YYYY-MM-DD）。 */
  function jstToday(nowMs) { return dayStr((nowMs === undefined ? Date.now() : nowMs) + 9 * 3600000); }
  function shipOff(ms) {
    var w = new Date(ms).getUTCDay(), s = dayStr(ms), md = s.slice(5);
    return w === 0 || w === 6 || md >= "12-30" || md <= "01-03" || SHIP_HOL.indexOf(s) >= 0;
  }
  /* 文字 → 日付（YYYY-MM-DD）。読めない・過ぎた・曜日が合わないなら ''。today は YYYY-MM-DD。 */
  function shipDateOf(t, today) {
    var m = shipDateM(t), t0 = Date.parse(today + "T00:00:00Z");
    if (!m || !isFinite(t0)) return "";
    var mo = +m[2], d = +m[3], y = m[1] ? +m[1] : +today.slice(0, 4);
    var ms = Date.UTC(y, mo - 1, d);
    if (!m[1] && ms < t0) ms = Date.UTC(y + 1, mo - 1, d);
    var x = new Date(ms);
    if (x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return "";      // 2/30 など
    if (ms < t0 || ms - t0 > 183 * 86400000) return "";
    if (m[4] && "日月火水木金土".charAt(x.getUTCDay()) !== m[4]) return "";
    return dayStr(ms) > SHIP_HOL_END ? "" : dayStr(ms);
  }
  /* 今日からその日までの日数（今日＝0）。日付1つに決まらない文字は 99。
     12/28（カジの依頼）日本の営業日と eBay の平日の**多いほう**。eBay は日本の祝日・年末年始も発送までの日数に数えるので、
     平日（月〜金）で数えても間に合う品だけにする。 */
  function shipDateDays(t, today) {
    var to = shipDateOf(t, today);
    if (!to) return 99;
    var n = 0, e = 0, end = Date.parse(to + "T00:00:00Z");
    for (var ms = Date.parse(today + "T00:00:00Z") + 86400000; ms <= end; ms += 86400000) {
      var w = new Date(ms).getUTCDay();
      if (ms === end || !shipOff(ms)) n++;
      if (ms === end || (w !== 0 && w !== 6)) e++;
    }
    return Math.min(99, Math.max(n, e));
  }
  /* 8.220（カジの報告・12/13）99 になる出荷日の文字の種類。99 は MW の文字ではなく「無在庫に使わない」印なので、
     知らせと記録には、どの書き方だったか（予約・入荷未定・日付など）を添える。 */
  function shipKind(t) {
    var z = norm(t);
    if (!z) return "空欄";
    if (/予約/.test(z)) return "予約";
    if (/入荷未定|未定/.test(z)) return "入荷未定";
    if (/入荷/.test(z)) return "入荷待ち";
    if (/発売/.test(z)) return "発売日";
    if (/再販/.test(z)) return "再販";
    if (/週|[月火水木金土日]曜|中旬|上旬|下旬|月末|ヶ月|か月|箇月|\d+\s*月/.test(z)) return "週・月の書き方";
    if (/^\d{3,4}\s*出荷/.test(z) || /\d+\s*\/\s*\d+/.test(z) || /\d+\s*日\s*[（(]/.test(z)) return "日付";
    return "読めない文字";
  }

  /* MW の在庫CSV専用の読み方（6.88）。
     MW の書き出しは「1行＝1件・全部の欄を " で囲む」形だが、備考に**閉じていない
     "** が入る行がある（stocks_3.csv の 3805行目。MW 側の書き出しの壊れ）。
     欄が改行をまたげる普通の読み方（csvParse）だと、その行以降が1つの欄に
     飲み込まれ、12,062行あるのに **3,802行で静かに終わってしまう**。
     そこで MW のCSVだけは **改行を必ず行の区切り**として扱い、
     引用符は1行の中だけで見る。壊れた行の被害がその行だけで止まる。 */
  function splitLine(line) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (q) {
        if (c === '"') {
          if (line.charAt(i + 1) === '"') { cur += '"'; i++; }   // "" は1つの "
          else q = false;
        } else cur += c;
      }
      else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  function lines(text) {
    var a = String(text || "").replace(/^﻿/, "").split(/\r\n|\r|\n/);
    while (a.length && a[a.length - 1] === "") a.pop();   // 末尾の空行だけ落とす
    return a;
  }

  /* ---- メーカー名（8.74・カジの報告）----
     在庫CSVの「社」は**売主のコード**（MC02・ST00・M200 など）で、メーカー名
     ではない（v324 はここをメーカー名として見ていたので効いていなかった）。
     メーカー名は、MW の商品名の**末尾の【 】**に入っている
     （例「… カードポッド【キーズファクトリー 】」）。
     末尾の【 】だけを読む（途中の【特典】などは読まない）。無ければ ''。 */
  function makerOf(name) {
    var t = String(name || "").replace(/[\s\u3000]+$/, "");
    var m = /【\s*([^【】]{1,40}?)\s*】$/.exec(t);
    if (!m) return "";
    return m[1].replace(/[\s\u3000]+/g, " ").trim();
  }
  /* 商品名から末尾の【メーカー】を外したもの（英題生成に渡す名前など）。 */
  function nameNoMaker(name) {
    var t = String(name || "").replace(/[\s\u3000]+$/, "");
    return makerOf(t) ? t.replace(/【[^【】]{1,40}】$/, "").replace(/[\s\u3000]+$/, "") : t;
  }

  /* CSV の文字列 → { rows, ng, dup, bad, unread, empty, lines, data, cols,
                      few, many, blank } または { err }
     bad … 読めなかった出荷日の文字 → 件数（呼ぶ側が画面に出す） */
  function parse(text) {
    var raw = lines(text);
    if (!raw.length) return { err: "空のファイルです" };
    var rows = raw.map(splitLine);
    var head = (rows[0] || []).map(function (x) {
      return String(x || "").replace(/^﻿/, "").trim(); });
    var col = function () {
      for (var i = 0; i < arguments.length; i++) {
        var j = head.indexOf(arguments[i]); if (j >= 0) return j;
      } return -1; };
    var iJ = col("JAN"), iS = col("社"), iK = col("機種"), iN = col("商品名"),
        iL = col("定価"), iR = col("発売日"), iC = col("新・中", "新中"),
        iW = col("卸値"), iQ = col("掲載数"), iB = col("備考"), iD = col("出荷日");
    /* 8.68（カジの依頼）メーカーの型番（MPN に使う）とメーカー名。
       MW のファイルにその列があれば使う。**無ければ空**にする
       （推測で JAN を入れない）。列の名前はいくつかの書き方を見る。 */
    var iMc = col("メーカーコード", "メーカー品番", "メーカー型番",
                  "品番", "型番", "商品コード", "商品番号");
    var iMk = col("メーカー", "メーカー名", "製造元", "ブランド");
    if (iJ < 0 || iS < 0 || iW < 0)
      return { err: "JAN・社・卸値の列が見つかりません（MW の在庫CSVか確かめてください）" };
    var out = [], bad = {}, seen = {}, ng = 0, dup = 0, empty = 0;
    var mkN = 0, mkEx = [], mkSeen = {};       // 商品名の【 】から読めたメーカー名
    var cols = head.length, few = 0, many = 0, blank = 0;
    for (var n = 1; n < rows.length; n++) {
      var r = rows[n];
      if (!r || (r.length === 1 && r[0] === "")) { blank++; continue; }   // 空行
      /* 列の数が合わない行を数える。足りない行は飛ばし、
         多い行は**先頭の列数ぶんだけ**を使う（壊れた備考で列が増えた行を救う）。 */
      if (r.length < cols) { few++; continue; }
      if (r.length > cols) { many++; r = r.slice(0, cols); }
      /* 利益計算CSVは ="4595..." の形で入っているので、=" と " を外す */
      var jan = String(r[iJ] || "").replace(/^="?|"?$/g, "").replace(/\D/g, "");
      var sha = String(r[iS] || "").trim();
      if (jan.length !== 13 || !sha) { ng++; continue; }
      var k = jan + "|" + sha;
      var idx = seen[k] || 0; seen[k] = idx + 1;
      if (idx > 0) dup++;
      var txt = String(r[iD] || "");
      var d = shipDays(txt);
      if (!norm(txt)) empty++;                     // 空欄（99 扱い）
      else if (d === null) { bad[txt.trim()] = (bad[txt.trim()] || 0) + 1; d = 99; }
      out.push({ jan: jan, sha: sha, idx: idx,
        kishu: String(r[iK] || "").trim(), name: String(r[iN] || "").trim(),
        list_price: +String(r[iL] || "").replace(/[^0-9]/g, "") || 0,
        release: String(r[iR] || "").trim(), cond: String(r[iC] || "").trim(),
        wholesale: +String(r[iW] || "").replace(/[^0-9]/g, "") || 0,
        stock: +String(r[iQ] || "").replace(/[^0-9]/g, "") || 0,
        note: String(r[iB] || "").trim(), ship_text: txt.trim(), ship_days: d,
        /* 8.68 あれば使う。無い列は空のまま。 */
        maker_code: (iMc >= 0) ? String(r[iMc] || "").trim() : "",
        /* メーカー名は、列があればそれ、無ければ商品名の末尾の【 】（8.74）。 */
        maker: ((iMk >= 0) ? String(r[iMk] || "").trim() : "")
               || makerOf(r[iN]) });
      if (iMk < 0 && out[out.length - 1].maker) {
        mkN++;
        var mk0 = out[out.length - 1].maker;
        if (mkSeen[mk0] === undefined && mkEx.length < 5) { mkSeen[mk0] = 1; mkEx.push(mk0); }
      }
    }
    var unread = 0;
    Object.keys(bad).forEach(function (x) { unread += bad[x]; });
    /* 8.68 どの列を使い、どの列を使っていないかを返す。
       MW がファイルの列を増やしたとき（メーカーコードなど）に、
       取り込みの結果でその名前が見えるようにする。 */
    var used = {};
    [iJ, iS, iK, iN, iL, iR, iC, iW, iQ, iB, iD, iMc, iMk].forEach(function (i) {
      if (i >= 0) used[i] = 1; });
    var extra = head.filter(function (x, i) { return !used[i] && String(x || "").trim(); });
    return { rows: out, ng: ng, dup: dup, bad: bad, unread: unread, empty: empty,
             lines: raw.length, data: raw.length - 1, cols: cols,
             few: few, many: many, blank: blank,
             head: head, extra: extra,
             has_maker_code: iMc >= 0, has_maker: iMk >= 0,
             maker_code_col: (iMc >= 0) ? head[iMc] : "",
             maker_col: (iMk >= 0) ? head[iMk] : "",
             maker_from_name: mkN, maker_examples: mkEx };
  }

  /* ---- Shift_JIS のバイト列を文字にする（【P】）----
     MW の stocks.csv は Shift_JIS。
     workerd（Cloudflare Workers）でも `new TextDecoder('shift_jis')` が使える
     ことを実機で確かめてある（'shift_jis' / 'shift-jis' / 'sjis' /
     'windows-31j' / 'ms932' は通る。**'cp932' は通らない**）。
     万一その名前が使えない版に当たったら、UTF-8 として読んだうえで
     「化けている」ことを呼ぶ側に返す（取り込まずに知らせる）。 */
  var SJIS_LABELS = ["shift_jis", "shift-jis", "sjis", "windows-31j", "ms932"];
  function sjisOk() {
    for (var i = 0; i < SJIS_LABELS.length; i++) {
      try {
        var d = new TextDecoder(SJIS_LABELS[i]);
        if (d && String(d.encoding || "").toLowerCase() === "shift_jis")
          return SJIS_LABELS[i];
      } catch (e) { /* 次の名前を試す */ }
    }
    return "";
  }
  /* 文字化けの目安。Shift_JIS を UTF-8 として読むと U+FFFD（�）が大量に出る。 */
  function garbled(text) {
    var t = String(text || "");
    if (!t) return false;
    var n = (t.match(/�/g) || []).length;
    return n > 0 && n / t.length > 0.01;
  }
  function decode(buf) {
    var label = sjisOk();
    if (label) {
      var t = new TextDecoder(label).decode(buf);
      return { text: t, enc: label, garbled: garbled(t) };
    }
    var u = new TextDecoder("utf-8").decode(buf);
    return { text: u, enc: "utf-8", garbled: garbled(u), no_sjis: true };
  }

  var API = {
    norm: norm, shipDays: shipDays, shipKind: shipKind,
    isShipDate: isShipDate, shipDateOf: shipDateOf, shipDateDays: shipDateDays, jstToday: jstToday,
    splitLine: splitLine, lines: lines, parse: parse,
    makerOf: makerOf, nameNoMaker: nameNoMaker,
    SJIS_LABELS: SJIS_LABELS, sjisOk: sjisOk, garbled: garbled, decode: decode
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof globalThis !== "undefined") globalThis.PJ_MWCSV = API;
})();
