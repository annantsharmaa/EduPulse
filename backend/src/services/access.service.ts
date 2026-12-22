import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/error';

export type Actor={id:string;role:string;sid:string};
export const studentSelect={id:true,rollNumber:true,semester:true,department:{select:{id:true,name:true,code:true}},user:{select:{firstName:true,lastName:true}}} as const;

export async function staffProfile(actor:Actor) {
  const faculty=await prisma.faculty.findUnique({where:{userId:actor.id},select:{id:true,departmentId:true}});
  if(!faculty) throw new AppError('Staff profile missing',403);
  return faculty;
}
export async function studentScope(actor:Actor):Promise<Prisma.StudentWhereInput> {
  if(actor.role==='ADMIN') return {};
  if(actor.role==='FACULTY'||actor.role==='HOD') return {departmentId:(await staffProfile(actor)).departmentId};
  if(actor.role==='STUDENT') return {userId:actor.id};
  if(actor.role==='PARENT') return {parents:{some:{userId:actor.id}}};
  throw new AppError('Forbidden',403);
}
export async function subjectScope(actor:Actor):Promise<Prisma.SubjectWhereInput> {
  if(actor.role==='ADMIN') return {};
  if(actor.role==='FACULTY') return {facultyId:(await staffProfile(actor)).id};
  if(actor.role==='HOD') return {departmentId:(await staffProfile(actor)).departmentId};
  return {enrollments:{some:{isActive:true,student:await studentScope(actor)}}};
}
export async function requireAssignedSubject(actor:Actor,id:string) {
  if(actor.role!=='FACULTY') throw new AppError('Only assigned faculty may mark attendance',403);
  const faculty=await staffProfile(actor);
  const subject=await prisma.subject.findFirst({where:{id,facultyId:faculty.id,departmentId:faculty.departmentId},select:{id:true,departmentId:true,facultyId:true,semester:{select:{semesterNo:true}}}});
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
