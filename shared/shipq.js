/* eBay の「発送待ち」の決まり — 8.123（カジの依頼・2026-11-29）
   画面（index.html）と pj-sync（Worker）と試験が、この1ファイルを読む。

   流れ：pj の「発送待ち」に売れた注文が並ぶ → カジが重さだけ入れる → Claude（Chrome）が
   注文ごとにラベルを作る → eBay に追跡番号を入れる → pj に結果を書き戻す。
   pj が持つのは「一覧」と「読む口・書く口」まで。**買い手の氏名・住所・電話・メールは持たない。**

   ここに置くもの
     KINDS_DEF      … 内容品の表の初期値（⚙ shipKinds の行は、これに重ねる。8.127）
     kindsOf(text)  … 内容品の表（1行＝ 種類|内容品名|HSコード|原産国|電池|規制の質問の答え）
     kindKey(sku, cat) … その品の種類の鍵（SKU が「カートリッジのみ」なら cart、ほかは eBay のカテゴリ番号）
     wayOf(country, cfg) … 送り方（アメリカ＝Zonos／それ以外＝国際郵便マイページ。⚙で変えられる）
     judge(row, cfg) … 状態（重さ待ち／ラベル待ち／作成中／作成済み／要確認）と理由・印
     fileOf(orderId) … ラベルの PDF の名前（label-<注文番号>.pdf。氏名は入れない）

   種類の鍵
     ・`cart`      … SKU の末尾が -C（カートリッジのみ）。カテゴリはゲームソフトと同じなので SKU で分ける
     ・`<数字>`    … eBay のカテゴリ番号（例 139973＝Video Games）
   内容品の表に無い種類は「要確認（内容品の表が未登録）」。電池ありの種類も自動では進めない。
   **HS コードは空でもよい**（推測で入れない）。アメリカあてで空のときは印（hs_missing）を出すだけ。 */
