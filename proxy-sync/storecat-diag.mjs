/* 8.214 ストアカテゴリの振り分け（store look／store fix N）の結果を、公開の Actions のログに出す行にする。
   **件数と ItemID の下4桁だけ**（商品名は社内の Discord にだけ送る）。d1-diag.mjs --cat-find が使う。 */
const NAMES = {
  "54855579012": "Switch 2", "27180643012": "Switch", "54855580012": "PS5", "5858933012": "PS4", "3855291012": "3DS",
  "54855581012": "Other Games", "3210253012": "Figures", "54855582012": "Arcade Parts", "3859910012": "Accessories", "1": "Other items", "": "（なし）", "-": "（なし）",
};
const KEYS = [["switch2", "Switch 2"], ["switch", "Switch"], ["ps5", "PS5"], ["ps4", "PS4"], ["3ds", "3DS"], ["othergame", "Other Games"], ["figure", "Figures"], ["arcade", "Arcade Parts"], ["accessory", "Accessories"]];
const tail = (s) => String(s || "").replace(/\b\d{9,}\b/g, (m) => "…" + m.slice(-4));
export function storeLines(last, kick) {
  const L = [];
  if (kick && kick.mode) L.push("（まだ進めているところ：" + kick.mode + (kick.want != null ? (" " + kick.want) : "") + (kick.page ? ("・" + kick.page + "ページ目") : "") + "）");
  const v = last || {};
  if (!v.mode) return L;
  const c = v.count || {};
  L.push(String(v.at || "") + "　" + (v.mode === "fix" ? "書き換え" : "見回り（読むだけ）") + (v.running ? "（途中）" : "") + (v.refused ? "（実行しませんでした）" : "")
    + (v.mode === "look" ? ("・読んだ " + (v.read || 0) + "件" + (v.total ? ("／eBay の件数 " + v.total) : "")) : ""));
  L.push("  出品中 " + (c.all || 0) + "件：" + KEYS.map(([k, n]) => n + " " + ((c.keys || {})[k] || 0)).join("・"));
  L.push("  書き換えが要る " + (c.change || 0) + "件（すでに合っている " + (c.same || 0) + "）・迷ったもの " + (c.unsure || 0) + "件・触らない " + (c.skip || 0) + "件・オークション（振り分けない） " + (c.auc || 0) + "件");
  L.push("  いまのストアカテゴリ：" + Object.keys(c.cur || {}).map((k) => (NAMES[k] || ("…" + String(k).slice(-4))) + " " + c.cur[k]).join("・"));
  if (v.mode === "fix") L.push("  書き換えた " + (v.done || 0) + "件・できなかった " + (v.fail || 0) + "件" + ((v.fails || []).length ? ("（" + v.fails.map(tail).join("／") + "）") : ""));
  if (v.err) L.push("  " + tail(v.err));
  return L;
}
/* 8.214 の続き（カジの依頼・12/11）：「触らない」出品（振り分け先なし・迷ったものでない）が、どんな出品かを
   eBay のカテゴリ（番号と名前）ごとの件数で出す。rows は store_cat を cat・cat_path でまとめたもの（{ cat, cat_path, n }）。
   カテゴリの名前は eBay の分類の名前で、商品名ではない。念のため 9桁以上の数字は下4桁にする。 */
export function storeSkipLines(rows) {
  const a = (Array.isArray(rows) ? rows : []).map((r) => ({ cat: String((r && r.cat) || ""), path: String((r && r.cat_path) || ""), n: Number(r && r.n) || 0 }))
    .filter((r) => r.n > 0).sort((x, y) => (y.n - x.n) || x.cat.localeCompare(y.cat));
  const all = a.reduce((s, r) => s + r.n, 0);
  const L = ["  触らない " + all + "件の eBay カテゴリ（多い順）："];
  if (!a.length) return L.concat(["    （なし）"]);
  for (const r of a) L.push("    " + tail(r.cat || "（番号なし）") + "　" + tail(r.path || "（名前なし）").slice(0, 160) + "　" + r.n + "件");
  return L;
}
/* d1-diag が流す SQL（いちばん新しい見回りの回の「触らない」出品を、eBay のカテゴリごとに数える）。 */
export const STORE_SKIP_SQL = "SELECT COALESCE(cat,'') AS cat, COALESCE(cat_path,'') AS cat_path, COUNT(*) AS n FROM store_cat"
  + " WHERE scan=(SELECT MAX(scan) FROM store_cat) AND COALESCE(want,'')='' AND unsure=0"
  + " GROUP BY COALESCE(cat,''), COALESCE(cat_path,'') ORDER BY n DESC LIMIT 60";
