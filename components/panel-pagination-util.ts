/** Shared per-page parsing (server + client safe, no hooks). */
export const PER_PAGE_OPTIONS=[10,20,25,50,100];
export function parsePerPage(raw:unknown,fallback=25):number{
 const v=Array.isArray(raw)?raw[0]:raw;
 const n=Math.floor(Number(v));
 return PER_PAGE_OPTIONS.includes(n)?n:fallback;
}
