/* 8.214 ストアカテゴリの振り分け（store look／store fix N）の結果を、公開の Actions のログに出す行にする。
   **件数と ItemID の下4桁だけ**（商品名は社内の Discord にだけ送る）。d1-diag.mjs --cat-find が使う。 */
const NAMES = {
  "54855579012": "Switch 2", "27180643012": "Switch", "54855580012": "PS5", "5858933012": "PS4", "3855291012": "3DS",
  "54855581012": "Other Games", "3210253012": "Figures", "54855582012": "Arcade Parts", "1": "Other items", "": "（なし）", "-": "（なし）",
};
const KEYS = [["switch2", "Switch 2"], ["switch", "Switch"], ["ps5", "PS5"], ["ps4", "PS4"], ["3ds", "3DS"], ["othergame", "Other Games"], ["figure", "Figures"], ["arcade", "Arcade Parts"]];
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
