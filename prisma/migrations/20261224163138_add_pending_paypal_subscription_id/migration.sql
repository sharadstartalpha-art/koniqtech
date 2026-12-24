/*
  Warnings:

  - A unique constraint covering the columns `[pendingExternalId]` on the table `Subscription` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "pendingExternalId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_pendingExternalId_key" ON "Subscription"("pendingExternalId");
