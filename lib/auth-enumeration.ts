import {NextResponse} from 'next/server';
import {sharedRateLimited,requestIp} from './auth-guard';
import {mailErrorCode} from './mailer';
import {logEvent} from './observability'; // next143

/**
 * Enumeration-safe answers for the public code-sending routes
 * (signup / forgot-password / otp resend).
 *
 * Rules:
 *  - The public response is IDENTICAL whether the account exists, is
 *    verified, suspended, is the owner email, or does not exist at all:
 *    same status, same body fields, same cooldown values. Whether a code
 *    was actually emailed is never revealed (devOtp in local development
 *    only, where there is no mail server — never in production).
 *  - Muzammil's OTP rule is preserved server-side: the same code is
 *    re-sent for its whole 10-minute life (lib/auth issueOtp) and there
 *    is NO "too many attempts" lockout message — ever. Abuse caps below
 *    are silent: when hit, the generic answer is returned and simply no
 *    further mail is sent for a while.
 *  - Mail failures: detail (provider code) goes to the server log only.
 *    The public answer stays the generic one; a uniform "mail not
 *    configured" 502 is returned to everyone alike before any account
 *    lookup when mail cannot work at all in production.
 *  - A response-time floor with jitter blunts the timing difference
 *    between "mail sent" and "nothing sent": the floor covers a
 *    typical provider round-trip, and the jitter stops an attacker
 *    averaging many samples down to the exact floor. Residual: a slow
 *    SMTP send (>~1.8s) can still exceed it; closing that completely
 *    needs an async mail queue / waitUntil, which would trade away
 *    immediate send-failure knowledge for OTP mail.
 */
export const AUTH_CODE_GENERIC={
 ok:true,
 message:'If this email can receive a code, one will be sent. It expires in 10 minutes.',
 cooldown:false,retryAfterSeconds:30,
};
const FLOOR_MS=1200;
const JITTER_MS=600;

export async function genericCodeResponse(startedAt:number,devOtp?:string){
 const wait=FLOOR_MS+Math.floor(Math.random()*JITTER_MS)-(Date.now()-startedAt);
 if(wait>0)await new Promise(r=>setTimeout(r,wait));
 return NextResponse.json({...AUTH_CODE_GENERIC,...(devOtp?{devOtp}:{})},{headers:{'cache-control':'private, no-store'}});
}

/** Uniform mail-unavailable answer (same for every email, checked before
 *  any account lookup). Generic wording; provider detail stays in logs. */
export function mailUnavailableResponse(){
 return NextResponse.json(
  {error:'Email sending is unavailable right now, so a code cannot be sent. Try again later.'},
  {status:502,headers:{'cache-control':'private, no-store'}});
}

/**
 * Silent cap on code emails: 20/hour per email+IP pair, 60/hour per IP
 * (sharedRateLimited adds the IP bucket), shared across signup/forgot/
 * resend so rotating endpoints cannot bomb one inbox from one IP.
 * Deliberately NOT a per-email-only cap: that let an attacker exhaust
 * the victim's hourly budget and lock them out of a genuine resend
 * (victim lockout). Pair-keyed, the attacker only exhausts their own
 * pair; the victim on another IP still gets the same 10-minute code
 * re-sent (Muzammil's rule, no lockout wording ever). Inbox flooding
 * from many IPs stays bounded by issueOtp's 30s same-code resend gap.
 * Returns true when sending must be skipped — generic answer either way.
 */
export async function codeSendCapped(req:Request,email:string):Promise<boolean>{
 // Fail closed: if the limiter itself errors, skip the send (generic
 // answer either way) rather than allowing unthrottled mail.
 const capped=await sharedRateLimited(req,'auth-code-send',`${email}|${requestIp(req)}`,20,3600_000)
  .catch(()=>true);
 if(capped)logEvent('warn','auth.code.silent_send_cap_hit',{});
 return capped;
}

/** Log a mail failure server-side only; never leak provider detail. */
export function logMailFailure(route:string,e:unknown){
 logEvent('error','auth.code.mail_send_failed',{route,err:mailErrorCode(e as any)});
}

// ---- dec31-next113: WhatsApp channel, same enumeration rules ----
import {WHATSAPP_UNAVAILABLE_MESSAGE} from './whatsapp-otp-shared';
export const AUTH_CODE_GENERIC_WHATSAPP={
 ok:true,
 message:'Agar is number par code ja sakta hai, WhatsApp par bheja gaya hai. 10 minute valid hai.',
 cooldown:false,retryAfterSeconds:30,
};
export async function genericWhatsAppCodeResponse(startedAt:number,devOtp?:string){
 const wait=FLOOR_MS+Math.floor(Math.random()*JITTER_MS)-(Date.now()-startedAt);
 if(wait>0)await new Promise(r=>setTimeout(r,wait));
 return NextResponse.json({...AUTH_CODE_GENERIC_WHATSAPP,...(devOtp?{devOtp}:{})},
  {headers:{'cache-control':'private, no-store'}});
}
/** Uniform WhatsApp-unavailable answer (gateway not configured in
 *  Owner Settings): checked before any account lookup, identical for
 *  every number, honest Roman wording, email fallback offered.
 *  Never claims a code was sent. */
export function whatsappUnavailableResponse(){
 return NextResponse.json(
  {error:WHATSAPP_UNAVAILABLE_MESSAGE,channelUnavailable:'whatsapp',fallback:'email'},
  {status:502,headers:{'cache-control':'private, no-store'}});
}
/** Silent cap on WhatsApp codes: tighter than email (each message can
 *  cost money) but still pair-keyed IP+phone, so an attacker cannot
 *  exhaust a victim's genuine resend from another IP. Same-code resend
 *  inside 10 min + 30s gap in lib/auth bounds inbox flooding. */
export async function whatsappCodeSendCapped(req:Request,identity:string):Promise<boolean>{
 const capped=await sharedRateLimited(req,'auth-whatsapp-code-send',
  `${identity}|${requestIp(req)}`,10,3600_000).catch(()=>true);
 if(capped)logEvent('warn','auth.code.silent_whatsapp_send_cap_hit',{});
 return capped;
}
