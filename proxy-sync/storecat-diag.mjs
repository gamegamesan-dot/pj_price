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
