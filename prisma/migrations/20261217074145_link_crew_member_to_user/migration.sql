/*
  Warnings:

  - A unique constraint covering the columns `[userId]` on the table `CrewMember` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "CrewMember" ADD COLUMN     "userId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CrewMember_userId_key" ON "CrewMember"("userId");

-- AddForeignKey
ALTER TABLE "CrewMember" ADD CONSTRAINT "CrewMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
