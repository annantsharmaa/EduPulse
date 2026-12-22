import axios from 'axios';

const options={baseURL:'/api/v1',withCredentials:true,timeout:15000};
const authClient=axios.create(options);
export const api=axios.create(options);
let token=null,refreshing=null,epoch=0,identity=null;
let sessionLost=()=>{};
const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('edupulse-session'):null;
export const onSessionLost=callback=>{sessionLost=callback;return()=>{sessionLost=()=>{};};};
export const clearSession=()=>{epoch++;token=null;refreshing=null;identity=null;};
const changed=()=>Object.assign(new Error('Your session changed in another tab. Sign in again.'),{sessionChanged:true});
function invalidate(){clearSession();sessionLost();}
channel?.addEventListener('message',()=>invalidate());

export async function refreshSession(){
  if(refreshing)return refreshing;
  const version=epoch,expected=identity;
  const pending=authClient.post('/auth/refresh-token',{}).then(({data})=>{
    if(version!==epoch)throw changed();
    if(expected&&expected!==data.data.user.id){invalidate();throw changed();}
    identity=data.data.user.id;token=data.data.accessToken;
    return data.data.user;
  }).finally(()=>{if(refreshing===pending)refreshing=null;});
  refreshing=pending;return pending;
}
export async function signIn(email,password){
  if(refreshing)await refreshing.catch(()=>{});
  clearSession();const version=epoch;
  const {data}=await authClient.post('/auth/login',{email,password});
  if(version!==epoch)throw changed();
  token=data.data.accessToken;identity=data.data.user.id;channel?.postMessage('changed');return data.data.user;
}
export async function signOut(){
  await api.post('/auth/logout',{});
  invalidate();channel?.postMessage('changed');
}
export async function signOutAll(){await api.post('/auth/logout-all',{});invalidate();channel?.postMessage('changed');}
export async function changePassword(currentPassword,newPassword){
  await api.post('/auth/password',{currentPassword,newPassword});
  invalidate();channel?.postMessage('changed');
}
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
