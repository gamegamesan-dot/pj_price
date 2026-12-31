/* 8.223（カジの依頼・12/13）よそのセラーの販売済み一覧との突き合わせ（読むだけ）。

   公開リポジトリなので、Actions のログに英題・商品名・値段を出せない。そこで
   cat_find「compete dump <公開鍵>」… こちらの出品（出品中・数量0・終了済み）・MW の一覧・
     Amazon の値段・売値の設定を、渡された公開鍵（RSA-OAEP）で暗号化してログに出す。
     中身は秘密の鍵を持つ人（頼んだ Claude の作業）しか読めない。ログに出るのは件数と暗号文だけ。
   cat_find「compete send <暗号文>」… 社内の Discord に送る文を、上の回で一緒に渡した
     鍵（Actions の秘密の値から決まった形で作る・値そのものは出さない）で開いて送る。
   ・どちらも D1 にも eBay にも書かない（読むだけ）。 */
import crypto from "node:crypto";
import zlib from "node:zlib";

export const COMPETE_ITEMS_SQL = "SELECT COALESCE(ebay_sku,'') AS sku, COALESCE(ebay_item_id,'') AS item_id,"
  + " COALESCE(title,'') AS title, ebay_qty AS qty, COALESCE(ebay_price,0) AS price,"
  + " COALESCE(ebay_seen_at,'') AS seen, COALESCE(mode,'') AS mode, COALESCE(asin,'') AS asin,"
  + " COALESCE(cond,'') AS cond, COALESCE(scope,'') AS scope"
  + " FROM items WHERE COALESCE(ebay_item_id,'')<>'' OR COALESCE(ebay_sku,'')<>'' LIMIT 30000";
/* 8.222 の続き（カジの依頼・12/14）「compete apply <公開鍵>」：mw amz apply の失敗・残り・手で直した出品を調べる材料（読むだけ）。
   段取り D の品ごとの記録（直近 since から）・W- の出品（eBay のエラーの控えつき）・自動で触らない登録・下見と適用の控え・
   Amazon（すぐ発送）の値段。英題・値段・ItemID は暗号文の中だけ。 */
export function competeApplySql(since) {
  const t = String(since || "").replace(/[^0-9T:.Z-]/g, "");
  return {
    log: "SELECT id, at, jan, item_id, act, why_kind, why, src, cost_src, amz_age_h, price, floor, cap, to_price, ok"
      + " FROM mw_drop_log WHERE at >= '" + t + "' ORDER BY id LIMIT 20000",
    items: "SELECT COALESCE(ebay_item_id,'') AS item_id, COALESCE(ebay_sku,'') AS sku, COALESCE(title,'') AS title,"
      + " ebay_qty AS qty, COALESCE(ebay_price,0) AS price, COALESCE(revise_err,'') AS revise_err,"
      + " COALESCE(revise_err_at,'') AS revise_err_at, COALESCE(updated_at,'') AS updated_at"
      + " FROM items WHERE ebay_sku LIKE 'W-%' LIMIT 30000",
    hold: "SELECT item_id, COALESCE(note,'') AS note, COALESCE(at,'') AS at FROM auto_hold LIMIT 5000",
    state: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('mw.amz.plan','mw.amz.apply.last','mw.amz.apply.kick')",
    now: "SELECT jan, asin, low, self, fba, n, any_low, at FROM mw_amz_now LIMIT 20000",
  };
}
export const COMPETE_MW_SQL = "SELECT jan, sha, kishu, name, cond, wholesale, stock, ship_days, pick,"
  + " gone_at, rel_ymd, release FROM mw_stock LIMIT 80000";
export const COMPETE_AMZ_SQL = "SELECT jan, asin, name, price, basis, low, amz, fba_n, new_n, price_at"
  + " FROM mw_amz LIMIT 80000";
export const COMPETE_SET_SQL = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ui.settings','fx.usdjpy')";

/* 8.228（カジの依頼・12/14）「compete why <ItemID の下4桁> <公開鍵>」：1件の売値がいつ・どの処理で決まったかを調べる材料（読むだけ）。
   出品の行（全部の欄）・SKU・原産国の印・カテゴリ・値上げ／値下げ／再調達／相場追従の記録・⚙と書き込みの履歴。
   ログに出るのは下4桁と件数だけ。中身は暗号文の中。 */
