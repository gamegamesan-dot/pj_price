# pj-sync（販売連携フェイズA・見える化）

Amazon（FBA）と eBay の状況を定期的に読み取って D1 に貯め、食い違いや売れた事実を
Discord に通知する Cloudflare Worker。仕様は `../pj_price_追加仕様_販売連携フェイズA.md`。

**フェイズAでは Amazon・eBay へ書き込みを一切しない。** 外向きの通信はすべて `net()` を
通し、読み取り専用の許可表（`worker.js` の `ALLOWED`）に無い URL・メソッド・Trading の
呼び出し名は実行時に例外になる。書き込みAPIを足すにはこの表を変えるしかない。

キー・トークンの値はこのリポジトリに書かない。登録は `wrangler secret put` で行う。

## 1. 用意するもの（順番どおり）

### 1-1. Workers 有料プラン（$5/月）に切り替える

Cloudflare ダッシュボード → Workers & Pages → Plans → Workers Paid。
無料プランだと 1回あたり CPU 10ms・外部リクエスト50件で、`GetMyeBaySelling` の
XML解析と全件スイープが入らない。

### 1-2. SP-API に `Amazon Fulfillment` ロールを追加する

1. Amazon Developer Central → アプリ → 編集 → ロールに **Amazon Fulfillment** を追加
   （FBA Inventory API に必要。フェイズCのMCFでも使う）
2. 承認後、**セラーアカウントでアプリを再認可する**（Seller Central → アプリとサービス →
   アプリを管理 → 認可）。ここで新しい **リフレッシュトークン** が出る
3. 新しいトークンを 1-5 の手順で3か所に入れ替える

### 1-3. eBay のユーザートークン（認可コード方式）

1. developer.ebay.com → Application Keys → Production → User Tokens →
   **Get a Token from eBay via Your Application** で **RuName** を作る
2. ブラウザで同意画面を開く（1行）。`scope` はスペース区切りをURLエンコードする

   ```
   https://auth.ebay.com/oauth2/authorize?client_id=<APP_ID>&response_type=code&redirect_uri=<RuName>&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.fulfillment.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.inventory
   ```

