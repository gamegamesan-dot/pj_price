-- 8.127（カジの依頼）手で直した出品（自動で触らない）
--
-- eBay の側で手で直した出品（数量0にした・値上げした）を、自動の処理が元に戻さないように、ItemID で控える。
-- 控えた出品には、数量を戻すこと・売値を変えることをしない（欠品の数量0だけは続ける）。
--   item_id … eBay の ItemID
--   note    … 覚え書き（例：ポーチ・関税が高い）
CREATE TABLE IF NOT EXISTS auto_hold (
  item_id    TEXT PRIMARY KEY,
  note       TEXT,
  at         TEXT,
  created_at TEXT NOT NULL
);
