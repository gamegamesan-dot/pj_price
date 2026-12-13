/*
 * pj_price 専用 英語タイトル補助（Cloudflare Worker）
 * ------------------------------------------------------------
 * 目的: JANコードから、eBay向けの「英語の商品名（english_name）」だけを特定する。
 *       タイトルの組み立ては pj_price 側の buildGameTitle() が行う。
 *       この Worker はタイトル文字列を作らない（書式を2か所に持たない）。
 *
 * 既存の proxy/（商品名パース）・proxy-img/（画像）とは別 Worker にしてある。
 * 用途ごとに分け、片方の障害や誤設定をもう片方へ波及させない。
 *
 * Secrets / バインディング（値はリポジトリに書かない。wrangler secret put で登録）:
 *   PJ_ACCESS_KEY           … pj_price から送る共有キー（ヘッダー X-PJ-Key・管理者）
 *   STAFF_KEY               … 作業者用のキー（英題生成は作業者も使える。7.40）
 *   EBAY_CLIENT_ID / EBAY_CLIENT_SECRET
 *   LWA_CLIENT_ID / LWA_CLIENT_SECRET
 *   SPAPI_REFRESH_TOKEN_FE  … 日本（FE）
 *   SPAPI_REFRESH_TOKEN_NA  … 米国（NA）。未登録なら米国照会はスキップする
 *   ANTHROPIC_API_KEY
 *   KV TITLE_CACHE          … 生成結果・アクセストークンのキャッシュ
 *
 * エンドポイント:
 *   POST /titles         … ゲーム。english_name だけを返す。最大20件
 *   POST /figure-titles  … フィギュア。5項目（brand/series/chara/variant/line）を返す
 *   POST /photo-id       … 8.205 JAN の無いプライズ品。箱の写真から読めた内容（日本語の商品名・メーカーなど）と
 *                           /figure-titles と同じ5項目、eBay の似た出品（searchByImage）を返す。決めるのは人
 *
 * 悪用対策:
 *   - CORS は pj_price の Pages オリジンに限定し、X-PJ-Key が一致しなければ401
 *   - モデル / system プロンプト / max_tokens をサーバ側で固定（汎用プロキシにしない）
 *   - 1リクエスト20件・同時4並列・入力長上限でコストの上限を抑える
 */

const ALLOW_ORIGIN = "https://gamegamesan-dot.github.io"; // pj_price の公開元
const MODEL = "claude-haiku-4-5-20251001";
const MAX_ITEMS = 20;        // 1リクエストあたり（仕様3.2）
const CONCURRENCY = 4;       // 1件ずつの処理の並列数（仕様3.4）
const MAX_TOKENS = 200;      // english_name のJSONに十分
const MAX_JA = 200;          // 日本語名の長さ上限（文字）
const MAX_CANDIDATES = 5;    // 画面に返す候補の数
const EBAY_LIMIT = 20;       // Browse API の取得件数
const CACHE_TTL = 90 * 24 * 60 * 60;   // 生成結果は90日（仕様3.8）
/* 8.205 写真から商品を特定する（POST /photo-id）。モデルは別の定数（まずは今と同じモデル）。 */
const PHOTO_MODEL = MODEL;
const PHOTO_MAX_IMAGES = 2;            // 箱の正面＋側面
const PHOTO_MAX_B64 = 1500000;         // 1枚の base64 の長さの上限（長い辺 1024px の JPEG なら数百KB）
const PHOTO_MAX_TOKENS = 1200;
const PHOTO_EBAY_LIMIT = 10;           // 似た出品の上位10件
const PHOTO_CACHE_TTL = 30 * 24 * 60 * 60;
const PHOTO_CACHE_VER = "photo:v1:";

const MP_NA = "ATVPDKIKX0DER";   // amazon.com
const MP_FE = "A1VC38T7YXB528";  // amazon.co.jp

/* 機種名。タイトル組み立ては pj_price 側だが、候補から機種名を取り除くために使う。
   pj_price 側の PLATFORMS（機種の変換表）と同じ綴りを並べておく。 */
const PLATFORM_WORDS = [
  "Nintendo Switch 2", "Switch 2", "Nintendo Switch", "Switch",
  "PlayStation 5", "PlayStation5", "PS5",
  "PlayStation 4", "PlayStation4", "PS4",
  "PlayStation 3", "PlayStation3", "PS3",
  "PlayStation 2", "PlayStation2", "PS2",
  "PlayStation Vita", "PS Vita", "PSVita", "Vita",
  "PlayStation Portable", "PSP",
  "Nintendo 3DS", "3DS", "Nintendo DS", "DS",
  "Xbox One", "XboxOne",
];

/* 候補タイトルから機種を読み取るための表。上から順に見るので、
   Switch 2 → Switch、PS Vita → PS のように長い綴りを先に並べる。
   pj_price から届く platform の綴りも同じ関数で正規化する。 */
const PLATFORM_KEYS = [
  ["switch2", /\b(nintendo\s+)?switch\s*2\b|スイッチ\s*2|ニンテンドー\s*スイッチ\s*2/i],
  ["switch",  /\b(nintendo\s+)?switch\b|ニンテンドー\s*スイッチ|スイッチ/i],
  ["psvita",  /\b(playstation\s*vita|ps\s*vita|psvita|vita)\b|プレイステーション\s*[・]?\s*ヴィータ|プレステ\s*ヴィータ/i],
  ["psp",     /\b(playstation\s*portable|psp)\b|プレイステーション\s*[・]?\s*ポータブル/i],
  ["ps5",     /\b(playstation\s*5|ps\s*5|ps5)\b|プレイステーション\s*5/i],
  ["ps4",     /\b(playstation\s*4|ps\s*4|ps4)\b|プレイステーション\s*4/i],
  ["ps3",     /\b(playstation\s*3|ps\s*3|ps3)\b|プレイステーション\s*3/i],
  ["ps2",     /\b(playstation\s*2|ps\s*2|ps2)\b|プレイステーション\s*2/i],
  ["3ds",     /\b(nintendo\s*)?3ds\b|ニンテンドー\s*3ds/i],
  ["ds",      /\b(nintendo\s*)?ds\b|ニンテンドー\s*ds/i],
  ["xboxone", /\bxbox\s*one\b|エックスボックス\s*ワン/i],
];
/* 上の表に無い機種。候補が別商品だと見抜くために読めるようにしておく。
   2026-10-09：pj_price 側が「対象外機種」をやめ、どの機種でも英題を作るように
   なったので、ドリームキャスト・セガサターン・ゲームキューブも読めるようにした
   （ここに無いと機種違いの候補を落とせない）。 */
const OTHER_PLATFORM_KEYS = [
  ["wiiu",   /\bwii\s*u\b/i],
  ["wii",    /\bwii\b|ウィー/i],
  ["xbox360",/\bxbox\s*360\b/i],
  ["xbox",   /\bxbox\b|エックスボックス/i],
  ["gba",    /\bgame\s*boy\s*advance\b|\bgba\b/i],
  // PS1 は eBay の推奨値が "Sony PlayStation"（数字なし）。2以降と取り違えない
  ["ps1",    /\b(playstation\s*1|ps\s*one|psone|ps1)\b|\bsony\s+playstation\b(?!\s*\d)/i],
  ["dc",     /\bdreamcast\b|ドリームキャスト/i],
  ["ss",     /\b(sega\s*)?saturn\b|セガサターン|サターン/i],
  ["gc",     /\b(nintendo\s*)?game\s*cube\b|ゲームキューブ/i],
];
const ALL_PLATFORM_KEYS = PLATFORM_KEYS.concat(OTHER_PLATFORM_KEYS);

// 文字列に出てくる機種をすべて返す（見つからなければ空配列）
function platformsIn(text) {
  const t = String(text || "");
  const found = [];
  for (const [key, re] of ALL_PLATFORM_KEYS) {
    if (re.test(t)) {
      // switch2 が当たったら switch は数えない（同じ綴りを二重に数えないため）
      if (key === "switch" && found.includes("switch2")) continue;
      if (key === "ds" && found.includes("3ds")) continue;
      if (key === "wii" && found.includes("wiiu")) continue;
      if (key === "xbox" && (found.includes("xboxone") || found.includes("xbox360"))) continue;
      if (key === "xbox360" && found.includes("xboxone")) continue;
      found.push(key);
    }
  }
  return found;
}
// pj_price から届く platform を1つのキーにする
function platformKey(text) {
  const f = platformsIn(text);
  return f.length ? f[0] : "";
}

/* セット・まとめ売りの見分け。ja_title がセットでない限り、
   セット品の候補は別商品として落とす。 */
const SET_EN = /(\+|\bset\s+of\b|\bsets?\b|\bbundle[ds]?\b|\bx\s?[2-9]\b|\b[2-9]\s*(games?|titles?|pack)\b|\blot\s*(of)?\b|\bcombo\b|\bdouble\s*pack\b)/i;
const SET_JA = /(セット|まとめ|同梱|[2-9２-９]\s*本|＋|\+)/;

/* 全角ローマ数字を半角のローマ字に直す（Ⅲ → III）。
   せどりすとの和名に混ざるため、AIへ渡す前に正規化する。 */
const ROMAN = ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"];
function normRoman(s) {
  return String(s || "")
    .replace(/[\u2160-\u216B]/g, (c) => ROMAN[c.charCodeAt(0) - 0x2160])
    .replace(/[\u2170-\u217B]/g, (c) => ROMAN[c.charCodeAt(0) - 0x2170]);
}

/* 禁止語（仕様4章）。english_name に混ざっていたら取り除き、status は review にする。
   言語対応の表記は手動でのみ追加する方針なので、ここでは必ず落とす。 */
const BANNED = [
  /\bEnglish(\s+(Supported|Subtitle|Subtitles|Version|Language|Text))?\b/gi,
  /\bMulti[-\s_]?lingual\b/gi,
  /\bMulti[-\s_]?language[ds]?\b/gi,
  /\bMulti[-\s_]?lang\b/gi,
  /\bEng\s*(Sub|Subs|Supported)\b/gi,
  /\bRegion[-\s]?Free\b/gi,
  /\bRare\b/gi,
  /L@@K/gi,
  /\bNew\s+Sealed\b/gi,
  /\bJapan(ese)?\s+(Import|Version|Ver\.?)/gi,   // 「Ver.」の点まで消す
  /\bImport\b/gi,
  /\bUsed\b/gi,
  /* セラーの飾りの「!!!」「*」だけ落とす。単語にくっついた「!」は作品名の
     一部のことがあるので残す（Haikyu!! を Haikyu にしない）。
     「*」は作品名に使われないので、単語にくっついていても末尾なら落とす。 */
  /(^|\s)[!*]+(?=\s|$)/g,
  /\*+$/g,
];

