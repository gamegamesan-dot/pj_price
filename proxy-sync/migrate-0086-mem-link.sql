-- 8.166（カジの依頼）有料会員の申し込みを、本人の Discord と自動でつなぐ（その人だけの申し込みリンク）
--
-- Discord のボタン（モニターの状態を見る・会員の手続き）を押した人に、その人だけの合言葉を付けた
-- 申し込みリンクを出す。テーマの部品（shopify/snippets/member-link.liquid）が合言葉を注文のメモに入れ、
-- Shopify の注文の知らせ（/mem/hook）で読んで、会員番号と Discord をつなぐ。
--   token      … 合言葉（リンクの ?pj= に付ける・1回使い切り）
--   dc         … Discord のユーザー番号（氏名・住所・メールは持たない）
--   src        … どこで出したか（mon＝モニターの返事・DM／join＝会員の手続き）
--   made_at・exp_at … 作った時刻・期限（⚙ memLinkDays・既定7日）
--   used_at・used_order・used_cust … 使った時刻・注文の番号・会員番号（使う前は NULL）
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
