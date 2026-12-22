'use strict';

// Runs after successful migration using the database owner connection,
// never from the API. Constants only; no user input enters raw SQL.
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  await prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(`
      DO $$
      DECLARE t record;
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edupulse_app' AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication) THEN
          RAISE EXCEPTION 'restricted runtime role is missing or incorrectly privileged';
        END IF;
        FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
        LOOP
          EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO edupulse_app', t.tablename);
        END LOOP;
      END $$`);
    await tx.$executeRawUnsafe('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO edupulse_app');
    await tx.$executeRawUnsafe('REVOKE ALL ON TABLE public._prisma_migrations FROM edupulse_app');
  });
  console.log('Restricted API database privileges reconciled.');
}
main().catch(() => {
  console.error('Runtime database grants failed. Check production role initialization and migration permissions.');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
