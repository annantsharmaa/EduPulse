import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {useAuth} from '../context/AuthContext';
import {useTheme} from '../context/ThemeContext';
import {api} from '../services/api';

const fmtDate=d=>d?new Date(d).toLocaleDateString('en-IN',{timeZone:'UTC'}):'—';
const name=s=>s?.user?`${s.user.firstName} ${s.user.lastName}`:'—';
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
const today=()=>new Date().toISOString().slice(0,10);
const roleLabel={ADMIN:'Administrator',HOD:'Head of department',FACULTY:'Faculty',STUDENT:'Student',PARENT:'Parent'};
function Table({columns,rows,empty='No records available.'}){
  if(!rows.length)return <p className="text-sm text-slate-500 p-6 text-center">{empty}</p>;
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase tracking-wide text-slate-500 bg-slate-50 dark:bg-slate-800"><tr>{columns.map(([label])=><th key={label} scope="col" className="p-3 whitespace-nowrap">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row,i)=><tr key={row.id||i}>{columns.map(([label,value])=><td key={label} className="p-3 align-top">{value(row)}</td>)}</tr>)}</tbody></table></div>;
}
function Section({title,description,children}){return <section className="edu-card"><h2 className="text-xl font-bold tracking-tight">{title}</h2>{description&&<p className="text-sm text-slate-500 mt-1 mb-4">{description}</p>}<div className="mt-4">{children}</div></section>;}
function Select({label,value,onChange,options,required=true}){return <label className="edu-label block">{label}<select aria-label={label} required={required} className="edu-input mt-2" value={value} onChange={e=>onChange(e.target.value)}><option value="">Select {label.toLowerCase()}</option>{options.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>;}
function Field({label,value,onChange,type='text',...props}){return <label className="edu-label block">{label}<input aria-label={label} className="edu-input mt-2" required type={type} value={value} onChange={e=>onChange(e.target.value)} {...props}/></label>;}
function Action({children,onSubmit,button='Save'}){
  const [busy,setBusy]=useState(false),[status,setStatus]=useState(null);
  async function submit(e){e.preventDefault();setBusy(true);setStatus(null);try{const message=await onSubmit();setStatus({ok:true,text:message||'Saved successfully.'});}catch(err){setStatus({ok:false,text:err.response?.data?.message||err.message||'Request failed.'});}finally{setBusy(false);}}
  return <form onSubmit={submit} className="space-y-4">{children}<button disabled={busy} className="edu-primary">{busy?'Working…':button}</button>{status&&<p role={status.ok?'status':'alert'} className={status.ok?'text-sm text-emerald-700 dark:text-emerald-300':'text-sm text-rose-700 dark:text-rose-300'}>{status.text}</p>}</form>;
}
function AttendanceActions({role,data,onUpdate}){
  const [subject,setSubject]=useState(''),[student,setStudent]=useState(''),[date,setDate]=useState(today()),[status,setStatus]=useState('PRESENT'),[code,setCode]=useState(''),[generated,setGenerated]=useState(null),[remaining,setRemaining]=useState(0);
  useEffect(()=>{
    if(!generated)return;
    const tick=()=>setRemaining(Math.max(0,Math.ceil((generated.until-Date.now())/1000)));
    tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
  },[generated]);
  const subjectOptions=data.subjects.map(s=>[s.id,`${s.code} · ${s.name}`]);
  const chosen=data.subjects.find(s=>s.id===subject);
  const studentOptions=data.students.filter(s=>s.semester===chosen?.semester.semesterNo&&s.department.id===chosen?.departmentId).map(s=>[s.id,`${s.rollNumber} · ${name(s)}`]);
  if(role==='STUDENT')return <Section title="Check in to class" description="Enter the short-lived attendance code issued by your assigned lecturer.">
    <Action button="Check in" onSubmit={async()=>{const r=await api.post('/attendance/check-in',{code:code.trim()});setCode('');onUpdate();return `Attendance recorded as ${r.data.data.status}.`;}}>
      <Field label="Attendance code" value={code} onChange={setCode} maxLength={32} autoComplete="off"/>
    </Action>
  </Section>;
  if(role!=='FACULTY')return null;
  return <div className="grid gap-5 lg:grid-cols-2">
    <Section title="Record attendance" description="Only learners in your assigned subject and semester are accepted.">
      <Action button="Save attendance" onSubmit={async()=>{await api.post('/attendance',{subjectId:subject,studentId:student,date,status});onUpdate();return 'Attendance saved.';}}>
        <Select label="Subject" options={subjectOptions} value={subject} onChange={v=>{setSubject(v);setStudent('');}}/>
        <Select label="Student" options={studentOptions} value={student} onChange={setStudent}/>
        <Field label="Date" type="date" value={date} onChange={setDate} max={today()}/>
        <Select label="Status" options={['PRESENT','ABSENT','LATE'].map(s=>[s,s])} value={status} onChange={setStatus}/>
      </Action>
    </Section>
    <Section title="Class attendance code" description="Create a QR/code for your subject. Expires in 120 seconds; students can enter the code manually.">
      <Action button="Generate QR code" onSubmit={async()=>{const {data:r}=await api.post('/attendance/code',{subjectId:subject});setGenerated({...r.data,until:Date.now()+r.data.expiresIn*1000});return 'Code generated.';}}>
        <Select label="Subject" options={subjectOptions} value={subject} onChange={v=>{setSubject(v);setStudent('');}}/>
      </Action>
      {generated&&remaining>0&&<div className="mt-4 space-y-3"><div className="bg-white p-3 inline-block rounded-xl"><QRCodeSVG value={generated.code} size={168}/></div><p className="break-all font-mono select-all">{generated.code}</p><p className="text-xs text-slate-500">Expires in {remaining}s</p></div>}
      {generated&&remaining===0&&<p className="mt-3 text-sm text-slate-500">Code expired; generate a new one.</p>}
    </Section>
  </div>;
}
function LeaveActions({role,onUpdate}){
  const [type,setType]=useState('CASUAL'),[start,setStart]=useState(today()),[end,setEnd]=useState(today()),[reason,setReason]=useState('');
  if(role!=='STUDENT')return null;
  return <Section title="Request leave" description="Your application is stored for review by authorized staff."><Action button="Submit leave request" onSubmit={async()=>{await api.post('/leaves',{leaveType:type,startDate:start,endDate:end,reason});setReason('');onUpdate();return 'Request submitted for review.';}}>
    <Select label="Leave type" value={type} onChange={setType} options={['CASUAL','MEDICAL','DUTY','EMERGENCY'].map(v=>[v,v])}/>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Start date" type="date" value={start} onChange={setStart}/><Field label="End date" type="date" value={end} onChange={setEnd} min={start}/></div>
    <label className="edu-label block">Reason<textarea required minLength={5} maxLength={500} className="edu-input mt-2" rows={3} value={reason} onChange={e=>setReason(e.target.value)}/></label>
  </Action></Section>;
}
function AcademicActions({role,data,onUpdate}){
  const [subject,setSubject]=useState(''),[student,setStudent]=useState(''),[exam,setExam]=useState('MIDTERM'),[mark,setMark]=useState(''),[total,setTotal]=useState('100'),[title,setTitle]=useState(''),[assignmentMax,setAssignmentMax]=useState('20'),[description,setDescription]=useState(''),[deadline,setDeadline]=useState(''),[assignment,setAssignment]=useState(''),[content,setContent]=useState('');
  const subjects=data.subjects.map(s=>[s.id,`${s.code} · ${s.name}`]);const chosen=data.subjects.find(s=>s.id===subject);
  const students=data.students.filter(s=>s.semester===chosen?.semester.semesterNo&&s.department.id===chosen?.departmentId).map(s=>[s.id,`${s.rollNumber} · ${name(s)}`]);
  if(role==='STUDENT')return <Section title="Submit assignment" description="Text submissions are recorded once. Late submissions are flagged."><Action button="Submit assignment" onSubmit={async()=>{const {data:r}=await api.post('/academics/assignments/'+assignment+'/submit',{content});setContent('');onUpdate();return `Submission on record: ${fmtDate(r.data.submittedAt)} ${r.data.isLate?'(late)':'(on time)'}.`;}}>
    <Select label="Assignment" value={assignment} onChange={setAssignment} options={data.assignments.map(a=>[a.id,a.title])}/>
    <label className="edu-label block">Answer<textarea className="edu-input mt-2" required maxLength={8000} rows={5} value={content} onChange={e=>setContent(e.target.value)}/></label>
  </Action></Section>;
  if(role!=='FACULTY')return null;
  return <div className="grid lg:grid-cols-2 gap-5">
    <Section title="Record a mark"><Action button="Save mark" onSubmit={async()=>{await api.post('/academics/marks',{subjectId:subject,studentId:student,examType:exam,marks:Number(mark),totalMarks:Number(total)});setMark('');onUpdate();return 'Mark saved.';}}>
      <Select label="Subject" options={subjects} value={subject} onChange={v=>{setSubject(v);setStudent('');}}/><Select label="Student" options={students} value={student} onChange={setStudent}/>
      <Select label="Exam type" options={['MIDTERM','ENDSEM','PRACTICAL','LAB','ASSIGNMENT'].map(s=>[s,s])} value={exam} onChange={setExam}/>
      <div className="grid grid-cols-2 gap-3"><Field label="Marks" type="number" value={mark} onChange={setMark} min="0" step="0.01"/><Field label="Total" type="number" value={total} onChange={setTotal} min="0.01" max="1000" step="0.01"/></div>
    </Action></Section>
    <Section title="Create an assignment"><Action button="Publish assignment" onSubmit={async()=>{await api.post('/academics/assignments',{subjectId:subject,title,description,deadline:new Date(deadline).toISOString(),maxMarks:Number(assignmentMax)});setTitle('');setDescription('');onUpdate();return 'Assignment published.';}}>
      <Select label="Subject" options={subjects} value={subject} onChange={setSubject}/><Field label="Title" value={title} onChange={setTitle} maxLength={150}/>
      <label className="edu-label block">Description<textarea className="edu-input mt-2" value={description} onChange={e=>setDescription(e.target.value)} maxLength={1000} rows={3}/></label><Field label="Deadline" type="datetime-local" value={deadline} onChange={setDeadline}/><Field label="Max marks" type="number" min="1" max="1000" value={assignmentMax} onChange={setAssignmentMax}/>
    </Action></Section>
  </div>;
}
function ProvisionStudent({data,onUpdate}){
  const [form,setForm]=useState({email:'',password:'',firstName:'',lastName:'',rollNumber:'',departmentId:'',semester:'1',admissionYear:String(new Date().getFullYear()),dob:''});
  const update=(key,value)=>setForm(f=>({...f,[key]:value}));
  return <Section title="Provision a student" description="Administrator-only account creation. No public self-registration.">
    <Action button="Create student" onSubmit={async()=>{await api.post('/auth/register',{...form,semester:Number(form.semester),admissionYear:Number(form.admissionYear),role:'STUDENT'});setForm(f=>({...f,email:'',password:'',rollNumber:'',firstName:'',lastName:'',dob:''}));onUpdate();return 'Student account created.';}}>
      <div className="grid sm:grid-cols-2 gap-4">
        {['firstName','lastName','rollNumber','email','password','semester','admissionYear','dob'].map(k=><Field key={k} label={{firstName:'First name',lastName:'Last name',rollNumber:'Roll number',email:'Email',password:'Temporary password',semester:'Semester',admissionYear:'Admission year',dob:'Date of birth'}[k]} value={form[k]} onChange={v=>update(k,v)} type={{email:'email',password:'password',semester:'number',admissionYear:'number',dob:'date'}[k]||'text'} {...(k==='password'?{minLength:8,maxLength:72,autoComplete:'new-password'}:{})}/>)}
        <Select label="Department" options={data.departments.map(d=>[d.id,d.name])} value={form.departmentId} onChange={v=>update('departmentId',v)}/>
      </div>
    </Action>
  </Section>;
}
function GradeSubmission({data,onUpdate}){
  const [id,setId]=useState(''),[marks,setMarks]=useState(''),[feedback,setFeedback]=useState('');
  const selected=data.submissions.find(s=>s.id===id);
  return <Section title="Review assignment submissions" description="Only submissions for your assigned subjects can be graded.">
    <Action button="Save grade" onSubmit={async()=>{await api.patch('/academics/submissions/'+id+'/grade',{marksObtained:Number(marks),feedback});onUpdate();return 'Grade saved.';}}>
      <Select label="Submission" options={data.submissions.map(s=>[s.id,`${s.assignment.title} · ${name(s.student)}`])} value={id} onChange={setId}/>
      {selected&&<div className="whitespace-pre-wrap break-words text-sm rounded-xl bg-slate-100 dark:bg-slate-800 p-4">{selected.content||'No text content'}</div>}
      <Field label="Marks obtained" type="number" min="0" max={selected?.assignment.maxMarks||1000} step="0.01" value={marks} onChange={setMarks}/>
      <label className="edu-label block">Feedback<textarea maxLength={1000} className="edu-input mt-2" value={feedback} onChange={e=>setFeedback(e.target.value)}/></label>
    </Action>
  </Section>;
}
function Directory({data}){
  const [search,setSearch]=useState(''),[items,setItems]=useState(data.students),[page,setPage]=useState(1),[total,setTotal]=useState(data.counts.students),[issue,setIssue]=useState('');
  useEffect(()=>{
    let live=true;const timer=setTimeout(()=>api.get('/students',{params:{search,page,limit:25}}).then(r=>{if(live){setItems(r.data.data);setTotal(r.data.meta.total);setIssue('');}}).catch(e=>{if(live)setIssue(e.response?.data?.message||'Unable to refresh directory.');}),250);
    return()=>{live=false;clearTimeout(timer);};
  },[search,page]);
  return <Section title="Student directory" description="Only records permitted by your account are returned by the server."><input aria-label="Search students" placeholder="Search roll number or name" className="edu-input mb-4" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>{issue&&<p role="alert" className="text-rose-600">{issue}</p>}<Table rows={items} columns={[[ 'Roll number',r=>r.rollNumber],['Name',name],['Department',r=>r.department.name],['Semester',r=>r.semester]]}/><div className="flex justify-between mt-4 text-sm"><button className="edu-secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page} · {total} records</span><button className="edu-secondary" disabled={page*25>=total} onClick={()=>setPage(p=>p+1)}>Next</button></div></Section>;
}
export default function Dashboard(){
  const {user,logout}=useAuth(),{darkMode,toggleDarkMode}=useTheme();
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[tab,setTab]=useState('Overview');
  const reload=useCallback(async()=>{setLoading(true);setError('');try{const r=await api.get('/dashboard');setData(r.data.data);}catch(e){setError(e.response?.data?.message||'Unable to load the workspace.');}finally{setLoading(false);}},[]);
  useEffect(()=>{reload();},[reload]);
  const tabs=useMemo(()=>['Overview','Attendance','Academics',...(user.role!=='FACULTY'?['Leave']:[]),...(['ADMIN','HOD','FACULTY'].includes(user.role)?['Directory']:[]),...(['STUDENT','PARENT','ADMIN'].includes(user.role)?['Fees']:[])],[user.role]);
  const readNotification=async(id)=>{try{await api.patch('/dashboard/notifications/'+id+'/read',{});await reload();}catch(e){setError(e.response?.data?.message||'Unable to update notification.');}};
  const review=async(id,status)=>{try{await api.patch('/leaves/'+id,{status});await reload();}catch(e){setError(e.response?.data?.message||'Unable to review leave request.');}};
  return <div className="min-h-screen">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 dark:bg-slate-900/95 dark:border-slate-800"><div className="max-w-[1440px] mx-auto flex justify-between items-center px-5 lg:px-8 py-4 gap-3"><div className="flex gap-3 items-center"><span className="rounded-xl p-2 bg-blue-700 text-white font-bold">EP</span><div><h1 className="text-xl font-extrabold tracking-tight">EduPulse</h1><p className="text-xs text-slate-500">Academic workspace</p></div></div><div className="flex items-center gap-3"><span className="text-sm font-semibold hidden sm:block">{user.firstName} {user.lastName}</span><button className="edu-secondary" aria-label="Toggle theme" onClick={toggleDarkMode}>{darkMode?'Light':'Dark'}</button><button className="edu-secondary" onClick={()=>logout().catch(()=>setError('Sign out failed. Please retry.'))}>Sign out</button></div></div></header>
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 md:py-8">
      <div className="rounded-2xl bg-slate-900 text-white p-6 md:p-8 mb-6 flex justify-between gap-4 items-center"><div><p className="text-xs uppercase tracking-widest text-cyan-300 font-bold">{roleLabel[user.role]||user.role} workspace</p><h2 className="text-3xl font-bold mt-2">Welcome, {user.firstName}</h2><p className="mt-2 text-sm text-slate-300">Live records from the EduPulse database. Access is scoped to your role.</p></div><button onClick={reload} disabled={loading} className="rounded-xl border border-white/30 px-4 py-2 text-sm disabled:opacity-50">{loading?'Refreshing…':'Refresh'}</button></div>
      <nav aria-label="Workspace navigation" className="flex gap-2 overflow-x-auto mb-6">{tabs.map(t=><button key={t} onClick={()=>setTab(t)} aria-current={tab===t?'page':undefined} className={`px-4 py-2.5 rounded-xl font-semibold text-sm whitespace-nowrap ${tab===t?'bg-blue-700 text-white':'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'}`}>{t}</button>)}</nav>
      {error&&<div role="alert" className="rounded-xl p-3 bg-rose-100 text-rose-800 mb-5">{error}</div>}
      {loading&&!data&&<p role="status" className="edu-card">Loading records…</p>}
      {data&&<div className="space-y-5">
        {tab==='Overview'&&<><div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[['Scoped students',data.counts.students],['Subjects',data.counts.subjects],['Attendance records',data.counts.attendanceRecords],['Attendance rate',data.counts.attendanceRate===null?'No data':data.counts.attendanceRate+'%']].map(([label,value])=><div className="edu-card" key={label}><p className="text-sm font-medium text-slate-500">{label}</p><p className="text-3xl font-extrabold mt-2">{value}</p></div>)}</div>
          <div className="grid lg:grid-cols-2 gap-5"><Section title="Timetable" description="Upcoming course schedule (up to 50 stored entries)."><Table rows={data.timetables} columns={[[ 'Subject',r=>r.subject.name],['Day',r=>r.dayOfWeek],['Time',r=>r.startTime+'–'+r.endTime],['Room',r=>r.room]]}/></Section><Section title="Notifications" description="Messages associated with your account."><Table rows={data.notifications} columns={[[ 'Title',r=>r.title],['Message',r=>r.message],['Date',r=>fmtDate(r.createdAt)],['Read',r=>r.isRead?'Read':<button className="edu-secondary" onClick={()=>readNotification(r.id)}>Mark read</button>]]}/></Section></div></>}
        {tab==='Attendance'&&<><AttendanceActions role={user.role} data={data} onUpdate={reload}/><Section title="Attendance history" description="Latest 50 scoped entries; percentages exclude medical, duty and holiday records."><Table rows={data.attendance} columns={[[ 'Date',r=>fmtDate(r.date)],['Student',r=>name(r.student)],['Subject',r=>r.subject.name],['Status',r=>r.status],['Source',r=>r.markedVia]]}/></Section></>}
        {tab==='Academics'&&<><AcademicActions role={user.role} data={data} onUpdate={reload}/><Section title="Marks"><Table rows={data.marks} columns={[[ 'Student',r=>name(r.student)],['Subject',r=>r.subject.name],['Exam',r=>r.examType],['Score',r=>`${r.marks}/${r.totalMarks}`]]}/></Section><Section title="Assignments"><Table rows={data.assignments} columns={[[ 'Title',r=>r.title],['Subject',r=>r.subject.name],['Deadline',r=>fmtDate(r.deadline)],['Max marks',r=>r.maxMarks]]}/></Section>{user.role==='FACULTY'&&<GradeSubmission data={data} onUpdate={reload}/>}<Section title="Assignment submissions"><Table rows={data.submissions} columns={[[ 'Assignment',r=>r.assignment.title],['Student',r=>name(r.student)],['Submitted',r=>fmtDate(r.submittedAt)],['Status',r=>r.isLate?'Late':'On time'],['Grade',r=>r.marksObtained===null?'Pending':r.marksObtained+'/'+r.assignment.maxMarks],['Feedback',r=>r.feedback||'—']]}/></Section></>}
        {tab==='Leave'&&<><LeaveActions role={user.role} onUpdate={reload}/><Section title="Leave requests"><Table rows={data.leaves} columns={[[ 'Student',r=>name(r.student)],['Type',r=>r.leaveType],['From',r=>fmtDate(r.startDate)],['To',r=>fmtDate(r.endDate)],['Status',r=>r.status],...(user.role!=='PARENT'?[['Reason',r=>r.reason||'—']]:[]),...(['ADMIN','HOD'].includes(user.role)?[['Review',r=>r.status==='PENDING'?<div className="flex gap-2"><button className="edu-secondary" onClick={()=>review(r.id,'APPROVED')}>Approve</button><button className="edu-secondary" onClick={()=>review(r.id,'REJECTED')}>Reject</button></div>:'—']]:[])]}/></Section></>}
        {tab==='Directory'&&<>{user.role==='ADMIN'&&<ProvisionStudent data={data} onUpdate={reload}/>}<Directory data={data}/></>}
        {tab==='Fees'&&<Section title="Fee records" description="Read-only balances. Online payment processing is not implemented."><Table rows={data.feePayments} columns={[[ 'Student',r=>name(r.student)],['Type',r=>r.type],['Amount',r=>money(r.amount)],['Due',r=>fmtDate(r.dueDate)],['Status',r=>r.status]]}/></Section>}
      </div>}
      <footer className="mt-8 py-3 text-xs text-slate-500">EduPulse · portfolio prototype · no external institution data required</footer>
    </div>
  </div>;
}
