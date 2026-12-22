import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { prisma } from '../config/database';
import { studentScope, studentSelect, subjectScope } from '../services/access.service';

const router=Router();
router.get('/',authenticate,async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const studentsWhere=await studentScope(actor), subjectsWhere=await subjectScope(actor),currentSubjects=await subjectScope(actor,true);
    const personal=actor.role==='STUDENT'||actor.role==='PARENT';
    const attendanceWhere=personal?{student:studentsWhere}:{student:studentsWhere,subject:subjectsWhere};
    const [studentCount,subjectCount,students,subjects,attendance,marks,timetables,assignments,notifications,feePayments,leaves,attendanceGroups,departments,submissions]=await Promise.all([
      prisma.student.count({where:studentsWhere}),prisma.subject.count({where:subjectsWhere}),
      prisma.student.findMany({where:studentsWhere,select:studentSelect,orderBy:{rollNumber:'asc'},take:50}),
      prisma.subject.findMany({where:subjectsWhere,select:{id:true,name:true,code:true,semester:{select:{semesterNo:true}},departmentId:true},orderBy:{code:'asc'},take:100}),
      prisma.attendance.findMany({where:attendanceWhere,select:{id:true,date:true,status:true,markedVia:true,student:{select:studentSelect},subject:{select:{name:true,code:true}}},orderBy:{date:'desc'},take:50}),
      prisma.mark.findMany({where:attendanceWhere,select:{id:true,examType:true,assessmentName:true,marks:true,totalMarks:true,subject:{select:{name:true,code:true}},student:{select:studentSelect}},take:50,orderBy:{createdAt:'desc'}}),
      prisma.timetable.findMany({where:{subject:currentSubjects},select:{id:true,dayOfWeek:true,startTime:true,endTime:true,room:true,subject:{select:{name:true,code:true}}},orderBy:[{dayOrder:'asc'},{startTime:'asc'}],take:50}),
      prisma.assignment.findMany({where:{subject:currentSubjects},select:{id:true,title:true,description:true,deadline:true,maxMarks:true,subject:{select:{name:true,code:true}}},orderBy:{deadline:'desc'},take:50}),
      prisma.notification.findMany({where:{userId:actor.id},select:{id:true,title:true,message:true,isRead:true,createdAt:true},orderBy:{createdAt:'desc'},take:20}),
      personal||actor.role==='ADMIN'?prisma.feePayment.findMany({where:{student:studentsWhere},select:{id:true,amount:true,type:true,dueDate:true,status:true,student:{select:studentSelect}},orderBy:{dueDate:'desc'},take:50}):Promise.resolve([]),
      personal||actor.role==='ADMIN'||actor.role==='HOD'?prisma.leave.findMany({where:{student:studentsWhere},select:{id:true,leaveType:true,startDate:true,endDate:true,status:true,student:{select:studentSelect},reason:actor.role!=='PARENT'},orderBy:{createdAt:'desc'},take:50}):Promise.resolve([]),
      prisma.attendance.groupBy({by:['status'],where:attendanceWhere,_count:{_all:true}}),
      actor.role==='ADMIN'?prisma.department.findMany({select:{id:true,name:true,code:true},orderBy:{code:'asc'}}):Promise.resolve([]),
      (actor.role==='STUDENT'||actor.role==='PARENT'||actor.role==='FACULTY')?prisma.assignmentSubmission.findMany({where:{student:studentsWhere,assignment:personal?{}:{subject:subjectsWhere}},select:{id:true,submittedAt:true,isLate:true,marksObtained:true,feedback:true,content:actor.role==='FACULTY'||actor.role==='STUDENT',student:{select:studentSelect},assignment:{select:{id:true,title:true,maxMarks:true}}},orderBy:{submittedAt:'desc'},take:50}):Promise.resolve([]),
    ]);
    const eligible=attendanceGroups.filter(g=>['PRESENT','ABSENT','LATE','ONLINE'].includes(g.status)).reduce((n,g)=>n+g._count._all,0);
    const attended=attendanceGroups.filter(g=>['PRESENT','LATE','ONLINE'].includes(g.status)).reduce((n,g)=>n+g._count._all,0);
    res.json({success:true,data:{institutionTimezone:require('../config').config.institutionTimezone,counts:{students:studentCount,subjects:subjectCount,attendanceRecords:eligible,attendanceRate:eligible?Math.round(attended*100/eligible):null},
      students,subjects,attendance,marks,timetables,assignments,notifications,feePayments,leaves,departments,submissions}});
  }catch(e){next(e);}
});
router.patch('/notifications/:id/read',authenticate,async(req,res,next)=>{
  try{
    const result=await prisma.notification.updateMany({where:{id:req.params.id,userId:(req as any).user.id},data:{isRead:true,readAt:new Date()}});
    if(!result.count)return res.status(404).json({success:false,message:'Notification not found'});
    res.json({success:true});
  }catch(e){next(e);}
});
router.get('/summary',authenticate,async(req,res,next)=>{
 try{const actor=(req as any).user,studentsWhere=await studentScope(actor),history=await subjectScope(actor),current=await subjectScope(actor,true),personal=['STUDENT','PARENT'].includes(actor.role);
 const [students,subjects,groups]=await Promise.all([prisma.student.count({where:studentsWhere}),prisma.subject.count({where:current}),prisma.attendance.groupBy({by:['status'],where:personal?{student:studentsWhere}:{student:studentsWhere,subject:history},_count:{_all:true}})]);
 const eligible=groups.filter(g=>['PRESENT','ABSENT','LATE','ONLINE'].includes(g.status)).reduce((n,g)=>n+g._count._all,0),present=groups.filter(g=>['PRESENT','LATE','ONLINE'].includes(g.status)).reduce((n,g)=>n+g._count._all,0);
 res.json({success:true,data:{institutionTimezone:require('../config').config.institutionTimezone,counts:{students,subjects,attendanceRecords:eligible,attendanceRate:eligible?Math.round(present*100/eligible):null}}});
 }catch(e){next(e);}
});
export default router;
