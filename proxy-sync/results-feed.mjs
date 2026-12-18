#!/usr/bin/env node
/* 8.242 LP の「販売結果」のもとを、週1回 LP のリポジトリの **main ではない枝**（results-feed）に置く。

   置くもの（ほかのファイル・index.html・main は変えない）：
     data/results-feed.json … shared/mwresults.js の計算（GET /mw/results と同じ中身）＋取った日時
     img/res/<ASIN>.jpg     … MW の商品写真（pj-img の1枚目）を正方形 600×600 の JPEG にしたもの

   動かし方：GitHub Actions「results-feed」（月曜の朝・手で1回も押せる）。
     node proxy-sync/results-feed.mjs                # 計算して枝に置く
     環境変数：
       CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID … D1 を読む（読むだけ）
       LP_FEED_TOKEN … LP のリポジトリに書ける鍵（無ければ置かずに終わる）
       LP_REPO（既定 gamegamesan-dot/omakase-search）・LP_BRANCH（既定 results-feed。main／master は断る）
       SINCE（YYYY-MM-DD・既定 2026-10-15）・PUSH（false なら置かない）
       CHECK_PUB … 公開鍵（base64 の SPKI）。渡すと中身を暗号化してログに出す（答え合わせ用）
   **このリポジトリは公開**なので、ログに出すのは件数・枚数・コミットの短い番号だけ（商品名・値段・URL は出さない）。 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findWrangler } from "./d1-exec.mjs";
import { runJson } from "./d1-migrate.mjs";
import { competeSeal, competeLines } from "./compete-diag.mjs";

const REQ = createRequire(import.meta.url);
const MWRES = REQ("../shared/mwresults.js");

export const FEED_PATH = "data/results-feed.json";
export const IMG_DIR = "img/res/";
export const IMG_SIZE = 600;
export const IMG_HOST = "https://pj-img.gamegamesan.workers.dev/";
export const IMG_MAX = 120;

/* 枝の名前：main／master・空・おかしな文字は断る。 */
export function branchOk(b) {
  const s = String(b || "");
  return /^[A-Za-z0-9._\/-]{1,80}$/.test(s) && !/^(main|master|gh-pages)$/i.test(s) && !s.includes("..");
}
export function repoOk(r) { return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(r || "")); }

/* D1 を読む（q は SQL → 行の配列）。 */
export async function loadAll(q, since) {
  const sql = MWRES.sqlOf(since);
  const d = {};
  for (const k of Object.keys(sql)) d[k] = await q(sql[k], k);
  const st = MWRES.stateOf(d.state);
  return { skus: d.skus, orders: d.orders, buy: d.buy, amz: d.amz, jan_map: d.jan_map, stock: d.stock,
           img: d.img, settings: st.settings, fin: st.fin, since: since };
}

/* 写真を 600×600 の JPEG に（はみ出さないよう縮めて、白で正方形に埋める）。 */
export async function squareJpeg(buf, sharp) {
  return await sharp(buf).rotate()
    .resize(IMG_SIZE, IMG_SIZE, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality: 85, mozjpeg: true }).toBuffer();
}
/* 行ごとに写真を取る。pj-img の URL だけ取りに行く。返すのは ASIN → JPEG。 */
export async function fetchImages(rows, fetchFn, sharp) {
  const out = {}, st = { want: 0, ok: 0, skip: 0, err: 0 };
  for (const g of rows || []) {
    if (Object.keys(out).length >= IMG_MAX) break;
    const u = String(g.img_url || "");
    if (!u) { st.skip++; continue; }
    st.want++;
    if (!u.startsWith(IMG_HOST)) { st.err++; continue; }
    if (out[g.asin]) { st.ok++; continue; }
    try {
      const r = await fetchFn(u);
      if (!r.ok) { st.err++; continue; }
      const b = Buffer.from(await r.arrayBuffer());
      out[g.asin] = await squareJpeg(b, sharp);
      st.ok++;
    } catch (e) { st.err++; }
  }
  return { imgs: out, st };
}

/* GitHub（git data API）で、枝に1コミット足す。files は [{path, buf}]。
   枝が無ければ main の先頭から作る。中身が同じなら何もしない。 */
