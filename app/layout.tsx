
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
