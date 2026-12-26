/** Human POV labels (Adaa16B): never claim more than we proved.
 *  A saved key/ID is "Set · Not tested" until a real test/order/email
 *  succeeded — only then "Connected · last ok <date>". */
export function connectionLabel(opts:{set:boolean;lastOkAt?:Date|string|null}):
  {label:string;tone:'ok'|'warn'|'off'}{
  if(!opts.set)return{label:'Not set',tone:'off'};
  if(opts.lastOkAt){
    const d=new Date(opts.lastOkAt);
    if(!Number.isNaN(d.getTime()))
      return{label:`Connected · last ok ${d.toLocaleDateString(undefined,{day:'numeric',month:'short'})}`,tone:'ok'};
  }
  return{label:'Set · Not tested',tone:'warn'};
}
/** Save/action errors a person can act on: what failed, is data safe,
 *  and whose permission fixes it. Server detail stays, prefixed plainly. */
export function humanError(opts:{status?:number;server?:string;action?:string;
  permissionFrom?:string;dataSafe?:string}):string{
  const act=opts.action||'Save';
  const safe=opts.dataSafe||'Your previously saved data is safe — nothing was overwritten.';
  if(opts.status===401||opts.status===403)
    return `${act} didn't go through — this needs ${opts.permissionFrom||'the store owner/admin'}. ${safe}`;
  if(opts.status===409)
    return `${act} didn't go through — something changed in the meantime. Refresh, check, then try again. ${safe}`;
  const detail=(opts.server||'').trim();
  return `${act} didn't go through${detail?`: ${detail.replace(/\.$/,'')}`:''}. ${safe} Try again in a moment.`;
}
export const NETWORK_ERROR=(action='Save')=>
  `${action} didn't go through — connection problem. Your previously saved data is safe. Check your internet and try again.`;
