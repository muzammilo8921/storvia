/** Roman-Urdu shopper words -> catalog words (Sebastian47/48). Search ANDs
 * every token, so "bachon ke kapray" found nothing: 'ke' is dropped and each
 * Roman word is swapped for the English stem sellers actually title products
 * with ('cloth' matches clothes/clothing, 'shoe' matches shoes). Display
 * keeps the shopper's own words; only the query sent to lib/search (full
 * results page + header predictive search) is translated. */
const ROMAN_STOP=new Set(['ke','ka','ki','ko','wala','wali','walay','mein','par','aur','bhi','hai','chahiye','walaa','liye','sath','saath','mujhe','mujhay','kuch','koi','acha','achi','best','dikhao','dikha','batao','price','qemat','kitne','kitna','rupay','rupees','rs','walaa','waliay','chahye','lena','leni','karna','karo','please','plz']);
const ROMAN_MAP:Record<string,string>={kapray:'cloth',kapre:'cloth',kapra:'cloth',bachon:'kid',bachay:'kid',bacha:'kid',bachi:'girl',jootay:'shoe',joota:'shoe',jooti:'shoe',chappal:'sandal',ghari:'watch',ghadi:'watch',chashma:'glass',kala:'black',safaid:'white',laal:'red',neela:'blue',hara:'green',peela:'yellow',gulabi:'pink',sunehra:'gold',chandi:'silver',sasta:'sale',mehnga:'premium',naya:'new',purana:'used',bara:'large',chota:'small',lamba:'long',gents:'men',ladies:'women',larkon:'boy',larkiyon:'girl',mardana:'men',zanana:'women',khushboo:'perfume',itar:'perfume',tel:'oil',sabun:'soap',baal:'hair',chehra:'face',jild:'skin',hont:'lip',aankh:'eye',topi:'cap',dastanay:'glove',mozay:'sock',bistar:'bed',kursi:'chair',mez:'table',bartan:'kitchen',khilona:'toy',khel:'sport',kitab:'book',qalam:'pen',beg:'bag',batwa:'wallet',zanjeer:'chain',angoothi:'ring',jhumkay:'earring',haar:'necklace',kurta:'kurta',kameez:'shirt',shalwar:'trouser',dupatta:'dupatta',abaya:'abaya',hijab:'hijab',burqa:'abaya',sari:'saree',lehenga:'lehenga',jacket:'jacket',sardi:'winter',garmi:'summer',barsaat:'rain',pani:'water',botal:'bottle',glass:'glass',plate:'plate',chammach:'spoon',kanta:'fork',chaku:'knife',degchi:'pot',tawa:'pan',kadhai:'pan',mixer:'blender',juicer:'juicer',pankha:'fan',batti:'light',bulb:'bulb',charger:'charger',mobile:'phone',fone:'phone',cover:'case',headphone:'headphone',speaker:'speaker',ghariyan:'watch',sonay:'gold',chaandi:'silver',heera:'diamond',moti:'pearl',makeup:'makeup',lipstick:'lipstick',surkhi:'lipstick',kajal:'eyeliner',mehndi:'henna',cream:'cream',lotion:'lotion',shampoo:'shampoo',toothpaste:'toothpaste',brush:'brush',kanghi:'comb',aaina:'mirror',tauliya:'towel',chadar:'sheet',razai:'quilt',takiya:'pillow',gadda:'mattress',sofa:'sofa',almari:'wardrobe',darwaza:'door',khidki:'window',parada:'curtain',qaleen:'carpet',dawaa:'medicine',vitamin:'vitamin',bachpan:'baby',diaper:'diaper',doodh:'milk',khana:'food',chai:'tea',coffee:'coffee',mithaas:'sweet',namkeen:'snack',biscuit:'biscuit',chocolate:'chocolate',khajur:'date',badam:'almond',kaju:'cashew',pista:'pistachio',akhrot:'walnut',seb:'apple',kela:'banana',aam:'mango',angoor:'grape',santra:'orange',tarbooz:'watermelon',kharbooza:'melon',sabzi:'vegetable',aaloo:'potato',pyaaz:'onion',tamatar:'tomato',mirch:'chili',lehsun:'garlic',adrak:'ginger',gosht:'meat',murgi:'chicken',machli:'fish',anda:'egg',chawal:'rice',aata:'flour',cheeni:'sugar',namak:'salt',ghee:'ghee',shahad:'honey',kapron:'cloth',joton:'shoe',sandalain:'sandal',aankhon:'eye',baalon:'hair',chehray:'face',haath:'hand',pair:'foot',gala:'neck',kaan:'ear',naak:'nose',munh:'mouth',daant:'teeth',kamar:'waist',seena:'chest'};
/** dec30-next100: Urdu-script keyboard wala shopper (کرتہ، بچوں کے کپڑے)
 * pehle waisa hi server ko jata tha aur English/Roman title se kabhi match
 * nahi hota tha — "kuch nahi mila". Mixed "kala کرتہ" mein Urdu lafz gir
 * jata tha. Ab wahi map Urdu script par bhi: Arabic-keyboard haroof
 * (ك/ي/ة), diacritic, ZWNJ aur Urdu/Arabic digits normalize hote hain.
 * Na-maloom Urdu lafz akela ho to waisa hi jata hai (seller ne title Urdu
 * mein rakha ho to mil jaye); koi mapped lafz mil jaye to na-maloom Urdu
 * lafz AND mein zero-result na kare, is liye gir jata hai. */
