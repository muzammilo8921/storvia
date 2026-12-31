// Presentational store-analytics dashboard (server component, no client JS needed).
import Link from 'next/link';
import {money} from '@/lib/utils';
import {RANGES,type RangeKey} from '@/lib/store-analytics';
import {ExportAllButton} from '@/components/export-all-button';
import {panelLabel} from '@/components/panel-label';

type A=Awaited<ReturnType<typeof import('@/lib/store-analytics').getStoreAnalytics>>;

const Delta=({v}:{v:number|null})=>v===null||typeof v!=='number'||!Number.isFinite(v)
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
.sa-root .btn{transition:transform .25s ease,box-shadow .25s ease;min-height:44px}
.sa-root .input{min-height:44px}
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


/* Corrupt analytics payload (null rows, object labels, string/NaN/
   Infinity figures, non-array sections) crashed the whole seller
   Analytics page on .toFixed/.map or printed NaN as fact. Normalise
   every field the page reads to text / finite counts before render;
   unknown rates stay null (shown as —), never invented. */
const anum=(v:any)=>typeof v!=='boolean'&&v!=null&&v!==''&&Number.isFinite(Number(v))?Number(v):0;
const acount=(v:any)=>Math.max(0,Math.round(anum(v)));
const amoney=(v:any)=>Math.max(0,anum(v));
const atxt=(v:any,fb='')=>typeof v==='string'?v:typeof v==='number'&&Number.isFinite(v)?String(v):fb;
const aarr=(v:any)=>Array.isArray(v)?v.filter((x:any)=>x&&typeof x==='object'):[];
const adelta=(v:any)=>typeof v==='number'&&Number.isFinite(v)?v:null;
// A rate is 0-100: refusal 250% / COD refusal -5% printed as fact (next75b).
const arate=(v:any)=>typeof v==='number'&&Number.isFinite(v)?Math.min(100,Math.max(0,v)):null;
// Same currency/day/hour twice listed twice with colliding keys (next75b
// probe: USD x2, Monday x2, 8pm x2) — merge, summing the counts.
const mergeBy=(rows:any[],key:(x:any)=>string,add:(a:any,b:any)=>void)=>{const m=new Map<string,any>();
 rows.forEach((x:any)=>{const k=key(x),cur=m.get(k);if(cur)add(cur,x);else m.set(k,{...x});});return [...m.values()];};
