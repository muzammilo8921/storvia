import nodemailer from 'nodemailer';
import { prisma } from './prisma';
import { encryptCredentials, decryptCredentials } from './payment-connections';
import { sanitizeHeaderValue } from './sanitize';

export const MAIL_PRESETS: Record<string,{label:string;host:string;port:number;help:string}> = {
  gmail:{label:'Gmail',host:'smtp.gmail.com',port:587,help:'Google Account → Security → App passwords. Paste the 16-character app password, never your normal password.'},
  outlook:{label:'Outlook / Hotmail',host:'smtp.office365.com',port:587,help:'Use an app password if two-step verification is on.'},
  yahoo:{label:'Yahoo',host:'smtp.mail.yahoo.com',port:587,help:'Yahoo Account Security → Generate app password.'},
  zoho:{label:'Zoho',host:'smtp.zoho.com',port:587,help:'Use a Zoho app-specific password.'},
  custom:{label:'Custom SMTP',host:'',port:587,help:'Your mail provider SMTP host. App password recommended.'},
};
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1|0\.)/i;
export function validateSmtpHost(host:string,port:number){
  host=host.trim().toLowerCase();
  if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)||PRIVATE.test(host)) throw new Error('Enter a valid public SMTP host.');
  if(![465,587,2525].includes(port)) throw new Error('Port must be 465, 587 or 2525.');
  return host;
}
export async function saveStoreMail(storeId:string,input:any){
  const preset=MAIL_PRESETS[input.provider]||MAIL_PRESETS.custom;
  const host=validateSmtpHost(input.host||preset.host,Number(input.port||preset.port));
  const port=Number(input.port||preset.port);
  const username=String(input.username||'').trim().toLowerCase();
  const fromEmail=String(input.fromEmail||username).trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(username)||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fromEmail)) throw new Error('Enter valid email addresses.');
  const existing=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  const password=String(input.appPassword||'').replace(/\s+/g,'');
  if(!password&&!existing?.encryptedPassword) throw new Error('App password is required.');
  const data={provider:input.provider||'custom',host,port,username,fromEmail,
    fromName:sanitizeHeaderValue(String(input.fromName||''),80),replyTo:String(input.replyTo||'').trim().toLowerCase(),
    alerts:JSON.stringify(input.alerts||{}),status:'connected',
    ...(password?{encryptedPassword:encryptCredentials({password})}:{})};
  const row=await (prisma as any).storeEmailConnection.upsert({where:{storeId},create:{storeId,...data},update:data});
  return publicStoreMail(row);
}
export function publicStoreMail(row:any){
  if(!row) return null;
  let alerts={}; try{alerts=JSON.parse(row.alerts||'{}')}catch{}
  return {provider:row.provider,host:row.host,port:row.port,username:row.username,fromEmail:row.fromEmail,
    fromName:row.fromName,replyTo:row.replyTo,status:row.status,alerts,hasPassword:!!row.encryptedPassword,
    lastVerifiedAt:row.lastVerifiedAt};
}
export async function getStoreMail(storeId:string){
  const row=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  return publicStoreMail(row);
}
export async function sendViaStoreMail(storeId:string,to:string,subject:string,html:string,text?:string,headers?:Record<string,string>){
  const row=await (prisma as any).storeEmailConnection.findUnique({where:{storeId}});
  if(!row?.encryptedPassword||row.status!=='connected') return null;
  const cred=decryptCredentials(row.encryptedPassword);
  if(!cred?.password) throw new Error('Saved mail password could not be read. Reconnect your mail.');
  const t=nodemailer.createTransport({host:row.host,port:row.port,secure:row.port===465,requireTLS:row.port===587,
    auth:{user:row.username,pass:cred.password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,
    tls:{servername:row.host,minVersion:'TLSv1.2'}});
  const fromAddr=(row.host==='smtp.gmail.com'&&row.fromEmail.toLowerCase()!==row.username.toLowerCase())?row.username:row.fromEmail;
  await t.sendMail({from:row.fromName?`"${sanitizeHeaderValue(row.fromName,80)}" <${fromAddr}>`:fromAddr,
    replyTo:row.replyTo||undefined,to,subject:sanitizeHeaderValue(subject,300),html,text,headers});
  await (prisma as any).storeEmailConnection.update({where:{storeId},data:{lastVerifiedAt:new Date()}}).catch(()=>{});
  return {sent:true,via:'store'};
}
export async function logEmail(storeId:string|null,key:string,to:string,subject:string,status:string,error=''){
  await (prisma as any).emailLog.create({data:{storeId,templateKey:key,toEmail:to,subject:subject.slice(0,300),status,error:error.slice(0,500)}}).catch(()=>{});
}
