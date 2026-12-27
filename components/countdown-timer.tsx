'use client';
import {useEffect,useState} from 'react';
import {countdownParts,countdownTarget,pad2} from '@/lib/countdown';
/**
 * Live ticking countdown (agent 60).
 * - variant "section": big day/hr/min/sec cells for the countdown section.
 * - variant "bar": compact inline timer for the Announcement Countdown app.
 * endsAt: ISO/datetime-local string from section settings or store settings.
 * evergreen: with no (or a past) endsAt, count to tonight midnight so the
 * app works the moment it is installed; rolls over daily.
 */
export function CountdownTimer({endsAt,evergreen=false,variant='section',expiredText='Offer khatam ho gayi hai',hideWhenExpired=false}:{
 endsAt?:string;evergreen?:boolean;variant?:'section'|'bar';
 expiredText?:string;hideWhenExpired?:boolean;
}){
 const [now,setNow]=useState<number|null>(null);
 // Perf: tick on a self-aligning timeout instead of a fixed 1s interval.
 // Each wake-up is scheduled for the exact moment the displayed second
 // flips (no drift, no skipped/doubled seconds), the timer pauses while
 // the tab is hidden (resuming instantly on return), and it stops for
 // good once a non-evergreen target has expired instead of re-rendering
 // the "expired" text every second forever.
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  const tick=()=>{
   if(timer)clearTimeout(timer);
   const n=Date.now();setNow(n);
   const target=countdownTarget({endsAt:typeof endsAt==='string'?endsAt:'',evergreen},n);
   if(target===null||target<=n)return; // nothing / expired: no more wakes
   if(document.hidden)return; // paused; visibilitychange resumes below
   timer=setTimeout(tick,((target-n)%1000)+1);
  };
  const onVis=()=>{if(!document.hidden)tick();};
  tick();
  document.addEventListener('visibilitychange',onVis);
  return ()=>{if(timer)clearTimeout(timer);document.removeEventListener('visibilitychange',onVis);};
 },[endsAt,evergreen]);
 const target=countdownTarget({endsAt:typeof endsAt==='string'?endsAt:'',evergreen},now??Date.now());
 if(target===null)return null;
 if(now===null)return variant==='bar'
  ?<span style={{fontVariantNumeric:'tabular-nums',fontWeight:800}}>--:--:--</span>
  :<div style={{fontSize:28,fontWeight:800,margin:'14px 0'}}>--:--:--</div>;
 const p=countdownParts(target-now);
 if(p.expired){
  if(hideWhenExpired)return null;
  return variant==='bar'
   ?<span style={{fontWeight:800}}>{expiredText}</span>
   :<div style={{fontSize:22,fontWeight:800,margin:'14px 0'}}>{expiredText}</div>;
 }
 if(variant==='bar'){
  const parts=[...(p.days>0?[`${p.days}d`]:[]),`${pad2(p.hours)}h`,`${pad2(p.minutes)}m`,`${pad2(p.seconds)}s`];
  return <span role="timer" aria-label={`Offer khatam honay mein ${p.days>0?`${p.days} din `:''}${p.hours} ghantay ${p.minutes} minute ${p.seconds} second baqi hain`}
   style={{fontVariantNumeric:'tabular-nums',fontWeight:800,whiteSpace:'nowrap'}}>{parts.join(' : ')}</span>;
 }
 const cell=(v:string,l:string)=><span key={l} style={{display:'inline-flex',flexDirection:'column',minWidth:64,flex:'0 1 80px',padding:'10px 6px',borderRadius:12,background:'rgba(17,24,39,.07)'}}>
  <b style={{fontSize:28,lineHeight:1,fontVariantNumeric:'tabular-nums'}}>{v}</b>
  <small style={{opacity:.8,textTransform:'uppercase',letterSpacing:.5,fontSize:11,whiteSpace:'nowrap'}}>{l}</small></span>;
 return <div className="row" role="timer" style={{justifyContent:'center',gap:10,margin:'16px 0',flexWrap:'wrap'}}>
  {p.days>0&&cell(String(p.days),'din')}{cell(pad2(p.hours),'ghantay')}{cell(pad2(p.minutes),'minute')}{cell(pad2(p.seconds),'second')}</div>;
}
/** Announcement Countdown app bar: message + live timer, optional link. */
export function CountdownBar({message,endsAt,evergreen,expiredText,link,background}:{
 message:string;endsAt?:string;evergreen?:boolean;expiredText?:string;link?:string;background?:string;
}){
 const inner=<>
  <span>{typeof message==='string'?message:''}</span>
  <CountdownTimer endsAt={endsAt} evergreen={evergreen} variant="bar" expiredText={expiredText}/>
 </>;
 const style:React.CSSProperties={background,display:'flex',alignItems:'center',justifyContent:'center',gap:12,flexWrap:'wrap',textAlign:'center'};
 return link
  ?<a className="announce" href={link} style={{...style,textDecoration:'none',color:'inherit'}}>{inner}</a>
  :<div className="announce" style={style} role="region" aria-label="Sale khatam honay ka waqt">{inner}</div>;
}
