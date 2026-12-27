-- CreateEnum
CREATE TYPE "SalesAIAgentStatus" AS ENUM ('draft', 'active', 'paused', 'disabled', 'error');

-- CreateEnum
CREATE TYPE "SalesAIMessageRole" AS ENUM ('system', 'user', 'assistant', 'agent', 'tool');

-- CreateEnum
CREATE TYPE "SalesAITaskStatus" AS ENUM ('queued', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "SalesAIApprovalStatus" AS ENUM ('pending', 'approved', 'rejected', 'expired', 'cancelled');

-- CreateTable
CREATE TABLE "SalesAIWorkspace" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'KoniqTech AI Sales Workforce',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "settings" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAIWorkspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAIAgent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "agentType" TEXT NOT NULL,
    "description" TEXT,
    "emailAddress" TEXT,
    "status" "SalesAIAgentStatus" NOT NULL DEFAULT 'draft',
    "instructions" TEXT NOT NULL,
    "model" TEXT,
    "temperature" DOUBLE PRECISION,
    "maxTokens" INTEGER,
    "dailyTaskLimit" INTEGER NOT NULL DEFAULT 100,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "configuration" JSONB,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAIAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAIIntegration" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "agentId" TEXT,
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

    CONSTRAINT "SalesAIIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAICampaign" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "industries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "channels" TEXT[] DEFAULT ARRAY['email']::TEXT[],
    "dailyProspectTarget" INTEGER NOT NULL DEFAULT 100,
    "qualificationThreshold" INTEGER NOT NULL DEFAULT 70,
    "settings" JSONB,
    "startedAt" TIMESTAMP(3),
    "pausedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAICampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAIConversation" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "agentId" TEXT,
    "title" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "channel" TEXT NOT NULL DEFAULT 'text',
    "context" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAIConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAIMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" "SalesAIMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "agentId" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesAIMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAITask" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "agentId" TEXT,
    "campaignId" TEXT,
    "taskType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "status" "SalesAITaskStatus" NOT NULL DEFAULT 'queued',
    "priority" INTEGER NOT NULL DEFAULT 5,
    "input" JSONB,
    "output" JSONB,
    "error" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAITask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAIApproval" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "taskId" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "actionType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "payload" JSONB,
    "status" "SalesAIApprovalStatus" NOT NULL DEFAULT 'pending',
    "decisionNote" TEXT,
    "expiresAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAIApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAIAuditLog" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorType" TEXT NOT NULL DEFAULT 'system',
    "agentId" TEXT,
    "action" TEXT NOT NULL,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "details" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesAIAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesAIWorkspace_organizationId_key" ON "SalesAIWorkspace"("organizationId");

-- CreateIndex
CREATE INDEX "SalesAIWorkspace_enabled_idx" ON "SalesAIWorkspace"("enabled");

-- CreateIndex
CREATE INDEX "SalesAIAgent_workspaceId_status_idx" ON "SalesAIAgent"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "SalesAIAgent_workspaceId_agentType_idx" ON "SalesAIAgent"("workspaceId", "agentType");

-- CreateIndex
CREATE INDEX "SalesAIAgent_emailAddress_idx" ON "SalesAIAgent"("emailAddress");

-- CreateIndex
CREATE UNIQUE INDEX "SalesAIAgent_workspaceId_slug_key" ON "SalesAIAgent"("workspaceId", "slug");

-- CreateIndex
CREATE INDEX "SalesAIIntegration_workspaceId_integrationType_idx" ON "SalesAIIntegration"("workspaceId", "integrationType");

-- CreateIndex
CREATE INDEX "SalesAIIntegration_workspaceId_status_idx" ON "SalesAIIntegration"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "SalesAIIntegration_agentId_idx" ON "SalesAIIntegration"("agentId");

-- CreateIndex
CREATE INDEX "SalesAICampaign_workspaceId_status_idx" ON "SalesAICampaign"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "SalesAICampaign_workspaceId_createdAt_idx" ON "SalesAICampaign"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAIConversation_workspaceId_createdAt_idx" ON "SalesAIConversation"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAIConversation_ownerUserId_updatedAt_idx" ON "SalesAIConversation"("ownerUserId", "updatedAt");

-- CreateIndex
CREATE INDEX "SalesAIConversation_agentId_idx" ON "SalesAIConversation"("agentId");

-- CreateIndex
CREATE INDEX "SalesAIMessage_conversationId_createdAt_idx" ON "SalesAIMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAITask_workspaceId_status_priority_idx" ON "SalesAITask"("workspaceId", "status", "priority");

-- CreateIndex
CREATE INDEX "SalesAITask_agentId_status_idx" ON "SalesAITask"("agentId", "status");

-- CreateIndex
CREATE INDEX "SalesAITask_campaignId_idx" ON "SalesAITask"("campaignId");

-- CreateIndex
CREATE INDEX "SalesAITask_scheduledAt_idx" ON "SalesAITask"("scheduledAt");

-- CreateIndex
CREATE INDEX "SalesAIApproval_workspaceId_status_createdAt_idx" ON "SalesAIApproval"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAIApproval_requestedById_idx" ON "SalesAIApproval"("requestedById");

-- CreateIndex
CREATE INDEX "SalesAIApproval_decidedById_idx" ON "SalesAIApproval"("decidedById");

-- CreateIndex
CREATE INDEX "SalesAIApproval_taskId_idx" ON "SalesAIApproval"("taskId");

-- CreateIndex
CREATE INDEX "SalesAIAuditLog_workspaceId_createdAt_idx" ON "SalesAIAuditLog"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAIAuditLog_actorUserId_createdAt_idx" ON "SalesAIAuditLog"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAIAuditLog_action_createdAt_idx" ON "SalesAIAuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "SalesAIAuditLog_resourceType_resourceId_idx" ON "SalesAIAuditLog"("resourceType", "resourceId");

-- AddForeignKey
ALTER TABLE "SalesAIWorkspace" ADD CONSTRAINT "SalesAIWorkspace_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIWorkspace" ADD CONSTRAINT "SalesAIWorkspace_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIAgent" ADD CONSTRAINT "SalesAIAgent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIIntegration" ADD CONSTRAINT "SalesAIIntegration_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIIntegration" ADD CONSTRAINT "SalesAIIntegration_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAIAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAICampaign" ADD CONSTRAINT "SalesAICampaign_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIConversation" ADD CONSTRAINT "SalesAIConversation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIConversation" ADD CONSTRAINT "SalesAIConversation_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIConversation" ADD CONSTRAINT "SalesAIConversation_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAIAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIMessage" ADD CONSTRAINT "SalesAIMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "SalesAIConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAITask" ADD CONSTRAINT "SalesAITask_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAITask" ADD CONSTRAINT "SalesAITask_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAIAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAITask" ADD CONSTRAINT "SalesAITask_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "SalesAICampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIApproval" ADD CONSTRAINT "SalesAIApproval_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIApproval" ADD CONSTRAINT "SalesAIApproval_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "SalesAITask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIApproval" ADD CONSTRAINT "SalesAIApproval_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIApproval" ADD CONSTRAINT "SalesAIApproval_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIAuditLog" ADD CONSTRAINT "SalesAIAuditLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "SalesAIWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesAIAuditLog" ADD CONSTRAINT "SalesAIAuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
