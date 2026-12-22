import nodemailer from 'nodemailer';
import {sanitizeHeaderValue} from './sanitize';
export function smtpConfigured(){return !!(process.env.SMTP_HOST&&process.env.SMTP_USER&&process.env.SMTP_PASS)}
export async function sendMail(to:string,rawSubject:string,html:string,text?:string){
 const subject=sanitizeHeaderValue(rawSubject,300); // CRLF/header-injection guard for every caller
 if(!smtpConfigured()){if(process.env.NODE_ENV!=='production')console.log(`[Storvia mail - SMTP not configured] To:${to} Subject:${subject}\n${text||html}`);else console.warn('[Storvia mail] SMTP not configured; mail not sent.');return{dev:true}}
 const port=Number(process.env.SMTP_PORT||587);
 const t=nodemailer.createTransport({host:process.env.SMTP_HOST,port,secure:port===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
 await t.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER,to,subject,html,text:text||html.replace(/<[^>]+>/g,' ')});
 return{dev:false};
}
export async function sendOtpMail(email:string,code:string,purpose:string){
 const label=purpose==='login'?'login':purpose==='reset'?'password reset':'verification';
 return sendMail(email,`Your Storvia ${label} code`,`<div style="font-family:sans-serif"><h2>Storvia</h2><p>Your ${label} code is:</p><p style="font-size:32px;letter-spacing:6px"><b>${code}</b></p><p>Valid for 10 minutes. Do not share it.</p></div>`,`Your Storvia ${label} code is ${code}. Valid for 10 minutes.`);
}