/* 8.214 の続き（カジの依頼・12/12）：社内の Discord にだけ送る一覧（公開のログには出さない）。
   ・「store skip」：触らない出品のうち件数の多い（10件以上の）eBay カテゴリごとに、例を3件（ItemID と英題）。
     store fix でできなかった出品（ItemID・英題・理由）も添える
   ・「pics ng」：写真の入れ替え（pics fix）でできなかった出品の ItemID と英題（ログの下4桁から引く） */
export const STORE_SKIP_MIN = 10;
export const STORE_SKIP_EX_SQL = "SELECT cat, cat_path, item_id, title, n FROM ("
  + "SELECT COALESCE(cat,'') AS cat, COALESCE(cat_path,'') AS cat_path, item_id, COALESCE(title,'') AS title,"
  + " ROW_NUMBER() OVER (PARTITION BY COALESCE(cat,'') ORDER BY item_id) AS rn, COUNT(*) OVER (PARTITION BY COALESCE(cat,'')) AS n"
  + " FROM store_cat WHERE scan=(SELECT MAX(scan) FROM store_cat) AND COALESCE(want,'')='' AND unsure=0"
  + ") WHERE rn<=3 AND n>=" + STORE_SKIP_MIN + " ORDER BY n DESC, cat, rn";
export const STORE_ERR_SQL = "SELECT item_id, COALESCE(title,'') AS title, err FROM store_cat"
  + " WHERE scan=(SELECT MAX(scan) FROM store_cat) AND err IS NOT NULL ORDER BY item_id LIMIT 50";