function corsHeaders(origin) {
  // 許可オリジンのみ返す（未知オリジンには ACAO を付けない）
  const h = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, x-pj-key",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (origin === ALLOW_ORIGIN) h["Access-Control-Allow-Origin"] = ALLOW_ORIGIN;
  return h;
}

function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...corsHeaders(origin) },
  });
}

/* ---- キーの役割（7.40）----
   admin … PJ_ACCESS_KEY（いままでのキー）／staff … STAFF_KEY（作業者用）。
   英題の生成は**どちらでも使える**（作業者の仕事なので）。
   キーは定数時間で照合する。 */
function eqKey(a, b) {
  const x = String(a || ""), y = String(b || "");
  if (!x || !y || x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
function keyRole(request, env) {
  const a = request.headers.get("X-PJ-Key") || "";
  if (eqKey(a, env.PJ_ACCESS_KEY)) return "admin";
  if (eqKey(a, env.STAFF_KEY)) return "staff";
  return "";
}
function authorized(request, env) { return keyRole(request, env) !== ""; }

/* ---- JAN（EAN-13 / EAN-8）の検証（仕様3.4-1） ---- */
function validJan(jan) {
  const s = String(jan || "").trim();
  if (!/^\d{13}$/.test(s) && !/^\d{8}$/.test(s)) return false;
  // チェックディジット: 右から2桁目以降に 3,1,3,1… を掛けた和の10の補数
  let sum = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const d = s.charCodeAt(s.length - 2 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === s.charCodeAt(s.length - 1) - 48;
}

/* ---- 文字の正規化（仕様4章の「半角英数字と一般的な記号のみ」） ---- */
function cleanName(s) {
  let t = String(s || "");
  // 全角英数字・全角スペースを半角へ寄せてから、残った全角・絵文字を落とす
  t = t.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  t = t.replace(/　/g, " ");
  // 活字の約物はASCIIへ置き換える（落とすと AKIBA'S が AKIBA S になる）
  t = t.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"')
       .replace(/[‐-―−]/g, "-").replace(/…/g, "...");
  // 残った全角・絵文字を落とす
  t = t.replace(/[^\x20-\x7E]/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

// 禁止語と機種名を取り除く。取り除いたものがあれば true を返す（status を review にする）
function stripExtras(name, opt) {
  let t = String(name || ""), hit = false;
  for (const re of BANNED) {
    if (re.test(t)) { hit = true; t = t.replace(re, " "); }
    re.lastIndex = 0;
  }
  // 機種名の除去はゲームだけ。フィギュアの名前から DS や GB を削ると壊れる。
  if (opt && opt.keepPlatform === true) {
    t = t.replace(/\s+/g, " ").replace(/^[\s\-–—:|/,]+|[\s\-–—:|/,]+$/g, "").trim();
    return { name: t, stripped: hit };
  }
  for (const w of PLATFORM_WORDS) {
    const re = new RegExp("(^|[\\s\\[\\(\\-])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[\\s\\]\\)\\-])", "gi");
    if (re.test(t)) { hit = true; t = t.replace(re, " "); }
  }
  // 記号だけが残った端を整える
  t = t.replace(/\s+/g, " ").replace(/^[\s\-–—:|/,]+|[\s\-–—:|/,]+$/g, "").trim();
  return { name: t, stripped: hit };
}

/* 候補の事前フィルタ（コード側）。
   商品の特定は ja_title と platform を正とし、eBay候補は英語表記の参考にだけ使う。
   gtin検索でも別商品が混ざるため、明らかに違うものはAIへ渡す前に落とす。 */
function filterCandidates(titles, item) {
  const want = platformKey(item.platform);
  const jaSet = SET_JA.test(String(item.ja_title || ""));
  const kept = [], dropped = [];
  for (const t of titles) {
    const found = platformsIn(t);
    // 入力と違う機種しか書かれていない候補は別商品
    if (want && found.length && !found.includes(want)) {
      dropped.push([t, "機種違い(" + found.join("/") + ")"]);
      continue;
    }
    // セット・まとめ売りは、元がセットでない限り別商品
    if (!jaSet && SET_EN.test(t)) {
      dropped.push([t, "セット品"]);
      continue;
    }
    kept.push(t);
  }
  return { kept, dropped };
}

/* english_name と同じ中身の候補がいくつあるか。
   記号と大小文字を落として突き合わせる（「2件以上が一致」の判定に使う）。 */
function looseKey(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function agreeCount(name, titles) {
  const k = looseKey(name);
  if (k.length < 4) return 0;
  return titles.filter((t) => looseKey(t).includes(k)).length;
}

/* ---- eBay Browse API ---- */
async function ebayToken(env) {
  const cached = await env.TITLE_CACHE.get("ebay:token");
  if (cached) return cached;
  const basic = btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`);
  const resp = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: {
      "Authorization": `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=" + encodeURIComponent("https://api.ebay.com/oauth/api_scope"),
  });
  if (!resp.ok) throw new Error("ebay_token_" + resp.status);
  const d = await resp.json();
  // 期限の少し手前まで保存する（仕様3.4-3）
  const ttl = Math.max(60, (d.expires_in || 7200) - 300);
  await env.TITLE_CACHE.put("ebay:token", d.access_token, { expirationTtl: ttl });
  return d.access_token;
}

async function ebaySearch(env, params, log) {
  const token = await ebayToken(env);
  const url = "https://api.ebay.com/buy/browse/v1/item_summary/search?" + params;
  const resp = await fetch(url, {
    headers: {
      "Authorization": `Bearer ${token}`,
      "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
    },
  });
  log.push(`ebay ${params.split("&")[0]} -> ${resp.status}`);
  if (!resp.ok) return [];
  const d = await resp.json();
  return (d.itemSummaries || []).map((x) => x.title).filter(Boolean);
}

// gtin検索が0件なら、JANをそのままキーワード検索する（決定事項）
async function ebayCandidates(env, jan, log) {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return { titles: [], via: "" };
  try {
    let titles = await ebaySearch(env, `gtin=${encodeURIComponent(jan)}&limit=${EBAY_LIMIT}`, log);
    if (titles.length) return { titles, via: "gtin" };
    titles = await ebaySearch(env, `q=${encodeURIComponent(jan)}&limit=${EBAY_LIMIT}`, log);
    return { titles, via: titles.length ? "q" : "" };
  } catch (e) {
    log.push("ebay_error " + e.message);
    return { titles: [], via: "" };
  }
}

/* ---- Amazon SP-API（Catalog Items 2022-04-01） ---- */
async function lwaToken(env, refresh, cacheKey) {
  const cached = await env.TITLE_CACHE.get(cacheKey);
  if (cached) return cached;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refresh,
    client_id: env.LWA_CLIENT_ID,
    client_secret: env.LWA_CLIENT_SECRET,
  });
  const resp = await fetch("https://api.amazon.com/auth/o2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!resp.ok) throw new Error("lwa_" + resp.status);
  const d = await resp.json();
  const ttl = Math.max(60, (d.expires_in || 3600) - 300);
  await env.TITLE_CACHE.put(cacheKey, d.access_token, { expirationTtl: ttl });
  return d.access_token;
}

// SigV4 署名は不要（LWAのアクセストークンのみ）
/* Catalog Items の中から機種を読み取る。
   属性 → 商品名 → ブラウズ分類の順に見て、最初に当たったキーを返す。 */
function spPlatformKey(it) {
  const texts = [];
  const at = it.attributes || {};
  ["platform", "hardware_platform", "video_game_platform", "compatible_devices"].forEach((k) => {
    (at[k] || []).forEach((x) => { if (x && typeof x.value === "string") texts.push(x.value); });
  });
  (it.summaries || []).forEach((sm) => {
    if (sm.browseClassification && sm.browseClassification.displayName)
      texts.push(sm.browseClassification.displayName);
    if (sm.itemName) texts.push(sm.itemName);
  });
  for (const t of texts) {
    const f = platformsIn(t);
    if (f.length) return f[0];
  }
  return "";
}
/* SP-API は呼び出し頻度の上限が厳しく、QuotaExceeded（429）が返る。
   ・呼び出しの間隔を最低 SP_MIN_GAP ミリ秒あける（同じ isolate 内で直列化）
   ・429 と QuotaExceeded は指数バックオフで最大 SP_RETRY 回まで待って再試行
   それでも駄目な行は通信エラーとして返し、pj_price 側の再送に任せる。 */
const SP_MIN_GAP = 350;        // 呼び出しの最短間隔
const SP_RETRY = 3;            // 再試行の回数
const SP_BACKOFF = [700, 1500, 3000];
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
let spChain = Promise.resolve(), spLast = 0;
function spSlot() {
  spChain = spChain.then(async () => {
    const wait = spLast + SP_MIN_GAP - Date.now();
    if (wait > 0) await sleep(wait);
    spLast = Date.now();
  }).catch(() => {});
  return spChain;
}
function isQuota(status, body) {
  return status === 429 || /QuotaExceeded|TooManyRequests/i.test(String(body || ""));
}
// 戻りは { ok, status, body, quota }。quota は再試行しても上限だったとき true。
async function spFetch(url, headers, log, label) {
  for (let i = 0; i <= SP_RETRY; i++) {
    await spSlot();
    let resp, body = "";
    try {
      resp = await fetch(url, { headers: headers });
      body = await resp.text();
    } catch (e) {
      log.push(`${label}_error ${e.message}`);
      return { ok: false, status: 0, body: "", quota: false };
    }
    if (resp.ok) return { ok: true, status: resp.status, body: body, quota: false };
    if (isQuota(resp.status, body) && i < SP_RETRY) {
      log.push(`${label} -> ${resp.status} 上限。${SP_BACKOFF[i]}ms 待って再試行 ${i + 1}/${SP_RETRY}`);
      await sleep(SP_BACKOFF[i]);
      continue;
    }
    log.push(`${label} -> ${resp.status}`);
    return { ok: false, status: resp.status, body: body, quota: isQuota(resp.status, body) };
  }
  return { ok: false, status: 429, body: "", quota: true };
}

// ASIN が分かっていればそちらで引く（JANが商品と結びついていないことがあるため）
async function spCatalog(env, region, jan, log, asin) {
  const na = region === "na";
  const refresh = na ? env.SPAPI_REFRESH_TOKEN_NA : env.SPAPI_REFRESH_TOKEN_FE;
  // 米国は SPAPI_REFRESH_TOKEN_NA が登録されているときだけ動く（仕様3.4-4）
  if (!refresh || !env.LWA_CLIENT_ID || !env.LWA_CLIENT_SECRET) return null;
  const id = String(asin || "").trim() || jan;
  const idType = String(asin || "").trim() ? "ASIN" : "EAN";
  try {
    const token = await lwaToken(env, refresh, `lwa:${region}`);
    const host = na ? "sellingpartnerapi-na.amazon.com" : "sellingpartnerapi-fe.amazon.com";
    const mp = na ? MP_NA : MP_FE;
    const url = `https://${host}/catalog/2022-04-01/items?identifiers=${encodeURIComponent(id)}`
      + `&identifiersType=${idType}&marketplaceIds=${mp}&includedData=summaries,attributes`;
    const r = await spFetch(url, { "x-amz-access-token": token }, log,
                            `spapi_${region} ${idType}=${id}`);
    if (!r.ok) return r.quota ? { quota: true } : null;
    let d = {};
    try { d = JSON.parse(r.body); } catch (e) { return null; }
    const it = (d.items || [])[0];
    if (!it) return null;
    const sm = (it.summaries || [])[0] || {};
    return { title: sm.itemName || "", brand: sm.brand || "", model: sm.modelNumber || "",
             platformKey: spPlatformKey(it) };
  } catch (e) {
    log.push(`spapi_${region}_error ` + e.message);
    return null;
  }
}

/* ---- Claude API（英語名の抽出だけを任せる。組み立てはさせない） ---- */
const SYSTEM = [
  "You identify the official English product name of a Japanese video game.",
  "",
  "The Japanese name and the platform given below ARE the product. Candidate",
  "titles come from other sellers and may be a DIFFERENT product, a different",
  "platform, a bundle, or an accessory. Use them only as a reference for how",
  "the English name is spelled -- never to decide which product this is.",
  "",
  "Output ONLY a JSON object with exactly these keys:",
  '  "english_name", "confidence", "basis", "same_item"',
  '  confidence: "high" | "medium" | "low"',
  '  basis: "ebay" | "amazon_us" | "translation"',
  '  same_item: true only if at least one candidate is clearly the SAME game',
  "             for the SAME platform as the Japanese name given.",
  "",
  "Rules:",
  "- english_name is the GAME NAME ONLY.",
  "- Prefer the official English release title when it appears in the candidates",
  "  AND that candidate is the same product. If the candidates are a different",
  '  game, ignore them, translate the Japanese name, and set same_item to false.',
  "- Never merge two products into one name. If a candidate is a set or bundle,",
  "  do not copy the set wording.",
  "- Remove from it: console/platform names, region or import wording (Japan,",
  "  Japanese, Import, Ver., Version), condition wording (New, Sealed, Used,",
  "  CIB, Complete), seller decoration (Rare, L@@K, Fast Shipping, Free Ship,",
  "  exclamation marks) and shop names.",
  "- Never mention language support (English, Multi-language, Region Free).",
  "- If no candidate is usable, translate/romanize the Japanese name into the",
  '  form collectors search for, and set confidence to "low" and basis to',
  '  "translation".',
  "- Use only ASCII letters, digits and ordinary punctuation.",
  "- Do NOT output any text, code fences, or comments outside the JSON object.",
].join("\n");

async function askClaude(env, item, ebayTitles, us, jp, log) {
  const lines = [
    `Japanese name: ${item.ja_title || "(none)"}`,
    `Platform: ${item.platform || "(unknown)"}`,
    `eBay candidate titles:\n${ebayTitles.length ? ebayTitles.map((t) => "- " + t).join("\n") : "- (none)"}`,
    `Amazon US name: ${us && us.title ? us.title : "(none)"}`,
    `Amazon JP name: ${jp && jp.title ? jp.title : "(none)"}`,
  ].join("\n\n");
  let resp;
  try {
    resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM,
        messages: [{ role: "user", content: lines }],
      }),
    });
  } catch (e) {
    log.push("claude_unreachable");
    return null;
  }
  log.push("claude -> " + resp.status);
  if (!resp.ok) return null;
  let data;
  try { data = await resp.json(); } catch (e) { return null; }
  if (data && data.stop_reason === "refusal") return null;
  let out = "";
  for (const blk of (data.content || []))
    if (blk.type === "text" && blk.text) { out = blk.text; break; }
  let obj = null;
  try { obj = JSON.parse(out); } catch (e) {
    const m = out && out.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch (e2) {} }
  }
  if (!obj || typeof obj.english_name !== "string") return null;
  return {
    english_name: obj.english_name,
    confidence: ["high", "medium", "low"].includes(obj.confidence) ? obj.confidence : "low",
    basis: ["ebay", "amazon_us", "translation"].includes(obj.basis) ? obj.basis : "translation",
    same_item: obj.same_item === true,
  };
}

