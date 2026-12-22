CREATE TABLE "discussions" ("id" TEXT NOT NULL,"subjectId" TEXT NOT NULL,"authorId" TEXT NOT NULL,"title" TEXT NOT NULL,"body" TEXT NOT NULL,"archived" BOOLEAN NOT NULL DEFAULT false,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "discussions_pkey" PRIMARY KEY("id"));
CREATE INDEX "discussions_subjectId_createdAt_idx" ON "discussions"("subjectId","createdAt");
ALTER TABLE "discussions" ADD CONSTRAINT "discussions_subjectId_fkey" FOREIGN KEY("subjectId") REFERENCES "subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "discussions" ADD CONSTRAINT "discussions_authorId_fkey" FOREIGN KEY("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "discussion_replies" ("id" TEXT NOT NULL,"discussionId" TEXT NOT NULL,"authorId" TEXT NOT NULL,"body" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "discussion_replies_pkey" PRIMARY KEY("id"));
CREATE INDEX "discussion_replies_discussionId_createdAt_idx" ON "discussion_replies"("discussionId","createdAt");
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_discussionId_fkey" FOREIGN KEY("discussionId") REFERENCES "discussions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discussion_replies" ADD CONSTRAINT "discussion_replies_authorId_fkey" FOREIGN KEY("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