3. 承諾すると戻り先URLに `?code=...` が付く。**5分以内**に次を実行してコードを交換する
   （`<BASIC>` は `APP_ID:CERT_ID` を Base64 にした文字列）

   ```powershell
   $basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("APP_ID:CERT_ID"))
   $body  = @{ grant_type='authorization_code'; code='<code>'; redirect_uri='<RuName>' }
   Invoke-RestMethod -Method Post -Uri 'https://api.ebay.com/identity/v1/oauth2/token' `
     -Headers @{ Authorization = "Basic $basic" } -Body $body |
     Select-Object -ExpandProperty refresh_token
   ```

4. 出てきた **refresh_token** を `EBAY_USER_REFRESH_TOKEN` に登録する（1-5）
5. refresh_token の有効期間は **18か月**。切れると `/runs` に
   `EBAY_USER_REFRESH_TOKEN が失効。再同意が必要` と出るので、2からやり直す

### 1-3b. eBayカタログの照合（JANから候補を探す）— 再認可が必要

**いまのトークンでは足りません。** 1-3 の同意URLの `scope` は
`sell.fulfillment.readonly` と `sell.inventory` だけで、カタログの照会に必要な

```
https://api.ebay.com/oauth/api_scope/commerce.catalog.readonly
```

が入っていません。いま使えるかどうかは `GET /catalog/check` で確かめられます
（pj_price の出品CSVタブ「カタログのスコープを確認する」ボタンでも同じ）。

**Catalog API は Limited Release** で、スコープを付与してもらうには eBay への
利用申請と承認が必要です。手順は次の3つ。

1. **eBayに Catalog API の利用申請をする**（developer.ebay.com → Application Keys →
   該当アプリ → *Limited Release* の API を申請）。承認されるまでスコープは付きません。
2. **承認後、アプリのスコープに `commerce.catalog.readonly` を足す。**
   この API は**アプリトークン**（`client_credentials`）で呼ぶので、
   承認が下りればユーザーの同意なしで通ります（`/catalog/check` が「使えます」になる）。
3. それでも通らないときだけ、ユーザートークンを取り直す。
   **SP-API の `Amazon Fulfillment` ロールを入れ替えるとき（1-2）に合わせて**、
   1-3 の同意URLの `scope` に次を足して、同じ流れで refresh_token を取り直す。

   ```
   ...&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.fulfillment.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.inventory%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fcommerce.catalog.readonly
   ```

   取り直した refresh_token を `EBAY_USER_REFRESH_TOKEN` に入れ替える（1-5）。
   古いトークンがこの時点で無効になるかは**確かめられていない**（12/20 見直し）。8.243 の再同意では
   `commerce.catalog.readonly` も同意に入れ、`tools/ebay-reconsent.ps1` が「同意の後・登録の前」に古いトークンを
   確かめてから、新しいトークンを両方の鍵に入れる（1-3c）。
   12/20 の再同意（10個）の結果：新しいトークンを両方の鍵に入れ、`gql check` で権限10個とも ok・
   **ユーザーのトークンでカタログを1件引けた**（アプリのトークンは invalid_scope のまま）。
   古いトークンが無効になったかは、確かめ（管理者キー）を飛ばしたので**まだ分からない**（両方の鍵とも新しい値なので、同期には関わらない）。

**承認が下りるまでの間も使えます。** カタログが引けないときは、
`POST /catalog` が **Browse API**（基本スコープ・申請不要）に切り替えて
JAN検索し、**ePIDだけ**を拾います。ただし返ってくる画像は**出品者の写真**で
カタログ画像ではないので、pj_price 側でその旨を赤字で出し、CSVには入れません
（CSVは ePID だけを渡し、画像はeBayがカタログから付けます）。
JANが返らないので「日本版か分かりません」の扱いになります。

### 1-3c. Listing API（GraphQL）への移行の再同意（8.243）— 1回にまとめる

Trading API（XML）は **2027-06-30** に終わる（GeteBayDetails は 2027-03-15）。移行先の権限を**1回の同意**でまとめて取る。
いまの2つ（`sell.fulfillment.readonly`・`sell.inventory`）も**残す**（外すと注文の取り込みなどが止まる）。

| 権限 | 使い道 |
|---|---|
| sell.fulfillment.readonly | いま：注文の取り込み・追跡番号の読み取り |
| sell.inventory | いま（Inventory API は廃止にならない） |
| sell.listing | createListing・updateListing・bulkUpdateInventory・endListing |
| sell.listing.read | sellerListings・sellerListingSearch（読むだけ） |
| sell.fulfillment | createShippingFulfillment（追跡番号を入れる・CompleteSale の代わり） |
| sell.finances | getTransactions・getBillingActivities（手数料・GetAccount の代わり・読むだけ） |
| sell.order.read | Order API の orders（GetItemTransactions の代わり・読むだけ） |
| sell.account.readonly | Account API：ポリシーの番号・在庫0の扱い（outOfStockControlPreference）（読むだけ） |
| commerce.catalog.readonly | Catalog API（Limited Release＝1-3b。取れても読めないことがある。同意の後に `gql check` で1件読めるかを見て、読めたときだけ pj の照合を作り直す） |
| sell.analytics.readonly | Analytics API：getTrafficReport（閲覧数＝HitCount の代わり）・getSellerStandardsProfile（評価の見込み）。**鍵の一覧にあるかはまだ確かめていない** |

最初の8つは12/20 カジが開発者ページの User Tokens（Production）で確かめた（同意で選べる48個）。
`sell.analytics.readonly` が一覧に無いときは、それを外した**9つ版**（`-NoAnalytics`）で同意する。

#### 手順（PC・1回で終わる）

```powershell
cd C:\dev\pj-price
git pull
powershell -ExecutionPolicy Bypass -File tools\ebay-reconsent.ps1
#   sell.analytics.readonly で止まったら（eBay が invalid_scope と言ったら）こちら：
powershell -ExecutionPolicy Bypass -File tools\ebay-reconsent.ps1 -NoAnalytics
```

`tools/ebay-reconsent.ps1` がすること：

1. 無在庫の出品の時間（12/18 から1日7回：JST 1:17・3:17・11:17・14:17・18:17・20:17・23:17 から35分）なら、何もせずに止まる。`wrangler` にログインしているかを `whoami --json` の `loggedIn` で見る（wrangler 4.x の whoami は、ログインしていなくても終了コード 0 なので）。`CLOUDFLARE_API_TOKEN` でもよい。npx は `--yes` で呼ぶ（「Ok to proceed?」で見えないまま止まらない）
2. App ID・Cert ID・pj-sync の管理者キー（PJ_ACCESS_KEY）を聞く（Cert ID と管理者キーは画面に出ない・履歴に残らない）
3. pj-sync に、いまの鍵が使えるかを聞く（**同意の前**）
4. 同意の URL を組み立ててブラウザで開く → 承諾 → 戻った先の URL を**丸ごと**貼る（画面に出ない。code の取り出しは中でする）
5. code をトークンに替える（5分以内）。refresh_token は画面に出さない
6. 新しいトークンで、権限の組ごとにアクセストークンが取れるかを見る。**いまの2つ（注文の取り込み・在庫の同期）が取れなければ、何も登録しないで止まる**
7. pj-sync に、古いトークンがまだ使えるかを聞く（**同意の後・登録の前**＝再同意で古いトークンが無効になるかが分かる）
8. pj-sync の `EBAY_GQL_REFRESH_TOKEN` → `EBAY_USER_REFRESH_TOKEN` の順に、**その場で両方に**登録する（値は画面に出ない）
9. 20秒待って、pj-sync に**登録の後**を聞く：`EBAY_USER_REFRESH_TOKEN=ok`・`EBAY_GQL_REFRESH_TOKEN=あり`・`2つが同じ値=True`・権限ごとの ok・カタログを1件読めたか

画面に出るのは ok／エラーの名前・文字数だけ（値は出ない）。そのまま Claude に貼ってよい。

管理者キーを空にしたときの確かめ（**確かめだけ**・デプロイもマイグレーションもしない）：Actions の deploy-pj-sync を2回流す。

1. dry_run を外す・run_migrations を外す・deploy を外す・cat_find に `gql check`（pj-sync に印を置くだけ）
2. 15分後に、dry_run はそのまま（オン）・run_migrations を外す・deploy を外す・cat_find に `gql check` →
   「gql check」の行に、権限ごとの ok・`EBAY_USER_REFRESH_TOKEN=ok`・`同じ値=はい`・`カタログ1件=…` が出る

#### 古いトークンの扱い（12/20 決め直し）

- 再同意で古い refresh_token が無効になるかは、eBay の資料で確かめられなかった（1-3b の「無効になる」は確かめていない）。
  **どちらでも止まらないように**する：
  - 新しいトークンで**いまの2つの権限が取れることを確かめてから**、その場で**両方の鍵**に入れる（値を控えておく必要が無い）。
  - **GQL を先に**入れる。pj-sync は `EBAY_USER_REFRESH_TOKEN` が `invalid_grant` になったら、別の値の
    `EBAY_GQL_REFRESH_TOKEN` で取り直す（/runs に印を残す）。途中で止まっても、在庫の同期・注文の取り込みは続く。
  - 7 の結果（古いトークンが同意の後も ok か grant か）を、1-3b に書き足す。
- 手順の外で値を扱わない（Discord・会話・コード・ログ・メモに貼らない）。**スマホの道（GitHub の Secrets に入れて
  put_secrets）は使わない**（値を控えることになるのと、あとで put_secrets を流したときに古い値で上書きするおそれがあるため）。

#### eBay のユーザートークン（refresh_token）を置いている場所（全部）

| 場所 | 名前 | 入れ替え |
|---|---|---|
| pj-sync（Cloudflare の Secrets） | `EBAY_USER_REFRESH_TOKEN` | **要る**（手順 8。在庫の同期・注文の取り込み・Trading の呼び出し全部） |
| pj-sync（Cloudflare の Secrets） | `EBAY_GQL_REFRESH_TOKEN` | **要る**（手順 8。8.243 の Listing API・gql check） |
| GitHub の Secrets | `EBAY_GQL_REFRESH_TOKEN`（deploy-pj-sync の put_secrets が読む） | 入れない（空なら飛ばす作り。入っていたら消す） |
| GitHub の Secrets | `EBAY_USER_REFRESH_TOKEN` | 無い（どのワークフローも読まない） |
| pj-title（proxy-title） | `EBAY_CLIENT_ID`・`EBAY_CLIENT_SECRET` だけ | 要らない（アプリのトークン。ユーザーのトークンは持っていない） |
| proxy（pj-price）・proxy-img | — | 要らない（eBay の鍵を持っていない） |
| このリポジトリの外の道具（keepa-hunter など） | ? | リポジトリからは見えない。eBay のユーザートークンを持たせていないかをカジが確かめる |

#### 同意の URL（手で開くとき・`<APP_ID>` だけ置き換える）

10個（sell.analytics.readonly を入れた版）：

```
https://auth.ebay.com/oauth2/authorize?client_id=<APP_ID>&response_type=code&redirect_uri=Ocean_Boueki-OceanBou-listin-qfhxlabns&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.fulfillment.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.inventory%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.listing%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.listing.read%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.fulfillment%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.finances%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.order.read%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.account.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fcommerce.catalog.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.analytics.readonly
```

9つ版（sell.analytics.readonly を外した版）：

```
https://auth.ebay.com/oauth2/authorize?client_id=<APP_ID>&response_type=code&redirect_uri=Ocean_Boueki-OceanBou-listin-qfhxlabns&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.fulfillment.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.inventory%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.listing%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.listing.read%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.fulfillment%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.finances%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.order.read%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fsell.account.readonly%20https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope%2Fcommerce.catalog.readonly
```

### 1-4. D1 と KV を作る

```powershell
cd proxy-sync
npx wrangler d1 create pj-sync            # 出力された database_id を wrangler.toml に書く
npx wrangler kv namespace create SYNC_CACHE  # 出力された id を wrangler.toml に書く
npx wrangler d1 execute pj-sync --remote --file=./schema.sql
```

`schema.sql` はすべて `CREATE ... IF NOT EXISTS` なので、**表を足したときは同じコマンドを
もう一度実行すればよい**（既存のデータは消えない）。`order_queue` を足した回もこれで足りる。

**既存の表に列を足したときは `ALTER TABLE` が必要**で、こちらは何度も実行できない。
その回だけ次を実行する（新しくD1を作る場合は `schema.sql` に同じ列が入っているので不要）。

```powershell
npx wrangler d1 execute pj-sync --remote --file=./migrate-0002-sales-channel.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0003-on-hand.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0004-ebay-start.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0005-restock.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0006-offers.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0007-restocking.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0008-dropship.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0009-reserved-detail.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0010-cart-hand.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0011-ship-profile.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0012-price-source.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0013-ebay-first.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0014-amazon-new-low.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0015-best-offer.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0016-auto-markdown.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0017-search-kw.sql
npx wrangler d1 execute pj-sync --remote --file=./migrate-0018-auto-review.sql
```

**順番は「D1 を先 → deploy を後」。** 先に deploy すると、新しいコードが
まだ無い列（`dropship` など）を読もうとして `no such column` で落ち、
その回の取り込みと通知がまるごと失敗します。D1 を直してから deploy してください。

```powershell
cd proxy-sync
npx wrangler d1 execute pj-sync --remote --file=./migrate-0010-cart-hand.sql   # 先
npx wrangler deploy                                                           # 後
```

すでに適用済みの回を実行すると `duplicate column name: ...` が出ます。
そのときは何もせず次へ進んで構いません（列はもう入っています）。

### 1-5. シークレットを登録する

```powershell
cd proxy-sync
npx wrangler secret put PJ_ACCESS_KEY            # pj-title と同じ値
npx wrangler secret put LWA_CLIENT_ID            # pj-title と同じ値
npx wrangler secret put LWA_CLIENT_SECRET        # pj-title と同じ値
npx wrangler secret put SPAPI_REFRESH_TOKEN_FE   # 1-2 で取り直した新しい値
npx wrangler secret put EBAY_CLIENT_ID           # pj-title と同じ値
npx wrangler secret put EBAY_CLIENT_SECRET       # pj-title と同じ値
npx wrangler secret put EBAY_USER_REFRESH_TOKEN  # 1-3 で取得
npx wrangler secret put DISCORD_WEBHOOK_URL      # keepa-hunter とは別チャンネル推奨
npx wrangler secret put STAFF_KEY                # 作業者用のキー（7.40・無くても動く）
npx wrangler secret put SP_SELLER_ID             # 出品者トークン（7.78・出品の可否で必須）
npx wrangler secret put DISCORD_BOT_TOKEN       # 会員向けの配信（8.11・無くても動く）
npx wrangler secret put SHOPIFY_CLIENT_ID        # 会員向けの自動配信（8.80・Shopify に会員用の商品を作る）
npx wrangler secret put SHOPIFY_CLIENT_SECRET    # 同上（SHOPIFY_WEBHOOK_SECRET と同じアプリなら省ける）
npx wrangler secret put DISCORD_OPS_WEBHOOK_URL  # 自動配信の報告の宛先（8.80・無ければ DISCORD_WEBHOOK_URL に出す）
npx wrangler secret put DISCORD_SOLD_WEBHOOK_URL # eBay が売れた知らせの専用チャンネル（8.249・売れた知らせと MW 無在庫の「どこで買うか」はここだけ。無ければ今までどおり）
npx wrangler secret put PHOTOROOM_API_KEY        # 写真の背景加工の Photoroom（8.186・無ければ端末での加工のまま。頭が sandbox_ なら試し用）
```

#### 値を画面に出さずに登録する（PowerShell・8.80）

`wrangler secret put` は値を聞いてくるが、貼った値を**画面にも履歴にも残さない**
ために、`Read-Host -AsSecureString` で受けてそのまま渡す。

```powershell
cd C:\dev\pj-price\proxy-sync
$s = Read-Host "SHOPIFY_CLIENT_ID を貼って Enter" -AsSecureString
[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) | npx wrangler secret put SHOPIFY_CLIENT_ID
Remove-Variable s
```

名前（2か所）を変えれば、ほかの鍵も同じ形で登録できる。

### 1-6. スマホから鍵を入れ直す（GitHub Actions・8.11）

出先では PowerShell が使えないので、**GitHub の Secrets に入れた値を
Actions から Worker に移す**。値はどこにも表示されない。

1. GitHub の **Settings → Secrets and variables → Actions → New repository secret**
   - 名前 `DISCORD_BOT_TOKEN`／値はボットのトークン
   - （ボットのトークンは Discord Developer Portal の **Bot → Reset Token**）
   - 8.56（会員の月額課金）を使うなら、名前
     **`SHOPIFY_WEBHOOK_SECRET`**／値は **Shopify のアプリの client secret**
     （`orders/paid` の webhook の署名を確かめるのに使う）も入れる
2. GitHub アプリで **Actions → deploy-pj-sync → Run workflow**
   - **確かめだけ（dry_run）を外す**
   - **鍵を Worker に登録し直す（put_secrets）を オン**
3. 「✅ pj-sync のデプロイ」の知らせに
   「鍵の登録：オン（値は出しません）」と出れば終わり

> ・いま入れ直せるのは **`DISCORD_BOT_TOKEN`**・**`SHOPIFY_WEBHOOK_SECRET`**
>   と、8.80（会員向けの自動配信）の **`SHOPIFY_CLIENT_ID`**・
>   **`SHOPIFY_CLIENT_SECRET`**・**`DISCORD_OPS_WEBHOOK_URL`**。
>   8.186 からは写真の背景加工の **`PHOTOROOM_API_KEY`** も入れ直せる。
>   8.249 からは売れた知らせの専用チャンネルの **`DISCORD_SOLD_WEBHOOK_URL`** も入れ直せる
>   （入れたら Actions の「カテゴリ候補を調べる」に `sold test` で試しの1通・dry_run で流すと結果）。
> ・Actions の記録に出るのは**名前と文字数だけ**（値は出ない）。
> ・GitHub の Secrets が空の鍵は**飛ばす**（消したいときは
>   Cloudflare の画面で消す）。
> ・**トークンを Discord・会話・コード・ログに貼らない。**
>   貼ってしまったら Discord 側で **Reset Token** して入れ直す。

## マイグレーションの流し方（`--file` が通らないとき）

`npx wrangler d1 execute pj-sync --remote --file=…` が
**`/import failed: Authentication error [code: 10000]`** で落ちることがある。
`--file` だけは D1 の **import の API** を使い、そこのスコープが足りないと落ちる
（`--command` が使う query の API は同じログインで通る）。`wrangler login` を
やり直すと通るのは、入り直しでスコープが取り直されるから。

### 方法1（おすすめ）：API トークンにする

`wrangler login`（OAuth）のトークンは期限があり、import に要るスコープが
入らないことがある。**アカウントの API トークン**なら期限が来ない。

1. ダッシュボード → マイプロフィール → API トークン → **アカウントのトークン**として作る
2. 権限：**アカウント → D1 → 編集**（Workers を同じトークンで出すなら
   「Workers スクリプト → 編集」も足す）
3. 使うときに環境変数で渡す（PowerShell。この窓の中だけ有効）

```powershell
$env:CLOUDFLARE_API_TOKEN = "（作ったトークン）"
$env:CLOUDFLARE_ACCOUNT_ID = "（アカウントID）"
npx wrangler d1 execute pj-sync --remote --file=./migrate-0031-jan-dup-fees.sql
```

**トークンの値はこのリポジトリにも会話にも書かない。**
`CLOUDFLARE_API_TOKEN` があると wrangler は `wrangler login` の分より
こちらを先に使うので、ログインし直さなくてよくなる。

### 方法2：`--file` を使わず1文ずつ流す

`--command`（query の API）だけで流す道具を置いた（7.87）。
**import の API をまったく使わない**ので、上の認証の問題に当たらない。

**先に1回だけ**（これをやると確実に動く。Windows は特に）

```powershell
cd C:\dev\pj-price\proxy-sync
npm i -D wrangler
```

**Windows の落とし穴**：Node は `.cmd` / `.bat` を shell なしで起動できない
（CVE-2024-27980 の対策。Node 18.20.2／20.12.2／21.7.3 以降）。
`npx.cmd` を直に起動すると **EINVAL** になり、終了コードも出力も `null` に
なるので「理由が何も出ない」状態になる。`npm i -D wrangler` で入れておくと、
この道具は **wrangler の中身（JS）を node で直に動かす**ので `.cmd` を通らない。

```powershell
node d1-exec.mjs migrate-0031-jan-dup-fees.sql --dry-run   # 流す文を見るだけ
node d1-exec.mjs migrate-0031-jan-dup-fees.sql             # 本番に流す
node d1-exec.mjs migrate-0031-jan-dup-fees.sql --local     # 手元のDBに流す
node d1-exec.mjs migrate-0031-jan-dup-fees.sql --debug     # 起動する中身も出す
```

最初の行に、どちらの方法で動かすかが出る。

```
wrangler: C:\dev\pj-price\proxy-sync\node_modules\wrangler\bin\wrangler.js（node で直に動かす）
```

* SQL を1文ずつに分けて `--command` で流す（文字列の中の `;` や `--` では切らない）
* 各文は1行に詰める（Windows の `npx.cmd` に渡すときの引用符の事故を避ける）
* **`ALTER TABLE … ADD COLUMN` は2回流せない**ので、
  「すでに同じ列がある」で落ちた文は **済み** として飛ばす。
  そのため**途中で失敗しても、そのまま流し直せる**
* 失敗した文はその場で止めて、**終了コード・起動の例外（EINVAL／ENOENT）・
  起動した中身・stdout・stderr をぜんぶ**出す
* `node_modules` に wrangler が無いときは `npx` 経由（shell）に落ちる。
  そのときは引数を自分で囲む（`shell:true` では Node が囲んでくれない）。
  ただし **Windows の cmd は `"` で囲んでも `%…%` を展開する**ので、
  `%` を含む文（`migrate-0022` と `backfill-0023`）は断って
  `npm i -D wrangler` を案内する

