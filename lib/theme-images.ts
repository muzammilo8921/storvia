/** Featured image per theme = preview mockup in that theme's colours/layout
 * (not a screenshot of a live store). Hero photo stays /themes/<key>.webp.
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
  bold:{src:'/themes/preview-bold.webp',alt:'Bold theme preview — white stage, hazard yellow, square cards',width:1280,height:900},
  elegant:{src:'/themes/preview-elegant.webp',alt:'Elegant theme — ivory atelier with silk garments and gold rail',width:1280,height:900},
  fresh:{src:'/themes/preview-fresh.webp',alt:'Fresh theme preview — pale green, pill header, leaf-round cards',width:1280,height:900},
  luxe:{src:'/themes/preview-luxe.webp',alt:'Dark Luxe theme — noir and champagne-gold boutique',width:1280,height:900},
  rose:{src:'/themes/preview-rose.webp',alt:'Rose theme — blush romantic beauty boutique',width:1280,height:900},
  zero:{src:'/themes/preview-zero.webp',alt:'Pulse theme — dark tech-stage storefront',width:1280,height:900},
  market:{src:'/themes/preview-market.webp',alt:'Market theme preview — dark header, orange deals, dense grid',width:1280,height:900},
  studio:{src:'/themes/preview-studio.webp',alt:'Studio theme — white home-showroom storefront with blue and yellow accents',width:1280,height:900},
};
export const themeImage=(key?:string|null)=>THEME_IMAGES[key||'']||THEME_IMAGES.minimal;
export const isThemeImage=(url?:string|null)=>!!url&&url.startsWith('/themes/');