const aobj=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
function normAnalytics(raw:any){
 const a=aobj(raw),t=aobj(a.totals),ch=aobj(a.change),ex=aobj(a.extra),rf=aobj(a.refusal),cs=aobj(a.codSplit);
 const slice=(x:any)=>{const o=aobj(x);return{label:atxt(o.label,'—'),orders:acount(o.orders),revenue:amoney(o.revenue),
  sharePct:Math.min(100,amoney(o.sharePct)),aov:amoney(o.aov),pending:acount(o.pending),collectedRevenue:amoney(o.collectedRevenue)}};
 const bar=(x:any)=>({label:atxt(x.label,'—'),orders:acount(x.orders),revenue:amoney(x.revenue),currency:atxt(x.currency,'PKR')});
 const mergeBars=(raw:any)=>{const m=new Map<string,any>();
  aarr(raw).map(bar).forEach((x:any)=>{const k=x.label.toLowerCase()+'|'+x.currency;
    const cur=m.get(k)||{...x,orders:0,revenue:0};cur.orders+=x.orders;cur.revenue+=x.revenue;m.set(k,cur);});
  return [...m.values()];};
 return {...a,
  range:['7','30','90','all'].includes(a.range)?a.range:'30',days:a.days==null?null:acount(a.days),
  custom:a.custom===true,timezone:atxt(a.timezone,'Asia/Karachi'),currency:atxt(a.currency,'PKR'),
  compare:['prev','year','none'].includes(a.compare)?a.compare:'none',
  compareLabel:typeof a.compareLabel==='string'&&a.compareLabel?a.compareLabel:null,
  period:{from:typeof aobj(a.period).from==='string'?a.period.from:null,to:atxt(aobj(a.period).to,'—')},
  comparePeriod:a.comparePeriod&&typeof a.comparePeriod==='object'
    ?{from:atxt(a.comparePeriod.from,'—'),to:atxt(a.comparePeriod.to,'—')}:null,
  byCurrency:mergeBy(aarr(a.byCurrency).map((c:any)=>({currency:atxt(c.currency,'—'),orders:acount(c.orders),revenue:amoney(c.revenue)})),
   (c:any)=>c.currency,(x:any,y:any)=>{x.orders+=y.orders;x.revenue+=y.revenue;}),
  totals:{...t,revenue:amoney(t.revenue),orders:acount(t.orders),aov:amoney(t.aov),units:acount(t.units),
   customers:acount(t.customers),collectedRevenue:amoney(t.collectedRevenue),bookedRevenue:amoney(t.bookedRevenue),
   confirmedRevenue:amoney(t.confirmedRevenue),pending:acount(t.pending),subtotal:amoney(t.subtotal),
   discounts:amoney(t.discounts),shipping:amoney(t.shipping),tax:amoney(t.tax),
   refundedAmount:amoney(t.refundedAmount),cancelled:acount(t.cancelled),allOrders:acount(t.allOrders)},
  change:{revenue:adelta(ch.revenue),orders:adelta(ch.orders),aov:adelta(ch.aov),units:adelta(ch.units),
   customers:adelta(ch.customers),collectedRevenue:adelta(ch.collectedRevenue),codSharePp:adelta(ch.codSharePp),
   repeatRatePp:adelta(ch.repeatRatePp),cancelRatePp:adelta(ch.cancelRatePp),refusalRatePp:adelta(ch.refusalRatePp)},
  series:aarr(a.series).map((x:any,i:number)=>({date:atxt(x.date,'day '+(i+1)),revenue:amoney(x.revenue),orders:acount(x.orders)})),
  // Corrupt/unbounded lists rendered as a 100-row wall; cap like cohorts.
  topProductsTotal:aarr(a.topProducts).length,
  topProducts:aarr(a.topProducts).slice(0,10).map((x:any)=>({title:atxt(x.title,'Product'),topVariant:atxt(x.topVariant),
   returnedQty:acount(x.returnedQty),qty:acount(x.qty),orders:acount(x.orders),revenue:amoney(x.revenue),
   sharePct:Math.min(100,amoney(x.sharePct)),changePct:adelta(x.changePct)})),
  // Shares must add to 100: corrupt 60%+60% printed as fact. Recompute
  // from revenue when there is revenue to share.
  codSplit:(()=>{const cod=slice(cs.cod),prepaid=slice(cs.prepaid),tot=cod.revenue+prepaid.revenue;
   if(tot>0){cod.sharePct=cod.revenue/tot*100;prepaid.sharePct=100-cod.sharePct;}return{cod,prepaid};})(),
  refusal:{refusalRate:arate(rf.refusalRate),returned:acount(rf.returned),attempted:acount(rf.attempted),
   delivered:acount(rf.delivered),inTransit:acount(rf.inTransit),codRefusalRate:arate(rf.codRefusalRate),
   prepaidRefusalRate:arate(rf.prepaidRefusalRate),lostRevenue:amoney(rf.lostRevenue),
   lostByCurrency:mergeBy(aarr(rf.lostByCurrency).map((e:any)=>({currency:atxt(e.currency,'—'),lostRevenue:amoney(e.lostRevenue)})),
    (e:any)=>e.currency,(x:any,y:any)=>{x.lostRevenue+=y.lostRevenue;}),
   byCity:aarr(rf.byCity).map((c:any)=>({city:atxt(c.city,'Unknown'),returned:acount(c.returned),refusalRate:adelta(c.refusalRate)}))},
  repeatRate:Math.min(100,amoney(a.repeatRate)),cancelRate:Math.min(100,amoney(a.cancelRate)),
  topCustomers:aarr(a.topCustomers).slice(0,8).map((c:any)=>({name:atxt(c.name),email:atxt(c.email,'—'),orders:acount(c.orders),
   spent:amoney(c.spent),currency:atxt(c.currency,'PKR')})),
  /* Duplicate labels listed twice (Delivered 1 + Delivered 2, Lahore
     twice) with colliding keys (next92 probe). Merge same-label rows,
     summing orders/revenue/counts. */
  // next130: status/payment labels are stored codes — humanize before
  // merge (ready_for_pickup = Ready for pickup). Customer/city/discount
  // labels below stay exactly as typed.
  statusCounts:(()=>{const m=new Map<string,any>();
    aarr(a.statusCounts).forEach((x:any)=>{const label=panelLabel(atxt(x.label,''))||'Unknown',k=label.toLowerCase();
      const cur=m.get(k)||{label,count:0};cur.count+=acount(x.count);m.set(k,cur);});
    return [...m.values()];})(),
  byPayment:mergeBars(aarr(a.byPayment).map((x:any)=>({...x,label:panelLabel(atxt(x.label,''))||'Unknown'}))).slice(0,8),byCity:mergeBars(a.byCity).slice(0,8),byDiscount:mergeBars(a.byDiscount).slice(0,8),
  weekday:mergeBy(aarr(a.weekday).map((w:any)=>({day:atxt(w.day,'—'),revenue:amoney(w.revenue),orders:acount(w.orders)})),
   (w:any)=>w.day.toLowerCase(),(x:any,y:any)=>{x.revenue+=y.revenue;x.orders+=y.orders;}),
  hour:mergeBy(aarr(a.hour).filter((h:any)=>Number.isInteger(Number(h.hour))&&Number(h.hour)>=0&&Number(h.hour)<=23)
   .map((h:any)=>({hour:Number(h.hour),orders:acount(h.orders),revenue:amoney(h.revenue)})),
   (h:any)=>String(h.hour),(x:any,y:any)=>{x.orders+=y.orders;x.revenue+=y.revenue;}),
  extra:{...ex,degraded:ex.degraded===true,currency:atxt(ex.currency),courierBookings:acount(ex.courierBookings),
   courierFees:amoney(ex.courierFees),products:acount(ex.products),lowStock:acount(ex.lowStock),
   newCustomers:acount(ex.newCustomers),subscribers:acount(ex.subscribers),reviewCount:acount(ex.reviewCount),
   reviewAvg:typeof ex.reviewAvg==='number'&&Number.isFinite(ex.reviewAvg)?Math.min(5,Math.max(0,ex.reviewAvg)):null,
   abandonedCount:acount(ex.abandonedCount),abandonedValue:amoney(ex.abandonedValue),recoveredCount:acount(ex.recoveredCount)}};
}

