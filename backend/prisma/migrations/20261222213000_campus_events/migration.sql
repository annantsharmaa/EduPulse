CREATE TABLE "campus_events" (
 "id" TEXT PRIMARY KEY, "title" TEXT NOT NULL, "description" TEXT NOT NULL,
 "kind" TEXT NOT NULL CHECK ("kind" IN ('EVENT','DEADLINE','HOLIDAY','NOTICE')),
 "startsAt" TIMESTAMP(3) NOT NULL, "endsAt" TIMESTAMP(3) NOT NULL,
 "departmentId" TEXT REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdBy" TEXT NOT NULL, "archived" BOOLEAN NOT NULL DEFAULT FALSE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK ("endsAt" >= "startsAt")
);
CREATE INDEX "campus_events_archived_startsAt_id_idx" ON "campus_events"("archived","startsAt","id");
CREATE INDEX "campus_events_departmentId_archived_startsAt_idx" ON "campus_events"("departmentId","archived","startsAt");
