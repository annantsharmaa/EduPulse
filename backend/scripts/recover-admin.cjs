'use strict';

// Non-network operator recovery. Requires DB access and explicit confirmation.
// Do not wrap this script in an HTTP endpoint or run it as unattended automation.
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { readFileSync } = require('node:fs');

const usage = 'Usage: node scripts/recover-admin.cjs <existing-admin-email> --confirm-recovery [--reset-mfa]; supply new password via stdin';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be set');
  const [rawEmail, confirmation, resetFlag, ...rest] = process.argv.slice(2);
  if (!rawEmail || confirmation !== '--confirm-recovery' || rest.length ||
      (resetFlag !== undefined && resetFlag !== '--reset-mfa')) throw new Error(usage);
  const email = z.string().trim().toLowerCase().email().max(254).parse(rawEmail);
  const resetMfa = resetFlag === '--reset-mfa';
  const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (/[\r\n]/.test(password) || password.length < 14 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password must be one line, at least 14 characters and at most 72 UTF-8 bytes');
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async tx => {
      const user = await tx.user.findUnique({
        where: { email },
        select: { id: true, role: true, isActive: true, passwordHash: true, mfaEnabled: true },
      });
      if (!user || user.role !== 'ADMIN' || !user.isActive) {
        throw new Error('No active administrator matches the email. No account was changed.');
      }
      if (await bcrypt.compare(password, user.passwordHash)) {
        throw new Error('Choose a new password different from the current password.');
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          sessionVersion: { increment: 1 },
          ...(resetMfa ? { mfaEnabled: false, mfaSecretCipher: null } : {}),
        },
        select: { id: true },
      });
      if (resetMfa) await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({
        // An operator is not the authenticated target user. Record target
        // explicitly without misattributing the operator's action.
        data: {
          userId: null,
          action: 'OPERATOR_ADMIN_RECOVERY',
          entity: 'User',
          entityId: user.id,
          changes: { resetMfa, previouslyMfaEnabled: user.mfaEnabled, sessionsRevoked: true },
        },
        select: { id: true },
      });
    }, { isolationLevel: 'Serializable', timeout: 15000 });
    console.log(resetMfa
      ? 'Administrator password recovered; all sessions revoked. MFA reset; enroll again on next sign-in.'
      : 'Administrator password recovered; all sessions revoked. Existing MFA remains unchanged.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(err => {
  const safe = ['DATABASE_URL must be set', 'Usage:', 'Password must', 'No active administrator', 'Choose a new password']
    .some(prefix => err instanceof Error && err.message.startsWith(prefix));
  console.error(safe ? err.message : 'Administrator recovery failed. Verify the database, schema and account; no successful recovery was recorded.');
  process.exitCode = 1;
});
