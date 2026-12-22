// Presentational store-analytics dashboard (server component, no client JS needed).
import Link from 'next/link';
import {money} from '@/lib/utils';
import {RANGES,type RangeKey} from '@/lib/store-analytics';

type A=Awaited<ReturnType<typeof import('@/lib/store-analytics').getStoreAnalytics>>;

const Delta=({v}:{v:number|null})=>v===null
 ?<span className="muted" style={{fontSize:13}} title="No sales in the previous period">new</span>
 :v===0?<span className="muted" style={{fontSize:13,fontWeight:700}} title="Same as the previous period">±0.0%</span>
 :<span style={{fontSize:13,fontWeight:700,color:v>0?'#15803d':'#b91c1c'}}
   title={`${v>0?'Up':'Down'} vs the previous period`}>{v>0?'▲':'▼'} {Math.abs(v).toFixed(1)}%</span>;

/** Lime chart palette (#84cc16→#65a30d, as funnel/cohorts) on light white glass.
 *  Scoped chart motion (seller panel, light glass): line draw-in, area fade,
 *  staggered points/bars, hover emphasis; disabled under reduced-motion. */
const saStyles=`
@keyframes sa-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes sa-fade{from{opacity:0}to{opacity:1}}
@keyframes sa-pop{from{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
@keyframes sa-grow-x{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes sa-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.sa-root .kpis>*{animation:sa-rise .6s cubic-bezier(.22,1,.36,1) backwards}
.sa-root .kpis>*:nth-child(2){animation-delay:.06s}.sa-root .kpis>*:nth-child(3){animation-delay:.12s}
.sa-root .kpis>*:nth-child(4){animation-delay:.18s}.sa-root .kpis>*:nth-child(5){animation-delay:.24s}
.sa-root .kpis>*:nth-child(6){animation-delay:.3s}
.sa-root .btn{transition:transform .25s ease,box-shadow .25s ease}
.sa-root .btn:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(101,163,13,.22)}
.sa-root .btn:focus-visible{outline:3px solid rgba(101,163,13,.55);outline-offset:3px}
.sa-line{stroke-dasharray:1;animation:sa-draw 1.4s cubic-bezier(.22,1,.36,1) both}
.sa-area{animation:sa-fade 1.1s ease .35s both}
.sa-grid{animation:sa-fade .8s ease both}
.sa-point{transform-box:fill-box;transform-origin:center;animation:sa-pop .45s cubic-bezier(.34,1.56,.64,1) both;transition:r .2s ease;cursor:pointer}
.sa-point:hover{r:6}
.sa-bar-fill{transform-origin:0 50%;animation:sa-grow-x .9s cubic-bezier(.22,1,.36,1) both;transition:filter .2s ease}
.sa-bar-fill:hover{filter:brightness(1.18)}
@media (prefers-reduced-motion:reduce){
 .sa-root .kpis>*,.sa-line,.sa-area,.sa-grid,.sa-point,.sa-bar-fill{animation:none!important}
 .sa-root .btn,.sa-point,.sa-bar-fill{transition:none!important}
 .sa-root .btn:hover{transform:none}
}`;

function Chart({series,currency}:{series:A['series'];currency:string}){
 const W=720,H=200,P=8,max=Math.max(...series.map(s=>s.revenue),1);
 const x=(i:number)=>P+i*(W-2*P)/Math.max(1,series.length-1);
 const y=(v:number)=>H-24-(v/max)*(H-48);
 const pts=series.map((s,i)=>`${x(i)},${y(s.revenue)}`).join(' ');
 const area=`${P},${H-24} ${pts} ${x(series.length-1)},${H-24}`;
 const total=series.reduce((s,p)=>s+p.revenue,0),orders=series.reduce((s,p)=>s+p.orders,0);
 return <div style={{overflowX:'auto',WebkitOverflowScrolling:'touch'}}>
 <svg viewBox={`0 0 ${W} ${H}`} style={{width:'100%',minWidth:520,height:'auto',display:'block'}} role="img"
  aria-label={`Revenue over time: ${money(total,currency)} from ${orders} orders, peak day ${money(max,currency)}`}>
  <defs><linearGradient id="sa-fill" x1="0" y1="0" x2="0" y2="1">
   <stop offset="0%" stopColor="#84cc16" stopOpacity=".35"/><stop offset="100%" stopColor="#84cc16" stopOpacity="0"/>
  </linearGradient></defs>
  {[0.25,0.5,0.75,1].map(f=><line className="sa-grid" key={f} x1={P} x2={W-P} y1={y(max*f)} y2={y(max*f)} stroke="#e8f0dc"/>)}
  <polygon className="sa-area" points={area} fill="url(#sa-fill)"/>
  <path className="sa-line" pathLength={1} d={series.map((s,i)=>`${i?'L':'M'}${x(i)},${y(s.revenue)}`).join(' ')} fill="none" stroke="#65a30d" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
  {series.map((s,i)=><circle className="sa-point" style={{animationDelay:`${Math.min(300+i*22,1100)}ms`}} key={s.date} cx={x(i)} cy={y(s.revenue)} r="3" fill="#65a30d" stroke="#fff" strokeWidth="1.5">
    <title>{s.date}: {money(s.revenue,currency)} · {s.orders} orders</title></circle>)}
  <text x={P} y={H-6} fontSize="11" fill="#6b7280">{series[0]?.date}</text>
  <text x={W-P} y={H-6} fontSize="11" fill="#6b7280" textAnchor="end">{series.at(-1)?.date}</text>
  <text x={P} y={14} fontSize="11" fill="#6b7280">peak {money(max,currency)}</text>
 </svg></div>;
}