const normUrdu=(s:string)=>s
 .replace(/[ً-ٰٟـ‌‍]/g,'')
 .replace(/ك/g,'ک').replace(/[يى]/g,'ی').replace(/ة/g,'ہ').replace(/ھ/g,'ہ')
 .replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x06f0))
 .replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x0660));
const URDU_STOP=new Set(['کے','کا','کی','کو','میں','پر','اور','بھی','ہے','ہیں','چاہیے','والا','والی','والے','لیے','ساتھ','مجھے','کچھ','کوئی','اچھا','اچھی','بہترین','دکھاؤ','بتاؤ','قیمت','کتنے','کتنا','روپے','روپیہ','لینا','لینی','کرنا','کرو','براہ','مہربانی'].map(normUrdu));
const URDU_MAP:Record<string,string>=Object.fromEntries(Object.entries({
 'کپڑے':'cloth','کپڑا':'cloth','کپڑوں':'cloth','بچوں':'kid','بچے':'kid','بچہ':'kid','بچی':'girl',
 'جوتے':'shoe','جوتا':'shoe','جوتی':'shoe','جوتوں':'shoe','چپل':'sandal','گھڑی':'watch','گھڑیاں':'watch',
 'چشمہ':'glass','کالا':'black','سفید':'white','لال':'red','نیلا':'blue','ہرا':'green','پیلا':'yellow',
 'گلابی':'pink','سنہرا':'gold','چاندی':'silver','سستا':'sale','مہنگا':'premium','نیا':'new','پرانا':'used',
 'بڑا':'large','چھوٹا':'small','لمبا':'long','مردانہ':'men','زنانہ':'women','مرد':'men','عورت':'women',
 'خواتین':'women','لڑکوں':'boy','لڑکا':'boy','لڑکیوں':'girl','لڑکی':'girl','خوشبو':'perfume','عطر':'perfume',
 'تیل':'oil','صابن':'soap','بال':'hair','بالوں':'hair','چہرہ':'face','چہرے':'face','جلد':'skin',
 'ہونٹ':'lip','آنکھ':'eye','آنکھوں':'eye','ٹوپی':'cap','دستانے':'glove','موزے':'sock','بستر':'bed',
 'کرسی':'chair','میز':'table','برتن':'kitchen','کھلونا':'toy','کھیل':'sport','کتاب':'book','قلم':'pen',
 'بیگ':'bag','بٹوا':'wallet','زنجیر':'chain','انگوٹھی':'ring','جھمکے':'earring','ہار':'necklace',
 'کرتہ':'kurta','کرتا':'kurta','قمیض':'shirt','شلوار':'trouser','دوپٹہ':'dupatta','عبایا':'abaya',
 'حجاب':'hijab','برقع':'abaya','ساڑی':'saree','لہنگا':'lehenga','جیکٹ':'jacket','سردی':'winter',
 'گرمی':'summer','برسات':'rain','پانی':'water','بوتل':'bottle','گلاس':'glass','پلیٹ':'plate',
 'چمچ':'spoon','کانٹا':'fork','چاقو':'knife','دیگچی':'pot','توا':'pan','کڑھائی':'pan','مکسر':'mixer',
 'جوسر':'juicer','پنکھا':'fan','بتی':'light','بلب':'bulb','چارجر':'charger','موبائل':'phone',
 'فون':'phone','کور':'case','ہیڈفون':'headphone','اسپیکر':'speaker','سونے':'gold','سونا':'gold',
 'ہیرا':'diamond','موتی':'pearl','میک':'makeup','سرخی':'lipstick','کاجل':'eyeliner','مہندی':'henna',
 'کریم':'cream','لوشن':'lotion','شیمپو':'shampoo','برش':'brush','کنگھی':'comb','آئینہ':'mirror',
 'تولیہ':'towel','چادر':'sheet','رضائی':'quilt','تکیہ':'pillow','گدا':'mattress','صوفہ':'sofa',
 'الماری':'wardrobe','دروازہ':'door','کھڑکی':'window','پردہ':'curtain','قالین':'carpet',
 'دوا':'medicine','دوائی':'medicine','وٹامن':'vitamin','بچپن':'baby','ڈائپر':'diaper','دودھ':'milk',
 'کھانا':'food','چائے':'tea','کافی':'coffee','مٹھاس':'sweet','نمکین':'snack','بسکٹ':'biscuit',
 'چاکلیٹ':'chocolate','کھجور':'date','بادام':'almond','کاجو':'cashew','پستہ':'pistachio',
 'اخروٹ':'walnut','سیب':'apple','کیلا':'banana','آم':'mango','انگور':'grape','سنترہ':'orange',
 'تربوز':'watermelon','خربوزہ':'melon','سبزی':'vegetable','آلو':'potato','پیاز':'onion',
 'ٹماٹر':'tomato','مرچ':'chili','لہسن':'garlic','ادرک':'ginger','گوشت':'meat','مرغی':'chicken',
 'مچھلی':'fish','انڈا':'egg','چاول':'rice','آٹا':'flour','چینی':'sugar','نمک':'salt','گھی':'ghee',
 'شہد':'honey','سینڈل':'sandal','ہاتھ':'hand','پیر':'foot','گلا':'neck','کان':'ear','ناک':'nose',
 'منہ':'mouth','دانت':'teeth','کمر':'waist','سینہ':'chest','سائز':'size','رنگ':'color',
}).map(([k,v])=>[normUrdu(k),v]));
const isUrduTok=(t:string)=>/[؀-ۿ]/.test(t);
export function romanQuery(q:string):string{
 const toks=normUrdu(String(q||'').toLowerCase()).split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
 const out:string[]=[];
 for(const t of toks){
  if(ROMAN_STOP.has(t)||URDU_STOP.has(t))continue;
  const m=ROMAN_MAP[t]||URDU_MAP[t];
  if(m){out.push(m);continue}
  if(isUrduTok(t))continue; // na-maloom Urdu: mapped lafz ke sath AND zero na kare
  out.push(t); // brand / English lafz waisa hi
 }
 return out.length?out.join(' '):q;
}