/* =================== フィギュア（POST /figure-titles） ===================
   返すのは5項目（brand/series/chara/variant/line）だけ。タイトルの組み立ては
   pj_price 側の figTitleFrom() が行う（書式を2か所に持たない）。 */

// ASIN。10桁の英数字（B0… のほか ISBN-10 もある）
function validAsin(a) { return /^[A-Z0-9]{10}$/i.test(String(a || "").trim()); }

/* ブランドの正規化。pj_price の CSV_BRAND と同じ表記に揃える。
   大文字小文字は区別しない。 */
const FIG_BRAND = [
  /* 8.76（カジの報告）エイベックス・ピクチャーズが「A-Pictures」になっていた
     （別の会社の名前に寄ってしまう）。分かっている会社は表で決める。 */
  ["エイベックス・ピクチャーズ", "Avex Pictures"], ["エイベックスピクチャーズ", "Avex Pictures"],
  ["avex pictures", "Avex Pictures"],
  ["キーズファクトリー", "Keys Factory"], ["keys factory", "Keys Factory"],
  ["バンプレスト", "Banpresto"], ["banpresto", "Banpresto"],
  ["バンダイスピリッツ", "Bandai Spirits"], ["bandai spirits", "Bandai Spirits"],
  ["グッドスマイル", "Good Smile Company"], ["good smile", "Good Smile Company"],
  ["コトブキヤ", "Kotobukiya"], ["kotobukiya", "Kotobukiya"],
  /* 魂ネイションズ（TAMASHII NATIONS）はバンダイスピリッツの事業ブランドなので、
     eBayのBrandとしては Bandai Spirits に寄せる（S.H.Figuarts・超合金も同じ）。 */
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
  /* 8.221（カジの報告）DIGACTION の品が Good Smile Company（Amazon の販売元）になっていた。 */
  ["ディグアクション", "DIGACTION"], ["digaction", "DIGACTION"],
];
/* 商品ライン。見つかれば line に入れ、ブランドが空なら親ブランドで補う。
   pj_price の CSV_LINE と揃える。 */
const FIG_LINE = [
  ["s.h.フィギュアーツ", "S.H.Figuarts", "Bandai Spirits"],
  ["s.h.figuarts", "S.H.Figuarts", "Bandai Spirits"],
  ["figuarts zero", "Figuarts ZERO", "Bandai Spirits"],
  ["ねんどろいど", "Nendoroid", "Good Smile Company"],
  ["nendoroid", "Nendoroid", "Good Smile Company"],
  ["figma", "figma", "Max Factory"],
  ["pop up parade", "POP UP PARADE", "Good Smile Company"],
  ["一番くじ", "Ichiban Kuji", "Banpresto"],
  ["ichiban kuji", "Ichiban Kuji", "Banpresto"],
  ["proplica", "PROPLICA", "Bandai Spirits"],
  ["超合金", "CHOGOKIN", "Bandai Spirits"],
  ["chogokin", "CHOGOKIN", "Bandai Spirits"],
];
function figBrand(t) {
  const s = String(t || "").toLowerCase();
  for (const [k, v] of FIG_BRAND) if (s.indexOf(k.toLowerCase()) >= 0) return v;
  return "";
}
/* 8.221 日本語名の頭にブランド名がはっきり書いてあるとき（「DIGACTION『北斗の拳』…」）、
   そのブランドを返す。AI や Amazon のブランド欄（販売元・発売元が入ることがある）より先に使う。 */
