-- pj-sync の D1 スキーマ（フェイズA）
-- 適用:  npx wrangler d1 execute pj-sync --remote --file=./schema.sql
--
-- 突き合わせの主キーは「ASIN＋新品/中古」。せどりすとSKUは個体ごと（仕入日・原価入り）に
-- 変わるため、商品単位の items と個体単位の skus に分ける。
-- 購入者の個人情報（氏名・住所・メール）はどの表にも置かない。

-- 商品単位。eBayの出品1つに対して1行。
CREATE TABLE IF NOT EXISTS items (
  asin             TEXT NOT NULL,
  cond             TEXT NOT NULL,              -- 'new' / 'used'
  scope            TEXT NOT NULL DEFAULT 'unknown',  -- 'ebay' / 'out' / 'unknown'
  title            TEXT,
  ebay_item_id     TEXT,
  ebay_sku         TEXT,                       -- eBayのCustomLabel（E-<ASIN>[-U] など）
  ebay_qty         INTEGER,
  ebay_price       REAL,
  ebay_currency    TEXT,
  ebay_seen_at     TEXT,                       -- eBayから取り込んだ時刻
  ebay_start       TEXT,                       -- 出品開始日時（ListingDetails.StartTime）
  ebay_ship_profile TEXT,                      -- 配送ポリシー名（SellerProfiles）。NULLは未取得
  /* ベストオファーの設定。値段を下げるときは自動拒否額も一緒に下げないと
     「Auto decline amount cannot be greater than or equal to the Buy It Now price」
     （22003）で失敗する。NULL は未取得（列を出さない＝勝手にオンにしない）。 */
  ebay_bo          INTEGER,
  ebay_bo_accept   REAL,
  ebay_bo_decline  REAL,
  /* アップロード結果が Failure だった理由（写真が小さい・ベストオファー金額など）。
     直って次の Revise が通ったら消す。 */
  revise_err       TEXT,
  revise_err_at    TEXT,
  fba_available    INTEGER,
  fba_inbound      INTEGER,
  fba_reserved     INTEGER,
  /* 予約済みの内訳。NULL は「内訳をまだ取っていない」（合計で判定する）。
     cust  … 顧客注文（本当に売れた。これが1以上のときだけ「予約済みのみ」とする）
     trans … FC間の移管／proc … FCでの受領・処理中（納品した直後はここに入る） */
  fba_res_cust     INTEGER,
  fba_res_trans    INTEGER,
  fba_res_proc     INTEGER,
  fba_seen_at      TEXT,
  mode             TEXT,                       -- 'hold' / 'restock' / 'end'（pj_priceの在庫0時の動作）
  one_off          INTEGER NOT NULL DEFAULT 0,
  -- 一点物かどうかを人が決めたか。0 は「分からない」（出品リストに無い過去の出品）
  one_off_known    INTEGER NOT NULL DEFAULT 0,
  fba_link         INTEGER NOT NULL DEFAULT 0,
  -- 手元在庫あり（仕入れてすぐeBayに出し、FBA納品はその後）。
  -- 立っている行は FBA 0 でも売り越し扱いにしない。pj_price から POST /listings で送る。
  on_hand          INTEGER NOT NULL DEFAULT 0,
  amazon_lowest    REAL,
  amazon_lowest_n  INTEGER,                    -- 最安値と同じ値段の出品者数（1なら注意）
  amazon_offers    INTEGER,                    -- 見えている出品件数
  -- 安い順に最大10件の [{p:値段(本体+送料), c:状態(SubCondition)}]。
  -- 許容差額の中に何人いるか、「可」だけかどうかは pj_price 側で判定する。
  amazon_offers_json TEXT,
  amazon_lowest_at TEXT,
  /* 中古（used / cart）の行だけに入る「新品の最安値」。
     新品のほうが安いときは、そちらを値付けの基準にする（中古がその値段で
     売れる前提が成り立たないため）。判定と表示は pj_price 側。 */
  amazon_new_low   REAL,
  amazon_new_n     INTEGER,
  amazon_new_at    TEXT,
  /* 再調達で出し直した「いまの状態」。pj_price が再調達CSVの書き出しのときに送る。
     mode（在庫0のときの動作）とは別物：mode='restock' は出品リストで決める方針で、
     こちらは「いま、FBA在庫なしのままAmazon最安値基準で出し続けている」行の印。 */
  restocking       INTEGER NOT NULL DEFAULT 0,
  restock_at       TEXT,                       -- 再調達に切り替えた時刻
  restock_price    REAL,                       -- そのときeBayに入れた売値（USD）
  -- その売値で損益分岐に収まる仕入値の上限（円）。Amazonの最安値がこれを超えたら赤字。
  -- 計算式（為替・手数料・重量）は pj_price 側の設定で変わるので、Workerは数字だけ持つ。
  restock_max_cost INTEGER,
  restock_skip_acc INTEGER,                    -- その上限を「可」を除いて出したか（0/1）
  /* 無在庫出品の印。手元にもFBAにも在庫を持たず、売れてから仕入れる出品。
     CustomLabel が M-<ASIN>[-U] の行は取り込みで自動的に立つ。既存の出品は
     pj_price のボタンで手動で立てる。立っている行は売り越し系の警告を出さない。 */
  dropship         INTEGER NOT NULL DEFAULT 0,
  /* カートリッジのみ（cond='cart'）の手元在庫数。FBAに送らず手元から出すので、
     eBayの数量と合っているかをこれで見張る。NULL はまだ送っていない（見張らない）。 */
  hand_qty         INTEGER,
  /* 価格の元データ。出品CSVのリストを空にしても推奨売値・最低売値を出せるように、
     pj_price が書き出し・名簿のときに送る（NULL は未送信＝既定値を使う）。 */
  weight_g         INTEGER,                    -- 実重量（梱包込）
  cost_yen         INTEGER,                    -- 仕入値（手直し後）
  sold_usd         REAL,                       -- 相場（総額$）
  /* eBay優先の印。1 なら「Amazonの方が得」の引き上げ（Amazon同等ライン）を使わない。
     Amazonの最安値が高いだけで売れていない商品や、eBayで実績を作りたい商品に立てる。 */
  ebay_first       INTEGER NOT NULL DEFAULT 0,
  /* 3日ごとの値下げの記録。端末を変えても続きから動くよう D1 に置く。
     自動値下げ（Cron が eBay を直接変える）でも同じ列を進める
     （CSVと二重に下げないため）。 */
  mark_at          TEXT,                       -- 最後に値下げした時刻（CSV・自動とも）
  mark_stop        INTEGER NOT NULL DEFAULT 0, -- 1 なら値下げしない
  /* 自動値下げの値下げ幅。出品時（または自動値下げを初めて有効にした時点の売値）で
     決めて保存し、途中で変えない。式は pj_price 側の設定で変わるので数字だけ持つ。 */
  md_step          REAL,                       -- 1回の値下げ幅（$・最低1）
  md_start         REAL,                       -- 幅を決めたときの開始価格（$）
  md_floor         REAL,                       -- 幅を決めたときの最低売値（$）
  md_n             INTEGER,                    -- 幅を決めたときの回数（既定10）
  md_done          INTEGER NOT NULL DEFAULT 0, -- 自動で下げた回数
  /* eBayのセール（Promotional Sale／Markdown Manager）が設定されている出品。
     1 なら自動値上げ・自動値下げの対象から外す。セールが終われば次の取り込みで 0 に戻る。
     ebay_price（CurrentPrice）は**セール後の値段**なので、利益はそのまま計算してよい。 */
  ebay_sale        INTEGER,
  ebay_sale_orig   REAL,                      -- セール前の値段（$・migrate-0019）
  ebay_sale_end    TEXT,                      -- セールが終わる時刻（ISO・migrate-0019）
  /* 写真を eBay 保管（EPS）に切り替えた印（migrate-0020）。
     1 なら切り替え済みで、二度切り替えない。まだ 0 の出品は Vendor のまま。 */
  pics_eps         INTEGER NOT NULL DEFAULT 0,
  pics_eps_at      TEXT,                      -- 切り替えた時刻
  pics_n           INTEGER,                   -- 切り替え後の写真の枚数
  /* フェイズB（migrate-0021）。FBAで売れたら数量0にし、再調達の行は予定に載せる。
     pb_want（再調達の売値）は pj_price が計算して送る。 */
  pb_act           TEXT,                      -- 'zero' / 'restock' / 'unknown'
  pb_why           TEXT,
  pb_at            TEXT,
  pb_done_at       TEXT,
  pb_fail          INTEGER NOT NULL DEFAULT 0,
  pb_skip          INTEGER NOT NULL DEFAULT 0,
  pb_want          REAL,
  pb_max_cost      INTEGER,
  pb_want_at       TEXT,
  /* メルカリ・ヤフオクの検索語（手で直したもの）。空は「自動で作る」。
     出品CSVタブと販売連携タブで共通に使う。 */
  search_kw        TEXT,
  /* 売値の見直しの自動反映（migrate-0018）。pj_price が計算して送る数字。
     rv_want より上げることはなく、rv_floor より下げることもない。 */
  rv_want          REAL,                      -- 出すべき売値（$）
  rv_floor         REAL,                      -- 最低利益ライン（$）
  rv_kind          TEXT,                      -- 相場の判断 rec/match/none/skip
  rv_max_cost      INTEGER,                   -- その売値での仕入値の上限（円）
  rv_at            TEXT,                      -- 目標を受け取った時刻
  rv_done_at       TEXT,                      -- 最後に eBay へ反映した時刻
  rv_fail          INTEGER NOT NULL DEFAULT 0,-- 連続失敗の回数（3でお知らせ）
  /* 再調達中の売値の追従（migrate-0022）。restocking=1 の行だけ、
     Amazon最安値の動きに合わせて上げも下げも自動で反映する。
     rk_want（目標の売値）は pj_price が計算して送る。 */
  rk_want          REAL,                      -- 目標の売値（$）
  rk_floor         REAL,                      -- 最低売値（$）。これより下げない
  rk_low           REAL,                      -- 基準にした Amazon最安値（円）
  rk_n             INTEGER,                   -- 最安グループの人数（2人未満は下げを保留）
  rk_max_cost      INTEGER,                   -- その売値での仕入値の上限（円）
  rk_want_at       TEXT,                      -- 目標を受け取った時刻（24時間で古い）
  rk_at            TEXT,                      -- 予定を立てた時刻
  rk_done_at       TEXT,                      -- 反映した時刻
  rk_fail          INTEGER NOT NULL DEFAULT 0,-- 連続失敗の回数
  /* 売れた値段で保ち、同じ値段で再出品する（migrate-0023）。
     値下げの途中で売れたら、その値段が「売れる値段」だと分かったということ
     なので、それ以上下げない（値上げもしない）。 */
  sold_keep        INTEGER NOT NULL DEFAULT 0,-- 売れた値段で保つ
  sold_price       REAL,                      -- 売れた時点の出品価格（$）
  sold_kept_at     TEXT,                      -- 売れた日時（eBayの注文）
  sk_act           TEXT,                      -- 再出品の予定 'relist'
  sk_why           TEXT,                      -- できない理由
  sk_at            TEXT,                      -- 判定した時刻
  sk_done_at       TEXT,                      -- 再出品した時刻
  sk_fail          INTEGER NOT NULL DEFAULT 0,-- 連続失敗の回数
  /* 仕入れ先（将来のマッチングワールド）。buySource() が見る形だけ用意してある。 */
  mw_low           REAL,                      -- 仕入れ値（円・送料込み）
  mw_low_at        TEXT,                      -- その取得日時
  mw_n             INTEGER,                   -- 同じ値段の出品者数（相当）
  mw_stock         INTEGER,                   -- 在庫 1=あり／0=なし／NULL=不明
  updated_at       TEXT NOT NULL,
  PRIMARY KEY (asin, cond)
);
CREATE INDEX IF NOT EXISTS idx_items_scope ON items(scope);
CREATE INDEX IF NOT EXISTS idx_items_sku   ON items(ebay_sku);
CREATE INDEX IF NOT EXISTS idx_items_dropship ON items(dropship);

