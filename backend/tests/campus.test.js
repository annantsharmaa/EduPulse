const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const request=require('supertest');
const {app}=require('../dist/app');
const {prisma,connectDB}=require('../dist/config/database');
const {connectRedis,getRedis}=require('../dist/config/redis');
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use disposable test database');
const api='/api/v1/campus/events',tokens={};
const client=(method,path,role)=>request(app)[method](path).set('Authorization','Bearer '+tokens[role]);
const stamp=Date.now(),payload={title:'Campus innovation day '+stamp,description:'Fictional campus calendar fixture.',kind:'EVENT',startsAt:new Date(stamp+86400000).toISOString(),endsAt:new Date(stamp+90000000).toISOString()};
let ece,cse;
before(async()=>{await connectDB();await connectRedis();for(const [role,name] of Object.entries({ADMIN:'Admin',HOD:'HOD',STUDENT:'Student',PARENT:'Parent'})){const r=await request(app).post('/api/v1/auth/login').send({email:role.toLowerCase()+'@edupulse.com',password:name+'@123'}).expect(200);tokens[role]=r.body.data.accessToken}ece=await prisma.department.findUniqueOrThrow({where:{code:'ECE'}});cse=await prisma.department.findUniqueOrThrow({where:{code:'CSE'}})});
after(async()=>{await getRedis().quit();await prisma.$disconnect()});
test('calendar enforces authenticated role and department access, dates, archival',async()=>{
 await request(app).get(api).expect(401);
 await client('post',api,'STUDENT').send(payload).expect(403);
 await client('post',api,'HOD').send({...payload,departmentId:ece.id}).expect(403);
 await client('post',api,'ADMIN').send({...payload,endsAt:new Date(stamp).toISOString()}).expect(400);
 const global=(await client('post',api,'ADMIN').send(payload).expect(201)).body.data;
 const other=(await client('post',api,'ADMIN').send({...payload,title:'Scoped ECE notice '+stamp,departmentId:ece.id}).expect(201)).body.data;
 const department=(await client('post',api,'HOD').send({...payload,title:'Scoped CSE notice '+stamp}).expect(201)).body.data;
 assert.equal(department.department.id,cse.id);
 for(const rol of ['STUDENT','PARENT']){
  const list=(await client('get',api+'?search='+stamp,rol).expect(200)).body.data;
  assert.ok(list.some(x=>x.id===global.id));assert.ok(list.some(x=>x.id===department.id));assert.ok(!list.some(x=>x.id===other.id));
 }
 await client('patch',api+'/'+global.id+'/archive','HOD').send({}).expect(404);
 await client('patch',api+'/'+department.id+'/archive','HOD').send({}).expect(200);
 const list=(await client('get',api+'?search='+stamp,'STUDENT').expect(200)).body.data;
 assert.ok(!list.some(x=>x.id===department.id));
 await client('get',api+'?limit=1000','ADMIN').expect(400);
 const archive=(await client('get',api+'?archived=true&search='+stamp,'ADMIN').expect(200)).body.data;
 assert.ok(archive.some(x=>x.id===department.id&&x.archived));
});
