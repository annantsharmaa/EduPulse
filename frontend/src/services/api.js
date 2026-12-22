import axios from 'axios';

// Compile-time gated: production emits no adapter chunk and continues to use the server.
const options={baseURL:'/api/v1',withCredentials:true,timeout:15000,
 ...(import.meta.env.VITE_PREVIEW_MODE==='true'?{adapter:async config=>(await import('./preview')).previewAdapter(config)}:{})};
const authClient=axios.create(options);
export const api=axios.create(options);
let token=null,refreshing=null,epoch=0,identity=null;
let sessionLost=()=>{};
const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('edupulse-session'):null;
export const onSessionLost=callback=>{sessionLost=callback;return()=>{sessionLost=()=>{};};};
export const clearSession=()=>{epoch++;token=null;refreshing=null;identity=null;};
const changed=()=>Object.assign(new Error('Your session changed in another tab. Sign in again.'),{sessionChanged:true});
const cookieLock=fn=>typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('edupulse-auth-cookie',{mode:'exclusive'},fn):fn();
function invalidate(){clearSession();sessionLost();}
channel?.addEventListener('message',()=>invalidate());
export function completeSecurityChange(){invalidate();channel?.postMessage('changed');}

export async function refreshSession(){
 if(refreshing)return refreshing;
 const version=epoch,expected=identity;
 const pending=cookieLock(async()=>{
  if(version!==epoch)throw changed();
  const {data}=await authClient.post('/auth/refresh-token',{});
  if(version!==epoch)throw changed();
  if(expected&&expected!==data.data.user.id){invalidate();throw changed();}
  identity=data.data.user.id;token=data.data.accessToken;return data.data.user;
 }).finally(()=>{if(refreshing===pending)refreshing=null;});
 refreshing=pending;return pending;
}
async function signInRequest(path,payload){
 if(refreshing)await refreshing.catch(()=>{});
 clearSession();const version=epoch;
 return cookieLock(async()=>{
  if(version!==epoch)throw changed();
  const {data}=await authClient.post(path,payload);
  if(version!==epoch)throw changed();
  if(data.data.requiresMfa){channel?.postMessage('changed');return data.data;}
  token=data.data.accessToken;identity=data.data.user.id;channel?.postMessage('changed');return data.data.user;
 });
}
export const signIn=(email,password)=>signInRequest('/auth/login',{email,password});
export const verifySignIn=(challenge,code)=>signInRequest('/auth/mfa/verify',{challenge,code});

// Cookie-clearing requests use the same lock as login and refresh. Retry an
// expired access token outside the lock to avoid a nested lock deadlock.
export async function mutateSession(path,payload={}){
 const version=epoch,expected=identity;
 const send=()=>cookieLock(async()=>{
  if(version!==epoch||expected!==identity)throw changed();
  const {data}=await authClient.post(path,payload,{headers:token?{Authorization:'Bearer '+token}:{}});
  if(version!==epoch||expected!==identity)throw changed();
  return data;
 });
 try{return await send();}catch(e){
  if(e.response?.status!==401||version!==epoch||!['Invalid session','Invalid or expired token','Missing access token'].includes(e.response?.data?.message))throw e;
  await refreshSession();
  return send();
 }
}
export async function signOut(){await mutateSession('/auth/logout');completeSecurityChange();}
export async function signOutAll(){await mutateSession('/auth/logout-all');completeSecurityChange();}
export async function changePassword(currentPassword,newPassword){await mutateSession('/auth/password',{currentPassword,newPassword});completeSecurityChange();}
api.interceptors.request.use(config=>{
 if(config._sessionEpoch!==undefined&&config._sessionEpoch!==epoch)throw changed();
 config._sessionEpoch=epoch;
 if(token)config.headers.Authorization='Bearer '+token;
 return config;
});
api.interceptors.response.use(r=>{
 if(r.config._sessionEpoch!==epoch)throw changed();
 return r;
},async error=>{
 const config=error.config;
 if(config&&config._sessionEpoch!==epoch)throw changed();
 if(error.response?.status!==401||!config||config._retried)throw error;
 const version=epoch,expected=identity;config._retried=true;
 try{await refreshSession();}catch(e){if(version===epoch&&[401,403].includes(e.response?.status))invalidate();throw e;}
 if(version!==epoch||expected!==identity)throw changed();
 return api(config);
});
