// Cohort retention heatmap (agent 72) — server component, no client JS.
import Link from 'next/link';
import {money} from '@/lib/utils';
import type {CohortReport} from '@/lib/analytics-cohorts';

// Lime scale to match the light white-glass + lime direction (was purple);
// dark text throughout — white on lime fails contrast even at full strength.
const heat=(v:number|null)=>v===null?{background:'transparent',color:'#9ca3af'}
 :{background:`rgba(132,204,22,${Math.min(0.9,0.07+v/100*0.83)})`,
   color:'#1a2e05'};
// One decimal under 10% so real-but-small retention never reads as 0%.
const cellPct=(v:number)=>v>0&&v<10?`${v.toFixed(1)}%`:`${v.toFixed(0)}%`;


const cohortStyles=`
.sv-cohort-kpi{animation:svCohortRise .55s cubic-bezier(.22,1,.36,1) both}
.sv-cohort-cell{animation:svCohortCell .5s ease-out both;transition:box-shadow .18s ease,filter .18s ease}
.sv-cohort-cell:hover{filter:brightness(1.06) saturate(1.15);box-shadow:inset 0 0 0 2px rgba(101,163,13,.65),0 4px 14px rgba(101,163,13,.22)}
.sv-cohort-legend{background-size:200% 100%!important;animation:svCohortLegend 1.1s ease-out both}
@keyframes svCohortRise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes svCohortCell{from{opacity:0;transform:scale(.86)}to{opacity:1;transform:scale(1)}}
@keyframes svCohortLegend{from{background-position:100% 0;opacity:.35}to{background-position:0 0;opacity:1}}
@media (prefers-reduced-motion:reduce){
 .sv-cohort-kpi,.sv-cohort-cell,.sv-cohort-legend{animation:none!important;transition:none!important}
}
.sv-cohort-table{width:100%;table-layout:fixed}
@media (max-width:640px){
 .sv-cohort-table{font-size:10px!important}
 .sv-cohort-ltv{display:none}
 .sv-cohort-table th,.sv-cohort-table td{padding:4px 1px!important}
}`;

