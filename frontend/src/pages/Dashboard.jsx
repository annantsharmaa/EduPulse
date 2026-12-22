import React,{useCallback,useEffect,useMemo,useState,useRef,lazy,Suspense} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {useAuth} from '../context/AuthContext';
import {useTheme} from '../context/ThemeContext';
import {api} from '../services/api';
import {Action,Field,Select,Section,Table,RemoteSelect,PagedTable} from '../components/live/controls';
import AccountPanel from '../components/live/AccountPanel';
const AdminWorkspace=lazy(()=>import('../components/live/AdminWorkspace'));
import QRScanner from '../components/live/QRScanner';
import BatchAttendance from '../components/live/BatchAttendance';
const Discussions=lazy(()=>import('../components/live/Community').then(m=>({default:m.Discussions})));
const Insights=lazy(()=>import('../components/live/Community').then(m=>({default:m.Insights})));
const FeeManagement=lazy(()=>import('../components/live/Community').then(m=>({default:m.FeeManagement})));

const fmtDate=d=>d?new Date(d).toLocaleDateString('en-IN',{timeZone:'UTC'}):'—';
const name=s=>s?.user?`${s.user.firstName} ${s.user.lastName}`:'—';
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
const today=(timezone='Asia/Kolkata')=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:timezone}).format(new Date());
const dateTime=d=>d?new Date(d).toLocaleString('en-IN'):'—';
const subjectLabel=s=>s.code+' · '+s.name;
const studentLabel=s=>s.rollNumber+' · '+name(s);
const roleLabel={ADMIN:'Administrator',HOD:'Head of department',FACULTY:'Faculty',STUDENT:'Student',PARENT:'Parent'};
function AttendanceActions({role,data,onUpdate}){
  const [subject,setSubject]=useState(''),[qrSubject,setQrSubject]=useState(''),[qrName,setQrName]=useState(''),[student,setStudent]=useState(''),[date,setDate]=useState(today(data.institutionTimezone)),[status,setStatus]=useState('PRESENT'),[code,setCode]=useState(''),[generated,setGenerated]=useState(null),[remaining,setRemaining]=useState(0),[period,setPeriod]=useState('1'),[qrPeriod,setQrPeriod]=useState('1'),[excused,setExcused]=useState([]);
 useEffect(()=>{const c=new AbortController();setExcused([]);setStatus('PRESENT');if(subject&&student&&date)api.get('/attendance/eligibility',{params:{subjectId:subject,studentId:student,date},signal:c.signal}).then(r=>{if(!c.signal.aborted)setExcused(r.data.data.excused);}).catch(()=>{});return()=>c.abort();},[subject,student,date]);
  useEffect(()=>{
    if(!generated)return;
    const tick=()=>setRemaining(Math.max(0,Math.ceil((generated.until-Date.now())/1000)));
    tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
  },[generated]);
  if(role==='STUDENT')return <Section title="Check in to class" description="Enter the short-lived attendance code issued by your assigned lecturer.">
    <Action button="Check in" onSubmit={async()=>{const r=await api.post('/attendance/check-in',{code:code.trim()});setCode('');onUpdate();return `Attendance recorded as ${r.data.data.status}.`;}}>
      <Field label="Attendance code" value={code} onChange={setCode} maxLength={32} autoComplete="off"/><QRScanner onCode={setCode}/>
    </Action>
  </Section>;
  if(role!=='FACULTY')return null;
  return <div className="grid gap-5 lg:grid-cols-2">
    <Section title="Record attendance" description="Only learners with active enrollment in your assigned subject are accepted.">
      <Action button="Save attendance" onSubmit={async()=>{await api.post('/attendance',{subjectId:subject,studentId:student,date,period:Number(period),status});onUpdate();return 'Attendance saved.';}}>
        <RemoteSelect label="Subject" value={subject} onChange={v=>{setSubject(v);setStudent('');}} path="/catalog/subjects" format={subjectLabel}/>
        <RemoteSelect key={subject} label="Student" value={student} onChange={setStudent} path="/students" params={{subjectId:subject}} format={studentLabel} disabled={!subject}/>
        <Field label="Date" type="date" value={date} onChange={setDate} max={today(data.institutionTimezone)}/> 
        <Field label="Period" type="number" min="1" max="12" value={period} onChange={setPeriod}/><Select label="Status" options={['PRESENT','ABSENT','LATE','ONLINE','HOLIDAY',...excused].map(s=>[s,s])} value={status} onChange={setStatus}/>
      </Action>
    </Section>
    <Section title="Class attendance code" description="Create a QR/code for your subject. Expires in 120 seconds; students can enter the code manually.">
      <Action button="Generate QR code" onSubmit={async()=>{const {data:r}=await api.post('/attendance/code',{subjectId:qrSubject,period:Number(qrPeriod)});setGenerated({...r.data,until:Date.parse(r.data.expiresAt),name:qrName});return 'Code generated.';}}>
        <RemoteSelect label="Subject" value={qrSubject} onChange={(v,label)=>{setQrSubject(v);setQrName(label);setGenerated(null);}} path="/catalog/subjects" format={subjectLabel}/><Field label="QR period" type="number" min="1" max="12" value={qrPeriod} onChange={v=>{setQrPeriod(v);setGenerated(null);}}/>
      </Action>
      {generated&&remaining>0&&<div className="mt-4 space-y-3"><div className="bg-white p-3 inline-block rounded-xl"><QRCodeSVG value={generated.code} size={168}/></div><p className="font-semibold">{generated.name} · period {generated.period}</p><p className="break-all font-mono select-all">{generated.code}</p><button type="button" className="edu-secondary" onClick={()=>navigator.clipboard?.writeText(generated.code)}>Copy code</button><p className="text-xs text-slate-500">Expires in {remaining}s</p></div>}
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
  const [subject,setSubject]=useState(''),[assignmentSubject,setAssignmentSubject]=useState(''),[student,setStudent]=useState(''),[assessment,setAssessment]=useState('Default'),[exam,setExam]=useState('MIDTERM'),[mark,setMark]=useState(''),[total,setTotal]=useState('100'),[title,setTitle]=useState(''),[assignmentMax,setAssignmentMax]=useState('20'),[description,setDescription]=useState(''),[deadline,setDeadline]=useState(''),[assignment,setAssignment]=useState(''),[selectedAssignment,setSelectedAssignment]=useState(null),[content,setContent]=useState('');
  if(role==='STUDENT')return <Section title="Submit assignment" description="Text submissions are recorded once. Late submissions are flagged."><Action button="Submit assignment" onSubmit={async()=>{const {data:r}=await api.post('/academics/assignments/'+assignment+'/submit',{content});setContent('');onUpdate();return `Submission on record: ${fmtDate(r.data.submittedAt)} ${r.data.isLate?'(late)':'(on time)'}.`;}}>
    <RemoteSelect label="Assignment" value={assignment} onChange={(v,_label,row)=>{setAssignment(v);setSelectedAssignment(row||null);setContent('');}} path="/records/assignments" format={a=>a.title+' · due '+dateTime(a.deadline)}/>
    {selectedAssignment&&<div className="rounded-xl p-4 bg-slate-100 dark:bg-slate-800"><p className="font-semibold">Assignment instructions</p><p className="whitespace-pre-wrap break-words mt-2">{selectedAssignment.description||'No additional instructions provided.'}</p><p className="text-xs text-slate-500 mt-3">Due {dateTime(selectedAssignment.deadline)} · Max marks {selectedAssignment.maxMarks}</p></div>}<label className="edu-label block">Answer<textarea className="edu-input mt-2" required maxLength={8000} rows={5} value={content} onChange={e=>setContent(e.target.value)}/></label>
  </Action></Section>;
  if(role!=='FACULTY')return null;
  return <div className="grid lg:grid-cols-2 gap-5">
    <Section title="Record a mark"><Action button="Save mark" onSubmit={async()=>{await api.post('/academics/marks',{subjectId:subject,studentId:student,examType:exam,assessmentName:assessment,marks:Number(mark),totalMarks:Number(total)});setMark('');onUpdate();return 'Mark saved.';}}>
      <RemoteSelect label="Subject" value={subject} onChange={v=>{setSubject(v);setStudent('');}} path="/catalog/subjects" format={subjectLabel}/><RemoteSelect key={subject} label="Student" value={student} onChange={setStudent} path="/students" params={{subjectId:subject}} disabled={!subject} format={studentLabel}/><Field label="Assessment name" value={assessment} onChange={setAssessment} maxLength={100}/>
      <Select label="Exam type" options={['MIDTERM','ENDSEM','PRACTICAL','LAB','ASSIGNMENT'].map(s=>[s,s])} value={exam} onChange={setExam}/>
      <div className="grid grid-cols-2 gap-3"><Field label="Marks" type="number" value={mark} onChange={setMark} min="0" step="0.01"/><Field label="Total" type="number" value={total} onChange={setTotal} min="0.01" max="1000" step="0.01"/></div>
    </Action></Section>
    <Section title="Create an assignment"><Action button="Publish assignment" onSubmit={async()=>{await api.post('/academics/assignments',{subjectId:assignmentSubject,title,description,deadline:new Date(deadline).toISOString(),maxMarks:Number(assignmentMax)});setTitle('');setDescription('');onUpdate();return 'Assignment published.';}}>
      <RemoteSelect label="Subject" value={assignmentSubject} onChange={setAssignmentSubject} path="/catalog/subjects" format={subjectLabel}/><Field label="Title" value={title} onChange={setTitle} maxLength={150}/>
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
        {['firstName','lastName','rollNumber','email','password','semester','admissionYear','dob'].map(k=><Field key={k} label={{firstName:'First name',lastName:'Last name',rollNumber:'Roll number',email:'Email',password:'Temporary password',semester:'Semester',admissionYear:'Admission year',dob:'Date of birth'}[k]} value={form[k]} onChange={v=>update(k,v)} type={{email:'email',password:'password',semester:'number',admissionYear:'number',dob:'date'}[k]||'text'} {...(k==='password'?{minLength:12,maxLength:72,autoComplete:'new-password'}:{})}/>)}
        <RemoteSelect label="Department" path="/admin/catalog/options/departments" format={d=>d.name} value={form.departmentId} onChange={v=>update('departmentId',v)}/>
      </div>
    </Action>
  </Section>;
}
function GradeSubmission({data,onUpdate}){
  const [id,setId]=useState(''),[marks,setMarks]=useState(''),[feedback,setFeedback]=useState('');
  const [selected,setSelected]=useState(null);
  return <Section title="Review assignment submissions" description="Only submissions for your assigned subjects can be graded.">
    <Action button="Save grade" onSubmit={async()=>{await api.patch('/academics/submissions/'+id+'/grade',{marksObtained:Number(marks),feedback});onUpdate();return 'Grade saved.';}}>
      <RemoteSelect label="Submission" value={id} onChange={(v,_label,row)=>{setId(v);setSelected(row||null);setMarks(row?.marksObtained==null?'':String(row.marksObtained));setFeedback(row?.feedback||'');}} path="/records/submissions" format={s=>s.assignment.title+' · '+name(s.student)}/>
      {selected&&<div className="whitespace-pre-wrap break-words text-sm rounded-xl bg-slate-100 dark:bg-slate-800 p-4">{selected.content||'No text content'}</div>}
      <Field label="Marks obtained" type="number" min="0" max={selected?.assignment.maxMarks||1000} step="0.01" value={marks} onChange={setMarks}/>
      <label className="edu-label block">Feedback<textarea maxLength={1000} className="edu-input mt-2" value={feedback} onChange={e=>setFeedback(e.target.value)}/></label>
    </Action>
  </Section>;
}
function Directory({revision}){
 return <Section title="Student directory" description="Search and browse only authorized student records."><PagedTable path="/students" revision={revision} searchable columns={[[ 'Roll number',r=>r.rollNumber],['Name',name],['Department',r=>r.department.name],['Semester',r=>r.semester]]}/></Section>;
}
export default function Dashboard(){
  const {user,logout}=useAuth(),{darkMode,toggleDarkMode}=useTheme();
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[tab,setTab]=useState('Overview'),[revision,setRevision]=useState(0);
  const requestId=useRef(0);
  const reload=useCallback(async()=>{if(user.mustChangePassword||user.mfaRequired)return;const id=++requestId.current;setLoading(true);setError('');try{const r=await api.get('/dashboard/summary');if(id===requestId.current){setData(r.data.data);setRevision(v=>v+1);}}catch(e){if(id===requestId.current)setError(e.response?.data?.message||'Unable to load the workspace.');}finally{if(id===requestId.current)setLoading(false);}},[user.mustChangePassword,user.mfaRequired]);
  useEffect(()=>{reload();return()=>{requestId.current++;};},[reload]);
  const tabs=useMemo(()=>['Overview','Attendance','Academics',...(user.role!=='FACULTY'?['Leave']:[]),...(['ADMIN','HOD','FACULTY'].includes(user.role)?['Directory']:[]),...(['STUDENT','PARENT','ADMIN'].includes(user.role)?['Fees']:[]),...(user.role==='ADMIN'?['Administration']:[]),'Insights',...(user.role!=='PARENT'?['Discussions']:[]),'Account'],[user.role]);
  const readNotification=async(id)=>{try{await api.patch('/dashboard/notifications/'+id+'/read',{});await reload();}catch(e){setError(e.response?.data?.message||'Unable to update notification.');}};
  const cancelLeave=async(id)=>{try{await api.post('/leaves/'+id+'/cancel',{});await reload();}catch(e){setError(e.response?.data?.message||'Unable to cancel request.');}};
  const review=async(id,status)=>{try{await api.patch('/leaves/'+id,{status});await reload();}catch(e){setError(e.response?.data?.message||'Unable to review leave request.');}};
  if(user.mustChangePassword||user.mfaRequired)return <main className="min-h-screen px-4 py-10"><AccountPanel required={user.mustChangePassword} mfaRequired={user.mfaRequired}/></main>;
  return <div className="min-h-screen">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 dark:bg-slate-900/95 dark:border-slate-800"><div className="max-w-[1440px] mx-auto flex justify-between items-center px-5 lg:px-8 py-4 gap-3"><div className="flex gap-3 items-center"><span className="rounded-xl p-2 bg-blue-700 text-white font-bold">EP</span><div><h1 className="text-xl font-extrabold tracking-tight">EduPulse</h1><p className="text-xs text-slate-500">Academic workspace</p></div></div><div className="flex items-center gap-3"><span className="text-sm font-semibold hidden sm:block">{user.firstName} {user.lastName}</span><button className="edu-secondary" aria-label="Toggle theme" onClick={toggleDarkMode}>{darkMode?'Light':'Dark'}</button><button className="edu-secondary" onClick={()=>logout().catch(()=>setError('Sign out failed. Please retry.'))}>Sign out</button></div></div></header>
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 md:py-8">
      <div className="rounded-2xl bg-slate-900 text-white p-6 md:p-8 mb-6 flex justify-between gap-4 items-center"><div><p className="text-xs uppercase tracking-widest text-cyan-300 font-bold">{roleLabel[user.role]||user.role} workspace</p><h2 className="text-3xl font-bold mt-2">Welcome, {user.firstName}</h2><p className="mt-2 text-sm text-slate-300">Live records from the EduPulse database. Access is scoped to your role.</p></div><button onClick={reload} disabled={loading} className="rounded-xl border border-white/30 px-4 py-2 text-sm disabled:opacity-50">{loading?'Refreshing…':'Refresh'}</button></div>
      <nav aria-label="Workspace navigation" className="flex gap-2 overflow-x-auto mb-6">{tabs.map(t=><button key={t} onClick={()=>setTab(t)} aria-current={tab===t?'page':undefined} className={`px-4 py-2.5 rounded-xl font-semibold text-sm whitespace-nowrap ${tab===t?'bg-blue-700 text-white':'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'}`}>{t}</button>)}</nav>
      {error&&<div role="alert" className="rounded-xl p-3 bg-rose-100 text-rose-800 mb-5">{error}</div>}
      {loading&&!data&&<p role="status" className="edu-card">Loading records…</p>}
      {tab==='Account'&&<AccountPanel/>}
      {tab==='Administration'&&<Suspense fallback={<p role="status">Loading administration…</p>}><AdminWorkspace revision={revision} onUpdate={reload}/></Suspense>}
      {tab==='Insights'&&<Suspense fallback={<p role="status">Loading insights…</p>}><Insights revision={revision}/></Suspense>}
      {tab==='Discussions'&&<Suspense fallback={<p role="status">Loading discussions…</p>}><Discussions role={user.role} revision={revision} onUpdate={reload}/></Suspense>}
      {data&&<div className="space-y-5">
        {tab==='Overview'&&<><div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[['Scoped students',data.counts.students],['Subjects',data.counts.subjects],['Attendance records',data.counts.attendanceRecords],['Attendance rate',data.counts.attendanceRate===null?'No data':data.counts.attendanceRate+'%']].map(([label,value])=><div className="edu-card" key={label}><p className="text-sm font-medium text-slate-500">{label}</p><p className="text-3xl font-extrabold mt-2">{value}</p></div>)}</div>
          <div className="grid lg:grid-cols-2 gap-5"><Section title="Timetable" description="Weekly course schedule."><PagedTable path="/records/timetable" revision={revision} columns={[[ 'Subject',r=>r.subject.name],['Day',r=>r.dayOfWeek],['Time',r=>r.startTime+'–'+r.endTime],['Room',r=>r.room]]}/></Section><Section title="Notifications" description="Messages associated with your account."><PagedTable path="/records/notifications" revision={revision} columns={[[ 'Title',r=>r.title],['Message',r=>r.message],['Date',r=>fmtDate(r.createdAt)],['Read',r=>r.isRead?'Read':<button className="edu-secondary" onClick={()=>readNotification(r.id)}>Mark read</button>]]}/></Section></div></>}
        {tab==='Attendance'&&<><AttendanceActions role={user.role} data={data} onUpdate={reload}/>{user.role==='FACULTY'&&<BatchAttendance timezone={data.institutionTimezone} revision={revision} onUpdate={reload}/>}<Section title="Attendance history" description="Scoped attendance entries; percentages exclude medical, duty and holiday records."><PagedTable path="/records/attendance" revision={revision} columns={[[ 'Date',r=>fmtDate(r.date)],['Student',r=>name(r.student)],['Subject',r=>r.subject.name],['Status',r=>r.status],['Source',r=>r.markedVia]]}/></Section></>}
        {tab==='Academics'&&<><AcademicActions role={user.role} data={data} onUpdate={reload}/><Section title="Marks"><PagedTable path="/records/marks" revision={revision} columns={[[ 'Student',r=>name(r.student)],['Subject',r=>r.subject.name],['Exam',r=>r.examType],['Assessment',r=>r.assessmentName],['Score',r=>`${r.marks}/${r.totalMarks}`]]}/></Section><Section title="Assignments"><PagedTable path="/records/assignments" revision={revision} columns={[[ 'Title',r=>r.title],['Subject',r=>r.subject.name],['Deadline',r=>dateTime(r.deadline)],['Instructions',r=>r.description||'—'],['Max marks',r=>r.maxMarks]]}/></Section>{user.role==='FACULTY'&&<GradeSubmission data={data} onUpdate={reload}/>}{['STUDENT','PARENT','FACULTY'].includes(user.role)&&<Section title="Assignment submissions"><PagedTable path="/records/submissions" revision={revision} columns={[[ 'Assignment',r=>r.assignment.title],['Student',r=>name(r.student)],['Submitted',r=>fmtDate(r.submittedAt)],['Status',r=>r.isLate?'Late':'On time'],['Grade',r=>r.marksObtained===null?'Pending':r.marksObtained+'/'+r.assignment.maxMarks],['Feedback',r=>r.feedback||'—'],...(user.role==='STUDENT'?[['Your response',r=>r.content||'—']]:[])]}/></Section>}</>}
        {tab==='Leave'&&<><LeaveActions role={user.role} onUpdate={reload}/><Section title="Leave requests"><PagedTable path="/records/leaves" revision={revision} columns={[[ 'Student',r=>name(r.student)],['Type',r=>r.leaveType],['From',r=>fmtDate(r.startDate)],['To',r=>fmtDate(r.endDate)],['Status',r=>r.status],...(user.role!=='PARENT'?[['Reason',r=>r.reason||'—']]:[]),...(['ADMIN','HOD'].includes(user.role)?[['Review',r=>r.status==='PENDING'?<div className="flex gap-2"><button className="edu-secondary" onClick={()=>review(r.id,'APPROVED')}>Approve</button><button className="edu-secondary" onClick={()=>review(r.id,'REJECTED')}>Reject</button></div>:'—']]:[]),...(user.role==='STUDENT'?[['Action',r=>r.status==='PENDING'?<button className="edu-secondary" onClick={()=>cancelLeave(r.id)}>Cancel</button>:'—']]:[])]}/></Section></>}
        {tab==='Directory'&&<>{user.role==='ADMIN'&&<ProvisionStudent data={data} onUpdate={reload}/>}<Directory revision={revision}/></>}
        {tab==='Fees'&&<>{user.role==='ADMIN'&&<Suspense fallback={<p role="status">Loading fee management…</p>}><FeeManagement revision={revision} onUpdate={reload}/></Suspense>}<Section title="Fee records" description="Recorded fee balances. Online payments are not implemented."><PagedTable path="/records/fees" revision={revision} columns={[[ 'Student',r=>name(r.student)],['Type',r=>r.type],['Amount',r=>money(r.amount)],['Due',r=>fmtDate(r.dueDate)],['Status',r=>r.status],['Ledger',r=>r.ledgerEvents?.map(x=>x.kind+': '+x.reference).join(' · ')||r.transactionId||'—']]}/></Section></>}
      </div>}
      <footer className="mt-8 py-3 text-xs text-slate-500">EduPulse · portfolio prototype · no external institution data required</footer>
    </div>
  </div>;
}
