import nodemailer from 'nodemailer';
import {sanitizeHeaderValue} from './sanitize';

/** True only when mail can actually be sent (SMTP_FROM defaults to SMTP_USER). */
export function smtpConfigured(){return !!(process.env.SMTP_HOST&&process.env.SMTP_USER&&process.env.SMTP_PASS)}

export class MailNotConfiguredError extends Error{
 code='SMTP_NOT_CONFIGURED';
 constructor(){super('SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASS), so email cannot be sent.')}
}

/**
 * Send mail, failing loudly: in production, missing SMTP config throws
 * MailNotConfiguredError and transport errors propagate — callers must
 * never report "sent" for mail that did not go out. Only in development
 * is unconfigured mail logged to the terminal instead ({dev:true,sent:false}).
 */
export async function sendMail(to:string,rawSubject:string,html:string,text?:string,opts:{storeId?:string;headers?:Record<string,string>}={}){
 const headers=opts.headers?Object.fromEntries(Object.entries(opts.headers).map(([k,v])=>[k,sanitizeHeaderValue(String(v),500)])):undefined;
 if(opts.storeId){const {sendViaStoreMail}=await import('./store-mail');const r=await sendViaStoreMail(opts.storeId,to,rawSubject,html,text,headers);if(r)return{dev:false,sent:true,via:'store'};}
 const subject=sanitizeHeaderValue(rawSubject,300); // CRLF/header-injection guard for every caller
 if(!smtpConfigured()){
  if(process.env.NODE_ENV==='production')throw new MailNotConfiguredError();
  console.log(`[Storvia mail - SMTP not configured, dev only] To:${to} Subject:${subject}\n${text||html}`);
  return{dev:true,sent:false};
 }
 const port=Number(process.env.SMTP_PORT||587);
 const t=nodemailer.createTransport({host:process.env.SMTP_HOST,port,secure:port===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
 await t.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER,to,subject,html,text:text||html.replace(/<[^>]+>/g,' '),headers});
 return{dev:false,sent:true};
}
export function otpHtml(code:string,label:string){
 return `<div style="font-family:Inter,system-ui,sans-serif;background:#f4f7ec;padding:32px 12px"><div style="max-width:520px;margin:auto;background:#fff;border:1px solid #d9f99d;border-radius:22px;overflow:hidden;box-shadow:0 18px 45px rgba(77,124,15,.14)"><div style="background:linear-gradient(135deg,#ecfccb,#bef264);padding:26px;text-align:center"><div style="font-size:28px;font-weight:800;color:#365314">Storvia</div><div style="color:#4d7c0f;margin-top:4px">Your ${label} code</div></div><div style="padding:30px;text-align:center;color:#1f2937"><p style="margin:0 0 18px">Enter this code to continue. It expires in 10 minutes.</p><div style="display:inline-block;background:#f7fee7;border:1px dashed #84cc16;border-radius:16px;padding:16px 28px;font-size:36px;letter-spacing:10px;font-weight:800;color:#365314">${code}</div><p style="color:#6b7280;font-size:13px;margin:22px 0 0">Never share this code. Storvia will never ask for it.</p></div></div></div>`;
}
export async function sendOtpMail(email:string,code:string,purpose:string){
 const label=purpose==='login'?'login':purpose==='reset'?'password reset':'verification';
 return sendMail(email,`Your Storvia ${label} code: ${code}`,otpHtml(code,label),`Your Storvia ${label} code is ${code}. Valid for 10 minutes. Do not share it.`);
}
