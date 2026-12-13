/* 8.221（カジの依頼・12/13）スマホで出品した品の Brand が日本語名と食い違っていないかの点検（読むだけ）。

   DIGACTION『北斗の拳』… の品が Brand「Good Smile Company」で出ていた（英題の API の AI が
   Amazon のブランド欄（販売元）に寄せた）。同じ理由で違っている出品を一覧にする。直すのは一覧を見てから。

   cat_find「brand check」… direct_list（スマホで出品の控え・ItemID のある行）の日本語名と、
   出品した XML の Brand を比べる。
   A：日本語名の頭にブランド名（表にあるもの）があり、Brand がそれと違う
   B：日本語名の頭が英字の言葉（3字以上）で、Brand にその言葉が無い（表に無いブランドかもしれない。商品ラインは除く）
   C：Brand が Good Smile Company なのに、日本語名にグッドスマイル・GSC の商品ラインが無い（販売元が入った疑い）
   ・ログは件数と ItemID の下4桁・Brand だけ。日本語名・SKU は社内の Discord にだけ。 */

/* 日本語名の頭のブランド。proxy-title の FIG_BRAND・画面の CSV_BRAND と同じ表記。 */
export const BRAND_LEAD = [
  ["エイベックス・ピクチャーズ", "Avex Pictures"], ["エイベックスピクチャーズ", "Avex Pictures"], ["avex pictures", "Avex Pictures"],
  ["キーズファクトリー", "Keys Factory"], ["keys factory", "Keys Factory"],
  ["バンプレスト", "Banpresto"], ["banpresto", "Banpresto"],
  ["バンダイスピリッツ", "Bandai Spirits"], ["bandai spirits", "Bandai Spirits"],
  ["グッドスマイル", "Good Smile Company"], ["good smile", "Good Smile Company"],
  ["コトブキヤ", "Kotobukiya"], ["kotobukiya", "Kotobukiya"],
  ["魂ネイションズ", "Bandai Spirits"], ["tamashii nations", "Bandai Spirits"],
  ["オランジュ・ルージュ", "Orange Rouge"], ["orange rouge", "Orange Rouge"],
  ["マックスファクトリー", "Max Factory"], ["max factory", "Max Factory"],
  ["メガハウス", "MegaHouse"], ["megahouse", "MegaHouse"],
  ["メディコム", "MEDICOM"], ["medicom", "MEDICOM"],
  ["バンダイ", "Bandai"], ["bandai", "Bandai"],
  ["フリュー", "FuRyu"], ["furyu", "FuRyu"],
  ["セガ", "SEGA"], ["sega", "SEGA"],
  ["タイトー", "Taito"], ["taito", "Taito"],
  ["ウェーブ", "Wave"], ["wave", "Wave"],
  ["ワンダフルワークス", "Wonderful Works"], ["wonderful works", "Wonderful Works"],
  ["ディグアクション", "DIGACTION"], ["digaction", "DIGACTION"],
];
/* 商品ライン（ブランドではない英字の頭）。B から外す。 */
const LINE_WORDS = ["s.h.figuarts", "s.h.", "figuarts", "nendoroid", "figma", "pop up parade", "ichiban", "proplica", "chogokin",
  "look up", "artfx", "pvc", "dx", "sq", "dxf", "grandista", "glitter", "q posket", "espresto", "king of artist", "vibration stars",
  "spm", "luminasta", "noodle", "trio-try-it", "tenitol", "relax time", "break time", "hg", "rg", "mg", "pg", "sd"];
/* グッドスマイルの名前・GSC の商品ライン（C で「入っている」とみなす言葉）。 */
const GSC_WORDS = ["グッドスマイル", "good smile", "goodsmile", "ねんどろいど", "nendoroid", "pop up parade", "ポップアップパレード", "figma",
  "マックスファクトリー", "max factory", "グッスマ", "gsc"];