function figBrandLead(t) {
  const s = String(t || "").replace(/^[\s【\[（(「『]+/, "").toLowerCase();
  for (const [k, v] of FIG_BRAND) if (s.startsWith(k.toLowerCase())) return v;
  return "";
}
/* 頭のブランドで上書きする。今のブランドが頭のブランドで始まる（Bandai Spirits と Bandai）ときは今のまま。 */
function figBrandLeadFix(f, ja, mk, log) {
  if (mk) return;
  const lead = figBrandLead(ja);
  if (!lead) return;
  const cur = String(f.brand || "");
  if (cur.toLowerCase().startsWith(lead.toLowerCase())) return;
  if (log) log.push("ブランドを日本語名の頭の " + lead + " にしました（前は " + (cur || "空") + "）");
  f.brand = lead;
}
/* 作品名などに付く飾りのハイフンを外す。
   「Touken Ranbu -ONLINE-」→「Touken Ranbu Online」。
   外した先が全部大文字なら頭だけ大文字に直す（ONLINE → Online）。
   語の途中のハイフン（Yu-Gi-Oh の類）は触らない。 */
function titleish(w) {
  const t = String(w || "").trim();
  // 4文字以上の全部大文字だけ直す。DX や ABS のような略語は残す
  if (/^[A-Z]{4,}$/.test(t)) return t.charAt(0) + t.slice(1).toLowerCase();
  return t;
}
function fixDecorHyphen(t) {
  let s = String(t || "");
  s = s.replace(/(^|\s)-\s*([^\s-][^-]*?)\s*-(?=\s|$)/g, (m, a, w) => a + titleish(w));
  s = s.replace(/(^|\s)-\s*([^\s-][^-]*?)(?=\s|$)/g, (m, a, w) => a + titleish(w));
  s = s.replace(/(\S)\s*-(?=\s|$)/g, "$1");
  return s.replace(/\s+/g, " ").trim();
}

/* 版の表記をそろえる。「Version B」→「Ver. B」。
   すでに「Ver.」なら触らない。「Ver」だけなら点を足す。 */
function fixVersionWord(t) {
  return String(t || "")
    .replace(/\bVersions?\b\.?/gi, "Ver.")
    .replace(/\bVer\b(?!\.)/g, "Ver.")
    .replace(/Ver\.\s*\./g, "Ver.")
    .replace(/\s+/g, " ").trim();
}

/* ja_title からスケールを拾う。1/7スケール → 1/7 Scale。
   ノンスケールは空にする（タイトルに出さない）。 */
function scaleFrom(t) {
  const s = String(t || "");
  if (/ノンスケール|non[-\s]?scale/i.test(s)) return "";
  const m = s.match(/(\d{1,2})\s*[\/／]\s*(\d{1,2})\s*(?:スケール|scale)/i);
  return m ? `${m[1]}/${m[2]} Scale` : "";
}

// 商品ラインを拾う。見つかれば {line, brand}（brand は親ブランド）を返す。
function figLine(t) {
  const s = String(t || "").toLowerCase();
  for (const [k, v, b] of FIG_LINE) if (s.indexOf(k) >= 0) return { line: v, brand: b };
  return null;
}

/* セット品だけ落とす。別キャラクターの見分けはAIに任せる（仕様3.2-4）。 */
function figFilterCandidates(titles, jaTitle) {
  const jaSet = SET_JA.test(String(jaTitle || ""));
  const kept = [], dropped = [];
  for (const t of titles) {
    if (!jaSet && SET_EN.test(t)) { dropped.push([t, "セット品"]); continue; }
    kept.push(t);
  }
  return { kept, dropped };
}

// Catalog Items から EAN/UPC を拾う（ASINで引いたときにJANを判明させる）
function spEanFrom(it) {
  for (const g of (it.identifiers || []))
    for (const x of (g.identifiers || [])) {
      const ty = String(x.identifierType || "").toUpperCase();
      const v = String(x.identifier || "").trim();
      if ((ty === "EAN" || ty === "GTIN" || ty === "JAN") && validJan(v)) return v;
      if (ty === "UPC" && validJan("0" + v)) return "0" + v;
    }
  return "";
}
/* 原産国。Amazonの country_of_origin は "JP" / "CN" / "中国" など表記がまちまちなので、
   eBay の Country of Manufacture の値に寄せる。読めなければ空を返す。 */
const ORIGIN_MAP = [
  [/^(jp|jpn|japan|日本)$/i, "Japan"],
  [/^(cn|chn|china|中国|中華人民共和国)$/i, "China"],
  [/^(vn|vnm|viet\s?nam|ベトナム)$/i, "Vietnam"],
  [/^(th|tha|thailand|タイ)$/i, "Thailand"],
  [/^(kr|kor|korea|south\s?korea|韓国|大韓民国)$/i, "South Korea"],
  [/^(tw|twn|taiwan|台湾)$/i, "Taiwan"],
  [/^(my|mys|malaysia|マレーシア)$/i, "Malaysia"],
  [/^(id|idn|indonesia|インドネシア)$/i, "Indonesia"],
  [/^(ph|phl|philippines|フィリピン)$/i, "Philippines"],
  [/^(us|usa|united\s?states|アメリカ|米国)$/i, "United States"],
];
function normOrigin(v) {
  // 「Made in Japan」のような書き方も拾う
  const t = String(v || "").trim().replace(/^made\s+in\s+/i, "");
  if (!t) return "";
  for (const [re, name] of ORIGIN_MAP) if (re.test(t)) return name;
  // 表記が読めないときは、そのまま返さず空にする（誤った値を入れない）
  return "";
}
function spOriginFrom(it) {
  const at = it.attributes || {};
  for (const k of ["country_of_origin", "country_as_labeled", "item_origin"]) {
    for (const x of (at[k] || [])) {
      const v = normOrigin(x && x.value);
      if (v) return v;
    }
  }
  return "";
}
function spBrandFrom(it) {
  const at = it.attributes || {}, sm = (it.summaries || [])[0] || {};
  const first = (k) => (at[k] && at[k][0] && at[k][0].value) || "";
  return String(sm.brand || first("brand") || sm.manufacturer || first("manufacturer") || "").trim();
}

const FIG_SYSTEM = [
  "You extract eBay US Item Specifics for a Japanese collectible figure.",
  "",
  "The Japanese product name and the Amazon Japan catalog data ARE the product.",
  "eBay candidate titles come from other sellers and may be a DIFFERENT figure.",
  "Use them only as a reference for how names are spelled in English -- never to",
  "decide which product this is.",
  "",
  "Output ONLY a JSON object with exactly these keys:",
  '  "brand","series","series_short","chara","chara_short","chara_alias","item_name",',
  '  "variant","line",',
  '  "item_type","confidence","same_item"',
  '  item_type: "figure" | "model_kit" | "prop_replica" | "other"',
  '  confidence: "high" | "medium" | "low"',
  '  same_item: true only if at least one candidate is clearly the SAME figure.',
  "",
  "Rules:",
  "- Fill a field only when it is present or unambiguously identifiable.",
  '  If it cannot be determined, use "" (empty string). Never guess.',
  "- chara is the character name, series is the work/franchise title. Use the",
  "  official English name when one exists; otherwise the official romanization.",
  "  NEVER invent a name that is not in the Japanese name or the candidates.",
  "- For series, use the title that the official English release (anime, manga,",
  "  game) uses overseas, NOT a literal translation. Keep the whole title: a",
  '  number or a word is never the title by itself (怪獣8号 -> "Kaiju No. 8",',
  '  never "No. 8"; 鬼滅の刃 -> "Demon Slayer"; 呪術廻戦 -> "Jujutsu Kaisen";',
  '  僕のヒーローアカデミア -> "My Hero Academia"; 葬送のフリーレン -> "Frieren").',
  "  When the work title is in the Japanese name, series must not be empty.",
  "- chara_short is the same character name with parenthetical notes and middle",
  '  initials removed (e.g. "Captain America (John F. Walker)" -> "Captain',
  '  America John Walker"). If chara is already short, repeat it.',
  "- chara_alias is a nickname or title that fans and eBay sellers commonly use",
  "  for this SAME character in addition to the name (e.g. Alastor -> \"Radio",
  '  Demon", Monkey D. Luffy -> "Straw Hat", Hatsune Miku -> "Vocaloid" is NOT an',
  "  alias: it is a product category). Fill it ONLY when you are certain the alias",
  "  is widely used for this exact character. Never use another character's name,",
  "  another work's title, another company's or brand's name, or a generic word",
  '  (Cute, Rare, Anime). If unsure, use "" (empty string).',
  "- series_short is the shortest form of series that collectors still recognise.",
  '  It is used when the title runs too long (series "Atelier Ryza 2: Lost',
  '  Legends & the Secret Fairy" -> series_short "Atelier Ryza 2"). If series is',
  "  already short, repeat it in series_short.",
  "- Write names in normal title case. Do not copy ALL-CAPS wording or decorative",
  '  hyphens from the source ("Touken Ranbu -ONLINE-" -> "Touken Ranbu Online").',
  "- Do not put the scale (1/7 etc.) in any field; it is added separately.",
  "- item_type says what the product is. Most items are a figure. Use",
  '  "model_kit" for a plastic model kit that the buyer assembles (the Japanese',
  "  name says プラモデル, or it is a kit line such as 30MM, 30MS, HG, MG, RG,",
  '  Frame Arms, Hexa Gear). A model kit is NOT a figure: never write "Figure"',
  "  for it in any field. Use",
  '  "prop_replica" for a wearable or hand-held replica of an item from the work',
  '  (PROPLICA, DX henshin toys, badges, rings, bangles), and "other" for',
  "  anything that is neither a figure, a model kit nor a replica (cases, card",
  "  holders, accessories, stationery).",
  "- Text inside brackets in the Japanese name -- 【 】, （ ）, ( ), [ ], 「 」 --",
  "  usually carries the work title, the character name or the model number.",
  "  NEVER drop it. Put a work title in series, a character name in chara, and a",
  "  model number or product code in variant, copied exactly as written",
  '  (e.g. "bEXM-40", "KCP-004"). A title built without them is too thin to',
  "  identify the product.",
  "- The LAST 【 】 at the very end of the Japanese name is the manufacturer, not",
  '  part of the product name. When a "Maker" line is given, it is that',
  "  manufacturer. Use the manufacturer's own official English company name for",
  "  brand. If you are not certain of the official English name, romanize the",
  "  Japanese name faithfully. NEVER substitute the name of a different company",
  '  (エイベックス・ピクチャーズ is "Avex Pictures", not "A-1 Pictures").',
  "- For a product that is not a figure, item_name must say what the product is",
  "  AND series must keep the work it belongs to",
  '  (カードポッド コレクション スプラトゥーン レイダース -> item_name "Card Pod',
  '  Collection", series "Splatoon Raiders").',
  "- item_name is the product noun, for a non-figure",
  '  (e.g. "Storage Bangle", "Henshin Belt"). Leave it empty for a figure,',
  "  EXCEPT when neither chara nor series can be determined: then put the",
  '  product\'s own name there (e.g. "Chogokin Robo 50") so the title is not empty.',
  "- brand is the manufacturer, normalized to its official spelling",
  "  (Banpresto, Bandai Spirits, Good Smile Company, Max Factory, Kotobukiya,",
  "  MegaHouse, Taito, SEGA, FuRyu, Tamashii Nations).",
  "  When the Japanese name begins with a brand name (e.g. DIGACTION), that is",
  "  the brand: the Amazon brand field may show the distributor instead.",
  "- line is the product line, ONLY when stated in the name or the catalog",
  "  (Ichiban Kuji, Nendoroid, figma, POP UP PARADE, Figuarts ZERO, S.H.Figuarts).",
  "- variant is the version, pose or colour difference.",
  '  Write a version as "Ver. X", never "Version X" (e.g. "Ver. B").',
  '  Use "Prize A" ONLY when the Japanese name says the prize rank (A賞 etc.).',
  "  A bare A/B/C on a prize figure line is a colour difference, so keep it as",
  '  "Ver. B", not "Prize B".',
  "- Never include language support, condition words, Japan, Import, Authentic,",
  "  shipping wording or seller decoration.",
  "- Use only ASCII letters, digits and ordinary punctuation.",
  "- Do NOT output any text, code fences, or comments outside the JSON object.",
].join("\n");

const FIG_FIELDS = ["brand", "series", "series_short", "chara", "chara_short",
                    "chara_alias", "item_name", "variant", "line", "scale", "origin"];
/* pj_price 側で登録した eBay カテゴリの「必須の Item specifics」（8.65）。
   項目名は eBay の Taxonomy API から取ったものをそのまま渡してもらう。
   名前の形だけ確かめ、最大12件まで使う（prompt を長くしすぎない）。 */
const FIG_ASPECT_MAX = 12;
function figNeedAspects(item) {
  const a = Array.isArray(item && item.need_aspects) ? item.need_aspects : [];
  const out = [];
  for (const x of a) {
    const n = String(x || "").trim().slice(0, 40);
    if (!n || !/^[A-Za-z0-9][A-Za-z0-9 ,.:;'()/&+-]*$/.test(n)) continue;
    if (out.indexOf(n) < 0) out.push(n);
    if (out.length >= FIG_ASPECT_MAX) break;
  }
  return out;
}
function figAspectRule(need) {
  if (!need.length) return "";
  return [
    "",
    'Also output an "aspects" object with exactly these keys:',
    need.map((n) => '  "' + n + '"').join("\n"),
    "They are the eBay Item Specifics that are REQUIRED for this item's listing",
    "category, so fill every one of them from the Japanese name and the Amazon",
    "Japan catalog data whenever the value is stated or unambiguous.",
    'Use "" only when the value genuinely cannot be determined. Never guess.',
    "Each value is plain English text of at most 60 characters.",
  ].join("\n");
}

/* AI の答え（JSON）→ 5項目＋補助の項目（表記をそろえる）。/figure-titles と 8.205 の /photo-id で同じにする。 */
function figFieldsFrom(obj, extra) {
  const ex = extra || {};
  const fields = {};
  for (const k of FIG_FIELDS) {
    const raw = typeof obj[k] === "string" ? obj[k] : "";
    fields[k] = fixDecorHyphen(stripExtras(cleanName(raw), { keepPlatform: true }).name);
  }
  // 短縮形が空なら元をそのまま使う
  if (!fields.series_short) fields.series_short = fields.series;
  if (!fields.chara_short) fields.chara_short = fields.chara;
  fields.chara_alias = figAliasClean(fields.chara_alias, fields);
  fields.variant = fixVersionWord(fields.variant);
  // 「Ver.」だけ残った版は意味がないので空にする
  if (/^Ver\.?$/i.test(fields.variant)) fields.variant = "";
  const ty = String(obj.item_type || "").toLowerCase();
  fields.item_type = ["figure", "model_kit", "prop_replica", "other"].includes(ty)
    ? ty : "figure";
  /* 8.75 プラモデルだと分かっている行は、AI の答えに関わらず model_kit にする。 */
  if (ex.hint === "model_kit") fields.item_type = "model_kit";
  /* プラモデルの項目に Figure と書いてきたら落とす（英題に Figure を出さない）。 */
  if (fields.item_type === "model_kit") {
    for (const k of ["item_name", "variant", "line"])
      fields[k] = String(fields[k] || "").replace(/\bFigures?\b/gi, "")
        .replace(/\s+/g, " ").trim();
  }
  /* フィギュアに商品名は付けない。
     ただしキャラクター名も作品名も取れなかったときは、商品名が唯一の手がかりに
     なるので残す（例「超合金 CHOGOKIN ROBO 50」→ Chogokin Robo 50）。 */
  if (fields.item_type === "figure" && (fields.chara || fields.series))
    fields.item_name = "";
  return fields;
}

async function figAskClaude(env, jaTitle, jp, titles, log, need, extra) {
  const nd = need || [];
  const ex = extra || {};
  const lines = [
    `Japanese name: ${jaTitle || "(none)"}`,
    /* 8.74／8.75 メーカー名（商品名の末尾の【 】）と、種類の手がかり。 */
    ...(ex.maker ? [`Maker: ${ex.maker}`] : []),
    ...(ex.hint === "model_kit"
      ? ["Product category: plastic model kit (item_type must be \"model_kit\")"] : []),
    `Amazon Japan name: ${jp && jp.title ? jp.title : "(none)"}`,
    `Amazon Japan brand: ${jp && jp.brand ? jp.brand : "(none)"}`,
    `eBay candidate titles:\n${titles.length ? titles.map((t) => "- " + t).join("\n") : "- (none)"}`,
  ].join("\n\n");
  let resp;
  try {
    resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL, max_tokens: Math.min(800, 300 + nd.length * 40),
        system: FIG_SYSTEM + figAspectRule(nd),
        messages: [{ role: "user", content: lines }],
      }),
    });
  } catch (e) { log.push("claude_unreachable"); return null; }
  log.push("claude -> " + resp.status);
  if (!resp.ok) return null;
  let data;
  try { data = await resp.json(); } catch (e) { return null; }
  if (data && data.stop_reason === "refusal") return null;
  let out = "";
  for (const blk of (data.content || []))
    if (blk.type === "text" && blk.text) { out = blk.text; break; }
  let obj = null;
  try { obj = JSON.parse(out); } catch (e) {
    const m = out && out.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch (e2) {} }
  }
  if (!obj) return null;
  const fields = figFieldsFrom(obj, ex);
  /* 必須の Item specifics（8.65）。項目名のまま返す。取れなかった項目は
     入れない（pj_price 側が「不備」として書き出しを止める）。 */
  if (nd.length) {
    const ao = (obj && typeof obj.aspects === "object" && obj.aspects) || {};
    const asp = {};
    for (const n of nd) {
      const v = typeof ao[n] === "string" ? ao[n].trim().slice(0, 60) : "";
      if (v) asp[n] = v;
    }
    fields.aspects = asp;
  }
  return {
    fields,
    confidence: ["high", "medium", "low"].includes(obj.confidence) ? obj.confidence : "low",
    same_item: obj.same_item === true,
  };
}

