import {Router} from 'express';
import {authenticate} from '../middleware/auth.middleware';
import {prisma} from '../config/database';
import {studentScope,studentSelect,subjectScope} from '../services/access.service';
import {AppError} from '../utils/error';
const router=Router();
router.get('/:kind',authenticate,async(req,res,next)=>{
 try{
  const actor=(req as any).user,student=await studentScope(actor),subject=await subjectScope(actor),currentSubject=await subjectScope(actor,true),personal=['STUDENT','PARENT'].includes(actor.role);
  const page=Number(req.query.page??1),limit=Number(req.query.limit??25),search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
  if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
  const opts={skip:(page-1)*limit,take:limit},academic=personal?{student}:{student,subject};
  let result:[unknown[],number];
  switch(req.params.kind){
   case 'attendance':
    result=await Promise.all([prisma.attendance.findMany({where:academic,select:{id:true,date:true,period:true,status:true,markedVia:true,student:{select:studentSelect},subject:{select:{name:true,code:true}}},orderBy:[{date:'desc'},{id:'desc'}],...opts}),prisma.attendance.count({where:academic})]);break;
   case 'marks':
    result=await Promise.all([prisma.mark.findMany({where:academic,select:{id:true,examType:true,assessmentName:true,marks:true,totalMarks:true,student:{select:studentSelect},subject:{select:{name:true,code:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],...opts}),prisma.mark.count({where:academic})]);break;
   case 'assignments':{
    const where={subject:currentSubject,...(search?{title:{contains:search,mode:'insensitive' as const}}:{}),...(req.query.upcoming==='true'?{deadline:{gte:new Date()}}:{})};
    result=await Promise.all([prisma.assignment.findMany({where,select:{id:true,title:true,description:true,deadline:true,maxMarks:true,subject:{select:{name:true,code:true}}},orderBy:[{deadline:'desc'},{id:'desc'}],...opts}),prisma.assignment.count({where})]);break;
   }
   case 'submissions':{
    if(!personal&&actor.role!=='FACULTY')throw new AppError('Forbidden',403);
    const where={student,assignment:{...(personal?{}:{subject}),...(search?{title:{contains:search,mode:'insensitive' as const}}:{})}};
    result=await Promise.all([prisma.assignmentSubmission.findMany({where,select:{id:true,submittedAt:true,isLate:true,marksObtained:true,feedback:true,content:actor.role==='FACULTY'||actor.role==='STUDENT',student:{select:studentSelect},assignment:{select:{id:true,title:true,maxMarks:true}}},orderBy:[{submittedAt:'desc'},{id:'desc'}],...opts}),prisma.assignmentSubmission.count({where})]);break;
   }
   case 'timetable':{
    const where={subject:currentSubject};result=await Promise.all([prisma.timetable.findMany({where,select:{id:true,dayOfWeek:true,startTime:true,endTime:true,room:true,subject:{select:{name:true,code:true}}},orderBy:[{dayOrder:'asc'},{startTime:'asc'},{id:'asc'}],...opts}),prisma.timetable.count({where})]);break;
   }
   case 'notifications':{
    const where={userId:actor.id};result=await Promise.all([prisma.notification.findMany({where,select:{id:true,title:true,message:true,isRead:true,createdAt:true},orderBy:[{createdAt:'desc'},{id:'desc'}],...opts}),prisma.notification.count({where})]);break;
   }
   case 'fees':{
    if(!personal&&actor.role!=='ADMIN')throw new AppError('Forbidden',403);
    const where={AND:[{student},search?{student:{OR:[{rollNumber:{contains:search,mode:'insensitive' as const}},{user:{firstName:{contains:search,mode:'insensitive' as const}}}]}}:{}]};result=await Promise.all([prisma.feePayment.findMany({where,select:{id:true,amount:true,type:true,dueDate:true,status:true,transactionId:true,ledgerEvents:{select:{kind:true,reference:true,createdAt:true},orderBy:{createdAt:'asc'}},student:{select:studentSelect}},orderBy:[{dueDate:'desc'},{id:'desc'}],...opts}),prisma.feePayment.count({where})]);break;
   }
   case 'leaves':{
    if(!personal&&!['ADMIN','HOD'].includes(actor.role))throw new AppError('Forbidden',403);
    const where={student};result=await Promise.all([prisma.leave.findMany({where,select:{id:true,leaveType:true,startDate:true,endDate:true,status:true,student:{select:studentSelect},reason:actor.role!=='PARENT'},orderBy:[{createdAt:'desc'},{id:'desc'}],...opts}),prisma.leave.count({where})]);break;
   }
   default:throw new AppError('Record type not found',404);
  }
  res.json({success:true,data:result[0],meta:{page,limit,total:result[1]}});
 }catch(e){next(e);}
});
export default router;
