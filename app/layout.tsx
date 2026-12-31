
import './globals.css';
import './typography.css';
import './responsive.css';
import './animations.css';
import './accessibility.css';
import './rtl.css';
import './light-glass-cards.css';
import './light-tables.css';
import './spacing.css';
import './buttons-pill.css';
import './hover-polish.css';
import './optimize.css';
import './ui-fix.css';
import './ui-arrange.css';
import './layout-audit.css';
import './settings-shell.css';
import './no-hscroll.css';
import './pro-polish.css';
import './design-system.css';
import './next114-jan.css';
import './next114-zohaib.css';
import './next114-adaa.css';
import './next115-adaa.css';
import './next116-adaa.css';
import './next117-adaa.css';
import './next114-shopper.css';
import './next115-zohaib.css';
import './next115-shopper.css';
import './next116-shopper.css';
import './next117-shopper.css';
import './next115-jan.css';
import './next116-jan.css';
import './next116-zohaib.css';
import './next117-jan.css';
import './next117-zohaib.css';
import './next118-zohaib.css';
import './next119-zohaib.css';
import './next120-zohaib.css';
import './next121-zohaib.css';
import './next122-zohaib.css';
import './next123-zohaib.css';
import './next124-zohaib.css';
import './next125-zohaib.css';
import './next126-zohaib.css';
import './next127-zohaib.css';
import './next129-jan.css';
import './next129-zohaib.css';
import './next130-jan.css';
import './next130-zohaib.css';
import './next131-zohaib.css';
import './next132-zohaib.css';
import './next133-jan.css';
import './next133-zohaib.css';
import './next133-adaa.css';
import './next134-zohaib.css';
import './next134-adaa.css';
import './next135-zohaib.css';
import './next135-adaa.css';
import './next136-zohaib.css';
import './next136-adaa.css';
import './next137-zohaib.css';
import './next137-adaa.css';
import './next138-adaa.css';
import './next138-zohaib.css';
import './next138-shopper.css';
import './next139-adaa.css';
import './next139-zohaib.css';
import './next139-shopper.css';
import './next140-adaa.css';
import './next150-adaa.css';
import './next140-zohaib.css';
import './next140-shopper.css';
import './next141-shopper.css';
import './next142-zohaib.css';
import './next143-zohaib.css';
import './next144-zohaib.css';
import './next145-zohaib.css';
import './next146-zohaib.css';
import './next148-zohaib.css';
import './next149-zohaib.css';
import CursorGlow from '../components/cursor-glow';
import {ModalProvider} from '../components/modal-drawer';
import ToastProvider from '../components/toast';
import {SkipLink} from '../components/accessibility';
import type {Metadata,Viewport} from 'next';
import {platformMetadata} from '@/lib/seo';
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#fffdf6',colorScheme:'light',interactiveWidget:'resizes-content'};
export const metadata:Metadata=platformMetadata();
/* Stamp the saved locale on <html> before first paint (Urdu = lang=ur
   dir=rtl) without reading cookies() here, which would force every
   route dynamic. Server layouts that are already dynamic (storefront,
   dashboard) resolve the same cookie for SSR chrome strings. */
const LOCALE_SCRIPT=`try{var m=document.cookie.match(/(?:^|; )storvia-locale=(ur-Latn|ur|en)/);var s=localStorage.getItem('storvia-locale');var l=m?m[1]:((s==='ur'||s==='ur-Latn')?s:'en');document.documentElement.lang=l;document.documentElement.dir=l==='ur'?'rtl':'ltr'}catch(e){}`;
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en" suppressHydrationWarning><body>
  <script dangerouslySetInnerHTML={{__html:LOCALE_SCRIPT}}/>
  <SkipLink/><ModalProvider><div id="main-content" tabIndex={-1}>{children}</div></ModalProvider><CursorGlow/><ToastProvider/></body></html>
}
