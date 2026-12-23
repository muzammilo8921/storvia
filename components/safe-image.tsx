'use client';
import {useState} from 'react';

/** Image that can never render as broken alt text: a missing or failed
 *  src swaps to the local placeholder (or a caller-provided fallback).
 *  Product cards previously hotlinked external photos with no onError,
 *  so any unreachable host showed raw alt text on the storefront. */
export function SafeImage({src,fallback='/product-placeholder.webp',alt='',...rest}:
 {src?:string|null;fallback?:string;alt?:string}&React.ImgHTMLAttributes<HTMLImageElement>){
 const [failed,setFailed]=useState(false);
 const useFallback=!src||failed;
 return <img loading="lazy" decoding="async" {...rest} src={useFallback?fallback:src} alt={useFallback?'':alt}
  aria-hidden={useFallback||undefined}
  onError={()=>{if(!failed)setFailed(true)}}/>;
}
