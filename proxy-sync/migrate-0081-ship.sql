-- 8.123（カジの依頼）eBay の「発送待ち」（ラベル作成の半自動化の土台）
--
-- 売れた注文は、一覧を開くたびに eBay から読む（注文番号・品・国コード・配送の種類）。
-- ここに控えるのは、pj の側で付ける中身だけ。
-- **買い手の氏名・住所・電話・メールは控えない。**
--   ship      … 注文ごとの重さ・状態・ラベルの結果
--     weight_g … 梱包込みの総重量（カジが入れる）
--     state    … 空（重さ待ち／ラベル待ちは重さで決まる）／working（作成中）／done（作成済み）／hold（要確認）
--     why      … 要確認の理由
--     tracking・carrier・cost・duty・file … 追跡番号・運送会社・送料・関税の前払い額・PDF の名前（label-<注文番号>.pdf）
--     country  … 送り先の国コード（2文字だけ）
--     usd      … 申告する金額（商品代金の合計）
--   ship_cat  … 出品（ItemID）の eBay のカテゴリ番号（内容品の表を引くため。1回取ったら使い回す）
CREATE TABLE IF NOT EXISTS ship (
  order_id   TEXT PRIMARY KEY,
  weight_g   INTEGER,
  state      TEXT,
  why        TEXT,
  tracking   TEXT,
  carrier    TEXT,
  cost       REAL,
  duty       REAL,
  file       TEXT,
  country    TEXT,
  usd        REAL,
  done_at    TEXT,
  at         TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ship_state ON ship(state, at);
CREATE TABLE IF NOT EXISTS ship_cat (
  item_id    TEXT PRIMARY KEY,
  cat        TEXT,
  at         TEXT
);