分け方のテストは `tests/d1exec.mjs`（実物のマイグレーション31本ぜんぶを確かめる）。

```
```

### 作業者用のキー（STAFF_KEY・7.40）

知人と pj_price を共有するために、キーを2本にしてある。

| キー | 登録 | できること |
| --- | --- | --- |
| `PJ_ACCESS_KEY`（管理者） | これまでどおり | すべて |
| `STAFF_KEY`（作業者） | `npx wrangler secret put STAFF_KEY` | 下の表のとおり |

```powershell
npx wrangler secret put STAFF_KEY     # 作業者に渡すキー（管理者のキーとは別の値）
npx wrangler deploy                   # 登録したらデプロイ
```

作業者に渡すのは **STAFF_KEY だけ**。pj_price の⚙設定「接続設定」で、
英題生成のキー・pj-sync のキー・アップロードトークンの3つに同じ値を入れてもらう
（3つの Worker が同じ STAFF_KEY を受け取る）。

| 操作 | 管理者 | 作業者 |
| --- | --- | --- |
| 英題の生成（pj-title） | ○ | ○ |
| 写真のアップロード・一覧・削除（pj-img） | ○ | ○ |
| 状況の取り込み（`GET /status` `/runs` `/settings` `/orders/summary`） | ○ | ○ |
| 名簿の送信（`POST /listings`。実重量・仕入値・相場・手元在庫の印） | ○ | ○ |
| 最安値・数量・カタログの照会（`POST /lowest` `/cart-qty` `/catalog`） | ○ | ○ |
| 設定の送信（`POST /settings`。自動値下げ・自動反映の設定） | ○ | **403** |
| 手動実行（`POST /sync`。「まとめて実行」もこれ） | ○ | **403** |
| 見直しの目標・自動値下げの設定（`/listings` の `rv_*` `md_*`） | ○ | **403** |
| どちらのキーか（`GET /whoami`） | ○ | ○ |


