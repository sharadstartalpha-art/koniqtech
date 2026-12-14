-- DropForeignKey
ALTER TABLE "DispatchJob" DROP CONSTRAINT "DispatchJob_dispatchBoardId_fkey";

-- DropForeignKey
ALTER TABLE "DispatchJob" DROP CONSTRAINT "DispatchJob_jobId_fkey";

-- DropForeignKey
ALTER TABLE "DispatchJob" DROP CONSTRAINT "DispatchJob_technicianId_fkey";

-- AlterTable
ALTER TABLE "DispatchJob" ALTER COLUMN "priority" SET DEFAULT 'medium',
ALTER COLUMN "status" SET DEFAULT 'scheduled';

-- CreateIndex
CREATE INDEX "CrewMember_orgId_idx" ON "CrewMember"("orgId");

-- CreateIndex
CREATE INDEX "CrewMember_orgId_active_idx" ON "CrewMember"("orgId", "active");

-- CreateIndex
CREATE INDEX "DispatchJob_dispatchBoardId_idx" ON "DispatchJob"("dispatchBoardId");

-- CreateIndex
CREATE INDEX "DispatchJob_jobId_idx" ON "DispatchJob"("jobId");

-- CreateIndex
CREATE INDEX "DispatchJob_technicianId_idx" ON "DispatchJob"("technicianId");

-- CreateIndex
CREATE INDEX "DispatchJob_vehicleId_idx" ON "DispatchJob"("vehicleId");

-- AddForeignKey
ALTER TABLE "DispatchJob" ADD CONSTRAINT "DispatchJob_dispatchBoardId_fkey" FOREIGN KEY ("dispatchBoardId") REFERENCES "DispatchBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchJob" ADD CONSTRAINT "DispatchJob_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchJob" ADD CONSTRAINT "DispatchJob_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "CrewMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