-- 個体単位。せどりすとSKU（カテゴリ-仕入日-状態コード-ASIN-仕入原価）。
CREATE TABLE IF NOT EXISTS skus (
  seller_sku        TEXT PRIMARY KEY,          -- Amazonの出品SKU＝せどりすとSKU
  asin              TEXT NOT NULL,
  cond              TEXT NOT NULL,
  cond_code         TEXT,                      -- N / UM / UVG / UG / UA / UKN
  prefix            TEXT,                      -- game / hobby / toy / dvd …
                                               -- mwgame / mwhobby は MW 仕入れ（7.77）
  buy_src           TEXT,                      -- 'mw'（MWから）/ 'other'（店舗仕入れなど）
  mw_sha            TEXT,                      -- MW の社
  jan               TEXT,
  cost_src          INTEGER,                   -- 卸値×1.1＋仕入れ送料（円）
  scope             TEXT NOT NULL DEFAULT 'unknown',
  purchased_on      TEXT,                      -- 仕入日（SKUの2番目）
  cost              INTEGER,                   -- 仕入原価（SKUの5番目）
  ebay_custom_label TEXT,
  title             TEXT,
  fba_available     INTEGER,
  fba_inbound       INTEGER,
  fba_reserved      INTEGER,
  -- 予約済みの内訳（items と同じ。NULL は未取得）
  fba_res_cust      INTEGER,
  fba_res_trans     INTEGER,
  fba_res_proc      INTEGER,
  fba_seen_at       TEXT,
  active            INTEGER NOT NULL DEFAULT 1, -- 0 は在庫0の過去SKU（照会対象から外す）
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_skus_key    ON skus(asin, cond);
CREATE INDEX IF NOT EXISTS idx_skus_active ON skus(active, scope);

-- 注文。保存するのは注文ID・SKU・数量・金額・日時・状態だけ。
CREATE TABLE IF NOT EXISTS orders (
  channel    TEXT NOT NULL,                    -- 'amazon' / 'ebay'
  order_id   TEXT NOT NULL,
  line_id    TEXT NOT NULL DEFAULT '',
  sku        TEXT,
  asin       TEXT,
  cond       TEXT,
  qty        INTEGER,
  amount     REAL,
  currency   TEXT,
  ordered_at TEXT,
  status     TEXT,
  created_at TEXT NOT NULL,
  -- 販売経路。Amazon.co.jp は売上、Non-Amazon は Amazon が作る返送か自分のMCF。
  sales_channel   TEXT,
  kind            TEXT,    -- 'sale' / 'removal' / 'mcf'（出品者注文IDが PJ- で始まる）
  seller_order_id TEXT,
  PRIMARY KEY (channel, order_id, line_id)
);
CREATE INDEX IF NOT EXISTS idx_orders_at  ON orders(ordered_at);
CREATE INDEX IF NOT EXISTS idx_orders_kind ON orders(kind, ordered_at);
CREATE INDEX IF NOT EXISTS idx_orders_key ON orders(asin, cond);

-- Amazonの注文明細（getOrderItems）の待ち行列。
-- getOrderItems は 0.5回/秒しか呼べないので、1回の実行では上限件数まで取り、
-- 残りは次回に回す。done_at が入っている注文は二度と明細を取り直さない。
CREATE TABLE IF NOT EXISTS order_queue (
  order_id   TEXT PRIMARY KEY,
  status     TEXT,
  ordered_at TEXT,
  sales_channel   TEXT,
  kind            TEXT,
  seller_order_id TEXT,
  lines      INTEGER,
  tries      INTEGER NOT NULL DEFAULT 0,
  done_at    TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_queue_pending ON order_queue(done_at, ordered_at);

-- 検出したイベント。dedup_key が同じものは二重に入らない（通知の重複防止）。
CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL,
  asin        TEXT,
  cond        TEXT,
  sku         TEXT,
  dedup_key   TEXT NOT NULL UNIQUE,
  detail      TEXT,                             -- JSON（個人情報は入れない）
  created_at  TEXT NOT NULL,
  notified_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_pending ON events(notified_at, created_at);
CREATE INDEX IF NOT EXISTS idx_events_key     ON events(asin, cond, created_at);

-- 各取り込みの最終時刻・カーソル（差分取得用）
CREATE TABLE IF NOT EXISTS sync_state (
  k          TEXT PRIMARY KEY,
  v          TEXT,
  updated_at TEXT NOT NULL
);

-- 実行ログ。CPU時間は Worker の中から測れないため入れない（Cloudflare側のログで見る）。
CREATE TABLE IF NOT EXISTS sync_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  kind         TEXT NOT NULL,                   -- orders / inventory / rollcall / sweep / pricing / notify
  started_at   TEXT NOT NULL,
  finished_at  TEXT,
  elapsed_ms   INTEGER,                         -- 壁時計（I/O待ちを含む）
  subrequests  INTEGER NOT NULL DEFAULT 0,
  pages        INTEGER NOT NULL DEFAULT 0,
  skus         INTEGER NOT NULL DEFAULT 0,
  rows_written INTEGER NOT NULL DEFAULT 0,
  events       INTEGER NOT NULL DEFAULT 0,
  errors       INTEGER NOT NULL DEFAULT 0,
  note         TEXT
);
CREATE INDEX IF NOT EXISTS idx_runs_at ON sync_runs(started_at);

-- 自動値下げの実行結果（1日1行が基本）。
CREATE TABLE IF NOT EXISTS md_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  mode       TEXT NOT NULL,                    -- 'plan' / 'on'
  picked     INTEGER NOT NULL DEFAULT 0,
  changed    INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  capped     INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_md_runs_at ON md_runs(at);

-- 売値の見直しの自動反映（1日1行が基本）。確認モードの回も残す。
CREATE TABLE IF NOT EXISTS rv_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  mode       TEXT NOT NULL,                    -- 'confirm' / 'auto' / 'approve'
  picked     INTEGER NOT NULL DEFAULT 0,
  changed    INTEGER NOT NULL DEFAULT 0,
  zeroed     INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  capped     INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rv_runs_at ON rv_runs(at);

-- 1行＝1回の変更（変更前後の売値つき）。
CREATE TABLE IF NOT EXISTS rv_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  item_id    TEXT,
  kind       TEXT NOT NULL,                    -- 'up' / 'zero'
  from_price REAL,
  to_price   REAL,
  ok         INTEGER NOT NULL DEFAULT 0,
  why        TEXT
);
CREATE INDEX IF NOT EXISTS idx_rv_log_at ON rv_log(at);
CREATE INDEX IF NOT EXISTS idx_rv_log_key ON rv_log(asin, cond, at);

/* フェイズBの実行の記録（migrate-0021）。 */
CREATE TABLE IF NOT EXISTS pb_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  mode       TEXT NOT NULL,
  picked     INTEGER NOT NULL DEFAULT 0,
  zeroed     INTEGER NOT NULL DEFAULT 0,
  restocked  INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  capped     INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pb_runs_at ON pb_runs(at);
CREATE TABLE IF NOT EXISTS pb_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  item_id    TEXT,
  kind       TEXT NOT NULL,
  from_qty   INTEGER,
  to_qty     INTEGER,
  from_price REAL,
  to_price   REAL,
  ok         INTEGER NOT NULL DEFAULT 0,
  why        TEXT
);
CREATE INDEX IF NOT EXISTS idx_pb_log_at ON pb_log(at);
CREATE INDEX IF NOT EXISTS idx_pb_log_key ON pb_log(asin, cond, at);

/* 再調達中の売値の追従の記録（migrate-0022）。 */
CREATE TABLE IF NOT EXISTS rk_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  mode       TEXT NOT NULL,
  picked     INTEGER NOT NULL DEFAULT 0,
  up         INTEGER NOT NULL DEFAULT 0,
  down       INTEGER NOT NULL DEFAULT 0,
  zeroed     INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  held       INTEGER NOT NULL DEFAULT 0,
  capped     INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rk_runs_at ON rk_runs(at);
CREATE TABLE IF NOT EXISTS rk_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  item_id    TEXT,
  kind       TEXT NOT NULL,
  from_price REAL,
  to_price   REAL,
  low        REAL,
  ok         INTEGER NOT NULL DEFAULT 0,
  why        TEXT
);
CREATE INDEX IF NOT EXISTS idx_rk_log_at ON rk_log(at);
CREATE INDEX IF NOT EXISTS idx_rk_log_key ON rk_log(asin, cond, at);

/* 売れた値段での再出品の記録（migrate-0023）。 */
CREATE TABLE IF NOT EXISTS sk_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  mode       TEXT NOT NULL,
  picked     INTEGER NOT NULL DEFAULT 0,
  relisted   INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  skipped    INTEGER NOT NULL DEFAULT 0,
  capped     INTEGER NOT NULL DEFAULT 0,
  ended      INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sk_runs_at ON sk_runs(at);
CREATE TABLE IF NOT EXISTS sk_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  item_id    TEXT,
  kind       TEXT NOT NULL,
  price      REAL,
  buy_low    REAL,
  buy_src    TEXT,
  ok         INTEGER NOT NULL DEFAULT 0,
  why        TEXT
);
CREATE INDEX IF NOT EXISTS idx_sk_log_at ON sk_log(at);
CREATE INDEX IF NOT EXISTS idx_sk_log_key ON sk_log(asin, cond, at);