export async function ghPush(o) {
  const { token, repo, branch, files, message } = o;
  const fetchFn = o.fetch || fetch;
  if (!repoOk(repo)) throw new Error("リポジトリの名前がおかしいです");
  if (!branchOk(branch)) throw new Error("その枝には置けません（main ではない枝だけ）");
  for (const f of files) {
    const p = String(f.path || "");
    if (!(p === FEED_PATH || (p.startsWith(IMG_DIR) && /^img\/res\/B[0-9A-Z]{9}\.jpg$/.test(p))))
      throw new Error("置けないファイルです：" + p.slice(0, 40));
  }
  const api = "https://api.github.com/repos/" + repo;
  const H = { authorization: "Bearer " + token, accept: "application/vnd.github+json",
              "x-github-api-version": "2022-11-28", "user-agent": "pj-results-feed", "content-type": "application/json" };
  const call = async (method, p, body) => {
    const r = await fetchFn(api + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text();
    let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
    return { status: r.status, ok: r.ok, j };
  };
  let ref = await call("GET", "/git/ref/heads/" + branch);
  let isNew = false;
  if (ref.status === 404) {
    ref = await call("GET", "/git/ref/heads/main");
    isNew = true;
  }
  if (!ref.ok || !ref.j || !ref.j.object) throw new Error("枝が読めません（HTTP " + ref.status + "）");
  const parent = ref.j.object.sha;
  const pc = await call("GET", "/git/commits/" + parent);
  if (!pc.ok) throw new Error("コミットが読めません（HTTP " + pc.status + "）");
  const baseTree = pc.j.tree.sha;
  const tree = [];
  for (const f of files) {
    const b = await call("POST", "/git/blobs", { content: Buffer.from(f.buf).toString("base64"), encoding: "base64" });
    if (!b.ok) throw new Error("ファイルを送れません（HTTP " + b.status + "）");
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: b.j.sha });
  }
  const t = await call("POST", "/git/trees", { base_tree: baseTree, tree });
  if (!t.ok) throw new Error("ツリーを作れません（HTTP " + t.status + "）");
  if (!isNew && t.j.sha === baseTree) return { ok: true, same: true, sha: parent, isNew };
  const c = await call("POST", "/git/commits", { message, tree: t.j.sha, parents: [parent] });
  if (!c.ok) throw new Error("コミットを作れません（HTTP " + c.status + "）");
  const u = isNew
    ? await call("POST", "/git/refs", { ref: "refs/heads/" + branch, sha: c.j.sha })
    : await call("PATCH", "/git/refs/heads/" + branch, { sha: c.j.sha, force: false });
  if (!u.ok) throw new Error("枝を進められません（HTTP " + u.status + "）");
  return { ok: true, same: false, sha: c.j.sha, isNew };
}

/* 答え合わせ用（暗号文の中だけ）：since 以降の仕入日の SKU で、発送済みの売上があるのに対象に入らなかった ASIN ごとに、
   「仕入れる」の印（mw_buy）・会員リスト（sub_post）・MW の行（mw_stock）に JAN があるかを並べる。 */
export async function diagOf(q, d, since) {
  const asins = {};
  const skuBy = {};
  for (const s of d.skus || []) skuBy[s.seller_sku] = s;
  for (const o of d.orders || []) {
    if (!MWRES.orderUse(o).ok) continue;
    const s = skuBy[o.sku] || {};
    const day = String(s.purchased_on || MWRES.skuParts(o.sku).day || "");
    if (!day || day < since) continue;
    const a = String(s.asin || o.asin || "");
    const x = asins[a] || (asins[a] = { asin: a, prefix: String(s.prefix || ""), src: String(s.buy_src || ""), days: [], n: 0 });
    if (x.days.indexOf(day) < 0) x.days.push(day);
    x.n += Number(o.qty) || 0;
  }
  const list = Object.keys(asins).filter((a) => /^B[0-9A-Z]{9}$/.test(a));
  if (!list.length) return { rows: [] };
  const inA = "(" + list.map((a) => "'" + a + "'").join(",") + ")";
  const jm = await q("SELECT jan, asin, 'amz' AS src FROM mw_amz WHERE asin IN " + inA + " UNION SELECT jan, asin, 'map' AS src FROM jan_map WHERE asin IN " + inA
    + " UNION SELECT jan, asin, 'sku' AS src FROM skus WHERE asin IN " + inA + " AND COALESCE(jan,'')<>''", "diag_jan");
  const jans = Array.from(new Set(jm.map((r) => String(r.jan || "")).filter((j) => /^\d{8,14}$/.test(j))));
  const inJ = "(" + (jans.length ? jans.map((j) => "'" + j + "'").join(",") : "''") + ")";
  const buy = await q("SELECT jan, asin, qty, at, created_at, reg_state, reg_sku FROM mw_buy WHERE jan IN " + inJ + " OR asin IN " + inA, "diag_buy");
  const post = await q("SELECT jan, MIN(at) AS first_at, COUNT(*) AS n FROM sub_post WHERE jan IN " + inJ + " GROUP BY jan", "diag_post");
  const stock = await q("SELECT jan, COUNT(*) AS n, MIN(created_at) AS first_at FROM mw_stock WHERE jan IN " + inJ + " GROUP BY jan", "diag_stock");
  const rows = list.map((a) => {
    const x = asins[a], js = jm.filter((r) => r.asin === a);
    const jj = Array.from(new Set(js.map((r) => String(r.jan))));
    return Object.assign(x, { jans: js.map((r) => r.src + ":" + r.jan),
      buy: buy.filter((b) => b.asin === a || jj.indexOf(String(b.jan)) >= 0),
      post: post.filter((p) => jj.indexOf(String(p.jan)) >= 0),
      stock: stock.filter((p) => jj.indexOf(String(p.jan)) >= 0) });
  });
  return { rows };
}

