import React,{useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';

const demoAccounts=[['Admin','admin@edupulse.com','Admin@123'],['Faculty','faculty@edupulse.com','Faculty@123'],['Student','student@edupulse.com','Student@123'],['HOD','hod@edupulse.com','HOD@123'],['Parent','parent@edupulse.com','Parent@123']];

export default function Login(){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false),[challenge,setChallenge]=useState(''),[mfaCode,setMfaCode]=useState('');
  const {login,verifyMfa}=useAuth(),navigate=useNavigate();
  async function submit(e,account){
    e.preventDefault();setLoading(true);setError('');
    try{const profile=await login(account?.[1]||email,account?.[2]||password);setPassword('');if(profile.requiresMfa){setChallenge(profile.challenge);return;}navigate('/dashboard',{replace:true});}
    catch(err){setError(err.response?.data?.message||'Unable to reach EduPulse. Please try again.');}
    finally{setLoading(false);}
  }
  async function verify(e){e.preventDefault();setLoading(true);setError('');try{await verifyMfa(challenge,mfaCode.trim());navigate('/dashboard',{replace:true});}catch(err){setError(err.response?.data?.message||'Unable to verify. Please retry.');}finally{setLoading(false);}}
  return <main className="min-h-screen flex items-center justify-center px-5 py-10 bg-slate-100 dark:bg-slate-950">
    <div className="w-full max-w-5xl grid md:grid-cols-2 rounded-3xl overflow-hidden shadow-xl bg-white dark:bg-slate-900">
      <section className="relative overflow-hidden bg-slate-900 p-10 md:p-14 text-white flex flex-col justify-between min-h-[350px]">
        <div className="absolute -top-40 -right-32 rounded-full w-96 h-96 bg-blue-500/20 blur-2xl"/>
        <div className="relative"><span className="inline-flex px-3 py-1 rounded-full bg-blue-500/20 text-blue-200 text-xs font-semibold tracking-widest uppercase">Student information system</span>
          <h1 className="text-5xl font-extrabold mt-6 tracking-tight">Edu<span className="text-cyan-300">Pulse</span></h1>
          <p className="text-slate-300 text-lg mt-4">A connected view of learning, attendance and academic progress.</p>
        </div>
        <div className="relative space-y-3 text-sm text-slate-300 mt-10">
          {['Five role-based workspaces','Server-side access controls','Attendance, marks and leave records'].map(x=><p key={x} className="flex items-center gap-3"><span className="rounded-full bg-cyan-400/20 text-cyan-300 w-7 h-7 grid place-items-center">✓</span>{x}</p>)}
        </div>
      </section>
      <section className="p-8 md:p-12 flex flex-col justify-center">
        <h2 className="text-3xl font-bold tracking-tight">Welcome back</h2><p className="text-slate-500 dark:text-slate-400 mt-2">Sign in to your institution workspace.</p>
        {error&&<div role="alert" className="mt-5 p-3 rounded-xl bg-rose-100 text-rose-800">{error}</div>}
        {challenge?<form onSubmit={verify} className="space-y-5 mt-7"><p className="text-sm text-slate-600 dark:text-slate-300">Enter a six-digit authenticator code or one of your backup recovery codes.</p><label className="block text-sm font-semibold">Verification code<input required aria-label="Verification code" autoComplete="one-time-code" value={mfaCode} onChange={e=>setMfaCode(e.target.value)} className="edu-input mt-2" maxLength={35}/></label><button disabled={loading} className="edu-primary w-full">{loading?'Verifying…':'Verify and sign in'}</button><button type="button" className="edu-secondary" onClick={()=>{setChallenge('');setMfaCode('');setError('');}}>Back to password</button></form>:<form onSubmit={submit} className="space-y-5 mt-7">
          <label className="block text-sm font-semibold">Email<input required type="email" autoComplete="username" aria-label="Email" value={email} onChange={e=>setEmail(e.target.value)} className="edu-input mt-2" placeholder="you@university.edu"/></label>
          <label className="block text-sm font-semibold">Password<input required type="password" autoComplete="current-password" aria-label="Password" value={password} onChange={e=>setPassword(e.target.value)} className="edu-input mt-2" placeholder="Enter password"/></label>
          <button disabled={loading} className="edu-primary w-full">{loading?'Signing in…':'Sign in'}</button>
        </form>}
        {!challenge&&import.meta.env.VITE_DEMO_MODE==='true'&&<div className="mt-6 border-t border-slate-200 dark:border-slate-700 pt-5"><p className="text-xs text-slate-500 mb-3">Local demo only · fictional seeded accounts</p><div className="flex flex-wrap gap-2">{demoAccounts.map(a=><button disabled={loading} key={a[0]} onClick={e=>submit(e,a)} className="edu-secondary text-xs">{a[0]}</button>)}</div></div>}
      </section>
    </div>
  </main>;
}
