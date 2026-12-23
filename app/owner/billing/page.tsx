import {OwnerBilling} from '@/components/owner-billing';
export const dynamic='force-dynamic';
export const metadata={title:'Billing'};
export default function Page(){
 return <div><h1>Billing</h1><OwnerBilling/></div>;
}
