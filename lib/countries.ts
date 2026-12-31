// All countries (ISO 3166-1 alpha-2), dial codes and primary currency.
// Data: countries-list (MIT, annexare/Countries). Flag emoji is derived
// from the ISO code, so no image assets are needed.
export interface Country{code:string;name:string;dial:string;currency:string;flag:string}
const RAW=`AF|Afghanistan|93|AFN
AX|Aland|358|EUR
AL|Albania|355|ALL
DZ|Algeria|213|DZD
AS|American Samoa|1684|USD
AD|Andorra|376|EUR
AO|Angola|244|AOA
AI|Anguilla|1264|XCD
AQ|Antarctica|672|USD
AG|Antigua and Barbuda|1268|XCD
AR|Argentina|54|ARS
AM|Armenia|374|AMD
AW|Aruba|297|AWG
AU|Australia|61|AUD
AT|Austria|43|EUR
AZ|Azerbaijan|994|AZN
BS|Bahamas|1242|BSD
BH|Bahrain|973|BHD
BD|Bangladesh|880|BDT
BB|Barbados|1246|BBD
BY|Belarus|375|BYN
BE|Belgium|32|EUR
BZ|Belize|501|BZD
BJ|Benin|229|XOF
BM|Bermuda|1441|BMD
BT|Bhutan|975|BTN
BO|Bolivia|591|BOB
BQ|Bonaire|5997|USD
BA|Bosnia and Herzegovina|387|BAM
BW|Botswana|267|BWP
BV|Bouvet Island|47|NOK
BR|Brazil|55|BRL
IO|British Indian Ocean Territory|246|USD
VG|British Virgin Islands|1284|USD
BN|Brunei|673|BND
BG|Bulgaria|359|BGN
BF|Burkina Faso|226|XOF
BI|Burundi|257|BIF
KH|Cambodia|855|KHR
CM|Cameroon|237|XAF
CA|Canada|1|CAD
CV|Cape Verde|238|CVE
KY|Cayman Islands|1345|KYD
CF|Central African Republic|236|XAF
TD|Chad|235|XAF
CL|Chile|56|CLP
CN|China|86|CNY
CX|Christmas Island|61|AUD
CC|Cocos (Keeling) Islands|61|AUD
CO|Colombia|57|COP
KM|Comoros|269|KMF
CK|Cook Islands|682|NZD
CR|Costa Rica|506|CRC
HR|Croatia|385|EUR
CU|Cuba|53|CUP
CW|Curacao|5999|XCG
CY|Cyprus|357|EUR
CZ|Czech Republic|420|CZK
CD|Democratic Republic of the Congo|243|CDF
DK|Denmark|45|DKK
DJ|Djibouti|253|DJF
DM|Dominica|1767|XCD
DO|Dominican Republic|1809|DOP
TL|East Timor|670|USD
EC|Ecuador|593|USD
EG|Egypt|20|EGP
SV|El Salvador|503|USD
GQ|Equatorial Guinea|240|XAF
ER|Eritrea|291|ERN
EE|Estonia|372|EUR
SZ|Eswatini|268|SZL
ET|Ethiopia|251|ETB
FK|Falkland Islands|500|FKP
FO|Faroe Islands|298|DKK
FJ|Fiji|679|FJD
FI|Finland|358|EUR
FR|France|33|EUR
GF|French Guiana|594|EUR
PF|French Polynesia|689|XPF
TF|French Southern Territories|262|EUR
GA|Gabon|241|XAF
GM|Gambia|220|GMD
GE|Georgia|995|GEL
DE|Germany|49|EUR
GH|Ghana|233|GHS
GI|Gibraltar|350|GIP
GR|Greece|30|EUR
GL|Greenland|299|DKK
GD|Grenada|1473|XCD
GP|Guadeloupe|590|EUR
GU|Guam|1671|USD
GT|Guatemala|502|GTQ
GG|Guernsey|44|GBP
GN|Guinea|224|GNF
GW|Guinea-Bissau|245|XOF
GY|Guyana|592|GYD
HT|Haiti|509|HTG
HM|Heard Island and McDonald Islands|61|AUD
HN|Honduras|504|HNL
HK|Hong Kong|852|HKD
HU|Hungary|36|HUF
IS|Iceland|354|ISK
IN|India|91|INR
ID|Indonesia|62|IDR
IR|Iran|98|IRR
IQ|Iraq|964|IQD
IE|Ireland|353|EUR
IM|Isle of Man|44|GBP
IL|Israel|972|ILS
IT|Italy|39|EUR
CI|Ivory Coast|225|XOF
JM|Jamaica|1876|JMD
JP|Japan|81|JPY
JE|Jersey|44|GBP
JO|Jordan|962|JOD
KZ|Kazakhstan|7|KZT
KE|Kenya|254|KES
KI|Kiribati|686|AUD
XK|Kosovo|383|EUR
KW|Kuwait|965|KWD
KG|Kyrgyzstan|996|KGS
LA|Laos|856|LAK
LV|Latvia|371|EUR
LB|Lebanon|961|LBP
LS|Lesotho|266|LSL
LR|Liberia|231|LRD
LY|Libya|218|LYD
LI|Liechtenstein|423|CHF
LT|Lithuania|370|EUR
LU|Luxembourg|352|EUR
MO|Macao|853|MOP
MG|Madagascar|261|MGA
MW|Malawi|265|MWK
MY|Malaysia|60|MYR
MV|Maldives|960|MVR
ML|Mali|223|XOF
MT|Malta|356|EUR
MH|Marshall Islands|692|USD
MQ|Martinique|596|EUR
MR|Mauritania|222|MRU
MU|Mauritius|230|MUR
YT|Mayotte|262|EUR
MX|Mexico|52|MXN
FM|Micronesia|691|USD
MD|Moldova|373|MDL
MC|Monaco|377|EUR
MN|Mongolia|976|MNT
ME|Montenegro|382|EUR
MS|Montserrat|1664|XCD
MA|Morocco|212|MAD
MZ|Mozambique|258|MZN
MM|Myanmar (Burma)|95|MMK
NA|Namibia|264|NAD
NR|Nauru|674|AUD
NP|Nepal|977|NPR
NL|Netherlands|31|EUR
NC|New Caledonia|687|XPF
NZ|New Zealand|64|NZD
NI|Nicaragua|505|NIO
NE|Niger|227|XOF
NG|Nigeria|234|NGN
NU|Niue|683|NZD
NF|Norfolk Island|672|AUD
KP|North Korea|850|KPW
MK|North Macedonia|389|MKD
MP|Northern Mariana Islands|1670|USD
NO|Norway|47|NOK
OM|Oman|968|OMR
PK|Pakistan|92|PKR
PW|Palau|680|USD
PS|Palestine|970|ILS
PA|Panama|507|PAB
PG|Papua New Guinea|675|PGK
PY|Paraguay|595|PYG
PE|Peru|51|PEN
PH|Philippines|63|PHP
PN|Pitcairn Islands|64|NZD
PL|Poland|48|PLN
PT|Portugal|351|EUR
PR|Puerto Rico|1787|USD
QA|Qatar|974|QAR
CG|Republic of the Congo|242|XAF
RE|Reunion|262|EUR
RO|Romania|40|RON
RU|Russia|7|RUB
RW|Rwanda|250|RWF
BL|Saint Barthelemy|590|EUR
SH|Saint Helena|290|SHP
KN|Saint Kitts and Nevis|1869|XCD
LC|Saint Lucia|1758|XCD
MF|Saint Martin|590|EUR
PM|Saint Pierre and Miquelon|508|EUR
VC|Saint Vincent and the Grenadines|1784|XCD
WS|Samoa|685|WST
SM|San Marino|378|EUR
ST|Sao Tome and Principe|239|STN
SA|Saudi Arabia|966|SAR
SN|Senegal|221|XOF
RS|Serbia|381|RSD
SC|Seychelles|248|SCR
SL|Sierra Leone|232|SLE
SG|Singapore|65|SGD
SX|Sint Maarten|1721|XCG
SK|Slovakia|421|EUR
SI|Slovenia|386|EUR
SB|Solomon Islands|677|SBD
SO|Somalia|252|SOS
ZA|South Africa|27|ZAR
GS|South Georgia and the South Sandwich Islands|500|GBP
KR|South Korea|82|KRW
SS|South Sudan|211|SSP
ES|Spain|34|EUR
LK|Sri Lanka|94|LKR
SD|Sudan|249|SDG
SR|Suriname|597|SRD
SJ|Svalbard and Jan Mayen|47|NOK
SE|Sweden|46|SEK
CH|Switzerland|41|CHF
SY|Syria|963|SYP
TW|Taiwan|886|TWD
TJ|Tajikistan|992|TJS
TZ|Tanzania|255|TZS
TH|Thailand|66|THB
TG|Togo|228|XOF
TK|Tokelau|690|NZD
TO|Tonga|676|TOP
TT|Trinidad and Tobago|1868|TTD
TN|Tunisia|216|TND
TR|Turkey|90|TRY
TM|Turkmenistan|993|TMT
TC|Turks and Caicos Islands|1649|USD
TV|Tuvalu|688|AUD
UM|U.S. Minor Outlying Islands|1|USD
VI|U.S. Virgin Islands|1340|USD
UG|Uganda|256|UGX
UA|Ukraine|380|UAH
AE|United Arab Emirates|971|AED
GB|United Kingdom|44|GBP
US|United States|1|USD
UY|Uruguay|598|UYU
UZ|Uzbekistan|998|UZS
VU|Vanuatu|678|VUV
VA|Vatican City|39|EUR
VE|Venezuela|58|VES
VN|Vietnam|84|VND
WF|Wallis and Futuna|681|XPF
EH|Western Sahara|212|MAD
YE|Yemen|967|YER
ZM|Zambia|260|ZMW
ZW|Zimbabwe|263|ZWG`;
export const flagEmoji=(code:string)=>/^[A-Za-z]{2}$/.test(code)
 ?String.fromCodePoint(...[...code.toUpperCase()].map(ch=>0x1f1e6+ch.charCodeAt(0)-65)):'🌐';