const tail4 = (s) => { const t = String(s || ""); return t.length > 4 ? ("…" + t.slice(-4)) : t; };
const strip = (t) => String(t || "").replace(/^[\s【\[（(「『]+/, "");
export function brandLeadOf(ja) {
  const s = strip(ja).toLowerCase();
  for (const [k, v] of BRAND_LEAD) if (s.startsWith(k.toLowerCase())) return v;
  return "";
}
/* 日本語名の頭の英字の言葉（3字以上・大文字を含む）。商品ラインなら ''。 */
export function latinLeadOf(ja) {
  const m = /^([A-Za-z][A-Za-z0-9.&'\-]{2,}(?: [A-Z][A-Za-z0-9.&'\-]+)*)/.exec(strip(ja));
  if (!m || !/[A-Z]/.test(m[1])) return "";
  const w = m[1].toLowerCase();
  if (LINE_WORDS.some((x) => w === x || w.startsWith(x + " ") || w.startsWith(x))) return "";
  return m[1];
}
/* 出品した XML の Brand（「<Name>Brand</Name>」の次の Value）。 */
export function brandOfXmlPart(x) {
  const m = /<Name>Brand<\/Name>\s*<Value>([^<]*)<\/Value>/i.exec(String(x || ""));
  return m ? m[1].replace(/&amp;/g, "&").replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').trim() : "";
}
/* direct_list の出品した行（ItemID あり）。Brand の前後だけ切り出す（XML 全部は読まない）。 */
export const BRAND_CHECK_SQL = "SELECT COALESCE(item_id,'') AS item_id, COALESCE(sku,'') AS sku, COALESCE(title_ja,'') AS title_ja,"
  + " COALESCE(title,'') AS title, made_at,"
  + " substr(COALESCE(item_xml,''), instr(COALESCE(item_xml,''), '<Name>Brand</Name>'), 240) AS bx"
  + " FROM direct_list WHERE COALESCE(item_id,'')<>'' ORDER BY made_at DESC LIMIT 3000";
/* 返り：{ lines（ログ）, discord, hits } */
export function brandCheckReport(rows) {
  const seen = {}, hits = [];
  let n = 0, noBrand = 0;
  for (const r of rows || []) {
    const id = String(r.item_id || "");
    if (!id || seen[id]) continue;
    seen[id] = 1; n++;
    const brand = brandOfXmlPart(r.bx), bl = brand.toLowerCase(), ja = String(r.title_ja || "");
    if (!brand) { noBrand++; continue; }
    const lead = brandLeadOf(ja);
    if (lead) {
      if (!bl.startsWith(lead.toLowerCase())) hits.push({ kind: "A", id, sku: r.sku, ja, brand, want: lead, at: r.made_at });
      continue;
    }
    const lw = latinLeadOf(ja);
    if (lw && bl.indexOf(lw.toLowerCase()) < 0) { hits.push({ kind: "B", id, sku: r.sku, ja, brand, want: lw, at: r.made_at }); continue; }
    if (/^good smile company$/i.test(brand)) {
      const jl = ja.toLowerCase();
      if (!GSC_WORDS.some((w) => jl.indexOf(w) >= 0)) hits.push({ kind: "C", id, sku: r.sku, ja, brand, want: "", at: r.made_at });
    }
  }
  const KIND = { A: "日本語名の頭のブランドと違う", B: "日本語名の頭の英字の言葉が Brand に無い（表に無いブランドかも）",
                 C: "Brand が Good Smile Company なのに日本語名に GSC の名前・ラインが無い（販売元が入った疑い）" };
  const lines = ["スマホで出品した品（ItemID あり）" + n + "件を見ました（Brand の無い行 " + noBrand + "件）。食い違い " + hits.length + "件"];
  const dis = ["**Brand の点検（brand check・スマホで出品の品）**", "見た品 " + n + "件・食い違い " + hits.length + "件（直していません）"];
  for (const k of ["A", "B", "C"]) {
    const hs = hits.filter((h) => h.kind === k);
    lines.push("  " + k + "：" + KIND[k] + " … " + hs.length + "件");
    for (const h of hs.slice(0, 40)) lines.push("    ItemID " + tail4(h.id) + "　Brand「" + h.brand + "」" + (h.want ? ("→ 日本語名の頭「" + h.want + "」") : ""));
    if (hs.length) dis.push("", "__" + k + "：" + KIND[k] + "（" + hs.length + "件）__");
    for (const h of hs.slice(0, 80)) dis.push("・ItemID " + h.id + "｜" + h.sku + "｜Brand " + h.brand + (h.want ? ("→「" + h.want + "」") : "") + "｜" + h.ja.slice(0, 70));
  }
  const out = []; let cur = "";
  for (const l of dis) { if ((cur + "\n" + l).length > 1900) { out.push(cur); cur = l; } else cur = cur ? (cur + "\n" + l) : l; }
  if (cur) out.push(cur);
  return { lines, discord: out, hits };
}
