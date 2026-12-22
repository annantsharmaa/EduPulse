import bcrypt from 'bcryptjs';
import { AppError } from '../utils/error';

// bcryptjs is CPU-intensive even though its Promise API yields to the event loop.
// Bound expensive password operations across all routes in one API process,
// including authenticated password changes and account provisioning.
const maxConcurrentPasswordOperations=8;
let active=0;
async function bounded<T>(work:()=>Promise<T>):Promise<T>{
  if(active>=maxConcurrentPasswordOperations)throw new AppError('Authentication service busy; retry shortly',503);
  active++;
  try{return await work();}finally{active--;}
}
export const hashPassword=(password:string)=>bounded(()=>bcrypt.hash(password,12));
export const comparePassword=(password:string,digest:string)=>bounded(()=>bcrypt.compare(password,digest));