function Chart({series,currency}:{series:A['series'];currency:string}){
 const W=720,H=200,P=8,max=Math.max(...series.map(s=>s.revenue),1);
 const x=(i:number)=>series.length===1?W/2:P+i*(W-2*P)/Math.max(1,series.length-1); // one day sat clipped at the left edge
 const y=(v:number)=>H-24-(v/max)*(H-48);
 const pts=series.map((s,i)=>`${x(i)},${y(s.revenue)}`).join(' ');
 const area=`${P},${H-24} ${pts} ${x(series.length-1)},${H-24}`;
 const total=series.reduce((s,p)=>s+p.revenue,0),orders=series.reduce((s,p)=>s+p.orders,0);
 return <div style={{overflowX:'visible',WebkitOverflowScrolling:'touch'}}>
 <svg viewBox={`0 0 ${W} ${H}`} style={{width:'100%',minWidth:0,height:'auto',display:'block'}} role="img"
  aria-label={`Revenue over time: ${money(total,currency)} from ${orders} order${orders===1?'':'s'}, peak day ${money(max,currency)}`}>
  <defs><linearGradient id="sa-fill" x1="0" y1="0" x2="0" y2="1">
   <stop offset="0%" stopColor="#84cc16" stopOpacity=".35"/><stop offset="100%" stopColor="#84cc16" stopOpacity="0"/>
  </linearGradient></defs>
  {[0.25,0.5,0.75,1].map(f=><line className="sa-grid" key={f} x1={P} x2={W-P} y1={y(max*f)} y2={y(max*f)} stroke="#e8f0dc"/>)}
  <polygon className="sa-area" points={area} fill="url(#sa-fill)"/>
  <path className="sa-line" pathLength={1} d={series.map((s,i)=>`${i?'L':'M'}${x(i)},${y(s.revenue)}`).join(' ')} fill="none" stroke="#65a30d" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
  {series.map((s,i)=><circle className="sa-point" style={{animationDelay:`${Math.min(300+i*22,1100)}ms`}} key={`${s.date}-${i}`} cx={x(i)} cy={y(s.revenue)} r="3" fill="#65a30d" stroke="#fff" strokeWidth="1.5">
    <title>{`${s.date}: ${money(s.revenue,currency)} · ${s.orders} order${s.orders===1?'':'s'}`}</title></circle>)}
  <text x={P} y={H-6} fontSize="11" fill="#6b7280">{series[0]?.date}</text>
  <text x={W-P} y={H-6} fontSize="11" fill="#6b7280" textAnchor="end">{series.at(-1)?.date}</text>
  <text x={P} y={14} fontSize="11" fill="#6b7280">peak {money(max,currency)}</text>
 </svg></div>;
}