-- ===== マッチングワールド（MW）の在庫（migrate-0024）=====
-- マッチングワールド（MW）の在庫CSVを置く（2026-10-25・段取りA）
--
-- 主キーは**連番**。(jan, sha) は索引にする。
-- 同じ (jan, 社) の行が約169組あるため、(jan, sha) を主キーにすると行が消える
-- （同じ商品を倉庫違い・ロット違いで2行に分けているように見える）。
-- 差分の突き合わせには **(jan, sha, idx)** を使う。idx は同じ (jan, sha) が
-- CSV に現れた順（0,1,2…）。これで行を取り違えずに UPSERT できる。
/* ===== 流したマイグレーションの控え（7.116）=====
   GitHub Actions（スマホ）と手元の PowerShell のどちらで流しても
   二重にならないように、流したファイル名を D1 自身に覚えさせる。
     src … 'pc'（手元）／'actions'（GitHub Actions） */
CREATE TABLE IF NOT EXISTS _migrations (
  file TEXT PRIMARY KEY,
  at   TEXT NOT NULL,
  src  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_migrations_at ON _migrations(at);

CREATE TABLE IF NOT EXISTS mw_stock (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  jan        TEXT NOT NULL,
  sha        TEXT NOT NULL,                    -- 社（仕入れ元）
  idx        INTEGER NOT NULL DEFAULT 0,       -- 同じ (jan,社) の何番目か
  kishu      TEXT,                             -- 機種（NS / P5 / b2cchara_figure …）
  name       TEXT,
  list_price INTEGER,                          -- 定価
  release    TEXT,                             -- 発売日
  cond       TEXT,                             -- 新・中（新品 / 新古 / 中古）
  wholesale  INTEGER,                          -- 卸値（**税抜**）
  stock      INTEGER,                          -- 掲載数
  note       TEXT,                             -- 備考
  ship_text  TEXT,                             -- 出荷日（そのままの文字）
  ship_days  INTEGER,                          -- 営業日数（読めないものは 99）
  row_hash   TEXT NOT NULL,                    -- 中身のハッシュ（差分の判定）
  pick       INTEGER NOT NULL DEFAULT 0,       -- JANごとに選んだ仕入れ元か
  seen_at    TEXT NOT NULL,                    -- 最後に CSV にあった時刻
  gone_at    TEXT,                             -- 欠品（CSV から消えた）時刻
  back_at    TEXT,                             -- 欠品から戻った時刻（7.121）
  rel_ymd    TEXT,                             -- 8.203 読んだ発売日 YYYY-MM-DD／TBD（未定）／''（読めない）
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mw_key  ON mw_stock(jan, sha, idx);
CREATE INDEX IF NOT EXISTS idx_mw_jan        ON mw_stock(jan);
CREATE INDEX IF NOT EXISTS idx_mw_seen       ON mw_stock(seen_at);
CREATE INDEX IF NOT EXISTS idx_mw_pick       ON mw_stock(pick, gone_at);
CREATE INDEX IF NOT EXISTS idx_mw_kishu      ON mw_stock(kishu, cond, ship_days, stock);
CREATE INDEX IF NOT EXISTS idx_mw_back       ON mw_stock(back_at);

-- 取り込み1回ぶんの記録（画面の「前回の取り込み」に出す）
CREATE TABLE IF NOT EXISTS mw_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  rows_in    INTEGER NOT NULL DEFAULT 0,       -- CSV の行数
  added      INTEGER NOT NULL DEFAULT 0,
  changed    INTEGER NOT NULL DEFAULT 0,
  same       INTEGER NOT NULL DEFAULT 0,
  gone       INTEGER NOT NULL DEFAULT 0,       -- 欠品にした行
  back       INTEGER NOT NULL DEFAULT 0,       -- 欠品から戻った行
  picked     INTEGER NOT NULL DEFAULT 0,       -- JANごとに選んだ行
  unreadable INTEGER NOT NULL DEFAULT 0,       -- 出荷日が読めなかった行
  warn       TEXT,                             -- 行数が減りすぎたときの警告
  note       TEXT,
  src        TEXT NOT NULL DEFAULT 'hand',    -- 'auto'（pj-sync）／'hand'（画面）
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mw_runs_at ON mw_runs(at);

-- 在庫CSVを取りに行った1回ぶんの記録（7.120・【P】）
-- 「変わったか」だけを見た回も残すので、mw_runs とは別に持つ。
CREATE TABLE IF NOT EXISTS mw_csv_runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  at           TEXT NOT NULL,
  src          TEXT NOT NULL DEFAULT 'auto',  -- 'auto'（Cron）／'hand'（⚙のボタン）
  http         INTEGER NOT NULL DEFAULT 0,    -- HEAD/GET の応答
  changed      INTEGER NOT NULL DEFAULT 0,    -- 前回と変わっていたか
  took         INTEGER NOT NULL DEFAULT 0,    -- 本体を取ったか
  bytes        INTEGER NOT NULL DEFAULT 0,
  rows_in      INTEGER NOT NULL DEFAULT 0,
  added        INTEGER NOT NULL DEFAULT 0,
  changed_rows INTEGER NOT NULL DEFAULT 0,
  gone         INTEGER NOT NULL DEFAULT 0,
  elapsed_ms   INTEGER NOT NULL DEFAULT 0,
  ok           INTEGER NOT NULL DEFAULT 0,
  why          TEXT,
  stock_at     TEXT,                           -- 取り込みに使った日時（7.121）
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mw_csv_runs_at ON mw_csv_runs(at);

/* ===== MW 無在庫：eBay の相場と MW の画像（7.62・7.63）===== */
-- eBay の相場。JAN（GTIN）で Browse API を引いた結果を控える。
-- 7日に1回までしか取り直さないので、checked_at で古さを見る。
/* ===== MW 在庫の動きの記録と目安（7.126・【T】）===== */
-- 掲載数が**変わった回だけ**を残す（90日）。合計は mw_stat に積む。
--
-- mw_move … 掲載数が**変わった回だけ**を残す（変わらない回は書かない）。
--            90日より古い行は日次で捨てる（合計は mw_stat に残る）。
-- mw_stat … (JAN, 社) ごとの**全期間の合計**。取り込みのたびに足していくので、
--            mw_move を捨てても「売れる速さ（全期間）」が出せる。
--
-- 容量の見積もり（12,000行・1日8回の取り込み）
--   ・1回に数が動く行は 200〜600 行ほど（同じ回の「変わらない行」は書かない）
--   ・1日 2,000〜5,000 行 → 90日で 18万〜45万行。1行 60バイトほどなので 11〜27MB
--   ・mw_stat は (JAN,社) ごとに1行だけ（2万行ほど・2MB ほど）
--   ・書き込みは1行の変化につき 2文（mw_move＋mw_stat）。1便（400行）の中で
--     数が動くのは一部なので、D1 の「1回の実行で 1,000問い合わせまで」に収まる

CREATE TABLE IF NOT EXISTS mw_move (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,                   -- 取り込みの日時
  jan        TEXT NOT NULL,
  sha        TEXT NOT NULL,                   -- 社（仕入れ元）
  idx        INTEGER NOT NULL DEFAULT 0,      -- 同じ (JAN,社) の何番目か
  prev       INTEGER,                         -- 前の数（新しく出た・戻ったは NULL）
  cur        INTEGER,                         -- 今の数（欠品は NULL）
  d          INTEGER NOT NULL DEFAULT 0,      -- 今の数 − 前の数（減ったら負）
  kind       TEXT NOT NULL,                   -- new/down/up/gone/back/
                                              -- wipe（一度に消えた・7.141）/
                                              -- csvback（CSV の抜けから戻った）
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mw_move_at   ON mw_move(at);
CREATE INDEX IF NOT EXISTS idx_mw_move_jan  ON mw_move(jan, at);
CREATE INDEX IF NOT EXISTS idx_mw_move_kind ON mw_move(kind, at);

CREATE TABLE IF NOT EXISTS mw_stat (
  jan        TEXT NOT NULL,
  sha        TEXT NOT NULL,
  first_at   TEXT,                            -- はじめて記録した日時
  last_at    TEXT,                            -- 最後に数が動いた日時
  down_n     INTEGER NOT NULL DEFAULT 0,      -- 減った回数
  down_qty   INTEGER NOT NULL DEFAULT 0,      -- 減った合計（売れた数の目安）
  up_n       INTEGER NOT NULL DEFAULT 0,      -- 増えた（補充）回数
  up_qty     INTEGER NOT NULL DEFAULT 0,      -- 増えた合計
  gone_n     INTEGER NOT NULL DEFAULT 0,      -- 欠品になった回数
  back_n     INTEGER NOT NULL DEFAULT 0,      -- 欠品から戻った回数
  back_qty   INTEGER NOT NULL DEFAULT 0,      -- 戻ったときの数の合計
  gone_days  REAL NOT NULL DEFAULT 0,         -- 欠品していた日数の合計
  base_qty   INTEGER,                         -- 基準の数（はじめて記録したとき・7.134）
  wipe_n     INTEGER NOT NULL DEFAULT 0,      -- 一度に消えた回数（7.141）
  wipe_qty   INTEGER NOT NULL DEFAULT 0,      -- そのとき消えた数の合計
  created_at TEXT NOT NULL,
  PRIMARY KEY (jan, sha)
);
CREATE INDEX IF NOT EXISTS idx_mw_stat_jan ON mw_stat(jan);
CREATE INDEX IF NOT EXISTS idx_mw_stat_last ON mw_stat(last_at);

CREATE TABLE IF NOT EXISTS mw_market (
  jan         TEXT PRIMARY KEY,
  n           INTEGER,   -- 見つかった出品数（即決のみ）
  n_new       INTEGER,   -- そのうち新品
  low         REAL,      -- 新品の最安値（送料込み・総額ドル）
  low_item    REAL,      -- その本体価格
  low_ship    REAL,      -- その送料（0 は送料無料）
  low_any     REAL,      -- 状態を問わない最安値（送料込み）。新品が無いとき使う
  cur         TEXT,      -- 通貨（USD 以外は参考値）
  title       TEXT,
  item_id     TEXT,
  item_url    TEXT,
  no_ship     INTEGER,   -- 送料が分からない出品が混じっていたら 1
  err         TEXT,      -- 取れなかった理由（次は1日後に取り直す）
  checked_at  TEXT,
  created_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_mw_mkt_at  ON mw_market(checked_at);
CREATE INDEX IF NOT EXISTS idx_mw_mkt_low ON mw_market(low);

-- MW の商品画像。JAN ごとに最大12枚。pos=0 がメイン。
-- 一度取れた JAN→商品ID→画像URL は控えて、二度は取りに行かない（仕様6.1）。
CREATE TABLE IF NOT EXISTS mw_img (
  jan        TEXT NOT NULL,
  pos        INTEGER NOT NULL,   -- 0 がメイン
  mw_id      TEXT,               -- MW の商品ID
  src        TEXT,               -- MW の画像URL
  url        TEXT,               -- pj-img（R2）に控えた公開URL
  w          INTEGER,
  h          INTEGER,
  long_px    INTEGER,            -- 長辺。500未満は使えない
  bytes      INTEGER,
  ct         TEXT,
  ok         INTEGER,            -- 1 = 使える（長辺500px以上）
  err        TEXT,
  at         TEXT,
  created_at TEXT,
  up         INTEGER NOT NULL DEFAULT 0,   -- 8.179 1 = 拡大して使った（migrate-0090）
  up_from    INTEGER,                      -- 8.179 拡大する前の長辺
  PRIMARY KEY (jan, pos)
);
CREATE INDEX IF NOT EXISTS idx_mw_img_jan ON mw_img(jan);
CREATE INDEX IF NOT EXISTS idx_mw_img_ok  ON mw_img(ok);

-- 相場の取得の記録
CREATE TABLE IF NOT EXISTS mw_mkt_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT,
  asked      INTEGER,   -- 調べる対象だった件数
  done       INTEGER,   -- 実際に引いた件数（API の呼び出し回数）
  hit        INTEGER,   -- 相場が見つかった件数
  none       INTEGER,   -- eBay に出品が無かった件数
  failed     INTEGER,
  left_n     INTEGER,   -- まだ残っている件数
  note       TEXT,
  created_at TEXT
);

/* ===== MW の候補を Amazon で見たとき（7.66）===== */
CREATE TABLE IF NOT EXISTS mw_amz (
  jan        TEXT PRIMARY KEY,
  asin       TEXT,      -- JAN から引いた ASIN
  name       TEXT,      -- Amazon の商品名
  /* ランキングは**大きい分類**（displayGroupRanks。ホビー・ゲームなど）。
     せどりすと と同じ見え方にする（7.91）。小分類は rank_sub に別に持つ。 */
  rank       INTEGER,   -- 大分類の順位
  rank_cat   TEXT,      -- 大分類の名前（例：ホビー）
  rank_sub     INTEGER, -- 小分類の順位（添える程度）
  rank_sub_cat TEXT,    -- 小分類の名前
  /* Amazon の商品の種類（productTypes の先頭・7.92）。
     相乗り出品のときに「この種類で必須の項目」を引くのに使う。 */
  ptype      TEXT,
  price      INTEGER,   -- 販売価格（円・送料込み）
  basis      TEXT,      -- 'カート' か '最安'
  low        INTEGER,   -- 新品の最安値（送料込み）
  /* 中古の最安値（7.115）。新品の出品者が0人のときに、
     これ×⚙の掛け率（既定120%）を売値にする。 */
  used_low   INTEGER,   -- 中古の最安値（送料込み）
  used_n     INTEGER,   -- 中古の出品者数
  used_at    TEXT,      -- 中古の最安値を取った時刻
  buybox     INTEGER,   -- カート価格（取れたときだけ）
  new_n      INTEGER,   -- 新品の出品者数
  low_n      INTEGER,   -- 最安値と同じ値段の出品者数
  amz        INTEGER,   -- 1 = Amazon本体の出品あり
  fba_n      INTEGER,   -- FBA の出品者数
  err        TEXT,      -- 取れなかった理由（次は1日後に取り直す）
  checked_at TEXT,
  /* 段ごとの時刻（7.79）。1つの checked_at だと、①で ASIN を引いた行が
     「さっき調べた行」になって③の価格の対象から外れてしまう。 */
  asin_at    TEXT,      -- ① JAN→ASIN を最後に試した時刻
  price_at   TEXT,      -- ③ 実売価格を最後に試した時刻
  /* 商品ごとの手数料（Product Fees API・7.85）。一律の率とは別に持つ。 */
  fee_ref    INTEGER,   -- 販売手数料（税抜）
  fee_fba    INTEGER,   -- FBA手数料（配送代行＋在庫管理）
  /* その内訳（7.106・migrate-0039）。せどりすと と並べて見るため。 */
  fee_fba_ship  INTEGER,   -- 配送代行手数料
  fee_fba_store INTEGER,   -- 在庫管理手数料
  /* サイズ区分（7.108・migrate-0040）。Catalog の dimensions から出す。
     SP-API の手数料には在庫管理手数料が入らないので、⚙の目安を選ぶのに使う。 */
  size_tier TEXT,          -- 's'(小型) / 'm'(標準) / 'l'(大型)
  size_cm3  INTEGER,       -- 体積（cm3）
  size_long REAL,          -- 長辺（cm）
  /* 8.27（migrate-0060）短辺と厚さ（cm）。送り方（クリックポストに入るか）は
     厚さで決まるので、長辺と容積だけでは決められなかった。 */
  size_wid  REAL,          -- 短辺（cm）
  size_hei  REAL,          -- 厚さ（cm）
  size_g    INTEGER,       -- 重さ（g）
  /* 8.29（migrate-0061）値段の記録（値動きの目安）。行は増やさず列だけ。
     px_sum / px_n が平均、px_from から「この◯日の記録」を出す。 */
  px_min    INTEGER,
  px_max    INTEGER,
  px_sum    INTEGER,
  px_n      INTEGER,
  px_from   TEXT,
  /* 8.47（migrate-0063）順位の記録（売れ行きの推定に使う平均）。
     1回の順位はぶれるので、rk_sum / rk_n の平均で見る。 */
  rk_min    INTEGER,
  rk_max    INTEGER,
  rk_sum    INTEGER,
  rk_n      INTEGER,
  rk_from   TEXT,
  /* その重さがどこから来たか（7.112・migrate-0043）。
     'pkg'＝梱包重量（package weight）／'item'＝商品の重量。
     MW 無在庫（W-）の送料の計算に使うので、画面にも出す。 */
  size_src  TEXT,
  /* 8.55（カジの依頼E・migrate-0064）「採寸だけ」聞いた時刻。
     ASIN の引き直し（asin_at）とは別に持つ。ASIN を引き直すと
     出品の可否（mw_restrict は ASIN で結ぶ）が未確認に戻り、
     値段と手数料も消すので、採寸だけ埋めたいときはこちらを使う。 */
  dim_at    TEXT,
  /* 7.129（【V の続き】の4）手数料の「だめ」の切り分け。
     fee_kind … ''／NULL 未分類／'fba_ng' FBA の見積もりが出せない／
                'price' 送っている値段が原因／'other' ASIN か市場が原因
     fee_mfn  … 1＝販売手数料と消費税は「自分で発送」の実額（FBA だけ目安） */
  fee_kind    TEXT,
  fee_kind_at TEXT,
  fee_mfn     INTEGER,
  fee_tax    INTEGER,   -- 手数料の消費税
  fee_total  INTEGER,   -- 合計（Amazon が返す総額）
  fee_base   INTEGER,   -- その手数料を出したときの売値
  fee_at     TEXT,
  fee_err    TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mw_amz_fee_at ON mw_amz(fee_at);
CREATE INDEX IF NOT EXISTS idx_mw_amz_rank  ON mw_amz(rank);
CREATE INDEX IF NOT EXISTS idx_mw_amz_at    ON mw_amz(checked_at);
CREATE INDEX IF NOT EXISTS idx_mw_amz_price ON mw_amz(price);
CREATE INDEX IF NOT EXISTS idx_mw_amz_asin  ON mw_amz(asin);
CREATE INDEX IF NOT EXISTS idx_mw_amz_asin_at  ON mw_amz(asin_at);
CREATE INDEX IF NOT EXISTS idx_mw_amz_price_at ON mw_amz(price_at);

CREATE INDEX IF NOT EXISTS idx_mw_amz_fee_kind ON mw_amz(fee_kind, fee_kind_at);

CREATE TABLE IF NOT EXISTS mw_amz_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT,
  asked      INTEGER,   -- 調べる対象だった件数
  done       INTEGER,   -- 実際に調べた件数
  asin_ok    INTEGER,   -- ASIN が引けた件数
  asin_ng    INTEGER,   -- JAN から ASIN が引けなかった件数
  priced     INTEGER,   -- 値段が取れた件数
  none       INTEGER,   -- Amazon に新品の出品が無かった件数
  failed     INTEGER,
  left_n     INTEGER,
  calls_cat  INTEGER,   -- Catalog Items の呼び出し回数
  calls_prc  INTEGER,   -- getItemOffersBatch の呼び出し回数
  note       TEXT,
  created_at TEXT
);

/* ===== Amazon への登録の記録（putListingsItem・7.90）===== */
CREATE TABLE IF NOT EXISTS mw_reg_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  sku        TEXT NOT NULL,
  asin       TEXT,
  jan        TEXT,
  price      INTEGER,
  cond       TEXT,
  ok         INTEGER NOT NULL DEFAULT 0,
  status     TEXT,              -- Amazon の status（ACCEPTED / INVALID）
  sub_id     TEXT,              -- submissionId
  issues     TEXT,              -- 指摘（JSON 配列）
  err        TEXT,
  by_role    TEXT,
  ptype      TEXT,              -- 送った productType（7.95。PRODUCT のことも）
  ptype_try  TEXT,              -- 試した順（"ABIS_VIDEO_GAMES > PRODUCT"）
  /* 7.115：新規登録（'put'）と売値だけ直した（'price'）の見分け＋値段の根拠。 */
  kind       TEXT,              -- 'put' / 'price'
  price_src  TEXT,              -- 'new' / 'used' / 'hand'
  price_why  TEXT,              -- 「新品の出品者なし：中古の最安値 … × 120% ＝ …」
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mw_reg_log_at  ON mw_reg_log(at);
CREATE INDEX IF NOT EXISTS idx_mw_reg_log_sku ON mw_reg_log(sku, at);
CREATE INDEX IF NOT EXISTS idx_mw_reg_log_ok  ON mw_reg_log(ok, at);

/* ===== MW の自動の取り直しの記録（7.86）===== */
CREATE TABLE IF NOT EXISTS mw_auto_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT,
  kind       TEXT,        -- 'cron' / 'hand'
  price_n    INTEGER,
  fee_n      INTEGER,
  rst_n      INTEGER,
  calls      INTEGER,
  left_n     INTEGER,
  note       TEXT,
  /* 7.122（【R】）。動いたか・どこで止まったかが分かるように残す。 */
  asin_n     INTEGER,     -- ASIN・順位を引いた件数
  ms         INTEGER,     -- かかった時間（ミリ秒）
  stopped    TEXT,        -- 止まった理由（段ごと）
  err        TEXT,        -- 例外のときの文
  mode       TEXT,        -- そのときの⚙の設定（on / off）
  per_hour   INTEGER,     -- そのときの「1時間ぶんの件数」
  fee_ng     INTEGER,     -- 手数料が取れなかった件数
  fee_left   INTEGER,     -- 手数料の残り（次回に回した分）
  asin_left  INTEGER,     -- ASIN の残り
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mw_auto_at ON mw_auto_runs(at);

/* ===== JAN から ASIN を引く控え（7.67）===== */
CREATE TABLE IF NOT EXISTS jan_map (
  jan        TEXT PRIMARY KEY,
  asin       TEXT,      -- 見つかった ASIN（見つからなければ NULL）
  name       TEXT,      -- Amazon の商品名
  rank         INTEGER,   -- 大分類の順位（7.91）
  rank_cat     TEXT,
  rank_sub     INTEGER,   -- 小分類の順位
  rank_sub_cat TEXT,
  src        TEXT,      -- どこで分かったか（'catalog' / 'mw' / 'hand'）
  err        TEXT,      -- 見つからなかった理由
  at         TEXT,      -- 最後に調べた時刻
  /* JAN 1つに ASIN が複数あるとき（7.84）。自動で決めず、人が選ぶ。 */
  cands      TEXT,      -- 候補（JSON 配列）
  cand_n     INTEGER,   -- 候補の件数（0=未確認）
  cand_at    TEXT,      -- 候補を控えた時刻
  picked_at  TEXT,      -- 人が選んだ時刻
  picked_by  TEXT,      -- 'hand'
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jan_map_asin ON jan_map(asin);
CREATE INDEX IF NOT EXISTS idx_jan_map_at   ON jan_map(at);
CREATE INDEX IF NOT EXISTS idx_jan_map_candn  ON jan_map(cand_n);
CREATE INDEX IF NOT EXISTS idx_jan_map_candat ON jan_map(cand_at);

/* ===== MW の仕入れの印（7.68）===== */
CREATE TABLE IF NOT EXISTS mw_buy (
  jan        TEXT PRIMARY KEY,
  qty        INTEGER NOT NULL DEFAULT 1,   -- 仕入れる数量（0 で印を外す）
  by_role    TEXT,                         -- 'admin' / 'staff'（誰が付けたか）
  note       TEXT,
  at         TEXT,
  created_at TEXT,
  /* 印を付けた時点の控え（7.105・migrate-0038）。
     MW の stocks_3.csv から消えた（売り切れた）商品でも
     Amazon に登録できるようにするため、ここに残す。 */
  asin       TEXT,
  name       TEXT,
  sha        TEXT,
  kishu      TEXT,
  cond       TEXT,
  wholesale  INTEGER,
  pics       INTEGER,
  snap_at    TEXT,
  /* 登録の状態。'' 未登録 / 'pj' pj で登録 / 'other' pj 以外（せどりすと等）。 */
  reg_state  TEXT,
  reg_sku    TEXT,
  reg_at     TEXT,
  reg_chk_at TEXT,
  /* 「注文した」の印（7.121・【Q】）。MW に注文したあとは、CSV から消えても
     「注文前に売り切れました」ではないので、知らせの対象から外す。 */
  ordered_at TEXT,
  ordered_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_mw_buy_at ON mw_buy(at);

/* 7.130（【U の改】の1）会員に出す商品（Shopify の商品CSVの元）。
   on_sale＝1 の行だけを CSV に出す。grades が空なら全プランに見せる。 */
CREATE TABLE IF NOT EXISTS mw_sub (
  jan        TEXT PRIMARY KEY,
  on_sale    INTEGER NOT NULL DEFAULT 0,
  max_qty    INTEGER,                      -- 販売数の上限
  price      INTEGER,                      -- 販売価格（税込・円）
  grades     TEXT,                         -- 見せるプラン（空＝ぜんぶ）
  by_role    TEXT,
  put_at     TEXT,                         -- 最後に CSV に出した日時
  loaded_at  TEXT,                         -- Shopify に読み込んだ印（8.11）
  px_hand    INTEGER NOT NULL DEFAULT 0,   -- 1＝価格を手で直した（7.139）
  /* 8.168（migrate-0087）1＝販売数の上限を手で直した（⚙の計算し直しで変えない）。 */
  qty_hand   INTEGER NOT NULL DEFAULT 0,
  /* 8.27（migrate-0060）送り方の手の上書き（空＝自動で決める）。
     'cp'/'letter'/'compact'/'box60'/'box80'/'box'。表は shared/shopcsv.js。 */
  ship_way   TEXT,
  /* 8.80（migrate-0067）会員向けの自動配信。
     auto_at      … 自動配信が選んで印を付けた日時（空＝カジが付けた印）
     shop_pid     … Shopify の商品（管理 API の ID）
     shop_iid     … Shopify の在庫の品目（在庫を 0 にするのに使う）
     shop_at      … 管理 API ではじめて作った日時（SKU の日付に使う）
     shop_err     … 最後に作れなかった理由（作れたら空に戻す）
     shop_zero_at … MW の在庫切れで Shopify の在庫を 0 にした日時
                    （MW に在庫が戻ったら残りの数に戻して空にする） */
  auto_at      TEXT,
  shop_pid     TEXT,
  shop_iid     TEXT,
  shop_at      TEXT,
  shop_err     TEXT,
  shop_zero_at TEXT,
  /* 8.81（migrate-0068）箱ものの「送料用の重さ」。
     shop_g  … 最後に Shopify に入れた重さ（g）。箱ものは送り方ごとに決めた
               重さ（shared/shopcsv.js の BOX_G）で、**実際の重さではない**
               （実際の重さは mw_amz.size_g のまま）
     shop_ov … 1＝海外向けの商品リストから外した */
  shop_g       INTEGER,
  shop_ov      INTEGER,
  /* 8.83（migrate-0070）最後に Shopify に入れた「お一人の上限」のタグ
     （例 'light-1,standard-2,premium-5'。空は付けていない）。 */
  shop_q       TEXT,
  /* 8.89（migrate-0072）Shopify で非公開を確かめた結果と、その時刻。 */
  shop_vis     TEXT,
  shop_vis_at  TEXT,
  at         TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mw_sub_on_sale ON mw_sub(on_sale, at);

/* 8.80（migrate-0067）自動配信で**止めた行**の控え。
   利益は足りているのに「採寸がない」「写真がない」などで止めた行を、
   あとで配信できるようにするために残す（1商品1行・いまの理由）。
   止まらなくなった行は消さずに off_at を入れる。 */
CREATE TABLE IF NOT EXISTS sub_stop (
  jan        TEXT PRIMARY KEY,
  why        TEXT,               -- 理由の記号（カンマ区切り・shared/subauto.js）
  name       TEXT,
  at         TEXT,               -- 最後に理由が変わった日時
  first_at   TEXT,               -- はじめて止めた日時
  off_at     TEXT,               -- 止まらなくなった日時（空＝いまも止めている）
  n          INTEGER,            -- 理由が変わった回数
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sub_stop_at ON sub_stop(at);

/* ===== 8.11（【Y】）会員向け Discord の配信と Shopify の注文 ===== */
/* 送ったカード。同じ商品を同じチャンネルに二重に送らないための控えで、
   出し直すときは msg_id でそのカードを書き換える。 */
CREATE TABLE IF NOT EXISTS sub_post (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  jan        TEXT NOT NULL,
  ch         TEXT NOT NULL,                  -- Discord のチャンネルID
  plan       TEXT NOT NULL,                  -- monitor / light / standard / premium
  msg_id     TEXT NOT NULL,
  price      INTEGER,                        -- 送ったときの販売価格（税込）
  qty        INTEGER NOT NULL DEFAULT 0,     -- 出した点数
  sold       INTEGER NOT NULL DEFAULT 0,     -- 売れた点数
  sold_out   INTEGER NOT NULL DEFAULT 0,
  at         TEXT NOT NULL,
  edited_at  TEXT,
  card_h     TEXT,                           -- カードの中身の指紋（8.19）
  /* 8.31（migrate-0062）リストから外れた商品のカードを「受付終了」に
     書き換えた日時。⚙で日数を入れていれば、ここから数えて消す。 */
  off_at     TEXT,
  /* 8.82（migrate-0069）そのカードに書いてある「お一人◯点まで」。
     空（NULL）は 8.82 より前に出したカード（前の既定の数が書いてある）。
     上限を下げても、カジが決めるまでこの数のまま書き換える。 */
  max_q      INTEGER,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_post_one ON sub_post(jan, ch);
CREATE INDEX IF NOT EXISTS idx_sub_post_at ON sub_post(at);

/* Shopify の注文。**氏名・住所・メールは入れない**
   （顧客は Shopify の注文番号だけで追う）。 */
/* 8.18 今日の配信の案（どの案から何が売れたかを見るための控え）。 */
CREATE TABLE IF NOT EXISTS sub_draft (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,                 -- 案を作った日時（ひとまとまり）
  plan       TEXT NOT NULL,                 -- 振り分けたプラン
  jan        TEXT NOT NULL,
  name       TEXT,
  price      INTEGER,                       -- そのときの販売価格（税込）
  qty        INTEGER,                       -- 販売数の上限
  gross      INTEGER,                       -- そのときの会員の粗利の目安
  speed      REAL,                          -- そのときの売れる速さ
  taken      INTEGER NOT NULL DEFAULT 1,    -- 1＝「この案で出す」で確定した
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sub_draft_at ON sub_draft(at);
CREATE INDEX IF NOT EXISTS idx_sub_draft_jan ON sub_draft(jan, at);

CREATE TABLE IF NOT EXISTS sub_order (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no   TEXT NOT NULL,                  -- Shopify の注文番号
  sku        TEXT NOT NULL,                  -- SUB-<JAN>-<YYYYMMDD>
  jan        TEXT NOT NULL,
  qty        INTEGER NOT NULL DEFAULT 0,
  price      INTEGER,
  at         TEXT,
  src        TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_order_one ON sub_order(order_no, sku);
CREATE INDEX IF NOT EXISTS idx_sub_order_jan ON sub_order(jan, at);

/* ===== 国内FBA：出品の可否（7.76）===== */
CREATE TABLE IF NOT EXISTS mw_restrict (
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,          -- 'new_new' など conditionType
  state      TEXT,                   -- 'ok' / 'approval' / 'blocked'
  reasons    TEXT,                   -- 理由（messageをつないだもの）
  link       TEXT,                   -- 申請リンク（approval のとき）
  err        TEXT,
  checked_at TEXT,
  created_at TEXT,
  PRIMARY KEY (asin, cond)
);
CREATE INDEX IF NOT EXISTS idx_mw_rst_at    ON mw_restrict(checked_at);
CREATE INDEX IF NOT EXISTS idx_mw_rst_state ON mw_restrict(state);

-- 取得の記録
CREATE TABLE IF NOT EXISTS mw_rst_runs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT,
  asked      INTEGER,
  done       INTEGER,
  ok_n       INTEGER,
  approval   INTEGER,
  blocked    INTEGER,
  failed     INTEGER,
  left_n     INTEGER,
  calls      INTEGER,
  note       TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_skus_src ON skus(buy_src);
CREATE INDEX IF NOT EXISTS idx_skus_jan ON skus(jan);

/* ===== 商品の種類ごとの必須項目（7.92）=====
   相乗り出品（LISTING_OFFER_ONLY）でも、種類によっては電池・危険物の申告が
   必須になる。Product Type Definitions API（getDefinitionsProductType）の
   結果を**種類ごとに**控える（14日）。
   ・req   … その種類で必須の項目名（項目表の required）
   ・props … その種類にある項目名（ここに無い名前を送ると弾かれる）
   ・err   … 引けなかった理由（引けた日時も at に残す） */
CREATE TABLE IF NOT EXISTS amz_ptype (
  ptype      TEXT PRIMARY KEY,
  req        TEXT,
  props      TEXT,
  err        TEXT,
  at         TEXT,
  created_at TEXT
);

/* ===== 電池・危険物の申告を ASIN ごとに覚える（7.93）=====
   確認の画面で人が選んだ申告を控えて、次に同じ ASIN を登録するときは
   自動で当てる（画面には「前回の選択を使用」と出し、選び直せる）。
   ・batteries … 電池が必要か（1/0）
   ・dg        … 危険物の区分（not_applicable など）
   ・by_role   … 選んだ端末の役（admin / staff） */
CREATE TABLE IF NOT EXISTS amz_dg (
  asin       TEXT PRIMARY KEY,
  batteries  INTEGER,
  dg         TEXT,
  by_role    TEXT,
  at         TEXT,
  created_at TEXT
);

/* ===== 在庫の根拠がない出品を Amazon 無在庫で続ける（7.102）=====
   手元にも FBA にも無いのに eBay に出ている行を、Amazon の最安値を
   仕入れ先とみなして出し続ける。
   **items は D1 の上限（1表100列）ちょうどなので列を足せない**ため、
   別の表に持つ（/status も ITEM_COLS もここから引いて amz_drop を作る）。
   ・at  … 切り替えた時刻
   ・why … 切り替えた理由 */
CREATE TABLE IF NOT EXISTS amz_drop (
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  at         TEXT,
  why        TEXT,
  created_at TEXT,
  PRIMARY KEY (asin, cond)
);

/* ===== ⚙の設定を書き込んだ履歴（7.109）=====
   /settings は「送られてきた項目だけ」を上書きする（マージ）。
   消えたときに追えるように、いつ・どの端末（役割）・どの項目を
   何から何に変えたかを残す。⚙から「直前の値に戻す」のに使う。 */
CREATE TABLE IF NOT EXISTS settings_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          TEXT,
  role        TEXT,
  keys_n      INTEGER,
  keys        TEXT,
  before_json TEXT,
  after_json  TEXT,
  created_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_settings_log_at ON settings_log (at DESC);

/* ===== 取り込みのたびの知らせ：もう知らせた商品（7.110）=====
   在庫0の行は次の取り込みでも在庫0のままなので、同じ商品を毎回
   知らせないよう、知らせた JAN を控える。
   kind … 'sold'（在庫切れ）／'new'（新入荷） */
CREATE TABLE IF NOT EXISTS mw_notify (
  jan        TEXT NOT NULL,
  kind       TEXT NOT NULL,
  at         TEXT,
  created_at TEXT,
  PRIMARY KEY (jan, kind)
);
CREATE INDEX IF NOT EXISTS idx_mw_notify_at ON mw_notify (at DESC);

/* ===== 6.193／7.143 海外向け Shopify（os-）の商品 =====
   eBay 用の出品CSVと一緒に Shopify 用の商品CSVを書き出した商品を控える。
   MW で品切れ・値段が変わったら fix_at に印を付け、社内用の Discord に
   「Shopify に読み込んでください ◯件」と知らせる。
   会員向け（sub-）とは別の商品。ここには**会員向けの行を入れない**。 */
CREATE TABLE IF NOT EXISTS os_item (
  jan        TEXT PRIMARY KEY,
  handle     TEXT NOT NULL,                 -- os-<JAN>
  sku        TEXT NOT NULL,                 -- W-<JAN>（eBay と同じ）
  name       TEXT,
  usd        REAL,                          -- 書き出したときの eBay の売値
  fx         REAL,                          -- そのときの為替
  pct        INTEGER,                       -- そのときの⚙の割合（%）
  price      INTEGER,                       -- 書き出した Shopify の値段（円）
  qty        INTEGER,                       -- 書き出した数量
  wholesale  INTEGER,                       -- そのときの MW の卸値
  stock      INTEGER,                       -- そのときの MW 在庫
  at         TEXT,                          -- 書き出した日時
  fix_at     TEXT,                          -- 直しが要るようになった日時
  fix_why    TEXT,                          -- gone／price／両方
  fix_qty    INTEGER,                       -- 直したあとの数量
  fix_price  INTEGER,                       -- 直したあとの値段（円）
  done_at    TEXT,                          -- Shopify に読み込んだ日時
  created_at TEXT NOT NULL,
  updated_at TEXT,
  /* 8.140（migrate-0084）Amazon の最安値・仕入れの元（mw／amz）・出す（1）／下書き（0）。 */
  amz_low    INTEGER,
  src        TEXT,
  live       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_os_item_fix ON os_item(fix_at);
CREATE INDEX IF NOT EXISTS idx_os_item_at ON os_item(at);

/* ===== 8.22 1点もの（秋葉原などで仕入れた商品）=====
   MW の無在庫（mw_sub）とは別の表。Shopify の Handle は one-<id>、
   SKU は ONE-<id>-<日付>。送ったカードの控えは sub_post を使い、
   jan の欄に 'one-<id>' を入れる。
   写真は**カジが撮った写真だけ**（Amazon・MW の画像は使わない）。
   写真そのものは KV（SYNC_CACHE）に置き、ここには置き場のキーだけ持つ。 */
CREATE TABLE IF NOT EXISTS one_item (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,  -- 連番（Handle に使う）
  handle     TEXT NOT NULL,                      -- one-<id>
  name       TEXT NOT NULL,
  jan        TEXT,                               -- どちらも無くてよい
  asin       TEXT,
  cond       TEXT,                               -- 新品／中古
  cond_note  TEXT,                               -- 状態のメモ
  cost       INTEGER,                            -- 仕入原価（会員に出さない）
  price      INTEGER,                            -- 販売価格（税込）
  qty        INTEGER NOT NULL DEFAULT 1,
  sold       INTEGER NOT NULL DEFAULT 0,         -- 取り込んだ注文の点数
  ship_kind  TEXT,                               -- 送料の区分（カードの文）
  note       TEXT,                               -- メモ（カードに出す）
  pic_key    TEXT,                               -- 写真の置き場（KV）
  pic_name   TEXT,
  pic_type   TEXT,
  /* 8.87（migrate-0071）写真の並び（JSON：[{url,key,w,h}]・1枚目がメイン・
     10枚まで）。pj-img に上げた実物の写真だけ。pics_put は Shopify に
     読み込んだとき（または写真の直しCSV を作ったとき）の並び。 */
  pics       TEXT,
  pics_put   TEXT,
  /* 8.89（migrate-0072）Shopify で非公開を確かめた結果（ok／active／draft／
     over／online／missing／…）と、その時刻。ok の品だけ新しく配る。 */
  shop_vis   TEXT,
  shop_vis_at TEXT,
  amz_price  INTEGER,                            -- Amazon の販売価格
  amz_fee    INTEGER,                            -- 手数料
  amz_basis  TEXT,                               -- カート／最安
  amz_at     TEXT,
  gross      INTEGER,                            -- 見込みの粗利
  pre_at     TEXT,                               -- 先行に出した時刻
  open_at    TEXT,                               -- みんなに出した時刻
  loaded_at  TEXT,                               -- Shopify に読み込んだ印
  put_at     TEXT,                               -- CSV に出した印
  off        INTEGER NOT NULL DEFAULT 0,         -- 取り下げ
  at         TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_one_item_at ON one_item(at DESC);
CREATE INDEX IF NOT EXISTS idx_one_item_live ON one_item(off, loaded_at);
CREATE INDEX IF NOT EXISTS idx_one_item_jan ON one_item(jan);

/* ===== 8.56（カジの依頼）会員の月額課金と Discord のロール =====
   mem       … 会員1人ぶん（**番号と状態だけ**。氏名・住所・メールは入れない）
   mem_order … 数えた注文（同じ注文で二重に期限を延ばさないため）
   mem_log   … 付けた・外した・延ばした の記録
   プランの変更は Shopify の管理画面で行う（pj からは定期購入を読めない）。 */
CREATE TABLE IF NOT EXISTS mem (
  cust       TEXT PRIMARY KEY,            -- Shopify の会員番号（数字だけ）
  dc         TEXT,                        -- Discord のユーザー番号
  dc_name    TEXT,                        -- Discord の表示名（⚙で残さない選択も可）
  plan       TEXT,                        -- monitor / light / standard / premium
  paid_to    TEXT,                        -- 支払い済みの期限（ISO）
  state      TEXT,                        -- active / failed / canceled / expired
  roles      TEXT,                        -- pj が付けてあるロールID（カンマ区切り）
  last_order TEXT,                        -- 最後に数えた注文の番号
  mon_from   TEXT,                        -- モニターを始めた日時（3週間を数える元）
  at         TEXT,
  created_at TEXT,
  /* 8.110 Shopify の顧客タグ（migrate-0076）。タグの名前だけ。 */
  shop_tags    TEXT,                      -- いま付いている pj のタグ（member-list・grade-…）
  shop_tag_at  TEXT,                      -- 最後に Shopify と突き合わせた時刻
  shop_tag_err TEXT,                      -- 付けられなかった理由
  shop_tag_off INTEGER NOT NULL DEFAULT 0, -- つなぎを外した（タグを付けない）
  -- 8.118 紹介者（migrate-0079）。呼び名か紹介コードだけ。'（本人）'＝紹介者なし
  ref_code     TEXT,
  ref_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_mem_dc      ON mem(dc);
CREATE INDEX IF NOT EXISTS idx_mem_paid_to ON mem(paid_to);

CREATE TABLE IF NOT EXISTS mem_order (
  order_id   TEXT PRIMARY KEY,
  cust       TEXT,
  plan       TEXT,
  yen        INTEGER,
  at         TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mem_order_cust ON mem_order(cust);

CREATE TABLE IF NOT EXISTS mem_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT,
  cust       TEXT,
  kind       TEXT,
  detail     TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mem_log_at ON mem_log(at);

/* ===== 8.65（カジの依頼）eBay の出品カテゴリ（migrate-0066）=====
   カテゴリの一覧をコードに書かずデータで持つ（PC とスマホで同じものを見る）。
   name/path/need/aspects は eBay の Taxonomy API から取って控える。 */
CREATE TABLE IF NOT EXISTS ebay_cat (
  code       TEXT PRIMARY KEY,          -- eBay のカテゴリ番号（末端）
  name       TEXT,                      -- 英語の名前
  ja         TEXT,                      -- 画面に出す名前（空なら name）
  path       TEXT,                      -- カテゴリの道筋
  need       TEXT,                      -- 必須の Item specifics（カンマ区切り）
  aspects    TEXT,                      -- 取った中身（JSON）
  tpl        TEXT,                      -- 列ヘッダのひな形（空なら aspects から）
  at         TEXT,
  created_at TEXT
);
/* いまの3つ（コードに書いてあったもの）。ひな形は自分自身。 */
INSERT INTO ebay_cat (code,name,ja,path,need,aspects,tpl,at,created_at)
  VALUES ('139973','Video Games','ゲーム',
          'Video Games & Consoles > Video Games','Game Name,Platform','',
          '139973','','seed')
  ON CONFLICT(code) DO NOTHING;
INSERT INTO ebay_cat (code,name,ja,path,need,aspects,tpl,at,created_at)
  VALUES ('261055','Action Figures & Accessories','フィギュア（非可動）',
          'Toys & Hobbies > Action Figures & Accessories','Type','',
          '261055','','seed')
  ON CONFLICT(code) DO NOTHING;
INSERT INTO ebay_cat (code,name,ja,path,need,aspects,tpl,at,created_at)
  VALUES ('261068','Action Figures','フィギュア（可動）',
          'Toys & Hobbies > Action Figures & Accessories > Action Figures',
          'Type','','261068','','seed')
  ON CONFLICT(code) DO NOTHING;

/* ===== 8.90（カジの依頼）写真が使えなかった JAN（7日間）=====
   「JAN:番号」で取り込んで、使える写真が1枚も無かった JAN。
   why … small（長辺 500px 未満）／none（MW に写真が無かった）
   at から7日たったら消す（MW の写真が差し替わっていることがあるため）。 */
CREATE TABLE IF NOT EXISTS mw_pic_ng (
  jan        TEXT PRIMARY KEY,
  why        TEXT NOT NULL,
  long_px    INTEGER,
  n          INTEGER,
  at         TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mw_pic_ng_at ON mw_pic_ng(at);

/* ===== 8.99（カジの依頼）MW 無在庫が売れたら「どこで買うか」=====
   知らせた eBay の明細を控えて、同じ明細を二度知らせない（migrate-0073）。
   買い手の名前・住所・連絡先は持たない（注文番号と商品だけ）。
   state … sent（知らせた）／cancel（取り消し）／hand（手元在庫から送る行） */
CREATE TABLE IF NOT EXISTS buy_note (
  order_id   TEXT NOT NULL,
  line_id    TEXT NOT NULL,
  sku        TEXT,
  jan        TEXT,
  qty        INTEGER,
  usd        REAL,
  pick       TEXT,
  mw_cost    INTEGER,
  amz_cost   INTEGER,
  state      TEXT NOT NULL,
  sent_at    TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (order_id, line_id)
);
CREATE INDEX IF NOT EXISTS idx_buy_note_at ON buy_note(created_at);

/* ===== 8.101（カジの依頼）商品違いの疑い =====
   カジが見比べて「同じ商品」と押した JAN と、そのときの ASIN（migrate-0074）。
   その ASIN のあいだは疑わない（ASIN が変わったら見立て直す）。 */
CREATE TABLE IF NOT EXISTS mw_same (
  jan        TEXT PRIMARY KEY,
  asin       TEXT NOT NULL,
  at         TEXT NOT NULL,
  created_at TEXT NOT NULL
);

/* ===== 8.108（カジの依頼）英題の作り直し =====
   いまの eBay の題名・売れた数・ウォッチ・閲覧数（migrate-0075）。
   items はもう 100列（D1 の上限）なので別の表に持つ。無在庫（W-）の出品だけ。 */
CREATE TABLE IF NOT EXISTS ebay_stat (
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  item_id    TEXT,
  title      TEXT,                              -- いまの eBay の題名
  sold       INTEGER,                           -- その出品で売れた数（QuantitySold）
  watch      INTEGER,                           -- ウォッチの数（WatchCount）
  views      INTEGER,                           -- 閲覧数（GetItem の HitCount。NULL は取れない）
  views_at   TEXT,                              -- 閲覧数を取った時刻
  updated_at TEXT NOT NULL,
  PRIMARY KEY (asin, cond)
);

/* ===== 8.123 eBay の「発送待ち」（migrate-0081）=====
   pj の側で付ける中身だけ（重さ・状態・ラベルの結果）。買い手の氏名・住所・電話・メールは控えない。 */
CREATE TABLE IF NOT EXISTS ship (
  order_id   TEXT PRIMARY KEY,               -- eBay の注文番号
  weight_g   INTEGER,                        -- 梱包込みの総重量
  state      TEXT,                           -- ''／working／done／hold
  why        TEXT,                           -- 要確認の理由
  tracking   TEXT,
  carrier    TEXT,
  cost       REAL,
  duty       REAL,
  file       TEXT,                           -- label-<注文番号>.pdf
  country    TEXT,                           -- 送り先の国コード（2文字だけ）
  usd        REAL,                           -- 申告する金額（商品代金の合計）
  done_at    TEXT,
  at         TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ship_state ON ship(state, at);
CREATE TABLE IF NOT EXISTS ship_cat (
  item_id    TEXT PRIMARY KEY,               -- eBay の ItemID
  cat        TEXT,                           -- eBay のカテゴリ番号
  at         TEXT,
  origin     TEXT,                           -- 8.225 Country of Origin の値（migrate-0097・NULL＝まだ読んでいない）
  title      TEXT,                           -- 8.225 eBay の英題（migrate-0097）
  platform   TEXT,                           -- 8.227 Item specifics の Platform（migrate-0098）
  cat_path   TEXT                            -- 8.227 eBay のカテゴリの名前（migrate-0098）
);

/* ===== 8.227 関税の直しを適用した出品（migrate-0098）===== */
CREATE TABLE IF NOT EXISTS duty_o (
  asin       TEXT NOT NULL,
  cond       TEXT NOT NULL,
  origin     TEXT NOT NULL,
  item_id    TEXT,
  from_price REAL,
  to_price   REAL,
  at         TEXT,
  PRIMARY KEY (asin, cond)
);

/* ===== 8.227 eBay で終わっていた出品（pj でも終了扱いにした・migrate-0098）===== */
CREATE TABLE IF NOT EXISTS item_end (
  item_id TEXT PRIMARY KEY,
  asin    TEXT,
  cond    TEXT,
  sku     TEXT,
  title   TEXT,
  price   REAL,
  status  TEXT,
  src     TEXT,
  why     TEXT,
  at      TEXT
);

/* ===== 8.127 手で直した出品（自動で触らない・migrate-0083）=====
   ItemID で控える。控えた出品には、数量を戻すこと・売値を変えることをしない。 */
CREATE TABLE IF NOT EXISTS auto_hold (
  item_id    TEXT PRIMARY KEY,
  note       TEXT,
  at         TEXT,
  created_at TEXT NOT NULL
);

/* ===== 8.125 モニターを Discord のボタンで始める（migrate-0082）=====
   Discord の番号で控える（1人1回）。氏名・住所・メールは控えない。 */
CREATE TABLE IF NOT EXISTS mon (
  dc          TEXT PRIMARY KEY,
  dc_name     TEXT,
  state       TEXT,
  from_at     TEXT,
  end_at      TEXT,
  ended_at    TEXT,
  code        TEXT,
  code_id     TEXT,
  code_to     TEXT,
  code_err    TEXT,
  warn_at     TEXT,
  end_note_at TEXT,
  dm_ok       INTEGER,
  used_order  TEXT,
  used_cust   TEXT,
  used_at     TEXT,
  err         TEXT,
  n           INTEGER NOT NULL DEFAULT 1,
  at          TEXT,
  created_at  TEXT NOT NULL
);
/* 8.150 X の DM で申し込んだ人の合言葉（migrate-0085）。合言葉そのものは持たない（ハッシュと下4桁）。 */
CREATE TABLE IF NOT EXISTS mon_pass (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  code_h   TEXT NOT NULL,
  last4    TEXT,
  made_at  TEXT NOT NULL,
  exp_at   TEXT NOT NULL,
  used_dc  TEXT,
  used_at  TEXT,
  note     TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mon_pass_h ON mon_pass(code_h);
/* 8.166 その人だけの申し込みリンクの合言葉（migrate-0086）。氏名・住所・メールは持たない。 */
CREATE TABLE IF NOT EXISTS mem_link (
  token      TEXT PRIMARY KEY,
  dc         TEXT NOT NULL,
  src        TEXT,
  made_at    TEXT NOT NULL,
  exp_at     TEXT NOT NULL,
  used_at    TEXT,
  used_order TEXT,
  used_cust  TEXT
);
CREATE INDEX IF NOT EXISTS idx_mem_link_dc ON mem_link(dc, exp_at);
CREATE INDEX IF NOT EXISTS idx_mon_state ON mon(state, end_at);
CREATE INDEX IF NOT EXISTS idx_mon_code  ON mon(code);

/* ===== 8.120 会員用の商品の注文の控え（migrate-0080）=====
   「1週間に◯点まで」を数える元。氏名・住所・メール・金額は残さない。 */
CREATE TABLE IF NOT EXISTS sub_buy (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    TEXT NOT NULL,                 -- Shopify の注文の番号（内部の番号）
  line_id     TEXT NOT NULL,                 -- 注文の行の番号
  order_no    TEXT,                          -- 注文番号（#1234）
  cust        TEXT,                          -- 会員番号（数字だけ）
  plan        TEXT,                          -- 買ったときのプラン
  jan         TEXT NOT NULL,
  qty         INTEGER NOT NULL DEFAULT 0,
  back        INTEGER NOT NULL DEFAULT 0,    -- 返金・取り消しで戻した点数
  at          TEXT,
  week        TEXT,                          -- 週の最初の日（日本時間）
  canceled_at TEXT,
  created_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_buy_line ON sub_buy(order_id, line_id);
CREATE INDEX IF NOT EXISTS idx_sub_buy_cust ON sub_buy(cust, week);
CREATE INDEX IF NOT EXISTS idx_sub_buy_week ON sub_buy(week);

/* ===== 8.111（カジの依頼）会員向け Discord の買えなくなったカードを消した記録 =====
   （migrate-0077）。sub_post の行は消さない（msg_id を空にするだけ）。 */
CREATE TABLE IF NOT EXISTS sub_del (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  jan        TEXT NOT NULL,
  ch         TEXT NOT NULL,                 -- Discord のチャンネルID
  plan       TEXT,                          -- monitor / light / standard / premium
  msg_id     TEXT,                          -- 消したメッセージの番号
  sent_at    TEXT,                          -- カードを送った日時（sub_post.at）
  del_at     TEXT NOT NULL,                 -- 消した日時
  why        TEXT NOT NULL,                 -- expired / sold_out / gone / off_plan / closed / test
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sub_del_at  ON sub_del(del_at);
CREATE INDEX IF NOT EXISTS idx_sub_del_jan ON sub_del(jan, ch);

/* ===== 8.113（カジの依頼）会員の品を海外向け（os-）にも出す印（migrate-0078）=====
   JAN と入／切と時刻だけ。値段はいまの os- と同じ決め方（8.94）。 */
CREATE TABLE IF NOT EXISTS os_pick (
  jan        TEXT PRIMARY KEY,
  on_        INTEGER NOT NULL DEFAULT 0,   -- 1＝海外向けにも出す
  at         TEXT,                         -- 印を変えた時刻
  created_at TEXT NOT NULL
);

-- 8.174（migrate-0088）スマホから eBay に直接出品の下書きと記録（1回の「確認」＝1行）。
-- 氏名・住所・メールの列は無い。id は Item.UUID にも使う（eBay 側でも二重に出品されない）。
CREATE TABLE IF NOT EXISTS direct_list (
  id          TEXT PRIMARY KEY,
  state       TEXT NOT NULL,             -- verified / verify_ng / adding / added / add_ng
  sku         TEXT NOT NULL,             -- D-<ASIN か JAN>-<N|U>-<YYMMDDHHMM>
  jan         TEXT,
  asin        TEXT,
  cond        TEXT,
  qty         INTEGER,
  cost_yen    INTEGER,                   -- 仕入れ値（税込）
  bought_on   TEXT,                      -- 仕入日
  weight_g    INTEGER,
  title       TEXT,
  title_ja    TEXT,
  cat         TEXT,
  price       REAL,
  item_xml    TEXT,                      -- 確かめた Item（出品はこれをそのまま送る）
  src_json    TEXT,
  eps_json    TEXT,
  fees_json   TEXT,
  errs_json   TEXT,
  item_id     TEXT,
  made_at     TEXT NOT NULL,
  verified_at TEXT,
  added_at    TEXT,
  at          TEXT NOT NULL,
  -- 8.181 オークション（migrate-0091）。今ある行は fixed（固定価格）。
  auc_fmt     TEXT NOT NULL DEFAULT 'fixed', -- fixed / auction
  auc_days    INTEGER,                   -- 期間（3・5・7・10日）
  auc_bin     REAL,                      -- 即決価格（USD・付けないときは NULL）
  auc_end     TEXT,                      -- 終わる日時（UTC）
  auc_result  TEXT,                      -- sold（落札）/ unsold（終了・未落札）
  auc_bids    INTEGER,
  auc_final   REAL,                      -- 落札額（USD）
  auc_checked TEXT
);
CREATE INDEX IF NOT EXISTS idx_direct_list_sku ON direct_list(sku);
CREATE INDEX IF NOT EXISTS idx_direct_list_item ON direct_list(item_id);

-- 8.176 在庫CSVに出てこない MW の品の手動追加（migrate-0089）。
CREATE TABLE IF NOT EXISTS mw_manual (
  jan        TEXT PRIMARY KEY,
  wholesale  INTEGER NOT NULL,
  moq        INTEGER,
  stock      INTEGER,
  kishu      TEXT,
  memo       TEXT,
  state      TEXT NOT NULL DEFAULT 'on',
  csv_at     TEXT,
  live       INTEGER NOT NULL DEFAULT 0,
  made_at    TEXT NOT NULL,
  at         TEXT NOT NULL
);

-- 8.192 MW 無在庫（W-）の数量の変更の記録（migrate-0092）。
CREATE TABLE IF NOT EXISTS mw_drop_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  jan       TEXT NOT NULL,
  item_id   TEXT,
  act       TEXT NOT NULL,             -- zero / relist / restock / up / sold
  why_kind  TEXT,                      -- gone / stock0 / loss / duty / sold / none
  why       TEXT,
  src       TEXT,                      -- daily / hourly / import / screen / order
  cost_src  TEXT,
  amz_age_h INTEGER,
  price     REAL,
  floor     REAL,
  cap       REAL,
  to_price  REAL,
  ok        INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_mw_drop_log_jan ON mw_drop_log(jan, id);
CREATE INDEX IF NOT EXISTS idx_mw_drop_log_at ON mw_drop_log(at);

-- 8.212 FBA の0を見た時刻・在庫が戻ったのを数えた回数（items は100列で上限なので別の表・migrate-0094）
CREATE TABLE IF NOT EXISTS fba_watch (
  asin      TEXT NOT NULL,
  cond      TEXT NOT NULL,
  zero_at   TEXT,
  back_n    INTEGER NOT NULL DEFAULT 0,
  back_seen TEXT,
  PRIMARY KEY (asin, cond)
);
-- 8.212 出品の写真の紐づけ（ExternalPictureURL）を見回った結果（migrate-0094）
CREATE TABLE IF NOT EXISTS pics_chk (
  item_id TEXT PRIMARY KEY,
  ext     INTEGER,
  chk_at  TEXT
);
CREATE TABLE IF NOT EXISTS store_cat (
  item_id  TEXT PRIMARY KEY,
  scan     TEXT,
  title    TEXT,
  sku      TEXT,
  cat      TEXT,
  cat_path TEXT,
  platform TEXT,
  brand    TEXT,
  fmt      TEXT,
  cur      TEXT,
  want     TEXT,
  key      TEXT,
  why      TEXT,
  unsure   INTEGER NOT NULL DEFAULT 0,
  done_at  TEXT,
  err      TEXT
);
CREATE INDEX IF NOT EXISTS store_cat_scan ON store_cat (scan);

-- 8.222 MW で買えない W- の「Amazon 本体か、すぐ発送の出品者」の新品の最安値（migrate-0096）
CREATE TABLE IF NOT EXISTS mw_amz_now (
  jan   TEXT PRIMARY KEY,
  asin  TEXT,
  low   INTEGER,                 -- すぐ発送の新品の最安値（送料込み・0＝無い）
  self  INTEGER,                 -- 最安が Amazon 本体
  fba   INTEGER,                 -- 最安が FBA
  n     INTEGER,                 -- すぐ発送の新品の数
  any_low INTEGER,               -- 新品の最安値（どの出品者でも・参考）
  at    TEXT                     -- 取った時刻
);
CREATE INDEX IF NOT EXISTS idx_mw_amz_now_at ON mw_amz_now(at);

-- 8.256 FBA で売り切れた出品を無在庫で続ける（migrate-0099）
CREATE TABLE IF NOT EXISTS sold_out (
  asin      TEXT NOT NULL,
  cond      TEXT NOT NULL,
  item_id   TEXT,
  state     TEXT NOT NULL,          -- 'on'＝無在庫で出している／'wait'＝買える先が無く数量0で待っている
  src       TEXT,                   -- 仕入れの基準（'mw'／'amz'）
  jan       TEXT,                   -- MW の行を引いた JAN
  cost      INTEGER,                -- 決めた仕入れ値（円）
  mw_cost   INTEGER,                -- MW で買うとき（卸値×1.1＋送料）
  amz_cost  INTEGER,                -- Amazon で買うとき
  price0    REAL,                   -- 切り替える前の売値
  prof0     TEXT,                   -- 切り替える前の配送ポリシー（FBA に在庫が戻ったら戻す）
  prof      TEXT,                   -- 切り替えたときに変えた配送ポリシー（変えていなければ空）
  big       INTEGER NOT NULL DEFAULT 0,  -- 1＝3割を超えて下がるので売値を変えなかった
  why       TEXT,
  low_at    TEXT,                   -- Amazon の最安値を見にいった時刻（出品が無かったときも進める）
  none_own  INTEGER NOT NULL DEFAULT 0,  -- 1＝そのとき同じ状態（新品／中古）の出品が無かった
  none_new  INTEGER NOT NULL DEFAULT 0,  -- 1＝そのとき新品の出品が無かった
  back_n    INTEGER NOT NULL DEFAULT 0,  -- FBA の販売可能が続けて1以上だった回数
  back_seen TEXT,                   -- 最後に数えた FBA の時刻
  on_at     TEXT,                   -- はじめに無在庫に切り替えた時刻（このあとの注文だけ「どこで買うか」を出す）
  at        TEXT,                   -- 切り替えた（待ちにした）時刻
  updated_at TEXT,
  PRIMARY KEY (asin, cond)
);

-- 8.260 バリエーション出品（migrate-0100）。items には入れない。
-- var_list … 出品1つにつき1行（出品する前の下書きも同じ形で持つ）。
CREATE TABLE IF NOT EXISTS var_list (
  id          TEXT PRIMARY KEY,   -- 下書きの番号（32字・Item.UUID にもそのまま使う＝eBay 側でも二重に出品されない）
  state       TEXT NOT NULL,      -- verified（確かめが通った）／verify_ng／adding（出品している）／added（出品した）／add_ng
  sku         TEXT NOT NULL,      -- V-<日時10桁>
  kind        TEXT NOT NULL,      -- color＝色違い／diff＝違うソフト（⚙ varDiffOk が入のときだけ出品できる）
  title       TEXT,
  cat         TEXT,
  cond        TEXT,               -- new／used／cart（全部の選択肢で同じ）
  axis        TEXT,               -- 選ぶ欄の名前（Color・Game Title など）
  ship        TEXT,               -- 配送ポリシー名
  n_opt       INTEGER,            -- 選択肢の数
  item_xml    TEXT,               -- 確かめた Item（出品はこれをそのまま送る＝確かめた中身と同じものを出す）
  form_json   TEXT,               -- 画面の入力（下書きの続きから開くとき用）
  eps_json    TEXT,               -- 代表写真（eBay に預けた URL）
  fees_json   TEXT,               -- 手数料の見込み
  errs_json   TEXT,               -- eBay のエラー・警告
  item_id     TEXT,
  status      TEXT,               -- eBay の状態（Active／Ended など）
  made_at     TEXT NOT NULL,
  verified_at TEXT,
  added_at    TEXT,
  seen_at     TEXT,               -- 最後に eBay から読んだ時刻
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_var_list_sku ON var_list(sku);
CREATE INDEX IF NOT EXISTS idx_var_list_item ON var_list(item_id);

-- var_opt … 選択肢1つにつき1行。
CREATE TABLE IF NOT EXISTS var_opt (
  list_id   TEXT NOT NULL,        -- var_list.id
  n         INTEGER NOT NULL,     -- 選択肢の番号（SKU の連番）
  sku       TEXT NOT NULL,        -- V-<日時10桁>-<連番2桁>
  name      TEXT NOT NULL,        -- 選択肢の名前（買い手に見える・50字まで）
  jan       TEXT,
  cost_yen  INTEGER,              -- 仕入れ値（税込）
  gram      INTEGER,              -- 商品だけの重さ
  ship_g    INTEGER,              -- 送料の重さ（梱包込み・値付けに使った重さ）
  qty       INTEGER,              -- 出品したときの数量
  price     REAL,                 -- 売値（USD・eBay で直したらその値）
  pics_json TEXT,                 -- 写真（画像サーバーの URL と、eBay に預けた URL）
  left_n    INTEGER,              -- 残り
  sold_n    INTEGER,              -- 売れた数
  seen_at   TEXT,                 -- 残り・売れた数・売値を eBay から読んだ時刻
  at        TEXT,
  PRIMARY KEY (list_id, n)
);
CREATE INDEX IF NOT EXISTS idx_var_opt_sku ON var_opt(sku);
CREATE INDEX IF NOT EXISTS idx_var_opt_jan ON var_opt(jan);
