/* 8.192（カジの報告）MW 無在庫（W-）の数量0の出品を、本番の D1 から**読むだけ**で区分する（d1-diag.mjs --mw-zero）。

   起きたこと：12/7 3:17 の日次で「数量を0にした（MWで欠品・赤字）… 8件」→ 4:09 から毎時「MWに在庫が戻った → 数量1に戻す」が
   出続け、eBay は1日数量0のまま。Seller Hub では数量0（Restock の候補）の W- が200件近い。
   ・判定は Worker と同じ式（worker.js の mwDropPlan・pricingS・shared/pricing.js）をそのまま使う
   ・区分：MW で品切れ／本当に赤字（MW でも Amazon でも相場の115%以内で利益が出ない）／いまは戻してよい（判定の揺れ・日次待ち）／理由が分からない
   ・0になった日時と処理：記録（mw_drop_log）→ 売れた（orders）→ MW の欠品（mw_move）の順に、分かるものだけ（推定は「推定」と書く）
   **公開の Actions のログには件数と JAN の下4桁・理由の種類だけ**（商品名・卸値・仕入れ値・金額は出さない）。
   JAN を全部並べた一覧と金額は、社内用の Discord に送る（8.105 と同じ）。eBay・D1 には何も書かない。 */

export const DAY_MS = 86400000;
export const OVER = 1.15;

/* 読む SQL（どれも SELECT だけ）。 */
const WJ = "(SELECT substr(ebay_sku,3) FROM items WHERE ebay_sku LIKE 'W-%' AND COALESCE(ebay_item_id,'')<>'')";
export const Q_ZERO = {
  items: "SELECT i.asin AS asin, i.cond AS cond, i.title AS title, i.ebay_item_id AS ebay_item_id, i.ebay_sku AS ebay_sku, "
    + "i.ebay_qty AS ebay_qty, i.ebay_price AS ebay_price, i.weight_g AS weight_g, i.ebay_ship_profile AS prof, "
    + "i.ebay_seen_at AS seen_at, i.ebay_start AS start_at, "
    + "(SELECT s.prefix FROM skus s WHERE s.asin=i.asin AND s.cond=i.cond LIMIT 1) AS prefix "
    + "FROM items i WHERE COALESCE(i.ebay_item_id,'')<>'' AND i.ebay_sku LIKE 'W-%'",
  mw: "SELECT jan, sha, name, wholesale, stock, ship_days, gone_at, list_price, pick FROM mw_stock "
    + "WHERE jan IN " + WJ,
  market: "SELECT jan, low, low_any, n, checked_at FROM mw_market WHERE jan IN " + WJ,
  amz: "SELECT jan, asin, low AS amz_low, price_at AS amz_at, size_g AS amz_g, name AS amz_name, price AS amz_price, "
    + "(SELECT ms.asin FROM mw_same ms WHERE ms.jan = mw_amz.jan) AS same_asin FROM mw_amz WHERE jan IN " + WJ,
  amzNoSame: "SELECT jan, asin, low AS amz_low, price_at AS amz_at, size_g AS amz_g, name AS amz_name, price AS amz_price "
    + "FROM mw_amz WHERE jan IN " + WJ,
  orders: "SELECT sku, MAX(ordered_at) AS last_at, COUNT(*) AS n, SUM(qty) AS q FROM orders "
    + "WHERE channel='ebay' AND sku LIKE 'W-%' GROUP BY sku",
  moves: "SELECT jan, kind, MAX(at) AS at FROM mw_move WHERE jan IN " + WJ + " GROUP BY jan, kind",
  hold: "SELECT item_id FROM auto_hold",
  settings: "SELECT v FROM sync_state WHERE k = 'ui.settings'",
  log: "SELECT jan, at, act, why_kind, src, ok FROM mw_drop_log l WHERE id = (SELECT MAX(id) FROM mw_drop_log m WHERE m.jan=l.jan)",
  runs: "SELECT kind, started_at, errors, note FROM sync_runs WHERE kind IN ('mw-drop','mw-amz','mw-auto','mw-csv') "
    + "ORDER BY id DESC LIMIT 120",
  imports: "SELECT at FROM mw_runs ORDER BY id DESC LIMIT 3",
};

