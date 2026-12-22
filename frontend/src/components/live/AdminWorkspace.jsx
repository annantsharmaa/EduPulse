import React,{useEffect,useState} from 'react';
import {api} from '../../services/api';
import {Action,Field,Select,Section,RemoteSelect,PagedTable} from './controls';
const person=u=>u?u.firstName+' '+u.lastName:'—';
const studentLabel=s=>s.rollNumber+' · '+person(s.user);
const titles={departments:'Department',courses:'Course',semesters:'Semester',subjects:'Subject',timetable:'Timetable'};
export default function AdminWorkspace({revision,onUpdate}){
 const [catalog,setCatalog]=useState(null),[error,setError]=useState(''),[tab,setTab]=useState('Accounts');
 const [role,setRole]=useState('FACULTY'),[firstName,setFirst]=useState(''),[lastName,setLast]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[department,setDepartment]=useState(''),[designation,setDesignation]=useState(''),[student,setStudent]=useState(''),[relation,setRelation]=useState('Guardian');
 const [kind,setKind]=useState('departments'),[form,setForm]=useState({}),[semesterDept,setSemesterDept]=useState(''),[enrollStudent,setEnrollStudent]=useState(''),[enrollSubject,setEnrollSubject]=useState(''),[enrollActive,setEnrollActive]=useState('true'),[resetUser,setResetUser]=useState(''),[resetPassword,setResetPassword]=useState('');
 const [working,setWorking]=useState('');
 useEffect(()=>{const c=new AbortController();api.get('/admin/catalog',{signal:c.signal}).then(r=>{setCatalog(r.data.data);setError('');}).catch(e=>{if(!c.signal.aborted)setError(e.response?.data?.message||'Unable to load academic setup.');});return()=>c.abort();},[revision]);
 const update=(k,v)=>setForm(f=>({...f,[k]:v}));
 const field=(label,k,type='text',props={})=><Field label={label} type={type} value={form[k]??''} onChange={v=>update(k,v)} {...props}/>;
 const selection=(label,k,options)=><Select label={label} value={form[k]??''} onChange={v=>update(k,v)} options={options}/>;
 async function createCatalog(){
  let payload={...form};
  if(kind==='courses')payload={...payload,duration:Number(payload.duration),totalCredits:Number(payload.totalCredits)};
  if(kind==='semesters')payload={...payload,semesterNo:Number(payload.semesterNo),startDate:new Date(payload.startDate+'T00:00:00Z').toISOString(),endDate:new Date(payload.endDate+'T00:00:00Z').toISOString()};
  if(kind==='subjects')payload={...payload,credits:Number(payload.credits)};
  await api.post('/admin/'+kind,payload);setForm({});onUpdate();return titles[kind]+' created.';
 }
 async function toggleUser(r){
  if(!window.confirm((r.isActive?'Disable':'Enable')+' '+r.email+'? Disabling revokes existing sessions.'))return;
  setWorking(r.id);setError('');
  try{await api.patch('/admin/users/'+r.id+'/status',{isActive:!r.isActive});onUpdate();}catch(e){setError(e.response?.data?.message||'Unable to update account.');}finally{setWorking('');}
 }
 return <div className="space-y-5"><div className="flex flex-wrap gap-2">{['Accounts','Academic setup','Enrollments','Audit trail'].map(t=><button type="button" key={t} onClick={()=>setTab(t)} className={tab===t?'edu-primary':'edu-secondary'}>{t}</button>)}</div>
 {error&&<div role="alert" className="bg-rose-100 text-rose-800 p-3 rounded-xl">{error}</div>}
 {tab==='Accounts'&&<><Section title="Provision staff or parent accounts" description="New accounts must change the temporary password. Student accounts are created from Directory.">
  <Action button="Create account" onSubmit={async()=>{await api.post('/admin/users',{role,email,firstName,lastName,password,...(role==='PARENT'?{studentId:student,relation}:{departmentId:department,designation})});setEmail('');setPassword('');setFirst('');setLast('');onUpdate();return 'Account created.';}}>
   <Select label="Role" value={role} onChange={v=>{setRole(v);setDepartment('');setStudent('');}} options={['FACULTY','HOD','PARENT'].map(v=>[v,v])}/>
   <div className="grid sm:grid-cols-2 gap-3"><Field label="First name" value={firstName} onChange={setFirst}/><Field label="Last name" value={lastName} onChange={setLast}/><Field label="Email" type="email" value={email} onChange={setEmail}/><Field label="Temporary password" type="password" minLength={12} value={password} onChange={setPassword} autoComplete="new-password"/></div>
   {role==='PARENT'?<><RemoteSelect label="Student" value={student} onChange={setStudent} path="/students" format={studentLabel}/><Field label="Relation" value={relation} onChange={setRelation}/></>:<><RemoteSelect label="Department" value={department} onChange={setDepartment} path="/admin/catalog/options/departments" format={d=>d.code+' · '+d.name}/><Field label="Designation" value={designation} onChange={setDesignation}/></>}
  </Action>
 </Section><Section title="User directory" description="Search accounts; disable an account to revoke active sessions."><PagedTable path="/admin/users" revision={revision} searchable columns={[[ 'Name',person],['Email',r=>r.email],['Role',r=>r.role],['Status',r=>r.isActive?'Active':'Disabled'],['Actions',r=>r.role==='ADMIN'?'Protected administrator':<div className="flex gap-2"><button type="button" className="edu-secondary" disabled={working===r.id} onClick={()=>toggleUser(r)}>{r.isActive?'Disable':'Enable'}</button><button type="button" className="edu-secondary" onClick={()=>setResetUser(r.id)}>Reset password</button></div>]]}/></Section>
 {resetUser&&<Section title="Set temporary password" description="Resets the selected account and revokes all existing sessions."><Action button="Reset password" onSubmit={async()=>{await api.post('/admin/users/'+resetUser+'/reset-password',{password:resetPassword});setResetUser('');setResetPassword('');onUpdate();return 'Password reset.';}}><Field label="New temporary password" type="password" minLength={12} value={resetPassword} onChange={setResetPassword} autoComplete="new-password"/><button type="button" className="edu-secondary" onClick={()=>{setResetUser('');setResetPassword('');}}>Cancel</button></Action></Section>}</>}
 {tab==='Academic setup'&&<><Section title="Academic catalogue" description="Create and connect departments, courses, semesters, assigned subjects and timetable entries.">
  <Select label="Record type" options={Object.entries(titles)} value={kind} onChange={v=>{setKind(v);setForm({});}}/>
  <div className="mt-4"><Action button={'Create '+titles[kind].toLowerCase()} onSubmit={createCatalog}>
   {kind==='departments'&&<>{field('Name','name')}{field('Code','code')}</>}
   {kind==='courses'&&<>{field('Name','name')}{field('Code','code')}{<RemoteSelect label="Department" value={form.departmentId||''} onChange={v=>update('departmentId',v)} path="/admin/catalog/options/departments" format={d=>d.code+' · '+d.name}/>}{field('Duration (years)','duration','number',{min:1,max:10})}{field('Total credits','totalCredits','number',{min:1,max:500})}</>}
   {kind==='semesters'&&<>{<RemoteSelect label="Course" value={form.courseId||''} onChange={v=>update('courseId',v)} path="/admin/catalog/options/courses" format={d=>d.code+' · '+d.name}/>}{field('Semester number','semesterNo','number',{min:1,max:20})}{field('Start date','startDate','date')}{field('End date','endDate','date')}</>}
   {kind==='subjects'&&<>{field('Name','name')}{field('Code','code')}{<RemoteSelect label="Semester" value={form.semesterId||''} onChange={(v,_label,row)=>{setForm(f=>({...f,semesterId:v,facultyId:''}));setSemesterDept(row?.course.departmentId||'');}} path="/admin/catalog/options/semesters" format={x=>x.course.code+' · semester '+x.semesterNo}/>}<RemoteSelect key={semesterDept} label="Assigned faculty" value={form.facultyId||''} onChange={v=>update('facultyId',v)} path="/admin/catalog/options/faculty" params={{departmentId:semesterDept}} disabled={!semesterDept} format={f=>person(f.user)}/>{field('Credits','credits','number',{min:1,max:30})}</>}
   {kind==='timetable'&&<>{<RemoteSelect label="Subject" value={form.subjectId||''} onChange={v=>update('subjectId',v)} path="/catalog/subjects" format={x=>x.code+' · '+x.name}/>}{selection('Day','dayOfWeek',['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'].map(v=>[v,v]))}{field('Start time','startTime','time')}{field('End time','endTime','time')}{field('Room','room')}</>}
  </Action></div>
 </Section><Section title="Catalogue preview" description="Counts shown in this preview are bounded; use the searchable selectors to browse any record."><div className="grid sm:grid-cols-3 gap-3">{['departments','courses','semesters','subjects','faculty'].map(k=><div className="bg-slate-100 dark:bg-slate-800 rounded-xl p-4" key={k}><p className="capitalize text-xs">{k}</p><p className="text-2xl font-bold">{catalog?.[k].length||0}</p></div>)}</div></Section></>}
 {tab==='Enrollments'&&<Section title="Assign or deactivate a subject enrollment" description="Explicit enrollment is required for attendance, current assignments and timetable access. Existing academic history is retained."><Action button="Save enrollment" onSubmit={async()=>{await api.post('/admin/enrollments',{studentId:enrollStudent,subjectId:enrollSubject,isActive:enrollActive==='true'});onUpdate();return 'Enrollment saved.';}}><RemoteSelect label="Student" value={enrollStudent} onChange={setEnrollStudent} path="/students" format={studentLabel}/><RemoteSelect label="Subject" value={enrollSubject} onChange={setEnrollSubject} path="/catalog/subjects" format={s=>s.code+' · '+s.name}/><Select label="Enrollment status" value={enrollActive} onChange={setEnrollActive} options={[[ 'true','Active'],['false','Inactive']]}/></Action></Section>}
 {tab==='Audit trail'&&<Section title="Security and administration audit trail" description="Server-side records of account and academic management changes. Passwords and tokens are never logged."><PagedTable path="/admin/audit" revision={revision} columns={[[ 'Time',r=>new Date(r.createdAt).toLocaleString()],['Actor',r=>person(r.user)],['Action',r=>r.action],['Entity',r=>r.entity],['Record',r=>r.entityId||'—']]}/></Section>}
 </div>;
}
