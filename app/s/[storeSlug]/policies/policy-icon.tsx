import type {PolicyKey} from '@/lib/policies';

// Stroke icons for the five standard policies (improve100 r3-083).
// Decorative only — the adjacent title text names each policy.
const PATHS:Record<PolicyKey,React.ReactNode>={
 refund:<><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></>,
 privacy:<><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></>,
 terms:<><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/></>,
 shipping:<><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7"/><circle cx="7" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/></>,
 contact:<><path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/></>,
};
export function PolicyIcon({policyKey}:{policyKey:PolicyKey}){
 return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
  {PATHS[policyKey]}</svg>;
}
export function PolicyChevron(){
 return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
  <path d="M9 5l7 7-7 7"/></svg>;
}
