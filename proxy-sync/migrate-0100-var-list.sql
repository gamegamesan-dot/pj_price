-- 8.260（カジの依頼・2027/1/1）バリエーション出品（1つの出品の中で、買い手に選択肢を選んでもらう形）。
-- デプロイより先に流す。D1 の名前は pj-sync。
--   cd proxy-sync && node d1-exec.mjs migrate-0100-var-list.sql
--
-- items には入れない（フェイズB・自動値下げ・売値の追従・在庫補充・写真の入れ替えの対象にしない）。
-- 表を足すだけで、今ある行は変えない。氏名・住所・メールの列は無い。

-- var_list … 出品1つにつき1行（出品する前の下書きも同じ形で持つ）。
CREATE TABLE IF NOT EXISTS var_list (
  id          TEXT PRIMARY KEY,   -- 下書きの番号（32字・Item.UUID にもそのまま使う＝eBay 側でも二重に出品されない）
  state       TEXT NOT NULL,      -- verified（確かめが通った）／verify_ng／adding（出品している）／added（出品した）／add_ng
  sku         TEXT NOT NULL,      -- V-<日時10桁>
  kind        TEXT NOT NULL,      -- color＝色違い／diff＝違うソフト（⚙ varDiffOk が入のときだけ出品できる）
  title       TEXT,
  cat         TEXT,
  cond        TEXT,               -- new／used／cart（全部の選択肢で同じ）
  axis        TEXT,               -- 選ぶ欄の名前（Color・Game Title など）
  ship        TEXT,               -- 配送ポリシー名
  n_opt       INTEGER,            -- 選択肢の数
  item_xml    TEXT,               -- 確かめた Item（出品はこれをそのまま送る＝確かめた中身と同じものを出す）
  form_json   TEXT,               -- 画面の入力（下書きの続きから開くとき用）
  eps_json    TEXT,               -- 代表写真（eBay に預けた URL）
  fees_json   TEXT,               -- 手数料の見込み
  errs_json   TEXT,               -- eBay のエラー・警告
  item_id     TEXT,
  status      TEXT,               -- eBay の状態（Active／Ended など）
  made_at     TEXT NOT NULL,
  verified_at TEXT,
  added_at    TEXT,
  seen_at     TEXT,               -- 最後に eBay から読んだ時刻
  at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_var_list_sku ON var_list(sku);
CREATE INDEX IF NOT EXISTS idx_var_list_item ON var_list(item_id);

-- var_opt … 選択肢1つにつき1行。
CREATE TABLE IF NOT EXISTS var_opt (
  list_id   TEXT NOT NULL,        -- var_list.id
  n         INTEGER NOT NULL,     -- 選択肢の番号（SKU の連番）
  sku       TEXT NOT NULL,        -- V-<日時10桁>-<連番2桁>
  name      TEXT NOT NULL,        -- 選択肢の名前（買い手に見える・50字まで）
  jan       TEXT,
  cost_yen  INTEGER,              -- 仕入れ値（税込）
  gram      INTEGER,              -- 商品だけの重さ
  ship_g    INTEGER,              -- 送料の重さ（梱包込み・値付けに使った重さ）
  qty       INTEGER,              -- 出品したときの数量
  price     REAL,                 -- 売値（USD・eBay で直したらその値）
  pics_json TEXT,                 -- 写真（画像サーバーの URL と、eBay に預けた URL）
  left_n    INTEGER,              -- 残り
  sold_n    INTEGER,              -- 売れた数
  seen_at   TEXT,                 -- 残り・売れた数・売値を eBay から読んだ時刻
  at        TEXT,
  PRIMARY KEY (list_id, n)
);
CREATE INDEX IF NOT EXISTS idx_var_opt_sku ON var_opt(sku);
CREATE INDEX IF NOT EXISTS idx_var_opt_jan ON var_opt(jan);
