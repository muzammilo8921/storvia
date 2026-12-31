import {THEME_PRESETS} from './themes';

/**
 * Theme/plan intent carried from homepage/pricing CTAs (?theme= / ?plan=)
 * through signup/login into onboarding, so a visitor who picked the Bold
 * theme or the Growth plan does not silently land on defaults. Values are
 * validated against the real theme presets / plan names; anything unknown
 * is dropped. Plan intent never grants a paid plan — free is a 1-month
 * trial and the owner activates paid plans (request via Support).
 */
export type AuthIntent={theme?:string;plan?:string};

const PLANS:Record<string,string>={free:'Free',trial:'Free',growth:'Growth',pro:'Pro'};

export function parseAuthIntent(sp:{theme?:string|string[];plan?:string|string[]}):AuthIntent{
 const theme=typeof sp.theme==='string'?sp.theme.toLowerCase():'';
 const plan=typeof sp.plan==='string'?sp.plan.toLowerCase():'';
 return {
  ...(THEME_PRESETS.some(t=>t.key===theme)?{theme}:{}),
  // dec30-next78: 'constructor' in PLANS is true via the prototype chain
  // and planName returned the Object constructor as the plan label.
  ...(Object.prototype.hasOwnProperty.call(PLANS,plan)?{plan:plan==='trial'?'free':plan}:{}),
 };
}

export function intentQuery(intent:AuthIntent):string{
 const q=new URLSearchParams();
 if(intent.theme)q.set('theme',intent.theme);
 if(intent.plan)q.set('plan',intent.plan);
 const s=q.toString();
 return s?`?${s}`:'';
}

export function onboardingPath(intent:AuthIntent):string{
 return `/onboarding${intentQuery(intent)}`;
}

export function themeName(key?:string):string|undefined{
 return THEME_PRESETS.find(t=>t.key===key)?.name;
}

export function planName(plan?:string):string|undefined{
 return plan&&Object.prototype.hasOwnProperty.call(PLANS,plan)?PLANS[plan]:undefined;
}

/** One short chip line, e.g. "Bold theme · Growth plan — 1 month free first". */
export function intentLabel(intent:AuthIntent):string{
 const parts:string[]=[];
 const t=themeName(intent.theme);if(t)parts.push(`${t} theme`);
 const p=planName(intent.plan);
 if(p)parts.push(intent.plan==='free'?'Free — pehla mahina muft':`${p} plan — pehla mahina muft, phir khareedein`);
 return parts.join(' · ');
}