const Bars=({rows,fmt}:{rows:{label:string;value:number;sub?:string}[];fmt:(n:number)=>string})=>{
 const max=Math.max(...rows.map(r=>r.value),1);
 return rows.length===0?<p className="muted">No data in this period.</p>
 :<div style={{display:'grid',gap:10}}>{rows.map((r,i)=><div key={`${r.label}-${i}`}>
   <div style={{display:'flex',justifyContent:'space-between',fontSize:16,gap:12}}>
    <span className="sa-bar-label" style={{minWidth:0,overflowWrap:'anywhere'}}>{r.label}{r.sub?<span className="muted"> · {r.sub}</span>:null}</span>
    <b style={{flexShrink:0}}>{fmt(r.value)}</b></div>
   <div style={{height:8,background:'#f2f7e8',borderRadius:99,marginTop:4,overflow:'hidden'}}>
    <div className="sa-bar-fill" style={{animationDelay:`${i*80}ms`,height:8,width:`${r.value>0?Math.max(2,r.value/max*100):0}%` /* zero drew a 2% bar */,background:'linear-gradient(90deg,#84cc16,#65a30d)',borderRadius:99}}/></div>
  </div>)}</div>;
};

const hourLabel=(h:number)=>{const f=(n:number)=>`${n%12||12} ${n<12?'am':'pm'}`;return `${f(h)} – ${f((h+1)%24)}`};

