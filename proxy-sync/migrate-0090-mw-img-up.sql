-- 8.179（カジの依頼）MW の小さい写真を拡大して使う（⚙ mwPicUpOn 既定 切）
--
-- mw_img に2つ足す（今ある行は up=0・up_from=NULL＝今までどおり）。
--   up      … 1 = 長辺 300〜499px の写真を、画面で長辺 1000px に拡大して上げた（「拡大」の印）
--   up_from … 拡大する前の長辺（px）
ALTER TABLE mw_img ADD COLUMN up INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mw_img ADD COLUMN up_from INTEGER;
