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
  const firstMark=await auth(request(app).post(api+'/academics/marks'),'FACULTY').send({...base,marks:20,assessmentName:'Integration assessment'}).expect(201);
  const updatedMark=await auth(request(app).post(api+'/academics/marks'),'FACULTY').send({...base,marks:21,assessmentName:'Integration assessment'}).expect(201);
  assert.equal(firstMark.body.data.id,updatedMark.body.data.id);
  const payload={subjectId:subject.id,title:'Integration fixture',deadline:new Date(Date.now()+3600000).toISOString(),maxMarks:10};
  await auth(request(app).post(api+'/academics/assignments'),'STUDENT').send(payload).expect(403);
  const a=await auth(request(app).post(api+'/academics/assignments'),'FACULTY').send(payload).expect(201);
  const path=api+'/academics/assignments/'+a.body.data.id+'/submit';
  const first=await auth(request(app).post(path),'STUDENT').send({content:'Example response'}).expect(200);
  await auth(request(app).post(path),'STUDENT').send({content:'Replacement attempt'}).expect(409);
  const second=await auth(request(app).post(path),'STUDENT').send({content:'Example response'}).expect(200);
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
  await auth(request(app).post(api+'/leaves'),'STUDENT').send(payload).expect(409);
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

test('staff and parent provisioning forces password change, reset and logout-all revoke sessions',async()=>{
  const department=await prisma.department.findUniqueOrThrow({where:{code:'CSE'}});
  const temp='Temporary-12345',fresh='Replacement-98765';
  const payload={role:'FACULTY',email:'new-faculty@edupulse.invalid',firstName:'Demo',lastName:'Lecturer',password:temp,departmentId:department.id,designation:'Lecturer'};
  await auth(request(app).post(api+'/admin/users'),'FACULTY').send(payload).expect(403);
  const user=(await auth(request(app).post(api+'/admin/users'),'ADMIN').send(payload).expect(201)).body.data;
  assert.ok(user.mustChangePassword);
  const login=await request(app).post(api+'/auth/login').send({email:user.email,password:temp}).expect(200);
  const tok=login.body.data.accessToken;
  await request(app).get(api+'/dashboard').set('Authorization','Bearer '+tok).expect(403);
  await request(app).post(api+'/auth/password').set('Authorization','Bearer '+tok).send({currentPassword:temp,newPassword:fresh}).expect(200);
  await request(app).get(api+'/auth/profile').set('Authorization','Bearer '+tok).expect(401);
  const a=await request(app).post(api+'/auth/login').send({email:user.email,password:fresh}).expect(200);
  const b=await request(app).post(api+'/auth/login').send({email:user.email,password:fresh}).expect(200);
  await request(app).post(api+'/auth/logout-all').set('Authorization','Bearer '+a.body.data.accessToken).expect(200);
  await request(app).get(api+'/auth/profile').set('Authorization','Bearer '+b.body.data.accessToken).expect(401);
  await auth(request(app).post(api+'/admin/users/'+user.id+'/reset-password'),'ADMIN').send({password:temp}).expect(200);
  await request(app).post(api+'/auth/login').send({email:user.email,password:fresh}).expect(401);
  const p=await auth(request(app).post(api+'/admin/users'),'ADMIN').send({role:'PARENT',email:'new-parent@edupulse.invalid',firstName:'Demo',lastName:'Guardian',password:temp,studentId:student.id,relation:'Guardian'}).expect(201);
  assert.ok(await prisma.parent.findUnique({where:{userId:p.body.data.id}}));
});
test('admin management records catalogue, timetable, and explicit subject enrollment',async()=>{
  const dep=(await auth(request(app).post(api+'/admin/departments'),'ADMIN').send({name:'Release test department',code:'RELTEST'}).expect(201)).body.data;
  const opts=(await auth(request(app).get(api+'/admin/catalog/options/departments?search=RELTEST&limit=1'),'ADMIN').expect(200)).body;assert.equal(opts.data[0].id,dep.id);
  const course=(await auth(request(app).post(api+'/admin/courses'),'ADMIN').send({name:'Release course',code:'RELCOURSE',departmentId:dep.id,duration:4,totalCredits:160}).expect(201)).body.data;
  await auth(request(app).post(api+'/admin/semesters'),'ADMIN').send({courseId:course.id,semesterNo:1,startDate:'2027-01-01T00:00:00Z',endDate:'2027-06-01T00:00:00Z'}).expect(201);
  const sem=await prisma.semester.findFirstOrThrow({where:{courseId:course.id}});
  const faculty=await prisma.faculty.findUniqueOrThrow({where:{userId:users.FACULTY.id}});
  const oldSem=await prisma.semester.findUniqueOrThrow({where:{id:subject.semesterId}});
  await auth(request(app).post(api+'/admin/subjects'),'ADMIN').send({name:'Wrong department',code:'WRONGDEP',semesterId:sem.id,facultyId:faculty.id,credits:4}).expect(400);
  const extra=(await auth(request(app).post(api+'/admin/subjects'),'ADMIN').send({name:'Release test subject',code:'REL-001',semesterId:oldSem.id,facultyId:faculty.id,credits:4}).expect(201)).body.data;
  const before=(await auth(request(app).get(api+'/catalog/subjects'),'STUDENT').expect(200)).body.data;
  assert.ok(!before.some(s=>s.id===extra.id));
  await auth(request(app).post(api+'/admin/enrollments'),'ADMIN').send({studentId:student.id,subjectId:extra.id,isActive:true}).expect(200);
  const after=(await auth(request(app).get(api+'/catalog/subjects'),'STUDENT').expect(200)).body.data;
  assert.ok(after.some(s=>s.id===extra.id));
  const roster=(await auth(request(app).get(api+'/students?subjectId='+extra.id),'FACULTY').expect(200)).body.data;
  assert.deepEqual(roster.map(r=>r.id),[student.id]);
  const slot={subjectId:extra.id,dayOfWeek:'MONDAY',startTime:'12:00',endTime:'13:00',room:'RELEASE-TEST'};
  await auth(request(app).post(api+'/admin/timetable'),'ADMIN').send(slot).expect(201);
  await auth(request(app).post(api+'/admin/timetable'),'ADMIN').send(slot).expect(409);
  await auth(request(app).post(api+'/admin/enrollments'),'ADMIN').send({studentId:student.id,subjectId:subject.id,isActive:false}).expect(200);
  const hist=(await auth(request(app).get(api+'/records/marks?limit=1'),'STUDENT').expect(200)).body;
  assert.ok(hist.data.length&&hist.meta.total>=1);
  const scoped=(await auth(request(app).get(api+'/catalog/subjects'),'STUDENT').expect(200)).body.data;
  assert.ok(!scoped.some(s=>s.id===subject.id));
  await auth(request(app).post(api+'/admin/enrollments'),'ADMIN').send({studentId:student.id,subjectId:subject.id,isActive:true}).expect(200);
});
test('course discussion is scoped, replies persist and moderation hides threads',async()=>{
  await auth(request(app).get(api+'/discussions'),'PARENT').expect(403);
  const thread=(await auth(request(app).post(api+'/discussions'),'STUDENT').send({subjectId:subject.id,title:'Integration discussion',body:'Explain the traversal'}).expect(201)).body.data;
  await auth(request(app).post(api+'/discussions/'+thread.id+'/replies'),'FACULTY').send({body:'Example explanation'}).expect(201);
  const replies=(await auth(request(app).get(api+'/discussions/'+thread.id+'/replies'),'STUDENT').expect(200)).body.data;
  assert.equal(replies[0].body,'Example explanation');
  await auth(request(app).post(api+'/discussions/'+thread.id+'/archive'),'STUDENT').expect(403);
  await auth(request(app).post(api+'/discussions/'+thread.id+'/archive'),'FACULTY').expect(200);
  await auth(request(app).get(api+'/discussions/'+thread.id+'/replies'),'STUDENT').expect(404);
});
test('fee ledger transitions are verified-reference-only, audit is admin-only',async()=>{
  const r=(await auth(request(app).post(api+'/admin/fees'),'ADMIN').send({studentId:student.id,type:'LAB',amount:500,dueDate:'2027-01-01T00:00:00Z'}).expect(201)).body.data;
  await auth(request(app).patch(api+'/admin/fees/'+r.id),'ADMIN').send({status:'PAID'}).expect(400);
  await auth(request(app).patch(api+'/admin/fees/'+r.id),'STUDENT').send({status:'PAID',transactionId:'TEST-REF'}).expect(403);
  await auth(request(app).patch(api+'/admin/fees/'+r.id),'ADMIN').send({status:'PAID',transactionId:'TEST-REF'}).expect(200);
  await auth(request(app).patch(api+'/admin/fees/'+r.id),'ADMIN').send({status:'PENDING'}).expect(409);
  await auth(request(app).get(api+'/admin/audit'),'FACULTY').expect(403);
  const audit=(await auth(request(app).get(api+'/admin/audit?limit=1'),'ADMIN').expect(200)).body;
  assert.ok(audit.meta.total>1);assert.equal(audit.data.length,1);
  await auth(request(app).get(api+'/insights'),'PARENT').expect(200);
  await auth(request(app).get(api+'/records/fees'),'FACULTY').expect(403);
});
test('pending leave cancellation and repeated cancellation conflict',async()=>{
 const payload={leaveType:'CASUAL',startDate:'2027-01-05',endDate:'2027-01-06',reason:'Cancellation test'};
 const r=(await auth(request(app).post(api+'/leaves'),'STUDENT').send(payload).expect(201)).body.data;
 await auth(request(app).post(api+'/leaves/'+r.id+'/cancel'),'STUDENT').expect(200);
 await auth(request(app).post(api+'/leaves/'+r.id+'/cancel'),'STUDENT').expect(404);
});

