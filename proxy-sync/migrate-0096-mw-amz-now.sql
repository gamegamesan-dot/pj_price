-- 8.222（カジの依頼・12/13）MW で買えない W- を Amazon の新品で数量1のまま出す。
--
-- mw_amz_now … JAN ごとの「Amazon 本体か、すぐ発送の出品者」の新品の最安値（送料込み）と、それを取った時刻。
--   MW で買えない出品中の W- だけを、15分ごとの回で少しずつ取り直す（jobMwAmzNow）。
--   段取り D（mwDropPlan）は、MW で買えない品をこの値段（24時間以内）で計算し、古い・無いときは数量0にする。
--   low  … すぐ発送の新品の最安値（0＝無い）
--   self … 最安が Amazon 本体（1）
--   fba  … 最安が FBA（1）
--   n    … すぐ発送の新品の数
--   any_low … 新品の最安値（どの出品者でも・参考）
--   at   … 取った時刻
CREATE TABLE IF NOT EXISTS mw_amz_now (
  jan   TEXT PRIMARY KEY,
  asin  TEXT,
  low   INTEGER,
  self  INTEGER,
  fba   INTEGER,
  n     INTEGER,
  any_low INTEGER,
  at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_mw_amz_now_at ON mw_amz_now(at);
