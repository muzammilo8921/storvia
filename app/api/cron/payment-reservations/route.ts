// Release expired online-payment reservations (stock/discount/gift/
// loyalty restored). Lazy sweeps in checkout/retry cover the gaps between
// cron runs; this is the backstop for stores with no new checkouts.
import {NextResponse} from 'next/server';
import {cronAuthError} from '@/lib/cron-auth';
import {releaseExpiredReservations} from '@/lib/payment-reservation';
import {recordCron} from '@/lib/cron-jobs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const authError=cronAuthError(req);if(authError)return authError;
 let released=0;
 for(let i=0;i<10;i++){
  const n=await releaseExpiredReservations({limit:100});
  released+=n;
  if(n<100)break;
 }
 await recordCron('payment-reservations','ok',{released});return NextResponse.json({ok:true,released});
}