/* 8.108 キャラクターの別名（例 Alastor → Radio Demon）。英題を 70〜80字に近づける
   ための**本当にある呼び名だけ**。名前・作品名と同じもの、長すぎるもの、
   ほかの社名・宣伝の言葉に見えるものは捨てる（eBay の検索操作の決まりに触れるため）。 */
const ALIAS_NG = /\b(free|shipping|rare|cute|anime|new|sealed|japan|import|figure|official|authentic|bandai|banpresto|sega|taito|furyu|kotobukiya|good smile|megahouse|disney|marvel|nintendo|sony)\b|[@!*#$%~|<>]/i;
function figAliasClean(raw, f) {
  const a = String(raw || "").replace(/\s+/g, " ").trim();
  if (!a || a.length > 30 || !/^[A-Za-z0-9][A-Za-z0-9 .,'&:-]*$/.test(a)) return "";
  if (ALIAS_NG.test(a)) return "";
  const key = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const k = key(a);
  for (const n of ["chara", "chara_short", "series", "series_short", "brand", "line"]) {
    const v = key(f && f[n]);
    if (v && (v === k || v.indexOf(k) >= 0 || k.indexOf(v) >= 0)) return "";
  }
  return a;
}

/* ---- 型番の拾い漏れを補う（8.76・カジの報告）----
   「Bandai Spirits 30MM Green Japan Import」のように、商品名の（ ）や【 】に
   ある型番（bEXM-40）が英題から抜けていた。型番は英数字なので**そのまま
   写せる**。AI が落としていたら、版（variant）に足す。
   ・拾うのは**かっこの中**の、ハイフン入りの英数字（bEXM-40・KCP-004-1）だけ
     （PS5・Ver2 のような語を型番と取り違えないため）
   ・末尾の【 】（メーカー名）は見ない */
function figCodesIn(jaTitle) {
  const t = String(jaTitle || "").replace(/【[^【】]{1,40}】\s*$/, "");
  const out = [];
  const re = /[（(【\[「]([^）)】\]」]{1,60})[）)】\]」]/g;
  let m;
  while ((m = re.exec(t))) {
    for (const w of m[1].split(/[\s　,、・/]+/)) {
      const c = w.trim();
      if (!/^[A-Za-z][A-Za-z0-9]{0,7}-[A-Za-z0-9]{1,6}(-[A-Za-z0-9]{1,4})?$/.test(c)) continue;
      if (!/\d/.test(c)) continue;
      if (out.indexOf(c) < 0) out.push(c);
    }
  }
  return out.slice(0, 3);
}
function figCodeFill(fields, jaTitle) {
  const key = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const all = key(["brand", "series", "chara", "item_name", "variant", "line"]
    .map((k) => fields[k] || "").join(" "));
  const add = figCodesIn(jaTitle).filter((c) => all.indexOf(key(c)) < 0);
  if (!add.length) return [];
  fields.variant = [fields.variant || "", ...add].filter(Boolean).join(" ").trim();
  return add;
}

async function handleFigure(env, item, force) {
  const log = [];
  const jan = String(item.jan || "").trim();
  const asin = String(item.asin || "").trim().toUpperCase();
  const hasJan = validJan(jan), hasAsin = validAsin(asin);
  /* 8.215 JAN の無い品（箱の写真で探した品）で、人が日本語の商品名を手で入れたときは
     by_name:true で送ってもらう。Amazon・eBay は引けないので、日本語名だけから AI に5項目を作らせる
     （キャッシュは日本語名のハッシュごと）。by_name が無いときは今までどおり invalid_id。 */
  const byName = !hasJan && !hasAsin && item.by_name === true
    && !!normRoman(String(item.ja_title || "")).trim();
  const key = hasJan ? ("jan:" + jan) : (hasAsin ? ("asin:" + asin)
    : (byName ? ("ja:" + (await figNameHash(item.ja_title))) : ""));
  if (!key)
    return { key: "", status: "invalid_id", fields: emptyFields(), jan_resolved: "",
             sources: [], candidates: [], note: "JANもASINも正しくありません" };

  /* キャッシュの版。返す項目を増やしたら上げる。
     v1 … 5項目のみ。v2 … origin / item_type / item_name / series_short を含む。
     古い版のキャッシュを読むと原産国が空のまま返ってしまうので、キーごと変える。 */
  const need = figNeedAspects(item);
  /* 必須の項目を頼まれたときは、その並びごとキャッシュを分ける
     （前に取った結果には aspects が入っていないため）。 */
  /* 8.74／8.75 メーカー名と種類の手がかり（pj_price が渡す）。 */
  const maker = String(item.maker || "").replace(/[\r\n]/g, " ").trim().slice(0, 40);
  const hint = (String(item.hint || "") === "model_kit") ? "model_kit" : "";
  /* v3 … 8.76 で指示文を直した（かっこの中の作品名・型番を落とさない・
     プラモデルは Figure と書かない）。前の版の薄い英題を使い回さない。 */
  /* v4 … 8.108 キャラクターの別名（chara_alias）を足した。 */
  const ck = "fig:v4:" + key + (need.length ? ("|a:" + need.join(",")) : "")
    + (hint ? ("|h:" + hint) : "");
  if (!force) {
    const hit = await env.TITLE_CACHE.get(ck, "json");
    // 項目が足りない古い形のときは、キャッシュ無しとして扱い作り直す
    if (hit && hit.fields && hit.fields.origin !== undefined
        && hit.fields.item_type !== undefined && hit.fields.chara_short !== undefined
        && hit.fields.chara_alias !== undefined)
      return { key, status: hit.status || "review", fields: hit.fields,
               jan_resolved: hit.jan_resolved || "", sources: hit.sources || [],
               candidates: hit.candidates || [], note: "キャッシュ", cached: true };
  }

  if (byName) return figByName(env, item, ck, need, maker, hint, log);
  // Amazon（日本）。JANがあればEAN、なければASINで引く
  let jp = await spCatalogFig(env, hasJan ? jan : asin, hasJan ? "EAN" : "ASIN", log);
  /* 再試行しても呼び出し上限だった行は、AIに渡さず通信エラーとして返す。
     Amazonの情報なしで作った英題を「生成済み」にしてしまうと、
     pj_price 側の再送対象から外れてしまうため。 */
  if (jp && jp.quota)
    return { key, status: "error", fields: emptyFields(), jan_resolved: "",
             sources: [], candidates: [],
             note: "Amazonの呼び出し上限（QuotaExceeded）。あとでもう一度実行してください", log };
  const janResolved = (!hasJan && jp && jp.ean) ? jp.ean : "";
  const gtin = hasJan ? jan : janResolved;

  // eBay はJAN（判明したものを含む）があるときだけ
  let eb = { titles: [], via: "" };
  if (gtin) eb = await ebayCandidates(env, gtin, log);
  const jaTitle = normRoman(String(item.ja_title || "")).slice(0, MAX_JA);
  const flt = figFilterCandidates(eb.titles, jaTitle);
  if (flt.dropped.length)
    log.push("除外 " + flt.dropped.map((d) => `${d[1]}: ${d[0]}`).join(" / "));
  const candidates = flt.kept.slice(0, MAX_CANDIDATES);

  if (!jp && !flt.kept.length && !jaTitle.trim())
    return { key, status: "not_found", fields: emptyFields(), jan_resolved: janResolved,
             sources: [], candidates: [], note: "Amazonでも見つからず、日本語名もありません", log };

  const ai = await figAskClaude(env, jaTitle, jp, flt.kept, log, need,
                                { maker, hint });
  if (!ai)
    return { key, status: "review", fields: emptyFields(), jan_resolved: janResolved,
             sources: [], candidates, note: "5項目を判定できませんでした", log };

  // ブランドと商品ラインはコード側の表でも正規化する（AIの揺れを吸収）
  const f = ai.fields;
  // スケールは和名から機械的に拾う（AIの推測に任せない）
  f.scale = scaleFrom(jaTitle) || scaleFrom((jp && jp.title) || "");
  /* 原産国はAmazon（日本）のカタログ属性から取る。AIには推測させない。
     取れなかったときは空で返し、pj_price 側が設定の既定値を入れる。 */
  f.origin = (jp && jp.origin) || "";
  /* 8.76 かっこの中の型番を AI が落としていたら補う。 */
  const codeAdd = figCodeFill(f, jaTitle);
  if (codeAdd.length) log.push("型番を補いました " + codeAdd.join(" "));
  /* ブランドは、メーカー名（商品名の末尾の【 】）を先に表で引く。 */
  const mkBrand = maker ? figBrand(maker) : "";
  if (mkBrand) f.brand = mkBrand;
  const src = [jaTitle, (jp && jp.title) || "", f.line, f.brand].join(" ");
  const ln = figLine(src);
  if (ln) { if (!f.line) f.line = ln.line; if (!f.brand) f.brand = ln.brand; }
  const nb = figBrand(f.brand) || figBrand(src);
  if (nb) f.brand = nb;
  figBrandLeadFix(f, jaTitle, mkBrand, log);

  const sources = [];
  if (flt.kept.length) sources.push(eb.via === "q" ? "ebay_keyword" : "ebay");
  if (jp) sources.push(hasJan ? "amazon_jp_jan" : "amazon_jp_asin");

  /* status（仕様3.2-6）
     ok は confidence=high かつ same_item=true で、さらに
     ・絞り込み後の候補2件以上が chara と series の両方を含む
     ・または Amazon（日本）のブランドと brand が一致
     のどちらかを満たすとき。ASINのみで候補がない行は必ず review。 */
  const notes = [];
  if (flt.dropped.length) notes.push(`セット品の候補を${flt.dropped.length}件除外`);
  if (!f.origin) notes.push("原産国が取れないので既定値を使う");
  if (f.item_type !== "figure") notes.push("フィギュア以外（" + f.item_type + "）");
  if (eb.via === "q") notes.push("gtin検索が0件のためキーワード検索の結果");
  if (janResolved) notes.push("ASINからJAN（" + janResolved + "）が判明");
  const agree = eb.via === "gtin" && f.chara && f.series
    && flt.kept.filter((t) => looseKey(t).includes(looseKey(f.chara))
                           && looseKey(t).includes(looseKey(f.series))).length >= 2;
  const brandHit = !!(jp && jp.brand && f.brand
    && figBrand(jp.brand).toLowerCase() === f.brand.toLowerCase());
  let status = "review";
  if (ai.confidence === "high" && ai.same_item && (agree || brandHit)) status = "ok";
  else if (!ai.same_item && flt.kept.length) notes.push("候補が同じ商品と確認できない");
  else if (!flt.kept.length) notes.push("eBay候補がありません");
  else notes.push("候補が少ないか確信度が中以下");
  // 初期運用の安全側：ASINのみでeBay候補がない行は必ず人の目で確かめる
  if (status === "ok" && (!gtin || !flt.kept.length)) {
    status = "review";
    notes.push(gtin ? "eBay候補がないので要確認" : "JANが分からずeBayで照合できていない");
  }
  if (!f.chara && !f.series) { status = "review"; notes.push("キャラクター名も作品名も取れていません"); }
  /* status は英題の信頼度だけで決める。原産国が取れなかったことは status に混ぜない
     （pj_price 側が既定値を入れ、別のバッジで知らせる）。
     item_type は英題の形（末尾の Figure と商品名の位置）を変えるので、
     figure 以外は英題の確認が要るものとして review に落とす。 */
  if (f.item_type !== "figure") status = "review";

  const result = { key, status, fields: f, jan_resolved: janResolved,
                   sources, candidates, note: notes.join("／") || "候補と一致", log };
  await env.TITLE_CACHE.put(ck,
    JSON.stringify({ fields: f, sources, candidates, status, jan_resolved: janResolved }),
    { expirationTtl: CACHE_TTL });
  return result;
}
/* 8.215 日本語名のキャッシュのキー（全角・半角・空白の違いは同じ名前として扱う）。 */
async function figNameHash(ja) {
  const t = normRoman(String(ja || "")).normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, MAX_JA);
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).slice(0, 16).join("");
}
/* 8.215 JAN の無い品：手で入れた日本語名だけから5項目を作る（Amazon・eBay は引かない）。
   人の目で確かめてもらうので、結果は必ず review。 */
