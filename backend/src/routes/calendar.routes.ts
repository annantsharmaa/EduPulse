import {Router} from 'express';
import {z} from 'zod';
import {prisma} from '../config/database';
import {authenticate,authorize} from '../middleware/auth.middleware';
import {validate} from '../middleware/validate';
import {staffProfile,studentScope} from '../services/access.service';
import {audit} from '../services/audit.service';
import {AppError} from '../utils/error';
import {Prisma} from '@prisma/client';
const router=Router();
const text=z.string().trim().min(1).max(150);
const date=z.iso.datetime({offset:true});
const id=z.string().min(1).max(100);
const record=z.object({title:text,description:z.string().trim().min(1).max(2000),kind:z.enum(['EVENT','DEADLINE','HOLIDAY','NOTICE']),startsAt:date,endsAt:date,departmentId:id.optional()}).strict().refine(x=>new Date(x.endsAt)>=new Date(x.startsAt),{message:'End must not precede start',path:['endsAt']});
const select={id:true,title:true,description:true,kind:true,startsAt:true,endsAt:true,archived:true,department:{select:{id:true,code:true,name:true}},createdAt:true} as const;
router.use(authenticate);
async function filter(actor:any):Promise<Prisma.CampusEventWhereInput>{
 if(actor.role==='ADMIN')return {};
 if(actor.role==='FACULTY'||actor.role==='HOD')return {OR:[{departmentId:null},{departmentId:(await staffProfile(actor)).departmentId}]};
 const students=await studentScope(actor);
 return {OR:[{departmentId:null},{department:{students:{some:students}}}]};
}
router.get('/events',async(req,res,next)=>{
 try{
  const actor=(req as any).user,page=Number(req.query.page??1),limit=Number(req.query.limit??25);
  if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
  if(req.query.search!==undefined&&typeof req.query.search!=='string')throw new AppError('Invalid search',400);
  const search=(req.query.search as string||'').trim().slice(0,100);
  const includePast=req.query.past==='true',includeArchived=req.query.archived==='true'&&actor.role==='ADMIN';
  const where:Prisma.CampusEventWhereInput={AND:[await filter(actor),...(includeArchived?[]:[{archived:false}]),...(includePast?[]:[{endsAt:{gte:new Date()}}]),...(search?[{OR:[{title:{contains:search,mode:'insensitive' as const}},{description:{contains:search,mode:'insensitive' as const}}]}]:[])]};
  const [data,total]=await Promise.all([prisma.campusEvent.findMany({where,select,orderBy:[{startsAt:'asc'},{id:'asc'}],skip:(page-1)*limit,take:limit}),prisma.campusEvent.count({where})]);
  res.json({success:true,data,meta:{page,limit,total}});
 }catch(e){next(e)}
});
router.post('/events',authorize('ADMIN','HOD'),validate(z.object({body:record})),async(req,res,next)=>{
 try{
  const actor=(req as any).user,b=req.body;
  let departmentId=b.departmentId||null;if(actor.role==='HOD'){const staff=await staffProfile(actor);if(departmentId&&departmentId!==staff.departmentId)throw new AppError('Forbidden department',403);departmentId=staff.departmentId}
  if(new Date(b.endsAt).getTime()-new Date(b.startsAt).getTime()>366*86400000)throw new AppError('Maximum event duration is one year',400);
  const data=await prisma.$transaction(async tx=>{
    if(departmentId&&!await tx.department.findUnique({where:{id:departmentId},select:{id:true}}))throw new AppError('Unknown department',404);
    const r=await tx.campusEvent.create({data:{title:b.title,description:b.description,kind:b.kind,startsAt:new Date(b.startsAt),endsAt:new Date(b.endsAt),departmentId,createdBy:actor.id},select});
    await audit(tx,actor.id,'campus.event_created','CampusEvent',r.id,{kind:b.kind,departmentId});return r;
  });
  res.status(201).json({success:true,data});
 }catch(e){next(e)}
});
router.patch('/events/:id/archive',authorize('ADMIN','HOD'),validate(z.object({body:z.object({}).strict()})),async(req,res,next)=>{
 try{
  const actor=(req as any).user,department=actor.role==='HOD'?(await staffProfile(actor)).departmentId:undefined;
  await prisma.$transaction(async tx=>{const r=await tx.campusEvent.updateMany({where:{id:req.params.id,archived:false,...(department?{departmentId:department}:{})},data:{archived:true}});
   if(!r.count)throw new AppError('Event not found or already archived',404);
   await audit(tx,actor.id,'campus.event_archived','CampusEvent',req.params.id);
  });
  res.json({success:true,message:'Event archived'});
 }catch(e){next(e)}
});
export default router;
