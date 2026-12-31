// Pages editor core: safe markdown-lite rendering + templates + validation.
// Used by the dashboard editor preview AND the storefront page, so what the
// merchant previews is exactly what customers see. Input is escaped first;
// only the small formatting subset below can produce HTML.
import {escapeHtml} from './utils';
import {isPublicHttpUrl,isSafeInternalPath,isSafeActionLink} from './url-guard';

export const PAGE_BODY_MAX=50000; // matches dashboard API pages schema
export const PAGE_TITLE_MAX=120;

export type StorePage={id:string;title:string;slug:string;body:string;published:boolean;createdAt?:string;
 publishAt?:string|null;seoTitle?:string;seoDescription?:string;ogImage?:string;noindex?:boolean;updatedAt?:string};

function inline(s:string):string{
  let out=escapeHtml(s);
  // images/links: public http(s) or site-relative only. The old regex
  // also matched '//evil' and '/\\evil' (protocol-relative) and loopback/
  // userinfo hosts; unsafe targets render as their alt/link text.
  const okUrl=(url:string)=>isSafeInternalPath(url)||isPublicHttpUrl(url.replace(/&amp;/g,'&'));
  out=out.replace(/!\[([^\]]{0,200})\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g,
    (_m,alt,url)=>okUrl(url)?`<img src="${url.replace(/"/g,'%22')}" alt="${alt}" loading="lazy" decoding="async" style="max-width:100%;border-radius:14px;display:block;margin:14px auto">`:alt);
  out=out.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|tel:[^\s)]+|\/[^\s)]*)\)/g,
    (_m,text,url)=>(/^(mailto:|tel:)/i.test(url)&&isSafeActionLink(url.replace(/&amp;/g,'&')))||okUrl(url) // dec29-next64: no bcc/header mailto
      ?`<a href="${url.replace(/"/g,'%22')}"${url.startsWith('http')?' target="_blank" rel="noopener noreferrer"':''}>${text}</a>`:text);
  out=out.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
  out=out.replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<em>$2</em>');
  out=out.replace(/`([^`\n]+)`/g,'<code>$1</code>');
  return out;
}

/** Render page body (markdown-lite) to safe HTML. Plain old bodies still work. */
export function renderPageBody(body:string):string{
  const lines=String(body||'').replace(/\r\n/g,'\n').split('\n');
  const html:string[]=[];let list:string[]=[];let ordered=false;let para:string[]=[];let table:string[][]=[];
  const flushPara=()=>{if(para.length){html.push(`<p>${para.map(inline).join('<br>')}</p>`);para=[]}};
  const flushList=()=>{if(list.length){const t=ordered?'ol':'ul';html.push(`<${t}>${list.map(i=>`<li>${inline(i)}</li>`).join('')}</${t}>`);list=[]}};
  const flushTable=()=>{if(!table.length)return;const rows=table;table=[];
    html.push(`<div style="overflow-x:auto"><table><thead><tr>${rows[0].map(c=>`<th>${inline(c)}</th>`).join('')}</tr></thead>`+
     `<tbody>${rows.slice(1).map(r=>`<tr>${r.map(c=>`<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)};
  for(const raw of lines){
    const line=raw.trimEnd();const t=line.trim();
    if(/^\|.*\|$/.test(t)){if(/^\|[\s:|-]+\|$/.test(t))continue;
      flushPara();flushList();table.push(t.slice(1,-1).split('|').map(c=>c.trim()));continue}
    flushTable();
    const ul=t.match(/^[-*]\s+(.*)$/);const ol=t.match(/^\d+[.)]\s+(.*)$/);
    if(ul||ol){flushPara();const isOl=!!ol;if(list.length&&ordered!==isOl)flushList();ordered=isOl;list.push((ul||ol)![1]);continue}
    flushList();
    if(!t){flushPara();continue}
    if(/^---+$/.test(t)){flushPara();html.push('<hr>');continue}
    const h=t.match(/^(#{1,3})\s+(.*)$/);
    if(h){flushPara();const lvl=h[1].length+1;html.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`);continue}
    if(t.startsWith('> ')){flushPara();html.push(`<blockquote>${inline(t.slice(2))}</blockquote>`);continue}
    para.push(t);
  }
  flushPara();flushList();flushTable();
  return html.join('\n');
}

export function pageStats(body:string){
  const text=String(body||'').replace(/[#>*`\-]|\[([^\]]*)\]\([^)]*\)/g,'$1').trim();
  const words=text?text.split(/\s+/).length:0;
  return {words,chars:String(body||'').length,readingMinutes:Math.max(1,Math.round(words/200))};
}

