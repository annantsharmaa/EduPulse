import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { authenticate,authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { AppError } from '../utils/error';
import { studentScope } from '../services/access.service';
const router=Router();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,'Invalid date');
router.post('/',authenticate,authorize('STUDENT'),validate(z.object({body:z.object({leaveType:z.enum(['CASUAL','MEDICAL','DUTY','EMERGENCY']),startDate:date,endDate:date,reason:z.string().trim().min(5).max(500)}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user,body=req.body;
    if(body.endDate<body.startDate) throw new AppError('End date precedes start date',400);
    const student=await prisma.student.findUnique({where:{userId:actor.id},select:{id:true}});
    if(!student) throw new AppError('Student profile missing',403);
    const record=await prisma.leave.create({data:{userId:actor.id,studentId:student.id,leaveType:body.leaveType,startDate:new Date(body.startDate),endDate:new Date(body.endDate),reason:body.reason},select:{id:true,status:true}});
    res.status(201).json({success:true,data:record});
  }catch(e){next(e);}
});
router.patch('/:id',authenticate,authorize('ADMIN','HOD'),validate(z.object({body:z.object({status:z.enum(['APPROVED','REJECTED'])}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const result=await prisma.leave.updateMany({where:{id:req.params.id,status:'PENDING',student:await studentScope(actor)},data:{status:req.body.status,approvedBy:actor.id,approvedAt:new Date()}});
    if(result.count!==1) throw new AppError('Pending leave not found',404);
    res.json({success:true,data:{status:req.body.status}});
  }catch(e){next(e);}
});
export default router;
