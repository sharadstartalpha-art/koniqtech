-- CreateTable
CREATE TABLE "PartnerLeadActivity" (
    "id" TEXT NOT NULL,
    "partnerLeadId" TEXT NOT NULL,
    "createdByMemberId" TEXT,
    "activityType" TEXT NOT NULL DEFAULT 'note',
    "subject" TEXT,
    "description" TEXT,
    "activityDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextFollowUpAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerLeadActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PartnerLeadActivity_partnerLeadId_idx" ON "PartnerLeadActivity"("partnerLeadId");

-- CreateIndex
CREATE INDEX "PartnerLeadActivity_createdByMemberId_idx" ON "PartnerLeadActivity"("createdByMemberId");

-- CreateIndex
CREATE INDEX "PartnerLeadActivity_activityDate_idx" ON "PartnerLeadActivity"("activityDate");

-- CreateIndex
CREATE INDEX "PartnerLeadActivity_nextFollowUpAt_idx" ON "PartnerLeadActivity"("nextFollowUpAt");

-- AddForeignKey
ALTER TABLE "PartnerLeadActivity" ADD CONSTRAINT "PartnerLeadActivity_partnerLeadId_fkey" FOREIGN KEY ("partnerLeadId") REFERENCES "PartnerLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerLeadActivity" ADD CONSTRAINT "PartnerLeadActivity_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "PartnerMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
