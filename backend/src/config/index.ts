import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRY: z.string().regex(/^[1-9]\d*[smhd]$/).default('15m'),
  JWT_REFRESH_EXPIRY: z.string().regex(/^[1-9]\d*[smhd]$/).default('7d'),
  JWT_SESSION_MAX_AGE: z.string().regex(/^[1-9]\d*[smhd]$/).default('30d'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MFA_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/).optional(),
  MFA_REQUIRED_ROLES: z.string().default(''),
  TRUST_PROXY: z.enum(['0','1']).default('0'),
  INSTITUTION_TIMEZONE: z.string().default('Asia/Kolkata'),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_PUBLIC_MAX_REQUESTS: z.coerce.number().int().min(100).max(100000).default(1000),
  LOGIN_IP_FAILURE_LIMIT: z.coerce.number().int().min(30).max(5000).default(100),
});

const env = envSchema.parse(process.env);
if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) throw new Error('Use different access and refresh secrets');
if (env.NODE_ENV === 'production' && [env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET].some(s => /your-|example|change.me/i.test(s))) throw new Error('Replace example JWT secrets before production');

const origin = new URL(env.FRONTEND_URL);
if (origin.origin !== env.FRONTEND_URL) throw new Error('FRONTEND_URL must be an exact origin without a trailing slash');
if (env.NODE_ENV === 'production' && origin.protocol !== 'https:') throw new Error('Production requires HTTPS FRONTEND_URL');
try { new Intl.DateTimeFormat('en-IN',{timeZone:env.INSTITUTION_TIMEZONE}).format(); } catch { throw new Error('Invalid INSTITUTION_TIMEZONE'); }
const roles=env.MFA_REQUIRED_ROLES.split(',').map(x=>x.trim()).filter(Boolean);
if(roles.some(x=>!['ADMIN','HOD','FACULTY','STUDENT','PARENT'].includes(x))) throw new Error('Invalid MFA_REQUIRED_ROLES');
if((env.NODE_ENV==='production'||roles.length)&&!env.MFA_ENCRYPTION_KEY) throw new Error('MFA_ENCRYPTION_KEY is required');
if(env.MFA_ENCRYPTION_KEY&&[env.JWT_ACCESS_SECRET,env.JWT_REFRESH_SECRET].includes(env.MFA_ENCRYPTION_KEY)) throw new Error('Use a distinct MFA encryption key');
export const config = {
  mfaKey:env.MFA_ENCRYPTION_KEY,
  mfaRequiredRoles:roles,
  trustProxy: Number(env.TRUST_PROXY),
  institutionTimezone: env.INSTITUTION_TIMEZONE,
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  databaseUrl: env.DATABASE_URL,
  redisUrl: env.REDIS_URL,
  jwt: {
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessExpiry: env.JWT_ACCESS_EXPIRY,
    refreshExpiry: env.JWT_REFRESH_EXPIRY,
    sessionMaxAge: env.JWT_SESSION_MAX_AGE,
  },
  email: {
    host: env.SMTP_HOST,
    port: parseInt(env.SMTP_PORT || '587', 10),
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
  },
  frontendUrl: env.FRONTEND_URL,
  rateLimit: {
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
    publicMaxRequests: env.RATE_LIMIT_PUBLIC_MAX_REQUESTS,
    loginIpFailureLimit: env.LOGIN_IP_FAILURE_LIMIT,
  },
};
