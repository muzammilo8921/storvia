/* Hung connection (next89 probe): a request that never answers left
   Make Live on "Making Live / Wait…" for 57s+ with every button dead
   and no way out but reload — offline was handled (next88), a slow /
   half-dead connection was not. Every themes/editor/billing call now
   times out: the action is unconfirmed (it may have landed), which is
   exactly what the existing "Connection lost — could not be
   confirmed, reload and check" wording already says. Uploads/imports
   get a longer budget. */
export async function timedFetch(input: string, init: RequestInit = {}, ms = 20000): Promise<Response> {
  const ctl = new AbortController();
  let timedOut = false;
  const t = setTimeout(() => { timedOut = true; ctl.abort(); }, ms);
  try {
    return await fetch(input, { ...init, signal: ctl.signal });
  } catch (e: any) {
    if (timedOut) {
      const err = new Error('Request timed out — the connection is too slow to confirm this.');
      err.name = 'TimeoutError';
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(t);
  }
}
export const isTimeoutErr = (e: any) =>
  e?.name === 'TimeoutError' || /timed out|timeout/i.test(String(e?.message || ''));