export function competeWhyArg(v) {
  const m = /^\s*compete\s+why\s+(\d{4})\s+([A-Za-z0-9+\/=_-]+)\s*$/i.exec(String(v || ""));
  return m ? { tail: m[1], arg: m[2] } : null;
}
export function competeWhySql(tail) {
  const t = String(tail || "").replace(/\D/g, "").slice(-4);
  const like = "'%" + t + "'";
  const pair = "(SELECT asin FROM items WHERE ebay_item_id LIKE " + like + ")";
  const logOf = (tb) => "SELECT * FROM " + tb + " WHERE item_id LIKE " + like + " OR asin IN " + pair + " ORDER BY id DESC LIMIT 300";
  return {
    items: "SELECT * FROM items WHERE ebay_item_id LIKE " + like + " OR asin IN " + pair + " LIMIT 50",
    skus: "SELECT * FROM skus WHERE asin IN " + pair + " LIMIT 50",
    duty_o: "SELECT * FROM duty_o WHERE item_id LIKE " + like + " OR asin IN " + pair + " LIMIT 50",
    ship_cat: "SELECT * FROM ship_cat WHERE item_id LIKE " + like + " LIMIT 10",
    rv: logOf("rv_log"), rk: logOf("rk_log"), sk: logOf("sk_log"), pb: logOf("pb_log"),
    drop: "SELECT * FROM mw_drop_log WHERE item_id LIKE " + like + " ORDER BY id DESC LIMIT 300",
    settings_log: "SELECT * FROM settings_log ORDER BY id DESC LIMIT 40",
    state: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ui.settings','fx.usdjpy','duty.apply.last','duty.apply.kick')",
    md: "SELECT * FROM md_runs ORDER BY id DESC LIMIT 30",
    hold: "SELECT * FROM auto_hold WHERE item_id LIKE " + like + " LIMIT 10",
  };
}

/* 8.230（カジの依頼・12/14）「compete sales <公開鍵>」：LP の「リストから仕入れた品の販売結果」の材料（読むだけ）。
   MW で仕入れた品（SKU が mwgame／mwhobby）の SKU・出品・注文・発送（国・送料）・MW の行（卸値）・画像の在りか・会員リストの値段・⚙。
   ログに出るのは件数と暗号文だけ。 */
