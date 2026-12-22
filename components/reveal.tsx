'use client';
import {useEffect,useRef,type CSSProperties,type ReactNode} from 'react';
/** Reveal-on-scroll wrapper (Agent 95). Usage:
 *  <Reveal>…</Reveal>  or  <Reveal delay={120} as="section" className="card">…</Reveal>
 *  Adds .is-in once visible (IntersectionObserver, unobserves after).
 *  Falls back to visible immediately if IO unavailable / reduced motion. */
export default function Reveal({children,delay=0,className='',as:Tag='div'}:{children:ReactNode;delay?:number;className?:string;as?:'div'|'section'|'article'|'li'}){
  const ref=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    const el=ref.current; if(!el) return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const show=()=>{el.classList.add('is-in');
      // --sv-delay would otherwise delay every later hover/focus
      // transition on this element forever; clear it once revealed.
      timer=setTimeout(()=>{el.style.transitionDelay='0ms';},delay+650);};
    if(typeof IntersectionObserver==='undefined'||window.matchMedia('(prefers-reduced-motion: reduce)').matches){show();return ()=>{if(timer)clearTimeout(timer);};}
    // threshold [0,.12]: a section taller than the viewport can never
    // reach 12% visible if it is >~8x viewport height, so it would stay
    // opacity:0 forever. Reveal tall elements as soon as they enter;
    // normal ones still wait for 12%.
    const io=new IntersectionObserver(([e])=>{
      const tall=e.boundingClientRect.height>window.innerHeight;
      if(e.isIntersecting&&(tall||e.intersectionRatio>=.12)){show();io.disconnect();}
    },{threshold:[0,.12],rootMargin:'0px 0px -8% 0px'});
    io.observe(el); return ()=>{io.disconnect();if(timer)clearTimeout(timer);};
  },[delay]);
  const style={'--sv-delay':`${delay}ms`} as CSSProperties;
  return <Tag ref={ref as never} className={`sv-reveal ${className}`.trim()} style={style}>{children}</Tag>;
}
