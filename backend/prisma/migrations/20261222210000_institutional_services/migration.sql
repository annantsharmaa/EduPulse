ALTER TYPE "ComplaintCategory" ADD VALUE 'IT';
ALTER TYPE "ComplaintCategory" ADD VALUE 'LIBRARY';
ALTER TYPE "ComplaintStatus" ADD VALUE 'CANCELLED';
CREATE INDEX "complaints_userId_createdAt_idx" ON "complaints"("userId","createdAt");
CREATE INDEX "complaints_status_createdAt_idx" ON "complaints"("status","createdAt");
CREATE INDEX "complaints_studentId_status_idx" ON "complaints"("studentId","status");
CREATE INDEX "complaints_facultyId_status_idx" ON "complaints"("facultyId","status");

CREATE TABLE "library_books" (
 "id" TEXT PRIMARY KEY,
 "title" TEXT NOT NULL,
 "author" TEXT NOT NULL,
 "isbn" TEXT,
 "category" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "library_books_isbn_key" ON "library_books"("isbn");
CREATE INDEX "library_books_title_id_idx" ON "library_books"("title","id");

CREATE TABLE "library_copies" (
 "id" TEXT PRIMARY KEY,
 "bookId" TEXT NOT NULL REFERENCES "library_books"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "code" TEXT NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT TRUE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "library_copies_code_key" ON "library_copies"("code");
CREATE INDEX "library_copies_bookId_active_idx" ON "library_copies"("bookId","active");

CREATE TABLE "library_loans" (
 "id" TEXT PRIMARY KEY,
 "copyId" TEXT NOT NULL REFERENCES "library_copies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "studentId" TEXT NOT NULL REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "issuedBy" TEXT NOT NULL,
 "dueDate" TIMESTAMP(3) NOT NULL,
 "checkedOutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "returnedAt" TIMESTAMP(3),
 "returnedBy" TEXT,
 CONSTRAINT "library_loan_return_consistency" CHECK (("returnedAt" IS NULL AND "returnedBy" IS NULL) OR ("returnedAt" >= "checkedOutAt" AND "returnedBy" IS NOT NULL))
);
CREATE INDEX "library_loans_studentId_returnedAt_dueDate_idx" ON "library_loans"("studentId","returnedAt","dueDate");
CREATE INDEX "library_loans_copyId_returnedAt_idx" ON "library_loans"("copyId","returnedAt");
CREATE INDEX "library_loans_returnedAt_dueDate_idx" ON "library_loans"("returnedAt","dueDate");
-- Prisma cannot express partial unique indexes. This is the final database guard against double lending.
CREATE UNIQUE INDEX "library_one_open_loan_per_copy" ON "library_loans"("copyId") WHERE "returnedAt" IS NULL;
