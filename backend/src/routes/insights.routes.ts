import {Router} from 'express';
import {authenticate} from '../middleware/auth.middleware';
import {prisma} from '../config/database';
import {studentScope,subjectScope} from '../services/access.service';
const router=Router();
router.get('/',authenticate,async(req,res,next)=>{
 try{
  const actor=(req as any).user,student=await studentScope(actor),subject=await subjectScope(actor);
  const personal=['STUDENT','PARENT'].includes(actor.role);
  const where=personal?{student}:{student,subject};
  const groups=await prisma.attendance.groupBy({by:['subjectId','status'],where,_count:{_all:true}});
  const names=await prisma.subject.findMany({where:{id:{in:[...new Set(groups.map(g=>g.subjectId))]}},select:{id:true,name:true,code:true}});
  const bySubject=new Map();for(const g of groups){if(!['PRESENT','LATE','ONLINE','ABSENT'].includes(g.status))continue;const list=bySubject.get(g.subjectId)||[];list.push(g);bySubject.set(g.subjectId,list);}
  const data=names.map(s=>{
   const counts=bySubject.get(s.id)||[];
   const records=counts.reduce((n,g)=>n+g._count._all,0),present=counts.filter(g=>g.status!=='ABSENT').reduce((n,g)=>n+g._count._all,0);
   const rate=records?Math.round(present/records*100):null;
   return {...s,records,present,rate,indicator:records<5?'insufficient_data':rate<75?'review_attendance':'on_track'};
  }).sort((a,b)=>a.code.localeCompare(b.code));
  res.json({success:true,data,method:{minimumRecords:5,threshold:75,description:'Descriptive attendance signal, not a prediction or automated decision.'}});
 }catch(e){next(e);}
});
export default router;