export function competeSalesSql() {
  const sk = "(SELECT seller_sku FROM skus WHERE seller_sku LIKE 'mw%')";
  const as = "(SELECT asin FROM skus WHERE seller_sku LIKE 'mw%' UNION SELECT asin FROM items WHERE ebay_sku LIKE 'mw%')";
  const jn = "(SELECT jan FROM skus WHERE seller_sku LIKE 'mw%' AND COALESCE(jan,'')<>'')";
  return {
    skus: "SELECT seller_sku, asin, cond, cond_code, prefix, buy_src, mw_sha, jan, cost_src, purchased_on, cost, title, active, updated_at FROM skus WHERE seller_sku LIKE 'mw%' OR prefix LIKE 'mw%' LIMIT 3000",
    items: "SELECT asin, cond, title, ebay_item_id, ebay_sku, ebay_price, ebay_qty, cost_yen, weight_g, mode, updated_at FROM items WHERE ebay_sku LIKE 'mw%' OR asin IN " + as + " LIMIT 3000",
    orders: "SELECT * FROM orders WHERE sku LIKE 'mw%' OR sku IN " + sk + " OR asin IN " + as + " LIMIT 5000",
    ship: "SELECT order_id, weight_g, state, carrier, cost, duty, country, usd, done_at, at FROM ship WHERE order_id IN (SELECT order_id FROM orders WHERE sku LIKE 'mw%' OR asin IN " + as + ") LIMIT 5000",
    mw: "SELECT jan, sha, kishu, name, cond, wholesale, list_price, release, pick, seen_at, gone_at FROM mw_stock WHERE jan IN " + jn + " LIMIT 5000",
    img: "SELECT jan, pos, mw_id, src, url, w, h, ok FROM mw_img WHERE pos=0 AND jan IN " + jn + " LIMIT 3000",
    buy: "SELECT jan, qty, name, wholesale, snap_at, ordered_at, reg_sku, reg_at FROM mw_buy WHERE jan IN " + jn + " LIMIT 3000",
    sub: "SELECT jan, on_sale, max_qty, price, put_at, loaded_at, px_hand, at FROM mw_sub WHERE jan IN " + jn + " LIMIT 3000",
    post: "SELECT jan, plan, price, qty, sold, at, off_at FROM sub_post WHERE jan IN " + jn + " ORDER BY id LIMIT 5000",
    draft: "SELECT jan, plan, name, price, qty, gross, at, taken FROM sub_draft WHERE jan IN " + jn + " ORDER BY id LIMIT 5000",
    set: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('ui.settings','fx.usdjpy')",
    fin: "SELECT k, v, updated_at FROM sync_state WHERE k IN ('amz.fin.last','amz.fin.kick')",
    /* 10/15 以降に仕入れた品（SKU の頭を問わない）と、その注文。mw で始まらない SKU で仕入れた品を探すため。 */
    recent: "SELECT seller_sku, asin, cond, prefix, buy_src, jan, purchased_on, cost, title, active FROM skus WHERE purchased_on >= '2026-10-15' LIMIT 5000",
    /* 10/15 以降に仕入れた品の JAN（mw_amz・jan_map から）と、その MW の行・画像の在りか（SKU に JAN が無い品のため）。 */
    recent_jan: "SELECT jan, asin, name FROM mw_amz WHERE asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15') UNION SELECT jan, asin, name FROM jan_map WHERE asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15') LIMIT 5000",
    recent_mw: "SELECT jan, sha, kishu, name, cond, wholesale, list_price, release, pick, seen_at, gone_at FROM mw_stock WHERE jan IN (SELECT jan FROM mw_amz WHERE asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15') UNION SELECT jan FROM jan_map WHERE asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15')) LIMIT 5000",
    recent_img: "SELECT jan, pos, mw_id, src, url, w, h, ok FROM mw_img WHERE jan IN (SELECT jan FROM mw_amz WHERE asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15') UNION SELECT jan FROM jan_map WHERE asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15')) LIMIT 5000",
    recent_orders: "SELECT channel, order_id, sku, asin, cond, qty, amount, currency, ordered_at, status, sales_channel, kind FROM orders WHERE ordered_at >= '2026-10-15' AND asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15') LIMIT 5000",
  };
}

/* 8.231「compete lp <公開鍵>」：LP の「リストから仕入れた品の販売結果」の材料（読むだけ）。
   10/15 以降に仕入れて**発送済みの注文がある**品の手数料の控え（mw_amz）・リストの値段（mw_sub／sub_post／sub_draft）・
   MW の1枚目の画像の在りか（pj-img）。画像の中身は d1-diag が取りに行き、暗号文の中にだけ入れる。 */
const LP_ASIN = "(SELECT DISTINCT asin FROM orders WHERE status='Shipped' AND ordered_at >= '2026-10-15' AND asin IN (SELECT asin FROM skus WHERE purchased_on >= '2026-10-15'))";
const LP_JAN = "(SELECT jan FROM mw_amz WHERE asin IN " + LP_ASIN + " UNION SELECT jan FROM jan_map WHERE asin IN " + LP_ASIN + ")";
export const LP_IMG_MAX = 40;
export function competeLpSql() {
  return {
    fee: "SELECT jan, asin, price, fee_ref, fee_fba, fee_tax, fee_total, fee_base, fee_at, fee_kind, size_tier FROM mw_amz WHERE asin IN " + LP_ASIN + " LIMIT 3000",
    jan: "SELECT jan, asin FROM mw_amz WHERE asin IN " + LP_ASIN + " UNION SELECT jan, asin FROM jan_map WHERE asin IN " + LP_ASIN + " LIMIT 3000",
    sub: "SELECT jan, on_sale, max_qty, price, put_at, loaded_at, px_hand, at FROM mw_sub WHERE jan IN " + LP_JAN + " LIMIT 3000",
    post: "SELECT jan, plan, price, qty, sold, at, off_at FROM sub_post WHERE jan IN " + LP_JAN + " ORDER BY id LIMIT 5000",
    draft: "SELECT jan, plan, price, qty, gross, at, taken FROM sub_draft WHERE jan IN " + LP_JAN + " ORDER BY id LIMIT 5000",
    img: "SELECT jan, pos, url, w, h, ok FROM mw_img WHERE pos=0 AND ok=1 AND COALESCE(url,'')<>'' AND jan IN " + LP_JAN + " LIMIT " + LP_IMG_MAX,
  };
}
/* 8.235「compete mwcost <公開鍵>」：出品中の MW 無在庫（W-）の仕入値の見直しの材料（読むだけ）。
   同じ JAN の MW の行は**全部**（掛率違い・在庫0・欠品も）。値付けの式は手元で worker.js の関数で計算する。 */
