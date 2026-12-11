# 引き継ぎ（2026-12-11 時点）

新しいスレッドで続きをやるためのメモ。ユーザーへの返事・途中の報告は日本語（CLAUDE.md）。

## いまの状態

- main の最新：`9219e95`（8.212・v463）。push 済み・全件テスト通過（`--- すべて通りました ---`）
- pj-sync：デプロイ済み（Version 5f2a9dbb）。migrate-0094（表 `fba_watch`・`pics_chk`）適用済み
- 画面：GitHub Pages で v463 を確認済み
- 仕様：`pj_price_追加仕様_会員向けDiscord.md` の 8.212 が最新

## やりかけ：8.212 の 3（写真の紐づけ）

ユーザーの指示：「出品中で ExternalPictureURL が残っている出品を数え、/ebay/pics/switch でまとめて直す。件数を出してから実行する（2件以上は confirm）」

1. **見回り（pics look）**：実行中。印は置いてあるので、pj-sync の15分ごとの回で80件ずつ GetItem で見ている（読むだけ）
   - 03:31 UTC の時点：対象 999件・紐づけが残っている 403件（うち数量0 24件）・まだ見ていない 596件・終わった出品 0件
   - 見た分はほぼ全部が紐づけ残り。終わるまであと2時間ほど
2. **件数の読み返し**：`dry_run=true deploy=false run_migrations=false cat_find="pics look"` で Actions を流し、ログの「8.212 出品中の写真の紐づけ」を読む。「まだ見ていない 0件」になったら完了
3. **入れ替え（pics fix N）**：N＝読み返した「紐づけが残っている」件数。`dry_run=false deploy=false run_migrations=false cat_find="pics fix N"` で印を置く
   - N がいまの件数と合わないと断る（「件数が合いません（いま X件・「pics fix X」で実行）」）＝これが件数の確認
   - 15分ごとに10件ずつ入れ替える（jobPicSwitch：Media API createImageFromUrl → ReviseFixedPriceItem）。1回ぶん全部失敗したら止まる
   - 進み具合も同じ dry_run の cat_find で読める
4. 終わったら日本語で短く報告（件数・ItemID は下4桁・原因・直したこと）

## 8.212 で入れたもの（済み）

- フェイズB（pbTarget）：納品前の新しい在庫（仕入れ21日以内で FBA に未着）と、売れた記録の無い0（24時間待つ・`fba_watch.zero_at`）では数量0にしない
- 戻す仕組み：`GET/POST /pb/back`（管理者だけ・10件まで・2件以上は confirm）。画面の販売連携タブ「FBA に在庫が戻った数量0の出品を見る」→「数量を戻す」（確認つき）。戻す前に GetItem で写真を確かめ、紐づけが残っていれば先に EPS へ入れ替える
- ⚙ `pbBackAuto`（既定 切）：フェイズBの記録あり・2回続けて FBA 1以上のときだけ自動で戻す
- 写真：新しい出品（3日以内）は15分ごとに見て自動で入れ替え（jobPicsNew）
- 診断：`d1-diag.mjs --fba-zero`（mw_csv_diag のステップに入っている）

## 調べた結果（8.212 の 1）

- FBA に在庫があるのに eBay 数量0：12件（フェイズBが0にした 11・記録なし 1／mode：hold 7・none 5）
- 推定の原因：11/20 13:08 JST にフェイズBが …0604・…0605・…0572・…6950 をまとめて0。直前3日に FBA の注文が無く、11/17〜11/20 に仕入れた mwgame の新しい在庫が FBA に未着で FBA の販売可能が一時的に0だった。168874750603 も同じ型（いまは手で直して数量2）
- mode none の …0604・…0605・…0572・…6950・…6729 は**まだ戻していない**（画面のボタンで戻せる。ユーザーに伝え済み）。hold の行は戻さない決まり

## 決まりごと（抜粋・詳しくは前の会話と仕様）

- 版：画面が変わるときだけ `sw.js`（`pj-pricing-vNNN`）と `index.html`（`APP_V`）を一緒に上げる。いま v463
- 仕様に変更ごとに追記。README のテスト一覧の最後に行を足す（最後は `fbaback.mjs`・`pbbackui.js`）
- 全件テスト：`sh tests/run.sh`。最後の行が `--- すべて通りました ---` のときだけ push（`git push origin HEAD:main`）
- pj-sync のデプロイ：`deploy-pj-sync.yml` を `dry_run=false run_migrations=true deploy=true` で流す（`gh api` で dispatch）。ログで `Current Version ID|未適用` を見る
- 配信の動きを変えない変更（記録・診断・表示の追加、⚙既定「切」の新機能）はテストが通ればデプロイまで進めてよい。配信の中身や会員への見え方が変わる変更はデプロイ前に確認
- 公開リポジトリ：Actions のログに商品名・卸値・仕入先・URL を出さない。ID・JAN・トークンは下4桁だけ。秘密の値はコード・ログ・会話に出さない
- items 表はちょうど100列（D1 の上限）。新しい値は別の表に持ち、`SCHEMA_TABLES`／`SCHEMA_FIX` に足す
- `tests/d1cols.mjs`：Worker が `r.col`・`"col`・`.col` の形で読む items の列は ITEM_COLS に要る（別名 `AS` で避ける）
- `tests/rowbtn.mjs`：SQL の文字列の中に JS の三項演算子 `?` を書かない（`?N` と混ざって見える）。条件は先に変数にする
- 実際の出品・編集はテストでしない（モック）。8.212 で出品中の数量・売値・写真を書き換えてよいのは「戻す」と「写真の入れ替え」だけ。配送の設定は変えない