async function figByName(env, item, ck, need, maker, hint, log) {
  const key = ck.replace(/^fig:v4:/, "").split("|")[0];
  const jaTitle = normRoman(String(item.ja_title || "")).slice(0, MAX_JA);
  const ai = await figAskClaude(env, jaTitle, null, [], log, need, { maker, hint });
  if (!ai)
    return { key, status: "review", fields: emptyFields(), jan_resolved: "",
             sources: [], candidates: [], note: "5項目を判定できませんでした", log };
  const f = ai.fields;
  f.scale = scaleFrom(jaTitle);
  f.origin = "";
  const codeAdd = figCodeFill(f, jaTitle);
  if (codeAdd.length) log.push("型番を補いました " + codeAdd.join(" "));
  const mkBrand = maker ? figBrand(maker) : "";
  if (mkBrand) f.brand = mkBrand;
  const ln = figLine([jaTitle, f.line, f.brand].join(" "));
  if (ln) { if (!f.line) f.line = ln.line; if (!f.brand) f.brand = ln.brand; }
  const nb = figBrand(f.brand) || figBrand(jaTitle);
  if (nb) f.brand = nb;
  figBrandLeadFix(f, jaTitle, mkBrand, log);
  const notes = ["JANなし：手で入れた日本語名から作成"];
  if (!f.chara && !f.series) notes.push("キャラクター名も作品名も取れていません");
  if (f.item_type !== "figure") notes.push("フィギュア以外（" + f.item_type + "）");
  const sources = ["translation"];
  await env.TITLE_CACHE.put(ck,
    JSON.stringify({ fields: f, sources, candidates: [], status: "review", jan_resolved: "" }),
    { expirationTtl: CACHE_TTL });
  return { key, status: "review", fields: f, jan_resolved: "", sources, candidates: [],
           note: notes.join("／"), log };
}
function emptyFields() {
  const o = {}; for (const k of FIG_FIELDS) o[k] = ""; return o;
}
// フィギュア用のカタログ照会。JANが分かるように identifiers も取る
async function spCatalogFig(env, id, idType, log) {
  if (!env.SPAPI_REFRESH_TOKEN_FE || !env.LWA_CLIENT_ID || !env.LWA_CLIENT_SECRET) return null;
  try {
    const token = await lwaToken(env, env.SPAPI_REFRESH_TOKEN_FE, "lwa:fe");
    const url = "https://sellingpartnerapi-fe.amazon.com/catalog/2022-04-01/items"
      + `?identifiers=${encodeURIComponent(id)}&identifiersType=${idType}`
      + `&marketplaceIds=${MP_FE}&includedData=summaries,attributes,identifiers`;
    const r = await spFetch(url, { "x-amz-access-token": token }, log,
                            `spapi_fe ${idType}=${id}`);
    if (!r.ok) return r.quota ? { quota: true } : null;
    let d = {};
    try { d = JSON.parse(r.body); } catch (e) { return null; }
    const it = (d.items || [])[0];
    if (!it) return null;
    const sm = (it.summaries || [])[0] || {};
    return { title: sm.itemName || "", brand: spBrandFrom(it), ean: spEanFrom(it),
             origin: spOriginFrom(it) };
  } catch (e) {
    log.push("spapi_fe_error " + e.message);
    return null;
  }
}

