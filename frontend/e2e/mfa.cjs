const assert=require('node:assert/strict');
const path=require('node:path'),http=require('node:http');
const express=require('../../backend/node_modules/express'),bcrypt=require('../../backend/node_modules/bcryptjs'),OTPAuth=require('../../backend/node_modules/otpauth');
const {chromium}=require('playwright'),{app}=require('../../backend/dist/app'),{prisma,connectDB}=require('../../backend/dist/config/database'),{connectRedis,getRedis}=require('../../backend/dist/config/redis');
const origin='http://127.0.0.1:3000';
if(process.env.NODE_ENV!=='test'||!new URL(process.env.DATABASE_URL).pathname.endsWith('_test'))throw Error('Disposable *_test DB required');
async function run(){
 await connectDB();await connectRedis();
 const email='mfa-browser-'+Date.now()+'@edupulse.invalid',password='Synthetic-MFA-2027!';
 await prisma.user.create({data:{email,passwordHash:await bcrypt.hash(password,12),firstName:'Authenticator',lastName:'Fixture',role:'STUDENT'}});
 const site=express(),build=path.join(__dirname,'../dist');site.use(express.static(build));site.get('*',(_,res)=>res.sendFile(path.join(build,'index.html')));
 const server=http.createServer((req,res)=>req.url.startsWith('/api/')?app(req,res):site(req,res));await new Promise(r=>server.listen(3000,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const page=await browser.newPage();page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const btn=name=>page.getByRole('button',{name,exact:true});
  const login=async()=>{await page.goto(origin);await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await btn('Sign in').click();};
  await login();await page.getByText('Student workspace',{exact:true}).waitFor();await btn('Account').click();
  await page.getByLabel('Current password for authenticator setup',{exact:true}).fill(password);await btn('Set up authenticator').click();
  const secret=await page.locator('code').textContent();assert.match(secret,/^[A-Z2-7]+$/);
  const totp=new OTPAuth.TOTP({secret:OTPAuth.Secret.fromBase32(secret),algorithm:'SHA1',digits:6,period:30});
  await page.getByLabel('Authenticator code',{exact:true}).fill(totp.generate());await btn('Verify and enable').click();
  await page.getByRole('heading',{name:'Save your recovery codes',exact:true}).waitFor();
  const codes=await page.locator('li.font-mono, ul.font-mono li').allTextContents();assert.equal(codes.length,8);
  await btn('I saved my codes · Sign in again').click();await btn('Sign in').waitFor();
  await login();await page.getByLabel('Verification code',{exact:true}).fill(codes[0]);await btn('Verify and sign in').click();
  await page.getByText('Student workspace',{exact:true}).waitFor();await btn('Sign out').click();await btn('Sign in').waitFor();
  await login();await page.getByLabel('Verification code',{exact:true}).fill(codes[0]);await btn('Verify and sign in').click();
  await page.getByRole('alert').filter({hasText:'Invalid or already used recovery code'}).waitFor();
  await page.getByLabel('Verification code',{exact:true}).fill(codes[1]);await btn('Verify and sign in').click();await page.getByText('Student workspace',{exact:true}).waitFor();
  await btn('Sign out').click();assert.deepEqual(errors,[]);console.log('MFA browser regression passed: setup, recovery-code sign in, reuse denial, logout.');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));await getRedis().quit();await prisma.$disconnect();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
