export const meta = { name: "storvia-login-white", description: "30 agents white look login/signup", phases: ["parts","integrate"] };
const PARTS = ["login background white warm blur","login card white frosted glass","signup card white glass","gold pill switch on white","email field light","password field light","remember forgot light","gold signin button white bg","google apple buttons light","otp boxes light","forgot password page light","reset password light","verify page light","headings dark text","labels dark text","links lime gold","hover effects light","focus rings","shadows soft light","orbs light pastel","mobile login white","tablet login","animations smooth","error states light","success states","logo on white","footer text light","accessibility contrast","qa login signup","copy polish"];
phase("parts");
const r = await parallel(PARTS.map((p,i)=>()=>agent(
`Agent ${i+1} of 30: Storvia login/signup pages must get WHITE light look like panels/homepage (user: login page ko bhi white e look do). App workspace/storvia, auth pages app/login, app/signup, app/forgot-password, app/auth-glass.css. Light warm blurred background, white frosted glass card, dark text, lime+gold accents, pill switch/buttons, smooth animations.
Your part: "${p}". Write exact CSS/spec to workspace/storvia/login-white/${String(i+1).padStart(2,"0")}.md. Do not edit shared files. Return one line.`,
{key:`lw-${i+1}`,label:p,phase:"parts",timeoutMs:900000})),{concurrency:15});
log(`parts ${r.filter(Boolean).length}/30`);
phase("integrate");
const built = await agent(
`Integration agent: Apply white light look to Storvia auth pages (login, signup, forgot, reset, verify/otp) in workspace/storvia using login-white/*.md. Edit app/auth-glass.css and auth page markup only as needed. White/warm blurred background, white frosted glass card, dark text, gold pill switch + gold CTA, lime accents, Google/Apple light buttons, smooth animations, responsive. Keep all auth logic/handlers/ids working. Run npm run build, fix errors, re-zip to workspace/storvia-complete.zip (no node_modules/.next/.env/dev.db). Report build + zip.`,
{key:"lw-integrate",label:"white login integrate",phase:"integrate",timeoutMs:3600000});
return {message:"login white done", built:String(built).slice(0,2000)};