export const ALL_COUNTRIES:Country[]=RAW.split('\n').map(line=>{
 const[code,name,dial,currency]=line.split('|');
 return{code,name,dial,currency,flag:flagEmoji(code)};
});
export const countryByCode=(code?:string|null)=>ALL_COUNTRIES.find(c=>c.code===String(code||'').trim().toUpperCase());

// Canonical country resolution: ISO alpha-2, stored display name, or a
// common alias (UK, USA, UAE, Holland, Czechia, Turkiye, alpha-3, ...)
// all resolve to the one ISO code. Unknown input returns null — callers
// must fail closed (reject / no match), never guess a country.
const COUNTRY_ALIASES:Record<string,string>={
 uk:'GB','united kingdom of great britain and northern ireland':'GB',britain:'GB','great britain':'GB',
 england:'GB',scotland:'GB',wales:'GB','northern ireland':'GB',gbr:'GB',
 usa:'US',america:'US','united states of america':'US',
 uae:'AE','emirates':'AE',are:'AE',ksa:'SA',sau:'SA',pak:'PK',ind:'IN',bgd:'BD',chn:'CN',jpn:'JP',
 kor:'KR',korea:'KR','republic of korea':'KR',prk:'KP','democratic peoples republic of korea':'KP',
 rus:'RU',irn:'IR',syr:'SY',lao:'LA',vnm:'VN','viet nam':'VN',mda:'MD',bol:'BO',ven:'VE',tza:'TZ',
 brn:'BN',pse:'PS',cze:'CZ',czechia:'CZ',tur:'TR',turkiye:'TR',holland:'NL','the netherlands':'NL',
 "cote d ivoire":'CI','cabo verde':'CV','timor leste':'TL',macedonia:'MK',swaziland:'SZ',
 burma:'MM',myanmar:'MM',macau:'MO',vatican:'VA','holy see':'VA',congo:'CG',
 'congo democratic republic':'CD','dr congo':'CD',drc:'CD','democratic republic of congo':'CD',
 'ivory coast':'CI',russia:'RU',iran:'IR',syria:'SY',laos:'LA',vietnam:'VN',moldova:'MD',
 bolivia:'BO',venezuela:'VE',tanzania:'TZ',brunei:'BN',palestine:'PS',
 'hong kong sar':'HK',hkg:'HK','taiwan province of china':'TW',twn:'TW',
 'south sudan':'SS',eswatini:'SZ',micronesia:'FM','federated states of micronesia':'FM',
 'saint kitts':'KN','saint vincent':'VC','sao tome':'ST','falklands':'FK','isle of man':'IM',
 'faroe':'FO','aland islands':'AX','reunion island':'RE',curacao:'CW','bonaire':'BQ',
 'south korea':'KR','north korea':'KP','czech republic':'CZ',turkey:'TR',
};
const normCountryKey=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/&/g,' and ').replace(/[''.]/g,' ').replace(/[^a-z0-9]+/g,' ')
 .trim().replace(/^the /,'').replace(/\s+/g,' ');
