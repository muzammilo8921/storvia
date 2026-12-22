/** Generated preview/hero image per built-in theme preset (agent 92).
 * Files live in public/themes/<key>.webp; each preset in lib/themes.ts also
 * carries theme.heroImage pointing here, so onboarding (lib/onboarding.ts
 * themeForStore), the theme editor and the storefront hero all use it.
 * width/height are the files' intrinsic pixels (verified 2026-12-22).
 * minimal/luxe/rose are clean photo crops: the originals were full website
 * mockups whose baked-in skeleton bars showed through the storefront hero.
 * Consumers rendering previews should pass width/height (or the aspect
 * ratio) so the box is reserved before the image loads (no layout shift). */
export const THEME_IMAGES:Record<string,{src:string;alt:string;width:number;height:number}> = {
  minimal:{src:'/themes/minimal.webp',alt:'Minimal theme — monochrome editorial storefront',width:1280,height:566},
  bold:{src:'/themes/bold.webp',alt:'Bold theme — hazard-yellow neo-brutalist streetwear flat-lay',width:1280,height:720},
  elegant:{src:'/themes/elegant.webp',alt:'Elegant theme — ivory atelier with silk garments and gold rail',width:1280,height:720},
  fresh:{src:'/themes/fresh.webp',alt:'Fresh theme — organic market crate of vegetables, citrus and honey',width:1280,height:720},
  luxe:{src:'/themes/luxe.webp',alt:'Dark Luxe theme — noir and champagne-gold boutique',width:1280,height:812},
  rose:{src:'/themes/rose.webp',alt:'Rose theme — blush romantic beauty boutique',width:1280,height:522},
};
export const themeImage=(key?:string|null)=>THEME_IMAGES[key||'']||THEME_IMAGES.minimal;
export const isThemeImage=(url?:string|null)=>!!url&&url.startsWith('/themes/');
