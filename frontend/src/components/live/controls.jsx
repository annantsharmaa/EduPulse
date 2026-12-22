import React,{useEffect,useState} from 'react';
import {api} from '../../services/api';
export function Section({title,description,children}){return <section className="edu-card"><h2 className="text-xl font-bold tracking-tight">{title}</h2>{description&&<p className="text-sm text-slate-500 mt-1 mb-4">{description}</p>}<div className="mt-4">{children}</div></section>;}
export function Field({label,value,onChange,type='text',...props}){return <label className="edu-label block">{label}<input aria-label={label} className="edu-input mt-2" required type={type} value={value} onChange={e=>onChange(e.target.value)} {...props}/></label>;}
export function Select({label,value,onChange,options,required=true}){return <label className="edu-label block">{label}<select aria-label={label} required={required} className="edu-input mt-2" value={value} onChange={e=>onChange(e.target.value,e.target.selectedOptions[0]?.textContent)}><option value="">Select {label.toLowerCase()}</option>{options.map(([id,text])=><option key={id} value={id}>{text}</option>)}</select></label>;}
export function Action({children,onSubmit,button='Save',disabled=false}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(null);
 const submit=async e=>{e.preventDefault();setBusy(true);setMessage(null);try{setMessage({ok:true,text:await onSubmit()||'Saved successfully.'});}catch(e){setMessage({ok:false,text:e.response?.data?.message||e.message||'Request failed.'});}finally{setBusy(false);}};
 return <form onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="space-y-4 min-w-0">{children}<button disabled={busy||disabled} className="edu-primary">{busy?'Working…':button}</button></fieldset>{message&&<p role={message.ok?'status':'alert'} className={message.ok?'text-sm text-emerald-700 dark:text-emerald-300':'text-sm text-rose-700 dark:text-rose-300'}>{message.text}</p>}</form>;
}
export function Table({columns,rows,empty='No records available.'}){
 if(!rows.length)return <p className="text-sm text-slate-500 p-6 text-center">{empty}</p>;
 return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase tracking-wide text-slate-500 bg-slate-50 dark:bg-slate-800"><tr>{columns.map(([label])=><th key={label} scope="col" className="p-3 whitespace-nowrap">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row,i)=><tr key={row.id||i}>{columns.map(([label,value])=><td key={label} className="p-3 align-top">{value(row)}</td>)}</tr>)}</tbody></table></div>;
}
export function usePage(path,params={},revision=0){
 const [search,setSearch]=useState(''),[page,setPage]=useState(1),[total,setTotal]=useState(0),[items,setItems]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const query=JSON.stringify(params);
 useEffect(()=>{
  if(!path){setItems([]);setTotal(0);setLoading(false);setError('');return;}
  const controller=new AbortController();setLoading(true);setError('');
  const timer=setTimeout(()=>api.get(path,{params:{...JSON.parse(query),search,page,limit:25},signal:controller.signal}).then(r=>{if(!controller.signal.aborted){setItems(r.data.data);setTotal(r.data.meta.total);}}).catch(e=>{if(!controller.signal.aborted)setError(e.response?.data?.message||'Unable to load records.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);}),search?200:0);
  return()=>{clearTimeout(timer);controller.abort();};
 },[path,query,search,page,revision]);
 return {items,loading,error,total,page,setPage,search,setSearch:v=>{setSearch(v);setPage(1);}};
}
function Pager({state}){return <div className="flex items-center justify-between gap-2 text-xs mt-2"><button type="button" className="edu-secondary" disabled={state.loading||state.page===1} onClick={()=>state.setPage(p=>p-1)}>Previous</button><span>Page {state.page} · {state.total} records</span><button type="button" className="edu-secondary" disabled={state.loading||state.page*25>=state.total} onClick={()=>state.setPage(p=>p+1)}>Next</button></div>;}
export function RemoteSelect({label,value,onChange,path,params={},format,disabled=false,revision=0}){
 const state=usePage(disabled?null:path,params,revision),[chosen,setChosen]=useState(null);
 const options=state.items.map(x=>[x.id,format(x),x]);
 if(value&&chosen?.[0]===value&&!options.some(x=>x[0]===value))options.unshift(chosen);
 return <div className="space-y-2"><input aria-label={'Search '+label.toLowerCase()} placeholder={'Search '+label.toLowerCase()} className="edu-input" value={state.search} disabled={disabled} onChange={e=>state.setSearch(e.target.value)}/>
 <Select label={label} value={value} onChange={(id,name)=>{const row=options.find(x=>x[0]===id);setChosen(row||null);onChange(id,name,row?.[2]);}} options={options} required={!disabled}/>
 {state.loading&&<p role="status" className="text-xs text-slate-500">Loading…</p>}{state.error&&<p role="alert" className="text-xs text-red-600">{state.error}</p>}<Pager state={state}/></div>;
}
function downloadRows(path,columns,rows){
 const cell=v=>{let text=['string','number','boolean'].includes(typeof v)?String(v):'';if(/^[\t\r\n ]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
 const lines=[columns.map(([label])=>cell(label)).join(','),...rows.map(r=>columns.map(([,render])=>cell(render(r))).join(','))];
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=(path.split('/').at(-1)||'records')+'-page.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function PagedTable({path,columns,revision,searchable=false,params={},exportable=true}){
 const state=usePage(path,params,revision);
 return <>{searchable&&<input className="edu-input mb-3" aria-label="Search records" placeholder="Search…" value={state.search} onChange={e=>state.setSearch(e.target.value)}/>}
 {state.error&&<p role="alert" className="text-rose-600 text-sm">{state.error}<button type="button" className="edu-secondary ml-2" onClick={()=>state.setPage(1)}>First page</button></p>}
 {state.loading&&<p role="status" className="text-sm text-slate-500 mb-2">Loading records…</p>}
 <Table rows={state.items} columns={columns}/><Pager state={state}/>{exportable&&state.items.length>0&&<button type="button" className="edu-secondary mt-3" onClick={()=>downloadRows(path,columns,state.items)}>Export visible page (CSV)</button>}</>;
}
