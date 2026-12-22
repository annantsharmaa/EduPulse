import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { publicUser, profileUser, sessionMatches, verifyToken } from '../services/auth.service';
import { AppError } from '../utils/error';

export const authenticateSession = async (req:Request,_res:Response,next:NextFunction) => {
  try {
    const header=req.headers.authorization;
    if(!header?.startsWith('Bearer ')) throw new AppError('Missing access token',401);
    const {sub,sid}=verifyToken(header.slice(7),'access');
    const user=await prisma.user.findUnique({where:{id:sub},select:{...publicUser,sessionVersion:true}});
    if(!user?.isActive||!await sessionMatches(sid,sub,user.sessionVersion)) throw new AppError('Invalid session',401);
    const {sessionVersion,...profile}=user;
    (req as any).user={...profileUser(profile),sub,sid};
    next();
  } catch(e){next(e);}
};
export const authenticate=(req:Request,res:Response,next:NextFunction)=>authenticateSession(req,res,err=>{
  if(err)return next(err);
  if((req as any).user.mustChangePassword)return next(new AppError('Password change required',403));
  if((req as any).user.mfaRequired)return next(new AppError('Authenticator enrollment required',403));
  next();
});
export const authorize=(...roles:string[])=>(req:Request,_res:Response,next:NextFunction)=>{
  if(!roles.includes((req as any).user?.role)) return next(new AppError('Forbidden',403));
  next();
};
