// Opt-in workload for a local, disposable PostgreSQL/Redis environment only.
// Never point at a production, staging or remotely hosted database.
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const assert=require('node:assert/strict');
const request=require('supertest');
const db=new URL(process.env.DATABASE_URL||'');
const cache=new URL(process.env.REDIS_URL||'');
if(process.env.NODE_ENV!=='test'||process.env.ALLOW_SYNTHETIC_LOAD!=='1'||db.pathname!=='/edupulse_load_test'||!['localhost','127.0.0.1','[::1]'].includes(db.hostname)||!['localhost','127.0.0.1','[::1]'].includes(cache.hostname)){
 throw new Error('Requires NODE_ENV=test, ALLOW_SYNTHETIC_LOAD=1 and dedicated loopback edupulse_load_test plus loopback Redis.');
}
const {app}=require('../dist/app');
const {connectDB,prisma}=require('../dist/config/database');
const {connectRedis,getRedis}=require('../dist/config/redis');
const {config}=require('../dist/config');
const STUDENTS=5000, DAYS=20, REQUESTS=100, CONCURRENCY=20;
const prefix='load-'+randomUUID().slice(0,8);
let server;
async function main(){
 await connectDB();await connectRedis();
 assert.equal(await prisma.student.count(),0,'Use an empty load database, not a seeded/shared fixture');
 const start=performance.now();
 const hash=await require('../dist/services/password-work.service').hashPassword('Synthetic-Load-Only-123');
 const admin=await prisma.user.create({data:{email:prefix+'-admin@edupulse.invalid',passwordHash:hash,firstName:'Load',lastName:'Admin',role:'ADMIN'}});
 const dept=await prisma.department.create({data:{name:'Synthetic load program',code:prefix}});
 const course=await prisma.course.create({data:{name:'Synthetic load course',code:prefix,departmentId:dept.id,duration:4,totalCredits:120}});
 const term=await prisma.semester.create({data:{courseId:course.id,semesterNo:1,startDate:new Date(Date.now()-30*86400000),endDate:new Date(Date.now()+30*86400000)}});
 const subject=await prisma.subject.create({data:{name:'Synthetic load subject',code:prefix,credits:3,departmentId:dept.id,semesterId:term.id,prerequisites:[]}});
 const indexes=Array.from({length:STUDENTS},(_,i)=>i);
 for(let offset=0;offset<indexes.length;offset+=250){
  const batch=indexes.slice(offset,offset+250);
  await prisma.user.createMany({data:batch.map(i=>({id:prefix+'-u-'+i,email:prefix+'-student-'+i+'@edupulse.invalid',passwordHash:'disabled synthetic account',firstName:'Synthetic',lastName:String(i),role:'STUDENT',isActive:false}))});
  await prisma.student.createMany({data:batch.map(i=>({id:prefix+'-s-'+i,userId:prefix+'-u-'+i,rollNumber:prefix+'-'+String(i).padStart(5,'0'),departmentId:dept.id,semester:1,admissionYear:2026,dob:new Date('2006-01-01'),achievements:[],disciplinary:[]}))});
  await prisma.enrollment.createMany({data:batch.map(i=>({studentId:prefix+'-s-'+i,subjectId:subject.id}))});
  await prisma.attendance.createMany({data:batch.flatMap(i=>Array.from({length:DAYS},(_,j)=>({studentId:prefix+'-s-'+i,subjectId:subject.id,date:new Date(Date.UTC(2026,0,j+1)),period:1,status:(i+j)%5?'PRESENT':'ABSENT'})))});
 }
 await prisma.$executeRaw`ANALYZE`;
 console.log('Fixture:',JSON.stringify({students:await prisma.student.count(),attendanceRows:await prisma.attendance.count(),setupMs:Math.round(performance.now()-start)}));
 config.rateLimit.maxRequests=Math.max(config.rateLimit.maxRequests,500);
 await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
 const agent=request(server);
 const logged=await agent.post('/api/v1/auth/login').send({email:admin.email,password:'Synthetic-Load-Only-123'}).expect(200);
 const auth='Bearer '+logged.body.data.accessToken;
 const cases=[
  {name:'dashboard summary',path:'/api/v1/dashboard/summary',check:r=>r.body.data.counts.students===STUDENTS&&r.body.data.counts.attendanceRecords===STUDENTS*DAYS},
  {name:'student roster page',path:'/api/v1/students?limit=25&page=100',check:r=>r.body.data.length===25&&r.body.meta.total===STUDENTS},
  {name:'attendance page',path:'/api/v1/records/attendance?limit=25&page=100',check:r=>r.body.data.length===25&&r.body.meta.total===STUDENTS*DAYS}
 ];
 for(const scenario of cases){
  // Warm up this exact query, then measure bounded HTTP concurrency.
  await agent.get(scenario.path).set('Authorization',auth).expect(200);
  const latencies=[],statuses={}; let next=0; const begin=performance.now();
  await Promise.all(Array.from({length:CONCURRENCY},async()=>{
   for(;;){
    const position=next++;if(position>=REQUESTS)return;
    const t=performance.now();const r=await agent.get(scenario.path).set('Authorization',auth);
    latencies.push(performance.now()-t);statuses[r.status]=(statuses[r.status]||0)+1;
    assert.equal(r.status,200);assert.ok(scenario.check(r),'Unexpected or unscoped response');
   }
  }));
  const elapsedMs=performance.now()-begin;latencies.sort((a,b)=>a-b);
  const percentile=p=>Math.round(latencies[Math.ceil(p*latencies.length)-1]);
  console.log('Load smoke:',JSON.stringify({endpoint:scenario.name,requests:REQUESTS,concurrency:CONCURRENCY,statuses,elapsedMs:Math.round(elapsedMs),p50Ms:percentile(.5),p95Ms:percentile(.95),maxMs:Math.round(latencies.at(-1))}));
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await Promise.allSettled([prisma.$disconnect(),getRedis().quit()]);});
