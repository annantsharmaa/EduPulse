// Responsive shell regression using the real seeded API. No production records.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const express=require('../../backend/node_modules/express');
const {chromium}=require('playwright');
const {app}=require('../../backend/dist/app');
const {prisma,connectDB}=require('../../backend/dist/config/database');
const {connectRedis,getRedis}=require('../../backend/dist/config/redis');
const origin='http://127.0.0.1:3000';
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw new Error('Use a disposable *_test database');
const roles=[
 ['admin','Admin@123','Administrator',['Administration','Fees','Directory']],
 ['faculty','Faculty@123','Faculty',['Directory','Discussions']],
 ['hod','HOD@123','Head of department',['Leave','Directory']],
 ['student','Student@123','Student',['Leave','Fees','Discussions']],
 ['parent','Parent@123','Parent',['Leave','Fees']]
];
async function run(){
 await connectDB(); await connectRedis();
 const staticApp=express(),build=path.join(__dirname,'../dist');
 staticApp.use(express.static(build));staticApp.get('*',(_,res)=>res.sendFile(path.join(build,'index.html')));
 const server=http.createServer((req,res)=>req.url.startsWith('/api/')?app(req,res):staticApp(req,res));
 await new Promise((resolve,reject)=>server.once('error',reject).listen(3000,'127.0.0.1',resolve));
 let browser;
 try {
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const pageErrors=[];
  if(process.env.SCREENSHOT_DIR)fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});
  for(const [width,height] of [[1440,900],[390,844]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:width<500,hasTouch:width<500,deviceScaleFactor:1});
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>pageErrors.push(e.message));
   const button=name=>page.getByRole('button',{name,exact:true});
   const fits=async label=>{
    const metrics=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(metrics.scroll<=metrics.width+1,label+' overflows page: '+JSON.stringify(metrics));
   };
   for(const [email,password,role,extra] of roles){
    await page.goto(origin);
    await page.getByRole('heading',{name:'Welcome back',exact:true}).waitFor();
    await fits(role+' login '+width);
    await page.getByLabel('Email',{exact:true}).fill(email+'@edupulse.com');
    const passwordInput=page.getByLabel('Password',{exact:true});await passwordInput.fill(password);
    await button('Show password').click();assert.equal(await passwordInput.getAttribute('type'),'text');
    await button('Hide password').click();assert.equal(await passwordInput.getAttribute('type'),'password');
    await button('Sign in').click();
    await page.getByText(role+' workspace',{exact:true}).waitFor();
    await page.getByText('Scoped students',{exact:true}).waitFor();
    assert.equal(await page.getByRole('note').filter({hasText:'INTERACTIVE PREVIEW'}).count(),0);
    await fits(role+' dashboard '+width);
    if(email==='admin'&&process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'admin-'+width+'.png'),fullPage:true});
    await button('Toggle theme').click();assert.equal(await button('Toggle theme').getAttribute('aria-pressed'),'true');
    await fits(role+' dark dashboard '+width);
    await button('Toggle theme').click();
    const nav=page.locator('#erp-nav');
    for(const tab of ['Attendance','Academics',...extra,'ERP Workspace','Account']){
      if(width<900)await button('Open navigation').click();
      const link=nav.getByRole('button',{name:tab,exact:true});
      await link.click();
      await page.getByRole('heading',{level:1,name:tab,exact:true}).waitFor();
      if(width<900)assert.equal(await button('Open navigation').getAttribute('aria-expanded'),'false');
      const current=nav.locator('button[aria-current="page"]');assert.equal((await current.innerText()).trim(),tab);
      await page.getByRole('main').waitFor();
      await fits(role+' '+tab+' '+width);
      if(email==='student'&&width===1440&&tab==='Discussions'){
        // User-generated discussion text must render literally, not as executable markup.
        const title='Browser safety probe '+randomUUID().slice(0,8);
        const payload='<img src=x onerror="window.__eduSecurityProbe=1">';
        const form=page.locator('section').filter({has:page.getByRole('heading',{name:'Start a discussion',exact:true})});
        await form.getByLabel('Subject',{exact:true}).selectOption({label:'DEMO-CSE301 · Data Structures'});
        await form.getByLabel('Title',{exact:true}).fill(title);
        await form.getByLabel('Message',{exact:true}).fill(payload);
        await form.getByRole('button',{name:'Post discussion',exact:true}).click();
        const posted=page.locator('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
        await posted.getByText(payload,{exact:true}).waitFor();
        assert.equal(await posted.locator('img').count(),0);
        assert.equal(await page.evaluate(()=>window.__eduSecurityProbe),undefined);
      }
    }
    await button('Sign out').click();await button('Sign in').waitFor();
   }
   await context.close();
  }
  assert.deepEqual(pageErrors,[]);
  console.log('Responsive shell passed: five roles at desktop and mobile widths, navigation, password visibility, dark mode, safe literal discussion text, no page overflow or page errors.');
 }finally{
  if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));await getRedis().quit();await prisma.$disconnect();
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
