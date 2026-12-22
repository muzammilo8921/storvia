import React from 'react';
/** Blog helpers (agent 076): pure, no schema change. Body is plain text with
 * markdown-lite: #/## / ### headings (anchored, TOC-ready), "- " and
 * "1. " lists, "> " quotes, --- dividers, **bold**, *italic*, `code`,
 * [text](https://…) links. Everything renders as React nodes,
 * never raw HTML, so merchant text cannot inject markup. */
export type BlogPostLike={title:string;slug:string;excerpt:string;body:string;image:string;createdAt:Date|string};
export const stripMd=(s:string)=>String(s||'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[*#>`]/g,'').replace(/\s+/g,' ').trim();
export const autoExcerpt=(p:Pick<BlogPostLike,'excerpt'|'body'>,max=160)=>{
 const src=stripMd(p.excerpt||p.body); if(src.length<=max)return src;
 const cut=src.slice(0,max); const sp=cut.lastIndexOf(' '); return (sp>60?cut.slice(0,sp):cut)+'…';
};
export const readingMinutes=(body:string)=>Math.max(1,Math.round(stripMd(body).split(/\s+/).filter(Boolean).length/200));
export const postDate=(d:Date|string)=>new Date(d).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});
export function filterPosts<T extends BlogPostLike>(posts:T[],q:string):T[]{
 const needle=q.trim().toLowerCase(); if(!needle)return posts;
 return posts.filter(p=>[p.title,p.excerpt,p.body].some(f=>String(f||'').toLowerCase().includes(needle)));
}
export function paginate<T>(items:T[],page:number,perPage=9){
 const totalPages=Math.max(1,Math.ceil(items.length/perPage));
 const p=Math.min(Math.max(1,Math.floor(page)||1),totalPages);
 return {items:items.slice((p-1)*perPage,p*perPage),page:p,totalPages,total:items.length};
}
/** Related = other published posts sharing a title word first, then newest. */
export function relatedPosts<T extends BlogPostLike>(posts:T[],current:T,limit=3):T[]{
 const words=new Set(stripMd(current.title).toLowerCase().split(/\W+/).filter(w=>w.length>3));
 const score=(p:T)=>stripMd(p.title+' '+p.excerpt).toLowerCase().split(/\W+/).filter(w=>words.has(w)).length;
 return posts.filter(p=>p.slug!==current.slug)
  .sort((a,b)=>score(b)-score(a)||+new Date(b.createdAt)-+new Date(a.createdAt)).slice(0,limit);
}
function inline(text:string,keyPrefix:string):React.ReactNode[]{
 const out:React.ReactNode[]=[]; const re=/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
 let last=0,m:RegExpExecArray|null,i=0;
 while((m=re.exec(text))){
  if(m.index>last)out.push(text.slice(last,m.index));
  if(m[1])out.push(<a key={keyPrefix+i++} href={m[2]} target="_blank" rel="noopener noreferrer" style={{textDecoration:'underline'}}>{m[1]}</a>);
  else if(m[3])out.push(<strong key={keyPrefix+i++}>{m[3]}</strong>);
  else if(m[4])out.push(<em key={keyPrefix+i++}>{m[4]}</em>);
  else out.push(<code key={keyPrefix+i++} style={{background:'rgba(255,255,255,.65)',border:'1px solid rgba(15,23,42,.12)',borderRadius:6,padding:'1px 6px',fontSize:'.92em'}}>{m[5]}</code>);
  last=m.index+m[0].length;
 }
 if(last<text.length)out.push(text.slice(last));
 return out;
}
/** Stable heading anchors shared by renderBlogBody and the post-page TOC.
 * Duplicate heading text gets -2, -3… so ids stay unique within a post. */
const headingId=(text:string,seen:Map<string,number>)=>{
 const base='h-'+(stripMd(text).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'section');
 const n=(seen.get(base)||0)+1;seen.set(base,n);return n===1?base:`${base}-${n}`;
};
export type BlogHeading={level:2|3;text:string;id:string};
export function extractHeadings(body:string):BlogHeading[]{
 const seen=new Map<string,number>();const out:BlogHeading[]=[];
 for(const raw of String(body||'').split(/\r?\n/)){const line=raw.trim();
  const m=line.match(/^(#{1,3})\s+(.+)$/);if(!m)continue;
  const text=stripMd(m[2]);const id=headingId(m[2],seen); /* always consume, matching render */
  if(text)out.push({level:m[1].length===3?3:2,text,id});
 }
 return out;
}
export function renderBlogBody(body:string):React.ReactNode{
 const lines=String(body||'').split(/\r?\n/); const blocks:React.ReactNode[]=[]; let list:string[]=[]; let ordered=false; let para:string[]=[];
 const seen=new Map<string,number>();
 const flushList=()=>{if(list.length){const items=list;const Tag=ordered?'ol':'ul';
  blocks.push(<Tag key={'u'+blocks.length} style={{lineHeight:1.8,paddingLeft:22}}>{items.map((t,i)=><li key={i}>{inline(t,'li'+i+'-')}</li>)}</Tag>);list=[];}};
 const flushPara=()=>{if(para.length){const t=para.join(' ');blocks.push(<p key={'p'+blocks.length} style={{lineHeight:1.8,margin:'14px 0'}}>{inline(t,'p'+blocks.length+'-')}</p>);para=[];}};
 const heading=(level:2|3,text:string)=>{flushList();flushPara();const id=headingId(text,seen);const Tag=level===3?'h3':'h2';
  blocks.push(<Tag key={'h'+blocks.length} id={id} style={{margin:level===3?'22px 0 8px':'26px 0 8px',scrollMarginTop:96}}>{inline(text,'h-')}
   <a href={'#'+id} aria-label={`Link to section: ${stripMd(text)}`} style={{marginLeft:8,opacity:.45,textDecoration:'none',fontWeight:400}}>#</a></Tag>);};
 for(const raw of lines){const line=raw.trim();
  if(!line){flushList();flushPara();continue;}
  if(line.startsWith('### '))heading(3,line.slice(4));
  else if(line.startsWith('## '))heading(2,line.slice(3));
  else if(line.startsWith('# '))heading(2,line.slice(2)); /* page already has the post-title h1 */
  else if(/^(-{3,}|\*{3,}|_{3,})$/.test(line)){flushList();flushPara();
   blocks.push(<hr key={'r'+blocks.length} style={{border:0,height:1,margin:'28px auto',maxWidth:220,background:'linear-gradient(90deg,transparent,rgba(132,204,22,.75),transparent)'}}/>);}
  else if(line.startsWith('- ')||line.startsWith('• ')){flushPara();if(ordered)flushList();ordered=false;list.push(line.slice(2));}
  else if(/^\d+[.)]\s+/.test(line)){flushPara();if(!ordered)flushList();ordered=true;list.push(line.replace(/^\d+[.)]\s+/,''));}
  else if(line.startsWith('> ')){flushList();flushPara();blocks.push(<blockquote key={'q'+blocks.length} style={{borderLeft:'4px solid var(--sv-accent,#6d28d9)',margin:'18px 0',padding:'4px 16px',lineHeight:1.8,fontStyle:'italic'}}>{inline(line.slice(2),'q-')}</blockquote>);}
  else{flushList();para.push(line);}
 }
 flushList();flushPara();
 return <>{blocks.length?blocks:<p className="muted">This post has no content yet.</p>}</>;
}