### 方法3：未適用のぶんだけまとめて流す（`d1-migrate.mjs`・7.116）

どのファイルをもう流したかを **D1 自身に覚えさせて**おき、
**未適用のぶんだけ**を番号順に流す道具。GitHub Actions（スマホ）からも
これを呼ぶので、**PC で流したぶんと二重にならない**。

```powershell
cd C:\dev\pj-price\proxy-sync
node d1-migrate.mjs --dry-run      # 流すものの一覧だけ（何も変えない）
node d1-migrate.mjs                # 未適用だけを番号順に流す
```

覚えておく場所は D1 の **`_migrations`** 表（`migrate-0045-migrations.sql`）。

### 控えは「流したつもり」。作りを正とする（7.123）

`_migrations` に「済み」と書いてあっても、**本当に流れたとは限りません**。
2026-11-09 に、列だけを足すファイル（`ALTER TABLE … ADD COLUMN` だけ）が
ぜんぶ「済み」と誤判定され、記録だけされて流れていないことが分かりました
（原因は SQLite の二重引用符の仕様。くわしくは §7.123）。

そこで既定で**控えのファイルも作りを確かめ、足りなければ未適用に戻す**ようにしました。

| 入力 | 何をするか |
| --- | --- |
| 控えで「済み」のファイルも作りを確かめる（`verify`・**既定オン**） | 足りないファイルを「未適用」に戻して流す。Discord に「↩ 控えでは済みだが作りが足りない n本」と出す |
| このファイルを流し直す（`rerun`） | 名前（`migrate-0048-mw-auto.sql`）／番号（`0048` でも `48` でも）／名前の一部（`mw-auto`）で名指し。判定を飛ばして流す |

- `verify` は 48本ぶんの確かめで 1分ほどかかります（急ぎのときだけオフに）
- **UPDATE が入るファイルは、控えにあれば触りません**（二重に流さない）
- 流し直しても、すでに当たっている文は `duplicate column name` で
  「済み」として読み飛ばされます（何度流しても害がない）
- PC からは `node d1-migrate.mjs --no-verify` / `--rerun 0048`

| 列 | 中身 |
| --- | --- |
| `file` | マイグレーションのファイル名（主キー。二重に入らない） |
| `at` | 流した日時（UTC の ISO） |
| `src` | 流した場所。`pc`（手元の PowerShell）／`actions`（GitHub Actions） |

* まだ控えに無いファイルは、1本ずつ**いまの D1 に当たっているか**を確かめる。
  確かめ方は**空振りの SELECT**（7.117）。
  `SELECT 1 FROM "t" LIMIT 0`（表があるか）と
  `SELECT "c1","c2" FROM "t" LIMIT 0`（列があるか）だけを使う。
  **`sqlite_master` と `pragma_table_info` は Cloudflare の API に断られる**ので
  使わない（2026-11-08 にこれで45本ぜんぶ「流す」になった）

  | 判定 | 動き |
  | --- | --- |
  | **済み**（足す表・列がぜんぶある） | 記録だけして流さない |
  | **未適用**（足りないものがある） | 流す（足りないものを名前で出す） |
  | **要確認**（`UPDATE` などが入っている） | **流さずに止める** |
  | **判定できない**（D1 に聞けなかった） | **1本も流さずに止める** |

* **何度流しても同じ初期データは止めない**（8.65）。
  `INSERT INTO … ON CONFLICT … DO NOTHING` と `INSERT OR IGNORE INTO …` は、
  同じ行が既にあれば何もしないので、2回流しても結果が変わらない。
  表を作るファイルに初期データを入れても、ふだんどおり流れる
  （2026-11-18 の実行 `runs/44328966535` で、`migrate-0066` の初期データ3件が
  「データを動かす文が3つ」として止まり、Actions が落ちた）。
  `ON CONFLICT … DO UPDATE`（書き換える）・ただの `INSERT`（二重に入る）・
  `UPDATE`・`DELETE` は今までどおり**止めます**
* `UPDATE` などが入るファイル（`backfill-0023` / `migrate-0030` / `migrate-0033`）は
  作りから判定できないので、**既定では止める**。
  中身を見て流してよければ `--allow-data` を付ける
```powershell
node d1-migrate.mjs --baseline 0039      # 0039 までは済みとして記録だけ
node d1-migrate.mjs --allow-data         # UPDATE が入るファイルも流す
```
* **`--baseline <番号>`**：すでに PC から流してある番号を入れると、
  そこまでは D1 に聞かずに「済み」として記録だけする。
  `0039` / `39` / `migrate-0039-fba-split.sql` のどの形でもよい
* **途中で失敗したらそこで止める**。そのファイルは控えに入れないので、
  直してからもう一度流せる（通ったぶんは飛ばす）
* `node d1-exec.mjs <file.sql>` で1本だけ流したときも**同じ控えに記録**される
  （`--src pc` が既定。`--no-mark` で控えない）

テストは `tests/ghactions.mjs`。

### 1-6. デプロイ

```powershell
cd proxy-sync
npx wrangler deploy
```

`[triggers] crons` に書いた2本（`*/15 * * * *` と `7 * * * *`）が自動で登録される。
登録の確認は Cloudflare ダッシュボード → Workers → pj-sync → Settings → Triggers。

### 1-7. スマホから D1 とデプロイを押す（GitHub Actions・7.116）

出先で PowerShell が使えないときのために、
**D1 のマイグレーション**と **pj-sync のデプロイ**を
GitHub の画面（スマホの GitHub アプリでも可）から押せるようにしてある。

ワークフロー：`.github/workflows/deploy-pj-sync.yml`（対象は **pj-sync だけ**）

> 画面（`index.html` / `sw.js` / `manual.html`）は **GitHub Pages** なので、
> main に push した時点で自動で出る。このワークフローは要らない。

#### ① Cloudflare で GitHub 専用の API トークンを作る

ダッシュボード → 右上のアイコン → **My Profile** → **API Tokens** →
**Create Token** → いちばん下の **Create Custom Token**。

