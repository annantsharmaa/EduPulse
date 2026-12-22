import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'crypto';
import { prisma } from '../config/database';
import { getRedis } from '../config/redis';
import { authenticate,authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { AppError } from '../utils/error';
import { config } from '../config';
import {audit} from '../services/audit.service';
import {sessionMatches} from '../services/auth.service';
import { Prisma } from '@prisma/client';
const calendarDate=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:config.institutionTimezone}).format(new Date());
const router=Router(),isoDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(d=>!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=calendarDate(),'Invalid or future date');
const id=z.string().min(1).max(100),period=z.number().int().min(1).max(12).default(1);
const status=z.enum(['PRESENT','ABSENT','LATE','MEDICAL','DUTY','HOLIDAY','ONLINE']);
const entry=z.object({studentId:id,status}).strict();
type Status=z.infer<typeof status>;
async function assigned(tx:Prisma.TransactionClient,actorId:string,subjectId:string,date:string){
  const subject=await tx.subject.findFirst({where:{id:subjectId,faculty:{userId:actorId,user:{role:'FACULTY',isActive:true}},semester:{isActive:true,startDate:{lte:new Date(date+'T23:59:59Z')},endDate:{gte:new Date(date)}}},select:{id:true,departmentId:true}});
  if(!subject)throw new AppError('Assigned active subject not found for this date',404);return subject;
}
async function markBatch(actorId:string,subjectId:string,date:string,slot:number,records:{studentId:string;status:Status}[]){
  if(new Set(records.map(r=>r.studentId)).size!==records.length)throw new AppError('Duplicate student in batch',400);
  return prisma.$transaction(async tx=>{
    const subject=await assigned(tx,actorId,subjectId,date);
    const enrolled=await tx.enrollment.findMany({where:{subjectId:subject.id,isActive:true,studentId:{in:records.map(r=>r.studentId)},student:{departmentId:subject.departmentId}},select:{studentId:true}});
    if(enrolled.length!==records.length)throw new AppError('One or more students are not enrolled in this subject',404);
    const day=new Date(date);
    const rows=[];
    for(const record of records){
      if(record.status==='MEDICAL'||record.status==='DUTY'){
        const leave=await tx.leave.findFirst({where:{studentId:record.studentId,leaveType:record.status,status:'APPROVED',startDate:{lte:day},endDate:{gte:day}},select:{id:true}});
        if(!leave)throw new AppError('Medical or duty attendance requires matching approved leave',400);
      }
      const row=await tx.attendance.upsert({where:{studentId_subjectId_date_period:{studentId:record.studentId,subjectId,date:day,period:slot}},
        update:{status:record.status,markedBy:actorId,markedVia:'MANUAL'},create:{studentId:record.studentId,subjectId,date:day,period:slot,status:record.status,markedBy:actorId,markedVia:'MANUAL'},select:{id:true,status:true,date:true,period:true,studentId:true}});
      rows.push(row);
    }
    await audit(tx,actorId,'attendance.marked','Subject',subjectId,{date,period:slot,records:rows.length});
    return rows;
  },{isolationLevel:'Serializable'});
}
router.post('/',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({subjectId:id,date:isoDate,period,studentId:id,status}).strict()})),async(req,res,next)=>{
  try{const actor=(req as any).user,b=req.body;
    const rows=await markBatch(actor.id,b.subjectId,b.date,b.period,[{studentId:b.studentId,status:b.status}]);res.json({success:true,data:rows[0]});
  }catch(e){next(e);}
});
router.post('/batch',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({subjectId:id,date:isoDate,period,records:z.array(entry).min(1).max(100)}).strict()})),async(req,res,next)=>{
  try{const actor=(req as any).user,b=req.body;const rows=await markBatch(actor.id,b.subjectId,b.date,b.period,b.records);res.json({success:true,data:{count:rows.length,records:rows}});}catch(e){next(e);}
});
router.get('/eligibility',authenticate,authorize('FACULTY'),async(req,res,next)=>{
  try{const parsed=z.object({subjectId:id,studentId:id,date:isoDate}).safeParse(req.query);if(!parsed.success)throw new AppError('Invalid eligibility query',400);
    const {subjectId,studentId,date}=parsed.data;await assigned(prisma,(req as any).user.id,subjectId,date);
    if(!await prisma.enrollment.findFirst({where:{studentId,subjectId,isActive:true}}))throw new AppError('Student not enrolled',404);
    const day=new Date(date);const leaves=await prisma.leave.findMany({where:{studentId,status:'APPROVED',leaveType:{in:['MEDICAL','DUTY']},startDate:{lte:day},endDate:{gte:day}},select:{leaveType:true}});
    res.json({success:true,data:{excused:[...new Set(leaves.map(x=>x.leaveType))]}});
  }catch(e){next(e);}
});
router.post('/code',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({subjectId:id,period}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user,date=calendarDate(),subject=await assigned(prisma,actor.id,req.body.subjectId,date);
    const code=randomBytes(24).toString('base64url'),expiresAt=new Date(Date.now()+120000).toISOString();
    const issuer=await prisma.user.findUniqueOrThrow({where:{id:actor.id},select:{sessionVersion:true}});
    await getRedis().set('attendance:'+code,JSON.stringify({subjectId:subject.id,date,period:req.body.period,facultyUserId:actor.id,issuerVersion:issuer.sessionVersion,issuerSid:actor.sid}),'EX',120);
    res.status(201).json({success:true,data:{code,expiresIn:120,expiresAt,date,period:req.body.period,subjectId:subject.id}});
  }catch(e){next(e);}
});
router.post('/check-in',authenticate,authorize('STUDENT'),validate(z.object({body:z.object({code:z.string().regex(/^[A-Za-z0-9_-]{32}$/)}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user,raw=await getRedis().get('attendance:'+req.body.code);
    if(!raw)throw new AppError('Attendance code is invalid or expired',400);
    const session=JSON.parse(raw);
    const result=await prisma.$transaction(async tx=>{
      const subject=await assigned(tx,session.facultyUserId,session.subjectId,session.date);
      const faculty=await tx.user.findUnique({where:{id:session.facultyUserId},select:{sessionVersion:true}});
      if(!faculty||faculty.sessionVersion!==session.issuerVersion||typeof session.issuerSid!=='string'||!await sessionMatches(session.issuerSid,session.facultyUserId,faculty.sessionVersion))throw new AppError('Attendance code revoked',403);
      const student=await tx.student.findFirst({where:{userId:actor.id,user:{isActive:true,role:'STUDENT'},departmentId:subject.departmentId,enrollments:{some:{subjectId:subject.id,isActive:true}}},select:{id:true}});
      if(!student)throw new AppError('Not enrolled in this subject',403);
      const date=new Date(session.date),slot=Number(session.period??1);
      return tx.attendance.upsert({where:{studentId_subjectId_date_period:{studentId:student.id,subjectId:subject.id,date,period:slot}},update:{},create:{studentId:student.id,subjectId:subject.id,date,period:slot,status:'PRESENT',markedVia:'QR',markedBy:session.facultyUserId},select:{id:true,status:true,date:true,period:true}});
    },{isolationLevel:'Serializable'});
    res.json({success:true,data:result});
  }catch(e){next(e);}
});
export default router;
