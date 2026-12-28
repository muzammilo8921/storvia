/** Platform FAQ content (agent 55). Single source of truth for the homepage
 * section and the /faq page. Q&A render once in the DOM; faqJsonLd
 * deliberately carries no Q&A copy (duplicate text layer). Answers describe only what
 * Storvia actually does today: real DB signup, one owned store per account,
 * seller-connected checkout payments, trial + paid plans bought in
 * Settings → Billing (everything included), Shopify section conversion (Liquid does
 * not run). keywords are search aliases only (refund/cancel/price/otp words
 * visitors type that the answer itself may not contain) — never rendered.
 * Edit here and every surface updates. */
export type FaqCategory = 'Start' | 'Billing' | 'Themes' | 'Orders' | 'Support';
export interface FaqItem { q: string; a: string; category: FaqCategory; keywords?: string }
export const FAQ_CATEGORIES: FaqCategory[] = ['Start', 'Billing', 'Themes', 'Orders', 'Support'];
/** Visitor-facing category name ('Start' alone read as a button). */
export const faqCategoryLabel = (c: string) => c === 'Start' ? 'Basics' : c;
const FAQ_ITEMS: FaqItem[] = [
  { category: 'Start', q: 'How do I create my store on Storvia?', keywords: 'signup sign up register start begin open account verification code not received missing spam dukkan dukaan shop banana kholna saman tasveer photo product mobile kapray kapre bechna bech stock dalna dalo دکان',
    a: 'Sign up with your email, verify the code we send, then name your store and pick its link. You land in your dashboard, ready to add products.' },
  { category: 'Start', q: 'Do I need coding skills to run a store?', keywords: 'developer code technical coding seekhna',
    a: 'No. Everything is managed from the dashboard with a live preview. Developer docs are available too.' },
  { category: 'Start', q: 'Can I run more than one store from one account?', keywords: 'second multiple two another dusri doosri',
    a: 'No. Each account can own one store. You can still be invited as staff to help manage another store without owning it.' },
  { category: 'Billing', q: 'Is Storvia free?', keywords: 'price pricing cost charge trial muft qeemat paisa daam kitne kitna mahina kitnay paisay sasta sasti mehnga قیمت مفت',
    a: 'Free for 1 month, everything included. Then Growth is Rs 1,499/month or Pro is Rs 3,499/month — same features on both, Growth costs less. No card needed to start; no free-forever plan.' },
  { category: 'Billing', q: 'What happens after the free month?', keywords: 'cancel cancellation refund pause grace expire trial end price pricing muft khatam band paisa wapas ختم',
    a: 'Pick Growth (Rs 1,499/month) or Pro (Rs 3,499/month) in Settings → Billing. Both include everything, with identical features and limits — Growth simply costs less. If you do not pay, there is a 7-day grace period, and your data is kept for 90 days after your store is paused.' },
  { category: 'Billing', q: 'If I delete my account and sign up again, does my free month restart?', keywords: 'trial restart delete recreate again dobara muft',
    a: 'No. One free month per email. If you delete and recreate, the trial resumes from its original start date — the days in between still count, so the end date does not move.' },
  { category: 'Support', q: 'My account is suspended. What do I do?', keywords: 'blocked ban suspended locked restore band khata',
    a: 'Open a ticket on the Support page (no login needed) using your account email, and we will review it. A suspended account cannot sign up again with the same email.' },
  { category: 'Billing', q: 'How do I pay for my Storvia plan?', keywords: 'payment card bank transfer billing price pricing refund cancel paisa paise wapas wapis qeemat adaigi',
    a: 'In Settings → Billing. Plan payment from Pakistan is not confirmed yet; if no payment button shows there, plan purchase is not open yet. Your first month is free, no card needed to start.' },
  { category: 'Themes', q: 'Can I change how my store looks?', keywords: 'design colour color template theme customize rang badalna shakl',
    a: 'Yes. Pick a theme, change colours and fonts, and arrange sections with a live preview before you save.' },
  { category: 'Themes', q: 'Can I add an FAQ section to my own store?', keywords: 'questions accordion section sawal jawab',
    a: 'Yes. In the theme editor, add an FAQ section and write one "Question — answer" per line. It appears on your storefront as an expandable accordion in your theme styling.' },
  { category: 'Themes', q: 'Can I import a Shopify theme or sections?', keywords: 'shopify liquid zip import migrate lana',
    a: 'You can import Shopify sections and they are converted into Storvia sections you can then edit. Shopify Liquid code itself does not run on Storvia, so imported sections use Storvia rendering and settings.' },
  { category: 'Themes', q: 'Can I use my own domain?', keywords: 'dns website address url link apna naam',
    a: 'Yes, on every plan. Use a custom domain you own — Storvia does not sell domains. Add it in Settings → Domains and follow the DNS records shown there. Your store link works without one.' },
  { category: 'Orders', q: 'How do my customers pay me?', keywords: 'cod cash delivery checkout payment safepay payfast stripe bank paisa ghar gahak charges easypaisa jazzcash ادائیگی',
    a: 'Cash on delivery, bank transfer, or your own connected provider — Safepay or PayFast in Pakistan, Stripe where supported (not for Pakistan-registered businesses). Connect it in Settings → Payments.' },
  { category: 'Orders', q: 'Can I offer discounts and gift cards?', keywords: 'coupon promo offer sale code voucher bachat tohfa saste',
    a: 'Yes, on every plan — percentage or fixed codes, plus gift cards redeemable at checkout.' },
  { category: 'Orders', q: 'Can my team help manage the store?', keywords: 'staff employee invite team member',
    a: 'Yes. Invite staff by email; they sign in with their own account, no password sharing.' },
  { category: 'Orders', q: 'How do I email my customers?', keywords: 'newsletter campaign subscribers sender gmail bhejna khabar',
    a: 'Visitors can subscribe to your store newsletter from your storefront, and you can send email campaigns to subscribers from the dashboard. Connect your own store email in the dashboard to send from your address as the sender; otherwise email is sent through Storvia.' },
  { category: 'Support', q: 'How is my account secured?', keywords: 'otp login code not received missing spam password security whatsapp mehfooz nahi aya aaya',
    a: 'You can log in with your password or an email code. Never share your password or code with anyone — Storvia will never ask for them by email, WhatsApp, call or support ticket. Before signing in, check the address bar spelling: lookalike sites copy our name and logo to steal codes.' },
  { category: 'Support', q: 'I forgot my password. What do I do?', keywords: 'reset otp code not received missing spam junk login recover bhool gaya nahi aya aaya',
    a: 'Use "Forgot password" on the login page. A reset code is emailed to your account address; enter it to set a new password.' },
  { category: 'Support', q: 'How do I get help?', keywords: 'contact ticket support email response madad rabta shikayat complaint',
    a: 'Open Support and send a ticket — no login needed, and tickets can be sent anytime. Replies come to your email; we do not have set support hours or a fixed response time yet. For account changes (email, password, billing, suspension) we can only act after you log in or reply from your account email, so a ticket alone cannot change your account.' },
];
// Duplicate guard (jan audit): a question repeated in the list above must
// never render twice on /faq, the homepage, or in JSON-LD — first wins.
export const FAQS: FaqItem[] = FAQ_ITEMS.filter((f, i) =>
  FAQ_ITEMS.findIndex(x => x.q.trim().toLowerCase() === f.q.trim().toLowerCase()) === i);
export const faqJsonLd = () => ({
  '@context': 'https://schema.org', '@type': 'WebPage', name: 'Storvia FAQ',
});