/* 全部（テストでは q・fetch・sharp を差し替える）。ログの行を返す（件数だけ）。 */
export async function runFeed(o) {
  const log = [];
  const since = MWRES.okDay(o.since) ? o.since : MWRES.SINCE0;
  const at = o.now || new Date().toISOString();
  const d = await loadAll(o.q, since);
  d.at = at;
  const res = MWRES.build(d);
  const im = o.sharp ? await fetchImages(res.rows, o.fetchImg || fetch, o.sharp) : { imgs: {}, st: { want: 0, ok: 0, skip: 0, err: 0 } };
  const feed = MWRES.publicOf(res, im.imgs);
  feed.taken_at = at;
  const c = res.counts || {};
  log.push("販売結果：" + res.n + "件（" + res.units + "個）・読めなかった行 " + res.skipped.length + "件・since " + since);
  log.push("注文：MW の仕入れで発送済み " + (c.mw || 0) + "・MW 以外 " + (c.not_mw || 0) + "・未発送 " + (c.unshipped || 0)
    + "・キャンセル " + (c.cancel || 0) + "・返送 " + (c.removal || 0) + "・MCF " + (c.mcf || 0));
  log.push("金額がまだ読めていない注文：" + (res.need_amount || []).length + "件（pj-sync が毎時少しずつ読み直す）");
  log.push("写真：" + im.st.ok + "枚（写真の無い品 " + im.st.skip + "・取れなかった " + im.st.err + "）");
  if (o.checkPub) {
    const diag = o.diag ? await diagOf(o.q, d, since) : null;
    for (const l of competeLines(competeSeal({ feed, counts: c, need_amount: (res.need_amount || []).length, diag }, o.checkPub))) log.push(l);
  }
  if (o.push === false) { log.push("置かない指定（PUSH=false）なので、枝には置きませんでした"); return { log, feed, res }; }
  if (!o.token) { log.push("::warning::LP_FEED_TOKEN が未設定なので、LP のリポジトリには置きませんでした"); return { log, feed, res, noToken: true }; }
  const files = [{ path: FEED_PATH, buf: Buffer.from(JSON.stringify(feed, null, 1) + "\n", "utf8") }];
  for (const a of Object.keys(im.imgs).sort()) files.push({ path: IMG_DIR + a + ".jpg", buf: im.imgs[a] });
  const p = await ghPush({ token: o.token, repo: o.repo, branch: o.branch, files, fetch: o.fetchGh,
                           message: "販売結果の更新（" + at.slice(0, 10) + "・" + res.n + "件・写真 " + im.st.ok + "枚）" });
  log.push(p.same ? "枝の中身は前回と同じでした（コミットなし）"
    : ((p.isNew ? "枝を作って置きました" : "枝に置きました") + "（" + String(p.sha).slice(0, 7) + "・ファイル " + files.length + "）"));
  return { log, feed, res, push: p };
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const how = findWrangler(here);
  const db = process.env.D1_DB || "pj-sync";
  const q = async (sql, k) => {
    const r = runJson(how, db, false, sql);
    if (!r.ok) throw new Error("D1 を読めません（" + k + "）");
    return r.rows || [];
  };
  let sharp = null;
  try { sharp = REQ("sharp"); } catch (e) { console.log("::warning::sharp が無いので写真は置きません"); }
  const repo = process.env.LP_REPO || "gamegamesan-dot/omakase-search";
  const branch = process.env.LP_BRANCH || "results-feed";
  const out = await runFeed({ q, sharp, since: process.env.SINCE || "", token: process.env.LP_FEED_TOKEN || "",
                              repo, branch, push: String(process.env.PUSH || "true") !== "false",
                              checkPub: String(process.env.CHECK_PUB || "").replace(/[^A-Za-z0-9+\/=]/g, ""),
                              diag: String(process.env.DIAG || "") === "true" });
  for (const l of out.log) console.log(l);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.log("::error::" + String((e && e.message) || e).slice(0, 200)); process.exit(1); });
}
