<#
  8.243 eBay の再同意を1回で済ませる（proxy-sync/README.md 1-3c）。
  ・App ID・Cert ID・管理者キーは聞かれて入れる（Cert ID と管理者キーは画面に出さない・履歴に残さない）。
  ・同意の URL を組み立ててブラウザで開く → 戻った先の URL を丸ごと貼る → code を取り出してトークンに替える。
  ・新しい refresh_token は画面に出さない。いまの2つの権限（注文の取り込み・在庫の同期）が取れることを確かめてから、
    pj-sync の EBAY_GQL_REFRESH_TOKEN と EBAY_USER_REFRESH_TOKEN の両方に、その場で登録する。
  ・前後で pj-sync に聞いて、2つの鍵が使えているかを出す（出すのは ok／エラーの名前だけ）。

  使い方（PC の PowerShell）：
    cd C:\dev\pj-price
    git pull
    powershell -ExecutionPolicy Bypass -File tools\ebay-reconsent.ps1                # 10個の版
    powershell -ExecutionPolicy Bypass -File tools\ebay-reconsent.ps1 -NoAnalytics   # 9つの版（sell.analytics.readonly が無いとき）
#>
param(
  [switch]$NoAnalytics,
  [string]$SyncUrl = 'https://pj-sync.gamegamesan.workers.dev'
)
# Windows PowerShell 5.1 は、Stop だと wrangler（npx）が標準エラーに書いただけで止まるので Continue にする。
# eBay・pj-sync への問い合わせは、それぞれ -ErrorAction Stop を付けて try で受ける。
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RuName   = 'Ocean_Boueki-OceanBou-listin-qfhxlabns'
$Base     = 'https://api.ebay.com/oauth/api_scope/'
$TokenUrl = 'https://api.ebay.com/identity/v1/oauth2/token'
# shared/ebaygql.js の CONSENT と同じ並び（tests/ebaygql.mjs で同じかを確かめている）
$Scopes = @(
  'sell.fulfillment.readonly', 'sell.inventory', 'sell.listing', 'sell.listing.read', 'sell.fulfillment',
  'sell.finances', 'sell.order.read', 'sell.account.readonly', 'commerce.catalog.readonly', 'sell.analytics.readonly'
)
$Optional = @('sell.analytics.readonly')
if ($NoAnalytics) { $Scopes = @($Scopes | Where-Object { $Optional -notcontains $_ }) }
$Groups = [ordered]@{
  now          = @('sell.fulfillment.readonly', 'sell.inventory')
  listing      = @('sell.listing')
  listing_read = @('sell.listing.read')
  fulfillment  = @('sell.fulfillment')
  finances     = @('sell.finances')
  order        = @('sell.order.read')
  account      = @('sell.account.readonly')
  catalog      = @('commerce.catalog.readonly')
}
if (-not $NoAnalytics) { $Groups['analytics'] = @('sell.analytics.readonly') }

