import React from 'react';
// Markdown-lite renderer for owner blog posts (escaped, no raw HTML).
function inline(text:string,key:number){
 const parts=text.split(/(\*\*[^*]+\*\*)/g);
 return <React.Fragment key={key}>{parts.map((p,i)=>
  p.startsWith('**')&&p.endsWith('**')?<b key={i}>{p.slice(2,-2)}</b>:<React.Fragment key={i}>{p}</React.Fragment>)}</React.Fragment>;
}
export function BlogBody({body}:{body:string}){
 const blocks=body.split(/\n{2,}/).map(b=>b.trim()).filter(Boolean);
 return <div style={{lineHeight:1.85,fontSize:17}}>
  {blocks.map((b,i)=>{
   if(b.startsWith('## '))return <h2 key={i} style={{marginTop:32,letterSpacing:-.5}}>{inline(b.slice(3),i)}</h2>;
   if(b.startsWith('# '))return <h2 key={i} style={{marginTop:32,letterSpacing:-.5}}>{inline(b.slice(2),i)}</h2>;
   const lines=b.split('\n');
   if(lines.every(l=>l.trim().startsWith('- ')))
    return <ul key={i} style={{paddingLeft:22}}>{lines.map((l,j)=><li key={j}>{inline(l.trim().slice(2),j)}</li>)}</ul>;
   return <p key={i}>{lines.map((l,j)=><React.Fragment key={j}>{inline(l,j)}{j<lines.length-1&&<br/>}</React.Fragment>)}</p>;
  })}
 </div>;
}
