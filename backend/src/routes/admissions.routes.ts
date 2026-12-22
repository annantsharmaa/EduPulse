import {Router} from 'express';
import {z} from 'zod';
import {hashPassword} from '../services/password-work.service';
import {prisma} from '../config/database';
import {authenticate,authorize} from '../middleware/auth.middleware';
import {validate} from '../middleware/validate';
import {audit} from '../services/audit.service';
import {password} from '../validators/auth.validator';
import {AppError} from '../utils/error';
import {admissionSchema,candidateWrite,csvRows,validateCandidates,selectAdmission,publicAdmission} from '../services/admissions.service';

const router=Router();
router.use(authenticate,authorize('ADMIN'));
const body=(schema:z.ZodType)=>validate(z.object({body:schema}));
const csvBody=body(z.object({csv:z.string().min(1).max(102400)}).strict());
const status=z.enum(['PENDING','APPROVED','REJECTED']);
router.get('/',async(req,res,next)=>{
  try{
    const page=Number(req.query.page??1),limit=Number(req.query.limit??25);
    if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
    const s=status.safeParse(req.query.status);
    if(req.query.status!==undefined&&!s.success)throw new AppError('Invalid admission status',400);
    const search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
    const where={...(s.success?{status:s.data}:{}),...(search?{OR:[{email:{contains:search,mode:'insensitive' as const}},{rollNumber:{contains:search,mode:'insensitive' as const}},{firstName:{contains:search,mode:'insensitive' as const}},{lastName:{contains:search,mode:'insensitive' as const}}]}:{})};
    const [data,total]=await Promise.all([prisma.admissionApplication.findMany({where,select:selectAdmission,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*limit,take:limit}),prisma.admissionApplication.count({where})]);
    res.json({success:true,data:data.map(publicAdmission),meta:{page,limit,total}});
  }catch(e){next(e);}
});
router.post('/',body(admissionSchema),async(req,res,next)=>{
  try{
    const actor=(req as any).user.id;
    const data=await prisma.$transaction(async tx=>{
      const {rows,departments}=await validateCandidates(tx,[{line:1,data:req.body,errors:[]}]);
      if(rows[0].errors.length)throw new AppError(rows[0].errors.join('; '),departments.has(req.body.departmentCode)?409:400);
      const result=await tx.admissionApplication.create({data:candidateWrite(req.body,departments.get(req.body.departmentCode)!,actor),select:selectAdmission});
      await audit(tx,actor,'admission.staged','AdmissionApplication',result.id);
      return publicAdmission(result);
    },{isolationLevel:'Serializable'});
    res.status(201).json({success:true,data});
  }catch(e){next(e);}
});
router.post('/import/preview',csvBody,async(req,res,next)=>{
  try{
    const {rows}=await validateCandidates(prisma,csvRows(req.body.csv));
    res.json({success:true,data:{valid:rows.every(r=>!r.errors.length),total:rows.length,rows}});
  }catch(e){next(e);}
});
router.post('/import',csvBody,async(req,res,next)=>{
  try{
    const actor=(req as any).user.id;
    const data=await prisma.$transaction(async tx=>{
      const {rows,departments}=await validateCandidates(tx,csvRows(req.body.csv));
      if(rows.some(r=>r.errors.length))throw new AppError('CSV validation failed; preview the file again. No rows were imported.',400);
      const applications=[];
      for(const row of rows){
        const c=row.data!;
        const result=await tx.admissionApplication.create({data:candidateWrite(c,departments.get(c.departmentCode)!,actor),select:selectAdmission});
        await audit(tx,actor,'admission.staged','AdmissionApplication',result.id,{source:'csv'});
        applications.push(publicAdmission(result));
      }
      return {created:applications.length,applications};
    },{isolationLevel:'Serializable',timeout:15000});
    res.status(201).json({success:true,data});
  }catch(e){next(e);}
});
router.patch('/:id/review',body(z.discriminatedUnion('decision',[
  z.object({decision:z.literal('APPROVED'),password}).strict(),
  z.object({decision:z.literal('REJECTED'),reason:z.string().trim().min(3).max(300).refine(s=>!/[\x00-\x1f\x7f]/.test(s))}).strict()
])),async(req,res,next)=>{
  try{
    const actor=(req as any).user.id,b=req.body;
    const passwordHash=b.decision==='APPROVED'?await hashPassword(b.password):undefined;
    const data=await prisma.$transaction(async tx=>{
      const entry=await tx.admissionApplication.findUnique({where:{id:req.params.id}});
      if(!entry)throw new AppError('Application not found',404);
      if(entry.status!=='PENDING')throw new AppError('Application already reviewed',409);
      let studentId:string|undefined;
      if(b.decision==='APPROVED'){
        const [user,student]=await Promise.all([
          tx.user.findFirst({where:{email:{equals:entry.email,mode:'insensitive'}},select:{id:true}}),
          tx.student.findFirst({where:{rollNumber:{equals:entry.rollNumber,mode:'insensitive'}},select:{id:true}})
        ]);
        if(user||student)throw new AppError('Email or roll number is already registered; review this application again',409);
        const created=await tx.user.create({data:{email:entry.email,firstName:entry.firstName,lastName:entry.lastName,passwordHash:passwordHash!,role:'STUDENT',mustChangePassword:true,student:{create:{rollNumber:entry.rollNumber,departmentId:entry.departmentId,semester:entry.semester,admissionYear:entry.admissionYear,dob:entry.dob,batch:entry.batch}}},select:{student:{select:{id:true}}}});
        studentId=created.student!.id;
      }
      const changed=await tx.admissionApplication.updateMany({where:{id:entry.id,status:'PENDING'},data:{status:b.decision,reviewedBy:actor,reviewedAt:new Date(),studentId,rejectionReason:b.decision==='REJECTED'?b.reason:undefined}});
      if(!changed.count)throw new AppError('Application already reviewed',409);
      await audit(tx,actor,'admission.reviewed','AdmissionApplication',entry.id,{decision:b.decision,...(studentId?{studentId}:{})});
      return publicAdmission(await tx.admissionApplication.findUniqueOrThrow({where:{id:entry.id},select:selectAdmission}));
    },{isolationLevel:'Serializable'});
    res.json({success:true,data});
  }catch(e){next(e);}
});
export default router;