function Plain([Security.SecureString]$s) {
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
# eBay の返事からエラーの名前だけを取る（本文・値は出さない）
function ErrName($e) {
  $m = ''
  try { $m = [string](($e.ErrorDetails.Message | ConvertFrom-Json).error) } catch { }
  if (-not $m) { try { $m = 'HTTP ' + [int]$e.Exception.Response.StatusCode } catch { $m = 'error' } }
  return ($m -replace '[^A-Za-z0-9_ ]', '')
}
function CheckSync([string]$label) {
  if (-not $script:PjKey) { return $null }
  try {
    $r = Invoke-RestMethod -ErrorAction Stop -Uri ($SyncUrl + '/ebay/gql/check') -Headers @{ 'X-PJ-Key' = $script:PjKey } -TimeoutSec 90
  } catch {
    Write-Host ("  {0}：pj-sync に聞けませんでした（{1}）" -f $label, (ErrName $_)); return $null
  }
  $g = ($r.groups.PSObject.Properties | ForEach-Object { $_.Name + '=' + $_.Value }) -join ' '
  $gql = if ($r.src -eq 'EBAY_GQL_REFRESH_TOKEN') { 'あり' } else { 'まだ無い' }
  Write-Host ("  {0}：EBAY_USER_REFRESH_TOKEN（いまの同期）={1}・EBAY_GQL_REFRESH_TOKEN={2}・2つが同じ値={3}" -f $label, $r.user, $gql, $r.same)
  Write-Host ("    権限：{0}" -f $g)
  if ($r.catalog_read) { Write-Host ("    カタログを1件読む：{0}" -f $r.catalog_read) }
  return $r
}

Write-Host '=== eBay の再同意（8.243）===' -ForegroundColor Cyan
Write-Host ('権限 {0} 個：{1}' -f $Scopes.Count, ($Scopes -join '・'))

# 出品の時間（12/18 から1日7回：JST 1:17・3:17・11:17・14:17・18:17・20:17・23:17 から約30分）は、鍵の登録（＝pj-sync の入れ替え）をしない
$jst = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTime]::UtcNow, 'Tokyo Standard Time')
if ($env:PJ_RECONSENT_TEST_JST) { $jst = [datetime]$env:PJ_RECONSENT_TEST_JST }  # テストのときだけ
$mins = $jst.Hour * 60 + $jst.Minute
foreach ($h in 1, 3, 11, 14, 18, 20, 23) {
  $st = $h * 60 + 17
  if ($mins -ge $st -and $mins -lt ($st + 35)) {
    Write-Host ('いまは無在庫の出品の時間（{0}:17 から約30分）です。終わってから、もう一度流してください。' -f $h) -ForegroundColor Yellow
    exit 1
  }
}

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location (Join-Path $here '..\proxy-sync')
# --yes：npx が「Ok to proceed? (y)」と聞くと、出力を受け取っているので見えないまま止まる。聞かずに進める。
# wrangler 4.x の whoami は、ログインしていなくても終了コード 0 で「You are not authenticated」と出すだけなので、
# --json の loggedIn を見る（中身にはメールアドレスなどが入るので画面に出さない）。CLOUDFLARE_API_TOKEN でも loggedIn=true になる。
$who = (& npx --yes wrangler whoami --json 2>$null) -join "`n"
if ($who -notmatch '"loggedIn"\s*:\s*true') {
  Write-Host 'wrangler にログインしていません（npx wrangler login か、CLOUDFLARE_API_TOKEN を入れてから流してください）。何もしていません。' -ForegroundColor Yellow
  exit 1
}
$who = $null

$AppId = (Read-Host 'App ID（Client ID）を貼って Enter').Trim()
$Cert  = (Plain (Read-Host 'Cert ID（Client Secret）を貼って Enter（画面に出ません）' -AsSecureString)).Trim()
$script:PjKey = (Plain (Read-Host 'pj-sync の管理者キー（PJ_ACCESS_KEY）を貼って Enter（画面に出ません・確かめにだけ使う。空なら確かめを飛ばす）' -AsSecureString)).Trim()
if (-not $AppId -or -not $Cert) { Write-Host 'App ID と Cert ID が要ります。' -ForegroundColor Yellow; exit 1 }
$basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("${AppId}:${Cert}"))

Write-Host ''
Write-Host '[1/5] いまの鍵（同意の前）' -ForegroundColor Cyan
$before = CheckSync '同意の前'

Write-Host ''
Write-Host '[2/5] 同意の画面を開きます。eBay にサインインして承諾してください。' -ForegroundColor Cyan
$scopeParam = [Uri]::EscapeDataString((($Scopes | ForEach-Object { $Base + $_ }) -join ' '))
$url = 'https://auth.ebay.com/oauth2/authorize?client_id=' + [Uri]::EscapeDataString($AppId) +
       '&response_type=code&redirect_uri=' + $RuName + '&scope=' + $scopeParam
try { Start-Process $url } catch {
  Set-Clipboard -Value $url
  Write-Host 'ブラウザを開けませんでした。同意の URL をクリップボードに入れたので、ブラウザのアドレス欄に貼ってください。'
}
Write-Host '承諾すると、別のページに移ります。そのページのアドレス欄の URL を丸ごとコピーしてください（5分以内に次へ）。'
$back = Plain (Read-Host '戻った先の URL を丸ごと貼って Enter（画面に出ません）' -AsSecureString)
if ($back -match '[?&]error=([^&#]+)') { Write-Host ('eBay が同意を断りました：' + ([Uri]::UnescapeDataString($Matches[1]) -replace '[^A-Za-z0-9_ ]', '')) -ForegroundColor Yellow; exit 1 }
if ($back -notmatch '[?&]code=([^&#]+)') { Write-Host 'URL に code がありません。承諾した後のページの URL を貼ってください。' -ForegroundColor Yellow; exit 1 }
$code = [Uri]::UnescapeDataString($Matches[1])
$back = $null

