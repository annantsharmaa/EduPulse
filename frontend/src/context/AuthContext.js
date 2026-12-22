import React,{createContext,useContext,useEffect,useState,useRef} from 'react';
import {useNavigate} from 'react-router-dom';
import {refreshSession,signIn,signOut,onSessionLost} from '../services/api';
const AuthContext=createContext(null);
export const useAuth=()=>useContext(AuthContext);
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[loading,setLoading]=useState(true);
  const navigate=useNavigate();const navigateRef=useRef(navigate);navigateRef.current=navigate;
  useEffect(()=>{
    localStorage.removeItem('token'); // retire legacy persisted bearer token
    let live=true;
    const unsub=onSessionLost(()=>{setUser(null);navigateRef.current('/',{replace:true});});
    refreshSession().then(profile=>{if(live)setUser(profile);}).catch(()=>{}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;unsub();};
  },[]);
  const login=async(email,password)=>{const profile=await signIn(email,password);setUser(profile);return profile;};
  const logout=async()=>{await signOut();setUser(null);navigate('/',{replace:true});};
  return <AuthContext.Provider value={{user,loading,login,logout}}>{children}</AuthContext.Provider>;
}
