import axios from 'axios';

const options={baseURL:process.env.REACT_APP_API_URL || '/api/v1',withCredentials:true,timeout:15000};
const authClient=axios.create(options);
export const api=axios.create(options);
let token=null,refreshing=null,epoch=0;
let sessionLost=()=>{};
export const onSessionLost=callback=>{sessionLost=callback;return()=>{sessionLost=()=>{};};};
export const clearSession=()=>{epoch++;token=null;refreshing=null;};

export async function refreshSession(){
  if(refreshing)return refreshing;
  const version=epoch;
  const pending=authClient.post('/auth/refresh-token',{}).then(({data})=>{
    if(version!==epoch)throw new Error('Session changed');
    token=data.data.accessToken;
    return data.data.user;
  }).finally(()=>{if(refreshing===pending)refreshing=null;});
  refreshing=pending;return pending;
}
export async function signIn(email,password){
  // Wait for an in-flight cookie rotation before creating a replacement session.
  if(refreshing)await refreshing.catch(()=>{});
  clearSession();
  const {data}=await authClient.post('/auth/login',{email,password});
  token=data.data.accessToken;return data.data.user;
}
export async function signOut(){
  await api.post('/auth/logout',{});
  clearSession();
}
api.interceptors.request.use(config=>{
  if(token)config.headers.Authorization='Bearer '+token;
  return config;
});
api.interceptors.response.use(r=>r,async error=>{
  const config=error.config;
  if(error.response?.status!==401||!config||config._retried)throw error;
  config._retried=true;
  try{await refreshSession();}catch(e){clearSession();sessionLost();throw e;}
  return api(config);
});
