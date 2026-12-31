'use client';
import {useEffect,useRef,useState} from 'react';

/** Store logo picker for signup/create-store (step 1): choose or drop an
 *  image, see it previewed exactly as the storefront header will show it,
 *  change/remove it. The File itself is held by the wizard and sent with
 *  POST /api/stores, which verifies + stores it durably and sets it as the
 *  store header logo. Optional — no logo = store name as text logo. */
export const LOGO_MAX_BYTES=5*1024*1024;
export const LOGO_ACCEPT='image/png,image/jpeg,image/webp,image/gif,image/avif';

export function StoreLogoPicker({file,onChange,storeName}:{file:File|null;onChange:(f:File|null)=>void;storeName:string}){
 const [preview,setPreview]=useState('');const [drag,setDrag]=useState(false);const [err,setErr]=useState('');
 const input=useRef<HTMLInputElement>(null);
 const uploadRef=useRef<HTMLButtonElement>(null);
 /* Parent swapping/removing the file left the old pick's error
    sitting over the new logo. */
 useEffect(()=>{setErr('')},[file]);
 useEffect(()=>{
  if(!file){setPreview('');if(input.current)input.current.value='';return}
  const url=URL.createObjectURL(file);setPreview(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 function pick(f:File|undefined){
  if(!f)return;
  const keep=file?' Purana logo hi rahega.':'';
  const extOk=/\.(png|jpe?g|webp|gif|avif)$/i.test(f.name);
  // Rejected pick stayed in the hidden input, so choosing the same
  // file again fired no change event and looked dead. Clear it.
  const reject=(msg:string)=>{setErr(msg+keep);if(input.current)input.current.value='';};
  if(!LOGO_ACCEPT.split(',').includes(f.type)&&!(!f.type&&extOk)){reject('Logo PNG, JPG, WebP, GIF ya AVIF image hona chahiye.');return}
  // A 0-byte "image" previewed as a broken box and only failed at
  // store creation, far from this picker (next83 probe).
  if(f.size===0){reject('Yeh file khaali hai — koi aur logo image chunein.');return}
  if(f.size>LOGO_MAX_BYTES){reject('Logo bohat bara hai — zyada se zyada 5 MB chalega.');return}
  setErr('');onChange(f);
 }
 return <div>
  <label id="ob-logo-label">Store ka logo <span style={{fontWeight:600,color:'#6b7a52'}}>(lazmi nahi)</span></label>
  <div role="group" aria-labelledby="ob-logo-label"
   onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)}
   onDrop={e=>{e.preventDefault();setDrag(false);
    /* Dropping 3 files silently kept the first — say one only. */
    if((e.dataTransfer.files?.length||0)>1){setErr('Ek hi logo drop karein — kuch change nahi hua.');return}
    pick(e.dataTransfer.files?.[0])}}
   style={{display:'flex',alignItems:'center',gap:16,flexWrap:'wrap',padding:16,borderRadius:20,
    background:'rgba(255,255,255,.72)',border:`1.5px ${drag?'solid #84cc16':'dashed #cfe3a3'}`,
    boxShadow:drag?'0 0 0 4px rgba(163,214,53,.3)':'none',transition:'border-color .2s,box-shadow .2s'}}>
   <div aria-hidden="true" style={{width:84,height:84,flex:'none',borderRadius:18,display:'grid',placeItems:'center',
     background:'rgba(255,255,255,.95)',border:'1px solid #e9f3d2',overflow:'hidden',padding:8,boxSizing:'border-box'}}>
    {preview
     ?<img src={preview} alt="" style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain',display:'block'}}/>
     :<span style={{fontSize:26,fontWeight:800,color:'#65a30d'}}>{(storeName.trim()[0]||'S').toUpperCase()}</span>}
   </div>
   <div style={{flex:1,minWidth:180}}>
    <b style={{display:'block',color:'#1a2e05',overflowWrap:'anywhere'}} title={file?file.name:undefined}>{file?(file.name.length>60?file.name.slice(0,57)+'…':file.name):'Apni store ka logo lagayein'}</b>
    <span style={{fontSize:13,color:'#6b7a52'}}>{file?'Yeh store ke header mein dikhega.':'PNG, JPG, WebP, GIF ya AVIF, 5 MB tak. Chhor bhi sakte hain — phir store ka naam hi logo hoga.'}</span>
    <div style={{display:'flex',gap:8,marginTop:10,flexWrap:'wrap'}}>
     <button type="button" ref={uploadRef} className="ob-ghost" style={{padding:'10px 18px',minHeight:52}} onClick={()=>input.current?.click()}>
      {file?'Logo badlein':'Logo upload karein'}</button>
     {file&&<button type="button" className="ob-ghost" style={{padding:'10px 18px',minHeight:52}}
      onClick={()=>{onChange(null);setErr('');if(input.current)input.current.value='';
       /* Hatayein unmounts itself: focus fell to <body>. */
       setTimeout(()=>uploadRef.current?.focus(),50);}}>Hatayein</button>}
    </div>
   </div>
   <input ref={input} type="file" accept={LOGO_ACCEPT} hidden aria-label="Store ka logo upload karein"
    onChange={e=>pick(e.target.files?.[0])}/>
  </div>
  {err&&<p className="ob-hint" id="ob-logo-error" role="alert" style={{color:'#b91c1c',fontWeight:700}}>{err}</p>}
 </div>;
}