const Bars=({rows,fmt}:{rows:{label:string;value:number;sub?:string}[];fmt:(n:number)=>string})=>{
 const max=Math.max(...rows.map(r=>r.value),1);
 return rows.length===0?<p className="muted">No data in this period.</p>
 :<div style={{display:'grid',gap:10}}>{rows.map((r,i)=><div key={r.label}>
   <div style={{display:'flex',justifyContent:'space-between',fontSize:14,gap:12}}>
    <span style={{textTransform:'capitalize',minWidth:0,overflowWrap:'anywhere'}}>{r.label}{r.sub?<span className="muted"> · {r.sub}</span>:null}</span>
    <b style={{flexShrink:0}}>{fmt(r.value)}</b></div>
   <div style={{height:8,background:'#f2f7e8',borderRadius:99,marginTop:4,overflow:'hidden'}}>
    <div className="sa-bar-fill" style={{animationDelay:`${i*80}ms`,height:8,width:`${Math.max(2,r.value/max*100)}%`,background:'linear-gradient(90deg,#84cc16,#65a30d)',borderRadius:99}}/></div>
  </div>)}</div>;
};

const hourLabel=(h:number)=>{const f=(n:number)=>`${n%12||12} ${n<12?'am':'pm'}`;return `${f(h)} – ${f((h+1)%24)}`};

