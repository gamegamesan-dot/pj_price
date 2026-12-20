/* 8.243 eBay の Trading API（XML）→ Listing API（GraphQL）の移行の下調べ。
   pj-sync（worker.js）・d1-diag.mjs・テストの**全部**がこの1ファイルを読む（変換と「送ってよいか」の決まりをずらさない）。

   ここにあるもの
     ・再同意の URL（1回の同意で、移行に要る権限を全部そろえる）と、権限ごとの使い道
     ・Trading の <Item>（AddFixedPriceItem の XML・GetItem の応答）→ createListing の input への変換
       と、変換できなかった項目・形が変わる項目の表（報告用）
     ・送る GraphQL の書類（読む sellerListings／createListing の VALIDATE／型の問い合わせ）
     ・guard：送る中身が「読むだけ」か「createListing の VALIDATE」のどちらかでなければ通さない
       （net() の許可表から呼ぶ。EXECUTE＝本番の出品は**この guard では絶対に通らない**）
     ・応答の読み取り（違反の violationCode と inputPath・警告・手数料の見積もり）

   決まり（カジの依頼・8.243）
     ・EXECUTE（本番の出品）は呼ばない。operationMode を書かないと eBay は EXECUTE とみなすので、
       createListing は variables.input.options.operationMode が "VALIDATE" と**書いてあるときだけ**通す。
     ・書類の中に引数・文字列・変数・別名・ディレクティブを書けないようにする（文字の種類で弾く）。
       ルートのフィールドは1つだけ（createListing か sellerListings）。
     ・updateListing・bulkUpdateInventory・endListing・relistListing・createSecondChanceListing は送れない。 */
