ALTER TABLE "UserSettings" ADD COLUMN "workConnectionId" TEXT;
ALTER TABLE "AdminProposal" ADD COLUMN "ticketSubdomain" TEXT;

CREATE TABLE "OrgLink" (
    "id" TEXT NOT NULL,
    "sourceConnectionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "organizationName" TEXT NOT NULL,
    "targetConnectionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrgLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrgLink_sourceConnectionId_organizationId_key" ON "OrgLink"("sourceConnectionId", "organizationId");
ALTER TABLE "OrgLink" ADD CONSTRAINT "OrgLink_sourceConnectionId_fkey" FOREIGN KEY ("sourceConnectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrgLink" ADD CONSTRAINT "OrgLink_targetConnectionId_fkey" FOREIGN KEY ("targetConnectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
