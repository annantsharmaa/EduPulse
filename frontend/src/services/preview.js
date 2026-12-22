// An isolated, ephemeral fictional-data sandbox. Never used by a production build.
// No network requests, real credentials, persistent personal records or security claims.
const now=()=>new Date().toISOString();
const days=n=>new Date(Date.now()+n*86400000).toISOString();
const today=()=>days(0).slice(0,10);
const day=n=>days(n).slice(0,10);
const makeId=()=>globalThis.crypto.randomUUID();
const accounts=[
 ['ADMIN','Avery','Morgan','Admin@123'],
 ['FACULTY','Samira','Patel','Faculty@123'],
 ['STUDENT','Riya','Mehta','Student@123'],
 ['HOD','Dev','Rao','HOD@123'],
 ['PARENT','Nisha','Mehta','Parent@123']
].map(([role,firstName,lastName,password])=>({id:'demo-'+role.toLowerCase(),role,firstName,lastName,email:role.toLowerCase()+'@edupulse.com',password,isActive:true,mfaEnabled:false,mfaRequired:false,mustChangePassword:false}));
const users=[...accounts];
const department={id:'dept-cse',name:'Computer Science & Engineering',code:'CSE'};
const otherDept={id:'dept-eee',name:'Electrical Engineering',code:'EEE'};
const departments=[department,otherDept];
const courses=[{id:'course-cse',departmentId:department.id,code:'BTECH-CSE',name:'B.Tech Computer Science',duration:4,totalCredits:160}];
const semesters=[{id:'term-cse-5',courseId:courses[0].id,course:courses[0],semesterNo:5,startDate:days(-70),endDate:days(70),isActive:true}];
const faculty=[{id:'faculty-cse',departmentId:department.id,user:{id:accounts[1].id,firstName:accounts[1].firstName,lastName:accounts[1].lastName}}];
const subjects=[
 ['CS501','Software Engineering'],['CS502','Database Management'],['CS503','Computer Networks'],['CS504','Artificial Intelligence']
].map(([code,name])=>({id:'sub-'+code,code,name,departmentId:department.id,facultyId:faculty[0].id,semester:semesters[0],semesterId:semesters[0].id,credits:4}));
const publicUser=({password,...u})=>u;
const students=[
 {id:'student-1',userId:accounts[2].id,rollNumber:'DEMO-2024-001',semester:5,department,user:publicUser(accounts[2])},
 {id:'student-2',userId:'demo-student-2',rollNumber:'DEMO-2024-002',semester:5,department,user:{firstName:'Kabir',lastName:'Sethi'}},
 {id:'student-3',userId:'demo-student-3',rollNumber:'DEMO-2024-003',semester:5,department,user:{firstName:'Isha',lastName:'Das'}},
 {id:'student-4',userId:'demo-student-4',rollNumber:'DEMO-2024-004',semester:5,department:otherDept,user:{firstName:'Naina',lastName:'Shah'}}
];
let enrollments=students.slice(0,3).flatMap(s=>subjects.map(x=>({studentId:s.id,subjectId:x.id,isActive:true})));
let guardianLinks=[{parentUserId:accounts[4].id,studentId:students[0].id,isActive:true}];
const attendance=students.slice(0,3).flatMap((student,i)=>subjects.flatMap((subject,j)=>Array.from({length:8},(_,k)=>({id:makeId(),student,subject,studentId:student.id,subjectId:subject.id,date:days(-k-1),period:1,markedVia:'MANUAL',status:(k+i+j)%6===0?'ABSENT':'PRESENT'}))));
const marks=students.slice(0,3).flatMap((student,i)=>subjects.map((subject,j)=>({id:makeId(),student,subject,studentId:student.id,subjectId:subject.id,examType:'MIDTERM',assessmentName:'Internal assessment I',marks:72+i*5+j*3,totalMarks:100})));
const timetable=subjects.map((subject,i)=>({id:makeId(),subject,subjectId:subject.id,dayOfWeek:['MONDAY','TUESDAY','WEDNESDAY','THURSDAY'][i],startTime:'10:00',endTime:'11:00',room:'Block A · '+(201+i)}));
const assignments=subjects.map((subject,i)=>({id:'assignment-'+i,subject,subjectId:subject.id,title:['Design a REST API','Normalize a library database','Network topology exercise','Compare search algorithms'][i],description:'Submit a concise explanation with examples, and include your reasoning.',deadline:days(7+i),maxMarks:20}));
const submissions=[{id:'submission-1',assignment:assignments[1],student:students[0],submittedAt:days(-2),isLate:false,marksObtained:17,feedback:'Well-structured explanation.',content:'The database is separated into books, copies and loans.'}];
const notifications=accounts.flatMap(u=>[
 {id:makeId(),userId:u.id,title:'Academic calendar updated',message:'The current assessment schedule is available.',isRead:false,createdAt:days(-1)},
 {id:makeId(),userId:u.id,title:'Library services available',message:'Browse catalogue and active loans from ERP Workspace.',isRead:false,createdAt:days(-2)}
]);
const fees=students.slice(0,3).flatMap(student=>[{id:makeId(),student,type:'TUITION',amount:42000,dueDate:days(20),status:'PENDING',ledgerEvents:[]},{id:makeId(),student,type:'LIBRARY',amount:1500,dueDate:days(-10),status:'PAID',transactionId:'DEMO-PAY-'+student.id,ledgerEvents:[{kind:'PAYMENT',reference:'DEMO-PAY-'+student.id,createdAt:days(-11)}]}]);
const leaves=[{id:'leave-1',student:students[0],leaveType:'CASUAL',startDate:days(4),endDate:days(5),reason:'Family event',status:'PENDING'}];
const discussions=[{id:'thread-1',subject:subjects[0],title:'API design study group',body:'What strategies are you using to test REST endpoints?',author:publicUser(accounts[1]),createdAt:days(-1),archived:false}];
const replies=[{id:'reply-1',discussionId:'thread-1',body:'I started with endpoint contract tests.',author:publicUser(accounts[2]),createdAt:days(-1)}];
const audits=[];
const books=[
 ['Designing Data-Intensive Applications','Martin Kleppmann','9781449373320','Software Systems',4],
 ['Introduction to Algorithms','Cormen et al.','9780262046305','Algorithms',3],
 ['Computer Networking: A Top-Down Approach','Kurose & Ross','9780136681557','Networking',5]
].map(([title,author,isbn,category,count],i)=>({id:'book-'+i,title,author,isbn,category,copies:Array.from({length:count},(_,j)=>({id:'copy-'+i+'-'+j,code:'DEMO-B'+(i+1)+'-'+(j+1)}))}));
const loans=[{id:'loan-1',book:books[0],copy:books[0].copies[0],student:students[0],dueDate:day(6),checkedOutAt:days(-3),returnedAt:null}];
const requests=[{id:'request-1',category:'ACADEMIC',title:'Request transcript guidance',description:'I would like to know the transcript request process.',priority:'MEDIUM',status:'PENDING',createdAt:days(-1),user:publicUser(accounts[2]),userId:accounts[2].id,student:students[0],studentId:students[0].id}];
const admissions=[{id:'admission-1',firstName:'Arjun',lastName:'Bose',email:'arjun@example.invalid',rollNumber:'DEMO-2026-100',departmentCode:'CSE',semester:1,admissionYear:2026,dob:'2008-05-20',batch:'2026',status:'PENDING',createdAt:days(-2),department}];
const events=[
 {id:'event-1',title:'Internal assessment preparation',description:'Review the syllabus and assessment instructions.',kind:'DEADLINE',startsAt:days(5),endsAt:days(5),archived:false,department,createdAt:days(-2)},
 {id:'event-2',title:'Campus innovation showcase',description:'Meet project teams and explore student research.',kind:'EVENT',startsAt:days(12),endsAt:days(13),archived:false,department:null,createdAt:days(-4)},
 {id:'event-3',title:'Academic office notice',description:'Check the workspace for updated semester information.',kind:'NOTICE',startsAt:days(0),endsAt:days(7),archived:false,department:null,createdAt:days(-1)}
];
const rooms=[{id:'room-1',hostelName:'North Residence',roomNumber:'A-201',capacity:3},{id:'room-2',hostelName:'North Residence',roomNumber:'A-202',capacity:2},{id:'room-3',hostelName:'South Residence',roomNumber:'B-104',capacity:4}];
const routes=[{id:'route-1',route:'Route 1',busNumber:'DEMO-01',driverName:'Demo driver',driverPhone:'0000000000',capacity:30},{id:'route-2',route:'Route 2',busNumber:'DEMO-02',driverName:'Demo driver 2',driverPhone:'0000000000',capacity:20}];
const hostel=[{id:'hostel-1',roomId:'room-1',student:students[0],studentId:students[0].id,hostelName:'North Residence',roomNumber:'A-201',checkIn:days(-50),status:'ACTIVE'}];
const transport=[{id:'transport-1',routeId:'route-1',student:students[0],studentId:students[0].id,route:'Route 1',pickupPoint:'Campus Gate',busNumber:'DEMO-01',driverName:'Demo driver',driverPhone:'0000000000'}];
let actor=null;
let qr=null;
const memorySession=()=>{try{return sessionStorage.getItem('edupulse-preview-role')}catch{return null}};
const writeSession=v=>{try{v?sessionStorage.setItem('edupulse-preview-role',v):sessionStorage.removeItem('edupulse-preview-role')}catch{}};
function fail(message,status=400){throw Object.assign(new Error(message),{status})}
function who(...roles){if(!actor)fail('Invalid session',401);if(roles.length&&!roles.includes(actor.role))fail('Forbidden',403);return actor.role}
function find(list,id){const row=list.find(r=>r.id===id);if(!row)fail('Record not found',404);return row}
function scopedStudents(){return students.filter(s=>actor.role==='ADMIN'||(['HOD','FACULTY'].includes(actor.role)&&s.department.id===department.id)||(actor.role==='STUDENT'&&s.userId===actor.id)||(actor.role==='PARENT'&&guardianLinks.some(g=>g.parentUserId===actor.id&&g.studentId===s.id&&g.isActive)))}
function scopedSubjects(current=true){const ids=scopedStudents().map(s=>s.id);return subjects.filter(s=>(!current||s.semester.isActive)&&(actor.role==='ADMIN'||(['FACULTY','HOD'].includes(actor.role)&&s.departmentId===department.id)||enrollments.some(e=>e.subjectId===s.id&&ids.includes(e.studentId)&&e.isActive)))}
const sVisible=s=>scopedStudents().some(x=>x.id===s.id);
const subjectVisible=s=>scopedSubjects(false).some(x=>x.id===s.id);
const ownStudent=()=>scopedStudents()[0]||fail('Student not found',404);
const perStudent=rows=>rows.filter(r=>r.student&&sVisible(r.student));
const academic=rows=>perStudent(rows).filter(r=>['STUDENT','PARENT'].includes(actor.role)||subjectVisible(r.subject));
const add=(list,fields)=>{const row={id:makeId(),createdAt:now(),...fields};list.unshift(row);return row};
const record=(action,entity,entityId)=>add(audits,{action,entity,entityId,user:publicUser(actor)});
const payload=data=>({success:true,data});
function page(rows,p,searchable=true){const limit=Math.max(1,Math.min(100,Number(p.limit)||25)),current=Math.max(1,Number(p.page)||1);let result=rows;const q=String(p.search||'').trim().toLowerCase();if(q&&searchable)result=result.filter(r=>JSON.stringify(r).toLowerCase().includes(q));return {...payload(result.slice((current-1)*limit,current*limit)),meta:{page:current,limit,total:result.length}}}
function login(actor){return payload({accessToken:'preview-only',user:publicUser(actor)})}
function markAttendance(b,studentId,status,via='MANUAL'){const student=find(students,studentId),subject=find(subjects,b.subjectId);if(!enrollments.some(e=>e.studentId===studentId&&e.subjectId===subject.id&&e.isActive))fail('Student not enrolled',404);let row=attendance.find(x=>x.studentId===studentId&&x.subjectId===subject.id&&x.date.slice(0,10)===b.date.slice(0,10)&&x.period===b.period);if(row){if(via==='MANUAL')Object.assign(row,{status,markedVia:via});return row}return add(attendance,{student,subject,studentId,subjectId:subject.id,status,date:b.date,period:b.period||1,markedVia:via})}
const moneyStatus={PENDING:['OVERDUE','PAID'],OVERDUE:['PENDING','PAID'],PAID:['REFUNDED'],REFUNDED:[]};
const loanStatus=l=>l.returnedAt?'RETURNED':l.dueDate.slice(0,10)<today()?'OVERDUE':'ACTIVE';
const showLoan=l=>({...l,status:loanStatus(l),book:{id:l.book.id,title:l.book.title,author:l.book.author},copy:l.copy});
const showBook=b=>({id:b.id,title:b.title,author:b.author,isbn:b.isbn,category:b.category,totalCopies:b.copies.length,availableCopies:b.copies.filter(c=>!loans.some(l=>l.copy.id===c.id&&!l.returnedAt)).length});
const occupancy=(type,row)=>{const occupied=type==='hostel'?hostel.filter(x=>x.roomId===row.id&&x.status==='ACTIVE').length:transport.filter(x=>x.routeId===row.id).length;return {...row,occupied,available:row.capacity-occupied}};
function createStudent(b){const dept=b.departmentId?find(departments,b.departmentId):departments.find(d=>d.code===b.departmentCode);if(!dept)fail('Department not found');if(users.some(u=>u.email.toLowerCase()===b.email.toLowerCase())||students.some(s=>s.rollNumber===b.rollNumber))fail('Duplicate email or roll number',409);const user=add(users,{email:b.email,firstName:b.firstName,lastName:b.lastName,role:'STUDENT',isActive:true,mustChangePassword:true,mfaEnabled:false});return add(students,{userId:user.id,user:publicUser(user),rollNumber:b.rollNumber,department:dept,semester:Number(b.semester)})}
function createAdmission(b){if(admissions.some(a=>a.email===b.email||a.rollNumber===b.rollNumber)||users.some(u=>u.email===b.email)||students.some(s=>s.rollNumber===b.rollNumber))fail('Duplicate email or roll number',409);const dept=departments.find(d=>d.code===b.departmentCode);if(!dept)fail('Unknown department');return add(admissions,{...b,department:dept,status:'PENDING'})}
function csvRows(csv){const out=[];let row=[],cell='',quoted=false;for(let i=0;i<csv.length;i++){const c=csv[i];if(c==='"'){if(quoted&&csv[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===','&&!quoted){row.push(cell);cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&csv[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))out.push(row);cell='';row=[]}else cell+=c}if(quoted)fail('Invalid quoted CSV');row.push(cell);if(row.some(x=>x.trim()))out.push(row);if(out.length<2||out.length>51)fail('Include a header and 1–50 rows.');const header=out.shift();return out.map((r,i)=>({...Object.fromEntries(header.map((k,j)=>[k.trim(),r[j]?.trim()||''])),row:i+2}))}
function previewCsv(csv){const parsed=csvRows(csv);const seen=new Set();const rows=parsed.map(({row,...r})=>{const errors=[];const missing=['firstName','lastName','email','rollNumber','departmentCode','semester','admissionYear','dob'].filter(k=>!r[k]);if(missing.length)errors.push('Missing '+missing.join(', '));if(!departments.some(d=>d.code===r.departmentCode))errors.push('Unknown department');if(!/^\S+@\S+\.\S+$/.test(r.email||''))errors.push('Invalid email');if(!Number.isInteger(Number(r.semester))||Number(r.semester)<1||Number(r.semester)>12)errors.push('Invalid semester');if(!/^\d{4}-\d{2}-\d{2}$/.test(r.dob||'')||!Number.isFinite(Date.parse(r.dob)))errors.push('Invalid birth date');if(seen.has(r.email)||seen.has(r.rollNumber)||admissions.some(a=>a.email===r.email||a.rollNumber===r.rollNumber)||users.some(u=>u.email===r.email)||students.some(s=>s.rollNumber===r.rollNumber))errors.push('Duplicate email or roll number');seen.add(r.email);seen.add(r.rollNumber);return {line:row,data:{...r,semester:Number(r.semester),admissionYear:Number(r.admissionYear)},errors}});return {rows,valid:rows.every(r=>r.errors.length===0),total:rows.length}}

function handle(method,path,p,b){
 if(path==='/auth/login'&&method==='post'){const user=accounts.find(a=>a.email===String(b.email).toLowerCase()&&a.password===b.password&&a.isActive);if(!user)fail('Use one of the fictional demo role buttons. Never enter real credentials.',401);actor=user;writeSession(user.id);return login(user)}
 if(path==='/auth/refresh-token'){actor=accounts.find(a=>a.id===memorySession()&&a.isActive)||null;if(!actor)fail('Invalid session',401);return login(actor)}
 who();
 if(path==='/auth/profile')return payload(publicUser(actor));
 if(['/auth/logout','/auth/logout-all'].includes(path)){actor=null;writeSession(null);return payload({})}
 if(path==='/auth/password'||path.startsWith('/auth/mfa/'))fail('Account security changes are disabled in this browser-only preview. Production uses the actual secure backend.',403);
 if(method==='get'){
  if(path==='/dashboard/summary'||path==='/dashboard'){const records=academic(attendance).filter(r=>['PRESENT','ABSENT','LATE','ONLINE'].includes(r.status));return payload({institutionTimezone:'Asia/Kolkata',counts:{students:scopedStudents().length,subjects:scopedSubjects().length,attendanceRecords:records.length,attendanceRate:records.length?Math.round(records.filter(r=>r.status!=='ABSENT').length/records.length*100):null}})}
  if(path==='/catalog/subjects')return page(scopedSubjects(actor.role!=='ADMIN'),p);
  if(path==='/students'){let list=scopedStudents();if(p.subjectId)list=list.filter(s=>enrollments.some(e=>e.studentId===s.id&&e.subjectId===p.subjectId&&e.isActive));return page(list,p)}
  if(path.startsWith('/students/'))return payload(find(scopedStudents(),path.split('/').at(-1)));
  if(path==='/attendance/eligibility')return payload({excused:leaves.filter(l=>l.student.id===p.studentId&&l.status==='APPROVED'&&l.startDate.slice(0,10)<=p.date&&l.endDate.slice(0,10)>=p.date&&['MEDICAL','DUTY'].includes(l.leaveType)).map(l=>l.leaveType)});
  if(path==='/insights'){const rows=academic(attendance);return page(scopedSubjects(false).map(s=>{const valid=rows.filter(r=>r.subject.id===s.id&&['PRESENT','ABSENT','LATE','ONLINE'].includes(r.status));const present=valid.filter(r=>r.status!=='ABSENT').length,rate=valid.length?Math.round(present/valid.length*100):null;return {...s,records:valid.length,present,rate,indicator:valid.length<5?'insufficient_data':rate<75?'review_attendance':'on_track'}}),p)}
  if(path.startsWith('/records/')){const kind=path.split('/').at(-1);const map={attendance:()=>academic(attendance),marks:()=>academic(marks),assignments:()=>assignments.filter(a=>scopedSubjects().some(s=>s.id===a.subject.id)&&(!p.upcoming||a.deadline>=now())),submissions:()=>{who('STUDENT','PARENT','FACULTY');return perStudent(submissions).filter(s=>actor.role!=='FACULTY'||subjectVisible(s.assignment.subject)).map(s=>actor.role==='PARENT'?{...s,content:undefined}:s)},timetable:()=>timetable.filter(t=>scopedSubjects().some(s=>s.id===t.subject.id)),notifications:()=>notifications.filter(n=>n.userId===actor.id),fees:()=>{who('ADMIN','PARENT','STUDENT');return perStudent(fees)},leaves:()=>{who('ADMIN','HOD','PARENT','STUDENT');return perStudent(leaves).map(l=>actor.role==='PARENT'?{...l,reason:undefined}:l)}};if(!map[kind])fail('Record type not found',404);return page(map[kind](),p)}
  if(path==='/discussions')return page(discussions.filter(d=>!d.archived&&subjectVisible(d.subject)).map(d=>({...d,_count:{replies:replies.filter(r=>r.discussionId===d.id).length}})),p)
  if(/^\/discussions\/[^/]+\/replies$/.test(path)){const d=find(discussions.filter(d=>!d.archived&&subjectVisible(d.subject)),path.split('/')[2]);return page(replies.filter(r=>r.discussionId===d.id),p)}
  if(path.startsWith('/admin/')){who('ADMIN');const catalog={departments,courses,semesters,subjects,faculty};if(path==='/admin/catalog')return payload(catalog);if(path.startsWith('/admin/catalog/options/')){const type=path.split('/').at(-1);if(!catalog[type])fail('Unknown catalogue',404);return page(catalog[type].filter(x=>!p.departmentId||x.departmentId===p.departmentId),p)}if(path==='/admin/users')return page(users.filter(u=>!p.role||u.role===p.role).map(publicUser),p);if(path==='/admin/audit')return page(audits,p)}
  if(path==='/services/library/books')return page(books.map(showBook),p);
  if(path==='/services/library/loans'){who('ADMIN','STUDENT','PARENT');return page(perStudent(loans).map(showLoan).filter(l=>!p.status||l.status===p.status),p)}
  if(path==='/services/requests'){return page(requests.filter(r=>actor.role==='ADMIN'||(actor.role==='HOD'&&(!r.student||sVisible(r.student)))||r.userId===actor.id).filter(r=>!p.status||r.status===p.status),p)}
  if(path==='/campus/events')return page(events.filter(e=>(!e.department||actor.role==='ADMIN'||e.department.id===department.id)&&(p.past==='true'||e.endsAt>=now())&&(p.archived==='true'||!e.archived)),p);
  if(path==='/admissions'){who('ADMIN');return page(admissions.filter(a=>!p.status||a.status===p.status),p)}
  if(path==='/services/hostel/rooms'){who('ADMIN');return page(rooms.map(r=>occupancy('hostel',r)),p)}
  if(path==='/services/transport/routes'){who('ADMIN');return page(routes.map(r=>occupancy('transport',r)),p)}
  if(path==='/services/hostel'||path==='/services/hostel/allocations'){who('ADMIN','STUDENT','PARENT');return page(perStudent(hostel),p)}
  if(path==='/services/transport'||path==='/services/transport/allocations'){who('ADMIN','STUDENT','PARENT');return page(perStudent(transport),p)}
 }
 const parts=path.split('/');
 if(path==='/auth/register'&&method==='post'){who('ADMIN');const result=createStudent(b);record('student.created','Student',result.id);return payload(result)}
 if(path==='/attendance'||path==='/attendance/batch'){who('FACULTY');if(!scopedSubjects().some(x=>x.id===b.subjectId))fail('Subject not assigned',404);const rows=b.records||[{studentId:b.studentId,status:b.status}];if(rows.some(r=>!enrollments.some(e=>e.studentId===r.studentId&&e.subjectId===b.subjectId&&e.isActive)))fail('Student not enrolled',404);const result=rows.map(r=>markAttendance(b,r.studentId,r.status));return payload(b.records?{count:result.length,records:result}:result[0])}
 if(path==='/attendance/code'){who('FACULTY');if(!scopedSubjects().some(s=>s.id===b.subjectId))fail('Subject not found',404);qr={...b,date:today(),code:makeId().replaceAll('-',''),expiresAt:new Date(Date.now()+120000).toISOString()};return payload(qr)}
 if(path==='/attendance/check-in'){who('STUDENT');if(!qr||b.code!==qr.code||Date.parse(qr.expiresAt)<=Date.now())fail('Attendance code invalid or expired');return payload(markAttendance(qr,ownStudent().id,'PRESENT','QR'))}
 if(path==='/academics/marks'){who('FACULTY');if(b.marks<0||b.totalMarks<=0||b.marks>b.totalMarks)fail('Marks outside allowed range');const student=find(scopedStudents(),b.studentId),subject=find(scopedSubjects(),b.subjectId);if(!enrollments.some(e=>e.studentId===student.id&&e.subjectId===subject.id&&e.isActive))fail('Student not enrolled');const old=marks.find(m=>m.studentId===student.id&&m.subjectId===subject.id&&m.assessmentName===b.assessmentName&&m.examType===b.examType);return payload(old?Object.assign(old,b):add(marks,{...b,student,subject}))}
 if(path==='/academics/assignments'){who('FACULTY');const subject=find(scopedSubjects(),b.subjectId);return payload(add(assignments,{...b,subject}))}
 if(parts[2]==='assignments'&&parts[4]==='submit'){who('STUDENT');const a=find(assignments,parts[3]),student=ownStudent();if(!scopedSubjects().some(s=>s.id===a.subject.id))fail('Assignment not available',404);if(submissions.some(s=>s.assignment.id===a.id&&s.student.id===student.id))fail('Already submitted',409);return payload(add(submissions,{assignment:a,student,content:b.content,submittedAt:now(),isLate:a.deadline<now(),marksObtained:null,feedback:null}))}
 if(parts[2]==='submissions'&&parts[4]==='grade'){who('FACULTY');const s=find(submissions.filter(s=>subjectVisible(s.assignment.subject)),parts[3]);if(b.marksObtained<0||b.marksObtained>s.assignment.maxMarks)fail('Marks outside allowed range');Object.assign(s,b);return payload(s)}
 if(path==='/leaves'){who('STUDENT');if(b.startDate>b.endDate)fail('Invalid date range');return payload(add(leaves,{...b,student:ownStudent(),status:'PENDING'}))}
 if(parts[1]==='leaves'){const l=find(perStudent(leaves),parts[2]);if(l.status!=='PENDING')fail('Already reviewed',409);if(parts[3]==='cancel'){who('STUDENT');l.status='CANCELLED'}else{who('ADMIN','HOD');l.status=b.status}return payload(l)}
 if(parts[1]==='dashboard'&&parts[2]==='notifications'){const n=find(notifications.filter(n=>n.userId===actor.id),parts[3]);n.isRead=true;return payload(n)}
 if(path==='/discussions'){who('STUDENT','FACULTY','HOD');return payload(add(discussions,{...b,subject:find(scopedSubjects(),b.subjectId),author:publicUser(actor),archived:false}))}
 if(parts[1]==='discussions'){const d=find(discussions.filter(d=>!d.archived&&subjectVisible(d.subject)),parts[2]);if(parts[3]==='replies'){who('STUDENT','FACULTY','HOD');return payload(add(replies,{discussionId:d.id,body:b.body,author:publicUser(actor)}))}if(parts[3]==='archive'){who('ADMIN','HOD','FACULTY');d.archived=true;return payload(d)}}
 if(parts[1]==='admin'){
  who('ADMIN');let result;
  if(path==='/admin/users'){if(users.some(u=>u.email===b.email))fail('Email already exists',409);const {password,...fields}=b;result=add(users,{...fields,isActive:true,mfaEnabled:false,mustChangePassword:true});if(b.role==='PARENT')guardianLinks.push({parentUserId:result.id,studentId:b.studentId,isActive:true});if(b.role==='FACULTY'||b.role==='HOD')faculty.push({id:makeId(),departmentId:b.departmentId,user:publicUser(result)})}
  else if(parts[2]==='users'){const u=find(users,parts[3]);if(u.role==='ADMIN')fail('Protected administrator',403);if(parts[4]==='status')u.isActive=b.isActive;else if(parts[4]==='reset-password')u.mustChangePassword=true;else if(parts[4]==='reset-mfa')fail('Authenticator changes disabled in preview',403);result=publicUser(u)}
  else if(path==='/admin/departments')result=add(departments,b);
  else if(path==='/admin/courses')result=add(courses,b);
  else if(path==='/admin/semesters')result=add(semesters,{...b,course:find(courses,b.courseId),isActive:true});
  else if(path==='/admin/subjects'){const semester=find(semesters,b.semesterId);result=add(subjects,{...b,semester,departmentId:semester.course.departmentId})}
  else if(path==='/admin/timetable'){const subject=find(subjects,b.subjectId);if(timetable.some(t=>t.dayOfWeek===b.dayOfWeek&&t.room===b.room&&t.startTime<b.endTime&&b.startTime<t.endTime))fail('Room schedule conflict',409);result=add(timetable,{...b,subject})}
  else if(path==='/admin/enrollments'){enrollments=enrollments.filter(e=>e.studentId!==b.studentId||e.subjectId!==b.subjectId);enrollments.push(b);result=b}
  else if(path==='/admin/guardians'){guardianLinks=guardianLinks.filter(g=>g.parentUserId!==b.parentUserId||g.studentId!==b.studentId);guardianLinks.push(b);result=b}
  else if(parts[2]==='students'&&parts[4]==='semester'){const s=find(students,parts[3]);s.semester=b.semester;enrollments=enrollments.map(e=>e.studentId===s.id&&find(subjects,e.subjectId).semester.semesterNo!==b.semester?{...e,isActive:false}:e);result=s}
  else if(parts[2]==='semesters'&&parts[4]==='status'){result=find(semesters,parts[3]);result.isActive=b.isActive}
  else if(path==='/admin/fees'){result=add(fees,{...b,student:find(students,b.studentId),status:'PENDING',ledgerEvents:[]})}
  else if(parts[2]==='fees'){result=find(fees,parts[3]);if(!moneyStatus[result.status]?.includes(b.status))fail('Invalid fee status transition');if(['PAID','REFUNDED'].includes(b.status)){if(!b.transactionId||fees.some(f=>f.ledgerEvents.some(e=>e.reference===b.transactionId)))fail('Unique verified transaction reference required');result.ledgerEvents.push({kind:b.status==='PAID'?'PAYMENT':'REFUND',reference:b.transactionId,createdAt:now()});if(b.status==='PAID')result.transactionId=b.transactionId}result.status=b.status}
  else fail('Action not simulated',404);
  record(path.split('/').slice(2).join('.'),'Preview',result?.id);return payload(result)
 }
 if(path==='/services/library/books'){who('ADMIN');if(books.some(x=>x.isbn&&x.isbn===b.isbn))fail('ISBN already in catalogue',409);if(b.copyCodes.some(code=>books.some(x=>x.copies.some(c=>c.code===code))))fail('Copy code already exists',409);return payload(showBook(add(books,{...b,copies:b.copyCodes.map(code=>({id:makeId(),code}))})))}
 if(parts[2]==='library'&&parts[3]==='books'&&parts[5]==='copies'){who('ADMIN');const book=find(books,parts[4]);if(b.copyCodes.some(code=>books.some(x=>x.copies.some(c=>c.code===code))))fail('Copy code already exists',409);book.copies.push(...b.copyCodes.map(code=>({id:makeId(),code})));return payload(showBook(book))}
 if(path==='/services/library/loans'){who('ADMIN');const book=find(books,b.bookId),student=find(students,b.studentId);const copy=book.copies.find(c=>!loans.some(l=>l.copy.id===c.id&&!l.returnedAt));if(!copy)fail('No copies available',409);return payload(showLoan(add(loans,{book,copy,student,dueDate:b.dueDate,checkedOutAt:now(),returnedAt:null})))}
 if(parts[2]==='library'&&parts[3]==='loans'&&parts[5]==='return'){who('ADMIN');const l=find(loans,parts[4]);if(l.returnedAt)fail('Already returned',409);l.returnedAt=now();return payload(showLoan(l))}
 if(path==='/services/requests'){who('STUDENT','FACULTY','HOD');const student=actor.role==='STUDENT'?ownStudent():null;return payload(add(requests,{...b,status:'PENDING',userId:actor.id,user:publicUser(actor),student,studentId:student?.id}))}
 if(parts[2]==='requests'){const r=find(requests,parts[3]);if(parts[4]==='cancel'){if(r.userId!==actor.id||r.status!=='PENDING')fail('Cannot cancel this request',403);r.status='CANCELLED'}else{who('ADMIN','HOD');if(actor.role==='HOD'&&(r.userId===actor.id||(r.student&&!sVisible(r.student))))fail('Request not found',404);Object.assign(r,b)}return payload(r)}
 if(path==='/campus/events'){who('ADMIN','HOD');if(b.startsAt>b.endsAt)fail('Event end must be after start');const d=actor.role==='HOD'?department:b.departmentId?find(departments,b.departmentId):null;return payload(add(events,{...b,department:d,archived:false}))}
 if(parts[1]==='campus'&&parts[2]==='events'&&parts[4]==='archive'){who('ADMIN','HOD');const event=find(events,parts[3]);if(actor.role==='HOD'&&event.department?.id!==department.id)fail('Event not found',404);event.archived=true;return payload(event)}
 if(path==='/admissions'){who('ADMIN');return payload(createAdmission(b))}
 if(path==='/admissions/import/preview'){who('ADMIN');return payload(previewCsv(b.csv))}
 if(path==='/admissions/import'){who('ADMIN');const result=previewCsv(b.csv);if(!result.valid)fail('Correct CSV validation errors first');const created=result.rows.map(r=>createAdmission(r.data));return payload({count:created.length,created:created.length,applications:created})}
 if(parts[1]==='admissions'&&parts[3]==='review'){who('ADMIN');const a=find(admissions,parts[2]);if(a.status!=='PENDING')fail('Already reviewed',409);if(b.decision==='APPROVED')a.studentId=createStudent(a).id;a.status=b.decision;a.reason=b.reason||null;a.reviewedAt=now();return payload(a)}
 if(path==='/services/hostel/rooms'){who('ADMIN');if(rooms.some(r=>r.hostelName===b.hostelName&&r.roomNumber===b.roomNumber))fail('Room already exists',409);return payload(occupancy('hostel',add(rooms,b)))}
 if(path==='/services/transport/routes'){who('ADMIN');if(routes.some(r=>r.busNumber===b.busNumber))fail('Bus already exists',409);return payload(occupancy('transport',add(routes,b)))}
 if(parts[1]==='services'&&['rooms','routes'].includes(parts[3])&&method==='patch'){who('ADMIN');const type=parts[2],r=find(type==='hostel'?rooms:routes,parts[4]);if(b.capacity<occupancy(type,r).occupied)fail('Capacity cannot be reduced below occupancy',409);r.capacity=b.capacity;return payload(occupancy(type,r))}
 if(path==='/services/hostel'){who('ADMIN');const room=find(rooms,b.roomId),student=find(students,b.studentId);if(hostel.some(x=>x.studentId===student.id&&x.status==='ACTIVE'))fail('Student already has an active room',409);if(occupancy('hostel',room).available<1)fail('Room is full',409);return payload(add(hostel,{roomId:room.id,student,studentId:student.id,hostelName:room.hostelName,roomNumber:room.roomNumber,checkIn:now(),checkOut:null,status:'ACTIVE'}))}
 if(parts[1]==='services'&&parts[2]==='hostel'&&parts[4]==='release'){who('ADMIN');const x=find(hostel,parts[3]);if(x.status!=='ACTIVE')fail('Room already released',409);x.status='RELEASED';x.checkOut=now();return payload(x)}
 if(path==='/services/transport'){who('ADMIN');const route=find(routes,b.routeId),student=find(students,b.studentId);if(transport.some(x=>x.studentId===student.id))fail('Student already has a route',409);if(occupancy('transport',route).available<1)fail('Route is full',409);return payload(add(transport,{routeId:route.id,student,studentId:student.id,route:route.route,busNumber:route.busNumber,pickupPoint:b.pickupPoint,driverName:route.driverName,driverPhone:route.driverPhone}))}
 if(parts[1]==='services'&&parts[2]==='transport'&&method==='delete'){who('ADMIN');const x=find(transport,parts[3]);transport.splice(transport.indexOf(x),1);return payload(x)}
 fail('This action is not available in the fictional preview.',404)
}
export async function previewAdapter(config){
 const path=String(config.url||'').split('?')[0];const params={...Object.fromEntries(new URLSearchParams(String(config.url||'').split('?')[1]||'')),...(config.params||{})};let body=config.data||{};if(typeof body==='string')try{body=JSON.parse(body)}catch{body={}};
 const resp=(status,data)=>({status,statusText:String(status),data:JSON.parse(JSON.stringify(data)),headers:{},config,request:{}});
 try{const result=handle(String(config.method||'get').toLowerCase(),path,params,body);return resp(200,result)}catch(e){const response=resp(e.status||500,{success:false,message:e.status?e.message:'Preview action failed. No live system was contacted.'});throw Object.assign(new Error(response.data.message),{config,response,isAxiosError:true})}
}
