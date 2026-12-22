import {Router} from 'express';
import {authenticate} from '../middleware/auth.middleware';
import {prisma} from '../config/database';
import {studentScope,subjectScope} from '../services/access.service';
import {AppError} from '../utils/error';
const router=Router();
router.get('/',authenticate,async(req,res,next)=>{
 try{
  const page=Number(req.query.page??1),limit=Number(req.query.limit??25);
  const search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
  if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
  const actor=(req as any).user,student=await studentScope(actor),subject=await subjectScope(actor);
  const personal=['STUDENT','PARENT'].includes(actor.role);
  const attendanceWhere=personal?{student}:{student,subject};
  // Select only the visible page of subjects (including historical own records)
  // before grouping attendance. Do not materialize all subjects/statuses.
  const subjectWhere={attendance:{some:attendanceWhere},...(search?{OR:[{code:{contains:search,mode:'insensitive' as const}},{name:{contains:search,mode:'insensitive' as const}}]}:{})};
  const [names,total]=await Promise.all([
   prisma.subject.findMany({where:subjectWhere,select:{id:true,name:true,code:true},orderBy:{code:'asc'},skip:(page-1)*limit,take:limit}),
   prisma.subject.count({where:subjectWhere})
  ]);
  const groups=names.length?await prisma.attendance.groupBy({by:['subjectId','status'],where:{AND:[attendanceWhere,{subjectId:{in:names.map(s=>s.id)}}]},_count:{_all:true}}):[];
  const bySubject=new Map();for(const g of groups){if(!['PRESENT','LATE','ONLINE','ABSENT'].includes(g.status))continue;const list=bySubject.get(g.subjectId)||[];list.push(g);bySubject.set(g.subjectId,list);}
  const data=names.map(s=>{
   const counts=bySubject.get(s.id)||[];
   const records=counts.reduce((n,g)=>n+g._count._all,0),present=counts.filter(g=>g.status!=='ABSENT').reduce((n,g)=>n+g._count._all,0);
   const rate=records?Math.round(present/records*100):null;
   return {...s,records,present,rate,indicator:records<5?'insufficient_data':rate<75?'review_attendance':'on_track'};
  });
  res.json({success:true,data,meta:{page,limit,total},method:{minimumRecords:5,threshold:75,description:'Descriptive attendance signal, not a prediction or automated decision.'}});
 }catch(e){next(e);}
});
export default router;
