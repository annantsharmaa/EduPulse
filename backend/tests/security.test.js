const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const request=require('supertest');
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use a disposable *_test database');
const {app}=require('../dist/app');
const {prisma,connectDB}=require('../dist/config/database');
const {getRedis,connectRedis}=require('../dist/config/redis');
const {config}=require('../dist/config');
const {reserveLoginAttempt,releaseLoginAttempt}=require('../dist/middleware/throttle');
const {hashPassword}=require('../dist/services/password-work.service');
const api='/api/v1';
const suffix=randomUUID().slice(0,12),email='security-'+suffix+'@edupulse.invalid',password='Security-fixture-only-123';
let token,student,other,notification,facultyToken,subject;
const authenticated=req=>req.set('Authorization','Bearer '+token);
function sensitive(r){assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.headers['x-content-type-options'],'nosniff');}
before(async()=>{
  await connectDB();await connectRedis();
  const department=await prisma.department.create({data:{code:'SEC-'+suffix,name:'Security '+suffix}});
  const hash=await hashPassword(password);
  const makeStudent=(mail,roll)=>prisma.student.create({data:{rollNumber:roll,department:{connect:{id:department.id}},semester:1,admissionYear:2026,dob:new Date('2006-01-01'),user:{create:{email:mail,passwordHash:hash,firstName:'Synthetic',lastName:'Security',role:'STUDENT'}}}});
  student=await makeStudent(email,'SEC-'+suffix+'-1');
  other=await makeStudent('hidden-'+email,'SEC-'+suffix+'-2');
  const facultyUser=await prisma.user.create({data:{email:'faculty-'+email,passwordHash:hash,firstName:'Security',lastName:'Faculty',role:'FACULTY'}});
  const faculty=await prisma.faculty.create({data:{userId:facultyUser.id,departmentId:department.id,designation:'Test instructor',qualification:[],experience:0,specialization:[],joiningDate:new Date('2021-01-01'),researchPapers:[]}});
  const course=await prisma.course.create({data:{name:'Synthetic security program',code:'SEC-'+suffix,departmentId:department.id,duration:1,totalCredits:1}});
  const term=await prisma.semester.create({data:{courseId:course.id,semesterNo:1,startDate:new Date(Date.now()-86400000),endDate:new Date(Date.now()+86400000)}});
  subject=await prisma.subject.create({data:{name:'Synthetic security subject',code:'SEC-'+suffix,credits:1,departmentId:department.id,semesterId:term.id,facultyId:faculty.id,prerequisites:[]}});
  await prisma.enrollment.create({data:{studentId:student.id,subjectId:subject.id}});
  facultyToken=(await request(app).post(api+'/auth/login').send({email:facultyUser.email,password}).expect(200)).body.data.accessToken;
  notification=await prisma.notification.create({data:{userId:other.userId,type:'INFO',title:'Private notification',message:'Security fixture only'}});
  const r=await request(app).post(api+'/auth/login').set('Origin',config.frontendUrl).send({email,password}).expect(200);
  token=r.body.data.accessToken;
  assert.equal(r.headers['access-control-allow-origin'],config.frontendUrl);
  assert.equal(r.headers['access-control-allow-credentials'],'true');
});
after(async()=>{await Promise.allSettled([getRedis().quit(),prisma.$disconnect()]);});

test('cross-origin unsafe requests and cross-site form posts are rejected before routing',async()=>{
 const ordinary=await authenticated(request(app).get(api+'/auth/profile')).expect(200);
 sensitive(ordinary);
 const denied=await authenticated(request(app).patch(api+'/dashboard/notifications/'+notification.id+'/read')).set('Origin','https://hostile.invalid').send({}).expect(403);
 sensitive(denied);assert.notEqual(denied.headers['access-control-allow-origin'],'https://hostile.invalid');
 await request(app).post(api+'/auth/login').set('Origin','null').send({email,password}).expect(403);
 await request(app).post(api+'/auth/login').set('Sec-Fetch-Site','cross-site').send({email,password}).expect(403);
 await request(app).post(api+'/auth/login').type('form').send({email,password}).expect(415);
 const normal=await request(app).post(api+'/auth/login').set('Origin',config.frontendUrl).set('Sec-Fetch-Site','same-origin').send({email,password}).expect(200);
 sensitive(normal);
 const preflight=await request(app).options(api+'/auth/login').set('Origin',config.frontendUrl).set('Access-Control-Request-Method','POST').expect(204);
 assert.equal(preflight.headers['access-control-allow-origin'],config.frontendUrl);
});

