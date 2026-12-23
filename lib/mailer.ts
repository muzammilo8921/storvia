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
export async function sendMail(to:string,rawSubject:string,html:string,text?:string){
 const subject=sanitizeHeaderValue(rawSubject,300); // CRLF/header-injection guard for every caller
 if(!smtpConfigured()){
  if(process.env.NODE_ENV==='production')throw new MailNotConfiguredError();
  console.log(`[Storvia mail - SMTP not configured, dev only] To:${to} Subject:${subject}\n${text||html}`);
  return{dev:true,sent:false};
 }
 const port=Number(process.env.SMTP_PORT||587);
 const t=nodemailer.createTransport({host:process.env.SMTP_HOST,port,secure:port===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
 await t.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER,to,subject,html,text:text||html.replace(/<[^>]+>/g,' ')});
 return{dev:false,sent:true};
}
export async function sendOtpMail(email:string,code:string,purpose:string){
 const label=purpose==='login'?'login':purpose==='reset'?'password reset':'verification';
 return sendMail(email,`Your Storvia ${label} code`,`<div style="font-family:sans-serif"><h2>Storvia</h2><p>Your ${label} code is:</p><p style="font-size:32px;letter-spacing:6px"><b>${code}</b></p><p>Valid for 10 minutes. Do not share it.</p></div>`,`Your Storvia ${label} code is ${code}. Valid for 10 minutes.`);
}
