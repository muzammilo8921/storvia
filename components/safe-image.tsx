'use client';
import {useEffect,useState} from 'react';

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
function localSrcSet(src:string){
 return WIDTHS.map(w=>`/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75 ${w}w`).join(', ');
}
export function SafeImage({src,fallback='/product-placeholder.webp',alt='',...rest}:
 {src?:string|null;fallback?:string;alt?:string}&React.ImgHTMLAttributes<HTMLImageElement>){
 const [failed,setFailed]=useState(false);
 // A new src (variant/gallery change) must get its own chance: previously
 // one broken image pinned the fallback for every later src in this slot.
 useEffect(()=>{setFailed(false)},[src]);
 const useFallback=!src||failed;
 const effective=useFallback?fallback:src;
 const isLocal=typeof effective==='string'&&effective.startsWith('/')&&!effective.startsWith('//');
 // Only auto-size when the caller tells us the display size (sizes /
 // width) or it is an eager hero (full-bleed by construction); a lazy
 // thumbnail with no size hint keeps its plain src.
 const autoSizes=rest.sizes??(rest.loading==='eager'?'100vw'
  :typeof rest.width==='number'&&rest.width>=384?'(max-width:640px) 100vw, 800px':undefined);
 // Optimizer cannot serve SVG (disabled by default) and would flatten GIFs:
 // those keep their plain src instead of a srcSet that 400s / loses animation.
 const optimizable=isLocal&&!/\.(svg|gif|ico)(\?|$)/i.test(effective as string);
 const srcSet=!rest.srcSet&&optimizable&&autoSizes?localSrcSet(effective as string):rest.srcSet;
 return <img loading="lazy" decoding="async" {...rest} src={effective} alt={useFallback?'':alt}
  srcSet={srcSet} sizes={srcSet?autoSizes:rest.sizes}
  aria-hidden={useFallback||undefined}
  onError={e=>{rest.onError?.(e);if(!failed)setFailed(true)}}/>;
}
