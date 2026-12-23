export const meta = { name: "storvia-improve100", description: "100 agents continuous improvement until user stops", phases: ["round1","round2","round3","round4","round5"] };
const AREAS = ["homepage hero","homepage features","homepage pricing","homepage footer","glass main menu","login white","signup white","owner sidebar","owner dashboard","owner analytics","owner stores","owner users","owner plans","owner revenue","owner orders","owner products","owner apps","owner themes","owner announcements","owner settings","seller sidebar","seller dashboard","products page","orders page","customers page","discounts","collections","themes editor","sections builder","apps marketplace","pixel connect","analytics seller","storefront home","shop page","product page","cart drawer","checkout","order tracking","search","wishlist","account page","blog","docs","faq","support","animations smoothness","hover effects","scroll effects","live animations","mobile responsive","tablet responsive","generated images","icons quality","typography","spacing","buttons pill","cards glass light","tables light","forms validation","empty states","toast notifications","modal drawer","loading states","error states","performance","seo","accessibility","security","database integrity","signup flow","login flow","otp flow","create store flow","order place flow","plan assign flow","newsletter","gift cards","menus editor","header footer editor","shipping settings","tax settings","email templates","policies pages","csv export","funnel analytics","cohort analytics","counters animation","charts animation","marquee","testimonials honesty","comparison table","how it works","categories","featured stores","trust badges","final cta","sticky mobile cta","back to top","cursor glow","tilt cards","qa all pages"];
async function round(n){
  phase("round"+n);
  const r = await parallel(AREAS.map((a,i)=>()=>agent(
`Improvement agent ${i+1} of 100, round ${n}: continuously improve Storvia platform workspace/storvia until user stops in morning. Area: "${a}". Inspect, make a real improvement (visual light white glass, smoothness, hover/scroll/live animation, functionality, bug fix) in isolated files where safe; if shared file risky, write exact patch to workspace/storvia/improve100/r${n}-${String(i+1).padStart(3,"0")}.md. Do not break build, do not change owner email owner@example.com, keep both panels + login white light. Return one line what improved.`,
{key:`imp-r${n}-${i+1}`,label:`r${n} ${a}`,phase:"round"+n,timeoutMs:1500000})),{concurrency:20});
  log(`round ${n}: ${r.filter(Boolean).length}/100`);
  const integ = await agent(
`Round ${n} integration agent: integrate improve100/r${n}-*.md patches into workspace/storvia, run npm run build, fix errors, re-zip workspace/storvia-complete.zip (no node_modules/.next/.env/dev.db). Report build result + main improvements.`,
{key:`imp-r${n}-integrate`,label:`round ${n} integrate`,phase:"round"+n,timeoutMs:3600000});
  return String(integ).slice(0,1500);
}
const results=[];
for (let n=1;n<=5;n++){ results.push(await round(n)); }
return {message:"improvement rounds done (5x100), awaiting user stop/check", results};