/* 8.195 区分は今までどおり「相場の115%で止める」決まりで出す（⚙「相場を見ずに出す」の入・切に関係なく同じ区分）。
   入のときに戻る品は別に数える（gate_only：115%を超えることだけが理由で0のまま）。 */
const GATE = { noGate: false }, NOGATE = { noGate: true };
/* 区分の名前。 */
export const ZERO_CLASS = {
  gone: "MW で本当に品切れ（CSV に無い・取り扱い終了・在庫0）",
  loss: "本当に赤字（MW でも Amazon でも、相場の115%以内で利益が出ない）",
  back: "いまは戻してよいのに0のまま",
  unknown: "理由が分からない",
};

function num(v) { const n = Number(v); return isFinite(n) ? n : 0; }
function ms(v) { const t = Date.parse(String(v || "")); return isFinite(t) ? t : 0; }
export function jan4(j) { return "…" + String(j || "").slice(-4); }

/* 品ごとの判定（W：worker.js の __test、S：pricingS の結果、st：⚙）。
   d … { r（items の行）, mw, mk, amz, ord, mv（{ gone, back, … } の時刻）, log, held, now } */
export function zeroOne(W, S, st, d) {
  const r = Object.assign({}, d.r, { ebay_qty: 0 });
  const nowMs = d.now || Date.now();
  const out = { jan: d.jan, cls: "unknown", sub: "", why: "", since: "", by: "", guess: false,
    amz_age_h: null, src_now: "", act24: "", actLast: "", why24: "", whyLast: "", price: num(r.ebay_price),
    floor24: 0, floorLast: 0, cap: 0, floorMW: 0, targetMW: 0, actMW1: "", floorA: 0, actA1: "",
    amz_at: String((d.amz && d.amz.amz_at) || ""), mk_at: String((d.mk && d.mk.checked_at) || "") };
  /* ① MW で品切れ。 */
  const mw = d.mw;
  if (!mw) { out.cls = "gone"; out.why = "MW の CSV に無い（仕入れ候補の行が無い）"; }
  else if (mw.gone_at) { out.cls = "gone"; out.why = "MW で取り扱い終了（" + String(mw.gone_at).slice(0, 10) + "）"; }
  else if (!(num(mw.stock) > 0)) { out.cls = "gone"; out.why = "MW の在庫0"; }
  if (out.cls !== "gone") {
    /* ② いまの決まり（Amazon は24時間以内だけ）と、最後に取れた Amazon の値段で判定し直す。 */
    const p24 = W.mwDropPlan(S, r, mw, d.mk, OVER, d.amz, st, null, GATE);
    out.act24 = p24.act || ""; out.why24 = p24.why || ""; out.floor24 = num(p24.pf); out.cap = num(p24.cap);
    out.src_now = p24.cost_src || ""; out.amz_age_h = (p24.amz_age_h === undefined) ? null : p24.amz_age_h;
    let pL = p24;
    if (d.amz && num(d.amz.amz_low) > 0 && d.amz.amz_at)
      pL = W.mwDropPlan(S, r, mw, d.mk, OVER, Object.assign({}, d.amz, { amz_at: new Date(nowMs).toISOString() }), st, null, GATE);
    out.actLast = pL.act || ""; out.whyLast = pL.why || ""; out.floorLast = num(pL.pf);
    /* 出品中（数量1）だったとして、MW だけの仕入れ値（Amazon の値段が古いとき）と、Amazon の値段（新しいとき）で何をするか。 */
    const r1 = Object.assign({}, d.r, { ebay_qty: 1 });
    const pM1 = W.mwDropPlan(S, r1, mw, d.mk, OVER, null, st, null, GATE);
    out.actMW1 = pM1.act || ""; out.floorMW = num(pM1.pf); out.targetMW = num(pM1.pr);
    if (d.amz && num(d.amz.amz_low) > 0 && d.amz.amz_at) {
      const pA1 = W.mwDropPlan(S, r1, mw, d.mk, OVER, Object.assign({}, d.amz, { amz_at: new Date(nowMs).toISOString() }), st, null, GATE);
      out.actA1 = pA1.act || ""; out.floorA = num(pA1.pf);
    }
    const okBack = (a) => a === "relist" || a === "restock";
    /* 8.195 相場の上限を使わなければ（⚙「相場を見ずに出す」入）戻る品。Amazon の値段は24時間以内の決まりのまま。 */
    const pN = W.mwDropPlan(S, r, mw, d.mk, OVER, d.amz, st, null, NOGATE);
    out.actNoGate = pN.act || ""; out.toNoGate = num(pN.to);
    out.gate_only = !okBack(out.act24) && okBack(out.actNoGate) && /%を超える/.test(out.why24);
    if (d.held) { out.cls = "unknown"; out.why = "手で直した出品（自動で触らない・auto_hold）"; }
    else if (okBack(out.act24)) { out.cls = "back"; out.sub = "daily"; out.why = "日次待ち（毎時は確認だけ）：" + out.why24; }
    else if (okBack(out.actLast)) {
      out.cls = "back"; out.sub = "stale";
      out.why = "判定の揺れ：Amazon の値段が古い（" + (out.amz_age_h === null ? "?" : out.amz_age_h) + "時間前）ので MW 基準で赤字に見える。"
        + "最後に取れた Amazon の値段なら戻せる";
    }
    else if (/戻せません/.test(out.why24) && /戻せません/.test(out.whyLast)) { out.cls = "loss"; out.why = out.whyLast; }
    else if (!(num(p24.cost) > 0)) { out.cls = "unknown"; out.why = "仕入れ値が分からない（卸値なし・Amazon の値段なし）"; }
    else { out.cls = "unknown"; out.why = p24.why || "判定が出ない（相場・関税の決まりなど）"; }
  }
  /* ③ 0になった日時と処理（分かるものだけ）。 */
  const cand = [];
  if (d.log && d.log.act && String(d.log.act) !== "relist" && String(d.log.act) !== "restock" && String(d.log.act) !== "up")
    cand.push({ at: d.log.at, by: "記録：" + ({ daily: "日次の見直し", hourly: "毎時の見直し", import: "在庫CSV の取り込み", screen: "画面のボタン", order: "eBay で売れた" }[d.log.src] || d.log.src) + "（" + (d.log.why_kind || d.log.act) + "）", guess: false });
  if (d.ord && d.ord.last_at) cand.push({ at: d.ord.last_at, by: "eBay で売れた（注文 " + num(d.ord.n) + "件・最後の注文）", guess: true });
  if (d.mv && d.mv.gone) cand.push({ at: d.mv.gone, by: "MW で欠品（在庫CSV の取り込み）→ 取り込みか日次で数量0", guess: true });
  cand.sort((a, b) => ms(b.at) - ms(a.at));
  if (cand.length) { out.since = String(cand[0].at || ""); out.by = cand[0].by; out.guess = cand[0].guess; }
  else { out.by = "記録なし（日次の見直し（赤字）で0にした可能性・売れた記録も MW の欠品の記録も無い）"; }
  out.days = out.since ? Math.floor((nowMs - ms(out.since)) / DAY_MS) : null;
  return out;
}

