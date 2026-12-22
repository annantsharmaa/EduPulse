import React,{createContext,useContext,useEffect,useState,useRef,useCallback} from 'react';
import {useNavigate} from 'react-router-dom';
import {refreshSession,signIn,verifySignIn,signOut,onSessionLost,changePassword,signOutAll} from '../services/api';
const AuthContext=createContext(null);
export const useAuth=()=>useContext(AuthContext);
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[loading,setLoading]=useState(true),[connectionError,setConnectionError]=useState(false);
  const navigate=useNavigate(),navigateRef=useRef(navigate),generation=useRef(0);navigateRef.current=navigate;
  const restore=useCallback(async()=>{
    const g=++generation.current;setLoading(true);setConnectionError(false);
    try{const profile=await refreshSession();if(g===generation.current)setUser(profile);}
    catch(e){if(g===generation.current){setUser(null);if(![401,403].includes(e.response?.status)&&!e.sessionChanged)setConnectionError(true);}}
    finally{if(g===generation.current)setLoading(false);}
  },[]);
  useEffect(()=>{
    localStorage.removeItem('token');
    const unsub=onSessionLost(()=>{generation.current++;setLoading(false);setConnectionError(false);setUser(null);navigateRef.current('/',{replace:true});});
    restore();return()=>{generation.current++;unsub();};
  },[restore]);
  const login=async(email,password)=>{generation.current++;const profile=await signIn(email,password);if(!profile.requiresMfa)setUser(profile);setConnectionError(false);return profile;};
  const verifyMfa=async(challenge,code)=>{generation.current++;const profile=await verifySignIn(challenge,code);setUser(profile);setConnectionError(false);return profile;};
  const logout=async()=>{await signOut();setUser(null);navigate('/',{replace:true});};
  const logoutAll=async()=>{await signOutAll();setUser(null);navigate('/',{replace:true});};
  const updatePassword=async(current,replacement)=>{await changePassword(current,replacement);setUser(null);navigate('/',{replace:true});};
  return <AuthContext.Provider value={{user,loading,connectionError,restore,login,verifyMfa,logout,logoutAll,updatePassword}}>{children}</AuthContext.Provider>;
}
