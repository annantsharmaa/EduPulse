import React,{useState} from 'react';

const icons={
 Overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 Attendance:'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2ZM8 15l2 2 5-5',
 Academics:'M12 3 2 8l10 5 10-5-10-5ZM6 10v7c4 3 8 3 12 0v-7M22 8v7',
 Leave:'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2ZM8 15h8',
 Directory:'M9 7a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM4 21v-2a8 8 0 0 1 16 0v2M3 3v18M21 3v18',
 Fees:'M4 4h16v16H4zM8 8h8M8 12h8M8 16h4',
 Administration:'M12 8a4 4 0 1 1 0 8 4 4 0 1 1 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2',
 Insights:'M3 3v18h18M7 16v-5M12 16V6M17 16v-8',
 Discussions:'M3 4h18v13H9l-6 4V4Zm5 5h8M8 13h5',
 Account:'M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7l-9-4ZM9 12l2 2 4-4',
 'ERP Workspace':'M4 8V4h16v4M3 8h18v12H3zM9 8v12M15 8v12M3 14h18',
 Refresh:'M20 9a8 8 0 1 0 1 7M16 9h4V5',
 Theme:'M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10Z',
 Logout:'M10 3H4v18h6M10 12h10m-4-4 4 4-4 4',
 Chevron:'M9 18l6-6-6-6',
 Menu:'M4 6h16M4 12h16M4 18h16',
 Close:'M6 6l12 12M18 6 6 18',
 Students:'M8 7a3 3 0 1 1 6 0 3 3 0 1 1-6 0ZM3 21v-2a8 8 0 0 1 16 0v2M18 6a3 3 0 0 1 0 6m2 3a6 6 0 0 1 2 6',
 Book:'M3 4h6a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H3zM21 4h-6a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h6z',
 Clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
 Chart:'M4 20V4m0 16h16M8 15l4-4 3 2 5-6'
};
export function Icon({name,className=''}){return <svg className={className} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]||icons.Overview}/></svg>;}
export function Brand({light=false}){return <div className={'erp-brand '+(light?'erp-brand-light':'')}><div className="erp-brand-mark" aria-hidden="true"><svg viewBox="0 0 36 36" fill="none"><path d="M6 12 18 6l12 6-12 6-12-6Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/><path d="M10 15v8c5.3 3.6 10.7 3.6 16 0v-8M30 12v9M6 28h5l2-3 3 5 3-3h11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></div><div><strong>EduPulse</strong><span>COLLEGE ERP</span></div></div>;}

