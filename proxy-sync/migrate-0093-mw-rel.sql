-- 8.203（カジの依頼）MW 無在庫の候補から予約品（発売日がまだ先の品）を外す
--
-- mw_stock に1つ足す（今ある行は NULL＝まだ読んでいない。pj-sync が順に埋める）。
--   rel_ymd … release（無ければ備考）から読んだ発売日 'YYYY-MM-DD'
--             'TBD' = 未定 ／ '' = 日付として読めない（発売中・空欄など＝今までどおり候補）
ALTER TABLE mw_stock ADD COLUMN rel_ymd TEXT;
