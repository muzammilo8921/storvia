import {createHmac,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {parseJSON,defaultTheme,defaultSections} from './utils';
import {normalizeSections,MAX_SECTIONS,type Section} from './sections';
import {sanitizeColorsFonts,isHexColor,isSafeFont} from './theme-editor';
import {normalizeHeaderFooter,headerFooterSchema} from './header-footer';
import {sanitizeHtml,scopeCss,customSectionClass} from './sanitize';
import {authSecret} from './session-security';
import {maskedActorIdentity} from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked

/**
 * Server theme drafts (FEATURE-PARITY #11 P0). Truth lives in StoreTheme
 * rows: one `live`, many `draft`. Store.theme/Store.sections are the
 * published cache read by the storefront and are written ONLY inside the
 * publish transaction (together with header/footer, snapshot of the old
 * live theme, and demotion of the old live row to a draft) — so a draft
 * edit can never leak live and publish can never half-apply.
 *
 * Delegates are reached via `any` casts: the generated Prisma client in
 * some checkouts lags schema.prisma, and a missing table must degrade to
 * a clear error, not a build break.
 */
export const MAX_THEME_DRAFTS=20;
export const MAX_SAVED_SECTIONS=50;
export const MAX_SNAPSHOTS=10;
export const MAX_THEME_PAYLOAD_BYTES=512*1024;
export const PREVIEW_TOKEN_DAYS=7;
export const PREVIEW_COOKIE='storvia_theme_preview';

const db=()=>(prisma as any);
/** Per-store advisory lock inside a transaction: publish/create/ensure-live
 *  must not race into two live rows or past the draft cap. */
async function lockStore(tx:any,storeId:string){
 await tx.$executeRawUnsafe(
  'SELECT pg_advisory_xact_lock(hashtext($1))',`storvia-theme:${storeId}`);
}
export type ThemePayload={theme:any;sections:Section[];header:any;footer:any};
export type StoreThemeRow={id:string;storeId:string;name:string;status:string;
 payload:string;version:number;publishedAt:Date|null;createdAt:Date;updatedAt:Date};

export class ThemeDraftError extends Error{
 constructor(message:string,public status=400){super(message);}
}

/** Validate + normalise a {theme,sections,header,footer} document. Caps enforced. */
export function normalizeThemePayload(input:any,baseTheme:any={}):ThemePayload{
 if(!input||typeof input!=='object'||Array.isArray(input))
  throw new ThemeDraftError('Theme document must be an object.');
 const rawTheme=input.theme??{};
 if(!rawTheme||typeof rawTheme!=='object'||Array.isArray(rawTheme))
  throw new ThemeDraftError('"theme" must be an object.');
 if(!Array.isArray(input.sections))
  throw new ThemeDraftError('"sections" must be an array.');
 if(input.sections.length>MAX_SECTIONS)
  throw new ThemeDraftError(`Too many sections (${input.sections.length}) — maximum is ${MAX_SECTIONS}.`);
 // Allowlist theme keys (same set the theme API accepts) so drafts cannot
 // smuggle arbitrary blobs into the published cache.
 const theme:any={...baseTheme};
 const strCaps:Record<string,number>={themeName:80,announcement:600,
  announcementLink:500,heroTitle:200,heroText:1000,heroImage:2000,
  currency:10,preset:40};
 for(const k of ['primary','accent','background','text','buttonText','surface','muted']){
  if(rawTheme[k]==null)continue;
  if(!isHexColor(rawTheme[k]))throw new ThemeDraftError(`theme.${k} must be a hex colour.`);
  theme[k]=rawTheme[k];
 }
 for(const [k,cap] of Object.entries(strCaps)){
  if(rawTheme[k]==null)continue;
  if(typeof rawTheme[k]!=='string')throw new ThemeDraftError(`theme.${k} must be text.`);
  theme[k]=rawTheme[k].slice(0,cap);
 }
 for(const k of ['announcementBg','announcementFg']){
  if(rawTheme[k]==null||rawTheme[k]==='')continue;
  if(!isHexColor(rawTheme[k]))throw new ThemeDraftError(`theme.${k} must be a hex colour.`);
  theme[k]=rawTheme[k];
 }
 for(const k of ['font','headingFont']){
  if(rawTheme[k]==null)continue;
  if(!isSafeFont(rawTheme[k]))throw new ThemeDraftError(`theme.${k} is not a valid font.`);
  theme[k]=rawTheme[k];
 }
 if(rawTheme.headerStyle!=null){
  if(!['classic','dark','centered','minimal'].includes(rawTheme.headerStyle))
   throw new ThemeDraftError('theme.headerStyle is invalid.');
  theme.headerStyle=rawTheme.headerStyle;
 }
 if(rawTheme.cardStyle!=null){
  if(!['soft','sharp','round','flat'].includes(rawTheme.cardStyle))
   throw new ThemeDraftError('theme.cardStyle is invalid.');
  theme.cardStyle=rawTheme.cardStyle;
 }
 if(rawTheme.radius!=null){
  const r=Number(rawTheme.radius);
  if(!Number.isFinite(r))throw new ThemeDraftError('theme.radius must be a number.');
  theme.radius=Math.min(40,Math.max(0,r));
 }
 for(const k of ['bodySize','headingSize','headingWeight']){
  if(rawTheme[k]!=null&&Number.isFinite(Number(rawTheme[k])))theme[k]=Number(rawTheme[k]);
 }
 if(typeof rawTheme.announcementOn==='boolean')theme.announcementOn=rawTheme.announcementOn;
 if(typeof rawTheme.themeVersion==='number')theme.themeVersion=rawTheme.themeVersion;
 delete theme.header;delete theme.footer;delete theme.menus;
 delete theme.published;delete theme.publishedAt;

 const sections=normalizeSections(input.sections).map(sec=>({
  ...sec,
  html:sec.type==='custom'&&sec.html?sanitizeHtml(sec.html):(sec.html||''),
  css:sec.type==='custom'&&sec.css?scopeCss(sec.css,customSectionClass(sec.id)):(sec.css||''),
 }));
 const hf=headerFooterSchema.safeParse({header:input.header??{},footer:input.footer??{}});
 if(!hf.success)
  throw new ThemeDraftError(hf.error.issues[0]?.message||'Invalid header/footer.');
 const clean=(links:{label:string;href:string}[])=>links.filter(l=>l.label.trim());
 const header={...hf.data.header,nav:clean(hf.data.header.nav)};
 const footer={...hf.data.footer,
  columns:hf.data.footer.columns.filter(c=>c.title.trim())
   .map(c=>({...c,links:clean(c.links)}))};
 const payload:ThemePayload={theme:sanitizeColorsFonts(theme),sections,header,footer};
 if(JSON.stringify(payload).length>MAX_THEME_PAYLOAD_BYTES)
  throw new ThemeDraftError('Theme is too large (max 512 KB). Remove some custom code or sections.');
 return payload;
}

export function payloadFromStore(store:any):ThemePayload{
 const theme={...defaultTheme,...parseJSON<any>(store.theme,{})};
 const {header,footer}=normalizeHeaderFooter(theme);
 const sections=parseJSON<any>(store.sections,defaultSections);
 return normalizeThemePayload(
  {theme,sections:Array.isArray(sections)?sections:defaultSections,header,footer},
  defaultTheme);
}
export function parsePayload(raw:string):ThemePayload{
 try{return normalizeThemePayload(JSON.parse(raw||'{}'),defaultTheme);}
 catch{return payloadFromStore({theme:'{}',sections:'[]'});}
}
export function serializeTheme(row:StoreThemeRow,withPayload=false){
 const base={id:row.id,name:row.name,status:row.status,version:row.version,
  publishedAt:row.publishedAt?new Date(row.publishedAt).toISOString():null,
  createdAt:new Date(row.createdAt).toISOString(),
  updatedAt:new Date(row.updatedAt).toISOString()};
 return withPayload?{...base,payload:parsePayload(row.payload)}:base;
}

/** Live row, lazily created from the published cache for pre-drafts stores. */
export async function ensureLiveTheme(store:any):Promise<StoreThemeRow|null>{
 try{
  return await db().$transaction(async(tx:any)=>{
   await lockStore(tx,store.id);
   const lives=await tx.storeTheme.findMany(
    {where:{storeId:store.id,status:'live'},orderBy:{updatedAt:'desc'}});
   if(lives.length){
    // Exactly-one-live repair: a pre-lock race may have left duplicates
    // hidden from the library. Keep newest; demote extras (snapshot +
    // delete when the draft cap is full, as publish does).
    for(const extra of lives.slice(1)){
     await tx.themeSnapshot.create({data:{storeId:store.id,
      storeThemeId:extra.id,label:'before-publish',name:extra.name,
      payload:extra.payload}});
     const draftCount=await tx.storeTheme.count(
      {where:{storeId:store.id,status:'draft'}});
     if(draftCount>=MAX_THEME_DRAFTS)
      await tx.storeTheme.delete({where:{id:extra.id}});
     else await tx.storeTheme.update({where:{id:extra.id},
      data:{status:'draft',version:{increment:1},updatedBy:'migration'}});
    }
    return lives[0];
   }
   const payload=payloadFromStore(store);
   return tx.storeTheme.create({data:{storeId:store.id,
    name:String(payload.theme.themeName||'Current theme').slice(0,80),
    status:'live',payload:JSON.stringify(payload),
    publishedAt:payload.theme.publishedAt?new Date(payload.theme.publishedAt):new Date(),
    createdBy:'migration',updatedBy:'migration'}});
  });
 }catch{return null;} // table not pushed yet: editor still loads from cache
}
export async function listThemes(store:any){
 const live=await ensureLiveTheme(store);
 const [drafts,snapshots,saved]=await Promise.all([
  db().storeTheme.findMany({where:{storeId:store.id,status:'draft'},
   orderBy:{updatedAt:'desc'},take:MAX_THEME_DRAFTS}),
  db().themeSnapshot.findMany({where:{storeId:store.id},
   orderBy:{createdAt:'desc'},take:MAX_SNAPSHOTS}),
  db().savedSection.findMany({where:{storeId:store.id},
   orderBy:{createdAt:'desc'},take:MAX_SAVED_SECTIONS}),
 ]);
 return{live,drafts,snapshots,saved};
}
export async function createDraft(store:any,actor:string,name:string,
 payload:ThemePayload):Promise<StoreThemeRow>{
 return db().$transaction(async(tx:any)=>{
  await lockStore(tx,store.id);
  const count=await tx.storeTheme.count({where:{storeId:store.id,status:'draft'}});
  if(count>=MAX_THEME_DRAFTS)
   throw new ThemeDraftError(
    `You have ${MAX_THEME_DRAFTS} draft themes — delete one before adding another.`,409);
  return tx.storeTheme.create({data:{storeId:store.id,
   name:(name||'Draft theme').slice(0,80),status:'draft',
   payload:JSON.stringify(payload),createdBy:maskedActorIdentity(actor),updatedBy:maskedActorIdentity(actor)}});
 });
}

/**
 * Atomic publish: snapshot old live → demote it to a kept draft → promote
 * this draft (applying `payload` first if supplied) → write the published
 * cache (theme+sections+header/footer) on Store. All in one transaction.
 */
export async function publishTheme(store:any,actor:string,themeId:string,
 payload?:ThemePayload,baseVersion?:number):Promise<StoreThemeRow>{
 return db().$transaction(async(tx:any)=>{
  await lockStore(tx,store.id);
  const row=await tx.storeTheme.findFirst({where:{id:themeId,storeId:store.id}});
  if(!row)throw new ThemeDraftError('Theme not found.',404);
  if(baseVersion!=null&&row.version!==baseVersion)
   throw new ThemeDraftError(
    'This draft changed elsewhere (another tab or admin). Reload the editor to see the newest version — your edits here were not published.',409);
  const finalPayload=payload??parsePayload(row.payload);
  // Exactly-one-live: demote EVERY live row (a pre-lock race could have
  // left duplicates), not just the newest.
  const oldLives=await tx.storeTheme.findMany(
   {where:{storeId:store.id,status:'live'},orderBy:{updatedAt:'desc'}});
  let previousKeptAsDraft=true;
  for(const oldLive of oldLives){
   // Snapshot always — including re-publishing the live row with a new
   // payload, which previously overwrote it with no backup.
   await tx.themeSnapshot.create({data:{storeId:store.id,
    storeThemeId:oldLive.id,label:'before-publish',name:oldLive.name,
    payload:oldLive.payload}});
   if(oldLive.id!==row.id){
    const draftCount=await tx.storeTheme.count(
     {where:{storeId:store.id,status:'draft'}});
    // Demoting would exceed the draft cap: keep the snapshot (Backups)
    // and remove the old live row instead of silently exceeding the cap
    // (which hid the oldest draft from the library list).
    if(draftCount>=MAX_THEME_DRAFTS){
     previousKeptAsDraft=false;
     await tx.storeTheme.delete({where:{id:oldLive.id}});
    }else{
     await tx.storeTheme.update({where:{id:oldLive.id},
      data:{status:'draft',name:`Previous live · ${oldLive.name}`.slice(0,80),
       version:{increment:1},updatedBy:maskedActorIdentity(actor)}});
    }
   }
  }
  const publishedAt=new Date();
  // Menus and currency live only on Store.theme (payload normalization
  // strips menus; currency is synced there by store-settings), so a
  // publish that rewrote the blob from the payload alone wiped the
  // seller's menus and resurrected the draft's stale currency. Carry
  // both over from the fresh row (inside the store lock).
  const freshStore=await tx.store.findUnique(
   {where:{id:store.id},select:{theme:true}}).catch(()=>null);
  const freshTheme=parseJSON<any>(freshStore?.theme||'{}',{});
  const theme={...finalPayload.theme,published:true,
   publishedAt:publishedAt.toISOString(),
   header:finalPayload.header,footer:finalPayload.footer,
   announcementOn:finalPayload.header.showAnnouncement,
   ...(freshTheme.menus!==undefined?{menus:freshTheme.menus}:{}),
   ...(freshTheme.currency?{currency:freshTheme.currency}:{})};
  const updated=await tx.storeTheme.update({where:{id:row.id},data:{
   status:'live',payload:JSON.stringify(finalPayload),
   version:{increment:1},publishedAt,updatedBy:maskedActorIdentity(actor)}});
  await tx.store.update({where:{id:store.id},data:{
   theme:JSON.stringify(theme),
   sections:JSON.stringify(finalPayload.sections)}});
  // Prune snapshots to newest MAX_SNAPSHOTS.
  const snaps=await tx.themeSnapshot.findMany({where:{storeId:store.id},
   orderBy:{createdAt:'desc'},skip:MAX_SNAPSHOTS,select:{id:true}});
  if(snaps.length)await tx.themeSnapshot.deleteMany(
   {where:{id:{in:snaps.map((s:any)=>s.id)}}});
  (updated as any).previousKeptAsDraft=previousKeptAsDraft;
  return updated;
 });
}

/* ---------------- shareable draft preview tokens ----------------
 * HMAC over storeId.themeId.version.exp — bumping the draft version
 * (any autosave/publish) revokes outstanding links. */
export function makePreviewToken(storeId:string,themeId:string,version:number){
 const exp=Date.now()+PREVIEW_TOKEN_DAYS*24*3600_000;
 const body=`${storeId}.${themeId}.${version}.${exp}`;
 const sig=createHmac('sha256',authSecret()).update(`theme-preview:${body}`).digest('base64url');
 return{token:`${Buffer.from(body).toString('base64url')}.${sig}`,expiresAt:new Date(exp)};
}
export function verifyPreviewToken(token:string):
 {storeId:string;themeId:string;version:number}|null{
 try{
  const parts=String(token||'').split('.');
  if(parts.length!==2)return null; // canonical form only
  const [bodyB64,sig]=parts;
  if(!bodyB64||!sig)return null;
  const body=Buffer.from(bodyB64,'base64url').toString('utf8');
  const expected=createHmac('sha256',authSecret())
   .update(`theme-preview:${body}`).digest('base64url');
  const a=Buffer.from(sig),b=Buffer.from(expected);
  if(a.length!==b.length||!timingSafeEqual(a,b))return null;
  const [storeId,themeId,version,exp]=body.split('.');
  const expN=Number(exp),verN=Number(version);
  if(!storeId||!themeId||!Number.isFinite(expN)||expN<Date.now()
   ||expN>Date.now()+(PREVIEW_TOKEN_DAYS+1)*24*3600_000
   ||!Number.isInteger(verN)||verN<0)return null;
  return{storeId,themeId,version:verN};
 }catch{return null;}
}
/** Draft payload for a preview token, or null (wrong store/expired/revoked). */
export async function previewPayload(store:any,token:string):
 Promise<{row:StoreThemeRow;payload:ThemePayload}|null>{
 const v=verifyPreviewToken(token);
 if(!v||v.storeId!==store.id)return null;
 try{
  const row=await db().storeTheme.findFirst(
   {where:{id:v.themeId,storeId:store.id}});
  if(!row||row.version!==v.version)return null;
  return{row,payload:parsePayload(row.payload)};
 }catch{return null;}
}
