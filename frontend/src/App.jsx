import React,{lazy,Suspense} from 'react';
import {Routes,Route,Navigate} from 'react-router-dom';
import Login from './pages/Login';
const Dashboard=lazy(()=>import('./pages/Dashboard'));
import {AuthProvider,useAuth} from './context/AuthContext';
import {ThemeProvider} from './context/ThemeContext';
function SessionState(){
  const {connectionError,restore}=useAuth();
  return <main className="grid min-h-screen place-items-center px-5"><section className="edu-card max-w-sm text-center">
    {connectionError?<><h1 className="text-lg font-bold">Connection interrupted</h1><p className="text-sm text-slate-500 mt-2">EduPulse could not reach the server. Your session has not been deliberately signed out.</p><button className="edu-primary mt-4" onClick={restore}>Retry connection</button></>:<p role="status">Loading EduPulse…</p>}
  </section></main>;
}
function ProtectedRoute({children}){
  const {user,loading,connectionError}=useAuth();
  if(loading||connectionError)return <SessionState/>;
  return user?children:<Navigate to="/" replace/>;
}
function IndexRoute(){
  const {user,loading,connectionError}=useAuth();
  if(loading||connectionError)return <SessionState/>;
  return user?<Navigate to="/dashboard" replace/>:<Login/>;
}
export default function App(){
  return <ThemeProvider><AuthProvider><div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    {import.meta.env.VITE_PREVIEW_MODE==='true'&&<div className="erp-demo-banner" role="note">INTERACTIVE PREVIEW · Temporary fictional data in your browser · No live college system, real users or real credentials</div>}
    <Routes><Route path="/" element={<IndexRoute/>}/><Route path="/dashboard" element={<ProtectedRoute><Suspense fallback={<SessionState/>}><Dashboard/></Suspense></ProtectedRoute>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes>
  </div></AuthProvider></ThemeProvider>;
}
