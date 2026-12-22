'use strict';

// Password is read from stdin, never a command argument, env var, or log.
// This is first-install provisioning, not a password-reset utility.
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { readFileSync } = require('node:fs');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be set');
  if (process.argv.length !== 5) {
    throw new Error('Usage: node scripts/bootstrap-admin.cjs <email> <first-name> <last-name>; supply password via stdin');
  }
  const [email, firstName, lastName] = z.tuple([
    z.string().trim().toLowerCase().email().max(254),
    z.string().trim().min(1).max(80),
    z.string().trim().min(1).max(80),
  ]).parse(process.argv.slice(2));
  const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (/[\r\n]/.test(password) || password.length < 14 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password must be one line, at least 14 characters and at most 72 UTF-8 bytes');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async tx => {
      if (await tx.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } })) {
        throw new Error('An administrator already exists. This command does not reset or add administrators.');
      }
      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
        throw new Error('That email is already registered; existing accounts are not modified.');
      }
      await tx.user.create({
        data: { email, firstName, lastName, passwordHash, role: 'ADMIN', isActive: true, isVerified: true },
        select: { id: true },
      });
    }, { isolationLevel: 'Serializable' });
    console.log('First administrator created. Sign in through HTTPS.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(err => {
  // Log only safe validation/provisioning messages, never database URLs or secrets.
  const safe = ['DATABASE_URL must be set', 'Usage:', 'Password must', 'An administrator', 'That email'].some(prefix => err.message.startsWith(prefix));
  console.error(safe ? err.message : 'Administrator provisioning failed. Check configuration and database connectivity.');
  process.exitCode = 1;
});
