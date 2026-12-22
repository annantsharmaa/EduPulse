const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const request=require('supertest');
const bcrypt=require('bcryptjs');
const {app}=require('../dist/app');
const {prisma,connectDB}=require('../dist/config/database');
const {connectRedis,getRedis}=require('../dist/config/redis');
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use a disposable *_test database');
const base='/api/v1/admissions',temporary='Admission-test-only-123';
const candidate={firstName:'Admission',lastName:'Fixture',email:'admission-fixture@edupulse.invalid',rollNumber:'ADMISSION-FIX-01',departmentCode:'ADFIX',semester:1,admissionYear:2026,dob:'2007-01-01'};
let adminToken,studentToken,staged;
const auth=(req,token=adminToken)=>req.set('Authorization','Bearer '+token);
const stage=(body)=>auth(request(app).post(base)).send(body);
const preview=(csv)=>auth(request(app).post(base+'/import/preview')).send({csv});
const importCsv=(csv)=>auth(request(app).post(base+'/import')).send({csv});
const header='firstName,lastName,email,rollNumber,departmentCode,semester,admissionYear,dob,batch';
const line=(n,dept='ADFIX',dob='2007-01-01')=>'"Fixture, '+n+'","Quoted ""Name""",admission-csv-'+n+'@edupulse.invalid,ADCSV-'+n+','+dept+',1,2026,'+dob+',2026-A';
before(async()=>{
  await connectDB();await connectRedis();
  await prisma.department.upsert({where:{code:'ADFIX'},update:{},create:{code:'ADFIX',name:'Admission test department'}});
  const passwordHash=await bcrypt.hash(temporary,12);
  for(const role of ['ADMIN','STUDENT']){
    const email='admission-test-'+role.toLowerCase()+'@edupulse.invalid';
    await prisma.user.upsert({where:{email},update:{},create:{email,firstName:'Admission',lastName:'Tester',passwordHash,role}});
    const r=await request(app).post('/api/v1/auth/login').send({email,password:temporary}).expect(200);
    if(role==='ADMIN')adminToken=r.body.data.accessToken;else studentToken=r.body.data.accessToken;
  }
});
after(async()=>{await getRedis().quit();await prisma.$disconnect();});
test('admissions are admin-only; validated staging creates no accounts',async()=>{
  await request(app).get(base).expect(401);
  await auth(request(app).get(base),studentToken).expect(403);
  await auth(request(app).post(base),studentToken).send(candidate).expect(403);
  await auth(request(app).post(base+'/import/preview'),studentToken).send({csv:header+'\n'+line(1)}).expect(403);
  await auth(request(app).post(base+'/import'),studentToken).send({csv:header+'\n'+line(1)}).expect(403);
  await stage({...candidate,dob:'2007-02-30'}).expect(400);
  await stage({...candidate,departmentCode:'UNKNOWN'}).expect(400);
  const r=await stage({...candidate,email:candidate.email.toUpperCase(),rollNumber:candidate.rollNumber.toLowerCase()}).expect(201);
  staged=r.body.data;assert.equal(staged.status,'PENDING');assert.equal(staged.email,candidate.email);assert.equal(staged.rollNumber,candidate.rollNumber);
  assert.equal(staged.studentId,null);assert.equal(await prisma.user.count({where:{email:candidate.email}}),0);
  assert.equal(await prisma.student.count({where:{rollNumber:candidate.rollNumber}}),0);
  await stage(candidate).expect(409);
  const list=await auth(request(app).get(base+'?status=PENDING&search=ADMISSION-FIX-01&limit=1')).expect(200);
  assert.equal(list.body.meta.total,1);assert.equal(list.body.data[0].id,staged.id);
});
test('CSV preview is read-only, recognizes quoted fields, errors, duplicate and malformed input',async()=>{
  const r=await preview('\uFEFF'+header+'\r\n'+line(1)+'\r\n'+line(2)+'\r\n').expect(200);
  assert.equal(r.body.data.valid,true);assert.equal(r.body.data.rows[0].data.firstName,'Fixture, 1');assert.equal(r.body.data.rows[0].data.lastName,'Quoted "Name"');
  assert.equal(await prisma.admissionApplication.count({where:{rollNumber:'ADCSV-1'}}),0);
  const bad=await preview(header+'\n'+line(1)+'\n'+line(1)+'\n'+line(2,'UNKNOWN')+'\n'+line(3,'ADFIX','2007-02-30')).expect(200);
  assert.equal(bad.body.data.valid,false);assert.ok(bad.body.data.rows[0].errors.some(x=>x.includes('Duplicate')));assert.ok(bad.body.data.rows[2].errors.includes('Unknown department code'));assert.ok(bad.body.data.rows[3].errors.length);
  await preview(header+'\n"unclosed').expect(400);
  await preview(header+'\n'+Array.from({length:51},(_,i)=>line(i)).join('\n')).expect(400);
  await importCsv(header+'\n'+line(1)+'\n'+line(2,'UNKNOWN')).expect(400);
  assert.equal(await prisma.admissionApplication.count({where:{rollNumber:'ADCSV-1'}}),0);
});
test('CSV import atomically stages all rows and rechecks live duplicates',async()=>{
  const csv=header+'\n'+line(1)+'\n'+line(2);
  const r=await importCsv(csv).expect(201);assert.equal(r.body.data.created,2);
  assert.ok(r.body.data.applications.every(a=>a.status==='PENDING'&&!a.studentId));
  await importCsv(header+'\n'+line(3)+'\n'+line(2)).expect(400);
  assert.equal(await prisma.admissionApplication.count({where:{rollNumber:'ADCSV-3'}}),0);
  await importCsv(csv).expect(400);
  const rejection=r.body.data.applications[0];
  await auth(request(app).patch(base+'/'+rejection.id+'/review')).send({decision:'REJECTED',reason:'Document check failed'}).expect(200);
  await auth(request(app).patch(base+'/'+rejection.id+'/review')).send({decision:'APPROVED',password:temporary}).expect(409);
  assert.equal(await prisma.user.count({where:{email:rejection.email}}),0);
});
test('concurrent approval creates exactly one account and review; password is not exposed',async()=>{
  const path=base+'/'+staged.id+'/review';
  await auth(request(app).patch(path),studentToken).send({decision:'APPROVED',password:temporary}).expect(403);
  const results=await Promise.all([auth(request(app).patch(path)).send({decision:'APPROVED',password:temporary}),auth(request(app).patch(path)).send({decision:'APPROVED',password:temporary})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const accepted=results.find(r=>r.status===200).body.data;
  assert.equal(accepted.status,'APPROVED');assert.ok(accepted.studentId);assert.ok(!JSON.stringify(accepted).includes('password'));
  const user=await prisma.user.findUniqueOrThrow({where:{email:candidate.email},include:{student:true}});
  assert.equal(user.role,'STUDENT');assert.equal(user.mustChangePassword,true);assert.equal(user.student.id,accepted.studentId);assert.ok(await bcrypt.compare(temporary,user.passwordHash));
  assert.equal(await prisma.auditLog.count({where:{entityId:staged.id,action:'admission.reviewed'}}),1);
  const login=await request(app).post('/api/v1/auth/login').send({email:candidate.email,password:temporary}).expect(200);
  await auth(request(app).get('/api/v1/dashboard'),login.body.data.accessToken).expect(403);
});
test('approval detects account registered after staging and rolls back without changing application',async()=>{
  const c={...candidate,email:'admission-race@edupulse.invalid',rollNumber:'ADMISSION-RACE'};
  const a=(await stage(c).expect(201)).body.data;
  await prisma.user.create({data:{email:c.email,passwordHash:'test-fixture-only',role:'STUDENT',firstName:'Race',lastName:'Fixture'}});
  await auth(request(app).patch(base+'/'+a.id+'/review')).send({decision:'APPROVED',password:temporary}).expect(409);
  assert.equal((await prisma.admissionApplication.findUnique({where:{id:a.id}})).status,'PENDING');
  assert.equal(await prisma.student.count({where:{rollNumber:c.rollNumber}}),0);
});
