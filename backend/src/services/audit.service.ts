import {Prisma} from '@prisma/client';
import {prisma} from '../config/database';
export const audit=(db:Prisma.TransactionClient=prisma, userId:string|null,action:string,entity:string,entityId?:string,changes?:Prisma.InputJsonValue)=>
  db.auditLog.create({data:{userId,action,entity,entityId,changes}});
