-- CreateTable
CREATE TABLE "CountryPricing" (
    "id" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "countryName" TEXT NOT NULL,
    "region" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "paymentGateway" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CountryPricing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CountryPlanPrice" (
    "id" TEXT NOT NULL,
    "countryPricingId" TEXT NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "billingCycle" "BillingCycle" NOT NULL DEFAULT 'monthly',
    "price" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CountryPlanPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CountryPricing_countryCode_key" ON "CountryPricing"("countryCode");

-- CreateIndex
CREATE INDEX "CountryPricing_region_idx" ON "CountryPricing"("region");

-- CreateIndex
CREATE INDEX "CountryPricing_active_idx" ON "CountryPricing"("active");

-- CreateIndex
CREATE INDEX "CountryPricing_currency_idx" ON "CountryPricing"("currency");

-- CreateIndex
CREATE INDEX "CountryPlanPrice_plan_idx" ON "CountryPlanPrice"("plan");

-- CreateIndex
CREATE INDEX "CountryPlanPrice_active_idx" ON "CountryPlanPrice"("active");

-- CreateIndex
CREATE UNIQUE INDEX "CountryPlanPrice_countryPricingId_plan_billingCycle_key" ON "CountryPlanPrice"("countryPricingId", "plan", "billingCycle");

-- AddForeignKey
ALTER TABLE "CountryPlanPrice" ADD CONSTRAINT "CountryPlanPrice_countryPricingId_fkey" FOREIGN KEY ("countryPricingId") REFERENCES "CountryPricing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