| 欄 | 入れるもの |
| --- | --- |
| Token name | `github-actions-pj-sync` |
| Permissions（1） | **Account** → **Workers Scripts** → **Edit** |
| Permissions（2） | **Account** → **D1** → **Edit** |
| Account Resources | **Include** → **自分のアカウントだけ** |
| Zone Resources | 触らない（独自ドメインを使っていないので要らない） |
| TTL（期限） | **1年**（例：今日から1年後の日付） |
| IP Address Filtering | 空（GitHub の実行機の IP は決まっていないため） |

* **この2つだけで足ります。** KV・R2・Secrets の権限は要りません。
  `wrangler deploy` は `wrangler.toml` に書いた KV・D1・R2 の**結び付け**を
  更新しますが、それは Workers Scripts の権限の中で行われます。
  Secret の値（`wrangler secret put`）はこのトークンでは変えられないので、
  **秘密は今までどおり PC から入れる**ことになります（そのほうが安全）。
* 作ったあとに出る**トークンの文字列は一度しか見られない**ので、
  その場で次の②に進んでください。
* **止めたいとき**：Cloudflare のダッシュボードの同じ **API Tokens** の一覧で、
  そのトークンの右の「…」→ **Delete**。それだけで GitHub からは何もできなくなります
  （リポジトリ側は触らなくてよい）。

**アカウント ID** は、ダッシュボードの Workers & Pages のページの右側
（または URL の `dash.cloudflare.com/<ここ>/`）にある32桁の文字列です。

#### ② GitHub の Secrets に登録する

リポジトリ → **Settings** → **Secrets and variables** → **Actions** →
**New repository secret** を3回。

| Name | Secret |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | ①で作ったトークン |
| `CLOUDFLARE_ACCOUNT_ID` | アカウント ID（32桁） |
| `DISCORD_WEBHOOK_URL` | 社内の通知用の webhook（pj-sync に入れているものと同じで可） |

登録したあとは**値を見ることはできません**（上書きだけ）。
実行の記録（ログ）にも出ません（GitHub が自動で `***` に隠します）。

#### ③ スマホの GitHub アプリから実行する

1. GitHub アプリでこのリポジトリを開く
2. 下の **Actions** タブ（または「…」→ Actions）
3. 左の一覧から **deploy-pj-sync** を選ぶ
4. **Run workflow** を押す（ブランチは `main`）
5. 入力を選ぶ

| 入力 | 既定 | 意味 |
| --- | --- | --- |
| 確かめだけ（`dry_run`） | **オン** | 流すものの一覧を出すだけ。**何も変えない・デプロイもしない** |
| D1 の未適用のマイグレーションを流す（`run_migrations`） | オン | 未適用のぶんだけ流す |
| pj-sync をデプロイする（`deploy`） | オン | `wrangler deploy` |
| この番号までは済みとして記録だけ（`baseline_to`） | 空 | 例 `0039`。すでに PC から流してある番号を入れる。空なら1本ずつ D1 に確かめる |
| UPDATE が入るファイルも流す（`allow_data`） | **オフ** | `UPDATE` などデータを動かすファイルは、既定では**流さずに止める**。中身を見たあとだけオンにする |

**はじめて使うとき**は、`baseline_to` に
**すでに PC から流してある番号**（例 `0039`）を入れてください。
空のままだと、`UPDATE` が入るファイル（`backfill-0023` / `migrate-0030` /
`migrate-0033`）のところで「要確認」として止まります
（流したかどうかを機械では決められないため）。

6. **まず既定（確かめだけ オン）で1回押す。** Discord と実行の記録に
   「流すもの」が出るので、それでよければ**`dry_run` を外して**もう一度押す
7. 結果は **Discord に1通**届く（成功／失敗・流したマイグレーション・
   デプロイした版・確かめだけかどうか・失敗したときは止まった手順）。
   くわしくは Actions の実行の記録を開く

* 同時に2本は走りません（`concurrency`）。走っている途中のものは止めません
* `main` 以外では動きません
* 途中で失敗したら**そこで止まり、デプロイには進みません**

ログに出さないため、エラーの文は
`token` / `secret` / `api key` / `authorization` / `bearer` を含む行を落として
300文字で切ってから Discord に送ります。

## 2. リフレッシュトークンを取り直したときの入れ替え手順（3か所）

SP-API のロールを追加すると既存のリフレッシュトークンは使えなくなる。
**3か所すべてを入れ替えるまで、どれかが 401 で止まる。**

| 場所 | 入れ替え方 |
|---|---|
| pj-title（Worker） | `cd proxy-title; npx wrangler secret put SPAPI_REFRESH_TOKEN_FE` |
| pj-sync（Worker） | `cd proxy-sync;  npx wrangler secret put SPAPI_REFRESH_TOKEN_FE` |
| keepa-hunter（`.env`） | `.env` の SP-API リフレッシュトークンの行を書き替えて再起動 |

手順：

1. Seller Central で再認可し、新しいリフレッシュトークンを**手元にだけ**控える
2. pj-title に入れる → `POST /titles` を1件叩いて 200 が返ることを確認
   （pj_price の出品CSVタブで行の「再生成」を1件押せばよい）
3. pj-sync に入れる → `POST /sync {"kind":"orders"}` を叩いて `errors: 0` を確認
4. keepa-hunter の `.env` を書き替える。**変数名は既存の行に合わせる**（このリポジトリに
   keepa-hunter は無いので名前は確認して使う）。書き替えたらプロセスを再起動し、
   1回分の取得が通ることをログで確認する
5. 3つとも通ったら、控えた値を手元から消す（KeePass等に保管する場合はそこだけに残す）

古いトークンは再認可の時点で無効になる。**2〜4の間だけ失敗が出るのは正常**。
Workers 側は KV にアクセストークンを最大1時間キャッシュするので、
入れ替え直後は古いトークンで動き続けることがある（待つか、KVの `lwa:fe` を消す）。

```powershell
# アクセストークンのキャッシュを消したいとき
npx wrangler kv key delete --binding SYNC_CACHE "lwa:fe" --remote
```

## 3. エンドポイント

すべて `X-PJ-Key` が必要。CORS は `https://gamegamesan-dot.github.io` のみ。

| メソッド | パス | 用途 |
|---|---|---|
| POST | `/cart-qty` | `{item_ids:[...]}`。eBayの出品（ActiveList）をその場で読み直し、そのItemIDの**いまの数量**と売値を返す。File Exchange の Revise の数量は上書きなので、「+1するCSV」を書き出す直前に必ず通す。読めなかった・出品が見つからないときは `ok:false` を返す（pj_price は書き出しを止める） |
| POST | `/listings` | `hand_qty` も受ける（カートリッジのみの手元在庫数）。`cond` に `cart` を直接指定できる |
| POST | `/lowest` | `{items:[{asin,cond}]}`。選んだASINの最安値をその場で取り寄せる（出品CSVタブの「無在庫（新品）」用）。日次の pricing と同じ `amazonLowest` を使い、結果は `items` にも残す |
| POST | `/catalog` | `{gtins:[...]}`（最大20件）。JANでeBayカタログを引き、候補の `epid` / `title` / `image` / `gtins` / `jp`（日本のJANか）を返す。カタログのスコープが無いときは Browse API に切り替えて `epid` だけ拾い、`fallback_note` でそれを知らせる |
| GET | `/catalog/check` | カタログのスコープが今のトークンで足りるかを確かめる。足りないときは eBay が返した理由と、申請・再認可が必要な旨を返す |
| GET | `/status` | 各行に `ebay_start`（出品開始日時）と `ebay_sold`（直近180日のeBay販売点数）も付く。一覧。`scope=ebay`（既定）/`out`/`unknown`/`all`、`warn=1`、`state=listed_no_fba\|fba_not_listed\|past\|ok\|restock\|restocking`、`all=1`（在庫0の過去SKUも出す）、`sold=24`、`limit=500` |
| GET | `/orders/summary?days=7` | 注文の内訳（注文日が期間内か・状態ごと・販売経路ごと・区分ごと） |
| GET | `/runs?limit=20` | 実行ログ（`sync_runs`） |
| POST | `/listings` | pj_price から名簿を登録（SKU・CustomLabel・ItemID・モード・一点物・FBA連動） |
| POST | `/sync` | 手動実行（`kind=test-notify` は通知テスト）。`{"kind":"orders"\|"inventory"\|"rollcall"\|"sweep"\|"pricing"\|"notify","days":7,"max":25}` |
| POST | `/sync` | 自動値下げ `{"kind":"markdown"}`（設定が `plan` のときは予定だけ） |
| GET | `/ebay/item?id=<ItemID>` | **管理者キーのみ**。GetItem の `PictureDetails`（メインとそれ以降）を読む（7.41・読み取りだけ） |
| POST | `/eps/test` | **管理者キーのみ**。`{"url":"https://…/i/YYYYMMDD/<uuid>.jpg"}` の写真を Media API で eBay に預けてみる（7.41・試し打ち） |
| POST | `/sync` | 売値の見直しの自動反映 `{"kind":"review"}`。`{"kind":"review","approve":true}` は販売連携タブの「まとめて実行」＝確認モードでも実行する |

