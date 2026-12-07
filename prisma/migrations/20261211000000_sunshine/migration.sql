CREATE TABLE "SunshineConfig" (
    "connectionId" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "secretEnc" TEXT NOT NULL,
    "appName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SunshineConfig_pkey" PRIMARY KEY ("connectionId")
);
ALTER TABLE "SunshineConfig" ADD CONSTRAINT "SunshineConfig_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
