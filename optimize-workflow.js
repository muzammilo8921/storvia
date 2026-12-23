export const meta = { name: "storvia-optimize-all", description: "30 agents optimize all pages mobile UX", phases: ["audit","fix"] };
const AREAS = ["homepage hero mobile","homepage menu","homepage footer","homepage sections spacing","login mobile","signup mobile","owner panel mobile","seller dashboard mobile","theme editor mobile","storefront mobile","product page mobile","cart checkout mobile","docs blog faq mobile","buttons touch targets","text overflow headings","images loading sizes","empty space padding","sticky bars overlap","animations smoothness","performance bundle","accessibility contrast","forms inputs mobile","tables mobile scroll","modals drawers mobile","sidebar mobile","loading states","error states","seo meta","404 page","final qa screenshots"];
phase("audit");
const r = await parallel(AREAS.map((p,i)=>()=>agent(
`Agent ${i+1} of 30 optimizing Storvia workspace/storvia (live storvia-tawny.vercel.app). User: remove bottom pill menu, fix footer, "aasa ki sari cheezan optimize kro" optimize everything like that. Area: "${p}". Inspect relevant code, find real mobile/UX problems (overlap, empty space, overflow, tiny touch targets, transparent overlays), write exact fixes to workspace/storvia/optimize/${String(i+1).padStart(2,"0")}.md. Return one line.`,
{key:`opt-${i+1}`,label:p,phase:"audit",timeoutMs:1200000})),{concurrency:15});
log(`audit ${r.filter(Boolean).length}/30`);
phase("fix");
const built = await agent(
`Integration agent: apply optimize/*.md fixes in workspace/storvia. Must include: bottom pill nav removed, sticky mobile CTA removed, footer compact clean, mobile menu opaque. Fix overlaps/empty space/overflow/touch targets across homepage, auth, owner, seller, storefront, checkout, docs. Keep light white glass + lime buttons, no feature removal. Build pass (DATABASE_URL empty ok, local prisma engine env if needed). Screenshot mobile 390px homepage top+footer, login, storefront to workspace/storvia-shots/opt-*.png via local prod server. List changed files exactly for GitHub push. Report fixes + gaps.`,
{key:"opt-fix",label:"apply optimizations",phase:"fix",timeoutMs:3600000});
return {message:"optimize done", built:String(built).slice(0,2500)};
