import React,{useRef,useState,useEffect} from 'react';
export default function QRScanner({onCode}){
 const video=useRef(null),active=useRef(null),[error,setError]=useState(''),[running,setRunning]=useState(false);
 const stop=()=>{if(active.current){active.current.stopped=true;active.current.stream?.getTracks().forEach(t=>t.stop());active.current=null;}if(video.current)video.current.srcObject=null;setRunning(false);};
 useEffect(()=>()=>{if(active.current){active.current.stopped=true;active.current.stream?.getTracks().forEach(t=>t.stop());active.current=null;}},[]);
 const scan=async()=>{
  setError('');
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.BarcodeDetector){setError('Camera scanning is unavailable in this browser. Use a QR reader or enter the code manually.');return;}
  const session={stopped:false,stream:null};active.current=session;setRunning(true);
  try{
   const detector=new window.BarcodeDetector({formats:['qr_code']});
   session.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});
   if(session.stopped){session.stream.getTracks().forEach(t=>t.stop());return;}
   video.current.srcObject=session.stream;await video.current.play();
   const tick=async()=>{if(session.stopped)return;try{const codes=await detector.detect(video.current);const found=codes.find(c=>/^[A-Za-z0-9_-]{32}$/.test(c.rawValue));if(found){onCode(found.rawValue);stop();return;}}catch{}if(!session.stopped)setTimeout(tick,250);};
   tick();
  }catch{stop();setError('Camera permission or device unavailable. Enter the code manually.');}
 };
 return <div className="space-y-2"><button type="button" className="edu-secondary" onClick={running?stop:scan}>{running?'Stop camera':'Scan QR with camera'}</button><video ref={video} muted playsInline className={running?'w-full rounded-xl':'hidden'}/>{error&&<p role="status" className="text-xs text-slate-500">{error}</p>}</div>;
}
