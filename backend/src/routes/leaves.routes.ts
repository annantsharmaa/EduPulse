import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { authenticate,authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { AppError } from '../utils/error';
import { studentScope } from '../services/access.service';
import {audit} from '../services/audit.service';
const router=Router();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,'Invalid date');
router.post('/',authenticate,authorize('STUDENT'),validate(z.object({body:z.object({leaveType:z.enum(['CASUAL','MEDICAL','DUTY','EMERGENCY']),startDate:date,endDate:date,reason:z.string().trim().min(5).max(500)}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user,body=req.body;
    if(body.endDate<body.startDate) throw new AppError('End date precedes start date',400);
    const student=await prisma.student.findUnique({where:{userId:actor.id},select:{id:true}});
    if(!student) throw new AppError('Student profile missing',403);
    const record=await prisma.$transaction(async tx=>{const overlap=await tx.leave.findFirst({where:{studentId:student.id,status:{in:['PENDING','APPROVED']},startDate:{lte:new Date(body.endDate)},endDate:{gte:new Date(body.startDate)}}});if(overlap)throw new AppError('Leave overlaps an existing request',409);return tx.leave.create({data:{userId:actor.id,studentId:student.id,leaveType:body.leaveType,startDate:new Date(body.startDate),endDate:new Date(body.endDate),reason:body.reason},select:{id:true,status:true}});},{isolationLevel:'Serializable'});
    res.status(201).json({success:true,data:record});
  }catch(e){next(e);}
});
router.patch('/:id',authenticate,authorize('ADMIN','HOD'),validate(z.object({body:z.object({status:z.enum(['APPROVED','REJECTED'])}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const scope=await studentScope(actor);
    await prisma.$transaction(async tx=>{const result=await tx.leave.updateMany({where:{id:req.params.id,status:'PENDING',student:scope},data:{status:req.body.status,approvedBy:actor.id,approvedAt:new Date()}});if(result.count!==1)throw new AppError('Pending leave not found',404);const record=await tx.leave.findUniqueOrThrow({where:{id:req.params.id},select:{userId:true}});await tx.notification.create({data:{userId:record.userId,type:'INFO',title:'Leave request updated',message:'Your leave request was '+req.body.status.toLowerCase()+'.'}});await audit(tx,actor.id,'leave.reviewed','Leave',req.params.id,{status:req.body.status});});
    res.json({success:true,data:{status:req.body.status}});
  }catch(e){next(e);}
});
router.post('/:id/cancel',authenticate,authorize('STUDENT'),async(req,res,next)=>{
 try{const result=await prisma.leave.updateMany({where:{id:req.params.id,userId:(req as any).user.id,status:'PENDING'},data:{status:'CANCELLED'}});if(!result.count)throw new AppError('Pending leave not found',404);res.json({success:true,data:{status:'CANCELLED'}});}catch(e){next(e);}
});
export default router;