const MWC_JAN = "(SELECT substr(ebay_sku,3) FROM items WHERE ebay_sku LIKE 'W-%' AND COALESCE(ebay_item_id,'')<>'')";
export function competeMwCostSql() {
  return {
    items: "SELECT i.asin AS asin, i.cond AS cond, i.title AS title, i.ebay_item_id AS ebay_item_id, i.ebay_sku AS ebay_sku, "
      + "i.ebay_qty AS ebay_qty, i.ebay_price AS ebay_price, i.weight_g AS weight_g, i.ebay_ship_profile AS prof, i.cost_yen AS cost_yen, "
      + "i.ebay_start AS start_at, (SELECT s.prefix FROM skus s WHERE s.asin=i.asin AND s.cond=i.cond LIMIT 1) AS prefix "
      + "FROM items i WHERE COALESCE(i.ebay_item_id,'')<>'' AND i.ebay_sku LIKE 'W-%'",
    mw: "SELECT id, jan, sha, idx, kishu, name, list_price, release, cond, wholesale, stock, note, ship_text, ship_days, pick, seen_at, gone_at, created_at, rel_ymd "
      + "FROM mw_stock WHERE jan IN " + MWC_JAN,
    market: "SELECT jan, low, low_any, n, checked_at FROM mw_market WHERE jan IN " + MWC_JAN,
    amz: "SELECT jan, asin, low AS amz_low, price_at AS amz_at, size_g AS amz_g, name AS amz_name, price AS amz_price, "
      + "(SELECT ms.asin FROM mw_same ms WHERE ms.jan = mw_amz.jan) AS same_asin FROM mw_amz WHERE jan IN " + MWC_JAN,
    now: "SELECT jan, low, self, fba, at FROM mw_amz_now WHERE jan IN " + MWC_JAN,
    cat: "SELECT item_id, cat, origin, platform FROM ship_cat WHERE item_id IN (SELECT ebay_item_id FROM items WHERE ebay_sku LIKE 'W-%')",
    hold: "SELECT item_id FROM auto_hold",
    log: "SELECT jan, at, act, why_kind, why, src, cost_src, price, floor, to_price, ok FROM mw_drop_log WHERE jan IN " + MWC_JAN + " ORDER BY id DESC LIMIT 4000",
    settings: "SELECT v FROM sync_state WHERE k = 'ui.settings'",
    runs: "SELECT at, rows_in, picked FROM mw_runs ORDER BY id DESC LIMIT 3",
  };
}
/* 取りに行ってよい画像の URL（pj-img の公開 URL の形だけ）。 */
export function lpImgUrlOk(u) {
  return /^https:\/\/[A-Za-z0-9.-]+\/i\/\d{8}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(String(u || ""));
}
/* 8.233「card stale」：出ている会員カードのうち、Amazon の値段の日時（mw_amz.price_at）が
   ⚙「データが古いとみなす日数」（gdOldDays）より古く、値動き・ライバル・赤字にならない売値・総合の札が消えている枚数（読むだけ・件数だけ）。
   カードの行は**組み立てたとき**（送った・書き換えた日時＝ at と edited_at の新しい方）の古さで決まる。 */
