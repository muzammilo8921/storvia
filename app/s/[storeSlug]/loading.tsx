import '@/app/next142-shopper.css';
/* dec31-next142 audit LOOKS: storefront/checkout par skeleton nahi tha —
   page khaali se seedha content par jump karta tha (layout shift).
   Fixed-height blocks, aria-busy, reduced-motion par shimmer band. */
export default function Loading(){
 return <div aria-busy="true" aria-label="Store load ho raha hai"
  style={{maxWidth:1100,margin:'0 auto',padding:16,display:'grid',gap:16}}>
  <div className="sv142-skel" style={{height:56}}/>
  <div className="sv142-skel" style={{height:220}}/>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(220px,100%),1fr))',gap:16}}>
   {[0,1,2,3].map(i=><div key={i} className="sv142-skel" style={{height:260}}/>)}
  </div>
  <span role="status" style={{fontWeight:600}}>Store load ho raha hai…</span>
 </div>;
}
