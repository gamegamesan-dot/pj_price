/* 無料の人に見せる商品（10点）の選び方 — 8.132（カジの依頼・2026-11-30）
   画面（index.html）と pj-sync（Worker）と試験が、この1ファイルを読む。

   「見るのは無料・買うのは有料」の無料の段。Discord に入った人なら誰でも見られる無料のチャンネルに、
   会員用の商品から**毎日10点**だけ見せる（買えない）。
     ① 候補 … いま会員に配っている商品（残りがあり・MW に在庫がある）で、1点の利益が分かるもの
        8.134（カジの依頼）**残りが◯点以上**の品だけ（⚙ subFreeLeftMin・既定2）。残り1の品は、見に来たころには売り切れていることが多いため
     ② 利益で並べ、**上位◯%を外す**（いちばん利益の大きい品は見せない・⚙ subFreeTopPct・既定20%）
     ③ **下位◯%も外す**（利益の薄すぎる品は見せない・⚙ subFreeLowPct・既定20%）
     ④ 前の日までに出した品は**◯日出さない**（⚙ subFreeGapDays・既定2日）
     ⑤ 残りから、その日の日付で混ぜて**◯点**選ぶ（⚙ subFreeN・既定10）。同じ日なら何度選んでも同じ
     ⑥ 足りない日は、ある分だけ（④を破って埋めることはしない）
   外す数：上位は 割合×件数 の切り上げ（候補が2件以上なら最低1件）、下位は 切り捨て。 */
(function (root) {
  "use strict";
  function s(v) { return (v === null || v === undefined) ? "" : String(v); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  var DEF = { n: 10, topPct: 20, lowPct: 20, gapDays: 2, leftMin: 2 };
  function intIn(v, d, lo, hi) {
    if (v === undefined || v === null || s(v).trim() === "") return d;
    var n = Math.round(Number(v));
    return (isFinite(n) && n >= lo && n <= hi) ? n : d;
  }
  /* ⚙ から読む。 */
  function optOf(st) {
    var o = st || {};
    return { n: intIn(o.subFreeN, DEF.n, 1, 20), topPct: intIn(o.subFreeTopPct, DEF.topPct, 0, 90),
             lowPct: intIn(o.subFreeLowPct, DEF.lowPct, 0, 90), gapDays: intIn(o.subFreeGapDays, DEF.gapDays, 0, 30),
             leftMin: intIn(o.subFreeLeftMin, DEF.leftMin, 1, 99) };
  }
  /* 日付の文字（YYYY-MM-DD）から決まる乱数（同じ日なら同じ並び）。 */
  function seedOf(day) {
    var h = 2166136261, t = s(day);
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function rand(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function dayAdd(day, n) {
    var t = Date.parse(s(day) + "T00:00:00Z");
    if (!isFinite(t)) return "";
    return new Date(t + n * 86400000).toISOString().slice(0, 10);
  }
  /* 選ぶ。
     rows … [{ key, profit }]（profit が数でない行は候補にしない）
     opt  … { n, topPct, lowPct, gapDays }
     day  … その日（YYYY-MM-DD・日本時間）
     hist … { 'YYYY-MM-DD': [key…] }（前の日までに出した品）
     返り：{ picked:[key…], total, top, low, band, recent, from, to } */
  function pick(rows, opt, day, hist) {
    var o = opt || DEF, h = hist || {};
    var list = (rows || []).filter(function (r) { return r && s(r.key) && typeof r.profit === "number" && isFinite(r.profit); })
      .slice().sort(function (a, b) { return (b.profit - a.profit) || (s(a.key) < s(b.key) ? -1 : 1); });
    var total = list.length;
    var top = total >= 2 ? Math.max(1, Math.ceil(total * num(o.topPct) / 100)) : 0;
    if (!(num(o.topPct) > 0)) top = 0;
    var low = Math.floor(total * num(o.lowPct) / 100);
    if (top + low >= total) low = Math.max(0, total - top - 1);
    var band = list.slice(top, total - low);
    /* 前の日までに出した品（今日は数えない）。 */
    var recent = {};
    for (var d = 1; d <= num(o.gapDays); d++) {
      var k = dayAdd(day, -d), a = h[k] || [];
      for (var i = 0; i < a.length; i++) recent[s(a[i])] = 1;
    }
    var cand = band.filter(function (r) { return !recent[s(r.key)]; });
    var rnd = rand(seedOf(day));
    var arr = cand.slice().sort(function (a, b) { return s(a.key) < s(b.key) ? -1 : 1; });
    for (var j = arr.length - 1; j > 0; j--) {
      var x = Math.floor(rnd() * (j + 1)), t = arr[j]; arr[j] = arr[x]; arr[x] = t;
    }
    var want = Math.max(0, num(o.n));
    var picked = arr.slice(0, want);
    /* 8.170（カジの依頼）前の日までに出した品は**候補が足りるかぎり**避ける。
       足りないとき（真ん中の品が少ない）は、前に出した品で埋める（出した日が古い品から・同じ日の中は日付で決まる並び）。
       v421 までは埋めなかったので、候補が少ない日は10点に届かなかった。 */
    var refill = 0;
    if (picked.length < want) {
      var lastDay = {};
      for (var d2 = 1; d2 <= num(o.gapDays); d2++) {
        var k2 = dayAdd(day, -d2), a2 = h[k2] || [];
        for (var i2 = 0; i2 < a2.length; i2++) if (!lastDay[s(a2[i2])]) lastDay[s(a2[i2])] = k2;   // いちばん最近に出した日
      }
      var order = {};
      var seq = band.filter(function (r) { return recent[s(r.key)]; })
        .slice().sort(function (x1, y1) { return s(x1.key) < s(y1.key) ? -1 : 1; });
      for (var j2 = seq.length - 1; j2 > 0; j2--) {
        var x2 = Math.floor(rnd() * (j2 + 1)), t2 = seq[j2]; seq[j2] = seq[x2]; seq[x2] = t2;
      }
      for (var q2 = 0; q2 < seq.length; q2++) order[s(seq[q2].key)] = q2;
      seq.sort(function (x1, y1) {
        var dx = s(lastDay[s(x1.key)]), dy = s(lastDay[s(y1.key)]);
        if (dx !== dy) return dx < dy ? -1 : 1;                 // 出した日が古い品が先
        return order[s(x1.key)] - order[s(y1.key)];
      });
      var add = seq.slice(0, want - picked.length);
      refill = add.length;
      picked = picked.concat(add);
    }
    return { picked: picked.map(function (r) { return s(r.key); }), total: total, top: top, low: low,
             refill: refill,
             band: band.length, recent: band.length - cand.length,
             from: band.length ? band[band.length - 1].profit : null, to: band.length ? band[0].profit : null };
  }
  /* 毎朝の配信の30分前（日本時間の分・0〜1439）。base … 毎朝の配信の時（0〜23）。 */
  function atMin(baseHour, before) {
    var m = Math.round(num(baseHour)) * 60 - (before === undefined ? 30 : num(before));
    return ((m % 1440) + 1440) % 1440;
  }
  function hm(min) { var m = Math.round(num(min)); return Math.floor(m / 60) + ":" + (m % 60 < 10 ? "0" : "") + (m % 60); }

  var API = { DEF: DEF, optOf: optOf, pick: pick, seedOf: seedOf, dayAdd: dayAdd, atMin: atMin, hm: hm };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_SUBFREE = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