`kind=orders` の `max` は、その回で明細（`getOrderItems`）を取る注文の数（既定25・最大120）。

手動実行の例：

```powershell
$H = @{ 'X-PJ-Key' = '<PJ_ACCESS_KEY>'; 'content-type' = 'application/json' }
$U = 'https://pj-sync.<サブドメイン>.workers.dev'

# 受け入れテスト：過去7日分の注文を読む（明細は1回25件まで。残りは次回以降）
Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"orders","days":7}'

# 明細の残りを続けて取る（note の「残りN件」が0になるまで繰り返す）
Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"orders","max":60}'

# 在庫（差分）＋eBay出品中リスト
Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"inventory"}'

# 名簿の名指し確認＋最安値＋未対応付けの件数
Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"rollcall"}'

# 全件スイープ（初回の名簿づくり。sweep_done が true になるまで繰り返す）
do {
  $r = Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"sweep"}'
  "{0}件 / pages {1} / done {2} / {3}" -f $r.sweep_rows, $r.pages, $r.sweep_done, $r.note
} while (-not $r.sweep_done)

# 注文の内訳（Seller Central の件数と突き合わせる）
Invoke-RestMethod -Uri "$U/orders/summary?days=7" -Headers $H | ConvertTo-Json -Depth 3

# 通知テスト（同じ tag の2回目は届かない）
Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"test-notify"}'
Invoke-RestMethod -Method Post -Uri "$U/sync" -Headers $H -Body '{"kind":"test-notify","tag":"2"}'

# 一覧と実行ログ
Invoke-RestMethod -Uri "$U/status?warn=1" -Headers $H | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri "$U/runs?limit=10" -Headers $H | Format-Table
```

## 4. 定期実行の中身

| いつ | 何をするか |
|---|---|
| 15分ごと | Amazon（AFN）と eBay の注文を差分で取り込む → `EBAY_SOLD` / `EBAY_SOLD_UNMATCHED` / `OVERSELL_RISK` を即時通知 |
| 毎時07分 | FBA在庫を `startDateTime` で差分取り込み＋eBayの出品中リスト → 食い違いを検出し、まとめて通知 |
| 毎時07分（上と同じ回） | **MW の在庫CSVを取りに行く**（7.120・【P】）。まず HEAD で「変わったか」だけを見て、変わっていなければ本体を取らない。**既定はオフ**で、⚙の「自動で取り込む」をオンにしてから動く |
| 毎時のうち UTC18時台（JST3時台） | 名簿のSKUを `sellerSkus`（50件/回）で名指し確認＋Amazon最安値＋未対応付けの件数 |
| 手動のみ | 全件スイープ（`nextToken` をD1に保存して数ページずつ進める） |

### eBayの出品中リスト（OutputSelector）

`GetMyeBaySelling` に **`OutputSelector` は既定で付けていない**（`EBAY_SELECTORS = []`）。
2026-09-30 の受け入れテストで
`ActiveList.ItemArray.Item.ItemID` / `.SKU` / `.Title` / `.QuantityAvailable` /
`.SellingStatus.CurrentPrice` / `ActiveList.PaginationResult` / `Ack` / `Errors` の
組み合わせが「One or more of the output selectors is incorrect.」で Failure になり、
出品が1件も取れなかったため。

- 応答は大きくなるので1ページ100件にしている（`EBAY_PAGE`）
- 通る指定が分かったら `EBAY_SELECTORS` に入れれば絞れる。指定して失敗した回は
  **一度だけ指定なしで取り直す**ので、間違った指定で出品が消えることはない
- 数量は `QuantityAvailable` が返らないことがあるので、無ければ
  **出品数量 − 売れた数量**で出す（0固定になるのを防ぐ）
- pj_price を通さず出した出品は CustomLabel が空か別形式で、ASIN＋新品/中古の
  キーが作れない。**一覧にも通知にも出さず、件数だけ**を `note` と
  `/status` の `counts.ebay_unparsed` に出す

### 呼び出し間隔と注文明細の待ち行列

Amazonの上限はAPIごとに違うので、`SP_GAP` で別々に待つ。

| API | 上限（ドキュメント） | あける間隔 |
|---|---|---|
| `getOrders` | 0.0167回/秒（バースト20） | 1.0秒 |
| `getOrderItems` | **0.5回/秒** | **2.1秒** |
| `getInventorySummaries` | 2回/秒（バースト2） | 0.6秒 |
| `getItemOffersBatch` | 0.1回/秒 | 10.5秒（1回の実行で6回＝120件まで） |

`getOrderItems` が遅いので、注文一覧で見つけた注文は `order_queue` に積み、
**1回の実行では既定25件（`max` で最大120件）まで**明細を取る。

- 取り終えた注文は `done_at` が入り、**二度と明細を取り直さない**（状態の変化は
  注文一覧の値で `orders.status` だけ更新する）
- 失敗した注文は `done_at` が空のまま残り、`tries` が増えて**次回の実行でやり直す**
- eBayの取り込みは明細より**先**に行うので、明細が長引いても取り残されない
- 残り件数は `note` と `/sync` の戻り（`items_pending`）に出る

### nextToken の扱い

**続きを読むときも1ページ目と同じ絞り込み（`startDateTime` など）を必ず付ける。**
付けないと 400 `Invalid nextToken for the request, add startDateTime and try again`
になり、2ページ目以降が読めない（2026-09-30 の受け入れテストで判明）。

- 全件スイープは `nextToken` とその**起点の `startDateTime` を対でD1に保存**する
  （`sweep.token` / `sweep.since`）
- 保存していたトークンが古くて無効なときは、**破棄して1ページ目から読み直す**（1回だけ）

**`startDateTime` は入庫中の数量変化を検出しない**（Amazonの仕様）。そのぶんを日次の
名指し確認で補っている。名簿は pj_price から `POST /listings` で送ったSKU（`active=1`）で、
在庫0になったSKUは `active=0` になり照会対象から外れる。

## 4.4 名簿（roster）の育て方

`skus` 表が名簿で、`/status` の `counts.roster` はそのうち
**在庫があって（`active=1`）eBay対象（`scope='ebay'`）のSKU数**。
名簿に入るきっかけは2つしかない。

1. **FBA在庫の取り込みで見えたSKU**（差分・名指し・全件スイープ）
2. **`POST /listings`**（pj_price から送る）

差分（`startDateTime`）は**動きのあったSKUしか返さない**ので、
導入直後は名簿がごく小さくなる。日次の名指し確認（`rollcall`）は名簿のSKUしか
照会しないため、**名簿が小さいままだと在庫が埋まらない**（にわとりと卵）。

→ **導入時に一度だけ全件スイープを回して名簿を作る。**
スイープは `nextToken` をD1に保存して数ページずつ進むので、
`sweep_done` が `true` になるまで同じコマンドを繰り返す（上のPowerShell）。
以後は差分と日次の名指し確認だけで追いつく。

pj_price の「販売連携」タブができたら `POST /listings` で
「出品したSKU」を送るようになり、名簿は**出品側からも**埋まる。
それまではスイープと差分だけで運用できる。

## 4.45 行の状態と件数の数え方

`items` は **ASIN＋新品/中古で1行**。`state` は次の4つ。

