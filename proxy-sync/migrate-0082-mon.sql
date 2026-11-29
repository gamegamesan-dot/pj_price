-- 8.125（段2・カジの依頼）モニターを Discord のボタンで始める
--
-- ボタンを押した人を、Discord の番号で控える（1人1回を数える元。サーバーを出て入り直しても同じ）。
-- **氏名・住所・メールは控えない。** 表示名（dc_name）は⚙「Discord の表示名も控える」が入のときだけ。
--   state       … active（モニター中）／ended（終わった）／joined（半額コードで入会した）／retry（やり直しを許した）
--   from_at・end_at … 始めた時刻・終わる時刻
--   ended_at    … ロールを外した時刻
--   code・code_id・code_to・code_err … その人だけの半額コード・Shopify の割引の番号・期限・作れなかった理由
--   warn_at・end_note_at・dm_ok … 終了の前の知らせ・終了の知らせを出した時刻／DM が届いたか（1／0）
--   used_order・used_cust・used_at … コードを使った注文の番号・会員番号・時刻
--   err         … ロールを付け外しできなかった理由
--   n           … 何回目か（やり直しを許した回数＋1）
CREATE TABLE IF NOT EXISTS mon (
  dc          TEXT PRIMARY KEY,
  dc_name     TEXT,
  state       TEXT,
  from_at     TEXT,
  end_at      TEXT,
  ended_at    TEXT,
  code        TEXT,
  code_id     TEXT,
  code_to     TEXT,
  code_err    TEXT,
  warn_at     TEXT,
  end_note_at TEXT,
  dm_ok       INTEGER,
  used_order  TEXT,
  used_cust   TEXT,
  used_at     TEXT,
  err         TEXT,
  n           INTEGER NOT NULL DEFAULT 1,
  at          TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mon_state ON mon(state, end_at);
CREATE INDEX IF NOT EXISTS idx_mon_code  ON mon(code);
