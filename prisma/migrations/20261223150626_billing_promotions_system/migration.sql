-- CreateEnum
CREATE TYPE "BillingPromotionDiscountType" AS ENUM ('percentage', 'fixed_amount');

-- CreateTable
CREATE TABLE "BillingPromotion" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discountType" "BillingPromotionDiscountType" NOT NULL,
    "discountValue" DECIMAL(12,2) NOT NULL,
    "minimumAmount" DECIMAL(12,2),
    "maximumDiscount" DECIMAL(12,2),
    "currency" TEXT,
    "countryCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "eligiblePlans" "SubscriptionPlan"[] DEFAULT ARRAY[]::"SubscriptionPlan"[],
    "eligibleBillingCycles" "BillingCycle"[] DEFAULT ARRAY[]::"BillingCycle"[],
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "perCustomerLimit" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingPromotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingPromotionRedemption" (
    "id" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "paymentReference" TEXT,
    "discountAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'applied',
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingPromotionRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BillingPromotion_code_key" ON "BillingPromotion"("code");

-- CreateIndex
CREATE INDEX "BillingPromotion_active_idx" ON "BillingPromotion"("active");

-- CreateIndex
CREATE INDEX "BillingPromotion_startsAt_expiresAt_idx" ON "BillingPromotion"("startsAt", "expiresAt");

-- CreateIndex
CREATE INDEX "BillingPromotion_code_idx" ON "BillingPromotion"("code");

-- CreateIndex
CREATE INDEX "BillingPromotionRedemption_promotionId_idx" ON "BillingPromotionRedemption"("promotionId");

-- CreateIndex
CREATE INDEX "BillingPromotionRedemption_organizationId_idx" ON "BillingPromotionRedemption"("organizationId");

-- CreateIndex
CREATE INDEX "BillingPromotionRedemption_subscriptionId_idx" ON "BillingPromotionRedemption"("subscriptionId");

-- CreateIndex
CREATE INDEX "BillingPromotionRedemption_redeemedAt_idx" ON "BillingPromotionRedemption"("redeemedAt");

-- CreateIndex
CREATE INDEX "BillingPromotionRedemption_status_idx" ON "BillingPromotionRedemption"("status");

-- AddForeignKey
ALTER TABLE "BillingPromotionRedemption" ADD CONSTRAINT "BillingPromotionRedemption_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "BillingPromotion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
