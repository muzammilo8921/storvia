// Discount/gift engine checks: compiles lib/discounts.ts + lib/gift-cards.ts
// to a temp dir (no test runner in repo) and runs assertions.
// Run: node scripts/check-discounts.mjs
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out = mkdtempSync(join(tmpdir(), 'sv-discounts-'));
execSync(`./node_modules/.bin/tsc lib/discounts.ts lib/gift-cards.ts --outDir ${out} --module commonjs --target es2022 --skipLibCheck`, { stdio: 'inherit' });
writeFileSync(join(out, 'run.mjs'), `
import {evaluateDiscountV2,resolveDiscounts,discountFromForm} from '${out}/discounts.js';
import {evaluateGiftCards,ledgerMatchesBalance} from '${out}/gift-cards.js';
let n=0; const eq=(a,b,m)=>{n++; if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(m+': '+JSON.stringify(a)+' != '+JSON.stringify(b))};
const base={code:'X',type:'percent',value:10,minOrder:0,usageLimit:null,usedCount:0,active:true,expiresAt:null};
const lines=[{productId:'a',collectionId:'c1',price:1000,quantity:2},{productId:'b',price:500,quantity:1,compareAt:800}];
eq(evaluateDiscountV2(base,lines).amount,250,'order%');
eq(evaluateDiscountV2({...base,kind:'products',scope:{productIds:['a']}},lines).amount,200,'scoped');
eq(evaluateDiscountV2({...base,kind:'products',type:'fixed',value:50,scope:{perItem:true}},lines).amount,150,'perItem');
eq(evaluateDiscountV2({...base,kind:'bxgy',bxgy:{buyQty:2,getQty:1,getPercent:100}},[{productId:'a',price:1000,quantity:3}]).amount,1000,'bogo');
eq(evaluateDiscountV2({...base,kind:'bxgy',bxgy:{buyQty:2,getQty:1,buyProductIds:['a'],getProductIds:['b'],getPercent:100}},lines).amount,500,'bxgy diff');
eq(evaluateDiscountV2({...base,kind:'shipping',value:100},lines,{},{shippingFee:250}).shippingAmount,250,'freeship');
eq(evaluateDiscountV2({...base,id:'d1',perCustomerLimit:1},lines,{customerUses:{d1:1}}).reason,'per_customer_limit','perCust');
const auto={...base,id:'auto',code:null,title:'Auto10',method:'automatic',combine:{order:true}};
const code20={...base,id:'c20',code:'C20',value:20,combine:{order:true}};
eq(resolveDiscounts([auto,code20],lines,{},{shippingFee:250}).merchandiseDiscount,700,'combine');
eq(resolveDiscounts([{...auto,combine:{}},{...code20,combine:{}}],lines,{}).merchandiseDiscount,500,'no-combine best');
const ship={...base,id:'ship',code:null,title:'FreeShip',method:'automatic',kind:'shipping',value:100,combine:{order:true}};
let r=resolveDiscounts([ship,{...base,id:'c10',combine:{shipping:true}}],lines,{},{shippingFee:250});
eq([r.merchandiseDiscount,r.shippingDiscount],[250,250],'ship+order');
const g=evaluateGiftCards([{code:'G1',balance:300,initial:300,active:true,expiresAt:null},{code:'G2',balance:500,initial:500,active:true,expiresAt:null}],650);
eq([g.totalApplied,g.applied[1].remainingBalance],[650,150],'gift multi');
eq(ledgerMatchesBalance([{delta:500,balanceAfter:500,reason:'issue'},{delta:-200,balanceAfter:300,reason:'redeem'}],300),true,'ledger');
const f=discountFromForm({method:'automatic',title:'B2G1',kind:'bxgy',type:'percent',value:100,buyQty:2,getQty:1,getPercent:100,combineOrder:true});
eq([f.data.code,f.data.method,JSON.parse(f.data.bxgy).buyQty,JSON.parse(f.data.combine).order],[null,'automatic',2,true],'form');
console.log('discounts check:',n,'PASS');
`);
execSync(`node ${join(out, 'run.mjs')}`, { stdio: 'inherit' });
