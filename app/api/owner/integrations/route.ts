import {NextResponse} from 'next/server';
import {jsonRoute} from '@/lib/api-error';
// Removed Dec 24: the 1000-integrations key hub was replaced by the
// 1000-features center (Settings > Features). Keys alone did not make
// features work, so this endpoint no longer stores anything.
async function GETHandler(){return NextResponse.json({error:'Integrations hub removed. Use Settings > Features.'},{status:410});}
async function POSTHandler(){return NextResponse.json({error:'Integrations hub removed. Use Settings > Features.'},{status:410});}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
