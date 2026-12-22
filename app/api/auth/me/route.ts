
import {NextResponse} from 'next/server';import {getUser} from '@/lib/auth';
export async function GET(){const u=await getUser();return NextResponse.json({user:u?{id:u.id,email:u.email,name:u.name,role:(u as any).role,isOwner:(u as any).role==='OWNER'}:null})}
