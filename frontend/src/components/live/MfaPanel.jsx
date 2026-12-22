import React,{useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {api,mutateSession,completeSecurityChange} from '../../services/api';
import {useAuth} from '../../context/AuthContext';
import {Action,Field,Section} from './controls';

export default function MfaPanel({required=false}){
 const {user}=useAuth();
 const [password,setPassword]=useState(''),[code,setCode]=useState(''),[setup,setSetup]=useState(null),[recovery,setRecovery]=useState([]);
 if(recovery.length)return <Section title="Save your recovery codes" description="These one-time codes are displayed only now. Store them in a password manager or another safe offline place. Your old sessions have been revoked.">
  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono break-all">{recovery.map(c=><li key={c} className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2">{c}</li>)}</ul>
  <button className="edu-secondary mt-4" onClick={()=>{const url=URL.createObjectURL(new Blob([recovery.join('\n')],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='edupulse-recovery-codes.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Download codes</button>
  <button className="edu-primary mt-4 ml-3" onClick={()=>{setRecovery([]);completeSecurityChange();}}>I saved my codes · Sign in again</button>
 </Section>;
 if(!user.mfaEnabled)return <Section title={required?'Authenticator required':'Two-factor authentication'} description="Use a TOTP authenticator app. The secret is encrypted on the server and never shared with a third party.">
  {!setup?<Action button="Set up authenticator" onSubmit={async()=>{const r=await api.post('/auth/mfa/setup',{password});setPassword('');setSetup(r.data.data);return 'Scan the QR code before it expires.';}}><Field label="Current password for authenticator setup" type="password" value={password} onChange={setPassword} autoComplete="current-password"/></Action>:<>
  <div className="bg-white p-3 inline-block rounded-xl"><QRCodeSVG value={setup.uri} size={180}/></div>
  <p className="text-xs text-slate-500 mt-2">Or enter this setup secret manually into your authenticator (SHA-1, six digits, 30 seconds).</p>
  <code className="block break-all select-all font-mono mt-2">{setup.secret}</code>
  <Action button="Verify and enable" onSubmit={async()=>{const r=await mutateSession('/auth/mfa/enable',{code});setSetup(null);setCode('');setRecovery(r.data.recoveryCodes);return 'Authenticator enabled.';}}>
    <Field label="Authenticator code" value={code} onChange={setCode} maxLength={6} minLength={6} autoComplete="one-time-code" inputMode="numeric"/>
    <button type="button" className="edu-secondary" onClick={()=>{setSetup(null);setCode('');}}>Cancel setup</button>
  </Action></>}
 </Section>;
 return <Section title="Two-factor authentication" description="Authenticator is enabled. Regenerating recovery codes revokes old codes and all sessions.">
  <Action button="Regenerate recovery codes" onSubmit={async()=>{const r=await mutateSession('/auth/mfa/recovery-codes',{password,code});setCode('');setPassword('');setRecovery(r.data.recoveryCodes);return 'Recovery codes rotated.';}}>
    <Field label="Current password for security settings" type="password" value={password} onChange={setPassword} autoComplete="current-password"/>
    <Field label="Authenticator or recovery code" value={code} onChange={setCode} autoComplete="one-time-code" maxLength={35}/>
  </Action>
  <div className="mt-4"><Action button="Disable authenticator" onSubmit={async()=>{if(!window.confirm('Disable two-factor authentication? Your sessions will be revoked.'))return 'Cancelled.';await mutateSession('/auth/mfa/disable',{password,code});completeSecurityChange();return 'Authenticator disabled.';}}>
    {/* Use the verification values above without storing them anywhere else. */}
    <p className="text-xs text-slate-500">This action is unavailable for roles that require MFA. Enter your current password and code above first.</p>
  </Action></div>
 </Section>;
}
