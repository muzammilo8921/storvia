// Paged candidate scan (dec29-next68).
//
// Identity legs fetch alias candidates with a deliberately broad
// pattern (gmail subsequence a%b%@gmail.com for ab@gmail.com, phone
// contains-fragments) and decide by exact canonical compare. Every
// such fetch used to be a single take:200/500/2000 with no paging:
// in a busy store — or after candidate flooding — the exact row fell
// past the cap and "not fetched" read as first-order / 0 uses / not
// suppressed / not blocked / trial unused. Short gmail local parts
// make the candidate set huge naturally (every a...b...@gmail.com).
//
// Callers page with a stable orderBy:{id:'asc'} (skip without a total
// order can repeat/skip rows). The scan is bounded: past maxRows
// candidate rows it reports truncated=true and the caller MUST fail
// closed (block / suppress / not-first-order / throw), never treat a
// truncated scan as "no exact row exists".

export type CandidateScan<T> = { rows: T[]; truncated: boolean };
export type CandidateFind<T> = { row: T | null; truncated: boolean };

const PAGE = 500;
const MAX_ROWS = 20_000;

type FetchPage<T> = (skip: number, take: number) => Promise<T[]>;

/** First exact match, early-exit. truncated = bound hit before the
 *  candidate set was exhausted and no match was seen. */
export async function findCandidate<T>(
  fetchPage: FetchPage<T>, match: (row: T) => boolean,
): Promise<CandidateFind<T>> {
  for (let skip = 0; skip < MAX_ROWS; skip += PAGE) {
    const page = await fetchPage(skip, PAGE);
    const hit = page.find(match);
    if (hit) return { row: hit, truncated: false };
    if (page.length < PAGE) return { row: null, truncated: false };
  }
  return { row: null, truncated: true };
}

/** Every exact match (counts, strongest-row, delete-by-id legs). */
export async function collectCandidates<T>(
  fetchPage: FetchPage<T>, match: (row: T) => boolean,
): Promise<CandidateScan<T>> {
  const rows: T[] = [];
  for (let skip = 0; skip < MAX_ROWS; skip += PAGE) {
    const page = await fetchPage(skip, PAGE);
    for (const r of page) if (match(r)) rows.push(r);
    if (page.length < PAGE) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}
