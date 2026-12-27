-- AlterTable
ALTER TABLE "PartnerMeeting" ADD COLUMN     "presenterUserId" TEXT;

-- CreateTable
CREATE TABLE "AiSalesPartnerConfig" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "aiAgentId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "autonomousProspecting" BOOLEAN NOT NULL DEFAULT true,
    "autonomousOutreach" BOOLEAN NOT NULL DEFAULT true,
    "autonomousFollowUps" BOOLEAN NOT NULL DEFAULT true,
    "autonomousDemoBooking" BOOLEAN NOT NULL DEFAULT true,
    "dailyProspectLimit" INTEGER NOT NULL DEFAULT 50,
    "dailyEmailLimit" INTEGER NOT NULL DEFAULT 30,
    "dailyCallLimit" INTEGER NOT NULL DEFAULT 20,
    "workingHoursStart" TEXT DEFAULT '09:00',
    "workingHoursEnd" TEXT DEFAULT '18:00',
    "workingTimezone" TEXT DEFAULT 'UTC',
    "defaultPresenterUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSalesPartnerConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiSalesPartnerMarket" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "countryCode" TEXT,
    "countryName" TEXT NOT NULL,
    "region" TEXT,
    "industries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSalesPartnerMarket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiSalesPartnerIntegration" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "integrationType" TEXT NOT NULL,
    "accountEmail" TEXT,
    "accountName" TEXT,
    "providerAccountId" TEXT,
    "accessTokenEncrypted" TEXT,
    "refreshTokenEncrypted" TEXT,
    "secretEncrypted" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'disconnected',
    "metadata" JSONB,
    "connectedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSalesPartnerIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerMeetingPresenterHistory" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "presenterUserId" TEXT,
    "changedByUserId" TEXT,
    "action" TEXT NOT NULL DEFAULT 'assigned',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerMeetingPresenterHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiSalesPartnerConfig_partnerId_key" ON "AiSalesPartnerConfig"("partnerId");

-- CreateIndex
CREATE UNIQUE INDEX "AiSalesPartnerConfig_aiAgentId_key" ON "AiSalesPartnerConfig"("aiAgentId");

-- CreateIndex
CREATE INDEX "AiSalesPartnerConfig_enabled_idx" ON "AiSalesPartnerConfig"("enabled");

-- CreateIndex
CREATE INDEX "AiSalesPartnerConfig_defaultPresenterUserId_idx" ON "AiSalesPartnerConfig"("defaultPresenterUserId");

-- CreateIndex
CREATE INDEX "AiSalesPartnerMarket_configId_idx" ON "AiSalesPartnerMarket"("configId");

-- CreateIndex
CREATE INDEX "AiSalesPartnerMarket_countryCode_idx" ON "AiSalesPartnerMarket"("countryCode");

-- CreateIndex
CREATE INDEX "AiSalesPartnerMarket_enabled_idx" ON "AiSalesPartnerMarket"("enabled");

-- CreateIndex
CREATE INDEX "AiSalesPartnerIntegration_configId_idx" ON "AiSalesPartnerIntegration"("configId");

-- CreateIndex
CREATE INDEX "AiSalesPartnerIntegration_integrationType_idx" ON "AiSalesPartnerIntegration"("integrationType");

-- CreateIndex
CREATE INDEX "AiSalesPartnerIntegration_status_idx" ON "AiSalesPartnerIntegration"("status");

-- CreateIndex
CREATE INDEX "PartnerMeetingPresenterHistory_meetingId_idx" ON "PartnerMeetingPresenterHistory"("meetingId");

-- CreateIndex
CREATE INDEX "PartnerMeetingPresenterHistory_presenterUserId_idx" ON "PartnerMeetingPresenterHistory"("presenterUserId");

-- CreateIndex
CREATE INDEX "PartnerMeetingPresenterHistory_createdAt_idx" ON "PartnerMeetingPresenterHistory"("createdAt");

-- CreateIndex
CREATE INDEX "PartnerMeeting_presenterUserId_idx" ON "PartnerMeeting"("presenterUserId");

-- AddForeignKey
ALTER TABLE "PartnerMeeting" ADD CONSTRAINT "PartnerMeeting_presenterUserId_fkey" FOREIGN KEY ("presenterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSalesPartnerConfig" ADD CONSTRAINT "AiSalesPartnerConfig_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "SalesPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSalesPartnerConfig" ADD CONSTRAINT "AiSalesPartnerConfig_aiAgentId_fkey" FOREIGN KEY ("aiAgentId") REFERENCES "AiAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSalesPartnerConfig" ADD CONSTRAINT "AiSalesPartnerConfig_defaultPresenterUserId_fkey" FOREIGN KEY ("defaultPresenterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSalesPartnerMarket" ADD CONSTRAINT "AiSalesPartnerMarket_configId_fkey" FOREIGN KEY ("configId") REFERENCES "AiSalesPartnerConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiSalesPartnerIntegration" ADD CONSTRAINT "AiSalesPartnerIntegration_configId_fkey" FOREIGN KEY ("configId") REFERENCES "AiSalesPartnerConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMeetingPresenterHistory" ADD CONSTRAINT "PartnerMeetingPresenterHistory_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "PartnerMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMeetingPresenterHistory" ADD CONSTRAINT "PartnerMeetingPresenterHistory_presenterUserId_fkey" FOREIGN KEY ("presenterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMeetingPresenterHistory" ADD CONSTRAINT "PartnerMeetingPresenterHistory_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
