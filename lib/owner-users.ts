import {csvRow} from './sanitize';

/**
 * Owner → Users shared filter + CSV export helpers.
 * Used by both app/owner/users/page.tsx and app/api/owner/users/route.ts
 * so the exported rows always match the filtered table on screen
 * (same pattern as owner orders / analytics CSV exports).
 */
export type OwnerUserFilters={q:string;role:string;status:string;verified:string};

export function parseOwnerUserFilters(get:(key:string)=>string|null|undefined):OwnerUserFilters{
 const q=String(get('q')||'').trim().slice(0,120);
 const role=['OWNER','USER'].includes(String(get('role')))?String(get('role')):'';
 const status=['active','suspended'].includes(String(get('status')))?String(get('status')):'';
 const verified=['yes','no'].includes(String(get('verified')))?String(get('verified')):'';
 return {q,role,status,verified};
}

export function ownerUserWhere(f:OwnerUserFilters){
 const where:any={};
 if(f.q)where.OR=[{name:{contains:f.q}},{email:{contains:f.q}},{stores:{some:{OR:[{name:{contains:f.q}},{slug:{contains:f.q}}]}}}];
 if(f.role)where.role=f.role;
 if(f.status)where.status=f.status;
 if(f.verified)where.emailVerifiedAt=f.verified==='yes'?{not:null}:{equals:null};
 return where;
}

export type OwnerUserCsvRow={
 name:string;email:string;role:string;status:string;
 emailVerifiedAt:Date|null;createdAt:Date;
 stores:{name:string;slug:string;plan:string;status:string}[];
};

/** CSV of owner users. Deliberately excludes passwordHash/tokenVersion —
 *  callers must select only the fields above. Every cell goes through
 *  csvCell (quoting + spreadsheet-formula neutralisation). */
export function ownerUsersCsv(users:OwnerUserCsvRow[]):string{
 const head=['name','email','role','status','email_verified','stores_count','stores','joined'];
 const rows=users.map(u=>csvRow([
  u.name,u.email,u.role,u.status,u.emailVerifiedAt?'yes':'no',u.stores.length,
  u.stores.map(s=>`${s.name} (/${s.slug}, ${s.plan}, ${s.status})`).join('; '),
  u.createdAt.toISOString(),
 ]));
 return [head.join(','),...rows].join('\n');
}
