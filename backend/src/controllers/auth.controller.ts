import { Request, Response, NextFunction } from 'express';
import { AuthService, clearSession, refreshSeconds } from '../services/auth.service';
import { config } from '../config';
import { AppError } from '../utils/error';
import {reserveLoginAttempt,releaseLoginAttempt} from '../middleware/throttle';
import {startMfaSetup,finishMfaSetup,rotateRecoveryCodes,disableMfa} from '../services/mfa.service';
const authService=new AuthService();
const cookieOptions={httpOnly:true,secure:config.nodeEnv==='production',sameSite:'strict' as const,path:'/api/v1/auth'};
const refreshCookie=(req:Request) => {
  const value=req.headers.cookie?.split(';').find(part=>part.trim().startsWith('edu_refresh='));
  try{return value?decodeURIComponent(value.trim().slice('edu_refresh='.length)):'';}catch{return '';}
};
const browserOrigin=(req:Request)=>{
  if(req.headers.origin&&req.headers.origin!==config.frontendUrl) throw new AppError('Invalid request origin',403);
};
export class AuthController {
  async register(req:Request,res:Response,next:NextFunction) {
    try{res.status(201).json({success:true,data:await authService.register(req.body,(req as any).user.id)});}catch(e){next(e);}
  }
  async login(req:Request,res:Response,next:NextFunction) {
    try{
      browserOrigin(req);
      const {email,password}=req.body;
      if(!await reserveLoginAttempt(email,req.ip)){res.setHeader('Retry-After','900');return res.status(429).json({success:false,message:'Too many unsuccessful sign-in attempts; retry later'});}
      let result;try{result=await authService.login(email,password);}catch(e){if(!(e instanceof AppError&&e.statusCode===401))await releaseLoginAttempt(email,req.ip);throw e;}
      await releaseLoginAttempt(email,req.ip);
      if('requiresMfa' in result)return res.clearCookie('edu_refresh',cookieOptions).status(202).json({success:true,data:result});
      const {refreshToken,...data}=result;
      res.cookie('edu_refresh',refreshToken,{...cookieOptions,maxAge:refreshSeconds*1000});
      res.json({success:true,data});
    }catch(e){next(e);}
  }
  async verifyMfa(req:Request,res:Response,next:NextFunction){
    try{browserOrigin(req);const {refreshToken,...data}=await authService.verifyMfa(req.body.challenge,req.body.code);res.cookie('edu_refresh',refreshToken,{...cookieOptions,maxAge:refreshSeconds*1000});res.json({success:true,data});}catch(e){next(e);}
  }
  async setupMfa(req:Request,res:Response,next:NextFunction){
    try{browserOrigin(req);const actor=(req as any).user;res.json({success:true,data:await startMfaSetup(actor.id,actor.sid,req.body.password)});}catch(e){next(e);}
  }
  async enableMfa(req:Request,res:Response,next:NextFunction){
    try{browserOrigin(req);const actor=(req as any).user;const recoveryCodes=await finishMfaSetup(actor.id,actor.sid,req.body.code);res.clearCookie('edu_refresh',cookieOptions).json({success:true,data:{recoveryCodes}});}catch(e){next(e);}
  }
  async rotateRecovery(req:Request,res:Response,next:NextFunction){
    try{browserOrigin(req);const recoveryCodes=await rotateRecoveryCodes((req as any).user.id,req.body.password,req.body.code);res.clearCookie('edu_refresh',cookieOptions).json({success:true,data:{recoveryCodes}});}catch(e){next(e);}
  }
  async disableMfa(req:Request,res:Response,next:NextFunction){
    try{browserOrigin(req);await disableMfa((req as any).user.id,req.body.password,req.body.code);res.clearCookie('edu_refresh',cookieOptions).json({success:true,message:'Authenticator disabled; sign in again'});}catch(e){next(e);}
  }
  async refreshToken(req:Request,res:Response,next:NextFunction) {
    try{
      browserOrigin(req);
      const {refreshToken,...data}=await authService.refreshToken(refreshCookie(req));
      res.cookie('edu_refresh',refreshToken,{...cookieOptions,maxAge:refreshSeconds*1000});
      res.json({success:true,data});
    }catch(e){next(e);}
  }
  async logout(req:Request,res:Response,next:NextFunction) {
    try{
      browserOrigin(req);await clearSession((req as any).user.sid);
      res.clearCookie('edu_refresh',cookieOptions).json({success:true,message:'Logged out'});
    }catch(e){next(e);}
  }
  async logoutAll(req:Request,res:Response,next:NextFunction) {
    try{browserOrigin(req);await authService.logoutAll((req as any).user.id);res.clearCookie('edu_refresh',cookieOptions).json({success:true,message:'All sessions revoked'});}catch(e){next(e);}
  }
  async changePassword(req:Request,res:Response,next:NextFunction) {
    try{
      browserOrigin(req);await authService.changePassword((req as any).user.id,req.body.currentPassword,req.body.newPassword);
      res.clearCookie('edu_refresh',cookieOptions).json({success:true,message:'Password changed. Sign in again.'});
    }catch(e){next(e);}
  }
  async getProfile(req:Request,res:Response) {
    const {sid,sub,...user}=(req as any).user;
    res.json({success:true,data:user});
  }
}
