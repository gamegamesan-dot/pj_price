-- 8.120（カジの方針）会員用の商品の注文の控え（「1週間に◯点まで」を数える元）
--
-- Shopify の注文の webhook（/mem/hook）から、会員用の商品（SKU が SUB-<JAN>-…）の行だけを控える。
-- 残すのは 注文の番号・会員番号（数字）・JAN・点数・日時 だけ。
-- **氏名・住所・メール・金額は残さない。**
--   order_id    … Shopify の注文の番号（内部の番号）
--   line_id     … 注文の行の番号（同じ行を2回数えないため）
--   order_no    … 注文番号（#1234 の形・運営への知らせに出す）
--   cust        … Shopify の会員番号（数字だけ）
--   plan        … 買ったときのプラン（monitor / light / standard / premium・分からなければ空）
--   qty         … 買った点数
--   back        … 返金・取り消しで戻した点数（今週の合計から引く）
--   week        … 週の最初の日（日本時間・締めの曜日の次の日）
--   canceled_at … 注文が取り消された日時
CREATE TABLE IF NOT EXISTS sub_buy (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    TEXT NOT NULL,
  line_id     TEXT NOT NULL,
  order_no    TEXT,
  cust        TEXT,
  plan        TEXT,
  jan         TEXT NOT NULL,
  qty         INTEGER NOT NULL DEFAULT 0,
  back        INTEGER NOT NULL DEFAULT 0,
  at          TEXT,
  week        TEXT,
  canceled_at TEXT,
  created_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_buy_line ON sub_buy(order_id, line_id);
CREATE INDEX IF NOT EXISTS idx_sub_buy_cust ON sub_buy(cust, week);
CREATE INDEX IF NOT EXISTS idx_sub_buy_week ON sub_buy(week);
