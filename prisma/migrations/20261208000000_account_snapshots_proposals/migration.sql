-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('PENDING', 'APPLIED', 'REJECTED', 'FAILED');

-- AlterEnum
ALTER TYPE "AdminAction" ADD VALUE 'TEST';

-- CreateTable
CREATE TABLE "AdminSnapshot" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminProposal" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "resourceId" TEXT,
    "action" "AdminAction" NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "payload" JSONB,
    "reason" TEXT NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "AdminProposal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminSnapshot_connectionId_createdAt_idx" ON "AdminSnapshot"("connectionId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminProposal_connectionId_status_createdAt_idx" ON "AdminProposal"("connectionId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminSnapshot" ADD CONSTRAINT "AdminSnapshot_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminSnapshot" ADD CONSTRAINT "AdminSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminProposal" ADD CONSTRAINT "AdminProposal_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminProposal" ADD CONSTRAINT "AdminProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

