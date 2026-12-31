'use client';
import {useEffect,useRef,useState} from 'react';

/** Image that can never render as broken alt text: a missing or failed
 *  src swaps to the local placeholder (or a caller-provided fallback).
 *  Product cards previously hotlinked external photos with no onError,
 *  so any unreachable host showed raw alt text on the storefront.
 *
 *  Responsive: LOCAL images (public/, e.g. /themes/*.webp hero at
 *  1280w/60-103KB) get a srcSet through Next's image optimizer so a
 *  360px phone downloads the 384w variant, not the full file. Widths
 *  must exist in next.config images.deviceSizes/imageSizes or the
 *  optimizer 400s. Remote merchant URLs are left untouched on purpose:
 *  remotePatterns is empty so /_next/image cannot be used as an SSRF
 *  fetch proxy (see next.config.mjs). */
const WIDTHS=[384,640,828,1080];
// dec29-next71: javascript:/empty/corrupt src and a broken fallback both
// rendered as a broken-image icon with alt text. Only web/local/data-
// image/blob sources may render; the last resort is an inline SVG that
// cannot fail to load.
const INLINE_PLACEHOLDER='data:image/svg+xml;utf8,'+encodeURIComponent(
 '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#f3f4f6"/></svg>');
const saneSrc=(v:unknown):string=>{
 if(typeof v!=='string')return '';
 const s=v.trim();
 if(!s)return '';
 if(s.startsWith('/')&&!s.startsWith('//')&&!s.startsWith('/\\'))return s; // dec30-next81 /\\evil protocol-relative
 if(/^https?:\/\//i.test(s))return s;
 if(/^data:image\//i.test(s)||/^blob:/i.test(s))return s;
 return '';
};
function localSrcSet(src:string){
 return WIDTHS.map(w=>`/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${w}w`).join(', ');
}
export function SafeImage({src,fallback='/product-placeholder.webp',alt='',...rest}:
 {src?:string|null;fallback?:string;alt?:string}&React.ImgHTMLAttributes<HTMLImageElement>){
 const [failed,setFailed]=useState(0);
 const cleanSrc=saneSrc(src);
 const cleanFallback=saneSrc(fallback)||'/product-placeholder.webp';
 // A new src (variant/gallery change) must get its own chance: previously
 // one broken image pinned the fallback for every later src in this slot.
 useEffect(()=>{setFailed(0)},[src]);
 // dec29-next71: an image that broke before hydration never fires
 // React onError — check the mounted node once.
 const imgRef=useRef<HTMLImageElement|null>(null);
 useEffect(()=>{const el=imgRef.current;
  if(el&&cleanSrc&&el.complete&&el.naturalWidth===0)setFailed(f=>Math.max(f,1));
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const useFallback=!cleanSrc||failed>0;
 const effective=!cleanSrc||failed>=2?INLINE_PLACEHOLDER
  :failed===1?cleanFallback:cleanSrc;
 const isLocal=typeof effective==='string'&&effective.startsWith('/')&&!effective.startsWith('//');
 // Only auto-size when the caller tells us the display size (sizes /
 // width) or it is an eager hero (full-bleed by construction); a lazy
 // thumbnail with no size hint keeps its plain src.
 const autoSizes=rest.sizes??(rest.loading==='eager'?'100vw'
  :typeof rest.width==='number'&&rest.width>=384?'(max-width:640px) 100vw, 800px':undefined);
 // Optimizer cannot serve SVG (disabled by default) and would flatten GIFs:
 // those keep their plain src instead of a srcSet that 400s / loses animation.
 const optimizable=isLocal&&!/\.(svg|gif|ico)(\?|$)/i.test(effective as string);
 const callerSrcSet=typeof rest.srcSet==='string'&&!/javascript:|data:|\\|\/\//i.test(rest.srcSet)?rest.srcSet:undefined; // dec30-next81 //evil srcSet
 const srcSet=!callerSrcSet&&optimizable&&autoSizes&&!useFallback?localSrcSet(effective as string):(useFallback?undefined:callerSrcSet);
 return <img ref={imgRef} loading="lazy" decoding="async" {...rest} src={effective} alt={useFallback?'':(typeof alt==='string'?alt:'')}
  srcSet={srcSet} sizes={srcSet?autoSizes:rest.sizes}
  aria-hidden={useFallback||undefined}
  onError={e=>{rest.onError?.(e);setFailed(f=>Math.min(2,f+1))}}/>;
}
