import {Router} from 'express';
import {z} from 'zod';
import { hashPassword } from '../services/password-work.service';
import {prisma} from '../config/database';
import {authenticate,authorize} from '../middleware/auth.middleware';
import {validate} from '../middleware/validate';
import {password} from '../validators/auth.validator';
import {publicUser} from '../services/auth.service';
import {audit} from '../services/audit.service';
import {confirmSensitiveAction} from '../services/mfa.service';
import {AppError} from '../utils/error';

const router=Router(),id=z.string().min(1).max(100),text=z.string().trim().min(1).max(150),code=text.transform(x=>x.toUpperCase());
const body=(schema:z.ZodType)=>validate(z.object({body:schema}));
router.use(authenticate,authorize('ADMIN'));
const pageVars=(req:any)=>{const page=Number(req.query.page??1),limit=Number(req.query.limit??25);if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);return {page,limit,skip:(page-1)*limit};};
router.get('/users',async(req,res,next)=>{
  try{
    const {page,limit,skip}=pageVars(req),search=String(req.query.search??'').slice(0,100).trim();
    const role=typeof req.query.role==='string'&&['ADMIN','HOD','FACULTY','STUDENT','PARENT'].includes(req.query.role)?req.query.role as any:undefined;
    const where={...(role?{role}:{}),...(search?{OR:[{email:{contains:search,mode:'insensitive' as const}},{firstName:{contains:search,mode:'insensitive' as const}},{lastName:{contains:search,mode:'insensitive' as const}}]}:{})};
    const [data,total]=await Promise.all([prisma.user.findMany({where,select:publicUser,orderBy:{email:'asc'},skip,take:limit}),prisma.user.count({where})]);
    res.json({success:true,data,meta:{page,limit,total}});
  }catch(e){next(e);}
});
const nameEmail={email:z.string().trim().toLowerCase().email().max(254),firstName:text,lastName:text,password};
router.post('/users',body(z.discriminatedUnion('role',[
  z.object({...nameEmail,role:z.literal('FACULTY'),departmentId:id,designation:text}).strict(),
  z.object({...nameEmail,role:z.literal('HOD'),departmentId:id,designation:text}).strict(),
  z.object({...nameEmail,role:z.literal('PARENT'),studentId:id,relation:text}).strict()
])),async(req,res,next)=>{
  try{
    const actor=(req as any).user,b=req.body;
    const passwordHash=await hashPassword(b.password);
    const result=await prisma.$transaction(async tx=>{
      if(b.role==='PARENT'){
        if(!await tx.student.findUnique({where:{id:b.studentId}}))throw new AppError('Unknown student',404);
      }else if(!await tx.department.findUnique({where:{id:b.departmentId}}))throw new AppError('Unknown department',404);
      const created=await tx.user.create({data:{email:b.email,firstName:b.firstName,lastName:b.lastName,passwordHash,role:b.role,mustChangePassword:true,
        ...(b.role==='PARENT'?{parent:{create:{studentId:b.studentId,relation:b.relation}}}:{faculty:{create:{departmentId:b.departmentId,designation:b.designation,qualification:[],experience:0,specialization:[],joiningDate:new Date(),researchPapers:[]}}})},select:publicUser});
      if(b.role==='PARENT'){const profile=await tx.parent.findUniqueOrThrow({where:{userId:created.id}});await tx.guardianLink.create({data:{parentId:profile.id,studentId:b.studentId,relation:b.relation}});}
      await audit(tx,actor.id,'account.provision','User',created.id,{role:b.role});
      return created;
    });res.status(201).json({success:true,data:result});
  }catch(e){next(e);}
});
router.patch('/users/:id/status',body(z.object({isActive:z.boolean()}).strict()),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const result=await prisma.$transaction(async tx=>{
      const user=await tx.user.findUnique({where:{id:req.params.id},select:{id:true,role:true,isActive:true}});
      if(!user||user.role==='ADMIN')throw new AppError('Administrator accounts cannot be changed here',403);
      if(user.isActive!==req.body.isActive){
        await tx.user.update({where:{id:user.id},data:{isActive:req.body.isActive,sessionVersion:{increment:1}}});
        await audit(tx,actor.id,'account.status_changed','User',user.id,{isActive:req.body.isActive});
      }
      return {id:user.id,isActive:req.body.isActive};
    });res.json({success:true,data:result});
  }catch(e){next(e);}
});
router.post('/users/:id/reset-password',body(z.object({password}).strict()),async(req,res,next)=>{
  try{
    const actor=(req as any).user;
    const passwordHash=await hashPassword(req.body.password);
    await prisma.$transaction(async tx=>{
      const result=await tx.user.updateMany({where:{id:req.params.id,role:{not:'ADMIN'}},data:{passwordHash,mustChangePassword:true,sessionVersion:{increment:1}}});
      if(!result.count)throw new AppError('Account not found or administrator reset prohibited',404);
      await audit(tx,actor.id,'account.password_reset','User',req.params.id);
    });res.json({success:true,message:'Temporary password set; previous sessions revoked.'});
  }catch(e){next(e);}
});
router.get('/catalog',async(req,res,next)=>{
  try{
    const [departments,courses,semesters,subjects,faculty]=await Promise.all([
      prisma.department.findMany({select:{id:true,name:true,code:true},orderBy:{code:'asc'},take:500}),
      prisma.course.findMany({select:{id:true,name:true,code:true,departmentId:true},orderBy:{code:'asc'},take:500}),
      prisma.semester.findMany({select:{id:true,semesterNo:true,course:{select:{id:true,code:true,departmentId:true}},startDate:true,endDate:true},orderBy:{semesterNo:'asc'},take:1000}),
      prisma.subject.findMany({select:{id:true,name:true,code:true,departmentId:true,facultyId:true,semester:{select:{semesterNo:true,course:{select:{code:true}}}}},orderBy:{code:'asc'},take:1000}),
      prisma.faculty.findMany({select:{id:true,departmentId:true,user:{select:{firstName:true,lastName:true,isActive:true,role:true}}},where:{user:{isActive:true,role:'FACULTY'}},take:500})
    ]);res.json({success:true,data:{departments,courses,semesters,subjects,faculty}});
  }catch(e){next(e);}
});
router.get('/catalog/options/:kind',async(req,res,next)=>{
 try{
  const {page,limit,skip}=pageVars(req),search=String(req.query.search??'').trim().slice(0,100),opts={skip,take:limit};
  const matches=search?{OR:[{name:{contains:search,mode:'insensitive' as const}},{code:{contains:search,mode:'insensitive' as const}}]}:{};
  let result:[unknown[],number];
  switch(req.params.kind){
   case 'departments':result=await Promise.all([prisma.department.findMany({where:matches,select:{id:true,code:true,name:true},orderBy:{code:'asc'},...opts}),prisma.department.count({where:matches})]);break;
   case 'courses':result=await Promise.all([prisma.course.findMany({where:matches,select:{id:true,code:true,name:true,departmentId:true},orderBy:{code:'asc'},...opts}),prisma.course.count({where:matches})]);break;
   case 'semesters':{
    const where=search?{course:{OR:[{code:{contains:search,mode:'insensitive' as const}},{name:{contains:search,mode:'insensitive' as const}}]}}:{};
    result=await Promise.all([prisma.semester.findMany({where,select:{id:true,semesterNo:true,course:{select:{code:true,departmentId:true}}},orderBy:[{semesterNo:'asc'},{id:'asc'}],...opts}),prisma.semester.count({where})]);break;
   }
   case 'faculty':{
    const where={...(typeof req.query.departmentId==='string'?{departmentId:req.query.departmentId}:{}),user:{role:'FACULTY' as const,isActive:true,...(search?{OR:[{firstName:{contains:search,mode:'insensitive' as const}},{lastName:{contains:search,mode:'insensitive' as const}}]}:{})}};
    result=await Promise.all([prisma.faculty.findMany({where,select:{id:true,departmentId:true,user:{select:{firstName:true,lastName:true}}},orderBy:{id:'asc'},...opts}),prisma.faculty.count({where})]);break;
   }
   default:throw new AppError('Catalogue kind not found',404);
  }
  res.json({success:true,data:result[0],meta:{page,limit,total:result[1]}});
 }catch(e){next(e);}
});
router.post('/departments',body(z.object({name:text,code,description:z.string().trim().max(500).optional()}).strict()),async(req,res,next)=>{
  try{const data=await prisma.$transaction(async tx=>{const r=await tx.department.create({data:req.body});await audit(tx,(req as any).user.id,'department.created','Department',r.id);return r;});res.status(201).json({success:true,data});}catch(e){next(e);}
});
router.post('/courses',body(z.object({name:text,code,departmentId:id,duration:z.number().int().min(1).max(10),totalCredits:z.number().int().min(1).max(500)}).strict()),async(req,res,next)=>{
  try{const data=await prisma.$transaction(async tx=>{if(!await tx.department.findUnique({where:{id:req.body.departmentId}}))throw new AppError('Unknown department',404);const r=await tx.course.create({data:req.body});await audit(tx,(req as any).user.id,'course.created','Course',r.id);return r;});res.status(201).json({success:true,data});}catch(e){next(e);}
});
router.post('/semesters',body(z.object({courseId:id,semesterNo:z.number().int().min(1).max(12),startDate:z.string().datetime(),endDate:z.string().datetime()}).strict()),async(req,res,next)=>{
  try{const b=req.body;if(new Date(b.startDate)>=new Date(b.endDate))throw new AppError('End date must follow start date',400);
    const data=await prisma.$transaction(async tx=>{if(!await tx.course.findUnique({where:{id:b.courseId}}))throw new AppError('Unknown course',404);if(await tx.semester.findFirst({where:{courseId:b.courseId,semesterNo:b.semesterNo,startDate:new Date(b.startDate)}}))throw new AppError('Semester already exists',409);const r=await tx.semester.create({data:{...b,startDate:new Date(b.startDate),endDate:new Date(b.endDate)}});await audit(tx,(req as any).user.id,'semester.created','Semester',r.id);return r;},{isolationLevel:'Serializable'});res.status(201).json({success:true,data});
  }catch(e){next(e);}
});
router.post('/subjects',body(z.object({name:text,code,semesterId:id,facultyId:id,credits:z.number().int().min(1).max(30)}).strict()),async(req,res,next)=>{
  try{const b=req.body;const data=await prisma.$transaction(async tx=>{
    const sem=await tx.semester.findUnique({where:{id:b.semesterId},select:{course:{select:{departmentId:true}}}});
    if(!sem)throw new AppError('Unknown semester',404);
    const faculty=await tx.faculty.findFirst({where:{id:b.facultyId,departmentId:sem.course.departmentId,user:{role:'FACULTY',isActive:true}}});
    if(!faculty)throw new AppError('Choose active faculty from this department',400);
    const r=await tx.subject.create({data:{...b,departmentId:sem.course.departmentId}});await audit(tx,(req as any).user.id,'subject.created','Subject',r.id);return r;
  });res.status(201).json({success:true,data});}catch(e){next(e);}
});
router.post('/enrollments',body(z.object({studentId:id,subjectId:id,isActive:z.boolean().default(true)}).strict()),async(req,res,next)=>{
  try{const b=req.body;const data=await prisma.$transaction(async tx=>{
    const [student,subject]=await Promise.all([tx.student.findUnique({where:{id:b.studentId}}),tx.subject.findUnique({where:{id:b.subjectId},include:{semester:true}})]);
    if(!student||!subject)throw new AppError('Student or subject not found',404);
    if(b.isActive&&(student.departmentId!==subject.departmentId||student.semester!==subject.semester.semesterNo||!subject.semester.isActive))throw new AppError('Student department/semester does not match active subject',400);
    if(b.isActive){
      const slots=await tx.timetable.findMany({where:{subjectId:subject.id}});
      for(const slot of slots){
        const clash=await tx.timetable.findFirst({where:{subjectId:{not:subject.id},dayOfWeek:slot.dayOfWeek,startTime:{lt:slot.endTime},endTime:{gt:slot.startTime},subject:{semester:{isActive:true,startDate:{lte:subject.semester.endDate},endDate:{gte:subject.semester.startDate}},enrollments:{some:{studentId:student.id,isActive:true}}}}});
        if(clash)throw new AppError('Student already enrolled in a conflicting timetable',409);
      }
    }
    const r=await tx.enrollment.upsert({where:{studentId_subjectId:{studentId:b.studentId,subjectId:b.subjectId}},update:{isActive:b.isActive},create:b});
    await audit(tx,(req as any).user.id,'enrollment.changed','Enrollment',r.id,{isActive:b.isActive});return r;
  },{isolationLevel:'Serializable'});res.json({success:true,data});}catch(e){next(e);}
});
router.post('/timetable',body(z.object({subjectId:id,dayOfWeek:z.enum(['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY']),startTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),room:text}).strict()),async(req,res,next)=>{
  try{const b=req.body;if(b.endTime<=b.startTime)throw new AppError('End time must follow start time',400);
    const data=await prisma.$transaction(async tx=>{
      const subject=await tx.subject.findUnique({where:{id:b.subjectId},include:{semester:true}});
      if(!subject?.facultyId||!subject.semester.isActive)throw new AppError('Subject requires assigned faculty and active semester',400);
      const clash=await tx.timetable.findFirst({where:{dayOfWeek:b.dayOfWeek,startTime:{lt:b.endTime},endTime:{gt:b.startTime},subject:{semester:{isActive:true,startDate:{lte:subject.semester.endDate},endDate:{gte:subject.semester.startDate}}},OR:[{facultyId:subject.facultyId},{room:{equals:b.room,mode:'insensitive'}},{subject:{enrollments:{some:{isActive:true,student:{enrollments:{some:{subjectId:subject.id,isActive:true}}}}}}}]}});
      if(clash)throw new AppError('Room, faculty, or enrolled learner has a conflicting timetable',409);
      const r=await tx.timetable.create({data:{...b,dayOrder:['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'].indexOf(b.dayOfWeek)+1,facultyId:subject.facultyId,semester:subject.semester.semesterNo}});await audit(tx,(req as any).user.id,'timetable.created','Timetable',r.id);return r;
    },{isolationLevel:'Serializable'});res.status(201).json({success:true,data});
  }catch(e){next(e);}
});
router.get('/audit',async(req,res,next)=>{
  try{const {page,limit,skip}=pageVars(req);const [data,total]=await Promise.all([prisma.auditLog.findMany({select:{id:true,action:true,entity:true,entityId:true,createdAt:true,changes:true,user:{select:{firstName:true,lastName:true}}},orderBy:{createdAt:'desc'},skip,take:limit}),prisma.auditLog.count()]);res.json({success:true,data,meta:{page,limit,total}});}catch(e){next(e);}
});
router.post('/fees',body(z.object({studentId:id,type:z.enum(['TUITION','HOSTEL','TRANSPORT','LIBRARY','LAB','SPORTS','OTHER']),amount:z.number().positive().finite().max(1e8).refine(v=>Math.abs(v*100-Math.round(v*100))<1e-5,'Use at most two decimal places'),dueDate:z.string().datetime()}).strict()),async(req,res,next)=>{
 try{const b=req.body;const data=await prisma.$transaction(async tx=>{if(!await tx.student.findUnique({where:{id:b.studentId}}))throw new AppError('Student not found',404);const r=await tx.feePayment.create({data:{...b,dueDate:new Date(b.dueDate)}});await audit(tx,(req as any).user.id,'fee.created','FeePayment',r.id);return r;});res.status(201).json({success:true,data});}catch(e){next(e);}
});
router.patch('/fees/:id',body(z.object({status:z.enum(['PENDING','OVERDUE','PAID','REFUNDED']),transactionId:z.string().trim().min(3).max(100).optional()}).strict()),async(req,res,next)=>{
 try{const b=req.body;if(['PAID','REFUNDED'].includes(b.status)&&!b.transactionId)throw new AppError('Enter an independently verified transaction reference',400);const data=await prisma.$transaction(async tx=>{const current=await tx.feePayment.findUnique({where:{id:req.params.id}});if(!current)throw new AppError('Fee not found',404);const transitions={PENDING:['OVERDUE','PAID'],OVERDUE:['PENDING','PAID'],PAID:['REFUNDED'],REFUNDED:[]};if(!transitions[current.status].includes(b.status))throw new AppError('Invalid fee status transition',409);const reference=b.transactionId?.toUpperCase();if(['PAID','REFUNDED'].includes(b.status)){if(await tx.feePayment.findFirst({where:{transactionId:{equals:reference,mode:'insensitive'}}}))throw new AppError('Transaction reference already recorded',409);await tx.feeLedgerEvent.create({data:{feeId:current.id,reference,kind:b.status==='PAID'?'PAYMENT':'REFUND',amount:current.amount,recordedBy:(req as any).user.id}});}
   const r=await tx.feePayment.updateMany({where:{id:current.id,status:current.status},data:{status:b.status,transactionId:b.status==='PAID'?reference:undefined,paidDate:b.status==='PAID'?new Date():b.status==='REFUNDED'?current.paidDate:null}});if(!r.count)throw new AppError('Fee status changed; refresh and retry',409);await audit(tx,(req as any).user.id,'fee.status_recorded','FeePayment',current.id,{status:b.status});return {id:current.id,status:b.status};},{isolationLevel:'Serializable'});res.json({success:true,data});}catch(e){next(e);}
});
router.post('/guardians',body(z.object({parentUserId:id,studentId:id,relation:text,isActive:z.boolean().default(true)}).strict()),async(req,res,next)=>{
 try{const b=req.body;const data=await prisma.$transaction(async tx=>{
   const parent=await tx.parent.findUnique({where:{userId:b.parentUserId},select:{id:true}});
   if(!parent||!await tx.student.findUnique({where:{id:b.studentId}}))throw new AppError('Parent or student not found',404);
   const r=await tx.guardianLink.upsert({where:{parentId_studentId:{parentId:parent.id,studentId:b.studentId}},create:{parentId:parent.id,studentId:b.studentId,relation:b.relation,isActive:b.isActive},update:{relation:b.relation,isActive:b.isActive}});
   await audit(tx,(req as any).user.id,'guardian.link_changed','GuardianLink',r.id,{isActive:b.isActive});return r;
 });res.json({success:true,data});}catch(e){next(e);}
});
router.patch('/semesters/:id/status',body(z.object({isActive:z.boolean()}).strict()),async(req,res,next)=>{
 try{const data=await prisma.$transaction(async tx=>{const result=await tx.semester.updateMany({where:{id:req.params.id},data:{isActive:req.body.isActive}});if(!result.count)throw new AppError('Semester not found',404);await audit(tx,(req as any).user.id,'semester.status_changed','Semester',req.params.id,{isActive:req.body.isActive});return {id:req.params.id,isActive:req.body.isActive};});res.json({success:true,data});}catch(e){next(e);}
});
router.patch('/students/:id/semester',body(z.object({semester:z.number().int().min(1).max(12)}).strict()),async(req,res,next)=>{
 try{const data=await prisma.$transaction(async tx=>{const student=await tx.student.findUnique({where:{id:req.params.id},select:{id:true,semester:true}});if(!student)throw new AppError('Student not found',404);if(student.semester===req.body.semester)return student;
   await tx.enrollment.updateMany({where:{studentId:student.id,isActive:true,subject:{semester:{semesterNo:{not:req.body.semester}}}},data:{isActive:false}});
   const updated=await tx.student.update({where:{id:student.id},data:{semester:req.body.semester},select:{id:true,semester:true}});
   await audit(tx,(req as any).user.id,'student.semester_changed','Student',student.id,{from:student.semester,to:req.body.semester});return updated;
 },{isolationLevel:'Serializable'});res.json({success:true,data});}catch(e){next(e);}
});
router.post('/users/:id/reset-mfa',body(z.object({adminPassword:z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72),code:z.string().trim().max(35).optional()}).strict()),async(req,res,next)=>{
 try{const actor=(req as any).user;await confirmSensitiveAction(actor.id,req.body.adminPassword,req.body.code);
   await prisma.$transaction(async tx=>{
     const changed=await tx.user.updateMany({where:{id:req.params.id,role:{not:'ADMIN'}},data:{mfaEnabled:false,mfaSecretCipher:null,sessionVersion:{increment:1}}});
     if(!changed.count)throw new AppError('Account not found or administrator reset prohibited',404);
     await tx.mfaRecoveryCode.deleteMany({where:{userId:req.params.id}});
     await audit(tx,actor.id,'account.mfa_reset','User',req.params.id);
   });res.json({success:true,message:'Authenticator reset; prior sessions revoked.'});
 }catch(e){next(e);}
});
export default router;