| `state` | 意味 | 扱い |
|---|---|---|
| `listed_no_fba` | **eBayに出ているのにFBA在庫の記録が無い** | 警告「FBA在庫なし」。`UNMATCHED` 通知の対象（件数だけ） |
| `ok` | 両方ある | 予約済みのみ／売り越し／納品待ち／数量の食い違いを見る |
| `fba_not_listed` | **FBA在庫が1点以上あって**eBayに出していない | 通常の状態。警告にしない。件数だけ |
| `past` | FBAの記録はあるが在庫0で、eBayにも出していない（過去SKU） | 一覧の既定では出さない。件数だけ |

**在庫が1点以上** ＝ 販売可能・入庫中・予約済みのどれかが1以上。

`counts` の意味：

| キー | 数えているもの |
|---|---|
| `ebay` | eBay対象カテゴリ（`game`/`hobby`/`toy`）の行すべて。**在庫0の過去SKUも含む** |
| `ebay_in_stock` | そのうち在庫が1点以上ある行 ＝ **いまの持ち物に近い数** |
| `listed` | eBayに出ている行（数量0の終了分も含む） |
| `listed_no_fba` | eBayに出ているのにFBAの記録が無い行（要注意） |
| `fba_not_listed` | 在庫が1点以上あってeBay未出品の行（通常） |
| `past_zero` | FBAの記録はあるが在庫0・eBay未出品の行（過去SKU） |
| `on_hand` | 手元在庫ありの印が付いている行 |
| `out_of_scope` / `unknown` | `dvd` などeBay対象外 / SKUの形が違うもの |
| `roster` | 名簿（`skus` のうち在庫があってeBay対象のSKU数）。**個体単位なので items より多いことがある** |
| `ebay_unparsed` | CustomLabel が解析できないeBay出品の数（対象外） |

一覧は既定で **「eBayに出ている」か「在庫が1点以上ある」行だけ**を返す。
在庫0の過去SKU（何千件もある）を見たいときは `?all=1`。

## 4.46 手元在庫と予約済みのみ

| 状況 | 出るもの |
|---|---|
| FBA販売可能0・**予約済み1以上**・eBay出品中 | **最優先の警告**「予約済みのみ（Amazonで注文済み）」＋即時通知（`RESERVED_ONLY`） |
| FBA販売可能0・入庫中1以上・eBay出品中 | 「納品待ちで出品中」（`INBOUND_LISTED`） |
| FBA販売可能0・eBay出品中 | 「売り越しの恐れ」（`OVERSELL_RISK`・即時通知） |
| 上の2つで **`on_hand`（手元在庫あり）が立っている** | **警告も通知も出さない** |

仕入れた商品は **FBAに送る前にまずeBayに出す**（手元在庫）。納品までの7〜10日で
売れたものは手元から発送し、売れ残ったものだけFBAへ送る。この運用のため、
`POST /listings` に `on_hand: true` を付けて送った行は FBA 0 でも売り越し扱いにしない。
**`listed_no_fba`（FBA在庫なし）の警告と件数からも外す**（納品前が正常なので）。
`RESERVED_ONLY` は Amazon 側で在庫が消える話なので `on_hand` でも抑えない。

### 手元在庫の印が外れる条件

**FBAに在庫（販売可能・入庫中・予約済みのいずれか）が1点でも付いたら自動で外れる。**
納品プランを作って入庫中の数が出た時点で外れる。3か所で守っている。

1. 在庫の取り込み（差分・名指し・スイープ）のたびに、在庫が付いた行の印を外す
2. `POST /listings` で `on_hand: true` が来ても、在庫がある行には付けない
3. `POST /sync {"kind":"onhand-clean"}` … 在庫がある行の印をまとめて外す
   （誤って付いたものをその場で直したいとき。戻りは `cleared` と `on_hand_left`）

pj_price 側は **ASIN＋新品/中古**で突き合わせて印を決める（ItemIDやCustomLabelには
頼らない。FBAにあってeBay未出品の行は CustomLabel が無いため）。

### `POST /listings` のキーと、送らなかった項目

キーは3通りで決まる。上から順に見る。

1. `sku`（せどりすとSKU）
2. `custom_label`（`E-<ASIN>[-U]` またはせどりすとSKU）
3. **`asin` ＋ `cond`（`new`/`used`）を直接指定** … 出品リストに無い（以前に出した）
   商品の印を付け替えるために使う。`skus`（個体）は作らず `items` だけを更新する

**送らなかった項目は変えない。** `mode` / `one_off` / `fba_link` / `on_hand` は
リクエストに無ければ現在の値が残る。だから手元在庫の入/切だけを送る呼び出しで
モードや一点物の印が消えることはない。
`one_off` を送ると `one_off_known=1` も立つ（＝人が決めた）。
`one_off_known=0` の行は「一点物かどうか分からない」（出品リストに無い過去の出品）。

```json
{"items":[{"asin":"B09TPBVJ5F","cond":"used","on_hand":true}]}
```

## 4.47 Amazon最安値と再調達の候補

**新品の出品には新品の最安値、中古の出品には中古の最安値**を使う。
`getItemOffersBatch` の要求に `ItemCondition` を付け、**結果の振り分けは
返ってきた要求（`res.request`）を正とする**。応答に条件が入っていないときに
新品扱いで書くと中古の値段を新品の行に入れてしまうので、
**振り分けられない結果は捨てる**（`note` に件数を残す）。

最安値は **本体＋送料**。あわせて次を持つ。

| 列 | 中身 |
|---|---|
| `amazon_lowest` | 最安値（本体＋送料・円） |
| `amazon_lowest_n` | **最安値と同じ値段の出品者数**（1ならその人が売り切れると相場が変わる） |
| `amazon_offers` | 見えている出品件数（`Summary.TotalOfferCount` と取得分の大きいほう） |
| `amazon_offers_json` | 安い順に最大10件の `[{p:値段, c:状態}]`。`p` は本体＋送料、`c` は出品の状態（**返ってきた値をそのまま**入れる） |

**状態の値は実データでは小文字**（2026-10-01に実データで確認。例 `"acceptable"`、
`"very_good"`）。Worker は**変換せずそのまま**保存し、日本語への読み替えは
pj_price 側で**大文字小文字・区切り文字を無視**して行う（`acceptable` / `Acceptable` /
`VERY_GOOD` / `verygood` はすべて同じものとして扱う）。

**状態のキー名は綴りを決め打ちにしない。** `SubCondition` / `subCondition` /
`sub_condition` / `Condition` のどれでも拾い、キー名が想定外でも**値が状態の語**
（`acceptable` など）なら拾う。`ConditionNotes`（自由記述）は拾わない。
1件も取れなかった商品があると `note` に件数を出す。

**許容差額の中に何人いるか、「可」を基準から除くか、「可」だけかどうかの判定は
pj_price 側で行う。**
しきい値が設定で変わるものを Worker に焼き付けない（Workerは事実だけ持つ）。
`/status` の各行には `prefix`（せどりすとSKUの接頭辞。`skus` から引く）も付くので、
pj_price はカテゴリ別の既定重量を選べる。

`/status` の各行に `restock`（0/1）が付く。**再調達の候補**は
「eBayに出ている（`ebay_qty>=1`）・FBAの販売可能が0・一点物でない」行。
`?state=restock` で絞り込め、`counts.restock` に件数が出る。
一点物かどうかが分からない行（`one_off_known=0`）も候補に入れる。

## 4.48 再調達中（mode='restock'）の見張り

pj_price が**再調達CSVを書き出した行**は、`POST /listings` の
`restocking:true` で「再調達中」になる（ASIN＋新品/中古のキーで送る）。

> **`mode` とは別物。** `mode`（`'hold'`/`'restock'`/`'end'`）は出品リストで決める
> 「FBA在庫が0になったときの動作」という**方針**で、ずっと前から入っている。
> `restocking` は「いま、FBA在庫なしのまま最安値基準で出し続けている」という**状態**。
> 混ぜると、方針が `restock` の行すべてが再調達中になってしまう。

あわせて次を受け取る。

