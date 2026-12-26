import {NextResponse} from 'next/server';
import {assertProductionConfig} from '@/lib/owner-role';
export const dynamic='force-dynamic';
export async function GET(){const problems=assertProductionConfig();return NextResponse.json({ok:problems.length===0,service:'storvia',build:(process.env.VERCEL_GIT_COMMIT_SHA||'').slice(0,7)||undefined,time:new Date().toISOString(),...(problems.length?{problems}:{})},{status:problems.length?503:200});}
