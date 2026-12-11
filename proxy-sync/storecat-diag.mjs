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
