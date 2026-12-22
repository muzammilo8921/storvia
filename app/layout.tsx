
import './globals.css';
import './typography.css';
import './responsive.css';
import './animations.css';
import './accessibility.css';
import './light-glass-cards.css';
import './light-tables.css';
import './spacing.css';
import './buttons-pill.css';
import './hover-polish.css';
import './optimize.css';
import './ui-fix.css';
import CursorGlow from '../components/cursor-glow';
import {ModalProvider} from '../components/modal-drawer';
import ToastProvider from '../components/toast';
import {SkipLink} from '../components/accessibility';
import type {Metadata,Viewport} from 'next';
import {platformMetadata} from '@/lib/seo';
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#fffdf6',colorScheme:'light',interactiveWidget:'resizes-content'};
export const metadata:Metadata=platformMetadata();
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body><SkipLink/><ModalProvider><div id="main-content" tabIndex={-1}>{children}</div></ModalProvider><CursorGlow/><ToastProvider/></body></html>
}
