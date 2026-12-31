/** Featured image per theme = render of that preset's real storefront
 * layout (header/hero/grid from themes-redo.css + themes-distinct.css,
 * 1200x800, regenerated 2026-12-26 — the old files were one placeholder
 * graphic recolored 9 ways). Hero art stays /themes/<key>.webp
 * (1600x1000 abstract art, no baked text); each preset in lib/themes.ts
 * carries theme.heroImage pointing there, so onboarding (lib/onboarding.ts
 * themeForStore), the theme editor and the storefront hero all use it.
 * Consumers rendering previews should pass width/height (or the aspect
 * ratio) so the box is reserved before the image loads (no layout shift). */
export const THEME_IMAGES:Record<string,{src:string;alt:string;width:number;height:number}> = {
  minimal:{src:'/home-48.webp',alt:'Minimal theme — monochrome editorial storefront',width:1200,height:800},
  bold:{src:'/products/denim-jacket.webp',alt:'Bold theme preview — white stage, hazard yellow, square cards',width:1200,height:800},
  elegant:{src:'/home-11.webp',alt:'Elegant theme — ivory atelier, centered serif masthead, arch imagery',width:1200,height:800},
  fresh:{src:'/home-17.webp',alt:'Fresh theme preview — pale green, pill header, leaf-round cards',width:1200,height:800},
  luxe:{src:'/products/scented-candle.webp',alt:'Dark Luxe theme — noir and champagne-gold boutique',width:1200,height:800},
  rose:{src:'/home-44.webp',alt:'Rose theme — blush romantic beauty boutique',width:1200,height:800},
  zero:{src:'/products/smart-watch.webp',alt:'Pulse theme — dark tech-stage storefront',width:1200,height:800},
  market:{src:'/home-46.webp',alt:'Market theme preview — dark header, orange deals, dense grid',width:1200,height:800},
  studio:{src:'/home-28.webp',alt:'Studio theme — white home-showroom storefront with blue and yellow accents',width:1200,height:800},
};
// dec30-next78: THEME_IMAGES['constructor'] is a function, rendered as
// the preview image; unknown presets keep the minimal fallback.
export const themeImage=(key?:string|null)=>
  (key&&Object.prototype.hasOwnProperty.call(THEME_IMAGES,key)?THEME_IMAGES[key]:THEME_IMAGES.minimal);
export const isThemeImage=(url?:string|null)=>!!url&&(url.startsWith('/themes/')||Object.values(THEME_IMAGES).some(t=>t.src===url));
