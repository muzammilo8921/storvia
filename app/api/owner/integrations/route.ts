import {NextResponse} from 'next/server';
// Removed Dec 24: the 1000-integrations key hub was replaced by the
// 1000-features center (Settings > Features). Keys alone did not make
// features work, so this endpoint no longer stores anything.
export async function GET(){return NextResponse.json({error:'Integrations hub removed. Use Settings > Features.'},{status:410});}
export async function POST(){return NextResponse.json({error:'Integrations hub removed. Use Settings > Features.'},{status:410});}
