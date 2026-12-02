-- 8.150（カジの依頼）X の DM で申し込んだ人だけを、合言葉でモニターにする（案B）
--
-- pj の画面で「DM用の合言葉を作る」を押すと1つ作る。1回だけ・期限つき（既定7日・⚙ monPassDays）。
-- **合言葉そのものは控えない**（SHA-256 の code_h と、画面・知らせに出す下4桁 last4 だけ）。
--   made_at・exp_at … 作った時刻・期限
--   used_dc・used_at … 使った人（Discord の番号）・時刻（使う前は NULL）
--   note         … 作るときのメモ（任意・氏名やメールは入れない）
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
