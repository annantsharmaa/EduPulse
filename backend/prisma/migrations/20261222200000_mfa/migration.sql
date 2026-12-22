ALTER TABLE "users" ADD COLUMN "mfaEnabled" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "mfaSecretCipher" TEXT;
CREATE TABLE "mfa_recovery_codes" ("id" TEXT NOT NULL,"userId" TEXT NOT NULL,"hash" TEXT NOT NULL,"usedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY("id"));
CREATE UNIQUE INDEX "mfa_recovery_codes_userId_hash_key" ON "mfa_recovery_codes"("userId","hash");
ALTER TABLE "mfa_recovery_codes" ADD CONSTRAINT "mfa_recovery_codes_userId_fkey" FOREIGN KEY("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "mfa_secret_required" CHECK (NOT "mfaEnabled" OR "mfaSecretCipher" IS NOT NULL);
