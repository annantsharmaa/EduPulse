import { Router, Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { config } from '../config';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { AppError } from '../utils/error';
import { Actor, staffProfile, studentScope } from '../services/access.service';
import { audit } from '../services/audit.service';
import campusRoutes from './campus.routes';

const router = Router();
router.use(campusRoutes);
const actorOf=(req:Request)=>(req as Request & {user:Actor}).user;
const pageOf=(req:Request)=>{
  const page=Number(req.query.page??1),limit=Number(req.query.limit??25);
  if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
  return {page,limit,skip:(page-1)*limit,take:limit};
};
const str=(max:number)=>z.string().trim().min(1).max(max);
const codes=z.array(str(64).toUpperCase()).min(1).max(100).refine(x=>new Set(x).size===x.length,'Duplicate copy codes');
const bookSchema=z.object({title:str(200),author:str(160),isbn:str(32).optional(),category:str(80).optional(),copyCodes:codes}).strict();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,'Invalid date');
const today=()=>new Date(new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:config.institutionTimezone}).format(new Date()));
const outputPage=(data:unknown,total:number,p:{page:number;limit:number})=>({success:true,data,meta:{page:p.page,limit:p.limit,total}});

router.get('/library/books',authenticate,async(req,res,next)=>{
  try{
    const p=pageOf(req),search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
    const where:Prisma.LibraryBookWhereInput=search?{OR:['title','author','isbn','category'].map(field=>({[field]:{contains:search,mode:'insensitive'}}))}:{};
    const result=await prisma.$transaction(async tx=>{
      const [books,total]=await Promise.all([
        tx.libraryBook.findMany({where,select:{id:true,title:true,author:true,isbn:true,category:true},orderBy:[{title:'asc'},{id:'asc'}],skip:p.skip,take:p.take}),
        tx.libraryBook.count({where})
      ]);
      const bookIds=books.map(b=>b.id);
      const [all,available]=await Promise.all([
        tx.libraryCopy.groupBy({by:['bookId'],where:{bookId:{in:bookIds},active:true},_count:{_all:true}}),
        tx.libraryCopy.groupBy({by:['bookId'],where:{bookId:{in:bookIds},active:true,loans:{none:{returnedAt:null}}},_count:{_all:true}})
      ]);
      const counts=new Map(all.map(x=>[x.bookId,x._count._all])), free=new Map(available.map(x=>[x.bookId,x._count._all]));
      return outputPage(books.map(b=>({...b,totalCopies:counts.get(b.id)??0,availableCopies:free.get(b.id)??0})),total,p);
    },{isolationLevel:'RepeatableRead'});
    res.json(result);
  }catch(e){next(e);}
});
router.post('/library/books',authenticate,authorize('ADMIN'),validate(z.object({body:bookSchema})),async(req,res,next)=>{
  try{
    const actor=actorOf(req);
    const {copyCodes,...book}=req.body as z.infer<typeof bookSchema>;
    const record=await prisma.$transaction(async tx=>{
      const created=await tx.libraryBook.create({data:{...book,copies:{create:copyCodes.map(code=>({code}))}}});
      await audit(tx,actor.id,'library.book.created','LibraryBook',created.id,{copyCount:copyCodes.length});
      return {...created,totalCopies:copyCodes.length,availableCopies:copyCodes.length};
    });
    res.status(201).json({success:true,data:record});
  }catch(e){next(e);}
});
router.post('/library/books/:id/copies',authenticate,authorize('ADMIN'),validate(z.object({body:z.object({copyCodes:codes}).strict()})),async(req,res,next)=>{
  try{
    const actor=actorOf(req);
    const result=await prisma.$transaction(async tx=>{
      if(!await tx.libraryBook.findUnique({where:{id:req.params.id},select:{id:true}}))throw new AppError('Book not found',404);
      const added=await tx.libraryCopy.createMany({data:(req.body.copyCodes as string[]).map(code=>({code,bookId:req.params.id}))});
      await audit(tx,actor.id,'library.copies.added','LibraryBook',req.params.id,{count:added.count});
      return added;
    });
    res.status(201).json({success:true,data:result});
  }catch(e){next(e);}
});
const loanInclude={
  copy:{select:{id:true,code:true,book:{select:{id:true,title:true,author:true}}}},
  student:{select:{id:true,rollNumber:true,user:{select:{firstName:true,lastName:true}}}}
} as const;
type Loan=Prisma.LibraryLoanGetPayload<{include:typeof loanInclude}>;
function formatLoan(loan:Loan,day=today()){
  const {copy,issuedBy,returnedBy,...rest}=loan;
  return {...rest,copy:{id:copy.id,code:copy.code},book:copy.book,status:loan.returnedAt?'RETURNED':loan.dueDate<day?'OVERDUE':'ACTIVE'};
}
router.get('/library/loans',authenticate,authorize('ADMIN','STUDENT','PARENT'),async(req,res,next)=>{
  try{
    const p=pageOf(req),day=today(),status=req.query.status,search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
    if(status!==undefined&&!['ACTIVE','OVERDUE','RETURNED'].includes(String(status)))throw new AppError('Invalid loan status',400);
    const where:Prisma.LibraryLoanWhereInput={student:await studentScope(actorOf(req)),...(search?{OR:[{copy:{code:{contains:search,mode:'insensitive'}}},{copy:{book:{title:{contains:search,mode:'insensitive'}}}},{student:{rollNumber:{contains:search,mode:'insensitive'}}}]}:{}),...(status==='RETURNED'?{returnedAt:{not:null}}:status==='OVERDUE'?{returnedAt:null,dueDate:{lt:day}}:status==='ACTIVE'?{returnedAt:null,dueDate:{gte:day}}:{})};
    const [records,total]=await prisma.$transaction([prisma.libraryLoan.findMany({where,include:loanInclude,orderBy:[{checkedOutAt:'desc'},{id:'desc'}],skip:p.skip,take:p.take}),prisma.libraryLoan.count({where})],{isolationLevel:'RepeatableRead'});
    res.json(outputPage(records.map(x=>formatLoan(x,day)),total,p));
  }catch(e){next(e);}
});
router.post('/library/loans',authenticate,authorize('ADMIN'),validate(z.object({body:z.object({bookId:str(100),studentId:str(100),dueDate:date}).strict()})),async(req,res,next)=>{
  try{
    const actor=actorOf(req),day=today(),dueDate=new Date(req.body.dueDate);
    if(dueDate<day||dueDate.getTime()>day.getTime()+366*86400000)throw new AppError('Due date must be within the next year',400);
    const loan=await prisma.$transaction(async tx=>{
      const student=await tx.student.findFirst({where:{id:req.body.studentId,user:{isActive:true,role:'STUDENT'}},select:{id:true,userId:true}});
      if(!student)throw new AppError('Student not found',404);
      if(!await tx.libraryBook.findUnique({where:{id:req.body.bookId},select:{id:true}}))throw new AppError('Book not found',404);
      const copy=await tx.libraryCopy.findFirst({where:{bookId:req.body.bookId,active:true,loans:{none:{returnedAt:null}}},orderBy:{code:'asc'},select:{id:true}});
      if(!copy)throw new AppError('No copy available',409);
      const issued=await tx.libraryLoan.create({data:{copyId:copy.id,studentId:student.id,dueDate,issuedBy:actor.id},include:loanInclude});
      await audit(tx,actor.id,'library.loan.issued','LibraryLoan',issued.id,{copyId:copy.id,studentId:student.id});
      await tx.notification.create({data:{userId:student.userId,type:'INFO',title:'Library book checked out',message:'Return '+issued.copy.book.title+' by '+req.body.dueDate+'.'}});
      return issued;
    },{isolationLevel:'Serializable'});
    res.status(201).json({success:true,data:formatLoan(loan,day)});
  }catch(e){next(e);}
});
router.patch('/library/loans/:id/return',authenticate,authorize('ADMIN'),async(req,res,next)=>{
  try{
    const actor=actorOf(req);
    const loan=await prisma.$transaction(async tx=>{
      const result=await tx.libraryLoan.updateMany({where:{id:req.params.id,returnedAt:null},data:{returnedAt:new Date(),returnedBy:actor.id}});
      if(!result.count)throw new AppError('Open loan not found',404);
      const record=await tx.libraryLoan.findUniqueOrThrow({where:{id:req.params.id},include:loanInclude});
      await audit(tx,actor.id,'library.loan.returned','LibraryLoan',record.id);
      return record;
    });
    res.json({success:true,data:formatLoan(loan)});
  }catch(e){next(e);}
});

