import { NextResponse } from 'next/server';
import { requireStore } from '@/lib/auth';
import { getStoreFunnel } from '@/lib/analytics-funnel';

export const dynamic = 'force-dynamic';

/** Store-owner/staff-only funnel JSON (?days=7|30|90). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const days = new URL(req.url).searchParams.get('days');
  return NextResponse.json(await getStoreFunnel(ctx.store.id, days ?? 30), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
