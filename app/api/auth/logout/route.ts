
import {NextResponse} from 'next/server';import {clearSession,getUser} from '@/lib/auth';import {prisma} from '@/lib/prisma';
import {sameOriginOk} from '@/lib/auth-guard';
// Same-origin only: a cross-site POST must not log the user out (CSRF).
export async function POST(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const u=await getUser();
 if(u)await prisma.user.update({where:{id:u.id},data:{tokenVersion:{increment:1}}}).catch(()=>{});
 await clearSession();return NextResponse.json({ok:true});
}
