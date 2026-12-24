-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "pendingAmount" DECIMAL(12,2),
ADD COLUMN     "pendingBillingCycle" "BillingCycle",
ADD COLUMN     "pendingCurrency" TEXT,
ADD COLUMN     "pendingPlan" "SubscriptionPlan";
