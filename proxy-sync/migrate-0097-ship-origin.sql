-- 8.225（カジの依頼・12/14）米国あての関税を原産国で分ける。
--
-- ship_cat（出品の eBay カテゴリの控え・8.127）に2つ足す（今ある行は NULL＝まだ読んでいない。pj-sync が GetSellerList で埋める）。
--   origin … Item specifics の「Country of Origin」（無ければ Country/Region of Manufacture）の値そのまま（'Japan'・'China' など）。
--            '' ＝ 入っていない（ゲームソフトのカテゴリ 139973 なら Japan、それ以外は今までの計算）
--   title  … eBay の英題（「duty look」の一覧を社内の Discord に出すため）
ALTER TABLE ship_cat ADD COLUMN origin TEXT;
ALTER TABLE ship_cat ADD COLUMN title TEXT;
