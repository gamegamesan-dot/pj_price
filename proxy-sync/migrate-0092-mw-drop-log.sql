-- 8.192（カジの報告）MW 無在庫（W-）の数量の変更を品ごとに記録する
--
-- 段取り D（jobMwDrop）が eBay の数量・売値を変えたとき、いつ・どの処理が・なぜ変えたかを1行ずつ残す。
-- これまでは回ごとの件数だけ（sync_runs）だったので、「数量0になった日時と、どの処理が0にしたか」が分からなかった。
-- W- の出品が eBay で売れたとき（注文の取り込み）も act='sold' で残す。表を足すだけ（今ある表は変えない）。
--   at        … 変えた時刻（UTC）
--   jan       … JAN（W-<JAN>）
--   item_id   … eBay の ItemID（売れた記録は空）
--   act       … zero（数量0）／relist（数量1に戻す）／restock（売値を直して数量1）／up（売値を上げる）／sold（売れた）
--   why_kind  … 数量0の理由：gone（MW で欠品）／stock0（MW の在庫0）／loss（赤字）／duty（関税の決まり）／sold（売れた）
--               戻すときは 0 にした理由（gone／stock0／loss／sold／none＝記録なし）
--   why       … 知らせと同じ文
--   src       … daily（日次）／hourly（毎時・⚙）／import（在庫CSV の取り込み）／screen（画面のボタン）／order（注文の取り込み）
--   cost_src  … 仕入れ基準（mw／amz）
--   amz_age_h … Amazon の値段の古さ（時間）
--   price・floor・cap・to_price … 売値・下限・相場の上限・新しい売値（USD）
--   ok        … eBay が受け付けたか（1／0）
CREATE TABLE IF NOT EXISTS mw_drop_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  jan       TEXT NOT NULL,
  item_id   TEXT,
  act       TEXT NOT NULL,
  why_kind  TEXT,
  why       TEXT,
  src       TEXT,
  cost_src  TEXT,
  amz_age_h INTEGER,
  price     REAL,
  floor     REAL,
  cap       REAL,
  to_price  REAL,
  ok        INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_mw_drop_log_jan ON mw_drop_log(jan, id);
CREATE INDEX IF NOT EXISTS idx_mw_drop_log_at ON mw_drop_log(at);