const groups=[
 ['Workspace',['Overview','Insights']],
 ['Academics',['Attendance','Academics','Leave','Discussions']],
 ['Campus services',['Directory','Fees','Administration','ERP Workspace']],
 ['Settings',['Account']]
];
const descriptions={
 Overview:'Your at-a-glance information from the college workspace.',
 Attendance:'Review attendance records, class check-ins and daily attendance workflows.',
 Academics:'Assignments, marks, submissions and academic progress.',
 Leave:'Manage requests and view their current approval status.',
 Directory:'Find authorized student records and manage enrollment information.',
 Fees:'View or manage fee ledger records and verified payment status.',
 Administration:'Configure academic structure, accounts and security audit trails.',
 Insights:'Review attendance trends and recorded participation.',
 Discussions:'Connect with your authorized course community.',
 Account:'Manage your password, security and active sessions.',
 'ERP Workspace':'Access campus services and institution operations in one place.'
};
export function WorkspaceShell({user,roleLabel,tabs,tab,setTab,loading,reload,darkMode,toggleDarkMode,logout,children}){
 const [mobileNavOpen,setMobileNavOpen]=useState(false);
 const initials=[user.firstName,user.lastName].map(s=>s?.[0]||'').join('').toUpperCase();
 const choose=t=>{setTab(t);setMobileNavOpen(false);if(window.matchMedia('(max-width: 899px)').matches)requestAnimationFrame(()=>document.getElementById('workspace-content')?.scrollIntoView({block:'start'}));};
 return <div className="erp-shell">
  <a href="#workspace-content" className="erp-skip-link" onClick={e=>{e.preventDefault();const content=document.getElementById("workspace-content");content?.focus();content?.scrollIntoView({block:"start"});}}>Skip to workspace content</a>
  <aside className="erp-sidebar">
   <div className="erp-sidebar-brand"><Brand/><button type="button" className="erp-menu-toggle" aria-label={mobileNavOpen?'Close navigation':'Open navigation'} aria-expanded={mobileNavOpen} aria-controls="erp-nav" onClick={()=>setMobileNavOpen(v=>!v)}><Icon name={mobileNavOpen?'Close':'Menu'}/><span>Menu</span></button></div>
   <div className="erp-institution"><span className="erp-institution-icon" aria-hidden="true"><Icon name="Academics"/></span><div><strong>Academic workspace</strong><small>{roleLabel}</small></div></div>
   <nav id="erp-nav" aria-label="Workspace navigation" className={'erp-navigation '+(mobileNavOpen?'is-open':'')}>
    {groups.map(([label,items])=>{const visible=items.filter(t=>tabs.includes(t));return visible.length>0&&<div className="erp-nav-group" key={label}><p className="erp-nav-label">{label}</p><div className="erp-nav-links">{visible.map(t=><button key={t} type="button" className={'erp-nav-link '+(tab===t?'is-active':'')} aria-current={tab===t?'page':undefined} onClick={()=>choose(t)}><Icon name={t}/><span>{t}</span>{tab===t&&<span className="erp-active-dot" aria-hidden="true"/>}</button>)}</div></div>;})}
   </nav>
   <div className="erp-sidebar-foot"><span className="erp-secure-dot" aria-hidden="true"/>Role-scoped workspace</div>
  </aside>
  <div className="erp-main">
   <header className="erp-header"><div className="erp-header-context"><span>Workspace</span><Icon name="Chevron"/><strong>{tab}</strong></div><div className="erp-header-actions"><button type="button" className="erp-icon-button" aria-label="Toggle theme" title={darkMode?'Use light theme':'Use dark theme'} aria-pressed={darkMode} onClick={toggleDarkMode}><Icon name="Theme"/></button><div className="erp-profile"><span className="erp-avatar" aria-hidden="true">{initials||'EP'}</span><div><strong>{user.firstName} {user.lastName}</strong><small>{roleLabel}</small></div></div><button type="button" className="edu-secondary erp-signout" onClick={logout}><Icon name="Logout"/> <span>Sign out</span></button></div></header>
   <main id="workspace-content" className="erp-content" tabIndex={-1}>
    <div className="erp-page-heading"><div><p className="erp-eyebrow">{roleLabel} workspace</p><h1>{tab==='Overview'?'Welcome, '+user.firstName:tab}</h1><p>{descriptions[tab]}</p></div><button type="button" onClick={reload} disabled={loading} className="edu-secondary erp-refresh"><Icon name="Refresh"/>{loading?'Refreshing…':'Refresh'}</button></div>
    {children}
    <footer className="erp-footer"><Brand/><span>Academic information system · Access is scoped to your role.</span></footer>
   </main>
  </div>
 </div>;
}
export function OverviewCards({data,tabs,onNavigate}){
 const metrics=[['Scoped students',data.counts.students,'Students','violet'],['Subjects',data.counts.subjects,'Book','blue'],['Attendance records',data.counts.attendanceRecords,'Clock','amber'],['Attendance rate',data.counts.attendanceRate===null?'No data':data.counts.attendanceRate+'%','Chart','green']];
 const quick=[['Attendance','Attendance','View attendance and class activity'],['Academics','Academics','Manage academic records and assignments'],['ERP Workspace','ERP Workspace','Explore campus services']];
 return <>
 <div className="erp-welcome"><div><span className="erp-welcome-kicker"><span aria-hidden="true"/>WORKSPACE OVERVIEW</span><h2>Everything you need for the academic day.</h2><p>See current records and navigate directly to your institution’s learning and campus services.</p></div><div className="erp-welcome-art" aria-hidden="true"><div className="erp-orbit erp-orbit-one"/><div className="erp-orbit erp-orbit-two"/><Icon name="Academics"/></div></div>
 <div className="erp-metric-grid">{metrics.map(([label,value,icon,color])=><div className="erp-metric edu-card" key={label}><div className={'erp-metric-icon '+color}><Icon name={icon}/></div><p>{label}</p><strong>{value}</strong></div>)}</div>
 <section className="erp-quick-section" aria-label="Quick access"><div className="erp-subheading"><h2>Quick access</h2><span>Frequently used workspaces</span></div><div className="erp-quick-grid">{quick.filter(([tab])=>tabs.includes(tab)).map(([tab,title,description])=><button className="erp-quick-card edu-card" type="button" key={tab} onClick={()=>{onNavigate(tab);if(window.matchMedia('(max-width: 899px)').matches)requestAnimationFrame(()=>document.getElementById('workspace-content')?.scrollIntoView({block:'start'}));}} aria-label={'Open '+title+' workspace'}><span className="erp-quick-icon"><Icon name={tab}/></span><span><strong>{title}</strong><small>{description}</small></span><Icon name="Chevron" className="erp-quick-chevron"/></button>)}</div></section>
 </>;
}
