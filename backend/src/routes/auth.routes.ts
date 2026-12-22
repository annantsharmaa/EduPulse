import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate';
import { registerSchema, loginSchema } from '../validators/auth.validator';
import { authenticate,authorize } from '../middleware/auth.middleware';

const router=Router(),controller=new AuthController();
const loginLimit=rateLimit({windowMs:15*60*1000,max:20,standardHeaders:true,legacyHeaders:false,message:{success:false,message:'Too many login attempts'}});
router.post('/register',authenticate,authorize('ADMIN'),validate(registerSchema),controller.register);
router.post('/login',loginLimit,validate(loginSchema),controller.login);
router.post('/refresh-token',controller.refreshToken);
router.post('/logout',authenticate,controller.logout);
router.get('/profile',authenticate,controller.getProfile);
export default router;
