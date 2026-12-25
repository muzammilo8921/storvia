
import {NextResponse} from 'next/server';import {getUser} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
async function GETHandler(){const u=await getUser();return NextResponse.json({user:u?{id:u.id,email:u.email,name:u.name,role:(u as any).role,isOwner:(u as any).role==='OWNER'}:null})}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
