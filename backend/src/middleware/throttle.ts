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
  const r=await increment('throttle:api:'+keyHash(identity),config.rateLimit.windowMs);
  res.setHeader('RateLimit-Limit',String(config.rateLimit.maxRequests));
  res.setHeader('RateLimit-Remaining',String(Math.max(0,config.rateLimit.maxRequests-r.count)));
  res.setHeader('RateLimit-Reset',String(r.seconds));
  if(r.count>config.rateLimit.maxRequests){res.setHeader('Retry-After',String(r.seconds));return res.status(429).json({success:false,message:'Too many requests; retry shortly'});}
  next();
 }catch(e){next(e);}
};
const loginKeys=(email:string,ip:string)=>['throttle:login:account:'+keyHash(email),'throttle:login:pair:'+keyHash(ip+':'+email)];
export async function checkLoginFailures(email:string,ip:string){
 const keys=loginKeys(email,ip),counts=await getRedis().mget(...keys);
 return Number(counts[0]??0)<30&&Number(counts[1]??0)<10;
}
export async function recordLoginFailure(email:string,ip:string){await Promise.all(loginKeys(email,ip).map(k=>increment(k,15*60*1000)));}
export async function clearLoginFailures(email:string,ip:string){await getRedis().del(...loginKeys(email,ip));}
