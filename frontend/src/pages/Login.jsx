import React,{useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {Brand} from '../components/live/WorkspaceShell';

const demoAccounts=[['Admin','admin@edupulse.com','Admin@123'],['Faculty','faculty@edupulse.com','Faculty@123'],['Student','student@edupulse.com','Student@123'],['HOD','hod@edupulse.com','HOD@123'],['Parent','parent@edupulse.com','Parent@123']];

export default function Login(){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false),[challenge,setChallenge]=useState(''),[mfaCode,setMfaCode]=useState(''),[showPassword,setShowPassword]=useState(false);
  const preview=import.meta.env.VITE_PREVIEW_MODE==='true';
  const {login,verifyMfa}=useAuth(),navigate=useNavigate();
  async function submit(e,account){
    e.preventDefault();setLoading(true);setError('');
    try{const profile=await login(account?.[1]||email,account?.[2]||password);setPassword('');if(profile.requiresMfa){setChallenge(profile.challenge);return;}navigate('/dashboard',{replace:true});}
    catch(err){setError(err.response?.data?.message||'Unable to reach EduPulse. Please try again.');}
    finally{setLoading(false);}
  }
  async function verify(e){e.preventDefault();setLoading(true);setError('');try{await verifyMfa(challenge,mfaCode.trim());navigate('/dashboard',{replace:true});}catch(err){setError(err.response?.data?.message||'Unable to verify. Please retry.');}finally{setLoading(false);}}
  return <main className="erp-login">
    <div className="erp-login-card">
      <section className="erp-login-hero">
        <Brand light/>
        <div className="erp-login-intro"><p className="erp-welcome-kicker">CONNECTED CAMPUS MANAGEMENT</p><h1>One campus.<br/>One connected workspace.</h1><p>Academic records, learning, campus operations and communication, built around the people who use them.</p></div>
        <div className="erp-login-features">
          {['Role-specific campus workspaces','Organized academic and attendance records','Campus services and communication'].map(x=><p key={x}><span aria-hidden="true">✓</span>{x}</p>)}
        </div>
      </section>
      <section className="erp-login-form">
        <h2>Welcome back</h2><p>{preview?'Choose a fictional role to explore EduPulse.':'Sign in to your institution workspace.'}</p>
        {preview&&<div className="erp-demo-notice" role="note">Interactive preview · Fictional data stays in this browser. There is no live server or security guarantee. Use a demo role; never enter real credentials.</div>}
        {error&&<div role="alert" className="mt-5 p-3 rounded-xl bg-rose-100 text-rose-800">{error}</div>}
        {challenge?<form onSubmit={verify} className="space-y-5 mt-7"><p className="text-sm text-slate-600 dark:text-slate-300">Enter a six-digit authenticator code or one of your backup recovery codes.</p><label className="block text-sm font-semibold">Verification code<input required aria-label="Verification code" autoComplete="one-time-code" value={mfaCode} onChange={e=>setMfaCode(e.target.value)} className="edu-input mt-2" maxLength={35}/></label><button disabled={loading} className="edu-primary w-full">{loading?'Verifying…':'Verify and sign in'}</button><button type="button" className="edu-secondary" onClick={()=>{setChallenge('');setMfaCode('');setError('');}}>Back to password</button></form>:!preview&&<form onSubmit={submit} className="space-y-5 mt-7">
          <label className="block text-sm font-semibold">Email<input required type="email" autoComplete="username" aria-label="Email" value={email} onChange={e=>setEmail(e.target.value)} className="edu-input mt-2" placeholder="you@university.edu"/></label>
          <div><label htmlFor="login-password" className="block text-sm font-semibold">Password</label><div className="erp-password-row"><input id="login-password" required type={showPassword?'text':'password'} autoComplete="current-password" aria-label="Password" value={password} onChange={e=>setPassword(e.target.value)} className="edu-input" placeholder="Enter password"/><button type="button" className="erp-password-toggle" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Hide':'Show'}</button></div></div>
          <button disabled={loading} className="edu-primary w-full">{loading?'Signing in…':'Sign in'}</button>
        </form>}
        {!challenge&&(preview||import.meta.env.VITE_DEMO_MODE==='true')&&<div className="mt-6 border-t border-slate-200 dark:border-slate-700 pt-5"><p className="text-xs text-slate-500 mb-3">{preview?'Choose a demo role to explore':'Local demo only · fictional seeded accounts'}</p><div className="erp-login-demo">{demoAccounts.map(a=><button disabled={loading} key={a[0]} onClick={e=>submit(e,a)} className="edu-secondary text-xs">{a[0]}</button>)}</div></div>}
      </section>
    </div>
  </main>;
}
