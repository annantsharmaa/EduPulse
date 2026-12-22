import { prisma } from '../config/database';
import { getRedis } from '../config/redis';
import bcrypt from 'bcryptjs';
import { hashPassword, comparePassword } from './password-work.service';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'crypto';
import { config } from '../config';
import { AppError } from '../utils/error';
import {audit} from './audit.service';
import {requiresEnrollment,startMfaChallenge,consumeMfaChallenge} from './mfa.service';

const issuer = 'edupulse';
const audience = 'edupulse-api';
export const publicUser = {id:true,email:true,firstName:true,lastName:true,role:true,isActive:true,mustChangePassword:true,mfaEnabled:true} as const;
export const profileUser=<T extends {role:string,mfaEnabled:boolean}>(user:T)=>({...user,mfaRequired:requiresEnrollment(user.role,user.mfaEnabled)});
const seconds = (v:string) => Number(v.slice(0,-1))*({s:1,m:60,h:3600,d:86400}[v.slice(-1)]!);
export const refreshSeconds = seconds(config.jwt.refreshExpiry);
const accessSeconds = seconds(config.jwt.accessExpiry);
const sessionMaxSeconds=seconds(config.jwt.sessionMaxAge);
if(accessSeconds>3600||refreshSeconds>30*86400||sessionMaxSeconds>90*86400||sessionMaxSeconds<accessSeconds)throw new Error('Invalid authentication lifetimes');
const hash = (x:string) => createHash('sha256').update(x).digest('hex');
const dummyHash=bcrypt.hashSync('not-a-valid-login-secret',12);
const sessionKey = (id:string) => 'session:'+id;
export const clearSession = async (sid:string) => getRedis().del(sessionKey(sid));
export const sessionMatches = async (sid:string, sub:string, version:number) => {
  const value=await getRedis().get(sessionKey(sid));
  if(!value?.startsWith(sub+':'+version+':'))return false;
  const [, ,absolute]=value.split(':');return Number(absolute)>Math.floor(Date.now()/1000);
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
  async register(data:any,actorId:string) {
    if(data.role!=='STUDENT') throw new AppError('Only student provisioning is supported',400);
    const department=await prisma.department.findUnique({where:{id:data.departmentId},select:{id:true}});
    if(!department) throw new AppError('Unknown department',400);
    const passwordHash=await hashPassword(data.password);
    return prisma.$transaction(async tx=>{const created=await tx.user.create({data:{
      email:data.email,passwordHash,
      firstName:data.firstName,lastName:data.lastName,role:'STUDENT',isVerified:false,mustChangePassword:true,
      student:{create:{rollNumber:data.rollNumber,departmentId:data.departmentId,semester:data.semester,admissionYear:data.admissionYear,dob:new Date(data.dob)}}
    },select:publicUser});
    await audit(tx,actorId,'account.provision','User',created.id,{role:'STUDENT'});return created;});
  }
  async login(email:string,password:string) {
    const user=await prisma.user.findUnique({where:{email},select:{...publicUser,passwordHash:true,sessionVersion:true}});
    const valid=await comparePassword(password,user?.passwordHash??dummyHash);
    if(!user||!user.isActive||!valid) throw new AppError('Invalid credentials',401);
    if(user.mfaEnabled)return {requiresMfa:true as const,challenge:await startMfaChallenge({...user,mfaSecretCipher:null})};
    return this.issueSession(user.id,user.sessionVersion);
  }
  async verifyMfa(challenge:string,code:string) {
    const verified=await consumeMfaChallenge(challenge,code);
    return this.issueSession(verified.id,verified.version);
  }
  private async issueSession(userId:string,version:number) {
    const user=await prisma.user.findUnique({where:{id:userId},select:{...publicUser,sessionVersion:true}});
    if(!user?.isActive||user.sessionVersion!==version)throw new AppError('Account changed; sign in again',401);
    const sid=randomUUID(), refreshToken=mintRefresh(user.id,sid);
    await prisma.user.update({where:{id:user.id},data:{lastLogin:new Date()}});
    const absolute=Math.floor(Date.now()/1000)+sessionMaxSeconds;
    await getRedis().set(sessionKey(sid),user.id+':'+user.sessionVersion+':'+absolute+':'+hash(refreshToken),'EX',Math.min(refreshSeconds,sessionMaxSeconds));
    const {sessionVersion,...profile}=user;
    return {user:profileUser(profile),accessToken:accessToken(user,sid),refreshToken};
  }
  async refreshToken(token:string) {
    if(!token) throw new AppError('Missing refresh token',401);
    const {sub,sid}=verifyToken(token,'refresh');
    const user=await prisma.user.findUnique({where:{id:sub},select:{...publicUser,sessionVersion:true}});
    if(!user?.isActive) throw new AppError('Invalid session',401);
    const stored=await getRedis().get(sessionKey(sid));
    const [storedUser,version,absolute,digest]=stored?.split(':')??[];
    const remaining=Number(absolute)-Math.floor(Date.now()/1000);
    if(storedUser!==sub||version!==String(user.sessionVersion)||digest!==hash(token)||!Number.isSafeInteger(remaining)||remaining<1)throw new AppError('Invalid or expired session',401);
    const rotated=mintRefresh(sub,sid);
    const ok=await getRedis().eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]); return 1 else return 0 end",
      1,sessionKey(sid),stored,sub+':'+user.sessionVersion+':'+absolute+':'+hash(rotated),Math.min(refreshSeconds,remaining));
    if(ok!==1) throw new AppError('Invalid or reused refresh token',401);
    const {sessionVersion,...profile}=user;
    return {user:profileUser(profile),accessToken:accessToken(user,sid),refreshToken:rotated};
  }
  async changePassword(userId:string,current:string,replacement:string) {
    const user=await prisma.user.findUnique({where:{id:userId},select:{passwordHash:true,isActive:true}});
    if(!user?.isActive||!await comparePassword(current,user.passwordHash))throw new AppError('Current password incorrect',400);
    if(await comparePassword(replacement,user.passwordHash))throw new AppError('Choose a different password',400);
    const passwordHash=await hashPassword(replacement);
    await prisma.$transaction(async tx=>{
      const changed=await tx.user.updateMany({where:{id:userId,passwordHash:user.passwordHash,isActive:true},data:{passwordHash,mustChangePassword:false,sessionVersion:{increment:1}}});
      if(!changed.count)throw new AppError('Account changed; try again',409);
      await audit(tx,userId,'account.password_changed','User',userId);
    });
  }

  async logoutAll(userId:string) {
    await prisma.$transaction(async tx=>{
      await tx.user.update({where:{id:userId},data:{sessionVersion:{increment:1}}});
      await audit(tx,userId,'account.sessions_revoked','User',userId);
    });
  }

}