test('authenticator secrets are encrypted, TOTP challenges are one-time, recovery codes cannot replay',async()=>{
  const bcrypt=require('bcryptjs'),OTPAuth=require('otpauth');
  const password='Test-only-MFA-1234',email='mfa-regression@edupulse.invalid';
  const fixture=await prisma.user.create({data:{email,firstName:'Synthetic',lastName:'MFA',passwordHash:await bcrypt.hash(password,12),role:'STUDENT'}});
  const log=()=>request(app).post(api+'/auth/login').send({email,password});
  const initial=await log().expect(200),oldToken=initial.body.data.accessToken;
  const bearer=(r,t=oldToken)=>r.set('Authorization','Bearer '+t);
  const setup=(await bearer(request(app).post(api+'/auth/mfa/setup')).send({password}).expect(200)).body.data;
  const generator=OTPAuth.URI.parse(setup.uri);
  const setupCode=generator.generate();
  const enabled=(await bearer(request(app).post(api+'/auth/mfa/enable')).send({code:setupCode}).expect(200)).body.data;
  assert.equal(enabled.recoveryCodes.length,8);
  const stored=await prisma.user.findUnique({where:{id:fixture.id},select:{mfaEnabled:true,mfaSecretCipher:true}});
  assert.ok(stored.mfaEnabled&&stored.mfaSecretCipher&&!stored.mfaSecretCipher.includes(setup.secret));
  const hashes=await prisma.mfaRecoveryCode.findMany({where:{userId:fixture.id},select:{hash:true}});
  assert.ok(hashes.every(h=>h.hash.length===64&&!enabled.recoveryCodes.includes(h.hash)));
  await bearer(request(app).get(api+'/auth/profile')).expect(401);
  const first=await log().expect(202);
  assert.ok(first.body.data.requiresMfa&&!first.body.data.accessToken);
  const verify=(challenge,code)=>request(app).post(api+'/auth/mfa/verify').send({challenge,code});
  const invalidChallenge=(await log().expect(202)).body.data.challenge;
  for(let i=0;i<5;i++)await verify(invalidChallenge,'00000000-00000000-00000000-00000000').expect(401);
  await verify(invalidChallenge,'00000000-00000000-00000000-00000000').expect(429);
  const nextCode=generator.generate({timestamp:Date.now()+30000});
  const success=await verify(first.body.data.challenge,nextCode).expect(200);
  await verify(first.body.data.challenge,nextCode).expect(401);
  const replayChallenge=(await log().expect(202)).body.data.challenge;
  await verify(replayChallenge,nextCode).expect(401);
  const recoveryToken=enabled.recoveryCodes[0];
  await verify(replayChallenge,recoveryToken).expect(200);
  const second=(await log().expect(202)).body.data.challenge;
  await verify(second,recoveryToken).expect(401);
  const token=success.body.data.accessToken;
  const rotate=(await bearer(request(app).post(api+'/auth/mfa/recovery-codes'),token).send({password,code:enabled.recoveryCodes[1]}).expect(200)).body.data;
  await bearer(request(app).get(api+'/auth/profile'),token).expect(401);
  assert.equal(rotate.recoveryCodes.length,8);
  const third=(await log().expect(202)).body.data.challenge;
  const recovered=await verify(third,rotate.recoveryCodes[0]).expect(200);
  await bearer(request(app).post(api+'/auth/mfa/disable'),recovered.body.data.accessToken).send({password,code:rotate.recoveryCodes[1]}).expect(200);
  assert.equal((await prisma.user.findUnique({where:{id:fixture.id}})).mfaEnabled,false);
  await log().expect(200);
});
test('mandatory authenticator enrollment gates role routes, profile and logout remain available',async()=>{
  const {config}=require('../dist/config');
  config.mfaRequiredRoles.push('ADMIN');
  try{
    const profile=await auth(request(app).get(api+'/auth/profile'),'ADMIN').expect(200);
    assert.equal(profile.body.data.mfaRequired,true);
    await auth(request(app).get(api+'/dashboard'),'ADMIN').expect(403);
  }finally{config.mfaRequiredRoles.pop();}
});