/* ---- 1件の処理（仕様3.4） ---- */
async function handleItem(env, item, force) {
  const log = [];
  const jan = String(item.jan || "").trim();
  if (!validJan(jan))
    return { jan, status: "invalid_jan", english_name: "", sources: [], candidates: [],
             note: "JANの桁数かチェックディジットが正しくありません" };

  const key = `title:v1:${jan}`;
  if (!force) {
    const hit = await env.TITLE_CACHE.get(key, "json");
    if (hit && hit.english_name)
      return { jan, status: hit.status || "ok", english_name: hit.english_name,
               sources: hit.sources || [], candidates: hit.candidates || [],
               platform_key: hit.platform_key || "", note: "キャッシュ", cached: true };
  }

  const eb = await ebayCandidates(env, jan, log);
  let [us, jp] = await Promise.all([
    spCatalog(env, "na", jan, log, item.asin),
    spCatalog(env, "fe", jan, log, item.asin),
  ]);
  // 呼び出し上限だった分は「取れなかった」として扱う（ゲームは機種の補完だけなので止めない）
  if (us && us.quota) us = null;
  if (jp && jp.quota) { jp = null; log.push("spapi_fe 上限のため機種の補完なし"); }

  /* 機種が分からない行は、Amazon（日本）から拾った機種で補う。
     キーだけ返し、表記の正規化は pj_price 側の PLATFORMS 表に任せる。 */
  let platKey = platformKey(item.platform);
  let platFilled = "";
  if (!platKey) {
    platKey = (jp && jp.platformKey) || (us && us.platformKey) || "";
    if (platKey) { platFilled = jp && jp.platformKey ? "amazon_jp" : "amazon_us"; }
  }
  const platItem = { ...item, platform: platKey || item.platform };

  // 全角ローマ数字を直してから渡す（雷電Ⅲ → 雷電III）
  const jaTitle = normRoman(String(item.ja_title || "")).slice(0, MAX_JA);
  // 機種違い・セット品はAIへ渡す前に落とす
  const flt = filterCandidates(eb.titles, { ...platItem, ja_title: jaTitle });
  const candidates = flt.kept.slice(0, MAX_CANDIDATES);
  if (flt.dropped.length)
    log.push("除外 " + flt.dropped.map((d) => `${d[1]}: ${d[0]}`).join(" / "));
  if (!eb.titles.length && !us && !jp && !jaTitle.trim())
    return { jan, status: "not_found", english_name: "", sources: [], candidates: [],
             platform_key: platKey, note: "候補も日本語名もありません", log };

  const ai = await askClaude(env, { ...platItem, ja_title: jaTitle }, flt.kept, us, jp, log);
  if (!ai)
    return { jan, status: "review", english_name: "", sources: [], candidates,
             platform_key: platKey, note: "英語名を判定できませんでした", log };

  const st = stripExtras(cleanName(ai.english_name));
  const english_name = st.name;
  if (!english_name)
    return { jan, status: "review", english_name: "", sources: [], candidates,
             platform_key: platKey, note: "英語名が空になりました", log };

  const sources = [];
  if (flt.kept.length) sources.push(eb.via === "q" ? "ebay_keyword" : "ebay");
  if (us && us.title) sources.push("amazon_us");
  if (jp && jp.title) sources.push("amazon_jp");
  if (!sources.length || ai.basis === "translation") sources.push("translation");

  /* status（仕様3.7）。タイトル長の判定は pj_price 側（buildGameTitle）で行う。
     ok にするのは、AIが「日本語名と同じ商品」と判断し確信度が high で、かつ
     ・絞り込み後の候補2件以上が同じ英語名で一致している（gtin検索）
     ・または Amazon US で見つかっている
     のいずれかを満たすときだけ。セット品は上で落としてあるので、
     セット同士の一致で ok になることはない。 */
  const agree = eb.via === "gtin" && agreeCount(english_name, flt.kept) >= 2;
  const notes = [];
  if (st.stripped) notes.push("候補から機種名・禁止語を除去");
  if (flt.dropped.length) notes.push(`別商品の候補を${flt.dropped.length}件除外`);
  if (eb.via === "q") notes.push("gtin検索が0件のためキーワード検索の結果");
  let status = "review";
  if (ai.confidence === "high" && ai.same_item && (agree || (us && us.title))) status = "ok";
  // 機種を補完した行は人の目で確かめてもらう
  if (platFilled) { notes.push("機種をAmazon（" + (platFilled === "amazon_jp" ? "日本" : "米国") + "）から補完"); }
  else if (!ai.same_item && flt.kept.length) notes.push("候補が同じ商品と確認できない");
  else if (ai.basis === "translation") notes.push("候補がなく翻訳で生成");
  else notes.push("候補が少ないか確信度が中以下");
  if (status === "ok" && (st.stripped || platFilled)) status = "review";

  const result = { jan, status, english_name, sources, candidates, platform_key: platKey,
                   note: notes.join("／") || "候補と一致", log };
  // タイトル本体は保存しない（仕様3.8）
  await env.TITLE_CACHE.put(key,
    JSON.stringify({ english_name, sources, candidates, status, platform_key: platKey }),
    { expirationTtl: CACHE_TTL });
  return result;
}

/* =================== 8.205 写真から特定（POST /photo-id） ===================
   JAN の無いプライズ品（箱にバーコードが無い・あっても店のシール）を、箱の写真から特定する手がかりを返す。
   ・Claude（PHOTO_MODEL）に写真を読ませ、読めた内容と /figure-titles と同じ5項目を JSON で返す
   ・同じ写真（1枚目）で eBay Browse API の searchByImage（EBAY_US）を呼び、似た出品の上位10件
   ・どれに決めるかは画面で人が選ぶ（A賞／B賞・色違い・ver. 違いがあるので自動では決めない）
   ・写真のハッシュ（SHA-256）で KV にキャッシュ（30日）。写真そのものは保存しない */
