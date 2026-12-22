import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { publicUser, sessionMatches, verifyToken } from '../services/auth.service';
import { AppError } from '../utils/error';

export const authenticate = async (req:Request,_res:Response,next:NextFunction) => {
  try {
    const header=req.headers.authorization;
    if(!header?.startsWith('Bearer ')) throw new AppError('Missing access token',401);
    const {sub,sid}=verifyToken(header.slice(7),'access');
    if(!await sessionMatches(sid,sub)) throw new AppError('Session expired or revoked',401);
    const user=await prisma.user.findUnique({where:{id:sub},select:publicUser});
    if(!user?.isActive) throw new AppError('Invalid session',401);
    (req as any).user={...user,sub,sid};
    next();
  } catch(e){next(e);}
};
export const authorize=(...roles:string[])=>(req:Request,_res:Response,next:NextFunction)=>{
  if(!roles.includes((req as any).user?.role)) return next(new AppError('Forbidden',403));
  next();
};
