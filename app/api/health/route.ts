import {NextResponse} from 'next/server';
import {assertProductionConfig} from '@/lib/owner-role';
export const dynamic='force-dynamic';
export async function GET(){const problems=assertProductionConfig();return NextResponse.json({ok:problems.length===0,service:'storvia',time:new Date().toISOString(),...(problems.length?{problems}:{})},{status:problems.length?503:200});}
