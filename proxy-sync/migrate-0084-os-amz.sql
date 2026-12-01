-- 8.140（カジの決定・2026-12-01）海外向け（os-）の仕入れ値は MW と Amazon の安い方
--
-- os_item（Shopify 用CSV を書き出した os- の商品の控え）に、書き出したとき・直したときの
-- 「Amazon の最安値」「仕入れの元」「出すか（下書きか）」を足す。
-- pj-sync の見回り（osCheck）が、いまの値で出し直した値段と出す／下書きが変わったかを見る。
--
-- この migrate で足す列
--   os_item.amz_low … Amazon の最安値（円・0 は分からない）
--   os_item.src     … 仕入れの元（'mw' / 'amz'）
--   os_item.live    … 出す（1）・下書き（0）。NULL は 8.140 より前の控え（分からない）
--
-- 列を足すだけで、今ある行の中身は変えない。

ALTER TABLE os_item ADD COLUMN amz_low INTEGER;
ALTER TABLE os_item ADD COLUMN src TEXT;
ALTER TABLE os_item ADD COLUMN live INTEGER;
