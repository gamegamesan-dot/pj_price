-- 8.227（カジの依頼・12/14）ゲームソフトの出品だけ、関税の直し（原産国 Japan は関税なし）の推奨売値に下げる。
--   ・eBay で終わった出品を pj でも終了扱いにする。
--
-- ship_cat（出品の eBay カテゴリの控え）に2つ足す（GetSellerList で埋める）。
--   platform … Item specifics の Platform（ゲームソフトの機種：Switch／Switch 2／PS5／PS4 を見分ける）
--   cat_path … eBay のカテゴリの名前（社内の Discord に送る一覧に使う）
ALTER TABLE ship_cat ADD COLUMN platform TEXT;
ALTER TABLE ship_cat ADD COLUMN cat_path TEXT;
-- duty_o … 関税の直しを適用した出品（items は100列なので別の表）。origin='JP' の出品は、自動処理（売値の自動反映・
--           自動値下げ・再調達の追従・在庫補充）も画面も Japan の計算で見る（今までの計算で売値を戻さない）。
--   from_price／to_price … 適用したときの売値（下げなかった出品は同じ値）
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
-- item_end … eBay で終わっていた出品（pj では ItemID を外して終了扱いにした）。もとの ItemID・SKU・題・売値を残す。
--   src … 'revise'（書き換えで「終わった出品」と返った）／'scan'（出品の一覧に無く、GetItem でも終わっていた）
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
