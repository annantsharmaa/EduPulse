import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { studentScope,studentSelect,subjectRoster } from '../services/access.service';
import { AppError } from '../utils/error';
export class StudentController {
  async getStudents(req:Request,res:Response,next:NextFunction) {
    try{
      const actor=(req as any).user;
      const scope=typeof req.query.subjectId==='string'?await subjectRoster(actor,req.query.subjectId):await studentScope(actor);
      const page=Number(req.query.page??1),limit=Number(req.query.limit??25);
      if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100) throw new AppError('Invalid pagination',400);
      const search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
      const where={AND:[scope,search?{OR:[{rollNumber:{contains:search,mode:'insensitive' as const}},{user:{firstName:{contains:search,mode:'insensitive' as const}}},{user:{lastName:{contains:search,mode:'insensitive' as const}}}]}:{}]};
      const [data,total]=await Promise.all([prisma.student.findMany({where,select:studentSelect,orderBy:{rollNumber:'asc'},skip:(page-1)*limit,take:limit}),prisma.student.count({where})]);
      res.json({success:true,data,meta:{page,limit,total}});
    }catch(e){next(e);}
  }
  async getStudentById(req:Request,res:Response,next:NextFunction) {
    try{
      const student=await prisma.student.findFirst({where:{AND:[await studentScope((req as any).user),{id:req.params.id}]},select:studentSelect});
      if(!student) throw new AppError('Student not found',404);
      res.json({success:true,data:student});
    }catch(e){next(e);}
  }
}
