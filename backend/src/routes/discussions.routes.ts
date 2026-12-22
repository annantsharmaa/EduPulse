import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../config/database';
import {authenticate,authorize} from '../middleware/auth.middleware';
import {validate} from '../middleware/validate';
import {subjectScope} from '../services/access.service';
import {AppError} from '../utils/error';
import {audit} from '../services/audit.service';
const router=Router();
router.use(authenticate,authorize('STUDENT','FACULTY','HOD','ADMIN'));
const author={select:{firstName:true,lastName:true,role:true}} as const;
const page=(req:any)=>{const page=Number(req.query.page??1),limit=Number(req.query.limit??20);if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>50)throw new AppError('Invalid pagination',400);return {page,limit,skip:(page-1)*limit,take:limit};};
router.get('/',async(req,res,next)=>{
 try{const actor=(req as any).user,{page:p,limit,skip,take}=page(req);
  const where={subject:await subjectScope(actor),archived:false,...(typeof req.query.subjectId==='string'?{subjectId:req.query.subjectId}:{})};
  const [data,total]=await Promise.all([prisma.discussion.findMany({where,select:{id:true,title:true,body:true,author,createdAt:true,subject:{select:{code:true,name:true}},_count:{select:{replies:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip,take}),prisma.discussion.count({where})]);
  res.json({success:true,data,meta:{page:p,limit,total}});
 }catch(e){next(e);}
});
router.post('/',authorize('STUDENT','FACULTY','HOD'),validate(z.object({body:z.object({subjectId:z.string().min(1).max(100),title:z.string().trim().min(3).max(150),body:z.string().trim().min(1).max(2000)}).strict()})),async(req,res,next)=>{
 try{const actor=(req as any).user;
  if(!await prisma.subject.findFirst({where:{AND:[{id:req.body.subjectId},await subjectScope(actor,true)]},select:{id:true}}))throw new AppError('Subject not found',404);
  const data=await prisma.discussion.create({data:{...req.body,authorId:actor.id},select:{id:true,title:true}});res.status(201).json({success:true,data});
 }catch(e){next(e);}
});
router.get('/:id/replies',async(req,res,next)=>{
 try{const actor=(req as any).user,{page:p,limit,skip,take}=page(req);
  const visible=await prisma.discussion.findFirst({where:{id:req.params.id,archived:false,subject:await subjectScope(actor)},select:{id:true}});
  if(!visible)throw new AppError('Discussion not found',404);
  const where={discussionId:visible.id};
  const [data,total]=await Promise.all([prisma.discussionReply.findMany({where,select:{id:true,body:true,author,createdAt:true},orderBy:[{createdAt:'asc'},{id:'asc'}],skip,take}),prisma.discussionReply.count({where})]);
  res.json({success:true,data,meta:{page:p,limit,total}});
 }catch(e){next(e);}
});
router.post('/:id/replies',authorize('STUDENT','FACULTY','HOD'),validate(z.object({body:z.object({body:z.string().trim().min(1).max(2000)}).strict()})),async(req,res,next)=>{
 try{const actor=(req as any).user,scope=await subjectScope(actor,true);
  const data=await prisma.$transaction(async tx=>{const visible=await tx.discussion.findFirst({where:{id:req.params.id,archived:false,subject:scope},select:{id:true}});if(!visible)throw new AppError('Discussion not found',404);return tx.discussionReply.create({data:{discussionId:visible.id,authorId:actor.id,body:req.body.body},select:{id:true}});},{isolationLevel:'Serializable'});
  res.status(201).json({success:true,data});
 }catch(e){next(e);}
});
router.post('/:id/archive',authorize('FACULTY','HOD','ADMIN'),async(req,res,next)=>{
 try{const actor=(req as any).user,scope=await subjectScope(actor);
  await prisma.$transaction(async tx=>{const r=await tx.discussion.updateMany({where:{id:req.params.id,archived:false,subject:scope},data:{archived:true}});if(!r.count)throw new AppError('Discussion not found',404);await audit(tx,actor.id,'discussion.archived','Discussion',req.params.id);});res.json({success:true});
 }catch(e){next(e);}
});
export default router;
