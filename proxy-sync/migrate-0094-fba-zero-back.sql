-- 8.212（カジの報告・12/11）FBA に在庫があるのに eBay の数量が0のまま／写真の「Add at least 1 photo」
--
-- items は D1 の上限（100列）なので、別の表に持つ。
--   fba_watch … ASIN・状態ごと
--     zero_at   … FBA の販売可能が0になったのを初めて見た時刻（売れた記録が無いときは24時間待ってから数量0にする）
--     back_n    … フェイズBで数量0にしたあと、FBA の販売可能が1以上なのを続けて見た回数（自動で戻すのは2回以上）
--     back_seen … 上の回数を数えたときの FBA を見た時刻（同じ取り込みを二度数えない）
--   pics_chk … 出品（ItemID）ごと
--     ext     … GetItem で見た ExternalPictureURL（自前ホストの写真の紐づけ）の数。-1 は出品が終わっている
--     chk_at  … 見た時刻
CREATE TABLE IF NOT EXISTS fba_watch (
  asin      TEXT NOT NULL,
  cond      TEXT NOT NULL,
  zero_at   TEXT,
  back_n    INTEGER NOT NULL DEFAULT 0,
  back_seen TEXT,
  PRIMARY KEY (asin, cond)
);
CREATE TABLE IF NOT EXISTS pics_chk (
  item_id TEXT PRIMARY KEY,
  ext     INTEGER,
  chk_at  TEXT
);
