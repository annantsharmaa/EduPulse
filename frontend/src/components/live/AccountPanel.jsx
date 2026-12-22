import React,{useState} from 'react';
import {useAuth} from '../../context/AuthContext';
import {Action,Field,Section} from './controls';
import MfaPanel from './MfaPanel';
export default function AccountPanel({required=false,mfaRequired=false}){
 const {user,logout,logoutAll,updatePassword}=useAuth();
 const [current,setCurrent]=useState(''),[replacement,setReplacement]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState('');
 if(mfaRequired&&!required)return <div className="max-w-2xl mx-auto space-y-4"><MfaPanel required/><button className="edu-secondary" onClick={()=>logout().catch(()=>setError('Unable to sign out. Retry.'))}>Sign out</button>{error&&<p role="alert">{error}</p>}</div>;
 return <div className="max-w-2xl mx-auto space-y-4"><Section title={required?'Set your own password':'Account security'} description={required?'Your temporary password must be changed before you can access institutional records.':'Changing your password immediately revokes every active session.'}>
  <p className="text-sm mb-4">{user.email} · {user.role}</p>
  <Action button="Change password" onSubmit={async()=>{if(replacement!==confirm)throw new Error('New passwords do not match');await updatePassword(current,replacement);return 'Password changed. Sign in again.';}}>
    <Field label="Current password" type="password" autoComplete="current-password" value={current} onChange={setCurrent}/>
    <Field label="New password" type="password" minLength={12} maxLength={72} autoComplete="new-password" value={replacement} onChange={setReplacement}/>
    <Field label="Confirm new password" type="password" minLength={12} maxLength={72} autoComplete="new-password" value={confirm} onChange={setConfirm}/>
  </Action>
 </Section>{!required&&<MfaPanel/>}{!required&&<Section title="Active sessions" description="Revoke access on all browsers and devices, including this one."><button className="edu-secondary" onClick={()=>{if(window.confirm('Sign out on all devices?'))logoutAll().catch(()=>setError('Unable to revoke sessions. Retry.'));}}>Sign out on all devices</button></Section>}{required&&<button className="edu-secondary" onClick={()=>logout().catch(()=>setError('Unable to sign out. Retry.'))}>Sign out</button>}{error&&<p role="alert">{error}</p>}</div>;
}
