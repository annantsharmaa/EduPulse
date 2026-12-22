// Real browser + PostgreSQL/Redis: ERP operations against isolated fictional records.
const assert=require('node:assert/strict'), http=require('node:http'), path=require('node:path');
const {randomUUID}=require('node:crypto');
const express=require('../../backend/node_modules/express');
const {chromium}=require('playwright');
const {app}=require('../../backend/dist/app'),{prisma,connectDB}=require('../../backend/dist/config/database'),{connectRedis,getRedis}=require('../../backend/dist/config/redis');
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use disposable test database');
const suffix=randomUUID().slice(0,8).toUpperCase(),book='ERP systems '+suffix,ticket='Campus support '+suffix,event='Campus expo '+suffix,roll='ERP-'+suffix,email='erp-'+suffix.toLowerCase()+'@example.test',hostel='Hostel '+suffix,route='Route '+suffix;
const date=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const local=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,16);
async function run(){
 await connectDB();await connectRedis();
 const staticApp=express(),build=path.join(__dirname,'../dist');staticApp.use(express.static(build));staticApp.get('*',(_,res)=>res.sendFile(path.join(build,'index.html')));
 const server=http.createServer((req,res)=>req.url.startsWith('/api/')?app(req,res):staticApp(req,res));await new Promise((r,j)=>server.once('error',j).listen(process.env.ERP_E2E_PORT?Number(process.env.ERP_E2E_PORT):3000,'127.0.0.1',r));
 let browser;try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const context=await browser.newContext({timezoneId:'UTC'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
  const button=(s,n)=>s.getByRole('button',{name:n,exact:true}),section=n=>page.locator('section').filter({has:page.getByRole('heading',{name:n,exact:true})}),fill=(s,n,v)=>s.getByLabel(n,{exact:true}).fill(v);
  const submit=async(s,n,msg)=>{await button(s,n).click();await s.getByRole('status').filter({hasText:msg}).waitFor()};
  const choose=async(s,n,search,match)=>{await fill(s,'Search '+n.toLowerCase(),search);const d=s.getByLabel(n,{exact:true});const option=d.locator('option').filter({hasText:match}).first();await option.waitFor({state:'attached'});await d.selectOption(await option.getAttribute('value'))};
  const tab=async n=>page.getByRole('navigation',{name:'ERP modules'}).getByRole('button',{name:new RegExp('^'+n.replace('&','&'))}).click();
  const row=(s,t)=>s.getByRole('row').filter({hasText:t});
  const login=async (id,pw,role)=>{await page.goto('http://127.0.0.1:'+server.address().port);await fill(page,'Email',id+'@edupulse.com');await fill(page,'Password',pw);await button(page,'Sign in').click();await page.getByText(role+' workspace',{exact:true}).waitFor();await page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:'ERP Workspace',exact:true}).click();await page.getByRole('navigation',{name:'ERP modules'}).waitFor()};
  const logout=async()=>{await button(page,'Sign out').click();await button(page,'Sign in').waitFor()};
  page.on('dialog',d=>d.accept());
  await login('admin','Admin@123','Administrator');
  let s=section('Publish calendar entry');
  await fill(s,'Event title',event);await fill(s,'Event details','Synthetic college showcase announcement');await fill(s,'Starts (local time)',local(2));await fill(s,'Ends (local time)',local(3));await submit(s,'Publish calendar entry','Entry published.');
  await row(section('Campus calendar & notices'),event).waitFor();
  await tab('Admissions');s=section('Admission pipeline');
  for(const [n,v] of Object.entries({'First name':'ERP','Last name':suffix,'Email':email,'Roll number':roll,'Department code':'CSE','Semester':'5','Date of birth':'2005-01-01'}))await fill(s,n,v);
  await submit(s,'Stage applicant','Application staged');
  const reg=section('Application register');await fill(reg,'Search records',roll);await row(reg,roll).getByRole('button',{name:'Review'}).click();
  s=section('Review ERP '+suffix);await fill(s,'Temporary password','Temporary-ERP-123!');await button(s,'Finalize decision').click();await row(reg,roll).getByText('APPROVED',{exact:true}).waitFor();
  await tab('Library & circulation');s=section('Register a title and copies');await fill(s,'Title',book);await fill(s,'Author','Synthetic author');await fill(s,'Copy accession codes (comma or newline separated)','COPY-'+suffix);await submit(s,'Add title','Book added');
  s=section('Issue a book');await choose(s,'Book',book,book);await choose(s,'Borrower',roll,roll);await fill(s,'Due date',date(10));await submit(s,'Issue loan','Loan issued');
  const loans=section('Circulation register');await row(loans,book).getByRole('button',{name:'Return',exact:true}).click();await row(loans,book).getByText('RETURNED',{exact:true}).waitFor();
  await tab('Hostel');s=section('Register room');await fill(s,'Hostel name',hostel);await fill(s,'Room number','A-1');await fill(s,'Capacity','2');await submit(s,'Add room','Resource created');
  s=section('Assign a bed');await choose(s,'Student',roll,roll);await choose(s,'Room',hostel,hostel);await submit(s,'Allocate room','Allocation saved');
  await row(section('Hostel allocations'),roll).waitFor();
  await tab('Transport');s=section('Register route');await fill(s,'Route name',route);await fill(s,'Bus number','BUS-'+suffix);await fill(s,'Driver name','Demo Driver');await fill(s,'Driver phone','9999999999');await fill(s,'Capacity','10');await submit(s,'Add route','Resource created');
  s=section('Assign a transport seat');await choose(s,'Student',roll,roll);await choose(s,'Transport route',route,route);await fill(s,'Pickup point','Campus gate');await submit(s,'Allocate transport','Allocation saved');
  await row(section('Transport assignments'),roll).waitFor();await logout();
  await login('student','Student@123','Student');await row(section('Campus calendar & notices'),event).waitFor();await tab('Campus helpdesk');s=section('Submit a support request');await s.getByLabel('Category',{exact:true}).selectOption('IT');await fill(s,'Request title',ticket);await fill(s,'Description','The fictional laboratory connection is unavailable.');await submit(s,'Submit request','Request submitted');await row(section('My requests'),ticket).waitFor();await logout();
  await login('admin','Admin@123','Administrator');await tab('Campus helpdesk');await row(section('Service desk queue'),ticket).getByRole('button',{name:'Review',exact:true}).click();s=section('Review: '+ticket);await s.getByLabel('New status',{exact:true}).selectOption('RESOLVED');await fill(s,'Resolution or response','Restored connection in test fixture.');await button(s,'Update request').click();await row(section('Service desk queue'),ticket).getByText('RESOLVED',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);console.log('ERP browser workflow passed: calendar, admissions approval, library issue/return, hostel and transport assignment, helpdesk resolution.');
  await context.close();
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));await getRedis().quit();await prisma.$disconnect()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
