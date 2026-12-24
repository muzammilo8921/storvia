/** Featured image per theme = screenshot of that theme's full homepage (Dec 22 2026). Hero photo stays /themes/<key>.webp.
 * Files live in public/themes/<key>.webp; each preset in lib/themes.ts also
 * carries theme.heroImage pointing here, so onboarding (lib/onboarding.ts
 * themeForStore), the theme editor and the storefront hero all use it.
 * width/height are the files' intrinsic pixels (verified 2026-12-22).
 * minimal/luxe/rose are clean photo crops: the originals were full website
 * mockups whose baked-in skeleton bars showed through the storefront hero.
 * Consumers rendering previews should pass width/height (or the aspect
 * ratio) so the box is reserved before the image loads (no layout shift). */
export const THEME_IMAGES:Record<string,{src:string;alt:string;width:number;height:number}> = {
  minimal:{src:'/themes/preview-minimal.webp',alt:'Minimal theme — monochrome editorial storefront',width:1280,height:900},
  bold:{src:'/themes/preview-bold.webp',alt:'Bold theme — hazard-yellow neo-brutalist streetwear flat-lay',width:1280,height:900},
  elegant:{src:'/themes/preview-elegant.webp',alt:'Elegant theme — ivory atelier with silk garments and gold rail',width:1280,height:900},
  fresh:{src:'/themes/preview-fresh.webp',alt:'Fresh theme — organic market crate of vegetables, citrus and honey',width:1280,height:900},
  luxe:{src:'/themes/preview-luxe.webp',alt:'Dark Luxe theme — noir and champagne-gold boutique',width:1280,height:900},
  rose:{src:'/themes/preview-rose.webp',alt:'Rose theme — blush romantic beauty boutique',width:1280,height:900},
  zero:{src:'/themes/preview-zero.webp',alt:'Zero theme — dark tech-lifestyle storefront',width:1280,height:900},
  market:{src:'/themes/preview-market.webp',alt:'Market theme — marketplace deals storefront',width:1280,height:900},
  studio:{src:'/themes/preview-studio.webp',alt:'Studio theme — clean home storefront',width:1280,height:900},
};
export const themeImage=(key?:string|null)=>THEME_IMAGES[key||'']||THEME_IMAGES.minimal;
export const isThemeImage=(url?:string|null)=>!!url&&url.startsWith('/themes/');
