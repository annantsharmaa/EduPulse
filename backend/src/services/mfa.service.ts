import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'crypto';
import * as OTPAuth from 'otpauth';
import { comparePassword } from './password-work.service';
import {prisma} from '../config/database';
import {getRedis} from '../config/redis';
import {config} from '../config';
import {AppError} from '../utils/error';
import {audit} from './audit.service';

const key=()=>{if(!config.mfaKey)throw new AppError('Authenticator setup is not configured',503);return Buffer.from(config.mfaKey,'hex');};
const digest=(code:string)=>createHash('sha256').update(code.replace(/-/g,'').trim().toLowerCase()).digest('hex');
const seal=(id:string,secret:string)=>{
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);
  cipher.setAAD(Buffer.from(id));const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
  return [iv,cipher.getAuthTag(),data].map(x=>x.toString('base64url')).join('.');
};
const open=(id:string,encrypted:string)=>{
  try{const [iv,tag,data]=encrypted.split('.').map(x=>Buffer.from(x,'base64url'));const decipher=createDecipheriv('aes-256-gcm',key(),iv);decipher.setAAD(Buffer.from(id));decipher.setAuthTag(tag);return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');}
  catch{throw new AppError('Authenticator recovery required; contact the account administrator',503);}
};
const totp=(email:string,secret:OTPAuth.Secret)=>new OTPAuth.TOTP({issuer:'EduPulse',label:email,algorithm:'SHA1',digits:6,period:30,secret});
const setupKey=(id:string,sid:string)=>'mfa:setup:'+id+':'+sid;
const challengeDigest=(challenge:string)=>createHash('sha256').update(challenge).digest('hex');
const challengeKey=(challenge:string)=>'mfa:challenge:'+challengeDigest(challenge);
const challengeAttempts=(challenge:string)=>'mfa:attempt:'+challengeDigest(challenge);
const codeFormat=/^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{8}){3}$/;
type MfaUser={id:string,email:string,mfaSecretCipher:string|null,mfaEnabled:boolean,sessionVersion:number};
export const requiresEnrollment=(role:string,enabled:boolean)=>config.mfaRequiredRoles.includes(role)&&!enabled;
async function claimOtp(user:MfaUser,code:string,cipher:string){
 if(!/^\d{6}$/.test(code))return false;
 const now=Date.now();
 const delta=totp(user.email,OTPAuth.Secret.fromBase32(open(user.id,cipher))).validate({token:code,window:1,timestamp:now});
 if(delta===null)return false;
 const counter=Math.floor(now/30000)+delta;
 return await getRedis().set('mfa:used:'+user.id+':'+counter,'1','EX',120,'NX')==='OK';
}
function makeCodes(){
 return Array.from({length:8},()=>randomBytes(16).toString('hex').match(/.{8}/g)!.join('-'));
}
async function reauth(userId:string,password:string){
 const user=await prisma.user.findUnique({where:{id:userId},select:{id:true,email:true,passwordHash:true,isActive:true,mustChangePassword:true,mfaEnabled:true,mfaSecretCipher:true,sessionVersion:true,role:true}});
 if(!user?.isActive||!await comparePassword(password,user.passwordHash))throw new AppError('Current password incorrect',400);
 if(user.mustChangePassword)throw new AppError('Change your temporary password first',403);
 return user;
}
export async function startMfaSetup(userId:string,sid:string,password:string){
 const user=await reauth(userId,password);
 if(user.mfaEnabled)throw new AppError('Authenticator already enabled',409);
 const secret=new OTPAuth.Secret({size:20}),cipher=seal(user.id,secret.base32);
 await getRedis().set(setupKey(user.id,sid),JSON.stringify({cipher,version:user.sessionVersion}),'EX',300);
 await getRedis().del(setupKey(user.id,sid)+':attempts');
 return {uri:totp(user.email,secret).toString(),secret:secret.base32,expiresIn:300};
}
export async function finishMfaSetup(userId:string,sid:string,code:string){
 const user=await prisma.user.findUnique({where:{id:userId},select:{id:true,email:true,mfaEnabled:true,mfaSecretCipher:true,sessionVersion:true,mustChangePassword:true,isActive:true}});
 if(!user?.isActive||user.mustChangePassword||user.mfaEnabled)throw new AppError('Setup unavailable',409);
 const redis=getRedis(),raw=await redis.get(setupKey(userId,sid));
 if(!raw)throw new AppError('Setup expired; start again',400);
 const pending=JSON.parse(raw) as {cipher:string,version:number};
 const attempt=await redis.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],300) end; return n",1,setupKey(userId,sid)+':attempts');
 if(Number(attempt)>5){await redis.del(setupKey(userId,sid));throw new AppError('Too many setup attempts; start again',429);}
 if(pending.version!==user.sessionVersion)throw new AppError('Setup expired',400);
 if(!await claimOtp(user,code,pending.cipher))throw new AppError('Invalid or already used authenticator code',400);
 const codes=makeCodes();
 await prisma.$transaction(async tx=>{
  const changed=await tx.user.updateMany({where:{id:userId,mfaEnabled:false,isActive:true,sessionVersion:user.sessionVersion},data:{mfaEnabled:true,mfaSecretCipher:pending.cipher,sessionVersion:{increment:1}}});
  if(!changed.count)throw new AppError('Account changed; start again',409);
  await tx.mfaRecoveryCode.deleteMany({where:{userId}});
  await tx.mfaRecoveryCode.createMany({data:codes.map(c=>({userId,hash:digest(c)}))});
  await audit(tx,userId,'account.mfa_enabled','User',userId);
 });
 await redis.del(setupKey(userId,sid));
 return codes;
}
export async function startMfaChallenge(user:MfaUser){
 const challenge=randomBytes(32).toString('base64url');
 await getRedis().set(challengeKey(challenge),JSON.stringify({userId:user.id,version:user.sessionVersion}),'EX',300);
 return challenge;
}
async function validateSecondFactorUnchecked(user:MfaUser,code:string):Promise<string|null>{
 if(!user.mfaEnabled||!user.mfaSecretCipher)throw new AppError('Authenticator unavailable',401);
 if(/^\d{6}$/.test(code)){
  if(!await claimOtp(user,code,user.mfaSecretCipher))throw new AppError('Invalid or already used authenticator code',401);
  return null;
 }
 if(!codeFormat.test(code))throw new AppError('Invalid verification code',401);
 const found=await prisma.mfaRecoveryCode.findUnique({where:{userId_hash:{userId:user.id,hash:digest(code)}},select:{id:true,usedAt:true}});
 if(!found||found.usedAt)throw new AppError('Invalid or already used recovery code',401);
 return found.id;
}
// All second-factor verification paths, including recovery rotation and
// sensitive admin actions, share one atomic account-wide guessing budget.
// A valid factor releases its own reservation without erasing other failures.
async function validateSecondFactor(user:MfaUser,code:string):Promise<string|null>{
 const redis=getRedis(),k='mfa:failure:'+user.id;
 const admitted=await redis.eval("local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n>=10 then return 0 end; n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],600) end; return 1",1,k);
 if(admitted!==1)throw new AppError('Too many verification failures; retry later',429);
 const release=()=>redis.eval("local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n==1 then redis.call('DEL',KEYS[1]) elseif n>1 then redis.call('DECR',KEYS[1]) end; return 1",1,k);
 let result:string|null;
 try{result=await validateSecondFactorUnchecked(user,code);}
 catch(e){if(!(e instanceof AppError&&e.statusCode===401))await release();throw e;}
 await release();return result;
}
export async function consumeMfaChallenge(challenge:string,code:string){
 const redis=getRedis(),k=challengeKey(challenge),attemptKey=challengeAttempts(challenge);
 const raw=await redis.get(k);
 if(!raw)throw new AppError('Verification expired; sign in again',401);
 const attempts=await redis.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],300) end; return n",1,attemptKey);
 if(Number(attempts)>5){await redis.del(k,attemptKey);throw new AppError('Too many verification attempts; sign in again',429);}
 const pending=JSON.parse(raw) as {userId:string,version:number};
 const user=await prisma.user.findUnique({where:{id:pending.userId},select:{id:true,email:true,mfaEnabled:true,mfaSecretCipher:true,sessionVersion:true,isActive:true}});
 if(!user?.isActive||user.sessionVersion!==pending.version)throw new AppError('Verification expired',401);
 const recovery=await validateSecondFactor(user,code);
 // Atomically consume the password-verified challenge; concurrent completions
 // cannot issue multiple sessions or consume multiple recovery codes.
 if(await redis.getdel(k)!==raw)throw new AppError('Verification already used',401);
 if(recovery){
  const result=await prisma.mfaRecoveryCode.updateMany({where:{id:recovery,userId:user.id,usedAt:null},data:{usedAt:new Date()}});
  if(!result.count)throw new AppError('Recovery code already used',401);
 }
 await redis.del(attemptKey);
 return {id:user.id,version:user.sessionVersion};
}
export async function rotateRecoveryCodes(userId:string,password:string,code:string){
 const user=await reauth(userId,password);await validateSecondFactor(user,code);
 const codes=makeCodes();
 await prisma.$transaction(async tx=>{
  const changed=await tx.user.updateMany({where:{id:userId,sessionVersion:user.sessionVersion,mfaEnabled:true},data:{sessionVersion:{increment:1}}});
  if(!changed.count)throw new AppError('Account changed',409);
  await tx.mfaRecoveryCode.deleteMany({where:{userId}});
  await tx.mfaRecoveryCode.createMany({data:codes.map(c=>({userId,hash:digest(c)}))});
  await audit(tx,userId,'account.recovery_codes_rotated','User',userId);
 });
 return codes;
}
export async function disableMfa(userId:string,password:string,code:string){
 const user=await reauth(userId,password);
 if(config.mfaRequiredRoles.includes(user.role))throw new AppError('Authenticator is mandatory for this role',403);
 await validateSecondFactor(user,code);
 await prisma.$transaction(async tx=>{
  const change=await tx.user.updateMany({where:{id:userId,sessionVersion:user.sessionVersion,mfaEnabled:true},data:{mfaEnabled:false,mfaSecretCipher:null,sessionVersion:{increment:1}}});
  if(!change.count)throw new AppError('Account changed',409);
  await tx.mfaRecoveryCode.deleteMany({where:{userId}});
  await audit(tx,userId,'account.mfa_disabled','User',userId);
 });
}

export async function confirmSensitiveAction(userId:string,password:string,code?:string){
 const user=await reauth(userId,password);
 if(user.mfaEnabled){
   if(!code)throw new AppError('Authenticator code required',401);
   const recovery=await validateSecondFactor(user,code);
   if(recovery){const used=await prisma.mfaRecoveryCode.updateMany({where:{id:recovery,userId,usedAt:null},data:{usedAt:new Date()}});if(!used.count)throw new AppError('Recovery code already used',401);}
 }
}