export function validatePage(title:string,body:string):string|null{
  if(!title.trim())return 'Give the page a title.';
  if(title.trim().length>PAGE_TITLE_MAX)return `Title must be ${PAGE_TITLE_MAX} characters or less.`;
  if(body.length>PAGE_BODY_MAX)return `Body is ${body.length} characters — the limit is ${PAGE_BODY_MAX}. Shorten it before saving.`;
  return null;
}

export const PAGE_TEMPLATES:{key:string;label:string;title:string;body:string}[]=[
 {key:'about',label:'About us',title:'About us',body:`## Our story\n\nWelcome to our store. We started with one simple idea: quality products, honest prices, and service that treats you like family.\n\n## Why shop with us\n\n- Carefully checked quality on every order\n- Cash on delivery available\n- Easy returns within 7 days\n\n> Thank you for supporting a local business.`},
 {key:'contact',label:'Contact us',title:'Contact us',body:`## Get in touch\n\nReplace every [bracket] below with your real details before publishing — do not publish placeholder contact details.\n\n- **Email:** [your support email]\n- **Phone / WhatsApp:** [your number with country code]\n- **Hours:** [your hours, e.g. Monday to Saturday, 9am – 9pm]\n\n## Our address\n\n[Your shop address]`},
 {key:'shipping',label:'Shipping policy',title:'Shipping policy',body:`## Delivery times\n\n- **Same city:** 1–2 working days\n- **Nationwide:** 2–5 working days\n\n## Charges\n\nDelivery charges are shown at checkout. Orders above the free-shipping limit ship free.\n\n## Cash on delivery\n\nPay when your parcel arrives. Please keep your phone reachable so the rider can find you.`},
 {key:'returns',label:'Returns & refunds',title:'Returns & refunds',body:`## Easy 7-day returns\n\nIf something is damaged, wrong, or not as described, contact us within **7 days** of delivery.\n\n1. Message us with your order number and a photo\n2. We arrange pickup or guide you to return it\n3. Refund or replacement is processed within 3–5 working days\n\nItems must be unused and in original packaging.`},
 {key:'faq',label:'FAQ',title:'Frequently asked questions',body:`## How do I place an order?\n\nAdd products to your cart, go to checkout, and fill in your name, phone and address.\n\n## Do you offer cash on delivery?\n\nYes — pay when your order arrives.\n\n## How long does delivery take?\n\nUsually 2–5 working days nationwide.`},
 {key:'privacy',label:'Privacy policy',title:'Privacy policy',body:`## What we collect\n\nWe collect only what we need to fulfil your order: your name, phone number and delivery address.\n\n## How we use it\n\n- To deliver your order and contact you about it\n- To send order updates\n\nWe never sell your personal information. Contact us any time to have your details removed.`},
 {key:'terms',label:'Terms of service',title:'Terms of service',body:`## Ordering\n\nBy placing an order you agree to provide correct contact and delivery details.\n\n## Prices\n\nPrices are shown in our store currency and may change without notice. Confirmed orders keep their original price.\n\n## Liability\n\nWe are not responsible for delays caused by courier services or events outside our control.`},
 {key:'blank',label:'Blank page',title:'',body:''},
];
