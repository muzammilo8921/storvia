
import {NextResponse} from 'next/server';import {clearSession,getUser} from '@/lib/auth';import {prisma} from '@/lib/prisma';
export async function POST(){const u=await getUser();if(u)await prisma.user.update({where:{id:u.id},data:{tokenVersion:{increment:1}}}).catch(()=>{});await clearSession();return NextResponse.json({ok:true})}
