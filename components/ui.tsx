
import Link from 'next/link';
export function Logo({dark=false}:{dark?:boolean}){
 return <Link href="/" className="logo" aria-label="Storvia home" style={dark?{color:'#fff'}:{}}><img src="/logo-96.webp" alt="" width={40} height={40} decoding="async"/><span>Storvia</span></Link>
}
const paths:any={
 chart:'M4 20V10M10 20V4M16 20v-8M22 20H2', box:'M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8',
 layers:'M12 2l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 17l9 5 9-5', cart:'M3 3h2l2.5 12h11L21 7H6M9 21a1 1 0 100-2 1 1 0 000 2zM18 21a1 1 0 100-2 1 1 0 000 2z',
 users:'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
 tag:'M20 12l-8 8-9-9V4h7l10 8zM7 7h.01', gift:'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z',
 mail:'M4 4h16v16H4zM22 6l-10 7L2 6', file:'M14 2H6v20h12V8zM14 2v6h6M9 13h6M9 17h6',
 palette:'M12 22a10 10 0 110-20 10 10 0 010 20zM7 10h.01M12 7h.01M17 10h.01', gear:'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
 shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', star:'M12 2l3 6.5 7 .8-5.2 4.7 1.4 7L12 17.8 5.8 21l1.4-7L2 9.3l7-.8L12 2z',
 globe:'M12 22a10 10 0 100-20 10 10 0 000 20zM2 12h20M12 2a15 15 0 010 20 15 15 0 010-20z', zap:'M13 2L3 14h7l-1 8 10-12h-7l1-8z',
};
export function Icon({name,size=20}:{name:string,size?:number}){
 return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]||paths.box}/></svg>
}
export function Stars({n}:{n:number}){const r=Math.max(0,Math.min(5,Math.round(n)));return <span className="stars" role="img" aria-label={`Rated ${r} out of 5 stars`}><span aria-hidden="true">{'★'.repeat(r)}{'☆'.repeat(5-r)}</span></span>}