const PHOTO_KINDS = ["figure", "plush", "acrylic", "keychain", "towel", "goods", "model_kit", "other"];
const PHOTO_SYSTEM = [
  "You identify a Japanese collectible from photos of its retail box (often an",
  "arcade prize item with no barcode). Read only what is printed on the box.",
  "",
  "Output ONLY a JSON object with exactly these keys:",
  '  "name_ja","maker","series_ja","chara_ja","kind","prize","size","texts",',
  '  "brand","series","series_short","chara","chara_short","chara_alias","item_name",',
  '  "variant","line","item_type","confidence"',
  "",
  "Japanese fields (copy from the box, in Japanese as printed):",
  "- name_ja: the product name as a Japanese shop would list it (work, character,",
  "  product line, figure name, version). Use only words printed on the box.",
  "- maker: the manufacturer printed on the box (e.g. バンプレスト, タイトー, セガ, フリュー).",
  "- series_ja: the work title. chara_ja: the character name.",
  '- kind: one of "figure","plush","acrylic","keychain","towel","goods","model_kit","other".',
  "- prize: true if the box says it is a prize item (プライズ, 非売品, アミューズメント専用景品,",
  "  NOT FOR SALE, 景品) or it is a known prize line; otherwise false.",
  '- size: the size printed on the box (e.g. "全高約18cm"), else "".',
  "- texts: up to 20 short text fragments you can read on the box, as printed.",
  "",
  "English fields (for an eBay US title, same meaning as for a figure listing):",
  "- brand: the manufacturer's official English name (Banpresto, Taito, SEGA, FuRyu,",
  "  Bandai Spirits, Good Smile Company, Kotobukiya).",
  "- series / chara: official English names when they exist, otherwise the official",
  "  romanization. NEVER invent a name that is not supported by the box.",
  "  series is the title of the official English release, kept whole",
  '  (怪獣8号 -> "Kaiju No. 8", never "No. 8"; 鬼滅の刃 -> "Demon Slayer").',
  "- series_short / chara_short / chara_alias / item_name: as for a figure listing",
  '  (chara_alias only when certain, else "").',
  '- variant: version, pose or colour difference. Write "Ver. X". Use "Prize A" ONLY',
  "  when the box says the prize rank (A賞 etc.).",
  "- line: the product line printed on the box (e.g. Q posket, GLITTER & GLAMOURS,",
  "  Grandista, SPM, Noodle Stopper, Luminasta, POP UP PARADE).",
  '- item_type: "figure" | "model_kit" | "prop_replica" | "other".',
  '- confidence: "high" | "medium" | "low" -- how sure you are of the product.',
  "",
  "Rules:",
  '- Fill a field only when it is printed or unambiguous. Otherwise use "" (or false).',
  "- Do not put the scale or the size in the English fields.",
  "- English fields use only ASCII letters, digits and ordinary punctuation.",
  "- Do NOT output any text, code fences, or comments outside the JSON object.",
].join("\n");
async function sha256Hex(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(t || "")));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/* 写真（base64 の JPEG）。data: の頭は外す。JPEG でない・大きすぎるものは受けない。 */
function photoB64(v) {
  let t = String(v == null ? "" : v).trim();
  const m = /^data:image\/jpe?g;base64,(.*)$/i.exec(t);
  if (m) t = m[1];
  t = t.replace(/\s+/g, "");
  if (!t || t.length > PHOTO_MAX_B64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return "";
  if (t.slice(0, 4) !== "/9j/") return "";            // JPEG の頭（FF D8 FF）
  return t;
}
async function photoAskClaude(env, imgs, log) {
  const content = imgs.map((b) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b } }));
  content.push({ type: "text", text: imgs.length > 1
    ? "Photo 1 is the front of the box; photo 2 is another side. Identify the product."
    : "This is the front of the box. Identify the product." });
  let resp;
  try {
    resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: PHOTO_MODEL, max_tokens: PHOTO_MAX_TOKENS,
        system: PHOTO_SYSTEM,
        messages: [{ role: "user", content }],
      }),
    });
  } catch (e) { log.push("claude_unreachable"); return null; }
  log.push("claude -> " + resp.status);
  if (!resp.ok) return null;
  let data;
  try { data = await resp.json(); } catch (e) { return null; }
  if (data && data.stop_reason === "refusal") { log.push("claude refusal"); return null; }
  let out = "";
  for (const blk of (data.content || []))
    if (blk.type === "text" && blk.text) { out = blk.text; break; }
  let obj = null;
  try { obj = JSON.parse(out); } catch (e) {
    const m = out && out.match(/\{[\s\S]*\}/);
    if (m) { try { obj = JSON.parse(m[0]); } catch (e2) {} }
  }
  return (obj && typeof obj === "object") ? obj : null;
}
/* 読めた内容（日本語）を整える。長さを切り、改行を落とす。 */
function photoRead(obj) {
  const t = (v, n) => String(v == null ? "" : v).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const kind = String(obj.kind || "").toLowerCase();
  return {
    name_ja: t(obj.name_ja, 200), maker: t(obj.maker, 60), series_ja: t(obj.series_ja, 100),
    chara_ja: t(obj.chara_ja, 100), kind: PHOTO_KINDS.includes(kind) ? kind : "other",
    prize: obj.prize === true, size: t(obj.size, 60),
    texts: (Array.isArray(obj.texts) ? obj.texts : []).map((x) => t(x, 80)).filter(Boolean).slice(0, 20),
  };
}
/* eBay の似た出品（searchByImage・EBAY_US）。上位10件のタイトル・値段・カテゴリID・写真・URL。 */
async function photoEbay(env, b64, log) {
  let token;
  try { token = await ebayToken(env); } catch (e) { log.push("ebay_token_error"); return { ok: false, items: [] }; }
  let resp;
  try {
    resp = await fetch("https://api.ebay.com/buy/browse/v1/item_summary/search_by_image?limit=" + PHOTO_EBAY_LIMIT, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
        "content-type": "application/json",
      },
      body: JSON.stringify({ image: b64 }),
    });
  } catch (e) { log.push("ebay_unreachable"); return { ok: false, items: [] }; }
  log.push("ebay search_by_image -> " + resp.status);
  if (!resp.ok) return { ok: false, items: [], status: resp.status };
  let d;
  try { d = await resp.json(); } catch (e) { return { ok: false, items: [] }; }
  const items = ((d && d.itemSummaries) || []).slice(0, PHOTO_EBAY_LIMIT).map((x) => {
    const c = ((x && x.categories) || [])[0] || {};
    const p = (x && x.price) || {};
    return {
      title: String((x && x.title) || "").slice(0, 120),
      price: Number(p.value) || 0, currency: String(p.currency || ""),
      cat_id: String(c.categoryId || ""), cat_name: String(c.categoryName || "").slice(0, 80),
      image: String(((x && x.image) || {}).imageUrl || ""),
      url: String((x && x.itemWebUrl) || ""),
    };
  });
  return { ok: true, items };
}
/* 似た出品に多いカテゴリ（多い順）。 */
function photoCats(items) {
  const by = {};
  for (const x of items || []) {
    if (!/^\d{2,9}$/.test(x.cat_id)) continue;
    const o = by[x.cat_id] || (by[x.cat_id] = { id: x.cat_id, name: x.cat_name, n: 0 });
    o.n++;
  }
  return Object.values(by).sort((a, b) => b.n - a.n).slice(0, 5);
}
async function handlePhoto(env, body) {
  const log = [];
  const raw = Array.isArray(body && body.images) ? body.images : [];
  if (!raw.length) return { status: 400, out: { error: "no_images", detail: "写真がありません" } };
  if (raw.length > PHOTO_MAX_IMAGES) return { status: 400, out: { error: "too_many_images", max: PHOTO_MAX_IMAGES } };
  const imgs = raw.map(photoB64);
  if (imgs.some((x) => !x))
    return { status: 400, out: { error: "bad_image", detail: "JPEG の写真（base64・長い辺 1024px ほど）を送ってください" } };
  const ck = PHOTO_CACHE_VER + await sha256Hex(imgs.join("|"));
  if (!(body && body.force)) {
    let hit = null;
    try { hit = JSON.parse(String(await env.TITLE_CACHE.get(ck) || "null")); } catch (e) { hit = null; }
    if (hit && hit.read && hit.fields) return { status: 200, out: Object.assign({}, hit, { cached: true }) };
  }
  const [obj, eb] = await Promise.all([photoAskClaude(env, imgs, log), photoEbay(env, imgs[0], log)]);
  const similar = eb.items || [];
  if (!obj && !similar.length)
    return { status: 200, out: { status: "error", read: photoRead({}), fields: emptyFields(), confidence: "low",
      similar: [], cats: [], note: "写真から読み取れず、eBay にも似た出品がありませんでした", log } };
  const read = photoRead(obj || {});
  const f = obj ? figFieldsFrom(obj, read.kind === "model_kit" ? { hint: "model_kit" } : {}) : emptyFields();
  /* /figure-titles と同じく、ブランドと商品ラインは表でもそろえる（AI の揺れを吸収）。 */
  const src = [read.name_ja, read.maker, read.texts.join(" "), f.line, f.brand].join(" ");
  const mk = read.maker ? figBrand(read.maker) : "";
  if (mk) f.brand = mk;
  const ln = figLine(src);
  if (ln) { if (!f.line) f.line = ln.line; if (!f.brand) f.brand = ln.brand; }
  const nb = figBrand(f.brand) || figBrand(src);
  if (nb) f.brand = nb;
  figBrandLeadFix(f, read.name_ja, mk, log);
  f.scale = scaleFrom(read.name_ja) || "";
  f.origin = "";
  const conf = obj && ["high", "medium", "low"].includes(obj.confidence) ? obj.confidence : "low";
  const notes = [];
  if (!obj) notes.push("写真から読み取れませんでした（似た出品だけ）");
  if (!eb.ok) notes.push("eBay の似た出品を取れませんでした");
  else if (!similar.length) notes.push("eBay に似た出品がありません");
  const out = { status: obj ? "review" : "error", read, fields: f, confidence: conf, similar, cats: photoCats(similar),
    note: notes.join("／") || "読めた内容と似た出品から選んでください" };
  /* 読めたときだけ控える（写真そのものは控えない）。 */
  if (obj && eb.ok) await env.TITLE_CACHE.put(ck, JSON.stringify(out), { expirationTtl: PHOTO_CACHE_TTL });
  return { status: 200, out: Object.assign({}, out, { log }) };
}

// 同時実行数を CONCURRENCY までに抑えて、順序は入力どおりに保つ
async function runPool(items, worker) {
  const out = new Array(items.length);
  let next = 0;
  async function lane() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try { out[i] = await worker(items[i]); }
      catch (e) { out[i] = { jan: String(items[i] && items[i].jan || ""),
                             key: String(items[i] && items[i].jan || items[i] && items[i].asin || ""),
                             status: "review", english_name: "", fields: emptyFields(),
                             sources: [], candidates: [],
                             note: "処理中にエラー: " + e.message }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, lane));
  return out;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);

    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: corsHeaders(origin) });

    // ブラウザからの呼び出しは Origin を伴う。付いていて不一致なら拒否。
    if (origin && origin !== ALLOW_ORIGIN)
      return json({ error: "forbidden_origin" }, 403, origin);
    if (!authorized(request, env))
      return json({ error: "unauthorized" }, 401, origin);
    if (!env.TITLE_CACHE)
      return json({ error: "server_misconfigured", detail: "TITLE_CACHE" }, 500, origin);

    const isFig = (url.pathname === "/figure-titles");
    const isPhoto = (url.pathname === "/photo-id");
    if (request.method !== "POST" || (url.pathname !== "/titles" && !isFig && !isPhoto))
      return json({ error: "not_found" }, 404, origin);
    if (!env.ANTHROPIC_API_KEY)
      return json({ error: "server_misconfigured", detail: "ANTHROPIC_API_KEY" }, 500, origin);
    /* 8.205 写真から特定（1回に1品・写真は2枚まで）。 */
    if (isPhoto) {
      let pb;
      try { pb = await request.json(); }
      catch (e) { return json({ error: "bad_request" }, 400, origin); }
      const r = await handlePhoto(env, pb);
      return json(r.out, r.status, origin);
    }

    let body;
    try { body = await request.json(); }
    catch (e) { return json({ error: "bad_request" }, 400, origin); }
    const items = Array.isArray(body && body.items) ? body.items : null;
    if (!items || !items.length) return json({ error: "no_items" }, 400, origin);
    if (items.length > MAX_ITEMS)
      return json({ error: "too_many_items", max: MAX_ITEMS }, 400, origin);

    const force = !!(body && body.force);
    const results = await runPool(items, (it) =>
      isFig ? handleFigure(env, it, force) : handleItem(env, it, force));
    return json({ results }, 200, origin);
  },
};

/* 受け入れテスト用に、外部通信を伴わない小さな関数だけ公開する。
   本番の動きには関与しない（fetch からは使わない）。 */
export const __test = { platformsIn, platformKey, filterCandidates, keyRole, eqKey,
                        figNeedAspects, figAspectRule,
                        figCodesIn, figCodeFill, figBrand, figBrandLead, figBrandLeadFix, FIG_SYSTEM, figAliasClean, FIG_FIELDS,
                        figFieldsFrom, photoB64, photoRead, photoCats, PHOTO_MODEL, PHOTO_SYSTEM,
                        figNameHash };