Write-Host ''
Write-Host '[3/5] code をトークンに替えます（値は出しません）' -ForegroundColor Cyan
try {
  $tok = Invoke-RestMethod -ErrorAction Stop -Method Post -Uri $TokenUrl -Headers @{ Authorization = "Basic $basic" } `
    -ContentType 'application/x-www-form-urlencoded' -Body @{ grant_type = 'authorization_code'; code = $code; redirect_uri = $RuName }
} catch { Write-Host ('トークンに替えられませんでした：' + (ErrName $_) + '（5分を過ぎたときは、もう一度最初から流してください）') -ForegroundColor Yellow; exit 1 }
$code = $null
$rt = [string]$tok.refresh_token
$tok = $null
if (-not $rt) { Write-Host 'refresh_token が返りませんでした。何も登録していません。' -ForegroundColor Yellow; exit 1 }
Write-Host ('  refresh_token を受け取りました（{0} 文字）' -f $rt.Length)

Write-Host ''
Write-Host '[4/5] 新しいトークンで、権限ごとにアクセストークンが取れるかを見ます' -ForegroundColor Cyan
$res = [ordered]@{}
foreach ($k in $Groups.Keys) {
  $sc = ($Groups[$k] | ForEach-Object { $Base + $_ }) -join ' '
  try {
    $null = Invoke-RestMethod -ErrorAction Stop -Method Post -Uri $TokenUrl -Headers @{ Authorization = "Basic $basic" } `
      -ContentType 'application/x-www-form-urlencoded' -Body @{ grant_type = 'refresh_token'; refresh_token = $rt; scope = $sc }
    $res[$k] = 'ok'
  } catch { $res[$k] = ErrName $_ }
}
Write-Host ('  新しいトークン：' + (($res.Keys | ForEach-Object { $_ + '=' + $res[$_] }) -join ' '))
if ($res['now'] -ne 'ok') {
  Write-Host 'いまの2つの権限（注文の取り込み・在庫の同期）が取れません。何も登録していません（いまの鍵のまま動きます）。' -ForegroundColor Yellow
  exit 1
}
$mid = CheckSync '同意の後・登録の前（古いトークンがまだ使えるか）'

Write-Host ''
Write-Host '[5/5] pj-sync に登録します（EBAY_GQL_REFRESH_TOKEN → EBAY_USER_REFRESH_TOKEN）' -ForegroundColor Cyan
foreach ($name in 'EBAY_GQL_REFRESH_TOKEN', 'EBAY_USER_REFRESH_TOKEN') {
  $out = $rt | npx --yes wrangler secret put $name 2>&1
  if ($LASTEXITCODE -ne 0) {
    Write-Host ("  {0}：登録できませんでした（wrangler の終了コード {1}）" -f $name, $LASTEXITCODE) -ForegroundColor Yellow
    $out | Where-Object { "$_" -match 'ERROR|✘' } | Select-Object -First 3 | ForEach-Object { Write-Host ('    ' + $_) }
    if ($name -eq 'EBAY_USER_REFRESH_TOKEN') { Write-Host '  EBAY_GQL_REFRESH_TOKEN は入っているので、古いトークンが使えなくなっても pj-sync はそちらで取ります。もう一度流してください。' }
    $rt = $null; exit 1
  }
  Write-Host ("  {0}：登録しました" -f $name)
}
$rt = $null; $Cert = $null; $basic = $null

Write-Host ''
Write-Host '登録の後（pj-sync が入れ替わるまで20秒待ちます）' -ForegroundColor Cyan
Start-Sleep -Seconds 20
$after = CheckSync '登録の後'
$script:PjKey = $null
[GC]::Collect()

Write-Host ''
Write-Host '=== まとめ ===' -ForegroundColor Cyan
if ($mid) { Write-Host ('古いトークンは、同意の後に：' + $mid.user + '（ok ならまだ使えた・grant なら無効になった）') }
if ($after) {
  if ($after.user -eq 'ok' -and $after.same -and $after.src -eq 'EBAY_GQL_REFRESH_TOKEN') {
    Write-Host '2つの鍵とも新しいトークンになり、どちらも使えます。在庫の同期・注文の取り込みはこのまま動きます。' -ForegroundColor Green
  } else {
    Write-Host '登録の後の確かめで、どこかが ok ではありません。上の行を Claude に貼ってください（値は入っていません）。' -ForegroundColor Yellow
  }
} else {
  Write-Host '確かめを飛ばしました（管理者キーが空）。確かめだけなら、Actions の deploy-pj-sync を2回流してください：'
  Write-Host '  1回目：dry_run を外す・run_migrations を外す・deploy を外す・cat_find に「gql check」（印を置くだけ。デプロイもマイグレーションもしない）'
  Write-Host '  2回目（15分後）：dry_run はそのまま（オン）・run_migrations を外す・deploy を外す・cat_find に「gql check」'
  Write-Host '          →「gql check」の行に、権限ごとの ok・EBAY_USER_REFRESH_TOKEN=ok・同じ値=はい・カタログ1件 が出る'
}
Write-Host '画面の結果（値は入っていません）を、そのまま Claude に貼ってください。'