function chunks(lines) {
  const msgs = []; let cur = "";
  for (const l of lines) { if ((cur + "\n" + l).length > 1900) { msgs.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) msgs.push(cur);
  return msgs;
}
export function storeSkipDiscordMsgs(ex, errs) {
  const lines = ["**ストアカテゴリ：触らない出品の例**（件数の多い eBay カテゴリ・" + STORE_SKIP_MIN + "件以上・3件ずつ）"];
  let last = null;
  for (const r of ex || []) {
    if (r.cat !== last) { last = r.cat; lines.push("", "__" + String(r.cat) + "　" + String(r.cat_path || "") + "（" + Number(r.n || 0) + "件）__"); }
    lines.push(String(r.item_id) + "｜" + String(r.title || "").slice(0, 80));
  }
  if (!(ex || []).length) lines.push("（" + STORE_SKIP_MIN + "件以上のカテゴリはありません）");
  if ((errs || []).length) {
    lines.push("", "**store fix でできなかった出品（" + errs.length + "件）**");
    for (const r of errs) lines.push(String(r.item_id) + "｜" + String(r.title || "").slice(0, 80) + "｜" + String(r.err || "").slice(0, 80));
  }
  return chunks(lines);
}
/* pics fix の失敗（「…8125 理由」の形）から下4桁を取り出す。 */
export function picsNgTails(fails) {
  const out = [];
  for (const f of fails || []) { const m = /…(\d{4})/.exec(String(f || "")); if (m && out.indexOf(m[1]) < 0) out.push(m[1]); }
  return out;
}
/* 下4桁が合う出品（出品中の store_cat から）。写真がまだ eBay 保管になっていない出品を先に。 */
export function picsNgSql(tails) {
  const t = (tails || []).filter((x) => /^\d{4}$/.test(x));
  if (!t.length) return "";
  return "SELECT s.item_id, COALESCE(s.title,'') AS title, COALESCE(i.pics_eps,0) AS eps FROM store_cat s"
    + " LEFT JOIN items i ON i.ebay_item_id=s.item_id WHERE substr(s.item_id,-4) IN (" + t.map((x) => "'" + x + "'").join(",") + ")"
    + " ORDER BY s.item_id";
}
export function picsNgDiscordMsgs(fails, rows) {
  const lines = ["**写真の入れ替え（pics fix）でできなかった出品（" + (fails || []).length + "件）**"];
  for (const f of fails || []) {
    const m = /…(\d{4})\s*(.*)$/.exec(String(f || ""));
    if (!m) continue;
    let hit = (rows || []).filter((r) => String(r.item_id).slice(-4) === m[1]);
    const notEps = hit.filter((r) => Number(r.eps) !== 1);
    if (notEps.length) hit = notEps;
    if (!hit.length) lines.push("…" + m[1] + "｜（出品中に見当たりません）｜" + m[2]);
    else for (const r of hit) lines.push(String(r.item_id) + "｜" + String(r.title || "").slice(0, 80) + "｜" + m[2] + (hit.length > 1 ? "（下4桁が同じ出品が " + hit.length + "件）" : ""));
  }
  return chunks(lines);
}
/* 8.214 の続き（12/12）「pics retry 下4桁…」の結果（pj-sync の pics.retry.last）を、公開のログに出す行にする。
   ItemID は下4桁・写真は番号と HTTP の状態・形式・大きさだけ（URL・商品名は出さない。URL は社内の Discord にだけ）。 */
/* 写真の置き場の区分だけ（ホスト名は仕入先が分かることがあるので出さない）。 */
export function hostKind(h) {
  const x = String(h || "").toLowerCase();
  if (!x) return "置き場不明";
  if (/(^|\.)ebayimg\.com$/.test(x)) return "eBay";
  if (/^pj-img\./.test(x)) return "pj-img";
  return "そのほかの置き場";
}
export function sizeTxt(n) { const b = Number(n || 0); return b < 1024 ? (b + "B") : b < 1048576 ? (Math.round(b / 1024) + "KB") : ((b / 1048576).toFixed(1) + "MB"); }
export function picsRetryLines(v) {
  const o = v || {};
  if (o.mode !== "retry") return [];
  const nourl = (x) => tail(String(x || "").replace(/^blocked_by_readonly_guard.*$/, "pj-sync からは開けない置き場（読み取りの許可に無い）").replace(/https?:\/\/\S+/g, "（URL）"));
  const L = [String(o.at || "") + "　やり直し（1回だけ・頼んだ " + (o.asked || []).join(" ") + "）：入れ替えた " + (o.done || 0) + "件・できなかった " + (o.failed || 0) + "件"
    + ((o.unmatched || []).length ? ("・見当たらない " + o.unmatched.join(" ")) : "")];
  if (o.err) L.push("  " + nourl(o.err));
  for (const x of o.items || []) {
    L.push("  …" + String(x.id || "").slice(-4) + "　" + (x.done ? (x.skipped ? "もう eBay 保管だけ（書いていない）" : "入れ替えた") : ("できなかった：" + nourl(x.error))));
    if (x.state) L.push("    前の印：eBay 保管 " + (x.state.eps ? ("済み（" + String(x.state.eps_at || "").slice(0, 16) + "）") : "なし") + "・紐づけ "
      + (x.state.ext == null ? "未確認" : x.state.ext) + (x.state.chk_at ? ("（" + String(x.state.chk_at).slice(0, 16) + "）") : "") + "・" + (x.state.live ? "出品中" : "出品中の一覧に無い"));
    if (x.ebay) L.push("    eBay のエラー：errorId " + (x.ebay.errorId || "—") + "／" + nourl(x.ebay.message) + (x.ebay.longMessage ? ("／" + nourl(x.ebay.longMessage)) : "") + (x.ebay.params ? ("／" + nourl(x.ebay.params)) : ""));
    for (const p of x.photos || [])
      L.push("    写真" + p.n + (x.bad_n === p.n ? "（預けられなかった）" : "") + "：預け " + (p.eps || "—") + "・元の写真 HTTP " + (p.http || "—") + "・" + (nourl(p.type) || "—")
        + "・" + sizeTxt(p.bytes) + "・" + (p.w && p.h ? (p.w + "×" + p.h) : "大きさ不明") + (p.redirect ? "・転送あり" : "") + (p.perr ? ("・" + nourl(p.perr)) : "") + "（" + hostKind(p.host) + "）");
  }
  return L;
}
/* ===== 8.217（カジの報告・12/13）フィギュアに本のカテゴリが付いた件（「cat books」・読むだけ）=====
   ・登録したカテゴリ（ebay_cat）のうち道筋に Books が入るもの
   ・スマホで出品が覚えた対応（sync_state 'direct.catmap'：Amazon の分類 → eBay カテゴリ）のうち本のカテゴリ
   ・スマホで出品の下書き・出品（direct_list）のうち本のカテゴリ
   ・出品中（いちばん新しい store look）の本のカテゴリの件数
   ログは番号・カテゴリ名・Amazon の分類・SKU の下4桁・件数だけ。英題と SKU の全部は社内の Discord にだけ。 */
export const BOOK_RE = /(^|[>:\s])Books?(\s|$|[>:&,])/i;
export function isBookCat(name, path) { return BOOK_RE.test(String(path || "")) || BOOK_RE.test(String(name || "")); }
export const BOOK_CAT_SQL = "SELECT code, COALESCE(name,'') AS name, COALESCE(path,'') AS path, COALESCE(created_at,'') AS created_at FROM ebay_cat ORDER BY code";
export const BOOK_MAP_SQL = "SELECT v FROM sync_state WHERE k='direct.catmap'";
export const BOOK_DIRECT_SQL = "SELECT id, sku, COALESCE(cat,'') AS cat, state, COALESCE(title,'') AS title, COALESCE(item_id,'') AS item_id, made_at FROM direct_list ORDER BY made_at DESC LIMIT 500";
export const BOOK_STORE_SQL = "SELECT item_id, COALESCE(title,'') AS title, COALESCE(sku,'') AS sku, COALESCE(cat,'') AS cat, COALESCE(cat_path,'') AS cat_path FROM store_cat"
  + " WHERE scan=(SELECT MAX(scan) FROM store_cat) AND (cat_path LIKE '%Books%' OR cat_path LIKE '%Book %') ORDER BY item_id LIMIT 200";
const tail4 = (s) => { const t = String(s || ""); return t.length > 4 ? ("…" + t.slice(-4)) : t; };
/* 8.219 ItemID を指定した点検（cat books 960306152428 880202054561 …）。ItemID は数字だけ（9〜13桁・10件まで）。 */
export function bookIdsOf(v) {
  return String(v || "").split(/\s+/).filter((x) => /^\d{9,13}$/.test(x)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 10);
}
export function bookItemsSql(ids) {
  const s = (ids || []).filter((x) => /^\d{9,13}$/.test(String(x))).map((x) => "'" + x + "'").join(",");
  if (!s) return { direct: "", store: "" };
  return {
    direct: "SELECT sku, COALESCE(cat,'') AS cat, state, COALESCE(item_id,'') AS item_id, COALESCE(item_xml,'') AS item_xml, made_at FROM direct_list WHERE item_id IN (" + s + ") ORDER BY made_at DESC",
    store: "SELECT item_id, COALESCE(cat,'') AS cat, COALESCE(cat_path,'') AS cat_path, scan FROM store_cat WHERE item_id IN (" + s + ") ORDER BY scan DESC",
  };
}
/* 出品に送った XML の Item specifics の名前（値は出さない）。 */
export function specNamesOf(xml) {
  const out = [], re = /<NameValueList>\s*<Name>([^<]{1,60})<\/Name>/g;
  let m; while ((m = re.exec(String(xml || "")))) if (out.indexOf(m[1]) < 0) out.push(m[1]);
  return out;
}
const BOOK_SPEC_RE = /^(Book Title|Author|Publisher|Language|Topic|Format|Genre|Narrative Type|ISBN)$/i;
/* 返り：{ lines（ログ：ItemID の下4桁・カテゴリの番号と名前・Item specifics の名前だけ）, discord, books（本のカテゴリだった ItemID） } */
export function catBooksItems(cats, direct, store, ids) {
  const byCode = {}; for (const c of cats || []) byCode[String(c.code)] = c;
  const lines = ["指定の ItemID " + (ids || []).length + " 件のカテゴリ"], dis = ["__指定の ItemID のカテゴリ__"], books = [];
  for (const id of ids || []) {
    const d = (direct || []).filter((r) => String(r.item_id) === String(id))[0] || null;
    const st = (store || []).filter((r) => String(r.item_id) === String(id))[0] || null;
    const code = String((d && d.cat) || (st && st.cat) || "");
    const c = byCode[code] || null;
    const path = String((st && st.cat_path) || (c && (c.path || c.name)) || "");
    const isB = isBookCat(c ? c.name : "", path) || (!!c && isBookCat(c.name, c.path));
    const sp = d ? specNamesOf(d.item_xml) : [];
    const bsp = sp.filter((n) => BOOK_SPEC_RE.test(n));
    if (isB) books.push(id);
    const head = "  ItemID " + tail4(id) + "：";
    if (!d && !st) { lines.push(head + "pj-sync に記録がありません（スマホで出品の記録にも store look にも無い）"); dis.push(id + "｜記録なし"); continue; }
    lines.push(head + "カテゴリ " + (code || "?") + "　" + (path || "（名前は未登録）").slice(0, 100) + (isB ? "　← 本のカテゴリ" : "　（本ではない）")
      + (d ? ("　" + d.state) : "") + (sp.length ? ("　Item specifics " + sp.length + " 項目" + (bsp.length ? ("（本の項目：" + bsp.join("・") + "）") : "")) : ""));
    dis.push(id + "｜" + (code || "?") + "｜" + path.slice(0, 100) + (isB ? "｜本のカテゴリ" : "｜本ではない") + (bsp.length ? ("｜本の項目：" + bsp.join("・")) : ""));
  }
  lines.push("  本のカテゴリだった ItemID：" + (books.length ? books.map(tail4).join("・") : "なし"));
  return { lines, discord: chunks(dis), books };
}
/* 返り：{ lines（ログ）, discord（社内の Discord に送る文）, codes（本のカテゴリの番号） } */
export function catBooksReport(cats, mapV, direct, store, sku) {
  const lines = [], dis = ["**本のカテゴリの点検（cat books）**"];
  const book = {};
  for (const c of cats || []) if (isBookCat(c.name, c.path)) book[String(c.code)] = c;
  const codes = Object.keys(book);
  lines.push("登録したカテゴリ " + (cats || []).length + " 件のうち、本のカテゴリ " + codes.length + " 件");
  for (const k of codes) lines.push("  " + k + "　" + String(book[k].path || book[k].name).slice(0, 120) + "（登録 " + String(book[k].created_at || "").slice(0, 16) + "）");
  let m = {}; try { m = JSON.parse(String(mapV || "{}")) || {}; } catch (e) { m = {}; }
  const mk = Object.keys(m);
  const mb = mk.filter((k) => book[String((m[k] || {}).code)] || isBookCat((m[k] || {}).name, (m[k] || {}).path));
  lines.push("スマホで出品が覚えた対応（Amazon の分類 → eBay カテゴリ）" + mk.length + " 件のうち、本のカテゴリ " + mb.length + " 件");
  for (const k of mb) { const v = m[k] || {}; lines.push("  " + String(k).slice(0, 120) + " → " + v.code + "　" + String(v.name || "").slice(0, 40) + "（" + (v.src || "") + (+v.n ? ("・" + v.m + "/" + v.n + "件") : "") + "・" + String(v.at || "").slice(0, 16) + "）"); }
  const db = (direct || []).filter((r) => book[String(r.cat)]);
  lines.push("スマホで出品の下書き・出品 " + (direct || []).length + " 件のうち、本のカテゴリ " + db.length + " 件");
  for (const r of db) lines.push("  SKU " + tail4(r.sku) + "　カテゴリ " + r.cat + "　" + r.state + (r.item_id ? ("　ItemID " + tail4(r.item_id)) : "") + "　" + String(r.made_at || "").slice(0, 16));
  if (sku) {
    const hit = (direct || []).filter((r) => String(r.sku) === String(sku));
    lines.push("指定の SKU " + tail4(sku) + "：" + (hit.length ? hit.map((r) => "カテゴリ " + r.cat + (book[String(r.cat)] ? "（本）" : "") + "・" + r.state).join("／") : "pj-sync に下書きがありません（確認の画面まで進んでいない）"));
  }
  const sb = store || [];
  lines.push("出品中（いちばん新しい store look）で道筋に Books が入る出品 " + sb.length + " 件");
  const byCat = {};
  for (const r of sb) { const k = r.cat + "　" + String(r.cat_path || "").slice(0, 80); byCat[k] = (byCat[k] || 0) + 1; }
  for (const k of Object.keys(byCat)) lines.push("  " + k + "：" + byCat[k] + "件");
  if (db.length) { dis.push("", "__スマホで出品の下書き・出品（本のカテゴリ）__"); for (const r of db) dis.push(r.sku + "｜" + r.cat + "｜" + r.state + (r.item_id ? ("｜" + r.item_id) : "") + "｜" + String(r.title || "").slice(0, 80)); }
  if (sb.length) { dis.push("", "__出品中（本のカテゴリ）__"); for (const r of sb) dis.push(r.item_id + "｜" + r.cat + "｜" + String(r.sku || "") + "｜" + String(r.title || "").slice(0, 80)); }
  if (!db.length && !sb.length) dis.push("本のカテゴリの下書き・出品はありませんでした");
  return { lines, discord: chunks(dis), codes };
}