/* 全体。rows … items の W- の行（数量を問わず）。maps … { mw, mk, amz, ord, mv, log, held }（JAN・ItemID で引く）。 */
export function zeroAll(W, S, st, rows, maps, nowMs) {
  const list = [];
  let live = 0;
  let risk = 0, liveUp = 0;
  for (const r of rows) {
    const jan = W.mwJanOfSku(r.ebay_sku);
    if (!jan) continue;
    if (num(r.ebay_qty) > 0) {
      live++;
      /* 出品中の品：MW だけの仕入れ値（＝Amazon の値段が古いとき）なら数量0、Amazon の値段なら何もしない品（揺れる候補）。 */
      const mw = maps.mw[jan], az = maps.amz[jan];
      if (mw && !mw.gone_at && num(mw.stock) > 0 && az && num(az.amz_low) > 0 && az.amz_at && !maps.held[String(r.ebay_item_id)]) {
        const pM = W.mwDropPlan(S, r, mw, maps.mk[jan] || null, OVER, null, st, null, GATE);
        const pA = W.mwDropPlan(S, r, mw, maps.mk[jan] || null, OVER, Object.assign({}, az, { amz_at: new Date(nowMs).toISOString() }), st, null, GATE);
        if (pM.act === "zero" && pA.act !== "zero") risk++;
      }
      /* 8.195 出品中で、115%の決まりなら「数量0（赤字）」、相場の上限を使わなければ「値上げ」になる品。 */
      if (mw && !mw.gone_at && num(mw.stock) > 0 && !maps.held[String(r.ebay_item_id)]) {
        const pG = W.mwDropPlan(S, r, mw, maps.mk[jan] || null, OVER, az || null, st, null, GATE);
        const pN = W.mwDropPlan(S, r, mw, maps.mk[jan] || null, OVER, az || null, st, null, NOGATE);
        if (pG.act === "zero" && pN.act === "up") liveUp++;
      }
      continue;
    }
    list.push(zeroOne(W, S, st, { jan, r, mw: maps.mw[jan] || null, mk: maps.mk[jan] || null, amz: maps.amz[jan] || null,
      ord: maps.ord["W-" + jan] || null, mv: maps.mv[jan] || null, log: maps.log[jan] || null,
      held: !!maps.held[String(r.ebay_item_id)], now: nowMs, title: r.title }));
    list[list.length - 1].title = String(r.title || "").slice(0, 50);
    list[list.length - 1].item_id = String(r.ebay_item_id || "");
  }
  const by = (c) => list.filter((x) => x.cls === c);
  const sum = { all: rows.length, live, zero: list.length, risk, live_up: liveUp,
    gate_only: list.filter((x) => x.gate_only).length,
    gate_only_restock: list.filter((x) => x.gate_only && x.actNoGate === "restock").length,
    stale_loss0: list.filter((x) => x.actMW1 === "zero" && x.floorA > 0 && x.actA1 !== "zero").length,
    gone: by("gone").length, loss: by("loss").length, back: by("back").length, unknown: by("unknown").length,
    back_stale: list.filter((x) => x.cls === "back" && x.sub === "stale").length,
    back_daily: list.filter((x) => x.cls === "back" && x.sub === "daily").length,
    old14: list.filter((x) => x.days !== null && x.days >= 14).length,
    since_unknown: list.filter((x) => x.days === null).length,
    by_sold: list.filter((x) => /売れた/.test(x.by)).length,
    by_gone: list.filter((x) => /MW で欠品/.test(x.by)).length,
    by_log: list.filter((x) => /^記録：/.test(x.by)).length,
    by_none: list.filter((x) => /^記録なし/.test(x.by)).length,
    age: { fresh: 0, d2: 0, old: 0, none: 0 } };
  for (const x of list) {
    if (x.amz_age_h === null || x.amz_age_h === undefined) sum.age.none++;
    else if (x.amz_age_h <= 24) sum.age.fresh++;
    else if (x.amz_age_h <= 48) sum.age.d2++;
    else sum.age.old++;
  }
  return { list, sum };
}