const COUNTRY_BY_KEY=new Map<string,string>();
for(const c of ALL_COUNTRIES){COUNTRY_BY_KEY.set(normCountryKey(c.name),c.code);COUNTRY_BY_KEY.set(c.code.toLowerCase(),c.code);}
for(const[k,v]of Object.entries(COUNTRY_ALIASES))COUNTRY_BY_KEY.set(normCountryKey(k),v);
/** Any country token (ISO code / name / alias) -> ISO alpha-2, or null. */
export function canonicalCountryCode(v?:string|null):string|null{
 const raw=String(v||'').trim();if(!raw)return null;
 return COUNTRY_BY_KEY.get(normCountryKey(raw))||null;
}
export const countryByName=(name?:string|null)=>{
 const code=canonicalCountryCode(name);
 return code?countryByCode(code):undefined;
};

// ---- All ISO 4217 currencies (via Intl, 160+) + legacy display tokens ----
export interface CurrencyInfo{code:string;name:string;symbol:string}
const LEGACY:Record<string,string>={Rs:'PKR','$':'USD','€':'EUR','£':'GBP','₹':'INR'};
// Fund/abolished codes older data may carry -> the spendable currency, so a
// stored CLF/CHE/UYI/CUC still displays (and validates) as CLP/CHF/UYU/CUP
// instead of falling out of the currency dropdown entirely.
const CODE_ALIASES:Record<string,string>={CLF:'CLP',CHE:'CHF',UYI:'UYU',CUC:'CUP',SLL:'SLE',ANG:'XCG',SVC:'USD',ZWL:'ZWG',HRK:'EUR'};
// dec30-next78: own-property only — LEGACY['constructor'] is the Object
// constructor, so a proto-name currency validated and currencyCodeOf
// returned a function as the ISO code. Unknown names read as unknown.
const own=(o:Record<string,string>,k:string)=>Object.prototype.hasOwnProperty.call(o,k)?o[k]:undefined;
export const currencyCodeOf=(v?:string|null)=>{const raw=String(v||'').trim();return own(LEGACY,raw)||own(CODE_ALIASES,raw.toUpperCase())||raw.toUpperCase()};
function symbolOf(code:string):string{
 if(code==='PKR')return 'Rs';
 try{
  const parts=new Intl.NumberFormat('en',{style:'currency',currency:code,currencyDisplay:'narrowSymbol'}).formatToParts(0);
  return parts.find(p=>p.type==='currency')?.value||code;
 }catch{return code;}
}
let cache:CurrencyInfo[]|null=null;
export function allCurrencies():CurrencyInfo[]{
 if(cache)return cache;
 let codes:string[]=[];
 try{codes=(Intl as any).supportedValuesOf('currency');}catch{}
 if(!codes.length)codes=[...new Set(ALL_COUNTRIES.map(c=>c.currency))];
 let names:Intl.DisplayNames|null=null;
 try{names=new Intl.DisplayNames(['en'],{type:'currency'});}catch{}
 const pinned=['PKR','USD','EUR','GBP','AED','SAR','INR','BDT'];
 const list=codes.filter(code=>/^[A-Z]{3}$/.test(code)).map(code=>({
  code,name:names?.of(code)||code,symbol:symbolOf(code)}));
 list.sort((a,b)=>{
  const pa=pinned.indexOf(a.code),pb=pinned.indexOf(b.code);
  if(pa>=0||pb>=0)return (pa<0?99:pa)-(pb<0?99:pb);
  return a.code.localeCompare(b.code);
 });
 cache=list;return list;
}
export const isValidCurrency=(v?:string|null)=>{
 const raw=String(v||'').trim();
 return own(LEGACY,raw)!==undefined||own(CODE_ALIASES,raw.toUpperCase())!==undefined||allCurrencies().some(c=>c.code===raw.toUpperCase());
};
/** Display symbol for a stored currency token ('PKR'->'Rs', 'USD'->'$'). */
export const currencySymbol=(v?:string|null)=>{
 const raw=String(v||'').trim();
 if(!raw)return 'Rs';
 if(own(LEGACY,raw)!==undefined)return raw;
 return /^[A-Za-z]{3}$/.test(raw)?symbolOf(raw.toUpperCase()):raw;
};