test('numbered and batch attendance are independent and invalid batches are atomic',async()=>{
 const date=new Date().toISOString().slice(0,10);
 const a=(await auth(request(app).post(api+'/attendance'),'FACULTY').send({subjectId:subject.id,studentId:student.id,date,period:2,status:'PRESENT'}).expect(200)).body.data;
 const b=(await auth(request(app).post(api+'/attendance'),'FACULTY').send({subjectId:subject.id,studentId:student.id,date,period:2,status:'LATE'}).expect(200)).body.data;
 assert.equal(a.id,b.id);
 await auth(request(app).post(api+'/attendance/batch'),'FACULTY').send({subjectId:subject.id,date,period:3,records:[{studentId:student.id,status:'PRESENT'},{studentId:'not-enrolled',status:'ABSENT'}]}).expect(404);
 assert.equal(await prisma.attendance.count({where:{studentId:student.id,subjectId:subject.id,date:new Date(date),period:3}}),0);
 const ok=(await auth(request(app).post(api+'/attendance/batch'),'FACULTY').send({subjectId:subject.id,date,period:3,records:[{studentId:student.id,status:'PRESENT'}]}).expect(200)).body.data;
 assert.equal(ok.count,1);assert.notEqual(ok.records[0].id,a.id);
 await auth(request(app).post(api+'/attendance'),'FACULTY').send({subjectId:subject.id,studentId:student.id,date,period:4,status:'MEDICAL'}).expect(400);
 const leave=(await auth(request(app).post(api+'/leaves'),'STUDENT').send({leaveType:'MEDICAL',startDate:date,endDate:date,reason:'Test excused absence'}).expect(201)).body.data;
 await auth(request(app).patch(api+'/leaves/'+leave.id),'HOD').send({status:'APPROVED'}).expect(200);
 await auth(request(app).get(api+'/attendance/eligibility').query({subjectId:subject.id,studentId:student.id,date}),'FACULTY').expect(200).expect(r=>assert.ok(r.body.data.excused.includes('MEDICAL')));
 await auth(request(app).post(api+'/attendance'),'FACULTY').send({subjectId:subject.id,studentId:student.id,date,period:4,status:'MEDICAL'}).expect(200);
});
test('guardian can access two explicitly linked students, unlink revokes one',async()=>{
 const other=roster.find(x=>x.rollNumber==='2023CSE012');assert.ok(other);
 await auth(request(app).post(api+'/admin/guardians'),'PARENT').send({parentUserId:users.PARENT.id,studentId:other.id,relation:'Guardian',isActive:true}).expect(403);
 await auth(request(app).post(api+'/admin/guardians'),'ADMIN').send({parentUserId:users.PARENT.id,studentId:other.id,relation:'Guardian',isActive:true}).expect(200);
 const res=await auth(request(app).get(api+'/students'),'PARENT').expect(200);assert.equal(res.body.meta.total,2);
 await auth(request(app).get(api+'/students/'+other.id),'PARENT').expect(200);
 await auth(request(app).post(api+'/admin/guardians'),'ADMIN').send({parentUserId:users.PARENT.id,studentId:other.id,relation:'Guardian',isActive:false}).expect(200);
 await auth(request(app).get(api+'/students/'+other.id),'PARENT').expect(404);
});
test('fee ledger prevents reused references and retains original payment on refund',async()=>{
 const create=async()=> (await auth(request(app).post(api+'/admin/fees'),'ADMIN').send({studentId:student.id,type:'LIBRARY',amount:100.25,dueDate:'2027-12-01T00:00:00Z'}).expect(201)).body.data.id;
 const a=await create(),b=await create();
 await auth(request(app).patch(api+'/admin/fees/'+a),'ADMIN').send({status:'PAID',transactionId:'INTEGRITY-PAYMENT'}).expect(200);
 await auth(request(app).patch(api+'/admin/fees/'+b),'ADMIN').send({status:'PAID',transactionId:'integrity-payment'}).expect(409);
 await auth(request(app).patch(api+'/admin/fees/'+a),'ADMIN').send({status:'REFUNDED',transactionId:'INTEGRITY-REFUND'}).expect(200);
 const stored=await prisma.feePayment.findUnique({where:{id:a},include:{ledgerEvents:true}});
 assert.equal(stored.transactionId,'INTEGRITY-PAYMENT');assert.deepEqual(stored.ledgerEvents.map(e=>e.kind).sort(),['PAYMENT','REFUND']);
});
test('timetable conflicts include shared students and conflicting later enrollment',async()=>{
 const sem=await prisma.semester.findUniqueOrThrow({where:{id:subject.semesterId}});
 const teacher=await prisma.faculty.findFirstOrThrow({where:{user:{email:'new-faculty@edupulse.invalid'}}});
 const make=async(code)=>(await auth(request(app).post(api+'/admin/subjects'),'ADMIN').send({name:code,code,semesterId:sem.id,facultyId:teacher.id,credits:3}).expect(201)).body.data;
 const two=await make('CLASH-2'),three=await make('CLASH-3');
 const enroll=id=>auth(request(app).post(api+'/admin/enrollments'),'ADMIN').send({studentId:student.id,subjectId:id,isActive:true});
 await enroll(two.id).expect(200);
 const slot=id=>auth(request(app).post(api+'/admin/timetable'),'ADMIN').send({subjectId:id,dayOfWeek:'MONDAY',startTime:'10:00',endTime:'11:00',room:'DIFFERENT-ROOM'});
 await slot(two.id).expect(409); // learner conflict despite different lecturer and classroom
 await slot(three.id).expect(201);
 await enroll(three.id).expect(409); // later enrollment must not create conflict
});
test('term closure blocks new academic writes and summary avoids large legacy arrays',async()=>{
 const summary=(await auth(request(app).get(api+'/dashboard/summary'),'STUDENT').expect(200)).body.data;
 assert.ok(summary.counts);assert.equal(summary.submissions,undefined);
 const path=api+'/admin/semesters/'+subject.semesterId+'/status';
 await auth(request(app).patch(path),'ADMIN').send({isActive:false}).expect(200);
 try{
  const subjects=(await auth(request(app).get(api+'/catalog/subjects'),'STUDENT').expect(200)).body.data;assert.ok(!subjects.some(s=>s.id===subject.id));
  await auth(request(app).post(api+'/attendance/code'),'FACULTY').send({subjectId:subject.id}).expect(404);
  const history=(await auth(request(app).get(api+'/records/marks'),'STUDENT').expect(200)).body;assert.ok(history.meta.total>0);
 }finally{await auth(request(app).patch(path),'ADMIN').send({isActive:true}).expect(200);}
});
test('absolute session expiry is enforced on access and refresh',async()=>{
 const login=await request(app).post(api+'/auth/login').send({email:emails.PARENT,password:passwords.PARENT}).expect(200);
 const jwt=require('jsonwebtoken'),claims=jwt.decode(login.body.data.accessToken),key='session:'+claims.sid;
 const existing=await getRedis().get(key),parts=existing.split(':');parts[2]=String(Math.floor(Date.now()/1000)-1);
 await getRedis().set(key,parts.join(':'),'EX',60);
 await request(app).get(api+'/auth/profile').set('Authorization','Bearer '+login.body.data.accessToken).expect(401);
 const cookie=login.headers['set-cookie'][0].split(';')[0];await request(app).post(api+'/auth/refresh-token').set('Cookie',cookie).expect(401);
});