/* 公開のログに出す行（JAN は下4桁・金額は出さない）。 */
export function zeroLogLines(res, focus) {
  const s = res.sum, out = [];
  out.push("W- の出品 " + s.all + "件（数量1以上 " + s.live + "・数量0 " + s.zero + "）");
  out.push("区分：MW で品切れ " + s.gone + "／本当に赤字 " + s.loss + "／いまは戻してよい " + s.back
    + "（判定の揺れ " + s.back_stale + "・日次待ち " + s.back_daily + "）／理由が分からない " + s.unknown);
  out.push("0にした処理（分かるものだけ）：記録あり " + s.by_log + "／売れた（推定）" + s.by_sold + "／MW の欠品（推定）" + s.by_gone + "／記録なし " + s.by_none);
  out.push("数量0のまま14日以上 " + s.old14 + "件（いつからか分からない " + s.since_unknown + "件）");
  out.push("数量0の出品の Amazon の値段の古さ：24時間以内 " + s.age.fresh + "／24〜48時間 " + s.age.d2 + "／48時間超 " + s.age.old + "／無し " + s.age.none);
  out.push("Amazon の値段が古いと赤字に見える品（出品中なら MW だけの基準で数量0・Amazon の基準なら何もしない）：数量0の品のうち " + (s.stale_loss0 || 0)
    + "件／いま出品中の品のうち " + (s.risk || 0) + "件（日次が Amazon の値段の取り直し前に当たると数量0になる候補）");
  /* 8.195 ⚙「相場を見ずに出す」（既定オン）で変わる品。 */
  out.push("相場の115%超だけが理由で数量0の品（⚙「相場を見ずに出す」入なら次の日次で戻す）：" + (s.gate_only || 0) + "件（うち売値を直して戻す "
    + (s.gate_only_restock || 0) + "）／出品中で、115%の決まりなら数量0・入なら値上げになる品：" + (s.live_up || 0) + "件");
  { const g = res.list.filter((x) => x.gate_only);
    if (g.length) out.push("  " + g.slice(0, 80).map((x) => jan4(x.jan)).join(" ") + (g.length > 80 ? (" …ほか" + (g.length - 80)) : "")); }
  for (const c of ["gone", "loss", "back", "unknown"]) {
    const g = res.list.filter((x) => x.cls === c);
    if (!g.length) continue;
    out.push("— " + ZERO_CLASS[c] + "：" + g.length + "件");
    out.push("  " + g.slice(0, 60).map((x) => jan4(x.jan) + (x.sub === "stale" ? "(揺)" : (x.sub === "daily" ? "(待)" : ""))
      + (x.days !== null ? ("[" + x.days + "日]") : "")).join(" ") + (g.length > 60 ? (" …ほか" + (g.length - 60)) : ""));
  }
  for (const j of (focus || [])) {
    const x = res.list.filter((y) => y.jan === j)[0];
    if (!x) { out.push("JAN " + jan4(j) + "：数量0の W- の出品にありません（いまは数量1以上か、出品が無い）"); continue; }
    const rel = (a, b) => (a > 0 && b > 0) ? ((a >= b ? "+" : "") + Math.round((a / b - 1) * 100) + "%") : "?";
    const jst = (v) => { const t = ms(v); return t ? new Date(t + 9 * 3600000).toISOString().slice(5, 16).replace("T", " ") : "?"; };
    const actJa = (a) => ({ zero: "数量0", up: "値上げ", relist: "数量1に戻す", restock: "売値を直して戻す" }[a] || "何もしない");
    out.push("JAN " + jan4(j) + "：" + ZERO_CLASS[x.cls] + (x.sub ? ("（" + x.sub + "）") : "")
      + "／いまの基準 " + (x.src_now || "?") + "・Amazon の値段を取った時刻 " + jst(x.amz_at) + "（" + (x.amz_age_h === null ? "?" : (x.amz_age_h + "時間前")) + "）"
      + "・相場を取った時刻 " + jst(x.mk_at));
    out.push("  出品中だったとして：MW だけの基準（Amazon の値段が古いとき）→ " + actJa(x.actMW1) + "（売値は下限より " + rel(x.price, x.floorMW)
      + "・目標の売値は相場の上限より " + rel(x.targetMW, x.cap) + "）／Amazon の基準（新しいとき）→ " + actJa(x.actA1)
      + "（売値は下限より " + rel(x.price, x.floorA) + "）");
    out.push("  いま数量0として：24時間の決まり → " + actJa(x.act24) + "・最後の Amazon の値段 → " + actJa(x.actLast)
      + "／売値は相場の上限より " + rel(x.price, x.cap)
      + "／0になった：" + (x.since ? (jst(x.since) + (x.guess ? "（推定）" : "")) : "不明") + " " + x.by);
  }
  return out;
}

