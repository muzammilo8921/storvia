// dec30-next90: shopper request latak jaye (slow mobile data / server
// jawab hi na de) to button "Bhej rahe hain…" par hamesha atka rehta tha,
// account skeleton kabhi khatam nahi hota tha — shopper page band karke
// dobara order/payment kar sakta tha. Har shopper fetch ki had hai:
// waqt khatam = abort, phir wahi purana catch Roman tay-nahi wording
// deta hai aur button wapas milta hai. Abort ka matlab server par kaam
// nahi hua YE NAHI hai — is liye catch wording tay-nahi wali hi rakhi hai.
// OTP is helper se nahi jata (OTP untouched).
export const SHOPPER_TIMEOUT_MS = 20000;
export const CHECKOUT_TIMEOUT_MS = 30000;
export const REVALIDATE_TIMEOUT_MS = 12000;

export async function shopperFetch(
  input: string,
  init: RequestInit = {},
  timeoutMs: number = SHOPPER_TIMEOUT_MS,
): Promise<Response> {
  const ctl = new AbortController();
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) ctl.abort();
    else outer.addEventListener('abort', () => ctl.abort(), { once: true });
  }
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}
