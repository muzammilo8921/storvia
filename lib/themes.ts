export type ThemePreset={key:string;name:string;desc:string;category:string;style:string;theme:any};
// Display name is 'Pulse' (original Storvia name; formerly marketed as a
// "Zero" lifestyle theme — renamed to avoid brand collision). Key/preset
// stay 'zero' so saved stores/themes do not break.
// heroImage is real generated art (public/home-*.webp, public/products/*.webp),
// never the old /themes/*.webp recolored-wireframe placeholders.
// category/style drive the homepage theme-store filter pills; each preset
// is a distinct full-page layout (app/s/[storeSlug]/themes-redo.css), not
// a recolor: header, hero, grid, card, button and type differ per preset.
export const THEME_CATEGORIES=['All','Fashion','Beauty','Food & Grocery','Electronics','Home','Luxury'] as const;
export const THEME_PRESETS:ThemePreset[]=[
 {key:'minimal',name:'Minimal',category:'Fashion',style:'Editorial · monochrome',desc:'Monochrome editorial. Square, quiet, lots of space.',theme:{preset:'minimal',heroImage:'/home-48.webp',primary:'#0a0a0a',accent:'#0a0a0a',background:'#ffffff',text:'#111111',font:'Inter, system-ui, sans-serif',headerStyle:'minimal',cardStyle:'flat',radius:0}},
 {key:'bold',name:'Bold',category:'Fashion',style:'Streetwear · neo-brutalist',desc:'Streetwear. Hazard yellow, hard shadows, huge type.',theme:{preset:'bold',heroImage:'/products/denim-jacket.webp',primary:'#0a0a0a',accent:'#ffd400',background:'#ffffff',text:'#0a0a0a',font:"Inter, system-ui, sans-serif",headerStyle:'dark',cardStyle:'sharp',radius:0}},
 {key:'elegant',name:'Elegant',category:'Luxury',style:'Atelier · ivory & gold',desc:'Ivory atelier. Gold, serif, arch imagery.',theme:{preset:'elegant',heroImage:'/home-11.webp',primary:'#3e3428',accent:'#a67c2e',background:'#faf6ee',text:'#2b2318',font:"'Playfair Display', Georgia, 'Times New Roman', serif",headerStyle:'centered',cardStyle:'soft',radius:2}},
 {key:'fresh',name:'Fresh',category:'Food & Grocery',style:'Organic · leaf & pill',desc:'Organic grocer. Leaf cards, pill header.',theme:{preset:'fresh',heroImage:'/home-17.webp',primary:'#365314',accent:'#65a30d',background:'#f7fee7',text:'#1a2e05',font:"'Trebuchet MS', Verdana, system-ui, sans-serif",headerStyle:'classic',cardStyle:'round',radius:38}},
 {key:'luxe',name:'Dark Luxe',category:'Luxury',style:'Noir · champagne gold',desc:'Noir boutique. Champagne gold on near-black.',theme:{preset:'luxe',heroImage:'/products/scented-candle.webp',primary:'#0a0a0a',accent:'#d4af37',background:'#111111',text:'#f5f5f4',font:"'Playfair Display', Georgia, 'Times New Roman', serif",headerStyle:'dark',cardStyle:'sharp',radius:2}},
 {key:'rose',name:'Rose',category:'Beauty',style:'Romantic · blush & lace',desc:'Beauty boutique. Blush, lace, soft glow.',theme:{preset:'rose',heroImage:'/home-44.webp',primary:'#9d174d',accent:'#ec4899',background:'#fff7fa',text:'#500724',font:'Inter, system-ui, sans-serif',headerStyle:'centered',cardStyle:'round',radius:34}},
 {key:'zero',name:'Pulse',category:'Electronics',style:'Tech · black & lime',desc:'Dark tech stage. Black and electric lime.',theme:{preset:'zero',heroImage:'/products/smart-watch.webp',primary:'#070807',accent:'#a3e635',background:'#070807',text:'#f4f7f0',font:'Inter, system-ui, sans-serif',headerStyle:'dark',cardStyle:'round',radius:28}},
 {key:'market',name:'Market',category:'Food & Grocery',style:'Marketplace · deals grid',desc:'Marketplace. Dense deals grid, orange prices.',theme:{preset:'market',heroImage:'/home-46.webp',primary:'#131a22',accent:'#f26d21',background:'#f4f5f7',text:'#17202a',font:'Inter, system-ui, sans-serif',headerStyle:'dark',cardStyle:'soft',radius:14}},
 {key:'studio',name:'Studio',category:'Home',style:'Showroom · room sets',desc:'Home showroom. Room sets, yellow price tags.',theme:{preset:'studio',heroImage:'/home-28.webp',primary:'#0058a3',accent:'#0058a3',background:'#ffffff',text:'#111111',font:'Inter, system-ui, sans-serif',headerStyle:'classic',cardStyle:'sharp',radius:8}},
];