(function (root) {
  "use strict";

  var GQL_URL = "https://graphqlapi.ebay.com/graphql";
  var SCOPE = "https://api.ebay.com/oauth/api_scope/";
  var MARKETPLACE = "EBAY_US";

  /* 12/20 カジが開発者ページ（User Tokens・Production）で確かめた：同意で選べる権限は48個。
     sell.listing・sell.listing.read・sell.fulfillment・sell.fulfillment.readonly・sell.inventory・sell.finances・
     sell.order.read・sell.account.readonly はすべてこの鍵にある。Trading が終わると GetItem でポリシーの番号を
     読めなくなるので、Account API（読むだけ）で読むために sell.account.readonly も同意に入れる。
     RuName は Ocean_Boueki-OceanBou-listin-qfhxlabns（「pj-sync」は Display Title で、RuName ではない）。 */
  var RUNAME = "Ocean_Boueki-OceanBou-listin-qfhxlabns";
  /* ---- 権限（スコープ）----
     now:true はいまの同意に入っているもの（1-3）。同意をやり直すときは**全部**を並べる
     （足りないものだけにすると、いま動いている注文の取り込みなどが止まる）。 */
  var CONSENT = [
    { s: "sell.fulfillment.readonly", now: true,  use: "注文の取り込み（getOrders）・追跡番号の読み取り（いま使っている）" },
    { s: "sell.inventory",            now: true,  use: "いまの同意に入っている（Inventory API は廃止にならない）" },
    { s: "sell.listing",              now: false, use: "Listing API：createListing・updateListing・bulkUpdateInventory・endListing（AddFixedPriceItem・ReviseFixedPriceItem・ReviseInventoryStatus の代わり）" },
    { s: "sell.listing.read",         now: false, use: "Listing API：sellerListings・sellerListingSearch（GetItem・GetMyeBaySelling・GetSellerList の代わり・読むだけ）" },
    { s: "sell.fulfillment",          now: false, use: "Fulfillment API：createShippingFulfillment（追跡番号を入れる・CompleteSale の代わり）" },
    { s: "sell.finances",             now: false, use: "Finances API：getTransactions・getBillingActivities（手数料・GetAccount の代わり・読むだけ）" },
    { s: "sell.order.read",           now: false, use: "Order API（GraphQL）：orders（その出品の販売・GetItemTransactions の代わり・読むだけ）" },
    { s: "sell.account.readonly",     now: false, use: "Account API：ポリシーの番号（v1 getFulfillmentPolicies など）・在庫0の扱い（v2 getUserPreferences の outOfStockControlPreference）（GetItem の SellerProfiles・OutOfStockControl の代わり・読むだけ）" },
    /* 12/20 カジの依頼：同意で選べる一覧にあった。Catalog API は Limited Release（README 1-3b）なので、権限を取っても
       読めないことがある。同意の後に gql check で1件読めるかを見て、読めたときだけ pj のカタログの照合を作り直す。 */
    { s: "commerce.catalog.readonly", now: false, use: "Catalog API：JAN（GTIN）からカタログを引く（いまはアプリのトークンで invalid_scope。ユーザーのトークンで読めるかを確かめる・読むだけ）" },
    /* opt:true は「鍵の一覧にあるかまだ確かめていない」もの。同意の URL は入れた版と入れない版の2つを出す。 */
    { s: "sell.analytics.readonly",   now: false, opt: true, use: "Analytics API：getTrafficReport（閲覧数 LISTING_VIEWS_TOTAL＝GetItem の HitCount の代わり）・getSellerStandardsProfile（セラーの評価の見込み）（読むだけ）" },
  ];
  /* 確かめるときの組（1つずつトークンを作ってみる。作れなければ同意に入っていない）。 */
  var SCOPE_GROUPS = [
    { k: "now",          s: ["sell.fulfillment.readonly", "sell.inventory"] },
    { k: "listing",      s: ["sell.listing"] },
    { k: "listing_read", s: ["sell.listing.read"] },
    { k: "fulfillment",  s: ["sell.fulfillment"] },
    { k: "finances",     s: ["sell.finances"] },
    { k: "order",        s: ["sell.order.read"] },
    { k: "account",      s: ["sell.account.readonly"] },
    { k: "catalog",      s: ["commerce.catalog.readonly"] },
    { k: "analytics",    s: ["sell.analytics.readonly"], opt: true },
  ];
  var GQL_SCOPES = ["sell.listing", "sell.listing.read"];

  function str(v) { return v === undefined || v === null ? "" : String(v); }
  function scopeUrl(s) { return SCOPE + s; }
  function scopeParam(list) { return (list || []).map(scopeUrl).join(" "); }
  /* 同意の画面の URL。APP_ID は値を入れずに <APP_ID> のまま返す（ログに残さない）。RuName は RUNAME。 */
  /* 同意に並べる権限。noOpt なら opt（まだ確かめていないもの）を外す。 */
  function consentScopes(noOpt) { return CONSENT.filter(function (c) { return !(noOpt && c.opt); }).map(function (c) { return c.s; }); }
  function consentUrl(appId, ruName, noOpt) {
    return "https://auth.ebay.com/oauth2/authorize?client_id=" + encodeURIComponent(str(appId) || "<APP_ID>").replace(/%3C|%3E/g, function (x) { return x === "%3C" ? "<" : ">"; })
      + "&response_type=code&redirect_uri=" + encodeURIComponent(str(ruName) || RUNAME).replace(/%3C|%3E/g, function (x) { return x === "%3C" ? "<" : ">"; })
      + "&scope=" + encodeURIComponent(scopeParam(consentScopes(noOpt)));
  }

  /* ---- XML（Trading）の読み取り ---- */
  function unesc(s) {
    var t = str(s);
    var cd = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(t);
    if (cd) return cd[1];
    return t.replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(Number(d)); })
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  }
  function tagRaw(s, t) {
    var m = new RegExp("<" + t + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + t + ">").exec(str(s));
    return m ? m[1] : "";
  }
  function tag(s, t) { return unesc(tagRaw(s, t)).trim(); }
  function tagsRaw(s, t) {
    var re = new RegExp("<" + t + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + t + ">", "g"), out = [], m;
    while ((m = re.exec(str(s)))) out.push(m[1]);
    return out;
  }
  function attr(s, t, a) {
    var m = new RegExp("<" + t + "[^>]*\\b" + a + '="([^"]*)"').exec(str(s));
    return m ? m[1] : "";
  }
  /* <Item> の直下の要素の名前（並び順・重複なし）。 */
  function childNames(itemInner) {
    var s = str(itemInner), out = [], depth = 0, re = /<(\/?)([A-Za-z][A-Za-z0-9]*)([^>]*?)(\/?)>/g, m;
    while ((m = re.exec(s))) {
      if (m[1]) { depth--; continue; }
      if (depth === 0 && out.indexOf(m[2]) < 0) out.push(m[2]);
      if (!m[4]) depth++;
    }
    return out;
  }
  function itemInnerOf(xml) {
    var s = str(xml), m = /<Item(?:\s[^>]*)?>([\s\S]*)<\/Item>/.exec(s);
    return m ? m[1] : s;
  }

  /* Trading の <Item>（AddFixedPriceItem の XML か GetItem の応答）を素の値に。 */
  function parseItem(xml) {
    var it = itemInnerOf(xml);
    var ss = tagRaw(it, "SellingStatus"), sp = tagRaw(it, "SellerProfiles"), ld = tagRaw(it, "ListingDetails");
    var pics = tagsRaw(tagRaw(it, "PictureDetails"), "PictureURL").map(function (u) { return unesc(u).trim(); }).filter(Boolean);
    var specs = tagsRaw(tagRaw(it, "ItemSpecifics"), "NameValueList").map(function (nv) {
      return { name: tag(nv, "Name"), values: tagsRaw(nv, "Value").map(function (v) { return unesc(v).trim(); }).filter(Boolean) };
    }).filter(function (x) { return x.name && x.values.length; });
    var pld = tagRaw(it, "ProductListingDetails");
    var qty = tag(it, "Quantity"), sold = tag(ss, "QuantitySold");
    return {
      names: childNames(it),
      sku: tag(it, "SKU"), uuid: tag(it, "UUID"), item_id: tag(it, "ItemID"),
      title: tag(it, "Title"), description: tag(it, "Description"),
      cat: tag(tagRaw(it, "PrimaryCategory"), "CategoryID"), cat2: tag(tagRaw(it, "SecondaryCategory"), "CategoryID"),
      store_cat: tag(tagRaw(it, "Storefront"), "StoreCategoryID"), store_cat2: tag(tagRaw(it, "Storefront"), "StoreCategory2ID"),
      cond: tag(it, "ConditionID"), cond_desc: tag(it, "ConditionDescription"),
      type: tag(it, "ListingType"), duration: tag(it, "ListingDuration"),
      start: tag(it, "StartPrice"), start_cur: attr(it, "StartPrice", "currencyID"),
      bin: tag(it, "BuyItNowPrice"), cur_price: tag(ss, "CurrentPrice"),
      qty: qty === "" ? null : Number(qty), sold: sold === "" ? null : Number(sold),
      currency: tag(it, "Currency"), country: tag(it, "Country"), location: tag(it, "Location"), postal: tag(it, "PostalCode"),
      dispatch: tag(it, "DispatchTimeMax"),
      bo_on: /^true$/i.test(tag(tagRaw(it, "BestOfferDetails"), "BestOfferEnabled")),
      bo_min: tag(ld, "MinimumBestOfferPrice"), bo_auto: tag(ld, "BestOfferAutoAcceptPrice"),
      ship_name: tag(tagRaw(sp, "SellerShippingProfile"), "ShippingProfileName"),
      ship_id: tag(tagRaw(sp, "SellerShippingProfile"), "ShippingProfileID"),
      ret_name: tag(tagRaw(sp, "SellerReturnProfile"), "ReturnProfileName"),
      ret_id: tag(tagRaw(sp, "SellerReturnProfile"), "ReturnProfileID"),
      pay_name: tag(tagRaw(sp, "SellerPaymentProfile"), "PaymentProfileName"),
      pay_id: tag(tagRaw(sp, "SellerPaymentProfile"), "PaymentProfileID"),
      returns: tag(tagRaw(it, "ReturnPolicy"), "ReturnsAcceptedOption"),
      pics: pics, specs: specs,
      ean: tag(pld, "EAN"), upc: tag(pld, "UPC"), isbn: tag(pld, "ISBN"), epid: tag(pld, "ProductReferenceID"),
      status: tag(ss, "ListingStatus"),
    };
  }

  /* ---- 対応表（AddFixedPriceItem の <Item> の直下 → createListing の input）----
     how：same＝そのまま／shape＝形が変わる／drop＝送らない（意味が無くなる・別のところで決まる）。 */
  var MAP = {
    SKU:              { to: "sku（最大50文字）", how: "shape", why: "既定で inventoryTrackingBySku=true＝SKU は売り手全体で重複できない（Trading は ItemID 管理なら重複できた）" },
    UUID:             { to: "idempotencyKey（必須・16進32文字）", how: "shape", why: "二重出品よけの役目は同じ。必須になった" },
    Title:            { to: "product.title", how: "same" },
    Description:      { to: "product.description", how: "same" },
    PrimaryCategory:  { to: "product.categories.primaryCategoryId", how: "shape" },
    SecondaryCategory:{ to: "product.categories.secondaryCategoryId", how: "shape" },
    Storefront:       { to: "product.categories.storePrimaryCategoryId", how: "shape" },
    ConditionID:      { to: "product.itemCondition.conditionId", how: "shape" },
    ConditionDescription: { to: "product.itemCondition.conditionDescription", how: "shape" },
    ListingType:      { to: "listingTerms.listingFormat（FIXED_PRICE／AUCTION）", how: "shape" },
    ListingDuration:  { to: "listingTerms.lifecycleTerms.listingDurationInDays（GTC／DAYS_7 など）", how: "shape" },
    StartPrice:       { to: "listingItems.items[0].itemTerms.pricingTerms.fixedPrice（文字の10進数・通貨は書かない）", how: "shape", why: "通貨は marketplace（EBAY_US＝USD）で決まる" },
    BuyItNowPrice:    { to: "pricingTerms.fixedPrice（オークションの即決）＋ auctionPrice.startingBidPrice", how: "shape" },
    Quantity:         { to: "listingItems.items[0].itemTerms.availability.quantityAvailable（必須）", how: "shape", why: "省略できなくなった（Trading は1になることがあった）" },
    Currency:         { to: "（無し）marketplace で決まる", how: "drop" },
    Country:          { to: "listingTerms.itemLocation.country", how: "shape" },
    Location:         { to: "listingTerms.itemLocation.location", how: "shape" },
    PostalCode:       { to: "listingTerms.itemLocation.postalCode", how: "shape" },
    DispatchTimeMax:  { to: "（送らない）配送ポリシーの中で決まる", how: "drop", why: "ビジネスポリシーを使うときは shippingTerms のほかの項目を書かない決まり" },
    BestOfferDetails: { to: "listingTerms.bestOfferTerms.bestOfferEnabled", how: "shape" },
    ListingDetails:   { to: "listingTerms.bestOfferTerms.autoDeclineThreshold（MinimumBestOfferPrice）", how: "shape" },
    SellerProfiles:   { to: "listingTerms.fulfillmentTerms.shippingTerms.businessPolicy.businessPolicyId／paymentTerms.businessPolicyId／returnTerms.businessPolicyId", how: "shape", why: "**名前では指定できない。番号（ID）だけ**。pj は名前で送っているので、番号を引く道が要る（いまは GetItem の応答の SellerProfiles から取る。Trading が終わったら Account API（sell.account.readonly）の getFulfillmentPolicies などで引く）" },
    ReturnPolicy:     { to: "（送らない）返品ポリシーの番号で決まる", how: "drop", why: "ビジネスポリシーを使うときは returnTerms のほかの項目を書かない決まり" },
    PictureDetails:   { to: "product.imageUrls（https のみ・24枚まで）", how: "shape", why: "EPS（i.ebayimg.com）と自前の URL を混ぜられない" },
    ItemSpecifics:    { to: "product.aspects（name と values の配列）", how: "shape", why: "同じ名前の値は1つの values にまとめる" },
    ProductListingDetails: { to: "listingItems.items[0].product.productIdentifiers（globalIdentifiers.ean／upc・ebayProductId）", how: "shape" },
    VATDetails:       { to: "listingTerms.taxTerms", how: "shape" },
    ShippingPackageDetails: { to: "listingTerms.fulfillmentTerms.packageSpecifications", how: "shape" },
  };
  /* GetItem にはあっても createListing の入力には無い（読むだけの値・eBay が決める値）。 */
  var READ_ONLY = ["ItemID", "ListingDetails", "SellingStatus", "Seller", "TimeLeft", "HitCount", "WatchCount", "QuestionCount",
    "BuyerProtection", "Site", "PaymentMethods", "AutoPay", "ShippingDetails", "ShipToLocations", "PrivateListing", "LocationDefaulted",
    "GetItFast", "BuyerResponsibleForShipping", "IntegratedMerchantCreditCardEnabled", "ProxyItem", "HitCounter", "eBayPlusEligible",
    "PostCheckoutExperienceEnabled", "ReviseStatus", "OutOfStockControl", "HideFromSearch", "ReasonHideFromSearch", "PictureDetails",
    "BusinessSellerDetails", "ConditionDisplayName", "IsItemEMSEligible", "Relisted", "RelistParentID", "TopRatedListing",
    "QuantityAvailableHint", "QuantityThreshold", "eBayNotes", "DiscountPriceInfo", "BestOfferDetails", "ExtendedSellerContactDetails"];

  /* 10進数の文字（Decimal は文字で渡す決まり）。 */
  function dec(v) {
    var n = Number(String(v === undefined || v === null ? "" : v).replace(/[^\d.]/g, ""));
    return isFinite(n) && n > 0 ? n.toFixed(2) : "";
  }
  function durationOf(d, type) {
    var s = str(d).trim();
    if (/^GTC$/i.test(s)) return "GTC";
    var m = /^Days_(\d+)$/i.exec(s);
    if (m) return "DAYS_" + Number(m[1]);
    return /Chinese|Auction/i.test(str(type)) ? "DAYS_7" : "GTC";
  }
  function formatOf(type) { return /Chinese|Auction/i.test(str(type)) ? "AUCTION" : "FIXED_PRICE"; }
  /* 試し用の SKU（最大50文字）。本物の SKU と重ならないように頭に付ける。 */
  function testSku(sku) {
    var s = "T-GQL-" + str(sku).replace(/[^A-Za-z0-9._-]/g, "");
    return s.slice(0, 50);
  }
  /* 16進32文字（大文字）か。 */
  function idemOk(k) { return /^[0-9A-F]{32}$/.test(str(k)); }
  function idemOf(uuidLike) { var s = str(uuidLike).replace(/[^0-9a-fA-F]/g, "").toUpperCase(); return idemOk(s) ? s : ""; }

  /* createListing の input を組み立てる（VALIDATE を必ず入れる）。
     o: { sku（送る SKU）, idem（16進32文字）, pol: { ship, ret, pay }（番号）, price, qty（いまの売値・数量で上書きするとき）}
     返す：{ input, map（項目ごとの行き先）, gaps（送れなかった・送らなかった項目）, need（足りないもの） } */
  function toCreateInput(item, o) {
    var p = item || {}, opt = o || {}, pol = opt.pol || {};
    var map = [], gaps = [], need = [];
    var auc = formatOf(p.type) === "AUCTION";
    var price = dec(opt.price != null ? opt.price : (p.cur_price || p.start));
    var qty = opt.qty != null ? Number(opt.qty) : (p.qty == null ? null : Math.max(0, Number(p.qty) - (Number(p.sold) || 0)));
    if (auc) qty = 1;
    var product = {};
    if (p.title) product.title = p.title; else need.push("product.title（英題）");
    if (p.description) product.description = p.description; else need.push("product.description（説明）");
    var cats = {};
    if (p.cat) cats.primaryCategoryId = p.cat; else need.push("product.categories.primaryCategoryId（カテゴリ）");
    if (p.cat2) cats.secondaryCategoryId = p.cat2;
    if (p.store_cat && p.store_cat !== "0" && p.store_cat !== "1") cats.storePrimaryCategoryId = p.store_cat;
    if (p.store_cat2 && p.store_cat2 !== "0") cats.storeSecondaryCategoryId = p.store_cat2;
    product.categories = cats;
    if (p.cond) {
      product.itemCondition = { conditionId: p.cond };
      if (p.cond_desc) product.itemCondition.conditionDescription = p.cond_desc.slice(0, 1000);
    } else need.push("product.itemCondition.conditionId（状態）");
    var https = (p.pics || []).filter(function (u) { return /^https:\/\//i.test(u); });
    if ((p.pics || []).length !== https.length) gaps.push({ from: "PictureDetails", why: "https でない写真の URL " + ((p.pics || []).length - https.length) + "件は送れない" });
    if ((p.pics || []).length > 24) gaps.push({ from: "PictureDetails", why: "25枚目からは送れない（24枚まで）" });
    if (https.length) product.imageUrls = https.slice(0, 24); else need.push("product.imageUrls（写真）");
    var asp = {}, order = [];
    (p.specs || []).forEach(function (x) {
      if (!asp[x.name]) { asp[x.name] = []; order.push(x.name); }
      x.values.forEach(function (v) { if (asp[x.name].indexOf(v) < 0) asp[x.name].push(v); });
    });
    if (order.length) product.aspects = order.map(function (n) { return { name: n, values: asp[n] }; });

    var terms = { availability: { quantityAvailable: qty == null ? 0 : qty }, pricingTerms: {} };
    if (qty == null) need.push("quantityAvailable（数量）");
    if (auc) {
      if (price) terms.pricingTerms.auctionPrice = { startingBidPrice: price }; else need.push("auctionPrice.startingBidPrice（開始価格）");
      if (dec(p.bin)) terms.pricingTerms.fixedPrice = dec(p.bin);
    } else if (price) terms.pricingTerms.fixedPrice = price;
    else need.push("pricingTerms.fixedPrice（売値）");
    var li = { itemTerms: terms };
    var gid = {};
    if (/^\d{13}$/.test(p.ean)) gid.ean = p.ean;
    if (/^\d{12}$/.test(p.upc)) gid.upc = p.upc;
    if (/^\d{10,13}$/.test(p.isbn)) gid.isbn = p.isbn;
    var pid = {};
    if (Object.keys(gid).length) pid.globalIdentifiers = gid;
    if (/^\d{6,15}$/.test(p.epid)) pid.ebayProductId = p.epid;
    if (Object.keys(pid).length) li.product = { productIdentifiers: pid };

    var lt = {
      listingFormat: auc ? "AUCTION" : "FIXED_PRICE",
      lifecycleTerms: { listingDurationInDays: durationOf(p.duration, p.type) },
      itemLocation: { country: (p.country || "JP").toUpperCase() },
    };
    if (p.location) lt.itemLocation.location = p.location;
    if (p.postal) lt.itemLocation.postalCode = p.postal;
    if (!p.location && !p.postal) need.push("itemLocation.location か postalCode（発送元）");
    var shipId = str(pol.ship || p.ship_id).replace(/\D/g, ""), retId = str(pol.ret || p.ret_id).replace(/\D/g, ""), payId = str(pol.pay || p.pay_id).replace(/\D/g, "");
    if (shipId) lt.fulfillmentTerms = { shippingTerms: { businessPolicy: { businessPolicyId: shipId } } };
    else need.push("配送ポリシーの番号（名前「" + (p.ship_name || "?") + "」）");
    if (payId) lt.paymentTerms = { businessPolicyId: payId };
    else if (p.pay_name) need.push("支払いポリシーの番号（名前「" + p.pay_name + "」）");
    if (retId) lt.returnTerms = { businessPolicyId: retId };
    else need.push("返品ポリシーの番号（名前「" + (p.ret_name || "?") + "」）");
    if (!auc && p.bo_on) {
      lt.bestOfferTerms = { bestOfferEnabled: true };
      if (dec(p.bo_min)) lt.bestOfferTerms.autoDeclineThreshold = dec(p.bo_min);
      if (dec(p.bo_auto)) lt.bestOfferTerms.autoAcceptThreshold = dec(p.bo_auto);
    }

    var input = {
      idempotencyKey: idemOk(opt.idem) ? opt.idem : "",
      marketplace: MARKETPLACE,
      options: { operationMode: "VALIDATE" },
      product: product,
      listingItems: { items: [li] },
      listingTerms: lt,
    };
    if (!input.idempotencyKey) need.push("idempotencyKey（16進32文字）");
    var sku = str(opt.sku != null ? opt.sku : p.sku);
    if (sku) input.sku = sku.slice(0, 50);
    if (str(p.currency || p.start_cur) && !/^USD$/i.test(str(p.currency || p.start_cur)))
      gaps.push({ from: "Currency", why: "USD 以外（" + str(p.currency || p.start_cur) + "）は EBAY_US で出せない" });

    (p.names || []).forEach(function (n) {
      var m = MAP[n];
      if (m) map.push({ from: n, to: m.to, how: m.how, why: m.why || "" });
      else if (READ_ONLY.indexOf(n) < 0) gaps.push({ from: n, why: "対応する入力が見つからない（送っていない）" });
    });
    return { input: input, map: map, gaps: gaps, need: need };
  }

  /* 同じ中身なら同じ文字（キーを並べ替えた JSON）。ハッシュはこれにかける。 */
  function stableJson(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return "[" + v.map(stableJson).join(",") + "]";
    return "{" + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ":" + stableJson(v[k]); }).join(",") + "}";
  }

  /* ---- 書類 ---- */
  var TYPES_DOC = "query PjTypes {"
    + " out: __type(name: \"CreateListingOutput\") { kind possibleTypes { name } }"
    + " warn: __type(name: \"ListingWarning\") { kind possibleTypes { name } }"
    + " viol: __type(name: \"ListingValidationRuleViolation\") { kind possibleTypes { name } }"
    + " read: __type(name: \"SellerListingsOutput\") { kind possibleTypes { name } }"
    + " one: __type(name: \"SellerListingOutput\") { kind possibleTypes { name } }"
    + " }";
  var VALIDATE_HEAD = "mutation PjValidate($input: CreateListingInput!) {\n  createListing(input: $input) {";
  var READ_HEAD = "query PjListing($input: SellerListingsInput!) {\n  sellerListings(input: $input) {";
  var NV = " additionalInformation { name value }";
  var FIELDS = {
    ListingValidationWarning: "warningCode warningMessage inputPath" + NV,
    StandardListingWarning: "warningCode warningMessage" + NV,
    SubsidiaryListingWarning: "warningCode warningMessage" + NV,
    StandardListingValidationRuleViolation: "violationCode violationDescription inputPath" + NV,
    SubsidiaryListingViolation: "violationCode violationDescription inputPath" + NV,
  };
  function nameOk(n) { return /^[A-Za-z_][A-Za-z0-9_]*$/.test(str(n)); }
  function membersOf(t) {
    if (!t || !Array.isArray(t.possibleTypes)) return null;
    return t.possibleTypes.map(function (x) { return str(x && x.name); }).filter(nameOk);
  }
  /* 警告・違反の選び方。型の問い合わせが通らなければ、eBay の資料に書いてある形（fallback）で読む。
     12/20 本番：eBay は型の問い合わせ（__type）に答えず、__typename だけでは違反の番号が読めなかった（1回目の VALIDATE）。 */
  var VIOL_TYPES = ["StandardListingValidationRuleViolation", "SubsidiaryListingViolation"];
  var WARN_TYPES = ["ListingValidationWarning", "StandardListingWarning", "SubsidiaryListingWarning"];
  function pickSel(t, known, fallback) {
    if (t && t.kind === "OBJECT") return "__typename " + (known || "");
    var ms = membersOf(t) || fallback || null;
    if (!ms) return "__typename";
    return "__typename " + ms.filter(function (n) { return FIELDS[n]; }).map(function (n) { return "... on " + n + " { " + FIELDS[n] + " }"; }).join(" ");
  }
  var FEES = "listingFees { listingFeeType feeAmount { value currency } promotionalDiscount { value currency } }";
  /* createListing（VALIDATE）の書類。types は TYPES_DOC の応答の data（無ければ null）。 */
  function validateDoc(types) {
    var t = types || {};
    var warn = pickSel(t.warn, "warningCode warningMessage", WARN_TYPES);
    var viol = pickSel(t.viol, "violationCode violationDescription inputPath", VIOL_TYPES);
    var outs = membersOf(t.out) || ["CreateListingValidationSuccess", "CreateListingValidationError", "CreateListingSuccess"];
    var parts = [];
    if (outs.indexOf("CreateListingValidationSuccess") >= 0)
      parts.push("... on CreateListingValidationSuccess { " + FEES + " warnings { " + warn + " } listing { listingId } }");
    if (outs.indexOf("CreateListingValidationError") >= 0)
      parts.push("... on CreateListingValidationError { errorCode errorMessage violations { " + viol + " } warnings { " + warn + " } }");
    if (outs.indexOf("CreateListingSuccess") >= 0)
      parts.push("... on CreateListingSuccess { listing { listingId } warnings { " + warn + " } }");
    return VALIDATE_HEAD + "\n    __typename\n    " + parts.join("\n    ") + "\n  }\n}";
  }
  var LISTING_SEL = "listingId sku marketplace"
    + " sellerProduct { title description categories { primaryCategory { categoryId } storePrimaryCategory { id } } images { ebayImageUrl externalImageUrl }"
    + " aspects { name values } itemCondition { itemConditionId conditionDescription } }"
    + " items { itemId sku itemTerms { availability { quantityAvailable quantitySold } pricingTerms { fixedPrice { original { value currency } } } } }"
    + " listingTerms { listingFormat lifecycleTerms { listingStatus startAt listingDurationInDays }"
    + " listingPaymentTerms { businessPolicy { businessPolicyId name } } listingReturnTerms { businessPolicy { businessPolicyId name } } }";
  /* sellerListings（読むだけ）の書類。 */
  function readDoc(types) {
    var t = types || {};
    var oneMs = membersOf(t.one), readMs = membersOf(t.read);
    var one = (t.one && t.one.kind === "OBJECT") ? LISTING_SEL
      : "__typename " + ((oneMs || ["SellerListing"]).indexOf("SellerListing") >= 0 ? ("... on SellerListing { " + LISTING_SEL + " }") : "");
    var ok = "... on ListingsSuccess { listings { " + one + " } }";
    var body = (t.read && t.read.kind === "OBJECT") ? ("listings { " + one + " }")
      : ((readMs || ["ListingsSuccess"]).indexOf("ListingsSuccess") >= 0 ? ok : "")
        + ((readMs || ["ListingIdsMaxLimitError"]).indexOf("ListingIdsMaxLimitError") >= 0 ? " ... on ListingIdsMaxLimitError { errorCode errorMessage }" : "");
    return READ_HEAD + "\n    __typename\n    " + body + "\n  }\n}";
  }
  function readVars(listingId) { return { input: { listings: [{ listingId: str(listingId).replace(/\D/g, "") }] } }; }

  /* ---- guard：送ってよい中身か ----
     返す："read"（型の問い合わせ・sellerListings）／"validate"（createListing の VALIDATE）。それ以外は例外。 */
  function shapeOk(rest) {
    var s = str(rest);
    if (/[^A-Za-z0-9_\s{}.]/.test(s)) return false;          // ( ) $ " # : , @ ! = [ ] を使えない（引数・変数・文字列・別名・ディレクティブ）
    if (/\./.test(s.replace(/\.\.\.\s+on\s+(?=[A-Za-z_])/g, ""))) return false;  // 点は「... on 型」だけ（名前付きの断片は使わない）
    var depth = 2;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 1) return /^\s*}\s*$/.test(s.slice(i + 1));   // ルートのフィールドが閉じた → 次は最後の } だけ
      }
    }
    return false;
  }
  function guard(body, allowWrite) {
    var b;
    try { b = typeof body === "string" ? JSON.parse(body) : body; } catch (e) { throw new Error("gql_guard: JSON でない"); }
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error("gql_guard: 形が違う");
    var keys = Object.keys(b);
    for (var i = 0; i < keys.length; i++) if (["query", "variables", "operationName"].indexOf(keys[i]) < 0) throw new Error("gql_guard: 余計な項目 " + keys[i]);
    var q = str(b.query), v = b.variables || {};
    if (q === TYPES_DOC) {
      if (Object.keys(v).length) throw new Error("gql_guard: 型の問い合わせに変数は要らない");
      return "read";
    }
    var vk = Object.keys(v);
    if (vk.length !== 1 || vk[0] !== "input") throw new Error("gql_guard: 変数は input だけ");
    if (q.indexOf(READ_HEAD) === 0 && shapeOk(q.slice(READ_HEAD.length))) {
      var ls = (v.input && v.input.listings) || [];
      if (!Array.isArray(ls) || ls.length !== 1 || !/^\d{9,15}$/.test(str(ls[0] && ls[0].listingId))) throw new Error("gql_guard: 読む出品は1件だけ");
      return "read";
    }
    if (q.indexOf(VALIDATE_HEAD) === 0 && shapeOk(q.slice(VALIDATE_HEAD.length))) {
      if (!allowWrite) throw new Error("gql_guard: createListing は write:true のときだけ");
      var op = v.input && v.input.options && v.input.options.operationMode;
      if (op !== "VALIDATE") throw new Error("gql_guard: operationMode が VALIDATE でない（EXECUTE は送らない）");
      return "validate";
    }
    throw new Error("gql_guard: 決まった書類でない");
  }

  /* ---- 応答の読み取り ---- */
  function nvs(a) { return (Array.isArray(a) ? a : []).map(function (x) { return { name: str(x && x.name), value: str(x && x.value) }; }); }
  function warnOf(w) {
    return { type: str(w && w.__typename), code: str(w && w.warningCode), msg: str(w && w.warningMessage).slice(0, 300),
             path: (w && Array.isArray(w.inputPath)) ? w.inputPath.map(str) : [], info: nvs(w && w.additionalInformation) };
  }
  function violOf(x) {
    return { type: str(x && x.__typename), code: str(x && x.violationCode), msg: str(x && x.violationDescription).slice(0, 300),
             path: (x && Array.isArray(x.inputPath)) ? x.inputPath.map(str) : [], info: nvs(x && x.additionalInformation) };
  }
  /* createListing の応答。executed：eBay が中身を見たか（GraphQL の書類の誤りなら false＝1回に数えない）。 */
  function parseCreate(j, status) {
    var d = (j && j.data && j.data.createListing) || null;
    var errs = (j && Array.isArray(j.errors)) ? j.errors.map(function (e) {
      return { msg: str(e && e.message).slice(0, 300), code: str(e && e.extensions && (e.extensions.code || e.extensions.errorCode)), path: (e && Array.isArray(e.path)) ? e.path.map(str) : [] };
    }) : [];
    var out = { http: Number(status) || 0, executed: !!d, type: d ? str(d.__typename) : "", ok: false,
                listing_id: "", error_code: "", error_msg: "", violations: [], warnings: [], fees: [], gql_errors: errs };
    if (!d) return out;
    out.warnings = (Array.isArray(d.warnings) ? d.warnings : []).map(warnOf);
    if (d.listing && d.listing.listingId) out.listing_id = str(d.listing.listingId);
    out.fees = (Array.isArray(d.listingFees) ? d.listingFees : []).map(function (f) {
      return { type: str(f && f.listingFeeType), value: str(f && f.feeAmount && f.feeAmount.value), currency: str(f && f.feeAmount && f.feeAmount.currency),
               discount: str(f && f.promotionalDiscount && f.promotionalDiscount.value) };
    });
    if (out.type === "CreateListingValidationError") {
      out.error_code = str(d.errorCode); out.error_msg = str(d.errorMessage).slice(0, 300);
      out.violations = (Array.isArray(d.violations) ? d.violations : []).map(violOf);
    }
    out.ok = out.type === "CreateListingValidationSuccess";
    return out;
  }
  /* sellerListings の応答（読むだけ）。値は報告に要るものだけ。 */
  function parseRead(j, status) {
    var d = (j && j.data && j.data.sellerListings) || null;
    var errs = (j && Array.isArray(j.errors)) ? j.errors.map(function (e) { return { msg: str(e && e.message).slice(0, 300) }; }) : [];
    var out = { http: Number(status) || 0, executed: !!d, type: d ? str(d.__typename) : "", found: false, gql_errors: errs, one: null };
    var ls = d && Array.isArray(d.listings) ? d.listings : [];
    var x = ls[0] || null;
    if (!x) return out;
    out.one_type = str(x.__typename);
    if (!x.listingId) return out;
    var sp = x.sellerProduct || {}, it = (Array.isArray(x.items) ? x.items : [])[0] || {}, terms = it.itemTerms || {}, lt = x.listingTerms || {};
    var fp = (terms.pricingTerms && terms.pricingTerms.fixedPrice && terms.pricingTerms.fixedPrice.original) || {};
    out.found = true;
    out.one = {
      listing_id: str(x.listingId), sku: str(x.sku || it.sku), marketplace: str(x.marketplace),
      title: str(sp.title), desc_len: str(sp.description).length,
      cat: str(sp.categories && sp.categories.primaryCategory && sp.categories.primaryCategory.categoryId),
      store_cat: str(sp.categories && sp.categories.storePrimaryCategory && sp.categories.storePrimaryCategory.id),
      images: Array.isArray(sp.images) ? sp.images.length : 0,
      aspects: Array.isArray(sp.aspects) ? sp.aspects.length : 0,
      cond: str(sp.itemCondition && sp.itemCondition.itemConditionId),
      price: str(fp.value), currency: str(fp.currency),
      qty: terms.availability ? terms.availability.quantityAvailable : null, sold: terms.availability ? terms.availability.quantitySold : null,
      format: str(lt.listingFormat), status: str(lt.lifecycleTerms && lt.lifecycleTerms.listingStatus),
      duration: str(lt.lifecycleTerms && lt.lifecycleTerms.listingDurationInDays),
      pay_pol: str(lt.listingPaymentTerms && lt.listingPaymentTerms.businessPolicy && lt.listingPaymentTerms.businessPolicy.businessPolicyId),
      ret_pol: str(lt.listingReturnTerms && lt.listingReturnTerms.businessPolicy && lt.listingReturnTerms.businessPolicy.businessPolicyId),
    };
    return out;
  }

  var API = {
    GQL_URL: GQL_URL, SCOPE: SCOPE, consentScopes: consentScopes, RUNAME: RUNAME, MARKETPLACE: MARKETPLACE, CONSENT: CONSENT, SCOPE_GROUPS: SCOPE_GROUPS, GQL_SCOPES: GQL_SCOPES,
    scopeUrl: scopeUrl, scopeParam: scopeParam, consentUrl: consentUrl,
    unesc: unesc, childNames: childNames, parseItem: parseItem, MAP: MAP, READ_ONLY: READ_ONLY,
    toCreateInput: toCreateInput, testSku: testSku, idemOk: idemOk, idemOf: idemOf, dec: dec, stableJson: stableJson,
    TYPES_DOC: TYPES_DOC, VALIDATE_HEAD: VALIDATE_HEAD, READ_HEAD: READ_HEAD, validateDoc: validateDoc, readDoc: readDoc, readVars: readVars,
    guard: guard, shapeOk: shapeOk, parseCreate: parseCreate, parseRead: parseRead,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PJ_EBAYGQL = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
