import type {ReactNode} from 'react';
import {privatePageMetadata} from '@/lib/seo';

// page.tsx is a client component, so its (noindex) metadata lives here.
export const metadata=privatePageMetadata('Reset your password');

export default function Layout({children}:{children:ReactNode}){return children}
