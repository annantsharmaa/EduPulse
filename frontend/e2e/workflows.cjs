// Real browser and API against a disposable seeded local test database.
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const express = require('../../backend/node_modules/express');
const {chromium} = require('playwright');
const {app} = require('../../backend/dist/app');
const {prisma, connectDB} = require('../../backend/dist/config/database');
const {connectRedis, getRedis} = require('../../backend/dist/config/redis');

const origin = 'http://127.0.0.1:3000';
if (process.env.NODE_ENV !== 'test' ||
    !new URL(process.env.DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('Use a disposable *_test database');
}
const suffix = randomUUID().slice(0,8).toUpperCase();
const studentEmail = 'workflow-'+suffix.toLowerCase()+'@example.test';
const temporary = 'Temporary-Workflow-123!';
const password = 'Changed-Workflow-456!';
const roll = 'E2E-'+suffix;
const heading = 'Workflow '+suffix;
const subject = 'DEMO-CSE301 · Data Structures';
const studentLabel = roll+' · Workflow '+suffix;
const assignment = heading+' assignment';
const discussion = heading+' discussion';
const leaveReason = heading+' synthetic leave';
const answer = heading+' synthetic answer';
const feedback = heading+' reviewed answer';
const reply = heading+' faculty reply';
const date = offset => new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const localDateTime = offset => {
  const d = new Date(Date.now()+offset*86400000);
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
};

async function run(){
  await connectDB();
  await connectRedis();
  const staticApp = express(), build = path.join(__dirname,'../dist');
  staticApp.use(express.static(build));
  staticApp.get('*',(_,res)=>res.sendFile(path.join(build,'index.html')));
  const server=http.createServer((req,res)=>req.url.startsWith('/api/')?app(req,res):staticApp(req,res));
  await new Promise((resolve,reject)=>server.once('error',reject).listen(3000,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
    const context=await browser.newContext({timezoneId:'UTC'});
    const page=await context.newPage();
    const pageErrors=[];
    page.on('pageerror',e=>pageErrors.push(e.message));
    page.setDefaultTimeout(20000);
    const show = async text=>page.getByText(text,{exact:true}).first().waitFor();
    const button = (scope,name)=>scope.getByRole('button',{name,exact:true});
    const section = name=>page.locator('section').filter({has:page.getByRole('heading',{name,exact:true})});
    const fill = (scope,label,value)=>scope.getByLabel(label,{exact:true}).fill(value);
    const select = (scope,label,value)=>scope.getByLabel(label,{exact:true}).selectOption({label:value});
    const searchSelect = async(scope,label,search,option)=>{
      await fill(scope,'Search '+label.toLowerCase(),search);
      const dropdown=scope.getByLabel(label,{exact:true});
      await dropdown.locator('option').filter({hasText:option}).first().waitFor({state:'attached'});
      const value=await dropdown.locator('option').filter({hasText:option}).first().getAttribute('value');
      assert.ok(value,'Expected a matching option for '+label);
      await dropdown.selectOption(value);
    };
    const submit = async(scope,name,result)=>{
      await button(scope,name).click();
      await scope.getByRole('status').filter({hasText:result}).waitFor();
    };
    const login = async(email,pw,role)=>{
      await page.goto(origin);
      await fill(page,'Email',email);
      await fill(page,'Password',pw);
      await button(page,'Sign in').click();
      if(role){
        await show(role+' workspace');
        await show('Scoped students');
      }else await page.getByRole('heading',{name:'Set your own password'}).waitFor();
    };
    const logout=async()=>{
      await button(page,'Sign out').click();
      await button(page,'Sign in').waitFor();
    };
    const tab=name=>button(page,name).click();
    const row=(scope,text)=>scope.getByRole('row').filter({hasText:text});

    // Admin provisions a unique new student and assigns a seeded subject.
    await login('admin@edupulse.com','Admin@123','Administrator');
    await tab('Directory');
    const create=section('Provision a student');
    for(const [label,value] of Object.entries({'First name':'Workflow','Last name':suffix,'Roll number':roll,'Email':studentEmail,'Temporary password':temporary,'Semester':'5','Date of birth':'2004-06-15'}))
      await fill(create,label,value);
    await select(create,'Department','Computer Science & Engineering');
    await submit(create,'Create student','Student account created.');
    const directory=section('Student directory');
    await fill(directory,'Search records',roll);
    await row(directory,roll).waitFor();
    // Simulate a transient network failure for a new search, then retry through
    // the visible controls. Never leave the previous result under the new query.
    const unavailable='MISSING-'+suffix;
    let failOnce=true;
    await page.route('**/api/v1/students?*',async route=>{
      if(failOnce&&new URL(route.request().url()).searchParams.get('search')===unavailable){
        failOnce=false;
        await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'Temporary test outage'})});
      }else await route.continue();
    });
    await fill(directory,'Search records',unavailable);
    await directory.getByRole('alert').filter({hasText:'Temporary test outage'}).waitFor();
    assert.equal(await row(directory,roll).count(),0);
    await button(directory,'Retry').click();
    await directory.getByText('Page 1 · 0 records',{exact:true}).waitFor();
    await directory.getByRole('status').waitFor({state:'hidden'});
    assert.equal(await directory.getByRole('alert').count(),0);
    await page.unroute('**/api/v1/students?*');
    await tab('Administration'); await tab('Enrollments');
    const enroll=section('Assign or deactivate a subject enrollment');
    await searchSelect(enroll,'Student',roll,studentLabel);
    await searchSelect(enroll,'Subject','DEMO-CSE301',subject);
    await submit(enroll,'Save enrollment','Enrollment saved.');
    // Finance is a ledger entry only; create and record a synthetic reference.
    await tab('Fees');
    const fee=section('Create fee record');
    await searchSelect(fee,'Student',roll,studentLabel);
    await fill(fee,'Amount (INR)','1234.56');
    await fill(fee,'Due date',date(180));
    await submit(fee,'Create fee','Fee recorded.');
    const ledger=section('Update verified fee status');
    await searchSelect(ledger,'Fee',roll,roll+' · TUITION');
    await select(ledger,'Status','PAID');
    await fill(ledger,'Verified transaction reference','E2E-REF-'+suffix);
    await submit(ledger,'Update ledger','Ledger updated.');
    await row(section('Fee records'),'Workflow '+suffix).getByText('PAID',{exact:true}).waitFor();
    await logout();

    // Faculty records a mark and publishes work for the enrolled student.
    await login('faculty@edupulse.com','Faculty@123','Faculty');
    await tab('Academics');
    const marks=section('Record a mark');
    assert.equal(await marks.getByLabel('Student',{exact:true}).isDisabled(),true);
    await searchSelect(marks,'Subject','DEMO-CSE301',subject);
    await searchSelect(marks,'Student',roll,studentLabel);
    await fill(marks,'Assessment name',heading);
    await fill(marks,'Marks','87.5');
    await submit(marks,'Save mark','Mark saved.');
    const publish=section('Create an assignment');
    await searchSelect(publish,'Subject','DEMO-CSE301',subject);
    await fill(publish,'Title',assignment);
    await fill(publish,'Description','Synthetic regression exercise');
    await fill(publish,'Deadline',localDateTime(2));
    await submit(publish,'Publish assignment','Assignment published.');
    await logout();

    // Temporary password gate works; new password unlocks records.
    await login(studentEmail,temporary);
    await fill(page,'Current password',temporary);
    await fill(page,'New password',password);
    await fill(page,'Confirm new password',password);
    await button(page,'Change password').click();
    await button(page,'Sign in').waitFor();
    await login(studentEmail,password,'Student');
    await tab('Academics');
    await row(section('Marks'),heading).getByText('87.5/100',{exact:true}).waitFor();
    const submission=section('Submit assignment');
    await searchSelect(submission,'Assignment',assignment,assignment);
    await submission.getByText('Synthetic regression exercise',{exact:true}).waitFor();
    await fill(submission,'Answer',answer);
    await submit(submission,'Submit assignment','Submission on record:');
    await row(section('Assignment submissions'),assignment).getByText('Pending',{exact:true}).waitFor();
    await tab('Leave');
    const leave=section('Request leave');
    await fill(leave,'Start date',date(3));
    await fill(leave,'End date',date(3));
    await fill(leave,'Reason',leaveReason);
    await submit(leave,'Submit leave request','Request submitted for review.');
    await row(section('Leave requests'),leaveReason).getByText('PENDING',{exact:true}).waitFor();
    await tab('Fees'); await row(section('Fee records'),'Workflow '+suffix).getByText('PAID',{exact:true}).waitFor();
    await tab('Discussions');
    const post=section('Start a discussion');
    await searchSelect(post,'Subject','DEMO-CSE301',subject);
    await fill(post,'Title',discussion);
    await fill(post,'Message','Synthetic course discussion');
    await submit(post,'Post discussion','Discussion posted.');
    await show(discussion);
    await logout();

    // Grade a real submission and reply in a real course discussion.
    await login('faculty@edupulse.com','Faculty@123','Faculty');
    await tab('Academics');
    const grading=section('Review assignment submissions');
    await searchSelect(grading,'Submission',assignment,assignment+' · Workflow '+suffix);
    await grading.getByText(answer,{exact:true}).waitFor();
    await fill(grading,'Marks obtained','18');
    await fill(grading,'Feedback',feedback);
    await submit(grading,'Save grade','Grade saved.');
    await row(section('Assignment submissions'),assignment).getByText('18/20',{exact:true}).waitFor();
    await tab('Discussions');
    const article=page.locator('article').filter({has:page.getByRole('heading',{name:discussion,exact:true})});
    await button(article,'View 0 replies').click();
    const replies=section('Replies · '+discussion);
    await fill(replies,'Reply',reply);
    await submit(replies,'Send reply','Reply posted.');
    await replies.getByText(reply,{exact:true}).waitFor();
    await logout();

    // HOD approves leave, and the student sees outcomes persisted after login.
    await login('hod@edupulse.com','HOD@123','Head of department');
    await tab('Leave');
    const review=row(section('Leave requests'),leaveReason);
    await button(review,'Approve').click();
    await review.getByText('APPROVED',{exact:true}).waitFor();
    await logout();
    await login(studentEmail,password,'Student');
    await tab('Leave'); await row(section('Leave requests'),leaveReason).getByText('APPROVED',{exact:true}).waitFor();
    await tab('Academics'); await row(section('Assignment submissions'),assignment).getByText(feedback,{exact:true}).waitFor();
    await tab('Discussions'); await button(article,'View 1 replies').click();
    await replies.getByText(reply,{exact:true}).waitFor();
    await logout();
    assert.deepEqual(pageErrors,[]);
    console.log('Browser workflows passed: student provisioning, enrollment, password gate, ledger, faculty marks and grading, student submission and leave, HOD approval, discussion reply.');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));
    await getRedis().quit();
    await prisma.$disconnect();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
