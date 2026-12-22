CREATE TABLE "guardian_links" ("id" TEXT NOT NULL,"parentId" TEXT NOT NULL,"studentId" TEXT NOT NULL,"relation" TEXT NOT NULL,"isActive" BOOLEAN NOT NULL DEFAULT true,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "guardian_links_pkey" PRIMARY KEY("id"));
CREATE UNIQUE INDEX "guardian_links_parentId_studentId_key" ON "guardian_links"("parentId","studentId");
CREATE INDEX "guardian_links_studentId_isActive_idx" ON "guardian_links"("studentId","isActive");
ALTER TABLE "guardian_links" ADD CONSTRAINT "guardian_links_parentId_fkey" FOREIGN KEY("parentId") REFERENCES "parents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guardian_links" ADD CONSTRAINT "guardian_links_studentId_fkey" FOREIGN KEY("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "guardian_links"("id","parentId","studentId","relation")
SELECT 'legacy_' || md5("id" || ':' || "studentId"),"id","studentId","relation" FROM "parents";
CREATE TABLE "fee_ledger_events" ("id" TEXT NOT NULL,"feeId" TEXT NOT NULL,"reference" TEXT NOT NULL,"kind" TEXT NOT NULL,"amount" DECIMAL(12,2) NOT NULL,"recordedBy" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "fee_ledger_events_pkey" PRIMARY KEY("id"),CONSTRAINT "fee_event_kind" CHECK("kind" IN ('PAYMENT','REFUND')),CONSTRAINT "fee_event_amount" CHECK("amount">0));
CREATE UNIQUE INDEX "fee_ledger_events_reference_key" ON "fee_ledger_events"("reference");
CREATE INDEX "fee_ledger_events_feeId_createdAt_idx" ON "fee_ledger_events"("feeId","createdAt");
ALTER TABLE "fee_ledger_events" ADD CONSTRAINT "fee_ledger_events_feeId_fkey" FOREIGN KEY("feeId") REFERENCES "fee_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Historical imported transactionId stays intact. Do not invent missing payment
-- or refund references for old rows; new actions create append-only events.