export function cardStaleArg(v) {
  return /^\s*card\s+stale\s*$/i.test(String(v || ""));
}
export function cardStaleSql(days) {
  const d = Math.max(0, Number(days) || 14);
  const rend = "(CASE WHEN COALESCE(p.edited_at,'') > p.at THEN p.edited_at ELSE p.at END)";
  const pa = "NULLIF(a.price_at,'')";
  const ageR = "(julianday(" + rend + ") - julianday(" + pa + "))";
  const ageN = "(julianday('now') - julianday(" + pa + "))";
  const live = "FROM sub_post p LEFT JOIN mw_amz a ON a.jan = p.jan WHERE COALESCE(p.msg_id,'') <> '' AND p.off_at IS NULL";
  return {
    sum: "SELECT COUNT(*) AS n, SUM(CASE WHEN p.sold_out=1 THEN 1 ELSE 0 END) AS sold_out, "
      + "SUM(CASE WHEN " + pa + " IS NULL THEN 1 ELSE 0 END) AS no_at, "
      + "SUM(CASE WHEN " + pa + " IS NULL OR " + ageR + " > " + d + " THEN 1 ELSE 0 END) AS gone_now, "
      + "SUM(CASE WHEN (" + pa + " IS NULL OR " + ageR + " > " + d + ") AND p.sold_out=0 THEN 1 ELSE 0 END) AS gone_sale, "
      + "SUM(CASE WHEN " + pa + " IS NULL OR " + ageN + " > " + d + " THEN 1 ELSE 0 END) AS gone_next, "
      + "SUM(CASE WHEN " + pa + " IS NOT NULL AND " + ageN + " > " + (d - 3) + " AND " + ageN + " <= " + d + " THEN 1 ELSE 0 END) AS soon3, "
      + "COUNT(DISTINCT p.jan) AS jans, "
      + "COUNT(DISTINCT CASE WHEN " + pa + " IS NULL OR " + ageN + " > " + d + " THEN p.jan END) AS jans_old, "
      + "COUNT(DISTINCT CASE WHEN (" + pa + " IS NULL OR " + ageN + " > " + d + ") AND COALESCE(a.asin,'') = '' THEN p.jan END) AS jans_no_asin "
      + live,
    plan: "SELECT p.plan AS plan, COUNT(*) AS n, SUM(CASE WHEN " + pa + " IS NULL OR " + ageR + " > " + d + " THEN 1 ELSE 0 END) AS gone "
      + live + " GROUP BY p.plan ORDER BY p.plan",
    age: "SELECT CASE WHEN " + pa + " IS NULL THEN 'z_none' WHEN " + ageN + " <= 1 THEN 'a_1' WHEN " + ageN + " <= 3 THEN 'b_3' WHEN " + ageN + " <= 7 THEN 'c_7' "
      + "WHEN " + ageN + " <= " + d + " THEN 'd_" + d + "' WHEN " + ageN + " <= 30 THEN 'e_30' WHEN " + ageN + " <= 60 THEN 'f_60' ELSE 'g_more' END AS b, "
      + "COUNT(DISTINCT p.jan) AS jans, COUNT(*) AS cards " + live + " GROUP BY b ORDER BY b",
    rend: "SELECT CASE WHEN julianday('now') - julianday(" + rend + ") <= 1 THEN 'a_1' WHEN julianday('now') - julianday(" + rend + ") <= 7 THEN 'b_7' "
      + "WHEN julianday('now') - julianday(" + rend + ") <= 30 THEN 'c_30' ELSE 'd_more' END AS b, COUNT(*) AS cards " + live + " GROUP BY b ORDER BY b",
  };
}
/* 鍵の文字だけ通す（公開鍵は base64 の SPKI DER）。 */
export function competeArg(v) {
  const m = /^\s*compete\s+(dump|send|apply|prio|sales|fin|lp|mwcost|title|titlelook|amcdset|runs)\s+([A-Za-z0-9+\/=_-]+)\s*$/i.exec(String(v || ""));
  return m ? { op: m[1].toLowerCase(), arg: m[2] } : null;
}
/* 送るときの鍵。秘密の値から一方向に作る（元の値は戻せない）。 */
export function competeKey(secret) {
  if (!secret) return null;
  return crypto.createHmac("sha256", String(secret)).update("pj-compete-v1").digest();
}
/* 公開鍵で暗号化（AES-256-GCM の鍵を RSA-OAEP-SHA256 で包む）。返すのは base64 の1本。 */
export function competeSeal(obj, pubB64) {
  const pub = crypto.createPublicKey({ key: Buffer.from(pubB64, "base64"), format: "der", type: "spki" });
  const k = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), "utf8"))), c.final()]);
  const wrap = crypto.publicEncrypt({ key: pub, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, k);
  const len = Buffer.alloc(2); len.writeUInt16BE(wrap.length);
  return Buffer.concat([len, wrap, iv, c.getAuthTag(), body]).toString("base64");
}
/* 秘密の鍵で開く（手元で使う・テスト用）。 */
export function competeUnseal(b64, privPem) {
  const b = Buffer.from(b64, "base64"), n = b.readUInt16BE(0);
  const k = crypto.privateDecrypt({ key: privPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, b.subarray(2, 2 + n));
  const iv = b.subarray(2 + n, 14 + n), tag = b.subarray(14 + n, 30 + n);
  const d = crypto.createDecipheriv("aes-256-gcm", k, iv); d.setAuthTag(tag);
  return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(30 + n)), d.final()])).toString("utf8"));
}
/* 共通鍵（competeKey）で包む／開く。 */
export function competeBox(obj, key) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(obj), "utf8"))), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function competeOpen(b64, key) {
  const b = Buffer.from(String(b64 || "").replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])).toString("utf8"));
}
/* 暗号文をログに出す形（1行 4000字・印つき）。 */
export function competeLines(b64) {
  const out = ["COMPETE-BEGIN " + b64.length];
  for (let i = 0; i < b64.length; i += 4000) out.push("COMPETE " + b64.slice(i, i + 4000));
  out.push("COMPETE-END");
  return out;
}
/* Discord に送る文を取り出す（多すぎ・長すぎは切る）。 */
export function competeMsgs(o) {
  const ms = (o && Array.isArray(o.msgs)) ? o.msgs : [];
  return ms.slice(0, 60).map((m) => String(m || "").replace(/@(everyone|here)/g, "＠$1").slice(0, 1990)).filter(Boolean);
}
/* 8.225（カジの決定・12/14）「compete prio <暗号文>」：候補（MW で買える品）を作業 PC の無在庫出品で先に出す。
   暗号文（send と同じ鍵）の中は { prio:[{ jan, total }] , days }。total は相手の売値（送料込みの総額$）。
   D1 の sync_state「mw.prio」に置くだけ（eBay には書かない）。ログに出すのは件数だけ。
   ・jan は8桁か13桁の数字だけ・total は 1〜5000 の数・500件まで・同じ JAN は後のほう
   ・days（既定 14・1〜60）たったら画面は使わない（古い相手の売値で出さない） */
