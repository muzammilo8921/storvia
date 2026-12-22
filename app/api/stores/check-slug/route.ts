import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {onboardingSlug} from '@/lib/onboarding';

export const dynamic='force-dynamic';

/** GET /api/stores/check-slug?slug=my-store
 *  Live availability for the onboarding wizard. Auth required so the
 *  endpoint cannot be used to enumerate store slugs anonymously. */
export async function GET(req:Request){
 const user=await getUser();
 if(!user)return NextResponse.json({error:'Login required'},{status:401});
 const raw=new URL(req.url).searchParams.get('slug')||'';
 if(!raw.trim())return NextResponse.json({error:'Enter a store link.'},{status:400});
 const slug=onboardingSlug(raw,raw);
 const taken=await prisma.store.findUnique({where:{slug},select:{id:true}});
 if(!taken)return NextResponse.json({slug,available:true});
 let i=2;let suggestion=`${slug}-${i}`;
 while(await prisma.store.findUnique({where:{slug:suggestion},select:{id:true}}))suggestion=`${slug}-${++i}`;
 return NextResponse.json({slug,available:false,suggestion});
}