/* 社内用の Discord に送る文（JAN を全部・金額つき）。2000字を超えないように分ける。 */
export function zeroDiscordMsgs(res, maxLen) {
  const lim = maxLen || 1850;
  const s = res.sum;
  const blocks = [];
  blocks.push(["🔎 **MW 無在庫（W-）の数量0の出品の診断（読むだけ・eBay は変えていません）**"
    + "（前の一覧の「下限 MW基準」は、いまの決まりの下限でした。この一覧の下限が正しい分け方です）",
    "W- の出品 " + s.all + "件（数量1以上 " + s.live + "・数量0 " + s.zero + "）",
    "MW で品切れ " + s.gone + "／本当に赤字 " + s.loss + "／いまは戻してよい " + s.back + "（判定の揺れ " + s.back_stale + "・日次待ち " + s.back_daily + "）／理由が分からない " + s.unknown,
    "数量0のまま14日以上 " + s.old14 + "件（いつからか分からない " + s.since_unknown + "件）"]);
  const usd = (v) => (v > 0 ? ("$" + Number(v).toFixed(2)) : "—");
  for (const c of ["back", "loss", "gone", "unknown"]) {
    const g = res.list.filter((x) => x.cls === c);
    if (!g.length) continue;
    const b = ["", "**" + ZERO_CLASS[c] + "：" + g.length + "件**"];
    for (const x of g)
      b.push("・" + x.jan + " " + String(x.title || "").slice(0, 32) + "｜" + (x.since ? (String(x.since).slice(0, 16).replace("T", " ") + (x.guess ? "（推定）" : "")) : "いつからか不明")
        + "｜" + x.by.replace(/（.*$/, "") + "｜" + x.why.slice(0, 90)
        + ((c === "back" || c === "loss") ? ("｜売値 " + usd(x.price) + "・下限 MWだけ " + usd(x.floorMW) + "／Amazon " + usd(x.floorA)
          + "・MWだけの目標 " + usd(x.targetMW) + "・上限 " + usd(x.cap)) : ""));
    blocks.push(b);
  }
  const old = res.list.filter((x) => x.days !== null && x.days >= 14).sort((a, b) => b.days - a.days);
  if (old.length) {
    const b = ["", "**数量0のまま14日以上：" + old.length + "件**（日数は分かったものだけ・推定を含む）"];
    for (const x of old) b.push("・" + x.jan + " " + String(x.title || "").slice(0, 32) + "｜" + x.days + "日｜" + ZERO_CLASS[x.cls].replace(/（.*$/, ""));
    blocks.push(b);
  }
  /* 塊ごとに詰める（塊が長いときは行で割る）。 */
  const msgs = [];
  let cur = [];
  const len = (a) => a.join("\n").length;
  for (const b of blocks) {
    if (len(cur) + len(b) + 1 <= lim) { cur = cur.concat(b); continue; }
    if (cur.length) { msgs.push(cur.join("\n")); cur = []; }
    let part = [];
    for (const line of b) {
      if (len(part) + line.length + 1 > lim) { msgs.push(part.join("\n")); part = []; }
      part.push(line.slice(0, lim));
    }
    cur = part;
  }
  if (cur.length) msgs.push(cur.join("\n"));
  return msgs;
}

/* 行の配列を JAN（や SKU）で引ける形にする。 */
export function mapsOf(q, held) {
  const by = (rows, k) => { const o = {}; for (const r of (rows || [])) o[String(r[k])] = r; return o; };
  /* mw_stock は仕入れ元ごとに行がある。Worker と同じく pick=1 で手動でない行を使う。 */
  const mw = {};
  for (const r of (q.mw || [])) if (Number(r.pick) === 1 && String(r.sha || "") !== "手動") mw[String(r.jan)] = r;
  const mv = {};
  for (const r of (q.moves || [])) { const j = String(r.jan); (mv[j] = mv[j] || {})[String(r.kind)] = String(r.at || ""); }
  const hold = {};
  for (const r of (held || [])) hold[String(r.item_id)] = 1;
  return { mw, mk: by(q.market, "jan"), amz: by(q.amz, "jan"), ord: by(q.orders, "sku"), mv, log: by(q.log, "jan"), held: hold };
}
