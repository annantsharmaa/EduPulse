import {Router} from 'express';
import {authenticate} from '../middleware/auth.middleware';
import {prisma} from '../config/database';
import {subjectScope} from '../services/access.service';
import {AppError} from '../utils/error';
const router=Router();
router.get('/subjects',authenticate,async(req,res,next)=>{
  try{const page=Number(req.query.page??1),limit=Number(req.query.limit??25),search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
    if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
    const actor=(req as any).user;const scope=await subjectScope(actor,actor.role!=='ADMIN');
    const where={AND:[scope,search?{OR:[{name:{contains:search,mode:'insensitive' as const}},{code:{contains:search,mode:'insensitive' as const}}]}:{}]};
    const [data,total]=await Promise.all([prisma.subject.findMany({where,select:{id:true,name:true,code:true,departmentId:true,semester:{select:{semesterNo:true}}},orderBy:{code:'asc'},skip:(page-1)*limit,take:limit}),prisma.subject.count({where})]);
    res.json({success:true,data,meta:{page,limit,total}});
  }catch(e){next(e);}
});
export default router;
