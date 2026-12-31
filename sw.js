// バージョンを変えるとキャッシュが更新されます
const V = 'pj-pricing-v499';
const ASSETS = [
  './',
  './index.html',
  // 使い方マニュアル（6.150）。⚙から分けた別ページ。
  // オフラインでも読めるよう、index.html と同じ版で束ねて入れる。
  './manual.html',
  // 値付けの式（index.html と pj-sync が同じファイルを読む）。
  // index.html と必ずセットで更新されるよう、バージョン（V）で束ねて入れておく。
  './shared/pricing.js',
  // MW の在庫CSVの読み方（【P】）。pj-sync も同じこのファイルを読む。
  './shared/mwcsv.js',
  './shared/mwstat.js',
  // Shopify の商品CSV（【U の改】）と会員に出す販売価格（【2】）。
  // v252 で shopcsv.js を入れ忘れていたので、ここで一緒に束ねる。
  './shared/shopcsv.js',
  './shared/subprice.js',
  // Amazon の手数料の目安（7.137）。pj-sync も同じこのファイルを読む。
  './shared/mwfee.js',
  // MW のサイトの URL（7.138）。pj-sync も同じこのファイルを読む。
  './shared/mwsite.js',
  // 8.101 MW と Amazon が同じ商品かの見立て。pj-sync も同じこのファイルを読む。
  './shared/mwmatch.js',
  // 8.108 eBay の英題の決まり（種類の語・宣伝の言葉・全部大文字・80字）。
  './shared/titlefit.js',
  './shared/edition.js',
  // 8.214 ストアカテゴリの振り分け（pj-sync も同じこのファイルを読む）。
  './shared/storecat.js',
  './shared/shipq.js',
  // 8.127 アメリカの関税が高い種類の決まり（pj-sync も同じこれを読む）。
  './shared/dutyrule.js',
  './shared/ttbx.js',
  './shared/amcd.js',
  // 8.132 無料の人に見せる商品（10点）の選び方（pj-sync も同じこれを読む）。
  './shared/subfree.js',
  // 8.260 バリエーション出品の決まり（pj-sync も同じこれを読む）。
  './shared/varlist.js',
  // 会員向け Discord のプランとカード（8.11）。pj-sync も同じこれを読む。
  './shared/subplan.js',
  // 8.37 売り方ごとの「赤字にならない売値」（率・送料・梱包材は⚙）。
  './shared/sellway.js',
  // 8.29 買うかどうかの目安（札・売れ行き・値動き・ライバル・最低価格）。
  './shared/subguide.js',
  './shared/subcard.js',
  // 8.46 会員チャンネルの「今週の一覧（目次）」。pj-sync も同じこれを読む。
  './shared/subindex.js',
  // 8.47 売れ行きの推定（Amazon の順位から・換算表は1か所）。
  './shared/rankspd.js',
  // 8.49 採寸が無い品の送り方と重さの目安（種類の表は1か所）。
  './shared/shipguess.js',
  // 8.80 会員向けの自動配信（時刻・配信前のチェック・報告の文は1か所）。
  './shared/subauto.js',
  // 海外向け Shopify の商品CSV（6.188）。pj-sync も同じこれを読む。
  './shared/osscsv.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-32.png'
];

/* バーコードの読み取りの部品（6.92）。版を固定して jsdelivr から読む。
   ・**別に入れて、失敗しても install を止めない**（CDN が落ちている日に
     アプリ全体が入らなくなるのを避ける）
   ・内容は版で固定されているので、取れたらキャッシュ優先で返す */
const EXTRA = [
  'https://cdn.jsdelivr.net/npm/@zxing/browser@0.2.1/umd/zxing-browser.min.js',
  /* 8.182 写真の背景を白にする部品（onnxruntime-web・MIT）の小さいファイル。本体の .wasm（約11MB）と
     モデルは、画面が自分の控え（pj-bg-v1）に入れる（使う人だけが取る）。 */
  'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.js',
  'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort-wasm-simd-threaded.mjs'
];

/* 先読みは必ずサーバーから取り直す（cache:'reload'）。
   素の addAll はブラウザのHTTPキャッシュを通すので、Pages が付ける短い max-age の
   あいだは古い index.html が新しいキャッシュに入ってしまい、
   「SWは新しいのに画面は古い」状態の原因になる。 */
self.addEventListener('install', e => {
  const reqs = ASSETS.map(u => new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(V).then(c => c.addAll(reqs)).then(() => self.skipWaiting()));
  /* 外から読む部品は**別に**入れる。1つでも失敗すると addAll は全部やめて
     しまうので、本体（ASSETS）と同じ待ち受けに混ぜない。 */
  e.waitUntil(caches.open(V).then(c => Promise.all(
    EXTRA.map(u => c.add(new Request(u, { cache: 'reload', mode: 'cors' }))
      .catch(() => {})))));
});

/* 8.182 写真の背景を白にするモデル・部品の控え（画面が自分で入れる）。版を上げても消さない
   （約16MB を毎回取り直さない）。中身は版を固定した URL だけなので古くならない。 */
const KEEP = /^pj-bg-/;
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== V && !KEEP.test(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      /* 開いたままの画面に知らせる。clients.claim() はSWを引き継ぐだけで、
         画面のHTMLは古いまま残る（ホーム画面アプリでは特に起きやすい）。 */
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then(cs => {
        const v = (/pj-pricing-(v\d+)/.exec(V) || [])[1] || V;
        cs.forEach(c => { try { c.postMessage({ version: v }); } catch (err) {} });
      })
  );
});

/* いま動いているSW自身の版を答える。画面側はこれを APP_V（HTML自身の版）と
   見比べて、古いHTMLのまま動いていないかを見分ける。 */
self.addEventListener('message', e => {
  if (e.data && e.data.ask === 'version') {
    const v = (/pj-pricing-(v\d+)/.exec(V) || [])[1] || V;
    if (e.ports && e.ports[0]) e.ports[0].postMessage({ version: v });
    else if (e.source && e.source.postMessage) e.source.postMessage({ version: v });
  }
});

// ネットワーク優先・失敗したらキャッシュ（更新を取りこぼさず、圏外でも動く）
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // 外部API（為替の自動取得など）はSWを素通りさせる。キャッシュに載せる意味がなく、
  // 失敗時にこのSWが index.html を返すとJSONの取得失敗と区別できなくなるため。
  /* 外から読む部品（EXTRA）だけは、キャッシュ優先で返す（版で固定されている）。
     圏外でもカメラの読み取りが使えるようにするため。 */
  if (EXTRA.indexOf(e.request.url) >= 0) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(V).then(c => c.put(e.request, copy)).catch(() => {});
        return res;
      })));
    return;
  }
  if (new URL(e.request.url).origin !== self.location.origin) return;
  /* 8.182 切り抜きのモデルは画面が自分の控え（pj-bg-v1）で扱う。ここでは素通り（二重に控えない）。 */
  if (/\/models\//.test(new URL(e.request.url).pathname)) return;
  /* 画面そのもの（HTML）は、ブラウザのHTTPキャッシュを通さずに取り直す。
     通してしまうと古いHTMLが返り、SWだけ新しい状態になることがある。 */
  const doc = e.request.mode === 'navigate' || e.request.destination === 'document';
  const req = doc ? new Request(e.request.url, { cache: 'reload', credentials: 'same-origin' })
                  : e.request;
  e.respondWith(
    fetch(req)
      .then(r => {
        const copy = r.clone();
        caches.open(V).then(c => c.put(e.request, copy)).catch(() => {});
        return r;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
