import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'crypto';
import { prisma } from '../config/database';
import { getRedis } from '../config/redis';
import { authenticate,authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { requireAssignedSubject } from '../services/access.service';
import { AppError } from '../utils/error';
import { config } from '../config';
import {audit} from '../services/audit.service';
const calendarDate=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:config.institutionTimezone}).format(new Date());
const router=Router();
const isoDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(d=>!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=calendarDate(),'Invalid or future date');
const id=z.string().min(1).max(100);
const mark=z.object({body:z.object({subjectId:id,date:isoDate,studentId:id,status:z.enum(['PRESENT','ABSENT','LATE'])}).strict()});
router.post('/',authenticate,authorize('FACULTY'),validate(mark),async(req,res,next)=>{
  try{
    const actor=(req as any).user,{subjectId,date,studentId,status}=req.body;
    const subject=await requireAssignedSubject(actor,subjectId);
    const student=await prisma.student.findFirst({where:{id:studentId,departmentId:subject.departmentId,enrollments:{some:{subjectId:subject.id,isActive:true}}},select:{id:true}});
    if(!student) throw new AppError('Student not enrolled in subject scope',404);
    const day=new Date(date);
    const data=await prisma.$transaction(async tx=>{const r=await tx.attendance.upsert({where:{studentId_subjectId_date:{studentId,subjectId,date:day}},update:{status,markedBy:actor.id,markedVia:'MANUAL'},create:{studentId,subjectId,date:day,status,markedBy:actor.id,markedVia:'MANUAL'}});await audit(tx,actor.id,'attendance.marked','Attendance',r.id,{status});return r;});
    res.json({success:true,data:{id:data.id,status:data.status,date:data.date}});
  }catch(e){next(e);}
});
router.post('/code',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({subjectId:id}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user,subject=await requireAssignedSubject(actor,req.body.subjectId);
    const code=randomBytes(24).toString('base64url');
    const date=calendarDate();
    const issuer=await prisma.user.findUniqueOrThrow({where:{id:actor.id},select:{sessionVersion:true}});
    await getRedis().set('attendance:'+code,JSON.stringify({subjectId:subject.id,date,facultyUserId:actor.id,issuerVersion:issuer.sessionVersion}),'EX',120);
    res.status(201).json({success:true,data:{code,expiresIn:120,date,subjectId:subject.id}});
  }catch(e){next(e);}
});
router.post('/check-in',authenticate,authorize('STUDENT'),validate(z.object({body:z.object({code:z.string().regex(/^[A-Za-z0-9_-]{32}$/)}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const raw=await getRedis().get('attendance:'+req.body.code);
    if(!raw) throw new AppError('Attendance code is invalid or expired',400);
    const session=JSON.parse(raw);
    const subject=await prisma.subject.findFirst({where:{id:session.subjectId,faculty:{userId:session.facultyUserId,user:{isActive:true,role:'FACULTY',sessionVersion:session.issuerVersion}}},select:{id:true,departmentId:true,semester:{select:{semesterNo:true}}}});
    if(!subject) throw new AppError('Attendance subject no longer available',403);
    const student=await prisma.student.findFirst({where:{userId:actor.id,departmentId:subject.departmentId,enrollments:{some:{subjectId:subject.id,isActive:true}}},select:{id:true}});
    if(!student) throw new AppError('Not enrolled in this subject',403);
    const date=new Date(session.date);
    // Do not overwrite manual attendance. Repeated check-ins are idempotent.
    const result=await prisma.attendance.upsert({where:{studentId_subjectId_date:{studentId:student.id,subjectId:subject.id,date}},
      update:{},create:{studentId:student.id,subjectId:subject.id,date,status:'PRESENT',markedVia:'QR',markedBy:session.facultyUserId}});
    res.json({success:true,data:{id:result.id,status:result.status,date:result.date}});
  }catch(e){next(e);}
});
export default router;
