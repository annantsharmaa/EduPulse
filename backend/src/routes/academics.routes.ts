import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { requireAssignedSubject } from '../services/access.service';
import { AppError } from '../utils/error';
const router=Router(),id=z.string().min(1).max(100);
const markSchema=z.object({body:z.object({
  studentId:id,subjectId:id,examType:z.enum(['MIDTERM','ENDSEM','PRACTICAL','LAB','ASSIGNMENT']),marks:z.number().finite().nonnegative(),totalMarks:z.number().finite().positive().max(1000)
}).strict().refine(x=>x.marks<=x.totalMarks,{message:'Marks cannot exceed total'})});
router.post('/marks',authenticate,authorize('FACULTY'),validate(markSchema),async(req,res,next)=>{
  try{
    const subject=await requireAssignedSubject((req as any).user,req.body.subjectId);
    const data=req.body;
    const student=await prisma.student.findFirst({where:{id:data.studentId,departmentId:subject.departmentId,semester:subject.semester.semesterNo},select:{id:true}});
    if(!student) throw new AppError('Student not enrolled in subject scope',404);
    const record=await prisma.mark.create({data:{...data,percentage:data.marks/data.totalMarks*100},select:{id:true,percentage:true}});
    res.status(201).json({success:true,data:record});
  }catch(e){next(e);}
});
router.post('/assignments',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({
  subjectId:id,title:z.string().trim().min(1).max(150),description:z.string().trim().max(1000).optional(),
  deadline:z.string().datetime(),maxMarks:z.number().finite().positive().max(1000)
}).strict()})),async(req,res,next)=>{
  try{
    await requireAssignedSubject((req as any).user,req.body.subjectId);
    const deadline=new Date(req.body.deadline);
    if(deadline<=new Date()) throw new AppError('Deadline must be in the future',400);
    const data=await prisma.assignment.create({data:{...req.body,deadline},select:{id:true,title:true,deadline:true}});
    res.status(201).json({success:true,data});
  }catch(e){next(e);}
});
router.post('/assignments/:id/submit',authenticate,authorize('STUDENT'),validate(z.object({body:z.object({content:z.string().trim().min(1).max(8000)}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const student=await prisma.student.findUnique({where:{userId:actor.id},select:{id:true,departmentId:true,semester:true}});
    if(!student)throw new AppError('Student profile missing',403);
    const assignment=await prisma.assignment.findFirst({where:{id:req.params.id,subject:{departmentId:student.departmentId,semester:{semesterNo:student.semester}}},select:{id:true,deadline:true}});
    if(!assignment)throw new AppError('Assignment not found',404);
    const now=new Date();
    const result=await prisma.assignmentSubmission.upsert({where:{assignmentId_studentId:{assignmentId:assignment.id,studentId:student.id}},
      create:{assignmentId:assignment.id,studentId:student.id,content:req.body.content,submittedAt:now,isLate:now>assignment.deadline},update:{}});
    res.json({success:true,data:{id:result.id,submittedAt:result.submittedAt,isLate:result.isLate}});
  }catch(e){next(e);}
});
router.patch('/submissions/:id/grade',authenticate,authorize('FACULTY'),validate(z.object({body:z.object({marksObtained:z.number().finite().nonnegative(),feedback:z.string().trim().max(1000).optional()}).strict()})),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const submission=await prisma.assignmentSubmission.findUnique({where:{id:req.params.id},select:{id:true,assignment:{select:{subjectId:true,maxMarks:true}}}});
    if(!submission) throw new AppError('Submission not found',404);
    await requireAssignedSubject(actor,submission.assignment.subjectId);
    if(req.body.marksObtained>submission.assignment.maxMarks)throw new AppError('Marks exceed maximum',400);
    const result=await prisma.assignmentSubmission.update({where:{id:submission.id},data:req.body,select:{id:true,marksObtained:true,feedback:true}});
    res.json({success:true,data:result});
  }catch(e){next(e);}
});
export default router;
