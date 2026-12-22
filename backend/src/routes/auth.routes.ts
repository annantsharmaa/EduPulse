import { Router } from 'express';

import {z} from 'zod';

import { AuthController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate';
import { registerSchema, loginSchema, changePasswordSchema } from '../validators/auth.validator';
import { authenticate,authenticateSession,authorize } from '../middleware/auth.middleware';

const router=Router(),controller=new AuthController();
router.post('/register',authenticate,authorize('ADMIN'),validate(registerSchema),controller.register);
router.post('/login',validate(loginSchema),controller.login);
const factor=z.string().trim().min(6).max(35);
const reauthPassword=z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72);
router.post('/mfa/verify',validate(z.object({body:z.object({challenge:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:factor}).strict()})),controller.verifyMfa);
router.post('/mfa/setup',authenticateSession,validate(z.object({body:z.object({password:reauthPassword}).strict()})),controller.setupMfa);
router.post('/mfa/enable',authenticateSession,validate(z.object({body:z.object({code:z.string().regex(/^\d{6}$/)}).strict()})),controller.enableMfa);
router.post('/mfa/recovery-codes',authenticateSession,validate(z.object({body:z.object({password:reauthPassword,code:factor}).strict()})),controller.rotateRecovery);
router.post('/mfa/disable',authenticateSession,validate(z.object({body:z.object({password:reauthPassword,code:factor}).strict()})),controller.disableMfa);
router.post('/refresh-token',controller.refreshToken);
router.post('/logout',authenticateSession,controller.logout);
router.post('/logout-all',authenticateSession,controller.logoutAll);
router.post('/password',authenticateSession,validate(changePasswordSchema),controller.changePassword);
router.get('/profile',authenticateSession,controller.getProfile);
export default router;