test('Redis failed-login throttle limits failures across requests and does not count successful sign-ins',async()=>{
  const email='never-registered-throttle@edupulse.invalid';
  for(let i=0;i<10;i++)await request(app).post(api+'/auth/login').send({email,password:'wrong password'}).expect(401);
  await request(app).post(api+'/auth/login').send({email,password:'wrong password'}).expect(429);
  for(let i=0;i<3;i++)await request(app).post(api+'/auth/login').send({email:emails.ADMIN,password:passwords.ADMIN}).expect(200);
});
test('summary is smaller than legacy dashboard and serves concurrent synthetic requests',async()=>{
  const legacy=await auth(request(app).get(api+'/dashboard'),'ADMIN').expect(200);
  const small=await auth(request(app).get(api+'/dashboard/summary'),'ADMIN').expect(200);
  assert.ok(Buffer.byteLength(JSON.stringify(small.body))<Buffer.byteLength(JSON.stringify(legacy.body)));
  const start=Date.now();const responses=await Promise.all(Array.from({length:12},()=>auth(request(app).get(api+'/dashboard/summary'),'ADMIN').expect(200)));
  assert.equal(responses.length,12);
  console.log('Synthetic summary smoke:',JSON.stringify({summaryBytes:Buffer.byteLength(JSON.stringify(small.body)),legacyBytes:Buffer.byteLength(JSON.stringify(legacy.body)),parallelRequests:12,elapsedMs:Date.now()-start}));
});

