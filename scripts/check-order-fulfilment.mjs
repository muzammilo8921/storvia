// Order fulfilment checks: COD state, edit totals/block, stock deltas.
// Run: node scripts/check-order-fulfilment.mjs
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out = mkdtempSync(join(tmpdir(), 'sv-fulfil-'));
execSync(`./node_modules/.bin/tsc lib/order-fulfilment.ts lib/order-detail.ts lib/orders-list.ts lib/sanitize.ts --outDir ${out} --module commonjs --target es2022 --skipLibCheck`, { stdio: 'inherit' });
writeFileSync(join(out, 'run.mjs'), `
import {codState,codOutcomeTag,codConfirmMessage,orderEditBlock,recomputeOrderTotals,stockDeltas} from '${out}/order-fulfilment.js';
let n=0; const eq=(a,b,m)=>{n++; if(JSON.stringify(a)!==JSON.stringify(b)) throw new Error(m+': '+JSON.stringify(a)+' != '+JSON.stringify(b))};
const ev=(body,at)=>({id:at,kind:'cod-confirm',body,actor:'s@x',at});
eq(codState([]),{attempts:0,lastOutcome:null,lastAt:null,confirmed:false},'cod empty');
const s=codState([ev('COD no-answer via phone','2026-01-01T10:00:00Z'),ev('COD confirmed via whatsapp — ok','2026-01-01T11:00:00Z')]);
eq([s.attempts,s.lastOutcome,s.confirmed],[2,'confirmed',true],'cod confirmed');
eq(codState([ev('COD refused via phone','2026-01-01T10:00:00Z')]).confirmed,false,'cod refused not confirmed');
eq([codOutcomeTag('confirmed'),codOutcomeTag('no-answer')],[null,'cod-no-answer'],'cod tags');
const msg=codConfirmMessage({storeName:'Shop',name:'Ali',number:'#1',total:1500,currency:'Rs',items:[{title:'Shirt',variant:'L',quantity:2}]});
if(!msg.includes('Shirt (L) × 2')||!msg.includes('Rs 1,500')) throw new Error('cod msg: '+msg); n++;
eq(orderEditBlock({status:'pending',paymentStatus:'pending'}),null,'edit ok');
if(!orderEditBlock({status:'shipped'})) throw new Error('edit shipped must block'); n++;
if(!orderEditBlock({status:'pending',discountCode:'X'})) throw new Error('edit code must block'); n++;
if(!orderEditBlock({status:'pending',paymentStatus:'paid'})) throw new Error('edit paid must block'); n++;
eq(recomputeOrderTotals({lines:[{price:1000,quantity:2}],discount:200,shipping:250,taxRate:10}),
  {subtotal:2000,discount:200,shipping:250,tax:180,total:2230},'totals exclusive tax');
eq(recomputeOrderTotals({lines:[{price:1100,quantity:1}],discount:0,shipping:0,taxRate:10,taxInclusive:true}),
  {subtotal:1100,discount:0,shipping:0,tax:100,total:1100},'totals inclusive tax');
eq(recomputeOrderTotals({lines:[{price:100,quantity:1}],discount:9999,shipping:50}).total,0,'discount capped');
eq(stockDeltas(
  [{productId:'a',variant:'L',title:'Shirt',quantity:2},{productId:'b',variant:'',title:'Cap',quantity:1}],
  [{productId:'a',variant:'L',title:'Shirt',quantity:3},{productId:'c',variant:'',title:'Bag',quantity:1}]),
  [{productId:'a',variant:'L',title:'Shirt',delta:1},
   {productId:'c',variant:'',title:'Bag',delta:1},
   {productId:'b',variant:'',title:'Cap',delta:-1}],'stock deltas');
console.log('order-fulfilment check:',n,'PASS');
`);
execSync(`node ${join(out, 'run.mjs')}`, { stdio: 'inherit' });