test('malformed, oversized, compressed and mass-assignment payloads are bounded and not cached',async()=>{
 const malformed=await request(app).post(api+'/auth/login').set('Content-Type','application/json').send('{invalid').expect(400);
 sensitive(malformed);
 assert.equal(malformed.body.message,'Malformed JSON');
 const oversize=await request(app).post(api+'/auth/login').send({email,password:'x'.repeat(132*1024)}).expect(413);
 sensitive(oversize);
 const compressed=await request(app).post(api+'/auth/login').set('Content-Encoding','gzip').send({email,password}).expect(415);
 sensitive(compressed);
 await request(app).post(api+'/auth/login').send({email,password,role:'ADMIN'}).expect(400);
 await request(app).post(api+'/auth/login').set('Content-Type','application/json').send(JSON.stringify({email,password}) .replace(/}$/,',"__proto__":{"role":"ADMIN"}}')).expect(400);
});

test('object ownership, role escalation, forged tokens and SQL-like search inputs stay scoped',async()=>{
 await request(app).get(api+'/students/'+student.id).expect(401);
 const self=await authenticated(request(app).get(api+'/students/'+student.id)).expect(200);
 assert.equal(self.body.data.id,student.id);
 await authenticated(request(app).get(api+'/students/'+other.id)).expect(404);
 await authenticated(request(app).patch(api+'/dashboard/notifications/'+notification.id+'/read')).send({}).expect(404);
 assert.equal((await prisma.notification.findUnique({where:{id:notification.id}})).isRead,false);
 await authenticated(request(app).get(api+'/admin/users')).expect(403);
 await authenticated(request(app).post(api+'/auth/register')).send({role:'ADMIN'}).expect(403);
 const injected=await authenticated(request(app).get(api+'/students')).query({search:"' OR 1=1 --",page:1,limit:100}).expect(200);
 assert.equal(injected.body.meta.total,0);
 await authenticated(request(app).get(api+'/students?limit=100000')).expect(400);
 const jwtParts=token.split('.');
 const unsigned=Buffer.from(JSON.stringify({alg:'none',typ:'JWT'})).toString('base64url')+'.'+jwtParts[1]+'.';
 await request(app).get(api+'/auth/profile').set('Authorization','Bearer '+unsigned).expect(401);
 assert.equal(JSON.stringify(self.body).includes('passwordHash'),false);
 assert.equal(JSON.stringify(self.body).includes('mfaSecretCipher'),false);
});


test('QR codes are revoked when their exact issuing faculty session signs out',async()=>{
 const facultyAuth=r=>r.set('Authorization','Bearer '+facultyToken);
 const code=(await facultyAuth(request(app).post(api+'/attendance/code')).send({subjectId:subject.id,period:4}).expect(201)).body.data.code;
 // Prove active session/code is functional before testing revocation.
 await authenticated(request(app).post(api+'/attendance/check-in')).send({code}).expect(200);
 const nextCode=(await facultyAuth(request(app).post(api+'/attendance/code')).send({subjectId:subject.id,period:5}).expect(201)).body.data.code;
 await facultyAuth(request(app).post(api+'/auth/logout')).send({}).expect(200);
 await authenticated(request(app).post(api+'/attendance/check-in')).send({code:nextCode}).expect(403);
 assert.equal(await prisma.attendance.count({where:{studentId:student.id,subjectId:subject.id,period:5}}),0);
});


test('attendance insights are paginated, searchable and restricted to own historical records',async()=>{
 const response=await authenticated(request(app).get(api+'/insights')).query({page:1,limit:1,search:subject.code}).expect(200);
 assert.equal(response.body.meta.total,1);assert.equal(response.body.data.length,1);
 assert.equal(response.body.data[0].id,subject.id);assert.equal(response.body.data[0].records,1);
 const empty=await authenticated(request(app).get(api+'/insights')).query({page:2,limit:1,search:subject.code}).expect(200);
 assert.equal(empty.body.meta.total,1);assert.deepEqual(empty.body.data,[]);
 await authenticated(request(app).get(api+'/insights?limit=1000')).expect(400);
});

