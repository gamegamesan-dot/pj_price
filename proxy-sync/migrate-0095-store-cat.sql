-- 8.214（カジの依頼・12/11）eBay ストア（play-japan）のストアカテゴリの振り分け
--
-- items は D1 の上限（100列）なので、別の表に持つ。出品（ItemID）ごと。
--   scan     … 見回り（store look）の回（始めた時刻）。数えるのはいちばん新しい回だけ
--   title    … 英題（社内の Discord に送る一覧に使う・公開のログには出さない）
--   sku・cat・cat_path・platform・brand … 振り分けに使った値（GetSellerList）
--   fmt      … FixedPriceItem／Chinese（オークションは ReviseItem を使わない決まりなので振り分けない）
--   cur      … いまの StoreCategoryID（1 は Other items）
--   want     … 振り分け先の StoreCategoryID（空は触らない）
--   key・why・unsure … 振り分けの名前・理由・迷ったもの（1）
--   done_at・err … store fix N で書き換えた時刻・失敗の理由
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
