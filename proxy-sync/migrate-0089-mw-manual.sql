-- 8.176（カジの依頼）在庫CSVに出てこない MW の品を手で足す（⚙ mwManualOn 既定 切）
--
-- mw_manual … 手動追加の控え（JAN ごとに1行）。既存の表・行は変えない（新しい表だけ）。
--   wholesale … 卸値（税抜・MW の在庫CSV と同じ扱い）
--   moq       … 最低購入数（表示用・カードの「最低購入数」。判定には使わない）
--   stock     … 在庫数（空なら 1 として扱う）
--   kishu     … 機種（MW の機種の書き方・空でもよい）
--   memo      … メモ（運営だけ・カード・Shopify には出さない）
--   state     … on（使う）／off（停止）
--   csv_at    … 在庫CSV に同じ JAN の生きた行が出てきた時刻（CSV を優先して手動の行は無効）
--   live      … いま mw_stock に社＝「手動」の行を置いているか（1／0）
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