test('institutional library tracks inventory, prevents simultaneous checkout, enforces privacy and returns',async()=>{
  const path=api+'/services/library';
  const book={title:'Distributed systems integration fixture',author:'Test Author',isbn:'TEST-ERP-BOOK-1',category:'Engineering',copyCodes:['erp-copy-1']};
  await auth(request(app).post(path+'/books'),'STUDENT').send(book).expect(403);
  await auth(request(app).post(path+'/books'),'ADMIN').send({...book,copyCodes:['dup','DUP']}).expect(400);
  const created=(await auth(request(app).post(path+'/books'),'ADMIN').send(book).expect(201)).body.data;
  await auth(request(app).post(path+'/books'),'ADMIN').send({...book,isbn:'TEST-ERP-BOOK-2'}).expect(409);
  const inventory=()=>auth(request(app).get(path+'/books?search=Distributed%20systems'),'STUDENT').expect(200);
  assert.equal((await inventory()).body.data[0].availableCopies,1);
  const outside=roster.find(x=>x.rollNumber==='TEST-ECE-01');
  const dueDate=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
  const issue=(studentId,role)=>auth(request(app).post(path+'/loans'),role).send({bookId:created.id,studentId,dueDate});
  await issue(student.id,'STUDENT').expect(403);
  const races=await Promise.all([issue(student.id,'ADMIN'),issue(outside.id,'ADMIN')]);
  assert.deepEqual(races.map(x=>x.status).sort(),[201,409]);
  const loan=races.find(x=>x.status===201).body.data;
  assert.equal((await inventory()).body.data[0].availableCopies,0);
  const own=await auth(request(app).get(path+'/loans'),'STUDENT').expect(200);
  const guardian=await auth(request(app).get(path+'/loans'),'PARENT').expect(200);
  assert.equal(own.body.meta.total,loan.studentId===student.id?1:0);
  assert.equal(guardian.body.meta.total,loan.studentId===student.id?1:0);
  await auth(request(app).patch(path+'/loans/'+loan.id+'/return'),'STUDENT').expect(403);
  await auth(request(app).patch(path+'/loans/'+loan.id+'/return'),'ADMIN').expect(200);
  await auth(request(app).patch(path+'/loans/'+loan.id+'/return'),'ADMIN').expect(404);
  assert.equal((await inventory()).body.data[0].availableCopies,1);
  await auth(request(app).post(path+'/books/'+created.id+'/copies'),'ADMIN').send({copyCodes:['ERP-COPY-2']}).expect(201);
  assert.equal((await inventory()).body.data[0].totalCopies,2);
});

