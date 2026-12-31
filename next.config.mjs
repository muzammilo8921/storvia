/** @type {import('next').NextConfig} */
const nextConfig={
 // Guessed/bookmarked platform URLs land on the real homepage sections
 // instead of a 404 (there is no separate /pricing page).
 async redirects(){return[
  {source:'/pricing',destination:'/#pricing',permanent:false},
  {source:'/plans',destination:'/#pricing',permanent:false},
  {source:'/features',destination:'/#features',permanent:false},
  {source:'/themes',destination:'/#themes',permanent:false},
  {source:'/apps',destination:'/#apps',permanent:false},
  {source:'/help',destination:'/support',permanent:false},
  {source:'/contact',destination:'/support',permanent:false},
  {source:'/refunds',destination:'/refund',permanent:false},
  {source:'/terms-of-service',destination:'/terms',permanent:false},
  {source:'/privacy-policy',destination:'/privacy',permanent:false},
  {source:'/register',destination:'/signup',permanent:false},
  {source:'/sign-up',destination:'/signup',permanent:false},
  {source:'/signin',destination:'/login',permanent:false},
  {source:'/log-in',destination:'/login',permanent:false},
  {source:'/create-store',destination:'/signup',permanent:false},
  {source:'/faqs',destination:'/faq',permanent:false},
  {source:'/help-center',destination:'/support',permanent:false},
  {source:'/home',destination:'/',permanent:false},
  {source:'/get-started',destination:'/signup',permanent:false},
  {source:'/start',destination:'/signup',permanent:false},
  {source:'/refund-policy',destination:'/refund',permanent:false},
  {source:'/terms-and-conditions',destination:'/terms',permanent:false},
  {source:'/domain',destination:'/faq#faq-can-i-use-my-own-domain-',permanent:false},
  {source:'/domains',destination:'/faq#faq-can-i-use-my-own-domain-',permanent:false},
  {source:'/about',destination:'/',permanent:false},
  {source:'/contact-us',destination:'/support',permanent:false},
  {source:'/sell',destination:'/signup',permanent:false},
  {source:'/start-selling',destination:'/signup',permanent:false},
 ]},
 compress:true,poweredByHeader:false,reactStrictMode:true,
 // Build marker for footer: same commit health reports, inlined at build.
 env:{NEXT_PUBLIC_BUILD_HASH:(process.env.VERCEL_GIT_COMMIT_SHA||'').slice(0,7)},
 images:{formats:['image/avif','image/webp'],minimumCacheTTL:86400,deviceSizes:[360,640,750,828,1080,1200,1920],imageSizes:[64,96,128,256,384],remotePatterns:[] /* no remote image optimizer: /_next/image?url= must not fetch arbitrary/internal URLs (SSRF); merchant images render via <img> */},
 async headers(){return[{source:'/:path*',headers:[
  {key:'X-Content-Type-Options',value:'nosniff'},
  {key:'X-Frame-Options',value:'DENY'},
  {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
  {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(), payment=(self), usb=(), serial=(), bluetooth=(), interest-cohort=()'},
  {key:'Cross-Origin-Opener-Policy',value:'same-origin'},
  {key:'X-Permitted-Cross-Domain-Policies',value:'none'},
  {key:'Origin-Agent-Cluster',value:'?1'},
  {key:'X-DNS-Prefetch-Control',value:'off'},
  {key:'Strict-Transport-Security',value:'max-age=63072000; includeSubDomains'},
  {key:'Reporting-Endpoints',value:'csp-endpoint="/api/csp-report"'},
  // CSP: custom-section HTML/CSS is sanitized + scoped (lib/sanitize.ts);
  // this is the second wall — merchant markup can never load a script.
  // Allowlist = Next inline bootstrap + the pixel/font hosts the platform
  // itself injects (Meta/TikTok/GA/GTM, Google Fonts). Images stay broad
  // because product/section images may be any merchant https URL.
  {key:'Content-Security-Policy',value:[
   "default-src 'self'",
   // Dev only: Next HMR/react-refresh evals modules; without this the
   // whole app fails to hydrate locally (every button dead). Prod unchanged.
   `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV==='production'?'':" 'unsafe-eval'"} https://connect.facebook.net https://analytics.tiktok.com https://www.googletagmanager.com`,
   "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
   "img-src 'self' data: blob: https:",
   "font-src 'self' data: https://fonts.gstatic.com",
   "connect-src 'self' https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://www.google-analytics.com https://www.googletagmanager.com",
   "frame-src https://www.googletagmanager.com https://www.youtube-nocookie.com https://player.vimeo.com",
   "media-src 'self' https: blob:",
   "object-src 'none'","base-uri 'none'",
   // Inline event-handler attributes never run (sanitizer strips them;
   // React attaches via JS): script-src-attr 'none' closes that XSS
   // shape even while script-src keeps 'unsafe-inline' for the Next
   // bootstrap + locale/print inline scripts (nonce plumbing needs
   // layout/UI changes + dynamic rendering — residual, next35 manifest).
   "script-src-attr 'none'","style-src-attr 'unsafe-inline'",
   // PayFast hosted checkout is a browser form POST to its IPG hosts
   // (live ipg1 / sandbox ipguat, lib/payment-connections.ts).
   "form-action 'self' https://ipg1.apps.net.pk https://ipguat.apps.net.pk","frame-ancestors 'none'",
   "worker-src 'self'","manifest-src 'self'",
   // Violations land in ActivityLog via /api/csp-report (directive+origin only).
   // report-uri is deprecated and ignored by some browsers; report-to
   // (with the Reporting-Endpoints header below) is the current path.
   "report-uri /api/csp-report","report-to csp-endpoint",
   ...(process.env.NODE_ENV==='production'?["upgrade-insecure-requests"]:[]),
  ].join('; ')}
 ]},
  // Authenticated/sensitive APIs: never store (OTP, session, orders, settings).
  {source:'/api/auth/:path*',headers:[{key:'Cache-Control',value:'private, no-store'}]},
  {source:'/api/dashboard/:path*',headers:[{key:'Cache-Control',value:'private, no-store'}]},
  {source:'/api/owner/:path*',headers:[{key:'Cache-Control',value:'private, no-store'}]},
  {source:'/:all*(webp|png|jpg|jpeg|svg|ico)',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]},
  {source:'/themes/:path*',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]},
  {source:'/app-icons/:path*',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]}
 ]}
};
export default nextConfig;
