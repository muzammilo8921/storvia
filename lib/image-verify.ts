// Structural image verification for uploads (jan uploads spec + parity C11/C12).
// Magic bytes alone accept truncated files and polyglots (valid header +
// appended payload). Here every format is walked to its terminator, trailing
// bytes quarantine the file, dimensions are capped (decompression bombs), and
// metadata that can carry script/location (EXIF, XMP, text/comment chunks)
// is stripped before storage. Pure + dependency-free so it is unit-testable.
import {sniffImageType,type SniffedImage} from './product-images';

export const MAX_IMAGE_DIMENSION=12000;
export const MAX_IMAGE_PIXELS=40_000_000; // 40 MP

export type VerifiedImage={ok:true;sniffed:SniffedImage;width:number;height:number;bytes:Uint8Array;stripped:string[]};
export type QuarantinedImage={ok:false;quarantine:true;reason:string;sniffed:SniffedImage|null};
export type ImageVerification=VerifiedImage|QuarantinedImage;

const bad=(reason:string,sniffed:SniffedImage|null=null):QuarantinedImage=>({ok:false,quarantine:true,reason,sniffed});
function dimsOk(w:number,h:number):string|null{
 if(!w||!h)return 'Image has no readable dimensions.';
 if(w>MAX_IMAGE_DIMENSION||h>MAX_IMAGE_DIMENSION)return `Image dimensions are too large (max ${MAX_IMAGE_DIMENSION}px per side).`;
 if(w*h>MAX_IMAGE_PIXELS)return 'Image has too many pixels (max 40 megapixels). Resize it and upload again.';
 return null;
}
const u16be=(b:Uint8Array,i:number)=>(b[i]<<8)|b[i+1];
const u32be=(b:Uint8Array,i:number)=>((b[i]*0x1000000)+(b[i+1]<<16)+(b[i+2]<<8)+b[i+3])>>>0;
const u16le=(b:Uint8Array,i:number)=>b[i]|(b[i+1]<<8);
const u24le=(b:Uint8Array,i:number)=>b[i]|(b[i+1]<<8)|(b[i+2]<<16);
const u32le=(b:Uint8Array,i:number)=>(b[i]|(b[i+1]<<8)|(b[i+2]<<16)|(b[i+3]<<24))>>>0;
const ascii=(b:Uint8Array,i:number,n:number)=>String.fromCharCode(...b.subarray(i,i+n));
function concat(parts:Uint8Array[]):Uint8Array{
 const out=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let o=0;
 for(const p of parts){out.set(p,o);o+=p.length}return out;
}
// PNG CRC-32 (IEEE), table built once.
const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(b:Uint8Array,start:number,end:number):number{
 let c=0xffffffff;for(let i=start;i<end;i++)c=CRC_TABLE[(c^b[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0;
}

function verifyPng(b:Uint8Array,sniffed:SniffedImage):ImageVerification{
 const keep:Uint8Array[]=[b.subarray(0,8)];const stripped:string[]=[];
 let i=8,width=0,height=0,sawIdat=false,sawIend=false,first=true;
 while(i<b.length){
  if(i+12>b.length)return bad('PNG file is truncated.',sniffed);
  const len=u32be(b,i),type=ascii(b,i+4,4),end=i+12+len;
  if(len>0x7fffffff||end>b.length)return bad('PNG file is truncated or corrupt.',sniffed);
  if(crc32(b,i+4,i+8+len)!==u32be(b,i+8+len))return bad(`PNG chunk ${type} failed its checksum.`,sniffed);
  if(first&&type!=='IHDR')return bad('PNG is missing its header chunk.',sniffed);
  first=false;
  if(type==='IHDR'){if(len!==13||width)return bad('PNG header is corrupt.',sniffed);width=u32be(b,i+8);height=u32be(b,i+12)} // second IHDR could re-declare small dims over a huge first frame
  if(type==='IDAT')sawIdat=true;
  // dec30-next89: keep-list, not strip-list. Unknown ancillary chunks,
  // iCCP (profile name + compressed profile) and sPLT (palette name)
  // were kept verbatim — an arbitrary-payload/GPS carrier inside a
  // "cleaned" public image. Only structural/colour chunks survive;
  // APNG acTL/fcTL/fdAT are structural animation frames.
  if(['IHDR','PLTE','tRNS','IDAT','IEND','gAMA','cHRM','sRGB','sBIT','bKGD','hIST','pHYs','acTL','fcTL','fdAT'].includes(type))
   keep.push(b.subarray(i,end));
  else stripped.push(type);
  i=end;
  if(type==='IEND'){sawIend=true;break}
 }
 if(!sawIend||!sawIdat)return bad('PNG file is incomplete (missing image data or end marker).',sniffed);
 if(i!==b.length)return bad('File has extra data after the PNG image (possible polyglot).',sniffed);
 const d=dimsOk(width,height);if(d)return bad(d,sniffed);
 return{ok:true,sniffed,width,height,bytes:concat(keep),stripped};
}

function verifyJpeg(b:Uint8Array,sniffed:SniffedImage):ImageVerification{
 const keep:Uint8Array[]=[b.subarray(0,2)];const stripped:string[]=[];
 let i=2,width=0,height=0,sawSof=false,sawSos=false;
 while(i<b.length){
  if(b[i]!==0xff)return bad('JPEG file is corrupt.',sniffed);
  let marker=b[i+1];
  while(marker===0xff){i++;marker=b[i+1]} // fill bytes
  if(marker===0xd9){ // EOI
   if(!sawSof||!sawSos)return bad('JPEG file is incomplete.',sniffed);
   if(i+2!==b.length)return bad('File has extra data after the JPEG image (possible polyglot).',sniffed);
   keep.push(b.subarray(i,i+2));
   const d=dimsOk(width,height);if(d)return bad(d,sniffed);
   return{ok:true,sniffed,width,height,bytes:concat(keep),stripped};
  }
  if(marker===0x01||(marker>=0xd0&&marker<=0xd8)){keep.push(b.subarray(i,i+2));i+=2;continue} // standalone
  if(i+4>b.length)return bad('JPEG file is truncated.',sniffed);
  const len=u16be(b,i+2);if(len<2||i+2+len>b.length)return bad('JPEG file is truncated.',sniffed);
  const segEnd=i+2+len;
  if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc){
   if(len<7)return bad('JPEG frame header is corrupt.',sniffed);
   height=Math.max(height,u16be(b,i+5));width=Math.max(width,u16be(b,i+7));sawSof=true; // max across SOFs: a later small SOF must not hide a huge first frame
  }
  if(marker===0xda){ // SOS: entropy data until next real marker (FF00 = stuffed, FFD0-D7 = restart)
   sawSos=true;keep.push(b.subarray(i,segEnd));
   let j=segEnd;
   while(j<b.length-1){
    if(b[j]!==0xff){j++;continue}
    const m=b[j+1];
    if(m===0x00||(m>=0xd0&&m<=0xd7)){j+=2;continue}
    break;
   }
   keep.push(b.subarray(segEnd,j));i=j;continue;
  }
  // Strip comments and every APPn metadata segment: EXIF/XMP (APP1),
  // Photoshop IRB (APP13), Ducky (APP12) etc. can carry GPS/location
  // or script and must never reach storage (DB or Blob).
  // dec30-next89: the three formerly-kept APPn are exact-shape only.
  // APP0 JFIF with a thumbnail (dims > 0 or trailing bytes) embeds a
  // whole second JPEG whose own EXIF was never walked; APP2 ICC is a
  // profile payload; a non-Adobe APP14 is arbitrary bytes. A clean
  // JFIF header (no thumbnail) and the exact Adobe transform segment
  // are structural and stay.
  const seg=b.subarray(i+4,segEnd);
  const jfifClean=marker===0xe0&&seg.length===14
   &&ascii(seg,0,5)==='JFIF\0'&&seg[12]===0&&seg[13]===0;
  const adobeClean=marker===0xee&&seg.length===12&&ascii(seg,0,5)==='Adobe';
  if(marker===0xfe||(marker>=0xe0&&marker<=0xef&&!jfifClean&&!adobeClean))
   stripped.push(marker===0xfe?'COM':`APP${marker-0xe0}`);
  else keep.push(b.subarray(i,segEnd));
  i=segEnd;
 }
 return bad('JPEG file is incomplete (no end marker).',sniffed);
}

function verifyGif(b:Uint8Array,sniffed:SniffedImage):ImageVerification{
 if(b.length<14)return bad('GIF file is truncated.',sniffed);
 const width=u16le(b,6),height=u16le(b,8),packed=b[10];
 const d=dimsOk(width,height);if(d)return bad(d,sniffed);
 let i=13;if(packed&0x80)i+=3*(2<<((packed&0x07)));
 const keep:Uint8Array[]=[b.subarray(0,i)];const stripped:string[]=[];
 const subBlocks=(start:number):number=>{let j=start;while(j<b.length){const n=b[j];j++;if(n===0)return j;j+=n;if(j>b.length)return -1}return -1};
 let sawImage=false;
 while(i<b.length){
  const kind=b[i];
  if(kind===0x3b){ // trailer must be the last byte
   if(!sawImage)return bad('GIF has no image frame.',sniffed);
   if(i+1!==b.length)return bad('File has extra data after the GIF image (possible polyglot).',sniffed);
   keep.push(b.subarray(i,i+1));
   return{ok:true,sniffed,width,height,bytes:concat(keep),stripped};
  }
  if(kind===0x21){ // extension: label + sub-blocks
   if(i+2>b.length)return bad('GIF file is truncated.',sniffed);
   const end=subBlocks(i+2);if(end<0)return bad('GIF file is truncated.',sniffed);
   const label=b[i+1];
   // Keep only graphic-control (0xF9) and the looping application ids;
   // comments (0xFE), plain text (0x01) and other application extensions
   // (XMP 'XMP DataXMP', ICC, EXIF payloads) are stripped fail-closed.
   // dec30-next89: exact shapes only — a fat GCE sub-block or a
   // NETSCAPE id followed by arbitrary sub-blocks was kept verbatim
   // as a payload carrier. Real GCE is one 4-byte block; the loop
   // extension is the 11-byte id + one 3-byte [1,lo,hi] block.
   const appId=label===0xff&&i+14<=b.length?ascii(b,i+3,11):'';
   const gceClean=label===0xf9&&end-i===8&&b[i+2]===4&&b[i+7]===0;
   const loopClean=(appId==='NETSCAPE2.0'||appId==='ANIMEXTS1.0')
    &&b[i+2]===11&&end-i===19&&b[i+14]===3&&b[i+15]===1&&b[i+18]===0;
   if(gceClean||loopClean)keep.push(b.subarray(i,end));
   else stripped.push(label===0xfe?'comment':`ext-${label.toString(16)}`);
   i=end;continue;
  }
  if(kind===0x2c){ // image descriptor
   if(i+10>b.length)return bad('GIF file is truncated.',sniffed);
   const ip=b[i+9];let j=i+10;if(ip&0x80)j+=3*(2<<((ip&0x07)));
   // Frame dims can exceed the logical screen dims the cap checked.
   const fd=dimsOk(Math.max(width,u16le(b,i+5)),Math.max(height,u16le(b,i+7)));if(fd)return bad(fd,sniffed);
   if(j>=b.length)return bad('GIF file is truncated.',sniffed);
   const end=subBlocks(j+1);if(end<0)return bad('GIF file is truncated.',sniffed); // +1 = LZW min code size
   keep.push(b.subarray(i,end));sawImage=true;i=end;continue;
  }
  return bad('GIF file is corrupt.',sniffed);
 }
 return bad('GIF file is incomplete (no trailer).',sniffed);
}

function verifyWebp(b:Uint8Array,sniffed:SniffedImage):ImageVerification{
 if(b.length<21||u32le(b,4)+8!==b.length)return bad('WebP file size does not match its header (truncated or extra data).',sniffed);
 const keep:Uint8Array[]=[];const stripped:string[]=[];
 let i=12,width=0,height=0,sawImage=false;
 while(i+8<=b.length){
  const type=ascii(b,i,4),len=u32le(b,i+4),end=i+8+len+(len%2);
  if(end>b.length)return bad('WebP file is truncated.',sniffed);
  if(type==='VP8X'&&len>=10){width=Math.max(width,u24le(b,i+8+4)+1);height=Math.max(height,u24le(b,i+8+7)+1); // max: canvas/frame mismatch must not hide huge frame dims
   const chunk=Uint8Array.from(b.subarray(i,end));chunk[8]&=~0x2c;keep.push(chunk); // clear ICC/EXIF/XMP flags (dec30-next89: ICC bit too)
  }else if(type==='VP8 '&&len>=10){width=Math.max(width,u16le(b,i+8+6)&0x3fff);height=Math.max(height,u16le(b,i+8+8)&0x3fff);sawImage=true;keep.push(b.subarray(i,end))}
  else if(type==='VP8L'&&len>=5){const v=u32le(b,i+8+1);width=Math.max(width,(v&0x3fff)+1);height=Math.max(height,((v>>14)&0x3fff)+1);sawImage=true;keep.push(b.subarray(i,end))}
  else if(type==='ANMF'){sawImage=true;if(len>=16){width=Math.max(width,u24le(b,i+8+6)+1);height=Math.max(height,u24le(b,i+8+9)+1)}keep.push(b.subarray(i,end))} // animated frame dims were never capped
  else if(type==='ANIM'||type==='ALPH'){keep.push(b.subarray(i,end))}
  // dec30-next89: keep-list — ICCP and unknown chunks were kept
  // verbatim (payload carrier); only structural chunks survive.
  else stripped.push(type.trim());
  i=end;
 }
 if(i!==b.length||!sawImage)return bad('WebP file is incomplete.',sniffed);
 const d=dimsOk(width,height);if(d)return bad(d,sniffed);
 const body=concat(keep);const out=new Uint8Array(12+body.length);
 out.set(b.subarray(0,12));out.set(body,12);
 const riffSize=out.length-8;
 out[4]=riffSize&0xff;out[5]=(riffSize>>8)&0xff;out[6]=(riffSize>>16)&0xff;out[7]=(riffSize>>24)&0xff;
 return{ok:true,sniffed,width,height,bytes:out,stripped};
}

function verifyAvif(b:Uint8Array,sniffed:SniffedImage):ImageVerification{
 // Walk top-level ISO-BMFF boxes; dimensions from the ispe box inside meta.
 let i=0,width=0,height=0,sawMeta=false,sawMdat=false,metaStart=-1,metaEnd=-1;
 const keep:Uint8Array[]=[];const stripped:string[]=[];
 while(i+8<=b.length){
  let len=u32be(b,i);const type=ascii(b,i+4,4);let header=8;
  if(len===1){if(i+16>b.length)return bad('AVIF file is truncated.',sniffed);len=Number((BigInt(u32be(b,i+8))<<32n)|BigInt(u32be(b,i+12)));header=16}
  else if(len===0)len=b.length-i;
  if(len<header||i+len>b.length)return bad('AVIF file is truncated or has extra data.',sniffed);
  if(type==='meta'){sawMeta=true;metaStart=i;metaEnd=i+len}
  if(type==='mdat')sawMdat=true;
  // dec30-next89: free/skip are padding boxes — dropped, never a
  // payload stash in the served file. uuid (user data) and loci
  // (location) cannot be stripped from inside meta here, so their
  // presence anywhere refuses the file below.
  if(type==='free'||type==='skip')stripped.push(type);
  else keep.push(b.subarray(i,i+len));
  i+=len;
 }
 if(i!==b.length||!sawMeta||!sawMdat)return bad('AVIF file is incomplete.',sniffed);
 // AVIF metadata boxes cannot be stripped structurally here, and Blob
 // uploads are served from the CDN with no serve-time re-check: an AVIF
 // carrying an Exif/XMP item is refused outright (fail closed) rather
 // than stored with possible GPS/location data.
 // dec30-next89: case-insensitive — a lowercase 'exif' item type (and
 // uuid/loci boxes) sailed past the exact-case search.
 const latin=Buffer.from(b).toString('latin1').toLowerCase();
 if(latin.includes('exif')||latin.includes('application/rdf+xml')||latin.includes('<x:xmpmeta')
  ||latin.includes('uuid')||latin.includes('loci'))
  return bad('This AVIF carries EXIF/XMP metadata that cannot be stripped safely. Remove metadata or upload JPG/PNG/WebP instead.',sniffed);
 // ispe only inside meta, max across items: a fake small ispe planted
 // in a free/mdat box before meta previously satisfied the dimension
 // cap while the real (huge) frame dims sat in meta unread.
 for(let j=metaStart;j>=0&&j+20<=metaEnd;j++){
  if(ascii(b,j+4,4)==='ispe'&&u32be(b,j)>=20&&j+u32be(b,j)<=metaEnd){
   width=Math.max(width,u32be(b,j+12));height=Math.max(height,u32be(b,j+16));}
 }
 const d=dimsOk(width,height);if(d)return bad(d,sniffed);
 return{ok:true,sniffed,width,height,bytes:concat(keep),stripped};
}

/** Verify + clean an uploaded image. Anything structurally wrong is
 *  quarantined (never served), never silently accepted or "fixed". */
export function verifyImage(bytes:Uint8Array):ImageVerification{
 const sniffed=sniffImageType(bytes);
 if(!sniffed)return bad('Only PNG, JPG, WebP, GIF or AVIF images can be uploaded.');
 try{
  switch(sniffed.ext){
   case 'png':return verifyPng(bytes,sniffed);
   case 'jpg':return verifyJpeg(bytes,sniffed);
   case 'gif':return verifyGif(bytes,sniffed);
   case 'webp':return verifyWebp(bytes,sniffed);
   case 'avif':return verifyAvif(bytes,sniffed);
   default:return bad('Unsupported image type.',sniffed);
  }
 }catch{return bad('Image file could not be verified. Re-export it and upload again.',sniffed)}
}
