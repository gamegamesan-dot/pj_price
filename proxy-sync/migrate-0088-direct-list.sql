-- 8.174（カジの依頼）スマホから eBay に直接出品（せどりすとを通さない・⚙ ebayDirectOn 既定 切）
--
-- direct_list … 出品の下書きと記録（1回の「確認」＝1行）。
--   id         … 下書きの番号（32字・Item.UUID にもそのまま使う＝eBay 側でも二重に出品されない）
--   state      … verified（確かめが通った）／verify_ng（確かめで止まった）／adding（出品している）／
--                added（出品した）／add_ng（出品できなかった）
--   sku        … CustomLabel（D-<ASIN か JAN>-<N|U>-<YYMMDDHHMM>）
--   jan・asin・cond・qty・cost_yen・bought_on・weight_g … 仕入れの記録（数量・仕入れ値（税込）・仕入日・JAN）
--   title・title_ja・cat・price … 出品の中身の控え（英題・和名・カテゴリ・売値 USD）
--   item_xml   … 確かめた Item（出品はこれをそのまま送る＝確かめた中身と同じものを出す）
--   src_json・eps_json … 画像サーバーの写真の URL と、eBay（EPS）に預けた写真の URL
--   fees_json・errs_json … 手数料の見込みと、eBay のエラー・警告
--   item_id・made_at・verified_at・added_at・at
-- 氏名・住所・メールの列は無い。表を足すだけで、今ある行は変えない。

CREATE TABLE IF NOT EXISTS direct_list (
  id          TEXT PRIMARY KEY,
  state       TEXT NOT NULL,
  sku         TEXT NOT NULL,
  jan         TEXT,
  asin        TEXT,
  cond        TEXT,
  qty         INTEGER,
  cost_yen    INTEGER,
  bought_on   TEXT,
  weight_g    INTEGER,
  title       TEXT,
  title_ja    TEXT,
  cat         TEXT,
  price       REAL,
  item_xml    TEXT,
  src_json    TEXT,
  eps_json    TEXT,
  fees_json   TEXT,
  errs_json   TEXT,
  item_id     TEXT,
  made_at     TEXT NOT NULL,
  verified_at TEXT,
  added_at    TEXT,
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_direct_list_sku ON direct_list(sku);
CREATE INDEX IF NOT EXISTS idx_direct_list_item ON direct_list(item_id);
