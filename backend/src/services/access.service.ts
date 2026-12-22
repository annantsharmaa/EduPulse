import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/error';
import {config} from '../config';

export type Actor={id:string;role:string;sid:string};
export const studentSelect={id:true,rollNumber:true,semester:true,department:{select:{id:true,name:true,code:true}},user:{select:{firstName:true,lastName:true}}} as const;

export async function staffProfile(actor:Actor,db:Prisma.TransactionClient=prisma) {
  const faculty=await db.faculty.findFirst({where:{userId:actor.id,user:{isActive:true,role:{in:['FACULTY','HOD']}}},select:{id:true,departmentId:true}});
  if(!faculty) throw new AppError('Staff profile missing',403);
  return faculty;
}
export async function studentScope(actor:Actor):Promise<Prisma.StudentWhereInput> {
  if(actor.role==='ADMIN') return {};
  if(actor.role==='FACULTY'||actor.role==='HOD') return {departmentId:(await staffProfile(actor)).departmentId};
  if(actor.role==='STUDENT') return {userId:actor.id};
  if(actor.role==='PARENT') return {guardianLinks:{some:{isActive:true,parent:{userId:actor.id}}}};
  throw new AppError('Forbidden',403);
}
export const activeTerm=()=>{const day=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:config.institutionTimezone}).format(new Date());return {semester:{isActive:true,startDate:{lte:new Date(day+'T23:59:59Z')},endDate:{gte:new Date(day)}}};};
export async function subjectScope(actor:Actor,current=false):Promise<Prisma.SubjectWhereInput> {
  let scope:Prisma.SubjectWhereInput;
  if(actor.role==='ADMIN') scope={};
  else if(actor.role==='FACULTY') scope={facultyId:(await staffProfile(actor)).id};
  else if(actor.role==='HOD') scope={departmentId:(await staffProfile(actor)).departmentId};
  else scope={enrollments:{some:{isActive:true,student:await studentScope(actor)}}};
  return current?{AND:[scope,activeTerm()]}:scope;
}
export async function requireAssignedSubject(actor:Actor,id:string,db:Prisma.TransactionClient=prisma) {
  if(actor.role!=='FACULTY') throw new AppError('Only assigned faculty may mark attendance',403);
  const faculty=await staffProfile(actor,db);
  const subject=await db.subject.findFirst({where:{id,facultyId:faculty.id,departmentId:faculty.departmentId,...activeTerm()},select:{id:true,departmentId:true,facultyId:true,semester:{select:{semesterNo:true}}}});
  if(!subject) throw new AppError('Subject not found',404);
  return subject;
}

export async function subjectRoster(actor:Actor,subjectId:string){
  if(actor.role==='FACULTY')await requireAssignedSubject(actor,subjectId);
  else if(actor.role!=='ADMIN'&&actor.role!=='HOD')throw new AppError('Forbidden',403);
  const subject=await prisma.subject.findFirst({where:{AND:[await subjectScope(actor),{id:subjectId}]},select:{id:true}});
  if(!subject)throw new AppError('Subject not found',404);
  return {AND:[await studentScope(actor),{enrollments:{some:{subjectId,isActive:true}}}]} as Prisma.StudentWhereInput;
}
