import { Router,Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { authenticate,authorize } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import { AppError } from '../utils/error';
import { Actor,studentScope } from '../services/access.service';
import { audit } from '../services/audit.service';

const router=Router(), admin=[authenticate,authorize('ADMIN')], readers=[authenticate,authorize('ADMIN','STUDENT','PARENT')];
const actor=(req:Request)=>(req as Request & {user:Actor}).user;
const str=(max:number)=>z.string().trim().min(1).max(max);
const cap=z.coerce.number().int().min(1).max(1000);
const pageOf=(req:Request)=>{
  const page=Number(req.query.page??1),limit=Number(req.query.limit??25),search=typeof req.query.search==='string'?req.query.search.trim().slice(0,100):'';
  if(!Number.isSafeInteger(page)||page<1||page>10000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new AppError('Invalid pagination',400);
  return {page,limit,skip:(page-1)*limit,take:limit,search};
};
const contains=(search:string)=>({contains:search,mode:'insensitive' as const});
const list=(data:unknown,total:number,p:{page:number;limit:number})=>({success:true,data,meta:{page:p.page,limit:p.limit,total}});
const studentSelect={id:true,rollNumber:true,user:{select:{firstName:true,lastName:true}}} as const;
const ensureStudent=async(tx:Prisma.TransactionClient,id:string)=>{
  const s=await tx.student.findFirst({where:{id,user:{isActive:true,role:'STUDENT'}},select:{id:true,userId:true}});
  if(!s)throw new AppError('Student not found',404);return s;
};
const roomCount={_count:{select:{allocations:{where:{checkOut:null}}}}} as const;
const routeCount={_count:{select:{allocations:{where:{releasedAt:null}}}}} as const;
const occupancy=<T extends {capacity:number;_count:{allocations:number}}>(r:T)=>{const {_count,...data}=r;return {...data,occupied:_count.allocations,available:Math.max(0,r.capacity-_count.allocations)};};
const hostelSelect={id:true,student:{select:studentSelect},hostelName:true,roomNumber:true,checkIn:true,checkOut:true,status:true} as const;
const transportSelect={id:true,student:{select:studentSelect},route:true,busNumber:true,pickupPoint:true,driverName:true,driverPhone:true,releasedAt:true} as const;

router.get('/hostel/rooms',...admin,async(req,res,next)=>{
  try{const p=pageOf(req);const where:Prisma.HostelRoomWhereInput=p.search?{OR:[{hostelName:contains(p.search)},{roomNumber:contains(p.search)}]}:{};
    const [rows,total]=await prisma.$transaction([prisma.hostelRoom.findMany({where,include:roomCount,orderBy:[{hostelName:'asc'},{roomNumber:'asc'},{id:'asc'}],skip:p.skip,take:p.take}),prisma.hostelRoom.count({where})],{isolationLevel:'RepeatableRead'});
    res.json(list(rows.map(occupancy),total,p));
  }catch(e){next(e);}
});
router.post('/hostel/rooms',...admin,validate(z.object({body:z.object({hostelName:str(120),roomNumber:str(30).toUpperCase(),capacity:cap}).strict()})),async(req,res,next)=>{
  try{const room=await prisma.$transaction(async tx=>{const r=await tx.hostelRoom.create({data:req.body,include:roomCount});await audit(tx,actor(req).id,'hostel.room.created','HostelRoom',r.id);return r;});res.status(201).json({success:true,data:occupancy(room)});}catch(e){next(e);}
});
router.patch('/hostel/rooms/:id',...admin,validate(z.object({body:z.object({capacity:cap}).strict()})),async(req,res,next)=>{
  try{const room=await prisma.$transaction(async tx=>{
    const r=await tx.hostelRoom.findUnique({where:{id:req.params.id},include:roomCount});if(!r)throw new AppError('Room not found',404);
    if(req.body.capacity<r._count.allocations)throw new AppError('Capacity below current occupancy',409);
    const updated=await tx.hostelRoom.update({where:{id:r.id},data:{capacity:req.body.capacity},include:roomCount});
    await audit(tx,actor(req).id,'hostel.room.capacity.updated','HostelRoom',r.id,{capacity:updated.capacity});return updated;
  },{isolationLevel:'Serializable'});res.json({success:true,data:occupancy(room)});}catch(e){next(e);}
});
router.get('/hostel',...readers,async(req,res,next)=>{
  try{const p=pageOf(req);const where:Prisma.HostelAllocationWhereInput={student:await studentScope(actor(req)),...(p.search?{OR:[{hostelName:contains(p.search)},{roomNumber:contains(p.search)},{student:{rollNumber:contains(p.search)}}]}:{})};
    const [rows,total]=await prisma.$transaction([prisma.hostelAllocation.findMany({where,select:hostelSelect,orderBy:[{checkIn:'desc'},{id:'desc'}],skip:p.skip,take:p.take}),prisma.hostelAllocation.count({where})],{isolationLevel:'RepeatableRead'});
    res.json(list(rows,total,p));
  }catch(e){next(e);}
});
router.post('/hostel',...admin,validate(z.object({body:z.object({studentId:str(100),roomId:str(100)}).strict()})),async(req,res,next)=>{
  try{const record=await prisma.$transaction(async tx=>{
    const student=await ensureStudent(tx,req.body.studentId);
    const room=await tx.hostelRoom.findUnique({where:{id:req.body.roomId},include:roomCount});if(!room)throw new AppError('Room not found',404);
    const existing=await tx.hostelAllocation.findUnique({where:{studentId:student.id}});
    if(existing&&!existing.checkOut)throw new AppError('Student already has a hostel room',409);
    if(room._count.allocations>=room.capacity)throw new AppError('Room is full',409);
    const values={hostelRoomId:room.id,hostelName:room.hostelName,roomNumber:room.roomNumber,checkIn:new Date(),checkOut:null,status:'ACTIVE'};
    const saved=await tx.hostelAllocation.upsert({where:{studentId:student.id},create:{studentId:student.id,...values},update:values,select:hostelSelect});
    await audit(tx,actor(req).id,'hostel.allocated','HostelAllocation',saved.id,{roomId:room.id,studentId:student.id});
    await tx.notification.create({data:{userId:student.userId,type:'INFO',title:'Hostel room allocated',message:'Check your campus services for room details.'}});return saved;
  },{isolationLevel:'Serializable'});res.status(201).json({success:true,data:record});}catch(e){next(e);}
});
router.patch('/hostel/:id/release',...admin,async(req,res,next)=>{
  try{const record=await prisma.$transaction(async tx=>{
    if(!(await tx.hostelAllocation.updateMany({where:{id:req.params.id,checkOut:null},data:{checkOut:new Date(),status:'RELEASED'}})).count)throw new AppError('Active allocation not found',404);
    const saved=await tx.hostelAllocation.findUniqueOrThrow({where:{id:req.params.id},select:hostelSelect});
    await audit(tx,actor(req).id,'hostel.released','HostelAllocation',saved.id);return saved;
  },{isolationLevel:'Serializable'});res.json({success:true,data:record});}catch(e){next(e);}
});

router.get('/transport/routes',...admin,async(req,res,next)=>{
  try{const p=pageOf(req);const where:Prisma.CampusTransportRouteWhereInput=p.search?{OR:[{route:contains(p.search)},{busNumber:contains(p.search)}]}:{};
    const [rows,total]=await prisma.$transaction([prisma.campusTransportRoute.findMany({where,include:routeCount,orderBy:[{route:'asc'},{busNumber:'asc'},{id:'asc'}],skip:p.skip,take:p.take}),prisma.campusTransportRoute.count({where})],{isolationLevel:'RepeatableRead'});
    res.json(list(rows.map(occupancy),total,p));
  }catch(e){next(e);}
});
router.post('/transport/routes',...admin,validate(z.object({body:z.object({route:str(120),busNumber:str(30).toUpperCase(),driverName:str(100),driverPhone:z.string().trim().regex(/^\+?[0-9 ()-]{7,25}$/),capacity:cap}).strict()})),async(req,res,next)=>{
  try{const record=await prisma.$transaction(async tx=>{const r=await tx.campusTransportRoute.create({data:req.body,include:routeCount});await audit(tx,actor(req).id,'transport.route.created','CampusTransportRoute',r.id);return r;});res.status(201).json({success:true,data:occupancy(record)});}catch(e){next(e);}
});
router.patch('/transport/routes/:id',...admin,validate(z.object({body:z.object({capacity:cap}).strict()})),async(req,res,next)=>{
  try{const record=await prisma.$transaction(async tx=>{
    const r=await tx.campusTransportRoute.findUnique({where:{id:req.params.id},include:routeCount});if(!r)throw new AppError('Route not found',404);
    if(req.body.capacity<r._count.allocations)throw new AppError('Capacity below current occupancy',409);
    const updated=await tx.campusTransportRoute.update({where:{id:r.id},data:{capacity:req.body.capacity},include:routeCount});
    await audit(tx,actor(req).id,'transport.route.capacity.updated','CampusTransportRoute',r.id,{capacity:updated.capacity});return updated;
  },{isolationLevel:'Serializable'});res.json({success:true,data:occupancy(record)});}catch(e){next(e);}
});
router.get('/transport',...readers,async(req,res,next)=>{
  try{const p=pageOf(req);const where:Prisma.TransportAllocationWhereInput={student:await studentScope(actor(req)),releasedAt:null,...(p.search?{OR:[{route:contains(p.search)},{busNumber:contains(p.search)},{student:{rollNumber:contains(p.search)}}]}:{})};
    const [rows,total]=await prisma.$transaction([prisma.transportAllocation.findMany({where,select:transportSelect,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:p.skip,take:p.take}),prisma.transportAllocation.count({where})],{isolationLevel:'RepeatableRead'});
    res.json(list(rows,total,p));
  }catch(e){next(e);}
});
router.post('/transport',...admin,validate(z.object({body:z.object({studentId:str(100),routeId:str(100),pickupPoint:str(120)}).strict()})),async(req,res,next)=>{
  try{const record=await prisma.$transaction(async tx=>{
    const student=await ensureStudent(tx,req.body.studentId);
    const route=await tx.campusTransportRoute.findUnique({where:{id:req.body.routeId},include:routeCount});if(!route)throw new AppError('Route not found',404);
    const existing=await tx.transportAllocation.findUnique({where:{studentId:student.id}});
    if(existing&&!existing.releasedAt)throw new AppError('Student already has transport allocated',409);
    if(route._count.allocations>=route.capacity)throw new AppError('Route is full',409);
    const values={route:route.route,busNumber:route.busNumber,driverName:route.driverName,driverPhone:route.driverPhone,campusRouteId:route.id,pickupPoint:req.body.pickupPoint,releasedAt:null};
    const saved=await tx.transportAllocation.upsert({where:{studentId:student.id},create:{studentId:student.id,...values},update:values,select:transportSelect});
    await audit(tx,actor(req).id,'transport.allocated','TransportAllocation',saved.id,{routeId:route.id,studentId:student.id});
    await tx.notification.create({data:{userId:student.userId,type:'INFO',title:'Transport allocated',message:'Check your campus services for bus and pickup details.'}});return saved;
  },{isolationLevel:'Serializable'});res.status(201).json({success:true,data:record});}catch(e){next(e);}
});
router.delete('/transport/:id',...admin,async(req,res,next)=>{
  try{await prisma.$transaction(async tx=>{
    if(!(await tx.transportAllocation.updateMany({where:{id:req.params.id,releasedAt:null},data:{releasedAt:new Date()}})).count)throw new AppError('Active allocation not found',404);
    await audit(tx,actor(req).id,'transport.released','TransportAllocation',req.params.id);
  },{isolationLevel:'Serializable'});res.json({success:true,data:{id:req.params.id,status:'RELEASED'}});}catch(e){next(e);}
});
export default router;
