-- CreateTable
CREATE TABLE "SalesPartner" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT,
    "partnerType" TEXT NOT NULL DEFAULT 'individual',
    "country" TEXT,
    "city" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerMember" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "memberRole" TEXT NOT NULL DEFAULT 'owner',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerAgreement" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "agreementName" TEXT NOT NULL,
    "compensationType" TEXT NOT NULL DEFAULT 'commission_only',
    "leadGenerationPercent" DECIMAL(7,2),
    "meetingBookingPercent" DECIMAL(7,2),
    "closingPercent" DECIMAL(7,2),
    "recurringPercent" DECIMAL(7,2),
    "fixedAmount" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "commissionBasis" TEXT NOT NULL DEFAULT 'first_payment',
    "commissionDuration" INTEGER,
    "paymentCondition" TEXT NOT NULL DEFAULT 'payment_received',
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'draft',
    "agreementDocumentUrl" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerLead" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "assignedMemberId" TEXT,
    "companyName" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "country" TEXT,
    "city" TEXT,
    "industry" TEXT,
    "source" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "estimatedMonthlyValue" DECIMAL(12,2),
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "notes" TEXT,
    "convertedOrgId" TEXT,
    "convertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerMeeting" (
    "id" TEXT NOT NULL,
    "partnerLeadId" TEXT NOT NULL,
    "scheduledByMemberId" TEXT,
    "meetingDate" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER,
    "meetingLink" TEXT,
    "meetingType" TEXT NOT NULL DEFAULT 'demo',
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "hostName" TEXT,
    "hostEmail" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerCommission" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "partnerLeadId" TEXT,
    "subscriptionPaymentId" TEXT,
    "payoutId" TEXT,
    "commissionType" TEXT NOT NULL DEFAULT 'closing',
    "calculationType" TEXT NOT NULL DEFAULT 'percentage',
    "baseAmount" DECIMAL(12,2) NOT NULL,
    "rate" DECIMAL(7,2),
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "eligibleAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerPayout" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "paymentMethod" TEXT,
    "paymentReference" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SalesPartner_orgId_idx" ON "SalesPartner"("orgId");

-- CreateIndex
CREATE INDEX "SalesPartner_status_idx" ON "SalesPartner"("status");

-- CreateIndex
CREATE INDEX "SalesPartner_country_idx" ON "SalesPartner"("country");

-- CreateIndex
CREATE INDEX "SalesPartner_partnerType_idx" ON "SalesPartner"("partnerType");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerMember_userId_key" ON "PartnerMember"("userId");

-- CreateIndex
CREATE INDEX "PartnerMember_partnerId_idx" ON "PartnerMember"("partnerId");

-- CreateIndex
CREATE INDEX "PartnerMember_status_idx" ON "PartnerMember"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerMember_partnerId_userId_key" ON "PartnerMember"("partnerId", "userId");

-- CreateIndex
CREATE INDEX "PartnerAgreement_partnerId_idx" ON "PartnerAgreement"("partnerId");

-- CreateIndex
CREATE INDEX "PartnerAgreement_status_idx" ON "PartnerAgreement"("status");

-- CreateIndex
CREATE INDEX "PartnerAgreement_effectiveFrom_effectiveTo_idx" ON "PartnerAgreement"("effectiveFrom", "effectiveTo");

-- CreateIndex
CREATE INDEX "PartnerLead_partnerId_idx" ON "PartnerLead"("partnerId");

-- CreateIndex
CREATE INDEX "PartnerLead_assignedMemberId_idx" ON "PartnerLead"("assignedMemberId");

-- CreateIndex
CREATE INDEX "PartnerLead_status_idx" ON "PartnerLead"("status");

-- CreateIndex
CREATE INDEX "PartnerLead_country_idx" ON "PartnerLead"("country");

-- CreateIndex
CREATE INDEX "PartnerLead_email_idx" ON "PartnerLead"("email");

-- CreateIndex
CREATE INDEX "PartnerLead_convertedOrgId_idx" ON "PartnerLead"("convertedOrgId");

-- CreateIndex
CREATE INDEX "PartnerMeeting_partnerLeadId_idx" ON "PartnerMeeting"("partnerLeadId");

-- CreateIndex
CREATE INDEX "PartnerMeeting_scheduledByMemberId_idx" ON "PartnerMeeting"("scheduledByMemberId");

-- CreateIndex
CREATE INDEX "PartnerMeeting_meetingDate_idx" ON "PartnerMeeting"("meetingDate");

-- CreateIndex
CREATE INDEX "PartnerMeeting_status_idx" ON "PartnerMeeting"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerCommission_subscriptionPaymentId_key" ON "PartnerCommission"("subscriptionPaymentId");

-- CreateIndex
CREATE INDEX "PartnerCommission_partnerId_idx" ON "PartnerCommission"("partnerId");

-- CreateIndex
CREATE INDEX "PartnerCommission_partnerLeadId_idx" ON "PartnerCommission"("partnerLeadId");

-- CreateIndex
CREATE INDEX "PartnerCommission_status_idx" ON "PartnerCommission"("status");

-- CreateIndex
CREATE INDEX "PartnerCommission_eligibleAt_idx" ON "PartnerCommission"("eligibleAt");

-- CreateIndex
CREATE INDEX "PartnerCommission_payoutId_idx" ON "PartnerCommission"("payoutId");

-- CreateIndex
CREATE INDEX "PartnerPayout_partnerId_idx" ON "PartnerPayout"("partnerId");

-- CreateIndex
CREATE INDEX "PartnerPayout_status_idx" ON "PartnerPayout"("status");

-- CreateIndex
CREATE INDEX "PartnerPayout_requestedAt_idx" ON "PartnerPayout"("requestedAt");

-- AddForeignKey
ALTER TABLE "SalesPartner" ADD CONSTRAINT "SalesPartner_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMember" ADD CONSTRAINT "PartnerMember_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "SalesPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMember" ADD CONSTRAINT "PartnerMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerAgreement" ADD CONSTRAINT "PartnerAgreement_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "SalesPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerLead" ADD CONSTRAINT "PartnerLead_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "SalesPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerLead" ADD CONSTRAINT "PartnerLead_assignedMemberId_fkey" FOREIGN KEY ("assignedMemberId") REFERENCES "PartnerMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerLead" ADD CONSTRAINT "PartnerLead_convertedOrgId_fkey" FOREIGN KEY ("convertedOrgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMeeting" ADD CONSTRAINT "PartnerMeeting_partnerLeadId_fkey" FOREIGN KEY ("partnerLeadId") REFERENCES "PartnerLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerMeeting" ADD CONSTRAINT "PartnerMeeting_scheduledByMemberId_fkey" FOREIGN KEY ("scheduledByMemberId") REFERENCES "PartnerMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "SalesPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_partnerLeadId_fkey" FOREIGN KEY ("partnerLeadId") REFERENCES "PartnerLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_subscriptionPaymentId_fkey" FOREIGN KEY ("subscriptionPaymentId") REFERENCES "SubscriptionPayment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerCommission" ADD CONSTRAINT "PartnerCommission_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "PartnerPayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerPayout" ADD CONSTRAINT "PartnerPayout_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "SalesPartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
