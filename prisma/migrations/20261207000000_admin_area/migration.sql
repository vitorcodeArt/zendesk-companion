-- CreateEnum
CREATE TYPE "AdminAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'REORDER', 'BULK');

-- CreateEnum
CREATE TYPE "AdminChangeStatus" AS ENUM ('SUCCESS', 'FAILED');

-- AlterTable
ALTER TABLE "ZendeskConnection" ADD COLUMN     "adminReadOnly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isAdminConnection" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "oauthClientId" TEXT,
ADD COLUMN     "oauthClientSecretEnc" TEXT;

-- CreateTable
CREATE TABLE "AdminChange" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "resourceId" TEXT,
    "action" "AdminAction" NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "status" "AdminChangeStatus" NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminChange_connectionId_createdAt_idx" ON "AdminChange"("connectionId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminChange_userId_createdAt_idx" ON "AdminChange"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminChange" ADD CONSTRAINT "AdminChange_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminChange" ADD CONSTRAINT "AdminChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

