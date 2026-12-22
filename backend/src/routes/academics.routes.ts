import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { requireAssignedSubject,activeTerm } from '../services/access.service';
import { AppError } from '../utils/error';
import {audit} from '../services/audit.service';
const router=Router(),id=z.string().min(1).max(100);
const markSchema=z.object({body:z.object({
  studentId:id,subjectId:id,examType:z.enum(['MIDTERM','ENDSEM','PRACTICAL','LAB','ASSIGNMENT']),assessmentName:z.string().trim().min(1).max(100).default('Default'),marks:z.number().finite().nonnegative(),totalMarks:z.number().finite().positive().max(1000)
}).strict().refine(x=>x.marks<=x.totalMarks,{message:'Marks cannot exceed total'})});
router.post('/marks',authenticate,authorize('FACULTY'),validate(markSchema),async(req,res,next)=>{
  try{
    const data=req.body;
    const record=await prisma.$transaction(async tx=>{const subject=await requireAssignedSubject((req as any).user,data.subjectId,tx);
    const student=await tx.student.findFirst({where:{id:data.studentId,departmentId:subject.departmentId,enrollments:{some:{subjectId:subject.id,isActive:true}}},select:{id:true}});
    if(!student) throw new AppError('Student not enrolled in subject scope',404);
    const r=await tx.mark.upsert({where:{studentId_subjectId_examType_assessmentName:{studentId:data.studentId,subjectId:data.subjectId,examType:data.examType,assessmentName:data.assessmentName}},create:{...data,percentage:data.marks/data.totalMarks*100},update:{marks:data.marks,totalMarks:data.totalMarks,percentage:data.marks/data.totalMarks*100},select:{id:true,percentage:true}});await audit(tx,(req as any).user.id,'mark.saved','Mark',r.id);return r;},{isolationLevel:'Serializable'});
    res.status(201).json({success:true,data:record});
  }catch(e){next(e);}
});
router.post('/assignments',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({
  subjectId:id,title:z.string().trim().min(1).max(150),description:z.string().trim().max(1000).optional(),
  deadline:z.string().datetime(),maxMarks:z.number().finite().positive().max(1000)
}).strict()})),async(req,res,next)=>{
  try{
    const deadline=new Date(req.body.deadline);
    if(deadline<=new Date()) throw new AppError('Deadline must be in the future',400);
    const data=await prisma.$transaction(async tx=>{await requireAssignedSubject((req as any).user,req.body.subjectId,tx);const created=await tx.assignment.create({data:{...req.body,deadline},select:{id:true,title:true,deadline:true}});const enrolled=await tx.enrollment.findMany({where:{subjectId:req.body.subjectId,isActive:true,student:{user:{isActive:true}}},select:{student:{select:{userId:true}}}});if(enrolled.length)await tx.notification.createMany({data:enrolled.map(e=>({userId:e.student.userId,type:'INFO',title:'New assignment',message:created.title}))});await audit(tx,(req as any).user.id,'assignment.created','Assignment',created.id);return created;},{isolationLevel:'Serializable'});
    res.status(201).json({success:true,data});
  }catch(e){next(e);}
});
router.post('/assignments/:id/submit',authenticate,authorize('STUDENT'),validate(z.object({body:z.object({content:z.string().trim().min(1).max(8000)}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const result=await prisma.$transaction(async tx=>{const student=await tx.student.findFirst({where:{userId:actor.id,user:{isActive:true,role:'STUDENT'}},select:{id:true,departmentId:true,semester:true}});
    if(!student)throw new AppError('Student profile missing',403);
    const assignment=await tx.assignment.findFirst({where:{id:req.params.id,subject:{...activeTerm(),enrollments:{some:{studentId:student.id,isActive:true}}}},select:{id:true,deadline:true}});
    if(!assignment)throw new AppError('Assignment not found',404);
    const now=new Date();
    const row=await tx.assignmentSubmission.upsert({where:{assignmentId_studentId:{assignmentId:assignment.id,studentId:student.id}},
      create:{assignmentId:assignment.id,studentId:student.id,content:req.body.content,submittedAt:now,isLate:now>assignment.deadline},update:{}});
    if(row.content!==req.body.content)throw new AppError('Assignment already submitted; replacement requires faculty review',409);return row;},{isolationLevel:'Serializable'});
    res.json({success:true,data:{id:result.id,submittedAt:result.submittedAt,isLate:result.isLate}});
  }catch(e){next(e);}
});
router.patch('/submissions/:id/grade',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({marksObtained:z.number().finite().nonnegative(),feedback:z.string().trim().max(1000).optional()}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const result=await prisma.$transaction(async tx=>{const submission=await tx.assignmentSubmission.findUnique({where:{id:req.params.id},select:{id:true,assignment:{select:{subjectId:true,maxMarks:true}}}});
    if(!submission) throw new AppError('Submission not found',404);
    await requireAssignedSubject(actor,submission.assignment.subjectId,tx);
    if(req.body.marksObtained>submission.assignment.maxMarks)throw new AppError('Marks exceed maximum',400);
    const r=await tx.assignmentSubmission.update({where:{id:submission.id},data:req.body,select:{id:true,marksObtained:true,feedback:true,student:{select:{userId:true}}}});await tx.notification.create({data:{userId:r.student.userId,type:'INFO',title:'Assignment graded',message:'A grade is now available in your academic workspace.'}});await audit(tx,actor.id,'submission.graded','AssignmentSubmission',r.id);return {id:r.id,marksObtained:r.marksObtained,feedback:r.feedback};},{isolationLevel:'Serializable'});
    res.json({success:true,data:result});
  }catch(e){next(e);}
});
export default router;
