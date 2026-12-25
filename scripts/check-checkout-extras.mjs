// Checkout-extras checks (slice J): seller off-switches cannot be bypassed
// via array fields, tip math caps at discounted subtotal, country-scoped
// discounts match ISO codes, loyalty tender counts in order totals.
// Run: node scripts/check-checkout-extras.mjs
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out = mkdtempSync(join(tmpdir(), 'sv-coextras-'));
execSync(`./node_modules/.bin/tsc lib/checkout-settings.ts lib/discounts.ts lib/order-detail.ts --outDir ${out} --module commonjs --target es2022 --skipLibCheck`, { stdio: 'inherit' });
writeFileSync(join(out, 'run.mjs'), `
import {normalizeCheckoutSettings,validateCheckoutSubmission,tipMinorFor} from '${out}/checkout-settings.js';
import {evaluateDiscountV2} from '${out}/discounts.js';
import {orderTotalsMismatch} from '${out}/order-detail.js';
let n=0; const eq=(a,b,m)=>{n++; if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(m+': '+JSON.stringify(a)+' != '+JSON.stringify(b))};
const off=normalizeCheckoutSettings({allowDiscountCodes:false,allowGiftCards:false});
eq(validateCheckoutSubmission(off,{phone:'03001234567',discountCodes:['X10']}),'Discount codes are not accepted at this store.','discount array bypass');
eq(validateCheckoutSubmission(off,{phone:'03001234567',giftCardCodes:['GIFT-1']}),'Gift cards are not accepted at this store.','gift array bypass');
eq(validateCheckoutSubmission(off,{phone:'03001234567',discountCodes:['  '],giftCardCodes:[]}),null,'blank arrays ok');
const tip=normalizeCheckoutSettings({tipEnabled:true,tipPresets:[10],allowCustomTip:true});
eq(tipMinorFor(tip,{tipPercent:10},10000),1000,'tip preset');
eq(tipMinorFor(tip,{tipCustomMinor:999999},10000),10000,'tip custom capped at subtotal');
eq(tipMinorFor(normalizeCheckoutSettings({}),{tipPercent:10},10000),0,'tip off');
const scoped={code:'PK10',type:'percent',value:10,minOrder:0,usageLimit:null,usedCount:0,active:true,expiresAt:null,scope:{countries:['PK']}};
const lines=[{productId:'a',price:1000,quantity:1}];
eq(evaluateDiscountV2(scoped,lines,{country:'PK'}).amount,100,'country code matches');
eq(evaluateDiscountV2(scoped,lines,{country:'AE'}).ok,false,'country code rejects');
eq(orderTotalsMismatch({subtotal:1000,discount:100,loyaltyDiscount:50,shipping:0,tax:0,total:850}),false,'loyalty in totals');
eq(orderTotalsMismatch({subtotal:1000,discount:100,loyaltyDiscount:50,shipping:0,tax:0,total:900}),true,'loyalty mismatch detected');
console.log('checkout-extras check:',n,'PASS');
`);
execSync(`node ${join(out, 'run.mjs')}`, { stdio: 'inherit' });
