// Adaa16A seller-language checks: node --experimental-strip-types scripts/check-seller-human.mjs
import assert from 'node:assert';
import {storeLiveView,orderNextAction,orderStatusMeaning,paymentMeaning,verificationMeaning}
  from '../lib/seller-human.ts';

const base={slug:'demo',status:'active',storeOpen:true,planStatus:'trialing',
  planLive:true,planLevel:'full',daysLeft:12};
let v=storeLiveView(base);
assert.equal(v.live,true);assert.match(v.reason,/Free month: 12 days left/);assert.equal(v.fixLabel,null);

v=storeLiveView({...base,storeOpen:false});
assert.equal(v.live,false);assert.match(v.reason,/You closed the store/);
assert.equal(v.fixHref,'/dashboard/demo/settings#settings-store-availability');

v=storeLiveView({...base,status:'suspended'});
assert.equal(v.live,false);assert.equal(v.fixLabel,'Contact support');

v=storeLiveView({...base,planLive:false,planLevel:'paused',daysLeft:0});
assert.equal(v.live,false);assert.match(v.reason,/data is safe/);assert.equal(v.fixLabel,'Choose a plan');

v=storeLiveView({...base,planLevel:'grace',graceDaysLeft:3,daysLeft:0});
assert.equal(v.live,true);assert.match(v.reason,/within 3 days/);

assert.deepEqual(orderNextAction('pending'),{label:'Confirm order',action:'confirmed'});
assert.deepEqual(orderNextAction('confirmed'),{label:'Book courier',action:'courier'});
assert.deepEqual(orderNextAction('confirmed',{hasCourier:true}),{label:'Mark shipped',action:'shipped'});
assert.deepEqual(orderNextAction('confirmed',{shippingMethod:'pickup'}),
  {label:'Mark ready for pickup',action:'ready_for_pickup'});
assert.deepEqual(orderNextAction('shipped'),{label:'Mark delivered',action:'delivered'});
assert.equal(orderNextAction('delivered').label,null);

assert.match(orderStatusMeaning('pending'),/Confirm it/);
assert.match(paymentMeaning('cod','pending'),/collect the cash/);
assert.match(paymentMeaning('bank_transfer','pending'),/check the money/);
assert.equal(paymentMeaning('safepay','paid'),'Paid.');
assert.match(verificationMeaning({method:'cod',status:'pending',codConfirmed:false}),/Call or WhatsApp/);
assert.equal(verificationMeaning({method:'cod',status:'pending',codConfirmed:true}),null);
assert.match(verificationMeaning({method:'bank_transfer',status:'confirmed',paymentStatus:'pending'}),/Match the transfer/);
assert.equal(verificationMeaning({method:'safepay',status:'confirmed',paymentStatus:'paid'}),null);

// No technical words in seller lines.
const lines=[v.reason,orderStatusMeaning('confirmed'),paymentMeaning('cod','pending')].join(' ');
assert.doesNotMatch(lines,/slug|webhook|PATCH/i);
console.log('seller-human checks passed');
