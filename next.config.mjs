/** @type {import('next').NextConfig} */
const nextConfig={
 compress:true,poweredByHeader:false,reactStrictMode:true,
 images:{formats:['image/avif','image/webp'],minimumCacheTTL:86400,deviceSizes:[360,640,750,828,1080,1200,1920],imageSizes:[64,96,128,256,384],remotePatterns:[{protocol:'https',hostname:'**'},{protocol:'http',hostname:'**'}]},
 async headers(){return[{source:'/:path*',headers:[
  {key:'X-Content-Type-Options',value:'nosniff'},
  {key:'X-Frame-Options',value:'DENY'},
  {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
  {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
  {key:'Strict-Transport-Security',value:'max-age=63072000; includeSubDomains'}
 ]},
  {source:'/:all*(webp|png|jpg|jpeg|svg|ico)',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]},
  {source:'/themes/:path*',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]},
  {source:'/app-icons/:path*',headers:[{key:'Cache-Control',value:'public, max-age=86400, stale-while-revalidate=604800'}]}
 ]}
};
export default nextConfig;