test('atomic login reservations stop parallel checks from exceeding failure budget',async()=>{
 const mail='race-'+suffix+'@edupulse.invalid',ip='security-fixture-'+suffix;
 const first=await Promise.all(Array.from({length:25},()=>reserveLoginAttempt(mail,ip)));
 assert.equal(first.filter(Boolean).length,10);
 await Promise.all(Array.from({length:2},()=>releaseLoginAttempt(mail,ip)));
 const second=await Promise.all(Array.from({length:8},()=>reserveLoginAttempt(mail,ip)));
 assert.equal(second.filter(Boolean).length,2);
 // A success releases only its own reservation, rather than clearing failures.
 await releaseLoginAttempt(mail,ip);
 assert.equal(await reserveLoginAttempt(mail,ip),true);
 assert.equal(await reserveLoginAttempt(mail,ip),false);
});

test('concurrent bad-password requests are bounded, return no credentials, and preserve readiness',async()=>{
 const mail='endpoint-race-'+suffix+'@edupulse.invalid';
 const r=await Promise.all(Array.from({length:16},()=>request(app).post(api+'/auth/login').send({email:mail,password:'invalid'})));
 assert.ok(r.every(x=>[401,429,503].includes(x.status)));
 assert.ok(r.filter(x=>x.status===401).length<=10);
 assert.ok(r.some(x=>x.status===429||x.status===503));
 assert.ok(r.every(x=>!x.body.data?.accessToken));
 await request(app).get('/ready').expect(200);
});


test('concurrent second-factor guesses across challenges share one account budget',async()=>{
 const mfaEmail='mfa-'+email;
 await prisma.user.create({data:{email:mfaEmail,passwordHash:await hashPassword(password),firstName:'Synthetic',lastName:'MFA',role:'STUDENT'}});
 const signIn=()=>request(app).post(api+'/auth/login').send({email:mfaEmail,password});
 const first=(await signIn().expect(200)).body.data.accessToken;
 const auth=r=>r.set('Authorization','Bearer '+first);
 const setup=(await auth(request(app).post(api+'/auth/mfa/setup')).send({password}).expect(200)).body.data;
 const OTPAuth=require('otpauth');
 const generator=new OTPAuth.TOTP({issuer:'EduPulse',label:mfaEmail,algorithm:'SHA1',digits:6,period:30,secret:OTPAuth.Secret.fromBase32(setup.secret)});
 await auth(request(app).post(api+'/auth/mfa/enable')).send({code:generator.generate()}).expect(200);
 const challenges=[];
 for(let i=0;i<3;i++)challenges.push((await signIn().expect(202)).body.data.challenge);
 const guesses=await Promise.all(challenges.flatMap(challenge=>Array.from({length:5},()=>request(app).post(api+'/auth/mfa/verify').send({challenge,code:'not-a-recovery-code'}))));
 assert.ok(guesses.every(x=>!x.body.data?.accessToken));
 assert.equal(guesses.filter(x=>x.status===401).length,10);
 assert.equal(guesses.filter(x=>x.status===429).length,5);
});

test('rate limiting happens before body parsing, with Retry-After and no-store on 429',async()=>{
 // Change config only in this Node test worker. Unique test-user identity
 // keeps Redis budget independent from other test files.
 const oldPublic=config.rateLimit.publicMaxRequests;config.rateLimit.publicMaxRequests=1;
 try{
  const publicBlocked=await request(app).post(api+'/auth/login').set('Content-Type','application/json').send('{broken').expect(429);
  assert.equal(publicBlocked.headers['ratelimit-limit'],'1');
  await authenticated(request(app).get(api+'/auth/profile')).expect(200);
 }finally{config.rateLimit.publicMaxRequests=oldPublic;}
 const prior=config.rateLimit.maxRequests;config.rateLimit.maxRequests=2;
 try{
  const blocked=await authenticated(request(app).post(api+'/auth/password')).set('Content-Type','application/json').send('{broken').expect(429);
  sensitive(blocked);assert.ok(Number(blocked.headers['retry-after'])>0);
 }finally{config.rateLimit.maxRequests=prior;}
});

test('bounded authenticated burst on synthetic fixture preserves all scoped responses',async()=>{
 const start=performance.now();
 const results=await Promise.all(Array.from({length:40},()=>authenticated(request(app).get(api+'/dashboard/summary'))));
 const elapsedMs=Number((performance.now()-start).toFixed(1));
 assert.ok(results.every(x=>x.status===200&&x.body.data.counts.students===1));
 assert.ok(results.every(x=>x.headers['cache-control']==='no-store'));
 console.log('Security burst smoke (synthetic fixture, not production capacity): '+JSON.stringify({requests:40,successful:40,elapsedMs}));
});
