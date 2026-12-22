import { prisma } from '../config/database';
import { getRedis } from '../config/redis';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'crypto';
import { config } from '../config';
import { AppError } from '../utils/error';

const issuer = 'edupulse';
const audience = 'edupulse-api';
export const publicUser = {id:true,email:true,firstName:true,lastName:true,role:true,isActive:true} as const;
const seconds = (v:string) => Number(v.slice(0,-1))*({s:1,m:60,h:3600,d:86400}[v.slice(-1)]!);
export const refreshSeconds = seconds(config.jwt.refreshExpiry);
const accessSeconds = seconds(config.jwt.accessExpiry);
const hash = (x:string) => createHash('sha256').update(x).digest('hex');
const sessionKey = (id:string) => 'session:'+id;
export const clearSession = async (sid:string) => getRedis().del(sessionKey(sid));
export const sessionMatches = async (sid:string, sub:string) => {
  const value=await getRedis().get(sessionKey(sid));
  return value?.startsWith(sub+':') === true;
};
function accessToken(user:{id:string},sid:string) {
  return jwt.sign({sub:user.id,sid,typ:'access'},config.jwt.accessSecret,{algorithm:'HS256',expiresIn:accessSeconds,issuer,audience});
}
function mintRefresh(sub:string,sid:string) {
  return jwt.sign({sub,sid,typ:'refresh',jti:randomUUID()},config.jwt.refreshSecret,{algorithm:'HS256',expiresIn:refreshSeconds,issuer,audience});
}
export function verifyToken(token:string,kind:'access'|'refresh') {
  try {
    const decoded=jwt.verify(token,kind==='access'?config.jwt.accessSecret:config.jwt.refreshSecret,{algorithms:['HS256'],issuer,audience});
    if(typeof decoded==='string'||decoded.typ!==kind||typeof decoded.sub!=='string'||typeof decoded.sid!=='string') throw new Error('Invalid claims');
    return {sub:decoded.sub,sid:decoded.sid};
  } catch { throw new AppError('Invalid or expired token',401); }
}

export class AuthService {
  async register(data:any) {
    if(data.role!=='STUDENT') throw new AppError('Only student provisioning is supported',400);
    const department=await prisma.department.findUnique({where:{id:data.departmentId},select:{id:true}});
    if(!department) throw new AppError('Unknown department',400);
    return prisma.user.create({data:{
      email:data.email,passwordHash:await bcrypt.hash(data.password,12),
      firstName:data.firstName,lastName:data.lastName,role:'STUDENT',isVerified:false,
      student:{create:{rollNumber:data.rollNumber,departmentId:data.departmentId,semester:data.semester,admissionYear:data.admissionYear,dob:new Date(data.dob)}}
    },select:publicUser});
  }
  async login(email:string,password:string) {
    const user=await prisma.user.findUnique({where:{email},select:{...publicUser,passwordHash:true}});
    if(!user||!user.isActive||!await bcrypt.compare(password,user.passwordHash)) throw new AppError('Invalid credentials',401);
    const sid=randomUUID(), refreshToken=mintRefresh(user.id,sid);
    await prisma.user.update({where:{id:user.id},data:{lastLogin:new Date()}});
    await getRedis().set(sessionKey(sid),user.id+':'+hash(refreshToken),'EX',refreshSeconds);
    const {passwordHash,...profile}=user;
    return {user:profile,accessToken:accessToken(user,sid),refreshToken};
  }
  async refreshToken(token:string) {
    if(!token) throw new AppError('Missing refresh token',401);
    const {sub,sid}=verifyToken(token,'refresh');
    const user=await prisma.user.findUnique({where:{id:sub},select:publicUser});
    if(!user?.isActive) throw new AppError('Invalid session',401);
    const rotated=mintRefresh(sub,sid);
    const ok=await getRedis().eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]); return 1 else return 0 end",
      1,sessionKey(sid),sub+':'+hash(token),sub+':'+hash(rotated),refreshSeconds);
    if(ok!==1) throw new AppError('Invalid or reused refresh token',401);
    return {user,accessToken:accessToken(user,sid),refreshToken:rotated};
  }
}
