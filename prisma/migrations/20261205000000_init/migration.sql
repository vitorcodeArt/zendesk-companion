
-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('NOTE', 'SOLUTION', 'STEP');

-- CreateEnum
CREATE TYPE "ZendeskAuthType" AS ENUM ('OAUTH', 'API_TOKEN');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "emailVerified" TIMESTAMP(3),
    "image" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSettings" (
    "userId" TEXT NOT NULL,
    "warnDays" INTEGER NOT NULL DEFAULT 2,
    "criticalDays" INTEGER NOT NULL DEFAULT 4,
    "businessDays" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "UserSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Account" (
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("provider","providerAccountId")
);

-- CreateTable
CREATE TABLE "Session" (
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("identifier","token")
);

-- CreateTable
CREATE TABLE "ZendeskConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subdomain" TEXT NOT NULL,
    "authType" "ZendeskAuthType" NOT NULL DEFAULT 'OAUTH',
    "accessTokenEnc" TEXT,
    "refreshTokenEnc" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "apiEmail" TEXT,
    "apiTokenEnc" TEXT,
    "zendeskUserId" TEXT,
    "zendeskName" TEXT,
    "zendeskEmail" TEXT,
    "zendeskRole" TEXT,
    "needsReconnect" BOOLEAN NOT NULL DEFAULT false,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ZendeskConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackedView" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "zendeskViewId" TEXT NOT NULL,
    "title" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackedView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketCache" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "zendeskTicketId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketNote" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "zendeskTicketId" TEXT NOT NULL,
    "kind" "NoteKind" NOT NULL DEFAULT 'NOTE',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "ZendeskConnection_userId_subdomain_key" ON "ZendeskConnection"("userId", "subdomain");

-- CreateIndex
CREATE UNIQUE INDEX "TrackedView_connectionId_zendeskViewId_key" ON "TrackedView"("connectionId", "zendeskViewId");

-- CreateIndex
CREATE UNIQUE INDEX "TicketCache_connectionId_zendeskTicketId_key" ON "TicketCache"("connectionId", "zendeskTicketId");

-- CreateIndex
CREATE INDEX "TicketNote_connectionId_zendeskTicketId_idx" ON "TicketNote"("connectionId", "zendeskTicketId");

-- AddForeignKey
ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ZendeskConnection" ADD CONSTRAINT "ZendeskConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackedView" ADD CONSTRAINT "TrackedView_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketCache" ADD CONSTRAINT "TicketCache_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketNote" ADD CONSTRAINT "TicketNote_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ZendeskConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