test('helpdesk requests preserve privacy, enforce transitions and notify owners',async()=>{
  const path=api+'/services/requests';
  const payload={category:'ACADEMIC',title:'Institutional fixture',description:'A real integration test request',priority:'HIGH'};
  await auth(request(app).post(path),'PARENT').send(payload).expect(403);
  const created=(await auth(request(app).post(path),'STUDENT').send(payload).expect(201)).body.data;
  const it=(await auth(request(app).post(path),'STUDENT').send({...payload,category:'IT',title:'Private IT fixture'}).expect(201)).body.data;
  const hod=(await auth(request(app).get(path),'HOD').expect(200)).body.data;
  assert.ok(hod.some(x=>x.id===created.id));
  assert.ok(!hod.some(x=>x.id===it.id));
  await auth(request(app).patch(path+'/'+it.id),'HOD').send({status:'RESOLVED',resolution:'Cannot resolve'}).expect(404);
  await auth(request(app).patch(path+'/'+created.id),'STUDENT').send({status:'RESOLVED',resolution:'Cannot resolve'}).expect(403);
  await auth(request(app).patch(path+'/'+created.id),'HOD').send({status:'IN_PROGRESS'}).expect(200);
  await auth(request(app).post(path+'/'+created.id+'/cancel'),'STUDENT').expect(404);
  await auth(request(app).patch(path+'/'+created.id),'HOD').send({status:'RESOLVED'}).expect(400);
  await auth(request(app).patch(path+'/'+created.id),'HOD').send({status:'RESOLVED',resolution:'Verified fixture solution'}).expect(200);
  await auth(request(app).patch(path+'/'+created.id),'ADMIN').send({status:'REJECTED',resolution:'Illegal transition'}).expect(404);
  await auth(request(app).post(path+'/'+it.id+'/cancel'),'STUDENT').expect(200);
  const own=(await auth(request(app).get(path+'?status=CANCELLED'),'STUDENT').expect(200)).body.data;
  assert.ok(own.some(x=>x.id===it.id));
  assert.ok(await prisma.notification.findFirst({where:{userId:users.STUDENT.id,title:'Service request updated'}}));
});