| 項目 | 中身 |
|---|---|
| `restock_price` | 出し直したときにeBayに入れた売値（USD） |
| `restock_max_cost` | **その売値で損益分岐に収まる仕入値の上限（円）**。pj_price が計算式を逆算して出す |
| `restock_skip_acc` | その上限を「可」を除いた最安値で出したか（0/1） |

`restocking:false` を送ると、この3つと `restock_at` は**まとめて消える**
（pj_price の「再調達中 解除」ボタン）。`restocking` を送らずに数字だけ送れば、
その項目だけを書き替える。

**再調達中の行は、FBAに在庫が無いまま出しているのが正常。**
`warnings` に「売り越しの恐れ」「納品待ちで出品中」「予約済みのみ」を出さず、
`OVERSELL_RISK` / `RESERVED_ONLY` / `INBOUND_LISTED` も作らない。
「数量の食い違い」（FBA在庫＜eBay数量）は在庫が残っている話なので従来どおり出す。
`restock`（候補）からも外れ、行の `restocking=1` と `counts.restocking` が立つ
（`?state=restocking` で絞り込める）。代わりに次の2つだけを見る。

| `restock_trouble` | 条件 | `warnings` | 通知 |
|---|---|---|---|
| `loss` | 最安値（`restock_skip_acc=1` なら「可」を除く）が `restock_max_cost` を超えた | 再調達で赤字 | `RESTOCK_LOSS` |
| `no_offer` | Amazonの出品が無くなった（`amazon_offers=0`／最安値なし） | 再調達の仕入先なし | `RESTOCK_LOSS` |

最安値を**一度も取っていない行**（`amazon_lowest_at IS NULL`）では判定しない。

見張りは `restockWatch()` が毎回（毎時・日次）**再調達中の行を全部**読む。
名簿（`skus`）に無い過去の出品も再調達中になり得るため、その回に触ったキーだけでは足りない。
D1を1回読むだけで、外への呼び出しは増えない。
値付け（`syncPricing`）は**再調達中の行を先に**見る（`ORDER BY restocking DESC`。
最安値が古いままだと赤字に気づけない）。

`RESTOCK_LOSS` は即時通知（`EV_IMMEDIATE`）。同じ日・同じ理由は1回だけ。

## 4.5 販売経路（売上と返送の区別）

Amazonの注文一覧には、実際の売上以外も入る。`SalesChannel` で分ける。

| `kind` | 条件 | 扱い |
|---|---|---|
| `sale` | `SalesChannel` が `Amazon.co.jp` | 売上。`FBA_SOLD` の対象（ただし `Canceled` / `Unfulfillable` は除く） |
| `removal` | `SalesChannel` が `Non-Amazon` で、出品者注文IDが `PJ-` で始まらない | **Amazonが作る返送**（長期保管在庫の自動返送、販売不可在庫の返送）。売上として扱わず `FBA_REMOVAL` イベントにする |
| `mcf` | `SalesChannel` が `Non-Amazon` で、出品者注文IDが **`PJ-`** で始まる | **自分のMCF注文**。フェイズAでは作らないので通常は0件。フェイズCで自分が作るときは出品者注文IDを `PJ-` で始める |

**フェイズCでMCF注文を作るときは、出品者注文ID（`SellerOrderId`）を必ず `PJ-` で
始めること。** これが自分の取り寄せとAmazonの返送を区別する唯一の手がかり。

## 4.6 eBayの注文はすべて通知する

eBayに出しているのは、FBAの商品（CustomLabel が `E-<ASIN>[-U]`）だけではない。
**SKUを設定していない出品**（Amazonに無いセット品など）や、
**古い形のSKU**（`260918-2023-7000` のような、せどりすと形式でないもの）もある。
対応付けできない明細は通知の対象外だったため、売れても気づけなかった。
**いまは、対応付けできるかどうかに関係なく、eBayの明細はすべて通知する。**

| | 対応付けできた明細 | 対応付けできない明細（SKUなし・解析不可） |
|---|---|---|
| イベント | `EBAY_SOLD` | `EBAY_SOLD_UNMATCHED` |
| 通知の中身 | 商品名・FBA販売可能数（MCFの取り寄せが必要） | **商品名・数量・金額・SKU（あれば）・注文ID**（手元から発送） |
| `items` への登録 | する（ASIN＋新品/中古） | しない（商品を特定できない） |
| 重複防止 | `EBAY_SOLD|<注文ID>|<明細ID>` | `EBAY_SOLD_UNMATCHED|<注文ID>|<明細ID>` |

どちらも**即時通知**（`EV_IMMEDIATE`）。`dedup_key` が注文ID＋明細IDなので、
差分取得（`lastmodifieddate`）で同じ注文が何度返ってきても**通知は1回だけ**。

商品名は eBay の明細の `lineItems[].title`（出品のタイトル）で、購入者の情報ではない。
`events.detail` にだけ持ち、`orders` 表に列は足していない（**D1の変更なし**）。
`run.note` に「対応付けなし n件」を出す。

## 4.7 MW の在庫CSVの自動取り込み（7.120・【P】）

在庫CSVを人が落とさなくても済むように、pj-sync が取りに行く。
**ログインでの自動取得は作らない。** 会員サイトのページは見に行かず、
ID・パスワードも持たない。取りに行くのは**ログイン不要の決まったアドレス1本だけ**で、
ALLOWED にもその1本（HEAD と GET）しか入れていない。

### 使いはじめ（デプロイと `migrate-0046-mw-csv.sql` のあと）

1. ⚙の「在庫CSVの自動取り込み」→「取得先（在庫CSVのアドレス）」に
   在庫CSVのアドレスを入れる（**コードには書かない**）
2. 「いますぐ確かめる」で1回だけ取ってみる。結果と「最近の取得」を確かめる
3. うまくいったら「自動で取り込む」を**オン**にする

既定はオフなので、3 をするまで pj-sync は MW にまったく当たらない。

### MW への当たり

- 毎時07分に **HEAD** を1回（ETag／Last-Modified／大きさだけ。本体は落とさない）
- 変わっていなければ**本体を取らない**
- 本体を取るのは多くても**3時間に1回**（⚙で変更可）
- `User-Agent: pj-sync（有限会社オーシャン貿易・在庫確認）`。
  **メールアドレスは入れない**

### 止めたいとき

- ⚙の**「すぐ止める」**をオンにする（次の回から取りに行かない。設定は消えない）
- または「自動で取り込む」をオフに戻す
- **3回続けて失敗すると pj-sync が自分で止める**（Discord に1通）。
  直したら⚙の「もう一度動かす」で戻す

### Shift_JIS

workerd でも `new TextDecoder('shift_jis')` が使える
（`shift_jis` / `shift-jis` / `sjis` / `windows-31j` / `ms932`。
**`cp932` は使えない**）。読み方は `shared/mwcsv.js` の1か所だけで、
画面（index.html）と同じものを読む。

### 上限（実測）

12,062行・2.1MB で、D1 への往復は**ふだんの回 約313回／初回 約673回**
（上限は1回の実行で1,000問い合わせ）。かかった時間は 0.6〜1.4秒。
40,000行を超える CSV は取り込まずに知らせる。

## 5. CPU時間の見かた

Workers では計算中に時計が進まないため、**CPU時間は Worker の中から測れない**。
`wrangler.toml` で `[observability] enabled = true` にしてあるので、次で見る。

```powershell
npx wrangler tail --format pretty     # 実行中のログとCPU時間
```

Cloudflare ダッシュボード → Workers → pj-sync → Logs / Metrics でも見られる。
`sync_runs` に残しているのは**自分で数えられるもの**（外部リクエスト回数・ページ数・
件数・エラー数・経過時間）だけ。

## 6. 個人情報について

- Amazon：PIIロールを申請していないので、購入者の氏名・住所はそもそも返ってこない
- eBay：`getOrders` の応答には氏名・住所が含まれるが、`ebayOrders()` が取り出すのは
  注文ID・SKU・**商品名（出品のタイトル）**・数量・金額・日時・状態だけ。
  生の応答は D1 にも Workers Logs にも出さない
- `orders` 表に氏名・住所・メールの列は無い（`schema.sql` を参照）