export function StoreAnalytics({a:rawA,storeSlug,storeName,currency}:{a:A;storeSlug:string;storeName:string;currency:string}){
 const a:any=normAnalytics(rawA);storeName=atxt(storeName,'Store');currency=atxt(currency,'PKR');
 const t=a.totals,cur=a.currency||currency,m=(n:number)=>money(n,cur);
 const mc=(n:number)=>money(n,a.extra.currency||cur); // store-currency costs/carts
 const otherCurrencies=(a.byCurrency||[]).filter((c:any)=>c.currency!==cur);
 const slugEnc=encodeURIComponent(typeof storeSlug==='string'?storeSlug:'');
 const qs=(extra:Record<string,string>)=>{const q=new URLSearchParams(
  {range:a.range,compare:a.compare,...(a.custom&&a.period.from?{from:a.period.from,to:a.period.to}:{}),...extra});
  return `/dashboard/${slugEnc}/analytics?${q}`;};
 const reportQs=a.custom&&a.period.from?`from=${a.period.from}&to=${a.period.to}`:`range=${a.range}`;
 // null delta = no comparison period (or genuinely new vs an empty one).
 const kpis:[string,string,(number|null|undefined)][]=[
  [`Revenue (booked) · ${cur}`,m(t.revenue),a.change.revenue],['Orders',String(t.orders),a.change.orders],
  [`Avg. order value · ${cur}`,m(t.aov),a.change.aov],['Units sold',String(t.units),a.change.units],
  ['Buying customers',String(t.customers),a.change.customers],
  [`Collected · ${cur}`,m(t.collectedRevenue),a.change.collectedRevenue]];
 return <div className="sa-root"><style>{saStyles}</style>
  {a.extra.degraded&&<p className="card" role="status" style={{margin:'0 0 14px'}}>Some analytics data could not be loaded — figures below may be incomplete. Try again in a minute.</p>}
  <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:12,alignItems:'center',width:'100%'}}>
   <div><h1 style={{marginBottom:4}}>Analytics</h1>
    <p className="muted" style={{margin:0}}>{storeName} · {a.period.from??'beginning'} → {a.period.to}
     {' '}· {a.timezone} · amounts in {cur} unless labelled
     {' '}· revenue is counted orders, net of refunds
     {a.compareLabel?` · vs ${a.compareLabel}${a.comparePeriod&&a.comparePeriod.from!=='—'&&a.comparePeriod.to!=='—'?` (${a.comparePeriod.from} → ${a.comparePeriod.to})`:''}`:''}</p></div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap',overflowX:'visible',alignItems:'center',paddingBottom:2}}>
    {RANGES.map(r=><Link key={r.key} href={`/dashboard/${slugEnc}/analytics?range=${r.key}&compare=${a.compare}`}
      aria-current={!a.custom&&a.range===r.key?'page':undefined}
      className="btn small" style={!a.custom&&a.range===r.key?{}:{background:'#fff',color:'#111827',border:'1px solid #e5e7eb'}}>{r.label}</Link>)}
    <a className="btn small secondary" href={`/api/dashboard/${slugEnc}/analytics?${reportQs}&format=csv`}>Orders CSV · all statuses</a>
    <ExportAllButton slug={storeSlug} format="zip" label="All data ZIP" className="btn small secondary" title="Download everything in one zip file — needs your password"/>
   </div>
  </div>
  <div className="card" style={{display:'flex',flexWrap:'wrap',overflowX:'visible',gap:8,alignItems:'center',marginBottom:12,width:'100%'}}>
   <b style={{fontSize:16}}>Compare:</b>
   {([['prev','Previous period'],['year','Last year'],['none','No compare']] as const).map(([mode,label])=>
    <Link key={mode} href={qs({compare:mode})} aria-current={a.compare===mode?'page':undefined}
     className="btn small" style={a.compare===mode?{}:{background:'#fff',color:'#111827',border:'1px solid #e5e7eb'}}>{label}</Link>)}
   <form method="get" action={`/dashboard/${slugEnc}/analytics`}
    style={{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap',marginLeft:'auto'}}>
    <input type="hidden" name="compare" value={a.compare}/>
    <label style={{fontSize:13}}>From <input className="input" type="date" name="from" defaultValue={a.period.from??''} required style={{width:'auto'}}/></label>
    <label style={{fontSize:13}}>To <input className="input" type="date" name="to" defaultValue={a.period.to} required style={{width:'auto'}}/></label>
    <button className="btn small secondary" type="submit">Custom period</button>
   </form>
  </div>
  <div className="card" style={{display:'flex',flexWrap:'wrap',overflowX:'visible',gap:8,alignItems:'center',marginBottom:20,width:'100%'}}>
   <b style={{fontSize:16}}>Sales reports (CSV):</b>
   {([['summary','Summary'],['daily','Daily sales'],['products','By product'],['customers','By customer'],['orders','Counted orders'],['payments','COD vs prepaid'],['refusals','Refusals']] as const).map(([type,label])=>
    <a key={type} className="btn small secondary"
     href={`/api/dashboard/${slugEnc}/sales-report?type=${type}&${reportQs}`}>{label}</a>)}
   <Link className="btn small secondary" href={`/dashboard/${slugEnc}/analytics/funnel`}>Funnel</Link>
   <span className="muted" style={{fontSize:13}}>Selected period; booked {m(t.bookedRevenue)} · confirmed {m(t.confirmedRevenue)} · collected {m(t.collectedRevenue)} ({t.pending} pending).</span>
  </div>
  {otherCurrencies.length>0&&<p className="muted" style={{fontSize:13,margin:'0 0 12px',overflowWrap:'anywhere'}}>
   Other currencies (not added to {cur}): {otherCurrencies.map((c:any)=>
    `${c.currency} ${money(c.revenue,c.currency)} · ${c.orders} orders`).join('  ·  ')}</p>}
  <div className="kpis">{kpis.map(([label,val,d])=>
   <div className="card kpi" key={label}><span className="muted">{label}</span><b>{val}</b>
    {a.compareLabel&&d!==undefined?<Delta v={d}/>:null}</div>)}</div>
  <p className="muted" style={{fontSize:13,marginTop:-8}}>Repeat rate {a.repeatRate.toFixed(1)}%
   {a.change.repeatRatePp!==null?` (${a.change.repeatRatePp>=0?'+':''}${a.change.repeatRatePp.toFixed(1)} pts vs compare)`:''}
   {' '}· cancellation {a.cancelRate.toFixed(1)}%
   {a.change.cancelRatePp!==null?` (${a.change.cancelRatePp>=0?'+':''}${a.change.cancelRatePp.toFixed(1)} pts)`:''}</p>

  <div className="card"><h3 style={{marginTop:0}}>Revenue over time</h3>
   {t.orders===0?<p className="muted">No orders in this period yet. Share your store link to get your first sale.</p>
   :<Chart series={a.series} currency={cur}/>}</div>

  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(320px,100%),1fr))',marginTop:20}}>
   <div className="card"><h3 style={{marginTop:0}}>Top products
     <span style={{float:'right',display:'flex',gap:6}}>
      <Link className="btn small secondary" href={qs({sort:'revenue'})}>By revenue</Link>
      <Link className="btn small secondary" href={qs({sort:'units'})}>By units</Link></span></h3>
    {a.topProducts.length===0?<p className="muted">No product sales in this period.</p>
    :<><div style={{overflowX:'visible'}}><table style={{fontSize:13,overflowWrap:'anywhere'}}><thead><tr><th>Product</th><th>Units</th><th>Orders</th><th>Revenue</th><th>Share</th><th>vs compare</th></tr></thead>
     <tbody>{a.topProducts.map((p:any,pi:number)=><tr key={`${p.title}-${p.topVariant}-${pi}`}><td>{p.title}
       {p.topVariant?<span className="muted"> · {p.topVariant}</span>:null}
       {p.returnedQty?<span className="muted"> · {p.returnedQty} returned</span>:null}</td>
      <td>{p.qty}</td><td>{p.orders}</td><td><b>{m(p.revenue)}</b></td>
      <td>{p.sharePct.toFixed(1)}%</td>
      <td>{a.compareLabel?<Delta v={p.changePct}/>:'—'}</td></tr>)}</tbody></table></div>
    {a.topProductsTotal>a.topProducts.length&&<p className="muted" style={{fontSize:13}}>Showing top {a.topProducts.length} of {a.topProductsTotal} products.</p>}</>}</div>
   <div className="card"><h3 style={{marginTop:0}}>Money breakdown · {cur}</h3>
    <table><tbody>
     <tr><td>Items subtotal</td><td><b>{m(t.subtotal)}</b></td></tr>
     <tr><td>Discounts given</td><td><b>− {m(t.discounts)}</b></td></tr>
     <tr><td>Shipping collected from customers</td><td><b>{m(t.shipping)}</b></td></tr>
     <tr><td>Courier fees recorded ({a.extra.courierBookings} bookings)</td><td><b>− {mc(a.extra.courierFees)}</b></td></tr>
     <tr><td>Tax collected</td><td><b>{m(t.tax)}</b></td></tr>
     <tr><td>Refunded</td><td><b>− {m(t.refundedAmount)}</b></td></tr>
     <tr><td>Revenue (booked, after refunds)</td><td><b>{m(t.revenue)}</b></td></tr>
    </tbody></table>
    <p className="muted" style={{fontSize:13}}>Revenue is not profit: it includes shipping and tax collected, and product cost is not recorded in Storvia yet, so profit/margin cannot be shown honestly. Courier fees count only bookings where you entered a fee.</p></div>
   <div className="card"><h3 style={{marginTop:0}}>COD vs prepaid · {cur}</h3>
    <Bars fmt={m} rows={[a.codSplit.cod,a.codSplit.prepaid].map(x=>({label:`${x.label} (${x.sharePct.toFixed(1)}%)`,value:x.revenue,
     sub:`${x.orders} order${x.orders===1?'':'s'} · AOV ${m(x.aov)} · ${x.pending} pending`}))}/>
    <table style={{marginTop:10}}><tbody>
     <tr><td>COD collected (delivered)</td><td><b>{m(a.codSplit.cod.collectedRevenue)}</b></td></tr>
     <tr><td>Prepaid collected (paid/delivered)</td><td><b>{m(a.codSplit.prepaid.collectedRevenue)}</b></td></tr>
     <tr><td>COD share change</td><td><b>{a.change.codSharePp===null?'—':`${a.change.codSharePp>=0?'+':''}${a.change.codSharePp.toFixed(1)} pts`}</b></td></tr>
    </tbody></table></div>
   <div className="card"><h3 style={{marginTop:0}}>Refusals / returns</h3>
    <p style={{margin:'0 0 8px'}}><b style={{fontSize:28}}>{a.refusal.refusalRate===null?'—':`${a.refusal.refusalRate.toFixed(1)}%`}</b>
     <span className="muted"> refusal rate ({a.refusal.returned} returned of {a.refusal.attempted} resolved parcels
     {a.change.refusalRatePp!==null?`, ${a.change.refusalRatePp>=0?'+':''}${a.change.refusalRatePp.toFixed(1)} pts vs compare`:''})</span></p>
    <table><tbody>
     <tr><td>Delivered / returned / in transit</td><td><b>{a.refusal.delivered} / {a.refusal.returned} / {a.refusal.inTransit}</b></td></tr>
     <tr><td>COD refusal</td><td><b>{a.refusal.codRefusalRate===null?'—':`${a.refusal.codRefusalRate.toFixed(1)}%`}</b></td></tr>
     <tr><td>Prepaid refusal</td><td><b>{a.refusal.prepaidRefusalRate===null?'—':`${a.refusal.prepaidRefusalRate.toFixed(1)}%`}</b></td></tr>
     <tr><td>Lost revenue · {cur}</td><td><b>{m(a.refusal.lostRevenue)}</b></td></tr>
     {a.refusal.lostByCurrency.filter((e:any)=>e.currency!==cur).map((e:any)=>
      <tr key={e.currency}><td>Lost revenue · {e.currency}</td>
       <td><b>{money(e.lostRevenue,e.currency)}</b></td></tr>)}
    </tbody></table>
    {a.refusal.byCity.some((c:any)=>c.returned>0)?<><h4>Refusals by city</h4>
     <Bars fmt={n=>`${n}`} rows={a.refusal.byCity.filter((c:any)=>c.returned>0).map((c:any)=>({label:c.city,value:c.returned,
      sub:`${c.refusalRate===null?'—':c.refusalRate.toFixed(1)+'%'} of resolved`}))}/></>:null}
    <p className="muted" style={{fontSize:13}}>Returned parcels count as refusals until a separate refused status exists.</p></div>
   <div className="card"><h3 style={{marginTop:0}}>Top customers</h3>
    <Bars fmt={n=>`${n} order${n===1?'':'s'}`} rows={a.topCustomers.map((c:any)=>({label:c.name||c.email,value:c.orders,sub:money(c.spent,c.currency)}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Orders by status</h3>
    <Bars fmt={n=>`${n}`} rows={a.statusCounts.map((s:any)=>({label:s.label,value:s.count}))}/>
    <p className="muted" style={{fontSize:13}}>Cancellation rate {a.cancelRate.toFixed(1)}% ({t.cancelled} of {t.allOrders})</p></div>
   <div className="card"><h3 style={{marginTop:0}}>Payment methods</h3>
    <Bars fmt={n=>`${n} order${n===1?'':'s'}`} rows={a.byPayment.map((p:any)=>({label:p.label,value:p.orders,sub:money(p.revenue,p.currency)}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Top cities</h3>
    <Bars fmt={n=>`${n} order${n===1?'':'s'}`} rows={a.byCity.map((p:any)=>({label:p.label,value:p.orders,sub:money(p.revenue,p.currency)}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Discount codes used</h3>
    <Bars fmt={n=>`${n} order${n===1?'':'s'}`} rows={a.byDiscount.map((p:any)=>({label:p.label,value:p.orders,sub:money(p.revenue,p.currency)}))}/>
    <p className="muted" style={{fontSize:13}}>Total discounts given {m(t.discounts)} · shipping collected {m(t.shipping)} · tax {m(t.tax)}</p></div>
   <div className="card"><h3 style={{marginTop:0}}>Best days of week · {cur}</h3>
    <Bars fmt={m} rows={[...a.weekday].sort((x,y)=>y.revenue-x.revenue).map(w=>({label:w.day,value:w.revenue,sub:`${w.orders} order${w.orders===1?'':'s'}`}))}/></div>
   <div className="card"><h3 style={{marginTop:0}}>Busiest hours</h3>
    <Bars fmt={n=>`${n} order${n===1?'':'s'}`} rows={[...a.hour].filter((h:any)=>h.orders>0)
     .sort((x,y)=>y.orders-x.orders).slice(0,6)
     .map((h:any)=>({label:hourLabel(h.hour),value:h.orders,sub:m(h.revenue)}))}/>
    {t.orders>0&&a.hour.some((h:any)=>h.orders>0)?<p className="muted" style={{fontSize:13}}>
     Peak hour takes {Math.min(100,Math.round(Math.max(...a.hour.map((h:any)=>h.orders))/Math.max(t.orders,a.hour.reduce((s2:any,h:any)=>s2+h.orders,0),1)*100))}% of orders in this period — a good time to be online for customers.</p>:null}</div>
   <div className="card"><h3 style={{marginTop:0}}>Store health</h3>
    <table><tbody>
     <tr><td>Products</td><td><b>{a.extra.products}</b></td></tr>
     <tr><td>Low stock (≤5)</td><td><b>{a.extra.lowStock}</b></td></tr>
     <tr><td>New customers{a.days?` (${a.days}d)`:''}</td><td><b>{a.extra.newCustomers}</b></td></tr>
     <tr><td>Newsletter subscribers</td><td><b>{a.extra.subscribers}</b></td></tr>
     <tr><td>Reviews</td><td><b>{a.extra.reviewCount}{a.extra.reviewAvg?` · ★ ${a.extra.reviewAvg.toFixed(1)}`:''}</b></td></tr>
     <tr><td>Abandoned carts</td><td><b>{a.extra.abandonedCount} · {mc(a.extra.abandonedValue)} at risk</b></td></tr>
     <tr><td>Recovered carts</td><td><b>{a.extra.recoveredCount}</b></td></tr>
    </tbody></table></div>
  </div>
 </div>;
}
export type {RangeKey};
