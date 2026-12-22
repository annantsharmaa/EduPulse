import { Request, Response, NextFunction } from 'express';
import { AuthService, clearSession, refreshSeconds } from '../services/auth.service';
import { config } from '../config';
import { AppError } from '../utils/error';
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
    try{res.status(201).json({success:true,data:await authService.register(req.body)});}catch(e){next(e);}
  }
  async login(req:Request,res:Response,next:NextFunction) {
    try{
      browserOrigin(req);
      const {refreshToken,...data}=await authService.login(req.body.email,req.body.password);
      res.cookie('edu_refresh',refreshToken,{...cookieOptions,maxAge:refreshSeconds*1000});
      res.json({success:true,data});
    }catch(e){next(e);}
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
  async getProfile(req:Request,res:Response) {
    const {sid,sub,...user}=(req as any).user;
    res.json({success:true,data:user});
  }
}
