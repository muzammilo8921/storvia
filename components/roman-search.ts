/** Roman-Urdu shopper words -> catalog words (Sebastian47/48). Search ANDs
 * every token, so "bachon ke kapray" found nothing: 'ke' is dropped and each
 * Roman word is swapped for the English stem sellers actually title products
 * with ('cloth' matches clothes/clothing, 'shoe' matches shoes). Display
 * keeps the shopper's own words; only the query sent to lib/search (full
 * results page + header predictive search) is translated. */
const ROMAN_STOP=new Set(['ke','ka','ki','ko','wala','wali','walay','mein','par','aur','bhi','hai','chahiye','walaa','liye','sath','saath']);
const ROMAN_MAP:Record<string,string>={kapray:'cloth',kapre:'cloth',kapra:'cloth',bachon:'kid',bachay:'kid',bacha:'kid',bachi:'girl',jootay:'shoe',joota:'shoe',jooti:'shoe',chappal:'sandal',ghari:'watch',ghadi:'watch',chashma:'glass',kala:'black',safaid:'white',laal:'red',neela:'blue',hara:'green',peela:'yellow',gulabi:'pink',sunehra:'gold',chandi:'silver',sasta:'sale',mehnga:'premium',naya:'new',purana:'used',bara:'large',chota:'small',lamba:'long',gents:'men',ladies:'women',larkon:'boy',larkiyon:'girl',mardana:'men',zanana:'women',khushboo:'perfume',itar:'perfume',tel:'oil',sabun:'soap',baal:'hair',chehra:'face',jild:'skin',hont:'lip',aankh:'eye',topi:'cap',dastanay:'glove',mozay:'sock',bistar:'bed',kursi:'chair',mez:'table',bartan:'kitchen',khilona:'toy',khel:'sport',kitab:'book',qalam:'pen',beg:'bag',batwa:'wallet',zanjeer:'chain',angoothi:'ring',jhumkay:'earring',haar:'necklace'};
export function romanQuery(q:string):string{
 const toks=String(q||'').toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean);
 const out=toks.filter(t=>!ROMAN_STOP.has(t)).map(t=>ROMAN_MAP[t]||t);
 return out.length?out.join(' '):q;
}