const category=z.enum(['ACADEMIC','ADMINISTRATIVE','HOSTEL','TRANSPORT','IT','LIBRARY','OTHER']);
const priority=z.enum(['LOW','MEDIUM','HIGH','URGENT']);
const requestStatus=z.enum(['PENDING','IN_PROGRESS','RESOLVED','REJECTED','CANCELLED']);
const requestSelect={
  id:true,userId:true,category:true,title:true,description:true,priority:true,status:true,resolution:true,resolvedAt:true,createdAt:true,updatedAt:true,
  user:{select:{firstName:true,lastName:true,role:true}}
} as const;
async function requestScope(actor:Actor,db:Prisma.TransactionClient=prisma):Promise<Prisma.ComplaintWhereInput>{
  if(actor.role==='ADMIN')return {};
  if(actor.role==='HOD'){
    const dept=(await staffProfile(actor,db)).departmentId;
    // HODs only need academic service requests, not sensitive accommodation/finance/IT complaints.
    return {OR:[{userId:actor.id},{category:'ACADEMIC',OR:[{student:{departmentId:dept}},{faculty:{departmentId:dept}}]}]};
  }
  return {userId:actor.id};
}
router.get('/requests',authenticate,authorize('ADMIN','HOD','FACULTY','STUDENT'),async(req,res,next)=>{
  try{
    const p=pageOf(req),status=req.query.status,search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
    if(status!==undefined&&!requestStatus.safeParse(status).success)throw new AppError('Invalid request status',400);
    const where:Prisma.ComplaintWhereInput={AND:[await requestScope(actorOf(req)),status?{status:status as z.infer<typeof requestStatus>} :{},search?{OR:[{title:{contains:search,mode:'insensitive'}},{description:{contains:search,mode:'insensitive'}}]}:{}]};
    const [records,total]=await prisma.$transaction([prisma.complaint.findMany({where,select:requestSelect,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:p.skip,take:p.take}),prisma.complaint.count({where})],{isolationLevel:'RepeatableRead'});
    res.json(outputPage(records,total,p));
  }catch(e){next(e);}
});
router.post('/requests',authenticate,authorize('STUDENT','FACULTY','HOD'),validate(z.object({body:z.object({category,title:str(120),description:z.string().trim().min(10).max(4000),priority:priority.default('MEDIUM')}).strict()})),async(req,res,next)=>{
  try{
    const actor=actorOf(req);
    const record=await prisma.$transaction(async tx=>{
      const profile=actor.role==='STUDENT'?{studentId:(await tx.student.findUnique({where:{userId:actor.id},select:{id:true}}))?.id}:{facultyId:(await staffProfile(actor,tx)).id};
      if(!profile.studentId&&!profile.facultyId)throw new AppError('Profile missing',403);
      const created=await tx.complaint.create({data:{...req.body,...profile,userId:actor.id,files:[]},select:requestSelect});
      await audit(tx,actor.id,'service.request.created','Complaint',created.id,{category:created.category});
      return created;
    });
    res.status(201).json({success:true,data:record});
  }catch(e){next(e);}
});
router.patch('/requests/:id',authenticate,authorize('ADMIN','HOD'),validate(z.object({body:z.object({status:z.enum(['IN_PROGRESS','RESOLVED','REJECTED']),resolution:str(2000).optional()}).strict()})),async(req,res,next)=>{
  try{
    const actor=actorOf(req),{status,resolution}=req.body;
    if(status!=='IN_PROGRESS'&&!resolution)throw new AppError('A resolution is required',400);
    const record=await prisma.$transaction(async tx=>{
      const scope=await requestScope(actor,tx);
      const result=await tx.complaint.updateMany({where:{AND:[scope,{id:req.params.id,userId:{not:actor.id},status:status==='IN_PROGRESS'?'PENDING':{in:['PENDING','IN_PROGRESS']}}]},data:{status,assignedTo:actor.id,resolution:resolution??null,resolvedAt:status==='IN_PROGRESS'?null:new Date()}});
      if(!result.count)throw new AppError('Actionable request not found',404);
      const updated=await tx.complaint.findUniqueOrThrow({where:{id:req.params.id},select:requestSelect});
      await audit(tx,actor.id,'service.request.reviewed','Complaint',updated.id,{status});
      await tx.notification.create({data:{userId:updated.userId,type:'INFO',title:'Service request updated',message:'Your service request is '+status.toLowerCase().replace('_',' ')+'.'}});
      return updated;
    },{isolationLevel:'Serializable'});
    res.json({success:true,data:record});
  }catch(e){next(e);}
});
router.post('/requests/:id/cancel',authenticate,authorize('STUDENT','FACULTY','HOD'),async(req,res,next)=>{
  try{
    const actor=actorOf(req);
    const record=await prisma.$transaction(async tx=>{
      const result=await tx.complaint.updateMany({where:{id:req.params.id,userId:actor.id,status:'PENDING'},data:{status:'CANCELLED',resolvedAt:new Date()}});
      if(!result.count)throw new AppError('Pending request not found',404);
      await audit(tx,actor.id,'service.request.cancelled','Complaint',req.params.id);
      return tx.complaint.findUniqueOrThrow({where:{id:req.params.id},select:requestSelect});
    });
    res.json({success:true,data:record});
  }catch(e){next(e);}
});
export default router;
