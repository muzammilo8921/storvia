/**
 * Read a body/stream under a hard byte cap, counting ACTUAL streamed
 * bytes and cancelling the moment the cap is crossed — a declared
 * content-length is checked first but never trusted alone (chunked /
 * length-less bodies bypass it entirely). Returns null when the body is
 * over the cap (caller responds 413). Prevents req.text()/formData()
 * from buffering an unbounded upload before any size check runs.
 *
 * No req.text() fallback: when there is no body stream there is no body
 * to read, and buffering via text() would defeat the cap (the whole
 * payload lands in memory before its length is checked). Callers get
 * '' and fail their own parse/validation closed.
 */
export async function readStreamCapped(
  stream: ReadableStream<Uint8Array> | null | undefined, maxBytes: number,
): Promise<Buffer | null> {
  if (!stream) return Buffer.alloc(0);
  const reader = stream.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

/** FormData under a hard streamed byte cap (chunked bodies included):
 *  buffers at most maxBytes, then parses multipart/urlencoded from the
 *  capped buffer. Null = over cap (caller responds 413 / invalid). */
export async function readFormDataCapped(req: Request, maxBytes: number): Promise<FormData | null> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const buf = await readStreamCapped(req.body, maxBytes);
  if (buf === null) return null;
  try {
    return await new Request(req.url, { method: 'POST', headers: req.headers, body: buf as any }).formData();
  } catch { return null; }
}

export async function readTextCapped(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const buf = await readStreamCapped(req.body, maxBytes);
  return buf === null ? null : buf.toString('utf8');
}

/** JSON body under a hard streamed byte cap. Returns null on over-cap
 *  or invalid JSON — the same value callers already get from
 *  `req.json().catch(() => null)`, so validation fails closed as before
 *  without buffering an unbounded (chunked) body first. */
export async function readJsonCapped(req: Request, maxBytes: number): Promise<any> {
  const raw = await readTextCapped(req, maxBytes).catch(() => null);
  if (raw === null || !raw.trim()) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
