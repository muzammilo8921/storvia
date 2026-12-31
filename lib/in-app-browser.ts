// dec31-next110: shoppers arriving from an Instagram/Facebook/TikTok ad
// land in that app's built-in browser, where card/wallet payment,
// downloads and sign-in sessions often break and the cart does not
// follow them into Chrome/Safari. Detect the well-known in-app
// browsers from the UA so checkout/cart/account can warn in Roman
// Urdu instead of letting the shopper hit a silent dead end.
// Real browsers must never match: Chrome/Samsung/Firefox/Edge/Opera/
// DuckDuckGo UAs carry none of these tokens, and iOS Safari always
// carries the Safari/ token a WKWebView lacks.
const APPS:[RegExp,string][]=[
 [/Instagram/i,'Instagram'],
 [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i,'Facebook'],
 [/musical_ly|Bytedance|TikTok/i,'TikTok'],
 [/Snapchat/i,'Snapchat'],
 [/\bLine\//i,'LINE'],
 [/MicroMessenger/i,'WeChat'],
 [/KAKAOTALK/i,'KakaoTalk'],
 [/LinkedInApp/i,'LinkedIn'],
 [/Pinterest/i,'Pinterest'],
 [/Twitter for (iPhone|Android)/i,'X (Twitter)'],
 [/\bGSA\//,'Google app'],
];
export function inAppBrowserName(ua:string):string|null{
 const s=String(ua||'');
 if(!s)return null;
 for(const[re,name]of APPS)if(re.test(s))return name;
 // Generic Android WebView (WhatsApp/Telegram/most apps): "; wv)".
 if(/; wv\)/.test(s))return 'app ke andar wala';
 // iOS WKWebView: AppleWebKit without the Safari/ token real
 // Safari/Chrome/Firefox/Edge on iOS all include.
 if(/(iPhone|iPad|iPod)/.test(s)&&/AppleWebKit/.test(s)&&!/Safari\//.test(s)
  &&!/CriOS|FxiOS|EdgiOS|OPiOS|Ddg\//.test(s))return 'app ke andar wala';
 return null;
}