export function CohortHeatmap({report:rawReport,actorLabel:rawActor,currency:rawCurrency='Rs',basePath:rawBase,csvPath:rawCsv}:
 {report:CohortReport;actorLabel:string;currency?:string;basePath:string;csvPath:string}){
 // Object currency/paths crashed render / hrefs (next75b).
 const currency=typeof rawCurrency==='string'&&rawCurrency?rawCurrency:'Rs';
 const basePath=typeof rawBase==='string'&&rawBase?rawBase:'#';
 const csvPath=typeof rawCsv==='string'&&rawCsv?rawCsv:'#';
 // dec29-next53: corrupt/legacy report rows (null row, NaN retention,
 // object label/revenue) crashed the whole analytics panel. Normalise
 // to finite numbers / text / arrays; unknown retention reads as blank.
 const num=(v:any)=>typeof v==='number'&&Number.isFinite(v)?v:0;
 const pctOrNull=(v:any)=>typeof v==='number'&&Number.isFinite(v)?Math.min(100,Math.max(0,v)):null;
 const actorLabel=typeof rawActor==='string'&&rawActor?rawActor.slice(0,40):'Customers';
 const months=[6,12,18,24].includes(rawReport?.months)?rawReport.months:12;
 const seenCohort=new Set<string>();
 const report:CohortReport={
  ...rawReport,
  months,
  timezone:typeof rawReport?.timezone==='string'?rawReport.timezone:'',
  currency:typeof rawReport?.currency==='string'?rawReport.currency:currency,
  // Same currency twice listed twice (next75b) — merge, AOV recomputed.
  byCurrency:(()=>{const m=new Map<string,any>();
   (Array.isArray(rawReport?.byCurrency)?rawReport.byCurrency:[])
    .filter((c:any)=>c&&typeof c.currency==='string'&&c.currency)
    .forEach((c:any)=>{const cur=m.get(c.currency)||{currency:c.currency,revenue:0,orders:0,aov:0};
     cur.revenue+=num(c.revenue);cur.orders+=Math.max(0,Math.floor(num(c.orders)));
     cur.aov=cur.orders?cur.revenue/cur.orders:0;m.set(c.currency,cur);});
   return [...m.values()];})(),
  summary:{actors:Math.max(0,Math.floor(num(rawReport?.summary?.actors))),
   cohorts:Math.max(0,Math.floor(num(rawReport?.summary?.cohorts))),
   avgRetention:{m1:pctOrNull(rawReport?.summary?.avgRetention?.m1),
    m3:pctOrNull(rawReport?.summary?.avgRetention?.m3)},
   repeatRate:pctOrNull(rawReport?.summary?.repeatRate)??0,
   totalRevenue:num(rawReport?.summary?.totalRevenue),
   avgLtv:num(rawReport?.summary?.avgLtv)},
  // More cohort rows than the month window is corrupt/legacy data
  // and rendered as an unbounded wall; keep the latest window.
  rows:(Array.isArray(rawReport?.rows)?rawReport.rows:[]).slice(-months)
   .filter((r:any)=>r&&typeof r==='object')
   .filter((r:any)=>{const k=typeof r.cohort==='string'?r.cohort:'';return !k||(!seenCohort.has(k)&&!!seenCohort.add(k));})
   .map((r:any,i:number)=>({cohort:typeof r.cohort==='string'&&r.cohort?r.cohort:String(i),
    label:typeof r.label==='string'&&r.label?r.label:'—',
    size:Math.max(0,Math.floor(num(r.size))),ltv:num(r.ltv),
    totalRevenue:num(r.totalRevenue),repeatRate:pctOrNull(r.repeatRate)??0,
    // Cells slot by their offset (first wins), padded to the month
    // count: out-of-order/duplicate/extra cells shifted every value
    // under the wrong M-column and rows ran narrower than the header
    // (next83 probe: 7 cells under 9 headings, M2 shown as M0).
    cells:(()=>{const byOff=new Map<number,any>();
     for(const c of (Array.isArray(r.cells)?r.cells:[])){
      if(!c||typeof c!=='object')continue;
      const off=Math.floor(num(c.offset));
      if(off<0||off>=months||byOff.has(off))continue;
      byOff.set(off,{offset:off,retention:pctOrNull(c.retention),
       // Active > cohort size pooled to a false 96.7% (next75b probe:
       // 90 active of 40). Retention % is the bounded truth — derive.
       active:(()=>{const size=Math.max(0,Math.floor(num(r.size)));
        const act=Math.max(0,Math.floor(num(c.active))),ret=pctOrNull(c.retention);
        return act>size?(ret===null?size:Math.round(size*ret/100)):act;})(),
       orders:Math.max(0,Math.floor(num(c.orders))),
       revenue:num(c.revenue),cumulativeLtv:num(c.cumulativeLtv)});}
     return Array.from({length:months},(_,off)=>byOff.get(off)
      ??{offset:off,retention:null,active:0,orders:0,revenue:0,cumulativeLtv:0});})()})),
 };
 const s=report.summary,cur=report.currency||currency,m=(n:number)=>money(num(n),cur);
 const otherCurrencies=(report.byCurrency||[]).filter(c=>c.currency!==cur);
 const pct=(v:number|null)=>v===null?'—':`${v.toFixed(1)}%`;
 const kpis:[string,string][]=[
  [`${actorLabel} in cohorts`,String(s.actors)],
  ['Repeat rate',pct(s.repeatRate)],
  ['Avg retention · month 1',pct(s.avgRetention.m1)],
  ['Avg retention · month 3',pct(s.avgRetention.m3)],
  [`Cohort revenue · ${cur}`,m(s.totalRevenue)],
  [`Lifetime value / ${actorLabel.replace(/s$/,'').toLowerCase()} · ${cur}`,m(s.avgLtv)],
 ];
 // Pooled benchmark row: per offset, total active / total size over only the
 // cohorts old enough to observe it (same weighting as summary.avgRetention,
 // extended to every offset) — so each cohort row can be read against the
 // size-weighted average instead of eyeballing the whole heatmap.
 const pooled=Array.from({length:report.months},(_,off)=>{
  let active=0,base=0;
  for(const r of report.rows){const c=r.cells[off];
   if(!c||c.retention===null)continue;active+=c.active;base+=r.size;}
  return base?{active:Math.min(active,base),base,retention:Math.min(100,active/base*100)}:null;});
 return <div>
  <style>{cohortStyles}</style>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',overflowX:'visible',width:'100%',margin:'12px 0',paddingBottom:2}}>
   {[6,12,18,24].map(n=><Link key={n} href={`${basePath}?months=${n}`} className="btn small"
     aria-current={report.months===n?'page':undefined}
     style={{minHeight:44,display:'inline-flex',alignItems:'center',...(report.months===n?{}:{background:'#fff',color:'#111827',border:'1px solid #e5e7eb'})}}>
     
     {n} months</Link>)}
   <a className="btn small secondary" style={{minHeight:44,display:'inline-flex',alignItems:'center'}} href={`${csvPath}?months=${report.months}&format=csv`}
     aria-label={`Export ${report.months}-month cohort retention as CSV`}>Export CSV</a>
  </div>
  <p className="muted" style={{fontSize:13,margin:'0 0 12px',overflowWrap:'anywhere'}}>
   {report.timezone} · amounts in {cur} unless labelled
   {otherCurrencies.length>0?` · other currencies (not added to ${cur}): ${
    otherCurrencies.slice(0,6).map(c=>`${c.currency} ${money(c.revenue,c.currency)} · ${c.orders} orders`).join('  ·  ')}${otherCurrencies.length>6?` · +${otherCurrencies.length-6} more currencies`:''}`:''}</p>
  <div className="kpis">{kpis.map(([label,val],i)=>
   <div className="card kpi sv-cohort-kpi" key={label} style={{animationDelay:`${i*70}ms`}}><span className="muted">{label}</span><b>{val}</b></div>)}</div>
  <div className="card" style={{overflowX:'visible'}}>
   <h3 style={{marginTop:0}}>Retention by cohort month</h3>
   <p className="muted" style={{fontSize:13}}>Each row is one month&apos;s new {actorLabel.toLowerCase()}; M0 is their first month,
    M1 the next, and so on. A cell shows the % who ordered again that many months later.
    Blank cells have not happened yet. The bottom row is the average across all
    cohorts old enough to observe that month. Only counted orders count, at net revenue.
    {report.months>6?' On a phone, 6 months reads best — wider views squeeze the numbers.':''}</p>
   {report.rows.length>0&&(()=>{const r=report.rows[report.rows.length-1];const c1=r.cells[1];
    return <p style={{fontSize:13,margin:'0 0 10px'}}>Latest cohort ({r.label}): {r.size} {actorLabel.toLowerCase()}
     {c1&&c1.retention!==null?<> · month 1: <b>{pct(c1.retention)}</b> ordered again ({c1.active} of {r.size})</>:' · month 1 has not happened yet'}
     {' '}· lifetime value {m(r.ltv)} each.</p>;})()}
   <p aria-hidden="true" style={{display:'flex',alignItems:'center',gap:8,fontSize:13,margin:'0 0 10px'}}>
    <span className="muted">Less retained</span>
    <span className="sv-cohort-legend" style={{width:120,height:10,borderRadius:999,border:'1px solid rgba(132,204,22,.35)',
     background:'linear-gradient(90deg,rgba(132,204,22,.07),rgba(132,204,22,.9),rgba(132,204,22,.07))'}}/>
    <span className="muted">More retained</span></p>
   {report.rows.length===0
    ?<p className="muted">No cohort data yet — this fills in automatically as real orders arrive. Nothing to set up.</p>
    :<table className="sv-cohort-table" style={{borderCollapse:'separate',borderSpacing:3,fontSize:13,width:'100%',minWidth:0}}>
      <caption className="sr-only">{actorLabel} retention by cohort month, M0 to M{report.months-1}</caption>
      <thead><tr>
       <th scope="col" style={{textAlign:'left',padding:'6px 8px'}}>Cohort</th>
       <th scope="col" style={{textAlign:'right',padding:'6px 8px'}}>{actorLabel}</th>
       <th scope="col" className="sv-cohort-ltv" style={{textAlign:'right',padding:'6px 8px'}}>Lifetime value · {cur}</th>
       {Array.from({length:report.months},(_,i)=>
        <th scope="col" key={i} style={{padding:'6px 2px'}}>M{i}</th>)}
      </tr></thead>
      <tbody>{report.rows.map((r,ri)=><tr key={r.cohort}>
       <th scope="row" style={{padding:'6px 4px',overflowWrap:'anywhere',fontWeight:700,textAlign:'left'}}>{r.label}</th>
       <td style={{padding:'6px 8px',textAlign:'right'}}>{r.size}</td>
       <td className="sv-cohort-ltv" style={{padding:'6px 8px',textAlign:'right',overflowWrap:'anywhere'}}>{m(r.ltv)}</td>
       {r.cells.map(c=>{const detail=c.retention===null
          ?`${r.label} cohort, month ${c.offset}: not yet observable`
          :`${r.label} cohort, month ${c.offset}: ${pct(c.retention)} retained, ${c.active} of ${r.size} active, ${c.orders} orders, ${m(c.revenue)} revenue, cumulative LTV ${m(c.cumulativeLtv)}`;
         return <td key={c.offset} title={detail} aria-label={detail} className="sv-cohort-cell"
         style={{...heat(c.retention),textAlign:'center',padding:'7px 4px',borderRadius:8,fontWeight:600,
          animationDelay:`${Math.min(900,120+ri*70+c.offset*45)}ms`}}>
         {c.retention===null?'·':cellPct(c.retention)}</td>;})}
      </tr>)}</tbody>
      <tfoot><tr>
       <th scope="row" title="Size-weighted average across cohorts old enough to observe each month"
        style={{padding:'6px 4px',overflowWrap:'anywhere',fontWeight:800,textAlign:'left'}}>All cohorts</th>
       <td style={{padding:'6px 8px',textAlign:'right',fontWeight:800}}>{report.rows.reduce((a2,r)=>a2+r.size,0)}</td>
       <td className="sv-cohort-ltv" style={{padding:'6px 8px',textAlign:'right',overflowWrap:'anywhere',fontWeight:800}}>{m(s.avgLtv)}</td>
       {pooled.map((p,off)=>{const detail=p===null
          ?`All cohorts, month ${off}: no cohort is old enough to observe this yet`
          :`All cohorts, month ${off}: ${pct(p.retention)} retained on average, ${p.active} of ${p.base} active across cohorts old enough to observe it`;
         return <td key={off} title={detail} aria-label={detail}
          style={{...heat(p?.retention??null),textAlign:'center',padding:'7px 4px',borderRadius:8,
           fontWeight:800,border:'1px solid rgba(101,163,13,.55)'}}>
          {p===null?'·':cellPct(p.retention)}</td>;})}
      </tr></tfoot>
     </table>}
  </div>
 </div>;
}
