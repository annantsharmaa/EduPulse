import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {AppError} from '../utils/error';

const plain=(n:number)=>z.string().trim().min(1).max(n).refine(s=>!/[\x00-\x1f\x7f]/.test(s),'Control characters are not allowed');
export const admissionSchema=z.object({
  firstName:plain(80),lastName:plain(80),email:z.string().trim().toLowerCase().email().max(254),
  rollNumber:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_.\/-]{0,49}$/,'Invalid roll number'),
  departmentCode:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_.-]{0,49}$/,'Invalid department code'),
  semester:z.number().int().min(1).max(12),admissionYear:z.number().int().min(2000).max(new Date().getFullYear()+1),
  dob:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&new Date(s)<new Date(),'Invalid birth date'),
  batch:plain(100).optional()
}).strict();
export type Candidate=z.infer<typeof admissionSchema>;
export type PreviewRow={line:number,data?:Candidate,errors:string[]};
export const selectAdmission={id:true,email:true,rollNumber:true,firstName:true,lastName:true,departmentId:true,department:{select:{code:true,name:true}},semester:true,admissionYear:true,dob:true,batch:true,status:true,reviewedAt:true,rejectionReason:true,studentId:true,createdAt:true,updatedAt:true} satisfies Prisma.AdmissionApplicationSelect;
type Admission=Prisma.AdmissionApplicationGetPayload<{select:typeof selectAdmission}>;
export const publicAdmission=({department,...r}:Admission)=>({...r,departmentCode:department.code,departmentName:department.name,dob:r.dob.toISOString().slice(0,10)});

// Parses comma-separated records with RFC 4180 quoted fields, escaped quotes and CRLF.
// No automatic type coercion, delimiter guessing, or permissive malformed quotes.
export function csvRows(raw:string):PreviewRow[]{
  if(Buffer.byteLength(raw,'utf8')>100*1024)throw new AppError('CSV exceeds 100KB',400);
  raw=raw.replace(/^\uFEFF/,'');
  const records:{line:number,values:string[]}[]=[];
  let fields:string[]=[],value='',state:'start'|'unquoted'|'quoted'|'closed'='start',line=1,startLine=1;
  const pushField=()=>{fields.push(value);value='';state='start';};
  const pushRow=()=>{
    pushField();
    if(fields.length!==1||fields[0].trim()!=='')records.push({line:startLine,values:fields});
    fields=[];
    if(records.length>51)throw new AppError('CSV contains more than 50 data rows',400);
  };
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(state==='quoted'){
      if(c==='"'){if(raw[i+1]==='"'){value+='"';i++;}else state='closed';}
      else {value+=c;if(c==='\n')line++;}
      continue;
    }
    if(c===','){pushField();continue;}
    if(c==='\n'||c==='\r'){
      if(c==='\r'&&raw[i+1]==='\n')i++;
      pushRow();line++;startLine=line;continue;
    }
    if(state==='closed'||(state==='unquoted'&&c==='"'))throw new AppError('Malformed CSV quotes at line '+line,400);
    if(c==='"'&&state==='start'){state='quoted';continue;}
    state='unquoted';value+=c;
  }
  if(state==='quoted')throw new AppError('Unclosed CSV quote at line '+startLine,400);
  if(fields.length||value||state==='closed')pushRow();
  const header=records.shift()?.values.map(v=>v.trim());
  const required=['firstName','lastName','email','rollNumber','departmentCode','semester','admissionYear','dob'];
  if(!header||!(header.length===8||header.length===9)||required.some((v,i)=>header[i]!==v)||(header.length===9&&header[8]!=='batch'))throw new AppError('CSV header must be '+required.join(',')+'[,batch]',400);
  if(!records.length)throw new AppError('CSV has no data rows',400);
  return records.map(({line,values})=>{
    if(values.length!==header.length)return {line,errors:['Wrong number of columns']};
    const [firstName,lastName,email,rollNumber,departmentCode,semester,admissionYear,dob,batch]=values;
    const parsed=admissionSchema.safeParse({firstName,lastName,email,rollNumber,departmentCode,
      semester:/^\d+$/.test(semester.trim())?Number(semester):NaN,admissionYear:/^\d+$/.test(admissionYear.trim())?Number(admissionYear):NaN,dob:dob.trim(),...(batch?.trim()?{batch}:{})});
    if(!parsed.success)return {line,errors:parsed.error.issues.map(i=>i.path.join('.')+': '+i.message)};
    return {line,data:parsed.data,errors:[]};
  });
}
export async function validateCandidates(db:Prisma.TransactionClient,rows:PreviewRow[]){
  const candidates=rows.flatMap(r=>r.data?[r.data]:[]);
  if(!candidates.length)return {rows,departments:new Map<string,string>()};
  const emails=candidates.map(c=>c.email),rolls=candidates.map(c=>c.rollNumber),codes=candidates.map(c=>c.departmentCode);
  const [departments,users,students,applications]=await Promise.all([
    db.department.findMany({where:{code:{in:codes}},select:{id:true,code:true}}),
    db.user.findMany({where:{email:{in:emails,mode:'insensitive'}},select:{email:true}}),
    db.student.findMany({where:{rollNumber:{in:rolls,mode:'insensitive'}},select:{rollNumber:true}}),
    db.admissionApplication.findMany({where:{OR:[{email:{in:emails}},{rollNumber:{in:rolls}}]},select:{email:true,rollNumber:true}})
  ]);
  const departmentMap=new Map(departments.map(d=>[d.code,d.id]));
  const usedEmail=new Set([...users.map(u=>u.email.toLowerCase()),...applications.map(a=>a.email)]);
  const usedRoll=new Set([...students.map(s=>s.rollNumber.toUpperCase()),...applications.map(a=>a.rollNumber)]);
  for(const row of rows){
    const c=row.data;if(!c)continue;
    if(!departmentMap.has(c.departmentCode))row.errors.push('Unknown department code');
    if(usedEmail.has(c.email))row.errors.push('Email already registered or staged');
    if(usedRoll.has(c.rollNumber))row.errors.push('Roll number already registered or staged');
    if(emails.filter(e=>e===c.email).length>1)row.errors.push('Duplicate email in batch');
    if(rolls.filter(r=>r===c.rollNumber).length>1)row.errors.push('Duplicate roll number in batch');
  }
  return {rows,departments:departmentMap};
}
export function candidateWrite(c:Candidate,departmentId:string,createdBy:string){
  const {departmentCode,dob,...rest}=c;
  return {...rest,departmentId,dob:new Date(dob),createdBy};
}
