import {createHash} from 'crypto';
import {Request,Response,NextFunction} from 'express';
import {getRedis} from '../config/redis';
import {config} from '../config';
import {verifyToken} from '../services/auth.service';
const keyHash=(value:string)=>createHash('sha256').update(value).digest('hex');
async function increment(key:string,windowMs:number){
 const result=await getRedis().eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('PTTL',KEYS[1])}",1,key,windowMs) as [number,number];
 return {count:Number(result[0]),seconds:Math.max(1,Math.ceil(Number(result[1])/1000))};
}
// A verified JWT identity, not untrusted header content, selects protected budgets.
// Public traffic shares a generous IP budget; individual login failures are
// separately throttled by account and IP+account.
export const apiThrottle=async(req:Request,res:Response,next:NextFunction)=>{
 try{
  let identity='ip:'+req.ip;
  const header=req.headers.authorization;
  if(header?.startsWith('Bearer ')){try{identity='user:'+verifyToken(header.slice(7),'access').sub;}catch{}}
  const limit=identity.startsWith('user:')?config.rateLimit.maxRequests:config.rateLimit.publicMaxRequests;
  const r=await increment('throttle:api:'+keyHash(identity),config.rateLimit.windowMs);
  res.setHeader('RateLimit-Limit',String(limit));
  res.setHeader('RateLimit-Remaining',String(Math.max(0,limit-r.count)));
  res.setHeader('RateLimit-Reset',String(r.seconds));
  if(r.count>limit){res.setHeader('Retry-After',String(r.seconds));return res.status(429).json({success:false,message:'Too many requests; retry shortly'});}
  next();
 }catch(e){next(e);}
};
// Reserve the account, IP/account and IP-only failure budgets in one Redis
// operation BEFORE bcrypt. Concurrent attempts cannot all observe a stale
// counter, and rotating emails does not bypass the per-IP failure budget.
const loginKeys=(email:string,ip:string)=>['throttle:login:account:'+keyHash(email),'throttle:login:pair:'+keyHash(ip+':'+email),'throttle:login:ip:'+keyHash(ip)];
const loginWindowMs=15*60*1000;
export async function reserveLoginAttempt(email:string,ip:string){
 const keys=loginKeys(email,ip);
 const result=await getRedis().eval(
  "for i=1,#KEYS do if tonumber(redis.call('GET',KEYS[i]) or '0')>=tonumber(ARGV[i]) then return 0 end end; for i=1,#KEYS do local n=redis.call('INCR',KEYS[i]); if n==1 then redis.call('PEXPIRE',KEYS[i],ARGV[4]) end end; return 1",
  keys.length,...keys,30,10,config.rateLimit.loginIpFailureLimit,loginWindowMs);
 return result===1;
}
// A successful sign-in (or a transient service error) releases only its own
// reservation. Do not delete counters: that would erase concurrent failures.
export async function releaseLoginAttempt(email:string,ip:string){
 const keys=loginKeys(email,ip);
 await getRedis().eval("for i=1,#KEYS do local n=tonumber(redis.call('GET',KEYS[i]) or '0'); if n==1 then redis.call('DEL',KEYS[i]) elseif n>1 then redis.call('DECR',KEYS[i]) end end; return 1",keys.length,...keys);
}
