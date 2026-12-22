import React from 'react';
import {Routes,Route,Navigate} from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import {AuthProvider,useAuth} from './context/AuthContext';
import {ThemeProvider} from './context/ThemeContext';
function ProtectedRoute({children}){
  const {user,loading}=useAuth();
  if(loading)return <main className="grid min-h-screen place-items-center text-slate-600 dark:text-slate-300">Loading EduPulse…</main>;
  return user?children:<Navigate to="/" replace/>;
}
function IndexRoute(){
  const {user,loading}=useAuth();
  if(loading)return <main className="grid min-h-screen place-items-center">Loading EduPulse…</main>;
  return user?<Navigate to="/dashboard" replace/>:<Login/>;
}
export default function App(){
  return <ThemeProvider><AuthProvider><div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    <Routes><Route path="/" element={<IndexRoute/>}/><Route path="/dashboard" element={<ProtectedRoute><Dashboard/></ProtectedRoute>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes>
  </div></AuthProvider></ThemeProvider>;
}
