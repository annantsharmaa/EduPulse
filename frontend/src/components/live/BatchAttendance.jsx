import React,{useState} from 'react';
import {api} from '../../services/api';
import {Action,Select,Field,RemoteSelect,Section,usePage} from './controls';
const currentDay=zone=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:zone||'Asia/Kolkata'}).format(new Date());
export default function BatchAttendance({timezone,onUpdate,revision}){
 const [subject,setSubject]=useState(''),[date,setDate]=useState(currentDay(timezone)),[period,setPeriod]=useState('1'),[selected,setSelected]=useState({});
 const roster=usePage(subject?'/students':null,{subjectId:subject},revision);
 const change=(id,status)=>setSelected(s=>{const copy={...s};if(status)copy[id]=status;else delete copy[id];return copy;});
 return <Section title="Mark attendance in a batch" description="Choose a subject and period. Mark a page or individual learners; the batch commits atomically. Excused medical/duty records must be marked individually with approved leave.">
  <Action button="Save selected attendance" disabled={!Object.keys(selected).length||Object.keys(selected).length>100} onSubmit={async()=>{const {data:r}=await api.post('/attendance/batch',{subjectId:subject,date,period:Number(period),records:Object.entries(selected).map(([studentId,status])=>({studentId,status}))});setSelected({});onUpdate();return r.data.count+' attendance records saved.';}}>
   <RemoteSelect label="Batch subject" value={subject} path="/catalog/subjects" format={s=>s.code+' · '+s.name} onChange={v=>{setSubject(v);setSelected({});roster.setPage(1);roster.setSearch('');}}/>
   <div className="grid sm:grid-cols-2 gap-3"><Field label="Batch date" type="date" value={date} onChange={v=>{setDate(v);setSelected({});}} max={currentDay(timezone)}/><Field label="Batch period" type="number" value={period} onChange={v=>{setPeriod(v);setSelected({});}} min="1" max="12"/></div>
   {subject&&<><input className="edu-input" aria-label="Search batch roster" value={roster.search} onChange={e=>roster.setSearch(e.target.value)} placeholder="Search roster"/>
    <div className="flex flex-wrap gap-2"><button type="button" className="edu-secondary" onClick={()=>setSelected(s=>({...s,...Object.fromEntries(roster.items.map(r=>[r.id,'PRESENT']))}))} disabled={roster.loading}>Mark visible present</button><button type="button" className="edu-secondary" onClick={()=>setSelected({})}>Clear selection</button></div>
    {roster.error&&<p role="alert">{roster.error}</p>}{roster.loading&&<p role="status">Loading roster…</p>}
    <div className="space-y-2">{roster.items.map(r=><div key={r.id} className="grid sm:grid-cols-2 gap-2 p-2 border rounded-xl dark:border-slate-700"><p>{r.rollNumber} · {r.user.firstName} {r.user.lastName}</p><select className="edu-input" aria-label={'Attendance status '+r.rollNumber} value={selected[r.id]||''} onChange={e=>change(r.id,e.target.value)}><option value="">Not selected</option>{['PRESENT','ABSENT','LATE','ONLINE','HOLIDAY'].map(s=><option key={s}>{s}</option>)}</select></div>)}</div>
    <div className="flex gap-2 items-center"><button type="button" className="edu-secondary" disabled={roster.page===1||roster.loading} onClick={()=>roster.setPage(p=>p-1)}>Previous</button><span className="text-xs">{roster.total} enrolled · {Object.keys(selected).length} selected</span><button type="button" className="edu-secondary" disabled={roster.page*25>=roster.total||roster.loading} onClick={()=>roster.setPage(p=>p+1)}>Next</button></div>
    {Object.keys(selected).length>100&&<p role="alert" className="text-red-600">Maximum 100 learners per batch; clear selection and save smaller groups.</p>}
   </>}
  </Action>
 </Section>;
}