export const MW_PRIO_KEY = "mw.prio";
export function competePrioOf(o, nowIso) {
  const rows = (o && Array.isArray(o.prio)) ? o.prio : [];
  const by = {};
  for (const x of rows) {
    const jan = String((x && x.jan) || "").replace(/\D/g, "");
    const total = Math.round(Number(x && x.total) * 100) / 100;
    if (!/^(\d{8}|\d{13})$/.test(jan) || !(total >= 1 && total <= 5000)) continue;
    by[jan] = total;
  }
  const jans = Object.keys(by).slice(0, 500);
  let days = Math.floor(Number(o && o.days) || 14);
  if (!(days >= 1 && days <= 60)) days = 14;
  const at = String(nowIso || new Date().toISOString());
  const until = new Date(Date.parse(at) + days * 86400000).toISOString();
  return { at: at, until: until, rows: jans.map((j) => ({ jan: j, total: by[j] })) };
}
/* 8.230「compete fin <暗号文>」：売上明細を読む Amazon の注文番号（暗号文の中だけ・ログには件数だけ）。 */
export const AMZ_FIN_KICK = "amz.fin.kick";
export function competeFinOf(o, nowIso) {
  const ids = [];
  for (const x of ((o && Array.isArray(o.orders)) ? o.orders : [])) {
    const id = String(x || "").trim();
    if (/^\d{3}-\d{7}-\d{7}$/.test(id) && ids.indexOf(id) < 0) ids.push(id);
  }
  return { at: String(nowIso || new Date().toISOString()), ids: ids.slice(0, 60), i: 0, rows: [] };
}
export function competeFinSql(v) {
  const t = String(v.at).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('" + AMZ_FIN_KICK + "','"
    + JSON.stringify(v).replace(/'/g, "''") + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
export function competePrioSql(v) {
  const t = String(v.at).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('" + MW_PRIO_KEY + "','"
    + JSON.stringify(v).replace(/'/g, "''") + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}

/* 12/27（カジの依頼）「compete title <暗号文>」：出品中の品の英題と出品文の見出しだけを直す予定を D1 に置く（ログは件数だけ）。
   暗号文（send と同じ鍵）の中は { mode:'look'|'fix', rows:[{ id, old, new }] }。
   ・id は 9〜13桁の数字・old は今の英題（控え）・new は新しい英題（80字まで。fix では必須）・20件まで・同じ id は後のほう
   pj-sync の15分ごとの回が GetItem で読み直し、控えと同じときだけ直す（look は読むだけ）。
   「compete titlelook <公開鍵>」：結果（title.fix.last）を暗号化して出す。 */
export const TITLE_FIX_KICK = "title.fix.kick", TITLE_FIX_LAST = "title.fix.last";
const ctOk = (s) => typeof s === "string" && s.trim() === s && s.length > 0 && !/[\u0000-\u001f\u007f]/.test(s);
export function competeTitleOf(o, nowIso) {
  const mode = (o && o.mode === "fix") ? "fix" : "look";
  const by = {}, bad = [];
  for (const x of ((o && Array.isArray(o.rows)) ? o.rows : [])) {
    const id = String((x && x.id) || "");
    const n = Array.from(String((x && x.new) || "")).length;
    if (!/^\d{9,13}$/.test(id) || !ctOk(x.old) || x.old.length > 200
        || (mode === "fix" && !ctOk(x.new)) || (x.new != null && x.new !== "" && (!ctOk(x.new) || n > 80))) { bad.push(id.slice(-4)); continue; }
    by[id] = { id: id, old: x.old, new: String(x.new || "") };
  }
  return { at: String(nowIso || new Date().toISOString()), mode: mode, rows: Object.keys(by).slice(0, 20).map((k) => by[k]), bad: bad, i: 0 };
}
export function competeTitleSql(v) {
  const t = String(v.at).replace(/[^0-9TZ:.\-]/g, "");
  return "INSERT INTO sync_state (k,v,updated_at) VALUES ('" + TITLE_FIX_KICK + "','"
    + JSON.stringify({ at: v.at, mode: v.mode, rows: v.rows, i: 0 }).replace(/'/g, "''") + "','" + t + "') "
    + "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at";
}
/* 12/28（カジの依頼）「compete amcdset <暗号文>」：⚙「CD の Artist」（mwCdArtist）と「amiibo・CD で出す品」（mwPickJans）に行を足す・直す。
   暗号文の中は { artist:[{ jan, name }], pick:[{ jan, ok, title, specs:{ 項目:値 } }] }。同じ JAN の行だけ置き換え、ほかの行と⚙のほかの値は変えない。
   ログは件数だけ（JAN と名前は出さない）。返り { settings の新しい値, sql } か { err }。 */
const amcdLine = (text, jan, line) => {
  const a = String(text || "").split(/\r?\n/).filter((x) => x.trim() && x.replace(/^\s*(\d{13}).*$/, "$1") !== jan);
  return a.concat([line]).join("\n");
};
export function competeAmcdSet(o, stateV, nowIso) {
  let cur = null;
  try { cur = JSON.parse(String(stateV || "")); } catch (e) { cur = null; }
  if (!cur || !cur.settings || !cur.at) return { err: "⚙を読めませんでした" };
  const st = cur.settings, before = { mwCdArtist: st.mwCdArtist === undefined ? null : st.mwCdArtist, mwPickJans: st.mwPickJans === undefined ? null : st.mwPickJans };
  let art = String(st.mwCdArtist || ""), pk = String(st.mwPickJans || ""), na = 0, np = 0, bad = 0;
  for (const x of ((o && Array.isArray(o.artist)) ? o.artist : [])) {
    const j = String((x && x.jan) || ""), n = String((x && x.name) || "").trim();
    if (!/^\d{13}$/.test(j) || !/^[\x20-\x7e]{1,60}$/.test(n)) { bad++; continue; }
    art = amcdLine(art, j, j + "," + n); na++;
  }
  for (const x of ((o && Array.isArray(o.pick)) ? o.pick : [])) {
    const j = String((x && x.jan) || "");
    const t = String((x && x.title) || ""), sp = Object.entries((x && x.specs) || {}).map((e) => e[0] + "=" + e[1]);
    if (!/^\d{13}$/.test(j) || t.length > 80 || [t].concat(sp).some((v) => !/^[\x20-\x7b\x7d\x7e]*$/.test(v))) { bad++; continue; }
    pk = amcdLine(pk, j, [j + (x.ok === true ? ",OK" : "")].concat(t || sp.length ? [t] : [], sp).join("|")); np++;
  }
  if (bad) return { err: "形が合わない行が " + bad + "件あるので、何も変えませんでした" };
  if (!na && !np) return { err: "足す行がありません" };
  const now = String(nowIso || new Date().toISOString()), at = cur.at > now ? cur.at : now;
  const after = {}; if (na) after.mwCdArtist = art; if (np) after.mwPickJans = pk;
  const b2 = {}; for (const k of Object.keys(after)) b2[k] = before[k];
  const s = (v) => "'" + String(v).replace(/'/g, "''") + "'";
  /* 読んだあとに⚙が変わっていたら（at が違えば）書かない。 */
  const sql = "UPDATE sync_state SET v=json_set(v,'$.at'," + s(at) + Object.keys(after).map((k) => ",'$.settings." + k + "'," + s(after[k])).join("")
    + "), updated_at=" + s(now) + " WHERE k='ui.settings' AND json_extract(v,'$.at')=" + s(cur.at)
    + "; INSERT INTO settings_log (at,role,keys_n,keys,before_json,after_json,created_at) SELECT " + s(now) + ",'pj-sync'," + Object.keys(after).length + "," + s(Object.keys(after).join(","))
    + "," + s(JSON.stringify(b2)) + "," + s(JSON.stringify(after)) + "," + s(now) + " WHERE (SELECT updated_at FROM sync_state WHERE k='ui.settings')=" + s(now) + ";";
  return { at: at, na: na, np: np, after: after, sql: sql };
}
export const COMPETE_TITLE_SQL = "SELECT k, v, updated_at FROM sync_state WHERE k IN ('" + TITLE_FIX_KICK + "','" + TITLE_FIX_LAST + "')";
/* 8.257「compete runs <公開鍵>」：直近12時間の実行の記録（種類・始まり・かかった時間・エラー・メモ）と、1日の回ごとの件数。読むだけ・暗号化して出す。 */
export function competeRunsSql(now) {
  const ago = (h) => new Date((now || Date.now()) - h * 3600000).toISOString();
  return { runs: "SELECT kind, started_at, finished_at, elapsed_ms, subrequests, errors, substr(COALESCE(note,''),1,600) AS note FROM sync_runs WHERE started_at >= '" + ago(12) + "' ORDER BY id DESC LIMIT 1500",
    days: "SELECT substr(started_at,1,10) AS d, kind, COUNT(*) AS n, MAX(elapsed_ms) AS mx FROM sync_runs WHERE started_at >= '" + ago(96) + "' AND kind IN ('orders','phaseb','soldkeep','mw-csv','pics-scan','inventory') GROUP BY 1,2",
    so: "SELECT * FROM sold_out ORDER BY asin LIMIT 1000", jan: "SELECT k, v, updated_at FROM sync_state WHERE k='so.jan'" };
}