(function (root) {
  "use strict";
  function s(v) { return (v === null || v === undefined) ? "" : String(v); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /* 初期値（カジの指示）。ゲームソフトとカートリッジの HS コード・原産国は空（推測で入れない）。 */
  var KINDS_DEF = [
    "139973|Video game software (No battery)|||0|",
    "cart|videogame cartridge (No battery)|||0|",
    "261055|Plastic toy figure (No glue, No battery)|9503.00.0090|China|0|",
    "261068|Plastic toy figure (No glue, No battery)|9503.00.0090|China|0|"
  ].join("\n");
  var STATES = { wait: "重さ待ち", ready: "ラベル待ち", working: "作成中", done: "作成済み", hold: "要確認" };
  var WAYS = { zonos: "Zonos（国際エアパケット・関税の前払い）",
               jppost: "国際郵便マイページ（国際エアパケット＋特定記録）" };
  var EMS_G = 2000, EMS_CM = 90;
  /* 8.123 追加：送り方（エアパケット／EMS）は、買い手が選んだ配送で分ける。
       ・配送の種類（eBay の配送サービス名）に ⚙ の言葉が入っていれば、それで決める
           エコノミー（既定の言葉 Economy）→ エアパケット
           スタンダード（既定の言葉 Standard）→ EMS
       ・サービス名で決まらないときだけ、買い手が払った送料の額で見る（アメリカだけ・⚙ の境目・既定 $35 以上＝EMS）
       ・どちらにも当たらなければ「要確認（送り方が決まらない）」 */
  var METHODS = { airpacket: "エアパケット", ems: "EMS" };
  var SVC_ECO = "Economy", SVC_STD = "Standard", EMS_USD = 35;
  function words(v, def) {
    var a = s(v).split(/[,\u3001\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
    return a.length ? a : [def.toLowerCase()];
  }
  function hitWord(name, list) {
    var n = s(name).toLowerCase();
    for (var i = 0; i < list.length; i++) if (n.indexOf(list[i]) >= 0) return list[i];
    return "";
  }
  /* 返り：{ method: 'airpacket'|'ems'|'', why } */
  function methodOf(row, cfg) {
    var r = row || {}, c = cfg || cfgOf({});
    var svc = s(r.service).trim();
    var e = hitWord(svc, c.svcEco), t = hitWord(svc, c.svcStd);
    if (e && !t) return { method: "airpacket", why: "配送の種類 " + svc + "（エコノミー）" };
    if (t && !e) return { method: "ems", why: "配送の種類 " + svc + "（スタンダード）" };
    var paid = num(r.ship_paid);
    if (s(r.country).toUpperCase() === "US" && c.emsUsd > 0 && paid > 0) {
      return (paid >= c.emsUsd)
        ? { method: "ems", why: "送料 $" + paid.toFixed(2) + "（$" + c.emsUsd + " 以上）" }
        : { method: "airpacket", why: "送料 $" + paid.toFixed(2) + "（$" + c.emsUsd + " 未満）" };
    }
    return { method: "", why: "配送の種類 " + (svc || "（なし）") + "・送料 $" + paid.toFixed(2) };
  }
  function wayJa(way, method) {
    if (way === "zonos") return method === "ems" ? "Zonos（EMS・関税の前払い）" : "Zonos（国際エアパケット・関税の前払い）";
    if (way === "jppost") return method === "ems" ? "国際郵便マイページ（EMS）" : "国際郵便マイページ（国際エアパケット＋特定記録）";
    return "";
  }

  /* 内容品の表。返り：{ 鍵: { key, name, hs, origin, battery, answer } }
     **初期値に、⚙に書いた行を重ねる**（8.127・カジの報告）。
     前は「⚙に1行でも書くと、初期値をぜんぶ捨てて⚙の行だけ」にしていたので、ポーチの行を足したら
     ゲームソフト・カートリッジ・フィギュアの行が消えて「内容品の表が未登録」になっていた。
       ・同じ種類の行は⚙が勝つ（初期値を書き換えられる）
       ・⚙に書いていない初期値の種類は残る
       ・内容品名を空にした行（例 `261068|`）は、その種類を「未登録」に戻す（初期値を止めたいとき） */
  function kindsOf(text) {
    var out = {};
    var read = function (t) {
      var lines = s(t).split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var a = lines[i].split("|");
        var k = s(a[0]).trim().toLowerCase();
        if (!k || k.charAt(0) === "#") continue;
        if (!/^(cart|\d{2,12})$/.test(k)) continue;
        var name = s(a[1]).trim().slice(0, 120);
        if (!name) { delete out[k]; continue; }
        out[k] = { key: k, name: name, hs: s(a[2]).trim().slice(0, 20),
                   origin: s(a[3]).trim().slice(0, 40),
                   battery: /^(1|y|yes|あり|有)$/i.test(s(a[4]).trim()),
                   answer: s(a[5]).trim().slice(0, 200) };
      }
    };
    read(KINDS_DEF);
    read(text);
    return out;
  }
  function isCartSku(sku) { return /-C$/i.test(s(sku).trim()); }
  function kindKey(sku, cat) {
    if (isCartSku(sku)) return "cart";
    var c = s(cat).replace(/\D/g, "");
    return c || "";
  }
  /* ⚙（settings）から、発送の決まりを読む。 */
  function cfgOf(st) {
    var o = st || {};
    var way = function (v, def) { v = s(v).trim(); return WAYS[v] ? v : def; };
    var n = function (v, def, lo, hi) { var x = Math.round(num(v)); return (x >= lo && x <= hi) ? x : def; };
    return { kinds: kindsOf(o.shipKinds), wayUs: way(o.shipWayUs, "zonos"), wayOther: way(o.shipWayOther, "jppost"),
             emsG: n(o.shipEmsG, EMS_G, 100, 30000), emsCm: n(o.shipEmsCm, EMS_CM, 30, 300),
             svcEco: words(o.shipSvcEco, SVC_ECO), svcStd: words(o.shipSvcStd, SVC_STD),
             emsUsd: (s(o.shipEmsUsd).trim() === "") ? EMS_USD : Math.max(0, num(o.shipEmsUsd)),
             fx: num(o.fx) > 0 ? num(o.fx) : 0 };
  }
  function wayOf(country, cfg) {
    var c = s(country).trim().toUpperCase();
    if (!c) return "";
    return c === "US" ? (cfg || {}).wayUs || "zonos" : (cfg || {}).wayOther || "jppost";
  }
  function fileOf(orderId) {
    return "label-" + s(orderId).replace(/[^0-9A-Za-z\-]/g, "") + ".pdf";
  }
  /* 状態を決める。
       row … { state（控え：''／working／done／hold）, why, weight_g, country,
               lines:[{ sku, cat, qty, usd, dims_cm（3辺の合計・分かれば） }] }
     返り：{ state, state_ja, why, way, way_ja, hs_missing, origin_missing, items:[{…内容品}], usd } */
  function judge(row, cfg) {
    var r = row || {}, c = cfg || cfgOf({});
    var out = { state: "", state_ja: "", why: "", way: wayOf(r.country, c), hs_missing: false,
                origin_missing: false, items: [], usd: 0 };
    /* エアパケットか EMS か（買い手が選んだ配送で決める）。 */
    var md = methodOf(r, c);
    out.method = md.method; out.method_ja = METHODS[md.method] || ""; out.method_why = md.why;
    out.way_ja = wayJa(out.way, out.method);
    var auto = [];
    if (!md.method) auto.push("送り方が決まらない（" + md.why + "）");
    var lines = r.lines || [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i] || {};
      var key = kindKey(l.sku, l.cat);
      var k = c.kinds[key] || null;
      out.usd += num(l.usd);
      out.items.push({ kind: key, content: k ? k.name : "", hs: k ? k.hs : "", origin: k ? k.origin : "",
                       battery: !!(k && k.battery), answer: k ? k.answer : "" });
      if (!key) { if (auto.indexOf("種類（eBay のカテゴリ）がまだ分かりません") < 0) auto.push("種類（eBay のカテゴリ）がまだ分かりません"); continue; }
      if (!k || !k.name) { if (auto.indexOf("内容品の表が未登録") < 0) auto.push("内容品の表が未登録"); continue; }
      if (k.battery) { if (auto.indexOf("電池あり（自動では進めません）") < 0) auto.push("電池あり（自動では進めません）"); }
      if (!k.hs && out.way === "zonos") out.hs_missing = true;
      if (!k.origin) out.origin_missing = true;
      /* エアパケットで送る注文だけ（EMS の注文は大きくてもそのまま進める）。 */
      if (md.method !== "ems" && num(l.dims_cm) > c.emsCm && auto.indexOf("EMS（3辺の合計が大きい）") < 0) auto.push("EMS（3辺の合計が大きい）");
    }
    out.usd = Math.round(out.usd * 100) / 100;
    if (md.method !== "ems" && num(r.weight_g) > c.emsG) auto.push("EMS（重さが " + c.emsG + "g を超える）");
    if (!s(r.country).trim()) auto.push("送り先の国が読めません");
    /* 呼ぶ側が見つけた理由（取り消しの依頼が出ている など）。 */
    for (var h = 0; h < (r.holds || []).length; h++) if (s(r.holds[h])) auto.push(s(r.holds[h]));
    var st = s(r.state);
    if (st === "done") out.state = "done";
    else if (st === "hold") { out.state = "hold"; out.why = s(r.why) || "要確認"; }
    else if (auto.length) { out.state = "hold"; out.why = auto.join("／"); }
    else if (st === "working") out.state = "working";
    else out.state = (num(r.weight_g) > 0) ? "ready" : "wait";
    out.state_ja = STATES[out.state] || "";
    out.auto_hold = (out.state === "hold" && st !== "hold");
    return out;
  }

  var API = { KINDS_DEF: KINDS_DEF, STATES: STATES, WAYS: WAYS, EMS_G: EMS_G, EMS_CM: EMS_CM,
              kindsOf: kindsOf, kindKey: kindKey, isCartSku: isCartSku, cfgOf: cfgOf, wayOf: wayOf,
              fileOf: fileOf, judge: judge, METHODS: METHODS, methodOf: methodOf, wayJa: wayJa,
              SVC_ECO: SVC_ECO, SVC_STD: SVC_STD, EMS_USD: EMS_USD };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_SHIPQ = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
