// Shared CSV download response for every server-side export.
//
// Why: r3-084 fixed the client-side customers export (UTF-8 BOM so Excel
// renders Urdu/non-ASCII names instead of mojibake, CRLF, formula-safe
// cells via csvCell in lib/sanitize.ts) and flagged that the server routes
// still hand-roll `new Response(csv, {headers…})` with no BOM — and most
// with no Cache-Control, so a shared/browser cache could keep a copy of
// customer/order PII. sales-report already adds its own BOM, so the BOM
// here is added only when absent (never doubled).
//
// Cell safety stays with csvCell/csvRow (lib/sanitize.ts): build rows with
// those, then return csvDownloadResponse(csv, filename) from the route.

const BOM = '\uFEFF';

/** Prepend a UTF-8 BOM (once) and guarantee a trailing newline. */
export function withCsvBom(csv: string): string {
  const body = String(csv ?? '');
  const bommed = body.startsWith(BOM) ? body : BOM + body;
  return bommed.endsWith('\n') ? bommed : bommed + '\n';
}

/** Header-safe download filename: no path, quotes, CR/LF or control chars
 *  (store slugs/labels reach filenames, e.g. sales-report period labels),
 *  always ending in .csv, capped so Content-Disposition stays sane. */
export function safeCsvFilename(name: string): string {
  const base = String(name ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()!
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
  const stem = (base.replace(/\.csv$/i, '').replace(/^[.-]+|[.-]+$/g, '') || 'export').slice(0, 116);
  return `${stem}.csv`;
}

/** CSV attachment response: UTF-8 BOM for Excel, charset, sanitized
 *  filename, no-store (exports carry customer/order PII), nosniff. */
export function csvDownloadResponse(csv: string, filename: string): Response {
  return new Response(withCsvBom(csv), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeCsvFilename(filename)}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
