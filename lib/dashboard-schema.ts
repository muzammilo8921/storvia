import {prisma} from './prisma';

// Self-healing schema for dashboard reads. The Vercel build's
// `prisma db push` is non-fatal, so live Postgres can lag
// prisma/schema.prisma; a full-row Prisma select then fails with P2022
// (missing column) / P2021 (missing table) and dashboard pages 500.
// This covers EVERY model/column in schema.prisma (generated map below;
// regenerate when the schema changes). One information_schema check per
// process, DDL only for what is actually missing, per-table failures
// logged and skipped so one bad table never kills every page. Called
// from getUser/requireStore, so every dashboard/owner page is covered.
const COLUMNS:Record<string,string[]>={
 User:[`"email" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"passwordHash" TEXT DEFAULT ''`,`"emailVerifiedAt" TIMESTAMP(3)`,`"role" TEXT DEFAULT 'USER'`,`"status" TEXT DEFAULT 'active'`,`"tokenVersion" INTEGER DEFAULT 0`,`"ownerBootstrapPendingAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 TrialClaim:[`"emailHash" TEXT DEFAULT ''`,`"ipHash" TEXT`,`"trialStartedAt" TIMESTAMP(3)`,`"storeId" TEXT`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 OtpVerifyBudget:[`"keyHash" TEXT DEFAULT ''`,`"fails" INTEGER DEFAULT 0`,`"lastFailAt" TIMESTAMP(3)`,`"nextAttemptAt" TIMESTAMP(3)`,`"expiresAt" TIMESTAMP(3)`],
 OtpCode:[`"email" TEXT DEFAULT ''`,`"codeHash" TEXT DEFAULT ''`,`"codeEnc" TEXT`,`"lastSentAt" TIMESTAMP(3)`,`"purpose" TEXT DEFAULT ''`,`"expiresAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"attempts" INTEGER DEFAULT 0`,`"usedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Store:[`"ownerId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"slug" TEXT DEFAULT ''`,`"category" TEXT DEFAULT 'General'`,`"description" TEXT DEFAULT ''`,`"theme" TEXT DEFAULT '{}'`,`"sections" TEXT DEFAULT '[]'`,`"settings" TEXT DEFAULT '{}'`,`"status" TEXT DEFAULT 'active'`,`"plan" TEXT DEFAULT 'free'`,`"planStatus" TEXT DEFAULT 'trialing'`,`"planId" TEXT`,`"trialStartedAt" TIMESTAMP(3)`,`"currentPeriodEndsAt" TIMESTAMP(3)`,`"paymentPending" BOOLEAN DEFAULT false`,`"paymentPendingSince" TIMESTAMP(3)`,`"pausedAt" TIMESTAMP(3)`,`"apps" TEXT DEFAULT '[]'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Staff:[`"storeId" TEXT DEFAULT ''`,`"userId" TEXT`,`"email" TEXT DEFAULT ''`,`"role" TEXT DEFAULT 'staff'`,`"status" TEXT DEFAULT 'invited'`,`"invitedById" TEXT`,`"inviteExpiresAt" TIMESTAMP(3)`,`"lastActiveAt" TIMESTAMP(3)`,`"suspendedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Collection:[`"storeId" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"slug" TEXT DEFAULT ''`,`"description" TEXT DEFAULT ''`,`"image" TEXT DEFAULT ''`,`"seoTitle" TEXT DEFAULT ''`,`"seoDescription" TEXT DEFAULT ''`,`"ogImage" TEXT DEFAULT ''`,`"noindex" BOOLEAN DEFAULT false`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Product:[`"storeId" TEXT DEFAULT ''`,`"collectionId" TEXT`,`"title" TEXT DEFAULT ''`,`"slug" TEXT DEFAULT ''`,`"description" TEXT DEFAULT ''`,`"descriptionHtml" TEXT DEFAULT ''`,`"shortDescription" TEXT DEFAULT ''`,`"tags" TEXT DEFAULT ''`,`"vendor" TEXT DEFAULT ''`,`"productType" TEXT DEFAULT ''`,`"seoTitle" TEXT DEFAULT ''`,`"seoDescription" TEXT DEFAULT ''`,`"upsellIds" TEXT DEFAULT '[]'`,`"crossSellIds" TEXT DEFAULT '[]'`,`"visibility" TEXT DEFAULT 'visible'`,`"publishAt" TIMESTAMP(3)`,`"price" DOUBLE PRECISION DEFAULT 0`,`"compareAt" DOUBLE PRECISION`,`"image" TEXT DEFAULT ''`,`"stock" INTEGER DEFAULT 0`,`"sku" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'active'`,`"featured" BOOLEAN DEFAULT false`,`"finalSale" BOOLEAN DEFAULT false`,`"reviewsEnabled" BOOLEAN DEFAULT true`,`"weightKg" DOUBLE PRECISION DEFAULT 0`,`"requiresShipping" BOOLEAN DEFAULT true`,`"lowStockThreshold" INTEGER`,`"options" TEXT DEFAULT '[]'`,`"media" TEXT DEFAULT '[]'`,`"kind" TEXT DEFAULT 'physical'`,`"memberOnly" BOOLEAN DEFAULT false`,`"membershipPlanId" TEXT DEFAULT ''`,`"digitalDelivery" TEXT DEFAULT 'on_payment'`,`"preorderReleaseAt" TIMESTAMP(3)`,`"preorderDepositPercent" INTEGER`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 ProductRedirect:[`"storeId" TEXT DEFAULT ''`,`"fromSlug" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Variant:[`"productId" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"price" DOUBLE PRECISION DEFAULT 0`,`"stock" INTEGER DEFAULT 0`,`"sku" TEXT DEFAULT ''`,`"barcode" TEXT DEFAULT ''`,`"weightKg" DOUBLE PRECISION DEFAULT 0`,`"optionValues" TEXT DEFAULT '{}'`,`"compareAt" DOUBLE PRECISION`,`"image" TEXT DEFAULT ''`,`"trackStock" BOOLEAN DEFAULT true`,`"backorder" TEXT DEFAULT 'deny'`,`"requiresShipping" BOOLEAN DEFAULT true`,`"active" BOOLEAN DEFAULT true`,`"isDefault" BOOLEAN DEFAULT false`,`"position" INTEGER DEFAULT 0`,`"lowStockThreshold" INTEGER`],
 Location:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"address" TEXT DEFAULT ''`,`"city" TEXT DEFAULT ''`,`"country" TEXT DEFAULT ''`,`"phone" TEXT DEFAULT ''`,`"isDefault" BOOLEAN DEFAULT false`,`"active" BOOLEAN DEFAULT true`,`"fulfillOnline" BOOLEAN DEFAULT true`,`"pickupEnabled" BOOLEAN DEFAULT false`,`"pickupReadyHours" INTEGER DEFAULT 24`,`"pickupInstructions" TEXT DEFAULT ''`,`"rank" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 InventoryLevel:[`"storeId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"locationId" TEXT DEFAULT ''`,`"available" INTEGER DEFAULT 0`,`"unavailable" INTEGER DEFAULT 0`,`"reorderPoint" INTEGER`,`"reorderQty" INTEGER`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 InventoryMovement:[`"storeId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"locationId" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"sku" TEXT DEFAULT ''`,`"deltaAvailable" INTEGER DEFAULT 0`,`"deltaUnavailable" INTEGER DEFAULT 0`,`"beforeQty" INTEGER DEFAULT 0`,`"afterQty" INTEGER DEFAULT 0`,`"reason" TEXT DEFAULT 'correction'`,`"refType" TEXT DEFAULT ''`,`"refId" TEXT DEFAULT ''`,`"actor" TEXT DEFAULT ''`,`"note" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Transfer:[`"storeId" TEXT DEFAULT ''`,`"number" TEXT DEFAULT ''`,`"originLocationId" TEXT DEFAULT ''`,`"destinationLocationId" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'draft'`,`"expectedAt" TIMESTAMP(3)`,`"note" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 TransferItem:[`"transferId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"qty" INTEGER DEFAULT 0`,`"shippedQty" INTEGER DEFAULT 0`,`"receivedQty" INTEGER DEFAULT 0`,`"rejectedQty" INTEGER DEFAULT 0`],
 Customer:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"phone" TEXT DEFAULT ''`,`"address" TEXT DEFAULT ''`,`"city" TEXT DEFAULT ''`,`"companyId" TEXT`,`"tags" TEXT DEFAULT '[]'`,`"note" TEXT DEFAULT ''`,`"points" INTEGER DEFAULT 0`,`"wishlist" TEXT DEFAULT '[]'`,`"status" TEXT DEFAULT 'active'`,`"tokenVersion" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 CustomerAddress:[`"customerId" TEXT DEFAULT ''`,`"label" TEXT DEFAULT 'Home'`,`"name" TEXT DEFAULT ''`,`"phone" TEXT DEFAULT ''`,`"line" TEXT DEFAULT ''`,`"city" TEXT DEFAULT ''`,`"country" TEXT DEFAULT ''`,`"isDefault" BOOLEAN DEFAULT false`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 CustomerSegment:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"rules" TEXT DEFAULT '{\'match\':\'all\',\'rules\':[]}'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 CustomerEvent:[`"storeId" TEXT DEFAULT ''`,`"customerId" TEXT DEFAULT ''`,`"type" TEXT DEFAULT 'note'`,`"body" TEXT DEFAULT ''`,`"actor" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Order:[`"storeId" TEXT DEFAULT ''`,`"customerId" TEXT`,`"companyId" TEXT`,`"channel" TEXT DEFAULT 'online'`,`"posRef" TEXT`,`"number" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"phone" TEXT DEFAULT ''`,`"address" TEXT DEFAULT ''`,`"city" TEXT DEFAULT ''`,`"province" TEXT DEFAULT ''`,`"postalCode" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'pending'`,`"paymentMethod" TEXT DEFAULT 'cod'`,`"paymentStatus" TEXT DEFAULT 'pending'`,`"currency" TEXT DEFAULT 'PKR'`,`"marketCountry" TEXT DEFAULT ''`,`"subtotal" DOUBLE PRECISION DEFAULT 0`,`"discount" DOUBLE PRECISION DEFAULT 0`,`"shipping" DOUBLE PRECISION DEFAULT 0`,`"tax" DOUBLE PRECISION DEFAULT 0`,`"total" DOUBLE PRECISION DEFAULT 0`,`"discountCode" TEXT DEFAULT ''`,`"giftCardCode" TEXT DEFAULT ''`,`"promoDiscount" DOUBLE PRECISION DEFAULT 0`,`"shippingDiscount" DOUBLE PRECISION DEFAULT 0`,`"giftCardAmount" DOUBLE PRECISION DEFAULT 0`,`"loyaltyPointsRedeemed" INTEGER DEFAULT 0`,`"loyaltyDiscount" DOUBLE PRECISION DEFAULT 0`,`"loyaltyPointsEarned" INTEGER DEFAULT 0`,`"note" TEXT DEFAULT ''`,`"shippingMethod" TEXT DEFAULT 'ship'`,`"shippingZone" TEXT DEFAULT ''`,`"shippingRate" TEXT DEFAULT ''`,`"deliveryEstimate" TEXT DEFAULT ''`,`"pickupLocation" TEXT DEFAULT ''`,`"taxRate" DOUBLE PRECISION DEFAULT 0`,`"taxLabel" TEXT DEFAULT ''`,`"taxInclusive" BOOLEAN DEFAULT false`,`"tags" TEXT DEFAULT '[]'`,`"timeline" TEXT DEFAULT '[]'`,`"codFee" DOUBLE PRECISION DEFAULT 0`,`"tip" DOUBLE PRECISION DEFAULT 0`,`"tipMinor" INTEGER DEFAULT 0`,`"giftWrap" BOOLEAN DEFAULT false`,`"giftWrapFee" DOUBLE PRECISION DEFAULT 0`,`"giftMessage" TEXT DEFAULT ''`,`"checkoutKey" TEXT`,`"refundedMinor" INTEGER DEFAULT 0`,`"paidMinor" INTEGER DEFAULT 0`,`"giftCardMinor" INTEGER DEFAULT 0`,`"giftRefundedMinor" INTEGER DEFAULT 0`,`"discountRestored" BOOLEAN DEFAULT false`,`"deliveredAt" TIMESTAMP(3)`,`"paymentRef" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 OrderItem:[`"orderId" TEXT DEFAULT ''`,`"productId" TEXT`,`"title" TEXT DEFAULT ''`,`"variant" TEXT DEFAULT ''`,`"price" DOUBLE PRECISION DEFAULT 0`,`"quantity" INTEGER DEFAULT 0`],
 Discount:[`"storeId" TEXT DEFAULT ''`,`"code" TEXT`,`"title" TEXT DEFAULT ''`,`"method" TEXT DEFAULT 'code'`,`"kind" TEXT DEFAULT 'order'`,`"type" TEXT DEFAULT 'percent'`,`"value" DOUBLE PRECISION DEFAULT 10`,`"minOrder" DOUBLE PRECISION DEFAULT 0`,`"minQty" INTEGER`,`"maxOrder" DOUBLE PRECISION`,`"maxDiscount" DOUBLE PRECISION`,`"usageLimit" INTEGER`,`"perCustomerLimit" INTEGER`,`"usedCount" INTEGER DEFAULT 0`,`"active" BOOLEAN DEFAULT true`,`"startsAt" TIMESTAMP(3)`,`"expiresAt" TIMESTAMP(3)`,`"scope" TEXT DEFAULT '{}'`,`"bxgy" TEXT DEFAULT '{}'`,`"combine" TEXT DEFAULT '{}'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 DiscountRedemption:[`"storeId" TEXT DEFAULT ''`,`"discountId" TEXT DEFAULT ''`,`"orderId" TEXT`,`"email" TEXT DEFAULT ''`,`"phone" TEXT DEFAULT ''`,`"amount" DOUBLE PRECISION DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 OrderDiscount:[`"orderId" TEXT DEFAULT ''`,`"discountId" TEXT`,`"code" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"kind" TEXT DEFAULT 'order'`,`"amount" DOUBLE PRECISION DEFAULT 0`,`"shippingAmount" DOUBLE PRECISION DEFAULT 0`],
 GiftCard:[`"storeId" TEXT DEFAULT ''`,`"code" TEXT DEFAULT ''`,`"balance" DOUBLE PRECISION DEFAULT 0`,`"initial" DOUBLE PRECISION DEFAULT 0`,`"currency" TEXT DEFAULT ''`,`"recipientEmail" TEXT DEFAULT ''`,`"recipientName" TEXT DEFAULT ''`,`"message" TEXT DEFAULT ''`,`"active" BOOLEAN DEFAULT true`,`"expiresAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 GiftCardLedger:[`"storeId" TEXT DEFAULT ''`,`"giftCardId" TEXT DEFAULT ''`,`"orderId" TEXT`,`"delta" DOUBLE PRECISION DEFAULT 0`,`"balanceAfter" DOUBLE PRECISION DEFAULT 0`,`"reason" TEXT DEFAULT 'adjust'`,`"note" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 OrderGiftCard:[`"orderId" TEXT DEFAULT ''`,`"giftCardId" TEXT`,`"code" TEXT DEFAULT ''`,`"amount" DOUBLE PRECISION DEFAULT 0`,`"baseAmount" DOUBLE PRECISION DEFAULT 0`],
 Subscriber:[`"storeId" TEXT`,`"email" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'subscribed'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Page:[`"storeId" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"slug" TEXT DEFAULT ''`,`"body" TEXT DEFAULT ''`,`"published" BOOLEAN DEFAULT true`,`"publishAt" TIMESTAMP(3)`,`"seoTitle" TEXT DEFAULT ''`,`"seoDescription" TEXT DEFAULT ''`,`"ogImage" TEXT DEFAULT ''`,`"noindex" BOOLEAN DEFAULT false`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 BlogPost:[`"storeId" TEXT DEFAULT ''`,`"title" TEXT DEFAULT ''`,`"slug" TEXT DEFAULT ''`,`"excerpt" TEXT DEFAULT ''`,`"body" TEXT DEFAULT ''`,`"image" TEXT DEFAULT ''`,`"imageAlt" TEXT DEFAULT ''`,`"authorName" TEXT DEFAULT ''`,`"tags" TEXT DEFAULT ''`,`"published" BOOLEAN DEFAULT true`,`"publishAt" TIMESTAMP(3)`,`"seoTitle" TEXT DEFAULT ''`,`"seoDescription" TEXT DEFAULT ''`,`"ogImage" TEXT DEFAULT ''`,`"noindex" BOOLEAN DEFAULT false`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 UrlRedirect:[`"storeId" TEXT DEFAULT ''`,`"fromPath" TEXT DEFAULT ''`,`"toPath" TEXT DEFAULT ''`,`"statusCode" INTEGER DEFAULT 301`,`"hits" INTEGER DEFAULT 0`,`"lastHitAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 NotFoundHit:[`"storeId" TEXT DEFAULT ''`,`"path" TEXT DEFAULT ''`,`"hits" INTEGER DEFAULT 1`,`"referrer" TEXT DEFAULT ''`,`"lastHitAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Review:[`"storeId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"authorName" TEXT DEFAULT ''`,`"authorEmail" TEXT DEFAULT ''`,`"rating" INTEGER DEFAULT 5`,`"title" TEXT DEFAULT ''`,`"body" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'approved'`,`"helpfulCount" INTEGER DEFAULT 0`,`"verifiedBuyer" BOOLEAN DEFAULT false`,`"reply" TEXT DEFAULT ''`,`"replyAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Plan:[`"name" TEXT DEFAULT ''`,`"price" DOUBLE PRECISION DEFAULT 0`,`"productLimit" INTEGER DEFAULT 0`,`"features" TEXT DEFAULT ''`,`"active" BOOLEAN DEFAULT true`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Announcement:[`"title" TEXT DEFAULT ''`,`"body" TEXT DEFAULT ''`,`"active" BOOLEAN DEFAULT true`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 ActivityLog:[`"actor" TEXT DEFAULT ''`,`"action" TEXT DEFAULT ''`,`"detail" TEXT DEFAULT ''`,`"storeId" TEXT`,`"resource" TEXT`,`"resourceId" TEXT`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 PlatformSetting:[`"key" TEXT DEFAULT ''`,`"value" TEXT DEFAULT ''`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 AbandonedCart:[`"storeId" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"cart" TEXT DEFAULT '[]'`,`"total" DOUBLE PRECISION DEFAULT 0`,`"recovered" BOOLEAN DEFAULT false`,`"emailedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 SupportTicket:[`"userId" TEXT DEFAULT ''`,`"userEmail" TEXT DEFAULT ''`,`"userName" TEXT DEFAULT ''`,`"storeId" TEXT`,`"storeSlug" TEXT DEFAULT ''`,`"subject" TEXT DEFAULT ''`,`"category" TEXT DEFAULT 'other'`,`"priority" TEXT DEFAULT 'normal'`,`"status" TEXT DEFAULT 'open'`,`"assignedTo" TEXT DEFAULT ''`,`"internalNote" TEXT DEFAULT ''`,`"lastReplyAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 SupportMessage:[`"ticketId" TEXT DEFAULT ''`,`"authorId" TEXT DEFAULT ''`,`"authorEmail" TEXT DEFAULT ''`,`"authorRole" TEXT DEFAULT 'USER'`,`"body" TEXT DEFAULT ''`,`"internal" BOOLEAN DEFAULT false`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 StockAlert:[`"storeId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"variantTitle" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'pending'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"notifiedAt" TIMESTAMP(3)`],
 LoyaltyLedger:[`"storeId" TEXT DEFAULT ''`,`"customerId" TEXT DEFAULT ''`,`"orderId" TEXT`,`"delta" INTEGER DEFAULT 0`,`"balanceAfter" INTEGER DEFAULT 0`,`"reason" TEXT DEFAULT 'adjust'`,`"note" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 PlatformPost:[`"title" TEXT DEFAULT ''`,`"slug" TEXT DEFAULT ''`,`"excerpt" TEXT DEFAULT ''`,`"body" TEXT DEFAULT ''`,`"image" TEXT DEFAULT ''`,`"tags" TEXT DEFAULT ''`,`"published" BOOLEAN DEFAULT false`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Payment:[`"storeId" TEXT DEFAULT ''`,`"planId" TEXT DEFAULT ''`,`"provider" TEXT DEFAULT ''`,`"providerRef" TEXT`,`"providerAltRef" TEXT`,`"manualReference" TEXT DEFAULT ''`,`"amountMinor" INTEGER DEFAULT 0`,`"refundedMinor" INTEGER DEFAULT 0`,`"currency" TEXT DEFAULT 'PKR'`,`"status" TEXT DEFAULT 'pending'`,`"periodStartsAt" TIMESTAMP(3)`,`"periodEndsAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"verifiedAt" TIMESTAMP(3)`],
 Invoice:[`"storeId" TEXT DEFAULT ''`,`"paymentId" TEXT DEFAULT ''`,`"number" TEXT DEFAULT ''`,`"planId" TEXT DEFAULT ''`,`"amountMinor" INTEGER DEFAULT 0`,`"currency" TEXT DEFAULT 'PKR'`,`"taxMinor" INTEGER DEFAULT 0`,`"periodStartsAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"periodEndsAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"issuedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 CheckoutSession:[`"storeId" TEXT DEFAULT ''`,`"planId" TEXT DEFAULT ''`,`"provider" TEXT DEFAULT ''`,`"providerRef" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'created'`,`"expiresAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 WebhookEvent:[`"provider" TEXT DEFAULT ''`,`"providerEventId" TEXT DEFAULT ''`,`"type" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'processing'`,`"attempts" INTEGER DEFAULT 0`,`"processedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 AuditLog:[`"actorType" TEXT DEFAULT ''`,`"actorId" TEXT`,`"storeId" TEXT`,`"action" TEXT DEFAULT ''`,`"detail" TEXT`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 RateLimitBucket:[`"keyHash" TEXT DEFAULT ''`,`"windowStart" INTEGER DEFAULT 0`,`"count" INTEGER DEFAULT 0`,`"expiresAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 StorePaymentConnection:[`"storeId" TEXT DEFAULT ''`,`"provider" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'ready'`,`"mode" TEXT DEFAULT 'live'`,`"encryptedCredentials" TEXT DEFAULT ''`,`"publicLabel" TEXT DEFAULT ''`,`"lastVerifiedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 UploadedImage:[`"storeId" TEXT DEFAULT ''`,`"mime" TEXT DEFAULT ''`,`"ext" TEXT DEFAULT ''`,`"size" INTEGER DEFAULT 0`,`"data" BYTEA DEFAULT ''::bytea`,`"status" TEXT DEFAULT 'ready'`,`"storage" TEXT DEFAULT 'db'`,`"url" TEXT DEFAULT ''`,`"width" INTEGER`,`"height" INTEGER`,`"sha256" TEXT DEFAULT ''`,`"quarantineReason" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 StoreEmailConnection:[`"storeId" TEXT DEFAULT ''`,`"provider" TEXT DEFAULT 'gmail'`,`"host" TEXT DEFAULT 'smtp.gmail.com'`,`"port" INTEGER DEFAULT 587`,`"username" TEXT DEFAULT ''`,`"fromEmail" TEXT DEFAULT ''`,`"fromName" TEXT DEFAULT ''`,`"replyTo" TEXT DEFAULT ''`,`"encryptedPassword" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'connected'`,`"alerts" TEXT DEFAULT '{}'`,`"lastVerifiedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 EmailLog:[`"storeId" TEXT`,`"templateKey" TEXT DEFAULT ''`,`"toEmail" TEXT DEFAULT ''`,`"subject" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'sent'`,`"error" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Company:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"phone" TEXT DEFAULT ''`,`"taxId" TEXT DEFAULT ''`,`"paymentTermsDays" INTEGER DEFAULT 0`,`"priceListId" TEXT`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 PriceList:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"percentOff" DOUBLE PRECISION DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 PriceListItem:[`"priceListId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"price" DOUBLE PRECISION DEFAULT 0`],
 EmailSuppression:[`"storeId" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"reason" TEXT DEFAULT 'manual'`,`"source" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 CourierBooking:[`"storeId" TEXT DEFAULT ''`,`"orderId" TEXT DEFAULT ''`,`"courier" TEXT DEFAULT 'other'`,`"trackingNumber" TEXT DEFAULT ''`,`"trackingUrl" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'booked'`,`"codAmount" DOUBLE PRECISION DEFAULT 0`,`"fee" DOUBLE PRECISION DEFAULT 0`,`"note" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 ApiKey:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"prefix" TEXT DEFAULT ''`,`"keyHash" TEXT DEFAULT ''`,`"scopes" TEXT DEFAULT '[]'`,`"createdBy" TEXT DEFAULT ''`,`"lastUsedAt" TIMESTAMP(3)`,`"expiresAt" TIMESTAMP(3)`,`"revokedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 ApiIdempotencyKey:[`"storeId" TEXT DEFAULT ''`,`"apiKeyId" TEXT DEFAULT ''`,`"keyHash" TEXT DEFAULT ''`,`"method" TEXT DEFAULT 'POST'`,`"resource" TEXT DEFAULT ''`,`"requestHash" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'in_progress'`,`"responseStatus" INTEGER`,`"responseBody" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"expiresAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 WebhookSubscription:[`"storeId" TEXT DEFAULT ''`,`"url" TEXT DEFAULT ''`,`"secret" TEXT DEFAULT ''`,`"events" TEXT DEFAULT '[]'`,`"active" BOOLEAN DEFAULT true`,`"createdBy" TEXT DEFAULT ''`,`"failureCount" INTEGER DEFAULT 0`,`"lastDeliveredAt" TIMESTAMP(3)`,`"lastFailedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 WebhookDelivery:[`"storeId" TEXT DEFAULT ''`,`"subscriptionId" TEXT DEFAULT ''`,`"event" TEXT DEFAULT ''`,`"payload" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'pending'`,`"attempts" INTEGER DEFAULT 0`,`"nextAttemptAt" TIMESTAMP(3)`,`"lastStatusCode" INTEGER`,`"lastError" TEXT DEFAULT ''`,`"deliveredAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 ReturnCase:[`"storeId" TEXT DEFAULT ''`,`"orderId" TEXT DEFAULT ''`,`"number" TEXT DEFAULT ''`,`"kind" TEXT DEFAULT 'return'`,`"status" TEXT DEFAULT 'requested'`,`"outcome" TEXT DEFAULT 'refund'`,`"reasonCode" TEXT DEFAULT 'other'`,`"reasonNote" TEXT DEFAULT ''`,`"photoUrl" TEXT DEFAULT ''`,`"customerEmail" TEXT DEFAULT ''`,`"customerPhone" TEXT DEFAULT ''`,`"instructions" TEXT DEFAULT ''`,`"declineReason" TEXT DEFAULT ''`,`"returnTracking" TEXT DEFAULT ''`,`"createdBy" TEXT DEFAULT 'customer'`,`"replacementOrderId" TEXT DEFAULT ''`,`"balanceDueMinor" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"decidedAt" TIMESTAMP(3)`,`"receivedAt" TIMESTAMP(3)`,`"completedAt" TIMESTAMP(3)`],
 ReturnLine:[`"caseId" TEXT DEFAULT ''`,`"orderItemId" TEXT DEFAULT ''`,`"productId" TEXT`,`"title" TEXT DEFAULT ''`,`"variant" TEXT DEFAULT ''`,`"qtyRequested" INTEGER DEFAULT 1`,`"qtyReceived" INTEGER DEFAULT 0`,`"qtyRestock" INTEGER DEFAULT 0`,`"qtyDamaged" INTEGER DEFAULT 0`,`"restockedQty" INTEGER DEFAULT 0`,`"unitPaidMinor" INTEGER DEFAULT 0`,`"exchangeProductId" TEXT DEFAULT ''`,`"exchangeVariant" TEXT DEFAULT ''`,`"exchangeQty" INTEGER DEFAULT 0`,`"exchangeUnitMinor" INTEGER DEFAULT 0`],
 Refund:[`"storeId" TEXT DEFAULT ''`,`"orderId" TEXT DEFAULT ''`,`"returnCaseId" TEXT`,`"number" TEXT DEFAULT ''`,`"amountMinor" INTEGER DEFAULT 0`,`"currency" TEXT DEFAULT 'PKR'`,`"method" TEXT DEFAULT 'manual'`,`"status" TEXT DEFAULT 'pending'`,`"provider" TEXT DEFAULT ''`,`"providerRef" TEXT DEFAULT ''`,`"idempotencyKey" TEXT DEFAULT ''`,`"reason" TEXT DEFAULT ''`,`"reasonCode" TEXT DEFAULT 'other'`,`"itemsMinor" INTEGER DEFAULT 0`,`"shippingMinor" INTEGER DEFAULT 0`,`"taxMinor" INTEGER DEFAULT 0`,`"restockingFeeMinor" INTEGER DEFAULT 0`,`"returnShippingFeeMinor" INTEGER DEFAULT 0`,`"giftCardMinor" INTEGER DEFAULT 0`,`"storeCreditCode" TEXT DEFAULT ''`,`"actorEmail" TEXT DEFAULT ''`,`"note" TEXT DEFAULT ''`,`"paidAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 DigitalFile:[`"storeId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"url" TEXT DEFAULT ''`,`"downloadLimit" INTEGER DEFAULT 5`,`"expiryDays" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 DownloadGrant:[`"storeId" TEXT DEFAULT ''`,`"customerId" TEXT`,`"productId" TEXT DEFAULT ''`,`"orderItemId" TEXT DEFAULT ''`,`"downloadsUsed" INTEGER DEFAULT 0`,`"lastDownloadAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"orderId" TEXT DEFAULT ''`,`"assetId" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"tokenHash" TEXT`,`"downloadsLeft" INTEGER`,`"expiresAt" TIMESTAMP(3)`,`"revokedAt" TIMESTAMP(3)`],
 StoreTheme:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT 'Theme'`,`"status" TEXT DEFAULT 'draft'`,`"payload" TEXT DEFAULT '{}'`,`"version" INTEGER DEFAULT 1`,`"publishedAt" TIMESTAMP(3)`,`"createdBy" TEXT DEFAULT ''`,`"updatedBy" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 ThemeSnapshot:[`"storeId" TEXT DEFAULT ''`,`"storeThemeId" TEXT`,`"label" TEXT DEFAULT 'before-publish'`,`"name" TEXT DEFAULT ''`,`"payload" TEXT DEFAULT '{}'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 SavedSection:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT 'My section'`,`"section" TEXT DEFAULT '{}'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 DigitalAsset:[`"storeId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"url" TEXT DEFAULT ''`,`"downloadLimit" INTEGER`,`"expiryDays" INTEGER`,`"active" BOOLEAN DEFAULT true`,`"position" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 BundleItem:[`"storeId" TEXT DEFAULT ''`,`"bundleProductId" TEXT DEFAULT ''`,`"componentProductId" TEXT DEFAULT ''`,`"componentVariantId" TEXT DEFAULT ''`,`"qty" INTEGER DEFAULT 1`,`"position" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 SellingPlan:[`"storeId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"interval" TEXT DEFAULT 'month'`,`"intervalCount" INTEGER DEFAULT 1`,`"discountPercent" DOUBLE PRECISION DEFAULT 0`,`"trialDays" INTEGER DEFAULT 0`,`"minCycles" INTEGER DEFAULT 0`,`"maxCycles" INTEGER`,`"active" BOOLEAN DEFAULT true`,`"position" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 CustomerSubscription:[`"storeId" TEXT DEFAULT ''`,`"customerId" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"variantId" TEXT DEFAULT ''`,`"planId" TEXT DEFAULT ''`,`"quantity" INTEGER DEFAULT 1`,`"unitPrice" DOUBLE PRECISION DEFAULT 0`,`"currency" TEXT DEFAULT 'PKR'`,`"status" TEXT DEFAULT 'pending_payment'`,`"cyclesDone" INTEGER DEFAULT 0`,`"minCycles" INTEGER DEFAULT 0`,`"maxCycles" INTEGER`,`"interval" TEXT DEFAULT 'month'`,`"intervalCount" INTEGER DEFAULT 1`,`"trialEndsAt" TIMESTAMP(3)`,`"nextRenewalAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"cancelAtPeriodEnd" BOOLEAN DEFAULT false`,`"cancelReason" TEXT DEFAULT ''`,`"tokenHash" TEXT DEFAULT ''`,`"lastOrderId" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 SubscriptionRenewal:[`"storeId" TEXT DEFAULT ''`,`"subscriptionId" TEXT DEFAULT ''`,`"cycle" INTEGER DEFAULT 0`,`"orderId" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'created'`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 MembershipPlan:[`"storeId" TEXT DEFAULT ''`,`"name" TEXT DEFAULT ''`,`"description" TEXT DEFAULT ''`,`"price" DOUBLE PRECISION DEFAULT 0`,`"interval" TEXT DEFAULT 'month'`,`"intervalCount" INTEGER DEFAULT 1`,`"discountPercent" DOUBLE PRECISION DEFAULT 0`,`"active" BOOLEAN DEFAULT true`,`"position" INTEGER DEFAULT 0`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 Membership:[`"storeId" TEXT DEFAULT ''`,`"customerId" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"planId" TEXT DEFAULT ''`,`"status" TEXT DEFAULT 'active'`,`"startsAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"endsAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"orderId" TEXT DEFAULT ''`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 PreorderReservation:[`"storeId" TEXT DEFAULT ''`,`"orderId" TEXT DEFAULT ''`,`"orderItemId" TEXT DEFAULT ''`,`"productId" TEXT DEFAULT ''`,`"email" TEXT DEFAULT ''`,`"releaseAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"depositPaid" DOUBLE PRECISION DEFAULT 0`,`"balanceDue" DOUBLE PRECISION DEFAULT 0`,`"currency" TEXT DEFAULT 'PKR'`,`"status" TEXT DEFAULT 'reserved'`,`"notifiedAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
 EmailOutbox:[`"idempotencyKey" TEXT DEFAULT ''`,`"kind" TEXT DEFAULT 'transactional'`,`"storeId" TEXT`,`"toEmail" TEXT DEFAULT ''`,`"subject" TEXT DEFAULT ''`,`"html" TEXT DEFAULT ''`,`"text" TEXT DEFAULT ''`,`"headers" TEXT DEFAULT '{}'`,`"status" TEXT DEFAULT 'pending'`,`"attempts" INTEGER DEFAULT 0`,`"nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"lockedAt" TIMESTAMP(3)`,`"lastError" TEXT DEFAULT ''`,`"sentAt" TIMESTAMP(3)`,`"createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`,`"updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP`],
};
const UNIQUE_INDEXES:[string,string][]=[
 ['User_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email")'],
 ['TrialClaim_emailHash_key','CREATE UNIQUE INDEX IF NOT EXISTS "TrialClaim_emailHash_key" ON "TrialClaim"("emailHash")'],
 ['TrialClaim_ipHash_key','CREATE UNIQUE INDEX IF NOT EXISTS "TrialClaim_ipHash_key" ON "TrialClaim"("ipHash")'],
 ['Store_slug_key','CREATE UNIQUE INDEX IF NOT EXISTS "Store_slug_key" ON "Store"("slug")'],
 ['Staff_storeId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "Staff_storeId_email_key" ON "Staff"("storeId","email")'],
 ['Collection_storeId_slug_key','CREATE UNIQUE INDEX IF NOT EXISTS "Collection_storeId_slug_key" ON "Collection"("storeId","slug")'],
 ['Product_storeId_slug_key','CREATE UNIQUE INDEX IF NOT EXISTS "Product_storeId_slug_key" ON "Product"("storeId","slug")'],
 ['ProductRedirect_storeId_fromSlug_key','CREATE UNIQUE INDEX IF NOT EXISTS "ProductRedirect_storeId_fromSlug_key" ON "ProductRedirect"("storeId","fromSlug")'],
 ['InventoryLevel_variantId_locationId_key','CREATE UNIQUE INDEX IF NOT EXISTS "InventoryLevel_variantId_locationId_key" ON "InventoryLevel"("variantId","locationId")'],
 ['Transfer_storeId_number_key','CREATE UNIQUE INDEX IF NOT EXISTS "Transfer_storeId_number_key" ON "Transfer"("storeId","number")'],
 ['Customer_storeId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "Customer_storeId_email_key" ON "Customer"("storeId","email")'],
 ['CustomerSegment_storeId_name_key','CREATE UNIQUE INDEX IF NOT EXISTS "CustomerSegment_storeId_name_key" ON "CustomerSegment"("storeId","name")'],
 ['Order_posRef_key','CREATE UNIQUE INDEX IF NOT EXISTS "Order_posRef_key" ON "Order"("posRef")'],
 ['Order_number_key','CREATE UNIQUE INDEX IF NOT EXISTS "Order_number_key" ON "Order"("number")'],
 ['Order_storeId_checkoutKey_key','CREATE UNIQUE INDEX IF NOT EXISTS "Order_storeId_checkoutKey_key" ON "Order"("storeId","checkoutKey")'],
 ['Discount_storeId_code_key','CREATE UNIQUE INDEX IF NOT EXISTS "Discount_storeId_code_key" ON "Discount"("storeId","code")'],
 ['GiftCard_storeId_code_key','CREATE UNIQUE INDEX IF NOT EXISTS "GiftCard_storeId_code_key" ON "GiftCard"("storeId","code")'],
 ['Subscriber_storeId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "Subscriber_storeId_email_key" ON "Subscriber"("storeId","email")'],
 ['Page_storeId_slug_key','CREATE UNIQUE INDEX IF NOT EXISTS "Page_storeId_slug_key" ON "Page"("storeId","slug")'],
 ['BlogPost_storeId_slug_key','CREATE UNIQUE INDEX IF NOT EXISTS "BlogPost_storeId_slug_key" ON "BlogPost"("storeId","slug")'],
 ['UrlRedirect_storeId_fromPath_key','CREATE UNIQUE INDEX IF NOT EXISTS "UrlRedirect_storeId_fromPath_key" ON "UrlRedirect"("storeId","fromPath")'],
 ['NotFoundHit_storeId_path_key','CREATE UNIQUE INDEX IF NOT EXISTS "NotFoundHit_storeId_path_key" ON "NotFoundHit"("storeId","path")'],
 ['Plan_name_key','CREATE UNIQUE INDEX IF NOT EXISTS "Plan_name_key" ON "Plan"("name")'],
 ['PlatformSetting_key_key','CREATE UNIQUE INDEX IF NOT EXISTS "PlatformSetting_key_key" ON "PlatformSetting"("key")'],
 ['AbandonedCart_storeId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "AbandonedCart_storeId_email_key" ON "AbandonedCart"("storeId","email")'],
 ['StockAlert_productId_variantId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "StockAlert_productId_variantId_email_key" ON "StockAlert"("productId","variantId","email")'],
 ['PlatformPost_slug_key','CREATE UNIQUE INDEX IF NOT EXISTS "PlatformPost_slug_key" ON "PlatformPost"("slug")'],
 ['Payment_provider_providerRef_key','CREATE UNIQUE INDEX IF NOT EXISTS "Payment_provider_providerRef_key" ON "Payment"("provider","providerRef")'],
 ['Invoice_paymentId_key','CREATE UNIQUE INDEX IF NOT EXISTS "Invoice_paymentId_key" ON "Invoice"("paymentId")'],
 ['Invoice_number_key','CREATE UNIQUE INDEX IF NOT EXISTS "Invoice_number_key" ON "Invoice"("number")'],
 ['CheckoutSession_provider_providerRef_key','CREATE UNIQUE INDEX IF NOT EXISTS "CheckoutSession_provider_providerRef_key" ON "CheckoutSession"("provider","providerRef")'],
 ['WebhookEvent_provider_providerEventId_key','CREATE UNIQUE INDEX IF NOT EXISTS "WebhookEvent_provider_providerEventId_key" ON "WebhookEvent"("provider","providerEventId")'],
 ['StorePaymentConnection_storeId_provider_key','CREATE UNIQUE INDEX IF NOT EXISTS "StorePaymentConnection_storeId_provider_key" ON "StorePaymentConnection"("storeId","provider")'],
 ['StoreEmailConnection_storeId_key','CREATE UNIQUE INDEX IF NOT EXISTS "StoreEmailConnection_storeId_key" ON "StoreEmailConnection"("storeId")'],
 ['PriceListItem_priceListId_productId_key','CREATE UNIQUE INDEX IF NOT EXISTS "PriceListItem_priceListId_productId_key" ON "PriceListItem"("priceListId","productId")'],
 ['EmailSuppression_storeId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "EmailSuppression_storeId_email_key" ON "EmailSuppression"("storeId","email")'],
 ['ApiKey_keyHash_key','CREATE UNIQUE INDEX IF NOT EXISTS "ApiKey_keyHash_key" ON "ApiKey"("keyHash")'],
 ['ApiIdempotencyKey_store_key_key','CREATE UNIQUE INDEX IF NOT EXISTS "ApiIdempotencyKey_store_key_key" ON "ApiIdempotencyKey"("storeId","apiKeyId","keyHash")'],
 ['ReturnCase_storeId_number_key','CREATE UNIQUE INDEX IF NOT EXISTS "ReturnCase_storeId_number_key" ON "ReturnCase"("storeId","number")'],
 ['Refund_idempotencyKey_key','CREATE UNIQUE INDEX IF NOT EXISTS "Refund_idempotencyKey_key" ON "Refund"("idempotencyKey")'],
 ['DigitalFile_productId_key','CREATE UNIQUE INDEX IF NOT EXISTS "DigitalFile_productId_key" ON "DigitalFile"("productId")'],
 ['DownloadGrant_tokenHash_key','CREATE UNIQUE INDEX IF NOT EXISTS "DownloadGrant_tokenHash_key" ON "DownloadGrant"("tokenHash")'],
 ['DownloadGrant_orderItemId_assetId_key','CREATE UNIQUE INDEX IF NOT EXISTS "DownloadGrant_orderItemId_assetId_key" ON "DownloadGrant"("orderItemId","assetId")'],
 ['BundleItem_bundleProductId_componentProductId_componentVariantId_key','CREATE UNIQUE INDEX IF NOT EXISTS "BundleItem_bundleProductId_componentProductId_componentVariantId_key" ON "BundleItem"("bundleProductId","componentProductId","componentVariantId")'],
 ['SubscriptionRenewal_subscriptionId_cycle_key','CREATE UNIQUE INDEX IF NOT EXISTS "SubscriptionRenewal_subscriptionId_cycle_key" ON "SubscriptionRenewal"("subscriptionId","cycle")'],
 ['Membership_storeId_email_planId_key','CREATE UNIQUE INDEX IF NOT EXISTS "Membership_storeId_email_planId_key" ON "Membership"("storeId","email","planId")'],
 ['EmailOutbox_idempotencyKey_key','CREATE UNIQUE INDEX IF NOT EXISTS "EmailOutbox_idempotencyKey_key" ON "EmailOutbox"("idempotencyKey")'],
 ['PreorderReservation_orderId_productId_email_key','CREATE UNIQUE INDEX IF NOT EXISTS "PreorderReservation_orderId_productId_email_key" ON "PreorderReservation"("orderId","productId","email")'],
];

// Models whose primary key is not an `id` column: missing-table creation
// uses that column as PK instead of adding a spurious id.
const PRIMARY_KEY:Record<string,string>={OtpVerifyBudget:'keyHash'};

let ready:Promise<void>|null=null;
let failedUntil=0;
export function ensureDashboardSchema():Promise<void>{
 if(!ready&&Date.now()<failedUntil)return Promise.reject(new Error('dashboard schema ensure in failure cooldown'));
 if(!ready)ready=(async()=>{
  const [colRows,idxRows]=await Promise.all([
   prisma.$queryRawUnsafe<{table_name:string;column_name:string}[]>(
    `SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'`),
   prisma.$queryRawUnsafe<{indexname:string}[]>(
    `SELECT indexname FROM pg_indexes WHERE schemaname='public'`).catch(()=>[] as {indexname:string}[]),
  ]);
  const have=new Map<string,Set<string>>();
  for(const r of colRows){
   if(!have.has(r.table_name))have.set(r.table_name,new Set());
   have.get(r.table_name)!.add(r.column_name);
  }
  const haveIdx=new Set(idxRows.map(r=>r.indexname));
  // Two phases: tables/columns FIRST, unique indexes after. Running
  // them in one parallel pool let a CREATE UNIQUE INDEX race the
  // CREATE TABLE / ADD COLUMN it depends on — the index failed, the
  // whole ensure threw into a 60s cooldown, and the unique constraint
  // (the integrity guarantee) stayed missing until a later request.
  const jobs:(()=>Promise<void>)[]=[];
  const indexJobs:(()=>Promise<void>)[]=[];
  for(const [table,cols] of Object.entries(COLUMNS)){
   const existing=have.get(table);
   if(!existing){
    const pk=PRIMARY_KEY[table];
    const defs=pk?cols.map(c=>c.startsWith(`"${pk}"`)?`"${pk}" TEXT NOT NULL PRIMARY KEY`:c):cols;
    jobs.push(async()=>{await prisma.$executeRawUnsafe(
     `CREATE TABLE IF NOT EXISTS "${table}" (${pk?'':`"id" TEXT NOT NULL PRIMARY KEY${defs.length?', ':''}`}${defs.join(', ')})`)});
   }else{
    const missing=cols.filter(c=>!existing.has(c.slice(1,c.indexOf('"',1))));
    if(missing.length)jobs.push(async()=>{await prisma.$executeRawUnsafe(
     `ALTER TABLE "${table}" `+missing.map(c=>'ADD COLUMN IF NOT EXISTS '+c).join(', '))});
   }
  }
  for(const [idx,ddl] of UNIQUE_INDEXES)
   if(!haveIdx.has(idx))indexJobs.push(async()=>{await prisma.$executeRawUnsafe(ddl)});
  if(!jobs.length&&!indexJobs.length)return;
  let failed=0;
  for(const phase of [jobs,indexJobs])
   for(let i=0;i<phase.length;i+=6){
    const results=await Promise.allSettled(phase.slice(i,i+6).map(j=>j()));
    for(const r of results)if(r.status==='rejected'){
     failed++;console.error('[dashboard-schema] DDL failed:',r.reason instanceof Error?r.reason.message:r.reason);}
   }
  if(failed)throw new Error(`dashboard-schema: ${failed} DDL statement(s) failed`);
 })().catch(e=>{ready=null;failedUntil=Date.now()+60_000;throw e});
 return ready;
}

/** Best-effort variant for read paths: log and continue instead of
 *  failing the page on a DDL problem; retried on the next request. */
export async function ensureDashboardSchemaSafe(context:string):Promise<void>{
 try{await ensureDashboardSchema()}
 catch(e){console.error(`[dashboard-schema] ensure failed (${context}):`,e instanceof Error?e.message:e)}
}
