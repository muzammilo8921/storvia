/**
 * Read a request body as text under a hard byte cap, counting ACTUAL
 * streamed bytes and cancelling the moment the cap is crossed — a
 * declared content-length is checked first but never trusted alone.
 * Returns null when the body is over the cap (caller responds 413).
 * Prevents req.text()/formData() from buffering an unbounded upload
 * before any size check runs.
 */
export async function readTextCapped(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > maxBytes) return null;
  if (!req.body) {
    const text = await req.text().catch(() => '');
    return new TextEncoder().encode(text).length > maxBytes ? null : text;
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.length; }
  return new TextDecoder().decode(buf);
}
