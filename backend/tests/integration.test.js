const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const request=require('supertest');
const {app}=require('../dist/app');
const {prisma,connectDB}=require('../dist/config/database');
const {connectRedis,getRedis}=require('../dist/config/redis');
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Use a disposable *_test database');
const users={},tokens={};
const emails={ADMIN:'admin@edupulse.com',FACULTY:'faculty@edupulse.com',STUDENT:'student@edupulse.com',HOD:'hod@edupulse.com',PARENT:'parent@edupulse.com'};
const passwords={ADMIN:'Admin@123',FACULTY:'Faculty@123',STUDENT:'Student@123',HOD:'HOD@123',PARENT:'Parent@123'};
const auth=(r,role)=>r.set('Authorization','Bearer '+tokens[role]);
const api='/api/v1';
let roster,subject,student;
before(async()=>{
  await connectDB();await connectRedis();
  for(const role of Object.keys(emails)){
    const r=await request(app).post(api+'/auth/login').send({email:emails[role],password:passwords[role]}).expect(200);
    assert.equal(r.body.data.user.role,role);assert.ok(!r.body.data.user.passwordHash);assert.ok(!r.body.data.refreshToken);
    assert.match(r.headers['set-cookie'][0],/HttpOnly/);assert.match(r.headers['set-cookie'][0],/SameSite=Strict/);
    users[role]=r.body.data.user;tokens[role]=r.body.data.accessToken;
  }
  const ece=await prisma.department.findUniqueOrThrow({where:{code:'ECE'}});
  const outside=await prisma.user.upsert({where:{email:'scope-test@edupulse.invalid'},update:{},create:{email:'scope-test@edupulse.invalid',passwordHash:'not-a-login-password',role:'STUDENT',firstName:'Scope',lastName:'Fixture'}});
  await prisma.student.upsert({where:{userId:outside.id},update:{},create:{userId:outside.id,rollNumber:'TEST-ECE-01',departmentId:ece.id,semester:5,admissionYear:2026,dob:new Date('2006-01-01')}});
  roster=(await auth(request(app).get(api+'/students'),'ADMIN').expect(200)).body.data;
  student=roster.find(s=>s.rollNumber==='2021CSE045');
  subject=await prisma.subject.findUniqueOrThrow({where:{code:'DEMO-CSE301'}});
});
after(async()=>{await getRedis().quit();await prisma.$disconnect();});
test('health, malformed bodies and missing routes return appropriate status',async()=>{
  await request(app).get('/health').expect(200);
  await request(app).get('/ready').expect(200);
  await request(app).post(api+'/auth/login').set('Content-Type','application/json').send('{bad').expect(400);
  await request(app).get('/missing').expect(404);
  await request(app).get(api+'/dashboard').expect(401);
});
test('login rejects invalid passwords and normalizes email',async()=>{
  await request(app).post(api+'/auth/login').send({email:'student@edupulse.com',password:'wrong'}).expect(401);
  await request(app).post(api+'/auth/login').send({email:' STUDENT@EDUPULSE.COM ',password:'Student@123'}).expect(200);
});
test('public and student registration do not grant privilege',async()=>{
  await request(app).post(api+'/auth/register').send({role:'FACULTY'}).expect(401);
  await auth(request(app).post(api+'/auth/register'),'STUDENT').send({role:'ADMIN'}).expect(403);
  await auth(request(app).post(api+'/auth/register'),'ADMIN').send({role:'FACULTY'}).expect(400);
});
test('admin provisioning validates and atomically creates a student profile',async()=>{
  const ece=await prisma.department.findUniqueOrThrow({where:{code:'ECE'}});
  const payload={email:'PROVISION@EDUPULSE.INVALID',password:'Test-only-123',firstName:'Test',lastName:'Provision',role:'STUDENT',rollNumber:'PROV-001',departmentId:ece.id,semester:1,admissionYear:2026,dob:'2006-01-01'};
  await auth(request(app).post(api+'/auth/register'),'ADMIN').send({...payload,dob:'2026-02-30'}).expect(400);
  const r=await auth(request(app).post(api+'/auth/register'),'ADMIN').send(payload).expect(201);
  assert.equal(r.body.data.email,'provision@edupulse.invalid');assert.ok(!r.body.data.passwordHash);
  const record=await prisma.student.findUnique({where:{userId:r.body.data.id}});
  assert.equal(record.rollNumber,payload.rollNumber);
  await auth(request(app).post(api+'/auth/register'),'ADMIN').send(payload).expect(409);
});
test('all five roles receive genuinely scoped dashboard data',async()=>{
  for(const role of Object.keys(users)){
    const r=await auth(request(app).get(api+'/dashboard'),role).expect(200);
    assert.ok(r.body.data.counts);assert.ok(Array.isArray(r.body.data.attendance));
    if(role==='STUDENT'||role==='PARENT'){assert.equal(r.body.data.students.length,1);assert.equal(r.body.data.students[0].id,student.id);}
    assert.ok(!JSON.stringify(r.body).includes('passwordHash'));
  }
});
test('student and linked parent cannot retrieve other students',async()=>{
  const other=roster.find(x=>x.id!==student.id);
  for(const role of ['STUDENT','PARENT']){
    await auth(request(app).get(api+'/students/'+student.id),role).expect(200);
    await auth(request(app).get(api+'/students/'+other.id),role).expect(404);
    const resp=await auth(request(app).get(api+'/students'),role).expect(200);assert.equal(resp.body.meta.total,1);
  }
  await auth(request(app).get(api+'/students?limit=999'),'ADMIN').expect(400);
});
test('faculty and HOD cannot access another department roster',async()=>{
  const outside=roster.find(x=>x.rollNumber==='TEST-ECE-01');
  assert.ok(outside);
  for(const role of ['FACULTY','HOD']){
    await auth(request(app).get(api+'/students/'+outside.id),role).expect(404);
    const resp=await auth(request(app).get(api+'/students'),role).expect(200);
    assert.ok(resp.body.data.every(x=>x.department.code==='CSE'));
  }
});
test('faculty may only mark assigned subject and valid student, date is canonical',async()=>{
  const payload={subjectId:subject.id,studentId:student.id,date:new Date().toISOString().slice(0,10),status:'PRESENT'};
  await auth(request(app).post(api+'/attendance'),'STUDENT').send(payload).expect(403);
  await auth(request(app).post(api+'/attendance'),'FACULTY').send({...payload,subjectId:'missing'}).expect(404);
  await auth(request(app).post(api+'/attendance'),'FACULTY').send({...payload,date:'2999-01-01'}).expect(400);
  await auth(request(app).post(api+'/attendance'),'FACULTY').send({...payload,studentId:roster.find(x=>x.semester!==student.semester).id}).expect(404);
  const a=await auth(request(app).post(api+'/attendance'),'FACULTY').send(payload).expect(200);
  const b=await auth(request(app).post(api+'/attendance'),'FACULTY').send({...payload,status:'LATE'}).expect(200);
  assert.equal(a.body.data.id,b.body.data.id);
});
test('attendance codes are short-lived, role-restricted and replay-idempotent',async()=>{
  await auth(request(app).post(api+'/attendance/code'),'STUDENT').send({subjectId:subject.id}).expect(403);
  const r=await auth(request(app).post(api+'/attendance/code'),'FACULTY').send({subjectId:subject.id}).expect(201);
  const code=r.body.data.code;assert.equal(await getRedis().ttl('attendance:'+code)>0,true);
  await auth(request(app).post(api+'/attendance/check-in'),'PARENT').send({code}).expect(403);
  const a=await auth(request(app).post(api+'/attendance/check-in'),'STUDENT').send({code}).expect(200);
  const b=await auth(request(app).post(api+'/attendance/check-in'),'STUDENT').send({code}).expect(200);
  assert.equal(a.body.data.id,b.body.data.id);assert.equal(b.body.data.status,'LATE','QR must not overwrite manual attendance');
  await getRedis().del('attendance:'+code);
  await auth(request(app).post(api+'/attendance/check-in'),'STUDENT').send({code}).expect(400);
});
test('marks reject out-of-range values and assignments only accept scoped students',async()=>{
  const base={subjectId:subject.id,studentId:student.id,examType:'MIDTERM',marks:99,totalMarks:40};
  await auth(request(app).post(api+'/academics/marks'),'FACULTY').send(base).expect(400);
  await auth(request(app).post(api+'/academics/marks'),'FACULTY').send({...base,marks:20}).expect(201);
  const payload={subjectId:subject.id,title:'Integration fixture',deadline:new Date(Date.now()+3600000).toISOString(),maxMarks:10};
  await auth(request(app).post(api+'/academics/assignments'),'STUDENT').send(payload).expect(403);
  const a=await auth(request(app).post(api+'/academics/assignments'),'FACULTY').send(payload).expect(201);
  const path=api+'/academics/assignments/'+a.body.data.id+'/submit';
  const first=await auth(request(app).post(path),'STUDENT').send({content:'Example response'}).expect(200);
  const second=await auth(request(app).post(path),'STUDENT').send({content:'Replacement attempt'}).expect(200);
  assert.equal(first.body.data.id,second.body.data.id);
  assert.equal((await prisma.assignmentSubmission.findUnique({where:{id:first.body.data.id}})).content,'Example response');
  const grade=api+'/academics/submissions/'+first.body.data.id+'/grade';
  await auth(request(app).patch(grade),'STUDENT').send({marksObtained:9}).expect(403);
  await auth(request(app).patch(grade),'FACULTY').send({marksObtained:11}).expect(400);
  await auth(request(app).patch(grade),'FACULTY').send({marksObtained:8,feedback:'Good work'}).expect(200);
  const result=(await auth(request(app).get(api+'/dashboard'),'STUDENT').expect(200)).body.data;
  assert.equal(result.submissions.find(s=>s.id===first.body.data.id).marksObtained,8);
});
test('leave requests have real persisted status transitions',async()=>{
  const payload={leaveType:'CASUAL',startDate:'2027-01-01',endDate:'2027-01-02',reason:'Integration test fixture'};
  await auth(request(app).post(api+'/leaves'),'STUDENT').send({...payload,endDate:'2026-01-01'}).expect(400);
  const r=await auth(request(app).post(api+'/leaves'),'STUDENT').send(payload).expect(201);
  const path=api+'/leaves/'+r.body.data.id;
  await auth(request(app).patch(path),'STUDENT').send({status:'APPROVED'}).expect(403);
  await auth(request(app).patch(path),'HOD').send({status:'APPROVED'}).expect(200);
  await auth(request(app).patch(path),'HOD').send({status:'REJECTED'}).expect(404);
});
test('notification read state cannot be changed by somebody else',async()=>{
  const note=await prisma.notification.create({data:{userId:users.STUDENT.id,type:'INFO',title:'Test message',message:'Synthetic integration record'}});
  const path=api+'/dashboard/notifications/'+note.id+'/read';
  await auth(request(app).patch(path),'PARENT').send({}).expect(404);
  await auth(request(app).patch(path),'STUDENT').send({}).expect(200);
  assert.equal((await prisma.notification.findUnique({where:{id:note.id}})).isRead,true);
});
test('refresh rotates cookie, rejects replay and logout immediately revokes access',async()=>{
  const requestLogin=await request(app).post(api+'/auth/login').send({email:emails.STUDENT,password:passwords.STUDENT}).expect(200);
  const cookie=requestLogin.headers['set-cookie'][0].split(';')[0],oldToken=requestLogin.body.data.accessToken;
  const rotations=await Promise.all([request(app).post(api+'/auth/refresh-token').set('Cookie',cookie).send({}),request(app).post(api+'/auth/refresh-token').set('Cookie',cookie).send({})]);
  assert.deepEqual(rotations.map(x=>x.status).sort(),[200,401]);
  const refreshed=rotations.find(x=>x.status===200);
  const newCookie=refreshed.headers['set-cookie'][0].split(';')[0];
  assert.notEqual(cookie,newCookie);
  await request(app).post(api+'/auth/refresh-token').set('Cookie',cookie).send({}).expect(401);
  await request(app).post(api+'/auth/refresh-token').set('Cookie',newCookie).set('Origin','https://other.example').send({}).expect(403);
  await request(app).post(api+'/auth/logout').set('Authorization','Bearer '+refreshed.body.data.accessToken).expect(200);
  await request(app).get(api+'/auth/profile').set('Authorization','Bearer '+oldToken).expect(401);
  await request(app).post(api+'/auth/refresh-token').set('Cookie',newCookie).send({}).expect(401);
});
test('disabled users cannot use an existing token',async()=>{
  await prisma.user.update({where:{id:users.PARENT.id},data:{isActive:false}});
  try{await auth(request(app).get(api+'/dashboard'),'PARENT').expect(401);}
  finally{await prisma.user.update({where:{id:users.PARENT.id},data:{isActive:true}});}
});
