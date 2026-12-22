import React,{useState} from 'react';
import {api} from '../../services/api';
import {Action,Field,Select,Section,RemoteSelect,PagedTable,Table} from './controls';
const label=x=>x?.user?[x.rollNumber,x.user.firstName,x.user.lastName].filter(Boolean).join(' · '):'—';
const date=x=>x?new Date(x).toLocaleDateString():'—';
const choices=xs=>xs.map(x=>[x,x.replaceAll('_',' ')]);
const err=e=>e.response?.data?.message||e.message||'Request failed.';
const initialApplicant={firstName:'',lastName:'',email:'',rollNumber:'',departmentCode:'',semester:'1',admissionYear:String(new Date().getFullYear()),dob:'',batch:''};
const initialBook={title:'',author:'',isbn:'',category:'',codes:''};
const initialTicket={category:'',title:'',description:'',priority:'MEDIUM'};
function TextArea({label,value,onChange,maxLength=2000,rows=4,required=true,placeholder}){return <label className="edu-label block">{label}<textarea className="edu-input mt-2" aria-label={label} required={required} value={value} onChange={e=>onChange(e.target.value)} rows={rows} maxLength={maxLength} placeholder={placeholder}/></label>}
function Status({value}){const good=['APPROVED','RESOLVED','RETURNED','ACTIVE'].includes(value),danger=['OVERDUE','REJECTED','CANCELLED'].includes(value);return <span className={'inline-flex px-2 py-1 rounded-full text-xs font-semibold '+(good?'bg-emerald-100 text-emerald-800':danger?'bg-rose-100 text-rose-800':'bg-amber-100 text-amber-900')}>{String(value||'—').replaceAll('_',' ')}</span>}
function Filter({label,value,onChange,options}){return <div className="max-w-xs mb-3"><Select label={label} value={value} onChange={onChange} options={choices(options)} required={false}/></div>}
function useForm(initial){const [form,set]=useState(initial);return [form,(k,v)=>set(f=>({...f,[k]:v})),()=>set(initial)]}
function Library({role,revision,update}){
 const admin=role==='ADMIN',canLoans=['ADMIN','STUDENT','PARENT'].includes(role);
 const [book,changeBook,clearBook]=useForm(initialBook),[loan,changeLoan,clearLoan]=useForm({bookId:'',studentId:'',dueDate:''});
 const [copyBook,setCopyBook]=useState(''),[codes,setCodes]=useState(''),[filter,setFilter]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const returnLoan=async row=>{if(!window.confirm('Record return of this physical copy?'))return;setBusy(row.id);setError('');try{await api.patch('/services/library/loans/'+row.id+'/return',{});update();}catch(e){setError(err(e));}finally{setBusy('')}};
 const copyCodes=s=>s.split(/[,\n]/).map(x=>x.trim()).filter(Boolean);
 return <div className="space-y-5">
 <Section title="Library catalogue" description="Search by title, author or ISBN. Availability reflects actual physical copies and circulation.">
 <PagedTable path="/services/library/books" searchable revision={revision} columns={[[ 'Title',r=>r.title],['Author',r=>r.author],['ISBN',r=>r.isbn||'—'],['Category',r=>r.category||'—'],['Available',r=>r.availableCopies],['Copies',r=>r.totalCopies]]}/>
 </Section>
 {admin&&<div className="grid xl:grid-cols-2 gap-5"><Section title="Register a title and copies" description="Assign a unique accession code to every physical copy.">
 <Action button="Add title" onSubmit={async()=>{await api.post('/services/library/books',{title:book.title,author:book.author,...(book.isbn?{isbn:book.isbn}:{}),...(book.category?{category:book.category}:{}),copyCodes:copyCodes(book.codes)});clearBook();update();return 'Book added to catalogue.';}}>
 <Field label="Title" value={book.title} onChange={v=>changeBook('title',v)} maxLength={200}/><Field label="Author" value={book.author} onChange={v=>changeBook('author',v)} maxLength={150}/><Field label="ISBN (optional)" value={book.isbn} onChange={v=>changeBook('isbn',v)} required={false} maxLength={30}/><Field label="Category (optional)" value={book.category} onChange={v=>changeBook('category',v)} required={false} maxLength={80}/>
 <TextArea label="Copy accession codes (comma or newline separated)" value={book.codes} onChange={v=>changeBook('codes',v)} maxLength={2000}/></Action>
 </Section><Section title="Issue a book" description="Check out an available copy to a student. Returns and overdue loans are recorded.">
 <Action button="Issue loan" onSubmit={async()=>{await api.post('/services/library/loans',loan);clearLoan();update();return 'Loan issued.';}}>
 <RemoteSelect label="Book" path="/services/library/books" value={loan.bookId} onChange={v=>changeLoan('bookId',v)} format={r=>r.title+' · '+r.availableCopies+' available'} revision={revision}/>
 <RemoteSelect label="Borrower" path="/students" value={loan.studentId} onChange={v=>changeLoan('studentId',v)} format={label} revision={revision}/>
 <Field label="Due date" type="date" value={loan.dueDate} onChange={v=>changeLoan('dueDate',v)}/></Action>
 </Section><Section title="Add more copies"><Action button="Register copies" onSubmit={async()=>{await api.post('/services/library/books/'+copyBook+'/copies',{copyCodes:copyCodes(codes)});setCopyBook('');setCodes('');update();return 'Copies registered.';}}><RemoteSelect label="Existing title" path="/services/library/books" value={copyBook} onChange={setCopyBook} format={r=>r.title} revision={revision}/><TextArea label="Additional accession codes" value={codes} onChange={setCodes} maxLength={2000}/></Action></Section></div>}
 {canLoans&&<Section title={admin?'Circulation register':'Borrowing history'} description={admin?'Monitor due dates, overdue loans and returned copies.':'Only your own or your explicitly linked children’s records are shown.'}>
 <Filter label="Loan status" value={filter} onChange={setFilter} options={['ACTIVE','OVERDUE','RETURNED']}/>
 {error&&<p role="alert" className="text-rose-600">{error}</p>}
 <PagedTable path="/services/library/loans" params={filter?{status:filter}:{}} revision={revision} exportable={false} columns={[[ 'Book',r=>r.book?.title],['Copy',r=>r.copy?.code],['Borrower',r=>label(r.student)],['Issued',r=>date(r.checkedOutAt)],['Due',r=>date(r.dueDate)],['Returned',r=>date(r.returnedAt)],['Status',r=><Status value={r.status}/>],...(admin?[['Action',r=>r.status!=='RETURNED'?<button className="edu-secondary" type="button" disabled={Boolean(busy)} onClick={()=>returnLoan(r)}>{busy===r.id?'Recording…':'Return'}</button>:'—']]:[])]}/>
 </Section>}
 </div>
}
function Helpdesk({role,revision,update,user}){
 const manage=['ADMIN','HOD'].includes(role);
 const [ticket,changeTicket,clearTicket]=useForm(initialTicket),[filter,setFilter]=useState(''),[selected,setSelected]=useState(null),[status,setStatus]=useState(''),[resolution,setResolution]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const cancel=async row=>{if(!window.confirm('Cancel this service request?'))return;setBusy(true);setError('');try{await api.post('/services/requests/'+row.id+'/cancel',{});update();}catch(e){setError(err(e));}finally{setBusy(false)}};
 return <div className="space-y-5">{role!=='ADMIN'&&<Section title="Submit a support request" description="Track academic, IT, library, administrative and campus service issues. Avoid sensitive medical or financial information.">
 <Action button="Submit request" onSubmit={async()=>{await api.post('/services/requests',ticket);clearTicket();update();return 'Request submitted.';}}>
 <div className="grid md:grid-cols-2 gap-3"><Select label="Category" value={ticket.category} onChange={v=>changeTicket('category',v)} options={choices(['ACADEMIC','ADMINISTRATIVE','HOSTEL','TRANSPORT','IT','LIBRARY','OTHER'])}/><Select label="Priority" value={ticket.priority} onChange={v=>changeTicket('priority',v)} options={choices(['LOW','MEDIUM','HIGH','URGENT'])}/></div><Field label="Request title" value={ticket.title} onChange={v=>changeTicket('title',v)} maxLength={120}/><TextArea label="Description" value={ticket.description} onChange={v=>changeTicket('description',v)}/></Action>
 </Section>}
 <Section title={manage?'Service desk queue':'My requests'} description="Review progress and see recorded resolutions.">
 <Filter label="Request status" value={filter} onChange={setFilter} options={['PENDING','IN_PROGRESS','RESOLVED','REJECTED','CANCELLED']}/>
 {error&&<p role="alert" className="text-rose-600">{error}</p>}
 <PagedTable path="/services/requests" params={filter?{status:filter}:{}} revision={revision} exportable={false} columns={[[ 'Request',r=><div><strong>{r.title}</strong><p className="text-xs max-w-xs whitespace-pre-wrap break-words">{r.description}</p></div>],['Category',r=>r.category],['Priority',r=>r.priority],['Status',r=><Status value={r.status}/>],['Opened',r=>date(r.createdAt)],['Resolution',r=>r.resolution||'—'],['Action',r=>['PENDING','IN_PROGRESS'].includes(r.status)?<div className="flex gap-2 flex-wrap">{manage&&(role==='ADMIN'||r.userId!==user?.id)&&<button type="button" className="edu-secondary" onClick={()=>{setSelected(r);setStatus(r.status==='PENDING'?'IN_PROGRESS':'RESOLVED');setResolution('')}}>Review</button>}{role!=='ADMIN'&&r.status==='PENDING'&&(!user||r.userId===user.id)&&<button type="button" className="edu-secondary" disabled={busy} onClick={()=>cancel(r)}>Cancel</button>}</div>:'—']]}/>
 </Section>
 {selected&&<Section title={'Review: '+selected.title}><Action button="Update request" onSubmit={async()=>{await api.patch('/services/requests/'+selected.id,{status,...(resolution?{resolution}:{})});setSelected(null);update();return 'Request updated.';}}>
 <Select label="New status" value={status} onChange={setStatus} options={choices(selected.status==='PENDING'?['IN_PROGRESS','RESOLVED','REJECTED']:['RESOLVED','REJECTED'])}/><TextArea label="Resolution or response" value={resolution} onChange={setResolution} required={status!=='IN_PROGRESS'}/><button type="button" className="edu-secondary" onClick={()=>setSelected(null)}>Close review</button></Action></Section>}
 </div>;
}
function Admissions({revision,update}){
 const [app,changeApp,clearApp]=useForm(initialApplicant),[csv,setCsv]=useState(''),[preview,setPreview]=useState(null),[filter,setFilter]=useState(''),[selected,setSelected]=useState(null),[decision,setDecision]=useState('APPROVED'),[password,setPassword]=useState(''),[reason,setReason]=useState('');
 const upload=async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>100000){setPreview({valid:false,total:0,rows:[{line:0,errors:['CSV must be under 100 KB.']}]});return;}setCsv(await f.text());setPreview(null)};
 const field=(k,l,type='text',props={})=><Field label={l} type={type} value={app[k]} onChange={v=>changeApp(k,v)} {...props}/>;
 return <div className="space-y-5">
 <Section title="Admission pipeline" description="Stage applicants individually or in batches, then approve verified records. Only approved applicants get an account; enrollment is managed separately.">
 <Action button="Stage applicant" onSubmit={async()=>{await api.post('/admissions',{...app,semester:Number(app.semester),admissionYear:Number(app.admissionYear),...(app.batch?{}:{batch:undefined})});clearApp();update();return 'Application staged for review.';}}>
 <div className="grid md:grid-cols-2 gap-3">{field('firstName','First name')}{field('lastName','Last name')}{field('email','Email','email')}{field('rollNumber','Roll number')}<Field label="Department code" value={app.departmentCode} onChange={v=>changeApp('departmentCode',v)}/>{field('semester','Semester','number',{min:1,max:12})}{field('admissionYear','Admission year','number',{min:2000,max:new Date().getFullYear()+1})}{field('dob','Date of birth','date')}{field('batch','Batch (optional)','text',{required:false})}</div>
 </Action></Section>
 <Section title="Bulk admission import" description="A validation preview catches duplicates and invalid rows before staging. Maximum 50 records per batch; passwords are never imported.">
 <p className="text-sm break-words bg-slate-100 dark:bg-slate-800 rounded-xl p-3 mb-3">CSV header: firstName,lastName,email,rollNumber,departmentCode,semester,admissionYear,dob,batch</p>
 <label className="edu-label block mb-3">Choose CSV file<input type="file" accept=".csv,text/csv" aria-label="Choose admission CSV" className="edu-input mt-2" onChange={upload}/></label>
 <Action button="Validate CSV" onSubmit={async()=>{const r=await api.post('/admissions/import/preview',{csv});setPreview(r.data.data);return r.data.data.valid?'All rows are valid. Review before importing.':'Validation found errors. No records created.';}}>
 <TextArea label="CSV content" value={csv} onChange={v=>{setCsv(v);setPreview(null)}} maxLength={100000} rows={6}/></Action>
 {preview&&<div className="mt-4 space-y-3"><p className="font-semibold">{preview.total} rows · {preview.valid?'Ready to stage':'Needs correction'}</p><Table rows={preview.rows||[]} columns={[[ 'Line',r=>r.line],['Applicant',r=>r.data?.firstName? r.data.firstName+' '+r.data.lastName:'—'],['Roll',r=>r.data?.rollNumber||'—'],['Validation',r=>r.errors?.length?r.errors.join('; '):'Valid']]}/>{preview.valid&&<Action button="Stage validated CSV" onSubmit={async()=>{if(!window.confirm('Stage all validated applicants? Accounts are not created until approval.'))return 'Cancelled.';const r=await api.post('/admissions/import',{csv});setCsv('');setPreview(null);update();return r.data.data.created+' applications staged.';}}><p className="text-sm">The server validates again before committing the entire batch.</p></Action>}</div>}
 </Section>
 <Section title="Application register" description="Review, approve or reject pending applicants. A temporary password is set only during approval.">
 <Filter label="Admission status" value={filter} onChange={setFilter} options={['PENDING','APPROVED','REJECTED']}/>
 <PagedTable path="/admissions" params={filter?{status:filter}:{}} revision={revision} searchable exportable={false} columns={[[ 'Applicant',r=>r.firstName+' '+r.lastName],['Roll',r=>r.rollNumber],['Department',r=>r.departmentCode||r.department?.code],['Semester',r=>r.semester],['Status',r=><Status value={r.status}/>],['Review',r=>r.status==='PENDING'?<button type="button" className="edu-secondary" onClick={()=>{setSelected(r);setDecision('APPROVED');setPassword('');setReason('')}}>Review</button>:'—']]}/>
 </Section>
 {selected&&<Section title={'Review '+selected.firstName+' '+selected.lastName} description={selected.email+' · '+selected.rollNumber}><Action button="Finalize decision" onSubmit={async()=>{if(!window.confirm('Finalize this admission decision?'))return 'Cancelled.';await api.patch('/admissions/'+selected.id+'/review',decision==='APPROVED'?{decision,password}:{decision,reason});setSelected(null);setPassword('');setReason('');update();return 'Admission decision recorded.';}}>
 <Select label="Decision" value={decision} onChange={v=>{setDecision(v);setPassword('');setReason('')}} options={choices(['APPROVED','REJECTED'])}/>{decision==='APPROVED'?<Field label="Temporary password" type="password" value={password} onChange={setPassword} minLength={12} autoComplete="new-password"/>:<TextArea label="Rejection reason" value={reason} onChange={setReason}/>}<button type="button" className="edu-secondary" onClick={()=>{setSelected(null);setPassword('');setReason('')}}>Cancel review</button></Action></Section>}
 </div>;
}
function CampusCalendar({role,revision,update}){
 const manage=['ADMIN','HOD'].includes(role),[event,changeEvent,clearEvent]=useForm({title:'',description:'',kind:'EVENT',startsAt:'',endsAt:'',departmentId:''});
 const [past,setPast]=useState(false),[archived,setArchived]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState('');
 const toIso=x=>new Date(x).toISOString();
 const archive=async r=>{if(!window.confirm('Archive this campus calendar entry?'))return;setBusy(r.id);setError('');try{await api.patch('/campus/events/'+r.id+'/archive',{});update()}catch(e){setError(err(e))}finally{setBusy('')}};
 return <div className="space-y-5">
 <Section title="Campus calendar & notices" description="One place for events, deadlines, holidays and institutional notices. Department-specific entries are visible only to relevant users.">
 <div className="flex flex-wrap gap-4 mb-4"><label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={past} onChange={e=>setPast(e.target.checked)}/> Include past events</label>{role==='ADMIN'&&<label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/> Include archived</label>}</div>
 {error&&<p role="alert" className="text-rose-600">{error}</p>}
 <PagedTable path="/campus/events" params={{past:String(past),archived:String(archived)}} revision={revision} searchable exportable={false} columns={[[ 'Event',r=><div><strong>{r.title}</strong><p className="text-sm whitespace-pre-wrap max-w-sm break-words">{r.description}</p></div>],['Type',r=>r.kind],['Audience',r=>r.department?.name||'Institution-wide'],['Starts',r=>new Date(r.startsAt).toLocaleString()],['Ends',r=>new Date(r.endsAt).toLocaleString()],...(manage?[['Action',r=>r.archived?'Archived':(role==='ADMIN'||r.department)?<button type="button" className="edu-secondary" disabled={Boolean(busy)} onClick={()=>archive(r)}>Archive</button>:'—']]:[])]}/>
 </Section>
 {manage&&<Section title="Publish calendar entry" description={role==='HOD'?'Entries are restricted to your department.':'Publish institution-wide or to a selected department.'}>
 <Action button="Publish calendar entry" onSubmit={async()=>{if(event.departmentId==='select-department')throw new Error('Choose a department.');await api.post('/campus/events',{title:event.title,description:event.description,kind:event.kind,startsAt:toIso(event.startsAt),endsAt:toIso(event.endsAt),...(event.departmentId?{departmentId:event.departmentId}:{})});clearEvent();update();return 'Entry published.'}}>
 <Field label="Event title" value={event.title} onChange={v=>changeEvent('title',v)} maxLength={150}/>
 <Select label="Entry type" value={event.kind} onChange={v=>changeEvent('kind',v)} options={choices(['EVENT','DEADLINE','HOLIDAY','NOTICE'])}/>
 <TextArea label="Event details" value={event.description} onChange={v=>changeEvent('description',v)}/>
 <div className="grid md:grid-cols-2 gap-3"><Field label="Starts (local time)" value={event.startsAt} onChange={v=>changeEvent('startsAt',v)} type="datetime-local"/><Field label="Ends (local time)" value={event.endsAt} onChange={v=>changeEvent('endsAt',v)} type="datetime-local" min={event.startsAt}/></div>
 {role==='ADMIN'&&<><p className="text-sm">Leave audience as institution-wide, or choose a specific department.</p><Select label="Audience" value={event.departmentId?'department':'all'} onChange={v=>changeEvent('departmentId',v==='department'?'select-department':'')} options={[[ 'all','Institution-wide'],['department','Specific department']]}/>{event.departmentId&&<RemoteSelect label="Event department" path="/admin/catalog/options/departments" value={event.departmentId==='select-department'?'':event.departmentId} format={r=>r.code+' · '+r.name} onChange={v=>changeEvent('departmentId',v||'select-department')}/>}</>}
 </Action></Section>}
 </div>
}
function CampusAllocation({kind,role,revision,update}){
 const hostel=kind==='hostel',admin=role==='ADMIN',resourcePath=hostel?'/services/hostel/rooms':'/services/transport/routes',path='/services/'+kind;
 const [resource,setResource,clearResource]=useForm({hostelName:'',roomNumber:'',route:'',busNumber:'',driverName:'',driverPhone:'',capacity:''});
 const [allocation,setAllocation,clearAllocation]=useForm({studentId:'',resourceId:'',pickupPoint:''});
 const [target,setTarget]=useState(null),[capacity,setCapacity]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const resourceLabel=r=>hostel?r.hostelName+' · '+r.roomNumber+' · '+r.available+' available':r.route+' · '+r.busNumber+' · '+r.available+' seats';
 const release=async r=>{if(!window.confirm(hostel?'Check the student out of this room?':'Release this transport assignment?'))return;setBusy(r.id);setError('');try{if(hostel)await api.patch(path+'/'+r.id+'/release',{});else await api.delete(path+'/'+r.id);update()}catch(e){setError(err(e))}finally{setBusy('')}};
 return <div className="space-y-5">
 {admin&&<><Section title={hostel?'Hostel room inventory':'Transport route inventory'} description="Track actual availability and adjust capacity without overbooking.">
 <PagedTable path={resourcePath} revision={revision} searchable exportable={false} columns={[...(hostel?[['Hostel',r=>r.hostelName],['Room',r=>r.roomNumber]]:[['Route',r=>r.route],['Bus',r=>r.busNumber],['Driver',r=>r.driverName]]),['Capacity',r=>r.capacity],['Occupied',r=>r.occupied],['Available',r=>r.available],['Action',r=><button type="button" className="edu-secondary" onClick={()=>{setTarget(r);setCapacity(String(r.capacity))}}>Edit capacity</button>]]}/>
 {target&&<div className="mt-4"><Action button="Save capacity" onSubmit={async()=>{await api.patch(resourcePath+'/'+target.id,{capacity:Number(capacity)});setTarget(null);setCapacity('');update();return 'Capacity updated.';}}><Field label="New capacity" type="number" min={1} max={500} value={capacity} onChange={setCapacity}/><button type="button" className="edu-secondary" onClick={()=>setTarget(null)}>Cancel</button></Action></div>}</Section>
 <div className="grid xl:grid-cols-2 gap-5"><Section title={hostel?'Register room':'Register route'}>
 <Action button={hostel?'Add room':'Add route'} onSubmit={async()=>{await api.post(resourcePath,{...(hostel?{hostelName:resource.hostelName,roomNumber:resource.roomNumber}:{route:resource.route,busNumber:resource.busNumber,driverName:resource.driverName,driverPhone:resource.driverPhone}),capacity:Number(resource.capacity)});clearResource();update();return 'Resource created.'}}>
 {hostel?<><Field label="Hostel name" value={resource.hostelName} onChange={v=>setResource('hostelName',v)}/><Field label="Room number" value={resource.roomNumber} onChange={v=>setResource('roomNumber',v)}/></>:<><Field label="Route name" value={resource.route} onChange={v=>setResource('route',v)}/><Field label="Bus number" value={resource.busNumber} onChange={v=>setResource('busNumber',v)}/><Field label="Driver name" value={resource.driverName} onChange={v=>setResource('driverName',v)}/><Field label="Driver phone" type="tel" value={resource.driverPhone} onChange={v=>setResource('driverPhone',v)}/></>}
 <Field label="Capacity" value={resource.capacity} onChange={v=>setResource('capacity',v)} type="number" min={1} max={500}/></Action></Section>
 <Section title={hostel?'Assign a bed':'Assign a transport seat'}><Action button={hostel?'Allocate room':'Allocate transport'} onSubmit={async()=>{await api.post(path,{studentId:allocation.studentId,...(hostel?{roomId:allocation.resourceId}:{routeId:allocation.resourceId,pickupPoint:allocation.pickupPoint})});clearAllocation();update();return 'Allocation saved.';}}>
 <RemoteSelect label="Student" path="/students" value={allocation.studentId} onChange={v=>setAllocation('studentId',v)} format={label} revision={revision}/><RemoteSelect label={hostel?'Room':'Transport route'} path={resourcePath} value={allocation.resourceId} onChange={v=>setAllocation('resourceId',v)} format={resourceLabel} revision={revision}/>{!hostel&&<Field label="Pickup point" value={allocation.pickupPoint} onChange={v=>setAllocation('pickupPoint',v)}/>}</Action></Section></div></>}
 <Section title={hostel?'Hostel allocations':'Transport assignments'} description={admin?'Manage assignments against available inventory.':'See your own or securely linked student’s current allocation.'}>
 {error&&<p role="alert" className="text-rose-600">{error}</p>}
 <PagedTable path={path} revision={revision} searchable={admin} exportable={false} columns={[[ 'Student',r=>label(r.student)],...(hostel?[['Hostel',r=>r.hostelName],['Room',r=>r.roomNumber],['Check-in',r=>date(r.checkIn)],['Check-out',r=>date(r.checkOut)],['Status',r=>r.status]]:[['Route',r=>r.route],['Bus',r=>r.busNumber],['Pickup',r=>r.pickupPoint],['Driver',r=>r.driverName],['Contact',r=>r.driverPhone]]),...(admin?[['Action',r=>hostel&&r.checkOut?'Released':<button type="button" className="edu-secondary" disabled={Boolean(busy)} onClick={()=>release(r)}>{hostel?'Check out':'Release seat'}</button>]]:[])]}/>
 </Section></div>
}
export default function ERPWorkspace({role,revision=0,onUpdate=()=>{},user}){
 const tabs=[['calendar','Campus calendar','Events, notices and institutional deadlines.'],['library','Library & circulation','Find books and manage physical copies.'],...(role!=='PARENT'?[['helpdesk','Campus helpdesk','Raise and resolve campus service requests.']]:[]),...(['ADMIN','STUDENT','PARENT'].includes(role)?[['hostel','Hostel','Room inventory and bed allocations.'],['transport','Transport','Routes and seat allocation.']]:[]),...(role==='ADMIN'?[['admissions','Admissions','Stage, validate and approve new applicants.']]:[])];
 const [tab,setTab]=useState('calendar'),[local,setLocal]=useState(0);
 const update=()=>{setLocal(n=>n+1);onUpdate()};
 return <div className="space-y-5"><div><p className="text-xs uppercase tracking-widest font-semibold text-indigo-600 dark:text-indigo-300">Campus operations</p><h2 className="text-2xl font-bold tracking-tight mt-2">ERP Workspace</h2><p className="text-sm text-slate-500 mt-1">Manage the student lifecycle and campus services in one place.</p></div>
 <nav className="grid md:grid-cols-3 gap-3" aria-label="ERP modules">{tabs.map(([id,title,desc])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)} className={'text-left p-4 rounded-xl border transition-colors '+(tab===id?'border-indigo-500 bg-indigo-50 dark:bg-indigo-950':'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900')}><span className="font-bold block">{title}</span><span className="text-sm text-slate-500 block mt-1">{desc}</span></button>)}</nav>
 {tab==='calendar'&&<CampusCalendar role={role} revision={revision+local} update={update}/>}
 {tab==='library'&&<Library key={role} role={role} revision={revision+local} update={update}/>}
 {tab==='helpdesk'&&role!=='PARENT'&&<Helpdesk key={role} role={role} user={user} revision={revision+local} update={update}/>}
 {['hostel','transport'].includes(tab)&&['ADMIN','STUDENT','PARENT'].includes(role)&&<CampusAllocation key={tab+role} kind={tab} role={role} revision={revision+local} update={update}/>}
 {tab==='admissions'&&role==='ADMIN'&&<Admissions revision={revision+local} update={update}/>}
 </div>;
}
