CREATE TYPE "EmailCategory" AS ENUM ('LEAD_WELCOME', 'BOOKING_CONFIRMATION', 'GENERAL');
CREATE TYPE "EmailDeliveryStatus" AS ENUM ('PENDING', 'RETRYING', 'SENT', 'FAILED');

CREATE TABLE "EmailSettings" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL UNIQUE,
  "smtpHost" TEXT NOT NULL,
  "smtpPort" INTEGER NOT NULL DEFAULT 587,
  "smtpUsername" TEXT NOT NULL,
  "smtpPasswordEncrypted" TEXT NOT NULL,
  "smtpPasswordIv" TEXT NOT NULL,
  "smtpPasswordTag" TEXT NOT NULL,
  "encryptionKeyVersion" INTEGER NOT NULL DEFAULT 1,
  "companyName" TEXT NOT NULL,
  "companyEmail" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailSettings_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EmailSettings_tenantId_isActive_idx" ON "EmailSettings"("tenantId", "isActive");

CREATE TABLE "EmailTemplate" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" "EmailCategory" NOT NULL,
  "subject" TEXT NOT NULL,
  "htmlContent" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailTemplate_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EmailTemplate_tenantId_category_name_key"
    UNIQUE ("tenantId", "category", "name")
);
CREATE INDEX "EmailTemplate_tenantId_isActive_idx" ON "EmailTemplate"("tenantId", "isActive");
CREATE INDEX "EmailTemplate_tenantId_category_isActive_idx" ON "EmailTemplate"("tenantId", "category", "isActive");

CREATE TABLE "EmailLog" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "templateId" TEXT,
  "recipient" TEXT NOT NULL,
  "category" "EmailCategory" NOT NULL,
  "referenceId" TEXT,
  "subject" TEXT NOT NULL,
  "htmlContent" TEXT NOT NULL,
  "status" "EmailDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "nextRetryAt" TIMESTAMP(3),
  "lastError" TEXT,
  "messageId" TEXT,
  "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailLog_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EmailLog_templateId_fkey"
    FOREIGN KEY ("templateId") REFERENCES "EmailTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "EmailLog_tenantId_idempotencyKey_key"
    UNIQUE ("tenantId", "idempotencyKey")
);
CREATE INDEX "EmailLog_tenantId_status_idx" ON "EmailLog"("tenantId", "status");
CREATE INDEX "EmailLog_tenantId_category_createdAt_idx" ON "EmailLog"("tenantId", "category", "createdAt");
CREATE INDEX "EmailLog_tenantId_referenceId_idx" ON "EmailLog"("tenantId", "referenceId");
CREATE INDEX "EmailLog_nextRetryAt_idx" ON "EmailLog"("nextRetryAt");

CREATE TABLE "EmailOutbox" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "logId" TEXT NOT NULL UNIQUE,
  "templateId" TEXT,
  "recipient" TEXT NOT NULL,
  "category" "EmailCategory" NOT NULL,
  "referenceId" TEXT,
  "subject" TEXT NOT NULL,
  "htmlContent" TEXT NOT NULL,
  "status" "EmailDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT,
  "messageId" TEXT,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailOutbox_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EmailOutbox_logId_fkey"
    FOREIGN KEY ("logId") REFERENCES "EmailLog"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EmailOutbox_templateId_fkey"
    FOREIGN KEY ("templateId") REFERENCES "EmailTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "EmailOutbox_tenantId_status_nextAttemptAt_idx" ON "EmailOutbox"("tenantId", "status", "nextAttemptAt");
CREATE INDEX "EmailOutbox_tenantId_category_idx" ON "EmailOutbox"("tenantId", "category");
CREATE INDEX "EmailOutbox_tenantId_referenceId_idx" ON "EmailOutbox"("tenantId", "referenceId");
CREATE INDEX "EmailOutbox_status_nextAttemptAt_idx" ON "EmailOutbox"("status", "nextAttemptAt");
