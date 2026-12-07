-- 8.181（カジの依頼）スマホで出品（eBay に直接）にオークション形式を足す
--
-- direct_list に列を足すだけ（今ある行は auc_fmt='fixed'＝今までどおりの固定価格）。
--   auc_fmt     … fixed（固定価格）／auction（オークション）
--   auc_days    … 期間（3・5・7・10日）
--   auc_bin     … 即決価格（Buy It Now・USD）。付けないときは NULL
--   auc_end     … 終わる日時（eBay の EndTime・UTC）
--   auc_result  … 終わったあとの結果：sold（落札）／unsold（終了・未落札）。まだなら NULL
--   auc_bids    … 入札の数
--   auc_final   … 落札額（USD）
--   auc_checked … 結果を eBay（GetItem・読むだけ）に聞いた時刻
-- 最低落札価格（リザーブ）は付けないので列も無い。氏名・住所・メール・落札者の列は無い。
ALTER TABLE direct_list ADD COLUMN auc_fmt TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE direct_list ADD COLUMN auc_days INTEGER;
ALTER TABLE direct_list ADD COLUMN auc_bin REAL;
ALTER TABLE direct_list ADD COLUMN auc_end TEXT;
ALTER TABLE direct_list ADD COLUMN auc_result TEXT;
ALTER TABLE direct_list ADD COLUMN auc_bids INTEGER;
ALTER TABLE direct_list ADD COLUMN auc_final REAL;
ALTER TABLE direct_list ADD COLUMN auc_checked TEXT;
