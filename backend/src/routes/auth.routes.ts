import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {createHash} from 'crypto';
import {getRedis} from '../config/redis';
import { AuthController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate';
import { registerSchema, loginSchema, changePasswordSchema } from '../validators/auth.validator';
import { authenticate,authenticateSession,authorize } from '../middleware/auth.middleware';

const router=Router(),controller=new AuthController();
const loginLimit=rateLimit({windowMs:15*60*1000,max:20,standardHeaders:true,legacyHeaders:false,message:{success:false,message:'Too many login attempts'}});
router.post('/register',authenticate,authenticateSession,authorize('ADMIN'),validate(registerSchema),controller.register);
router.post('/login',loginLimit,validate(loginSchema),async(req,res,next)=>{
  try{
    const key='login-attempt:'+createHash('sha256').update(req.ip+':'+req.body.email).digest('hex');
    const count=await getRedis().eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return n",1,key);
    if(Number(count)>15)return res.status(429).json({success:false,message:'Too many login attempts'});
    next();
  }catch(e){next(e);}
},controller.login);
router.post('/refresh-token',controller.refreshToken);
router.post('/logout',authenticateSession,controller.logout);
router.post('/logout-all',authenticateSession,controller.logoutAll);
router.post('/password',authenticateSession,validate(changePasswordSchema),controller.changePassword);
router.get('/profile',authenticateSession,controller.getProfile);
export default router;
