/*
  Warnings:

  - A unique constraint covering the columns `[executionAttemptId]` on the table `AiApproval` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "AiApprovalExecutionStatus" AS ENUM ('not_started', 'running', 'succeeded', 'failed');

-- AlterTable
ALTER TABLE "AiApproval" ADD COLUMN     "executionAttemptId" TEXT,
ADD COLUMN     "executionCompletedAt" TIMESTAMP(3),
ADD COLUMN     "executionError" TEXT,
ADD COLUMN     "executionResult" JSONB,
ADD COLUMN     "executionStartedAt" TIMESTAMP(3),
ADD COLUMN     "executionStatus" "AiApprovalExecutionStatus" NOT NULL DEFAULT 'not_started';

-- CreateIndex
CREATE UNIQUE INDEX "AiApproval_executionAttemptId_key" ON "AiApproval"("executionAttemptId");

-- CreateIndex
CREATE INDEX "AiApproval_orgId_executionStatus_idx" ON "AiApproval"("orgId", "executionStatus");