export function StoreAnalytics({a,storeSlug,storeName,currency}:{a:A;storeSlug:string;storeName:string;currency:string}){
 const t=a.totals,m=(n:number)=>money(n,currency);
 // undefined delta = no comparison exists (Repeat rate); null = genuinely new vs an empty previous period.
 const kpis:[string,string,(number|null|undefined)][]=[
  ['Revenue',m(t.revenue),a.change.revenue],['Orders',String(t.orders),a.change.orders],
  ['Avg. order value',m(t.aov),a.change.aov],['Units sold',String(t.units),a.change.units],
  ['Buying customers',String(t.customers),a.change.customers],
  ['Repeat rate',`${a.repeatRate.toFixed(1)}%`,undefined]];
 return <div className="sa-root"><style>{saStyles}</style>
  <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:12,alignItems:'center'}}>
   <div><h1 style={{marginBottom:4}}>Analytics</h1>
    <p className="muted" style={{margin:0}}>{storeName} · revenue excludes cancelled orders
     {a.days?` · vs previous ${a.days} days`:''}</p></div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    {RANGES.map(r=><Link key={r.key} href={`/dashboard/${storeSlug}/analytics?range=${r.key}`}
      aria-current={a.range===r.key?'page':undefined}
      className="btn small" style={a.range===r.key?{}:{background:'#fff',color:'#111827',border:'1px solid #e5e7eb'}}>{r.label}</Link>)}
    <a className="btn small secondary" href={`/api/dashboard/${storeSlug}/analytics?range=${a.range}&format=csv`}>Export CSV</a>
   </div>
  </div>
  <div className="card" style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center',marginBottom:20}}>
   <b style={{fontSize:14}}>Sales reports (CSV):</b>
   {([['summary','Summary'],['daily','Daily sales'],['products','By product'],['customers','By customer'],['orders','All orders']] as const).map(([type,label])=>
    <a key={type} className="btn small secondary"
     href={`/api/dashboard/${storeSlug}/sales-report?type=${type}&range=${a.range}`}>{label}</a>)}
   <span className="muted" style={{fontSize:13}}>For the selected period above; revenue excludes cancelled orders.</span>
  </div>
  <div className="kpis">{kpis.map(([label,val,d])=>
   <div className="card kpi" key={label}><span className="muted">{label}</span><b>{val}</b>
    {a.days&&d!==undefined?<Delta v={d}/>:null}</div>)}</div>

  <div className="card"><h3 style={{marginTop:0}}>Revenue over time</h3>
   {t.orders===0?<p className="muted">No orders in this period yet. Share your store link to get your first sale.</p>
   :<Chart series={a.series} currency={currency}/>}</div>

  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(320px,1fr))',marginTop:20}}>
   <div className="card"><h3 style={{marginTop:0}}>Top products</h3>
    <Bars fmt={m} rows={a.topProducts.map(p=>({label:p.title,value:p.revenue,sub:`${p.qty} sold · ${p.orders} orders`}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Top customers</h3>
    <Bars fmt={m} rows={a.topCustomers.map(c=>({label:c.name||c.email,value:c.spent,sub:`${c.orders} orders`}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Orders by status</h3>
    <Bars fmt={n=>`${n}`} rows={a.statusCounts.map(s=>({label:s.label,value:s.count}))}/>
    <p className="muted" style={{fontSize:13}}>Cancellation rate {a.cancelRate.toFixed(1)}% ({t.cancelled} of {t.allOrders})</p></div>
   <div className="card"><h3 style={{marginTop:0}}>Payment methods</h3>
    <Bars fmt={m} rows={a.byPayment.map(p=>({label:p.label,value:p.revenue,sub:`${p.orders} orders`}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Top cities</h3>
    <Bars fmt={m} rows={a.byCity.map(p=>({label:p.label,value:p.revenue,sub:`${p.orders} orders`}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Discount codes used</h3>
    <Bars fmt={m} rows={a.byDiscount.map(p=>({label:p.label,value:p.revenue,sub:`${p.orders} orders`}))}/>
    <p className="muted" style={{fontSize:13}}>Total discounts given {m(t.discounts)} · shipping collected {m(t.shipping)} · tax {m(t.tax)}</p></div>
   <div className="card"><h3 style={{marginTop:0}}>Best days of week</h3>
    <Bars fmt={m} rows={[...a.weekday].sort((x,y)=>y.revenue-x.revenue).map(w=>({label:w.day,value:w.revenue,sub:`${w.orders} orders`}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Busiest hours</h3>
    <Bars fmt={n=>`${n} orders`} rows={[...a.hour].filter(h=>h.orders>0)
     .sort((x,y)=>y.orders-x.orders).slice(0,6)
     .map(h=>({label:hourLabel(h.hour),value:h.orders,sub:m(h.revenue)}))}/>
    {t.orders>0&&a.hour.some(h=>h.orders>0)?<p className="muted" style={{fontSize:13}}>
     Peak hour takes {Math.round(Math.max(...a.hour.map(h=>h.orders))/t.orders*100)}% of orders in this period — a good time to be online for customers.</p>:null}</div>
   <div className="card"><h3 style={{marginTop:0}}>Store health</h3>
    <table><tbody>
     <tr><td>Products</td><td><b>{a.extra.products}</b></td></tr>
     <tr><td>Low stock (≤5)</td><td><b>{a.extra.lowStock}</b></td></tr>
     <tr><td>New customers{a.days?` (${a.days}d)`:''}</td><td><b>{a.extra.newCustomers}</b></td></tr>
     <tr><td>Newsletter subscribers</td><td><b>{a.extra.subscribers}</b></td></tr>
     <tr><td>Reviews</td><td><b>{a.extra.reviewCount}{a.extra.reviewAvg?` · ★ ${a.extra.reviewAvg.toFixed(1)}`:''}</b></td></tr>
     <tr><td>Abandoned carts</td><td><b>{a.extra.abandonedCount} · {m(a.extra.abandonedValue)} at risk</b></td></tr>
     <tr><td>Recovered carts</td><td><b>{a.extra.recoveredCount}</b></td></tr>
    </tbody></table></div>
  </div>
 </div>;
}
export type {RangeKey};
