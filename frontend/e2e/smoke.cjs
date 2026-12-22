// Run against a disposable seeded test database, never a real institution.
const assert=require('node:assert/strict');
const http=require('node:http');
const path=require('node:path');
const express=require('../../backend/node_modules/express');
const {chromium}=require('playwright');
const {app}=require('../../backend/dist/app');
const {prisma,connectDB}=require('../../backend/dist/config/database');
const {connectRedis,getRedis}=require('../../backend/dist/config/redis');

const origin='http://127.0.0.1:3000';
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use a disposable *_test database');
async function run(){
  await connectDB();await connectRedis();
  const staticApp=express(),build=path.join(__dirname,'../dist');
  staticApp.use(express.static(build));
  staticApp.get('*',(_,res)=>res.sendFile(path.join(build,'index.html')));
  const server=http.createServer((req,res)=>req.url.startsWith('/api/')?app(req,res):staticApp(req,res));
  await new Promise(resolve=>server.listen(3000,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
    let context=await browser.newContext();
    let page=await context.newPage();const pageErrors=[];
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>pageErrors.push(e.message));
    const login=async(email,password,role)=>{
      await page.goto(origin);
      await page.getByLabel('Email',{exact:true}).fill(email);
      await page.getByLabel('Password',{exact:true}).fill(password);
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
      await page.getByText(role+' workspace',{exact:true}).waitFor();
      await page.getByText('Scoped students',{exact:true}).waitFor();
    };
    const logout=async()=>{
      await page.getByRole('button',{name:'Sign out',exact:true}).click();
      await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
    };
    await login('faculty@edupulse.com','Faculty@123','Faculty');
    await page.getByRole('button',{name:'Attendance',exact:true}).click();
    await page.getByRole('heading',{name:'Class attendance code'}).waitFor();
    await page.getByLabel('Subject',{exact:true}).last().selectOption({label:'DEMO-CSE301 · Data Structures'});
    await page.getByRole('button',{name:'Generate QR code',exact:true}).click();
    await page.getByText('Code generated.',{exact:true}).waitFor();
    const code=await page.locator('p.font-mono.select-all').textContent();
    assert.match(code,/^[A-Za-z0-9_-]{32}$/);
    // Keep the faculty session active: logout deliberately revokes its QR.
    const facultyContext=context;
    context=await browser.newContext();page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>pageErrors.push(e.message));
    await login('student@edupulse.com','Student@123','Student');
    await page.getByRole('button',{name:'Attendance',exact:true}).click();
    await page.getByLabel('Attendance code',{exact:true}).fill(code);
    await page.getByRole('button',{name:'Check in',exact:true}).click();
    await page.getByText(/Attendance recorded as/).waitFor();
    const facultyPage=facultyContext.pages()[0];await facultyPage.getByRole('button',{name:'Sign out',exact:true}).click();await facultyPage.getByRole('button',{name:'Sign in',exact:true}).waitFor();await facultyContext.close();
    await page.reload();await page.getByText('Student workspace',{exact:true}).waitFor();
    const cookies=await context.cookies();
    const refresh=cookies.find(c=>c.name==='edu_refresh');
    assert.ok(refresh?.httpOnly);
    assert.equal(await page.evaluate(()=>localStorage.getItem('token')),null);
    await logout();
    await login('parent@edupulse.com','Parent@123','Parent');
    await page.getByRole('button',{name:'Fees',exact:true}).click();
    await page.getByText('Ananya Sharma',{exact:true}).first().waitFor();
    assert.equal(await page.getByText('Rohan Sharma',{exact:true}).count(),0);
    await logout();
    await login('hod@edupulse.com','HOD@123','Head of department');
    await page.getByRole('button',{name:'Directory',exact:true}).click();
    await page.getByText('Student directory',{exact:true}).waitFor();
    await logout();
    await login('admin@edupulse.com','Admin@123','Administrator');
    await page.getByRole('button',{name:'Directory',exact:true}).click();
    await page.getByText('Provision a student',{exact:true}).waitFor();
    await logout();
    await login('student@edupulse.com','Student@123','Student');
    // Cookie changes without BroadcastChannel notification (e.g. a second client).
    const different=await context.request.post(origin+'/api/v1/auth/login',{data:{email:'parent@edupulse.com',password:'Parent@123'}});
    assert.equal(different.status(),200);
    let first=true;
    await page.route('**/api/v1/dashboard/summary',async route=>{if(first){first=false;await route.fulfill({status:401,contentType:'application/json',body:'{"message":"Expired access"}'});}else await route.continue();});
    await page.getByRole('button',{name:'Refresh',exact:true}).click();
    await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
    assert.equal(await page.getByText('Parent workspace',{exact:true}).count(),0);
    await page.unroute('**/api/v1/dashboard/summary');
    assert.deepEqual(pageErrors,[]);
    console.log('Browser smoke passed: all five roles, faculty QR, student check-in and refresh, parent scope and logout.');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));await getRedis().quit();await prisma.$disconnect();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
