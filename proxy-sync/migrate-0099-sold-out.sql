-- 8.256（カジの依頼・12/31）FBA で売り切れた eBay の出品を、数量0で寝かせずに無在庫で続ける。
-- デプロイより先に流す。D1 の名前は pj-sync。
--   cd proxy-sync && node d1-exec.mjs migrate-0099-sold-out.sql
--
-- items は D1 の上限（1表100列）ちょうどなので、切り替えた行・待っている行を別の表に持つ。
CREATE TABLE IF NOT EXISTS sold_out (
  asin      TEXT NOT NULL,
  cond      TEXT NOT NULL,
  item_id   TEXT,
  state     TEXT NOT NULL,          -- 'on'＝無在庫で出している／'wait'＝買える先が無く数量0で待っている
  src       TEXT,                   -- 仕入れの基準（'mw'／'amz'）
  jan       TEXT,                   -- MW の行を引いた JAN
  cost      INTEGER,                -- 決めた仕入れ値（円）
  mw_cost   INTEGER,                -- MW で買うとき（卸値×1.1＋送料）
  amz_cost  INTEGER,                -- Amazon で買うとき
  price0    REAL,                   -- 切り替える前の売値
  prof0     TEXT,                   -- 切り替える前の配送ポリシー（FBA に在庫が戻ったら戻す）
  prof      TEXT,                   -- 切り替えたときに変えた配送ポリシー（変えていなければ空）
  big       INTEGER NOT NULL DEFAULT 0,  -- 1＝3割を超えて下がるので売値を変えなかった
  why       TEXT,
  low_at    TEXT,                   -- Amazon の最安値を見にいった時刻（出品が無かったときも進める）
  none_own  INTEGER NOT NULL DEFAULT 0,  -- 1＝そのとき同じ状態（新品／中古）の出品が無かった
  none_new  INTEGER NOT NULL DEFAULT 0,  -- 1＝そのとき新品の出品が無かった
  back_n    INTEGER NOT NULL DEFAULT 0,  -- FBA の販売可能が続けて1以上だった回数
  back_seen TEXT,                   -- 最後に数えた FBA の時刻
  on_at     TEXT,                   -- はじめに無在庫に切り替えた時刻（このあとの注文だけ「どこで買うか」を出す）
  at        TEXT,                   -- 切り替えた（待ちにした）時刻
  updated_at TEXT,
  PRIMARY KEY (asin, cond)
);
