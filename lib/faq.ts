/** Platform FAQ content (agent 55). Single source of truth for the homepage
 * section, the /faq page and its FAQPage JSON-LD. Answers describe only what
 * Storvia actually does today: real DB signup, one owned store per account,
 * seller-connected checkout payments, trial + paid plans bought in
 * Settings → Billing (everything included), Shopify section conversion (Liquid does
 * not run). Edit here and every surface updates. */
export type FaqCategory = 'Getting started' | 'Plans & billing' | 'Store & themes' | 'Orders & customers' | 'Account & support';
export interface FaqItem { q: string; a: string; category: FaqCategory }
export const FAQ_CATEGORIES: FaqCategory[] = ['Getting started', 'Plans & billing', 'Store & themes', 'Orders & customers', 'Account & support'];
const FAQ_ITEMS: FaqItem[] = [
  { category: 'Getting started', q: 'How do I create my store on Storvia?',
    a: 'Sign up with your email, verify the one-time code sent to your inbox, then name your store and pick its address (slug). Your account and store are saved in the Storvia database, and you land in your dashboard where you can add products, choose a theme and start selling.' },
  { category: 'Getting started', q: 'Do I need coding skills to run a store?',
    a: 'No. Products, collections, discounts, themes and page sections are all managed from the dashboard with forms and a live theme preview. Developers who want more control can use the developer docs to build custom sections and sync products.' },
  { category: 'Getting started', q: 'Can I run more than one store from one account?',
    a: 'No. Each account can own one store. You can still be invited as staff to help manage another store without owning it.' },
  { category: 'Plans & billing', q: 'Is Storvia free?',
    a: 'Free for 1 month, everything included. Then Growth is Rs 1,499/month or Pro is Rs 3,499/month, bought in Settings → Billing. No card needed to start, and there is no free-forever plan.' },
  { category: 'Plans & billing', q: 'What happens after the free month?',
    a: 'Choose Growth (Rs 1,499/month) or Pro (Rs 3,499/month) in Settings → Billing to keep selling — everything stays included on both — the plans are identical in features and limits; Growth is the cheaper one. 7-day grace. Your data stays safe for 90 days.' },
  { category: 'Plans & billing', q: 'If I delete my account and sign up again, does my free month restart?',
    a: 'No. One free month per email. If you delete and recreate, the trial resumes from its original start date — the days in between still count, so the end date does not move.' },
  { category: 'Account & support', q: 'My account is suspended. What do I do?',
    a: 'See the suspended-account contact on the Support page to restore access. A suspended account cannot sign up again with the same email.' },
  { category: 'Plans & billing', q: 'How do I pay for my Storvia plan?',
    a: 'By card through Stripe in Settings → Billing — that is the only way to buy a plan; bank transfer is not accepted for plans. If the card button is not shown yet, plan purchase is not open yet.' },
  { category: 'Store & themes', q: 'Can I change how my store looks?',
    a: 'Yes. Pick a theme preset, change colors and fonts, and arrange homepage sections — hero, featured products, collections, testimonials, FAQ, countdown, newsletter and more — with a live preview before you save. Each preset has its own distinct look.' },
  { category: 'Store & themes', q: 'Can I add an FAQ section to my own store?',
    a: 'Yes. In the theme editor, add an FAQ section and write one "Question — answer" per line. It appears on your storefront as an expandable accordion in your theme styling.' },
  { category: 'Store & themes', q: 'Can I import a Shopify theme or sections?',
    a: 'You can import Shopify sections and they are converted into Storvia sections you can then edit. Shopify Liquid code itself does not run on Storvia, so imported sections use Storvia rendering and settings.' },
  { category: 'Store & themes', q: 'Can I use my own domain?',
    a: 'Yes, on every plan. Add the domain in your store settings and follow the DNS instructions shown there.' },
  { category: 'Orders & customers', q: 'How do my customers pay me?',
    a: 'You choose the methods offered in each market: cash on delivery (COD) and/or bank transfer, plus online payment through your own connected provider — Safepay or PayFast for Pakistan sellers, or Stripe where your business country is supported (Stripe is not available to Pakistan-registered businesses). Connect your provider in Settings → Payments; online payments go through your provider account. Order tracking is built in for your customers.' },
  { category: 'Orders & customers', q: 'Can I offer discounts and gift cards?',
    a: 'Yes, on every plan. Create discount codes with percentage or fixed amounts, expiry dates and usage limits, and sell or issue gift cards customers can redeem at checkout.' },
  { category: 'Orders & customers', q: 'Can my team help manage the store?',
    a: 'Yes. Invite staff by email from your store settings; they sign in with their own account and get access to your store dashboard without sharing your password.' },
  { category: 'Orders & customers', q: 'How do I email my customers?',
    a: 'Visitors can subscribe to your store newsletter from your storefront, and you can send email campaigns to subscribers from the dashboard.' },
  { category: 'Account & support', q: 'How is my account secured?',
    a: 'Safe login with email code. Never share your password or code with anyone — Storvia will never ask for them.' },
  { category: 'Account & support', q: 'I forgot my password. What do I do?',
    a: 'Use "Forgot password" on the login page. A reset code is emailed to your account address; enter it to set a new password.' },
  { category: 'Account & support', q: 'How do I get help?',
    a: 'Open Support and send a ticket — no login needed. If you already sell on Storvia, sign in first so we can see your store and help faster. Replies come to your email and stay in the ticket thread.' },
];
// Duplicate guard (jan audit): a question repeated in the list above must
// never render twice on /faq, the homepage, or in JSON-LD — first wins.
export const FAQS: FaqItem[] = FAQ_ITEMS.filter((f, i) =>
  FAQ_ITEMS.findIndex(x => x.q.trim().toLowerCase() === f.q.trim().toLowerCase()) === i);
export const faqJsonLd = () => ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: FAQS.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});
