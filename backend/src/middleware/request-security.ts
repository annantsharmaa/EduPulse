import { Request,Response,NextFunction } from 'express';
import { config } from '../config';

const safeMethods=new Set(['GET','HEAD','OPTIONS']);

// CORS alone prevents a hostile origin from reading responses; it does not
// prevent all requests from reaching the server. Reject unsafe cross-origin
// browser requests centrally, even on routes that are not cookie-authenticated.
export const requestSecurity=(req:Request,res:Response,next:NextFunction)=>{
  if(!safeMethods.has(req.method)){
    const origin=req.headers.origin;
    if((origin!==undefined&&origin!==config.frontendUrl)||req.headers['sec-fetch-site']==='cross-site'){
      return res.status(403).json({success:false,message:'Invalid request origin'});
    }
    // The API supports JSON bodies only. Do not parse forms or compressed
    // request bodies, which removes simple form submissions and inflate bombs.
    const hasBody=(req.headers['content-length']!==undefined&&req.headers['content-length']!=='0')||req.headers['transfer-encoding']!==undefined;
    if(hasBody&&!req.is('application/json'))return res.status(415).json({success:false,message:'Expected application/json'});
  }
  next();
};