test('campus room and bus capacities are race-safe and allocations remain scoped',async()=>{
  const path=api+'/services',outside=roster.find(x=>x.rollNumber==='TEST-ECE-01');
  const roomPayload={hostelName:'ERP Test Hostel',roomNumber:'A1',capacity:1};
  await auth(request(app).post(path+'/hostel/rooms'),'STUDENT').send(roomPayload).expect(403);
  const room=(await auth(request(app).post(path+'/hostel/rooms'),'ADMIN').send(roomPayload).expect(201)).body.data;
  await auth(request(app).post(path+'/hostel/rooms'),'ADMIN').send(roomPayload).expect(409);
  const allocate=(studentId)=>auth(request(app).post(path+'/hostel'),'ADMIN').send({studentId,roomId:room.id});
  const race=await Promise.all([allocate(student.id),allocate(outside.id)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const initial=race.find(x=>x.status===201).body.data;
  const own=(await auth(request(app).get(path+'/hostel'),'STUDENT').expect(200)).body;
  assert.equal(own.meta.total,initial.student.id===student.id?1:0);
  assert.equal((await auth(request(app).get(path+'/hostel/rooms'),'ADMIN').expect(200)).body.data[0].available,0);
  await auth(request(app).patch(path+'/hostel/'+initial.id+'/release'),'STUDENT').expect(403);
  await auth(request(app).patch(path+'/hostel/'+initial.id+'/release'),'ADMIN').expect(200);
  await auth(request(app).patch(path+'/hostel/'+initial.id+'/release'),'ADMIN').expect(404);
  await allocate(student.id).expect(201);
  await auth(request(app).patch(path+'/hostel/rooms/'+room.id),'ADMIN').send({capacity:2}).expect(200);
  await allocate(outside.id).expect(201);
  await auth(request(app).patch(path+'/hostel/rooms/'+room.id),'ADMIN').send({capacity:1}).expect(409);
  const routePayload={route:'ERP Test Route',busNumber:'TEST01',driverName:'Fictional Driver',driverPhone:'1234567890',capacity:1};
  const route=(await auth(request(app).post(path+'/transport/routes'),'ADMIN').send(routePayload).expect(201)).body.data;
  await auth(request(app).get(path+'/transport/routes'),'STUDENT').expect(403);
  const assign=(studentId)=>auth(request(app).post(path+'/transport'),'ADMIN').send({studentId,routeId:route.id,pickupPoint:'Test pickup'});
  const busRace=await Promise.all([assign(student.id),assign(outside.id)]);
  assert.deepEqual(busRace.map(x=>x.status).sort(),[201,409]);
  const allocation=busRace.find(x=>x.status===201).body.data;
  const transport=(await auth(request(app).get(path+'/transport'),'STUDENT').expect(200)).body;
  assert.equal(transport.meta.total,allocation.student.id===student.id?1:0);
  await auth(request(app).delete(path+'/transport/'+allocation.id),'STUDENT').expect(403);
  await auth(request(app).delete(path+'/transport/'+allocation.id),'ADMIN').expect(200);
  await auth(request(app).delete(path+'/transport/'+allocation.id),'ADMIN').expect(404);
  assert.equal((await auth(request(app).get(path+'/transport/routes'),'ADMIN').expect(200)).body.data[0].available,1);
  await assign(student.id).expect(201);
  const guardian=(await auth(request(app).get(path+'/transport'),'PARENT').expect(200)).body;
  assert.ok(guardian.data.some(x=>x.student.id===student.id));
});
