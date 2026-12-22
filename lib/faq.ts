/** Platform FAQ content (agent 55). Single source of truth for the homepage
 * section, the /faq page and its FAQPage JSON-LD. Answers describe only what
 * Storvia actually does today: real DB signup, COD checkout, owner-assigned
 * plans (no online plan purchase), Shopify section conversion (Liquid does
 * not run). Edit here and every surface updates. */
export type FaqCategory = 'Getting started' | 'Plans & billing' | 'Store & themes' | 'Orders & customers' | 'Account & support';
export interface FaqItem { q: string; a: string; category: FaqCategory }
export const FAQ_CATEGORIES: FaqCategory[] = ['Getting started', 'Plans & billing', 'Store & themes', 'Orders & customers', 'Account & support'];
export const FAQS: FaqItem[] = [
  { category: 'Getting started', q: 'How do I create my store on Storvia?',
    a: 'Sign up with your email, verify the one-time code sent to your inbox, then name your store and pick its address (slug). Your account and store are saved in the Storvia database, and you land in your dashboard where you can add products, choose a theme and start selling.' },
  { category: 'Getting started', q: 'Do I need coding skills to run a store?',
    a: 'No. Products, collections, discounts, themes and page sections are all managed from the dashboard with forms and a live theme preview. Developers who want more control can use the developer docs to build custom sections and sync products.' },
  { category: 'Getting started', q: 'Can I run more than one store from one account?',
    a: 'Yes. One account can own multiple stores, each with its own products, theme, orders and settings. Switch between them from your stores list in the dashboard.' },
  { category: 'Plans & billing', q: 'Is there a free plan?',
    a: 'Yes. You can start free with 1 store, up to 50 products, COD checkout and a basic theme. Paid plans (Growth and Pro) add unlimited products, discounts and gift cards, newsletter campaigns, staff accounts, advanced analytics and custom domains. Current prices are shown in the pricing section on the homepage.' },
  { category: 'Plans & billing', q: 'How do I upgrade my plan?',
    a: 'Plans are assigned by the Storvia owner. Open a support ticket from your account telling us which store and which plan you want, and once payment is arranged outside the platform your store is upgraded manually — no card details are entered on Storvia.' },
  { category: 'Plans & billing', q: 'What happens if I reach my product limit?',
    a: 'On the free plan you can list up to 50 products. When you reach the limit, existing products keep selling; you just cannot add new ones until you remove some or upgrade to a plan with unlimited products.' },
  { category: 'Store & themes', q: 'Can I change how my store looks?',
    a: 'Yes. Pick a theme preset, change colors and fonts, and arrange homepage sections — hero, featured products, collections, testimonials, FAQ, countdown, newsletter and more — with a live preview before you save. Each preset has its own distinct look.' },
  { category: 'Store & themes', q: 'Can I add an FAQ section to my own store?',
    a: 'Yes. In the theme editor, add an FAQ section and write one "Question — answer" per line. It appears on your storefront as an expandable accordion in your theme styling.' },
  { category: 'Store & themes', q: 'Can I import a Shopify theme or sections?',
    a: 'You can import Shopify sections and they are converted into Storvia sections you can then edit. Shopify Liquid code itself does not run on Storvia, so imported sections use Storvia rendering and settings.' },
  { category: 'Store & themes', q: 'Can I use my own domain?',
    a: 'Custom domains are available on the Pro plan once your store is live. Add the domain in your store settings and follow the DNS instructions shown there.' },
  { category: 'Orders & customers', q: 'How do customers pay?',
    a: 'Checkout is cash on delivery (COD): customers place the order on your storefront, you see it instantly in your dashboard, confirm it, and collect payment when the order is delivered. Order tracking is built in for your customers.' },
  { category: 'Orders & customers', q: 'Can I offer discounts and gift cards?',
    a: 'Yes, on Growth and Pro. Create discount codes with percentage or fixed amounts, expiry dates and usage limits, and sell or issue gift cards customers can redeem at checkout.' },
  { category: 'Orders & customers', q: 'Can my team help manage the store?',
    a: 'Yes. Invite staff by email from your store settings; they sign in with their own account and get access to your store dashboard without sharing your password.' },
  { category: 'Orders & customers', q: 'How do I email my customers?',
    a: 'Visitors can subscribe to your store newsletter from your storefront, and you can send email campaigns to subscribers from the dashboard on plans that include newsletter campaigns.' },
  { category: 'Account & support', q: 'How is my account secured?',
    a: 'Passwords are stored hashed, sign-in uses secure sessions, and email one-time codes are used for verification and password reset. Never share your password or one-time code with anyone — Storvia will never ask for them.' },
  { category: 'Account & support', q: 'I forgot my password. What do I do?',
    a: 'Use "Forgot password" on the login page. A reset code is emailed to your account address; enter it to set a new password.' },
  { category: 'Account & support', q: 'How do I get help?',
    a: 'Sign in and open Support to create a ticket — pick your store so we can help faster. The Storvia owner replies inside the same ticket thread, and you can follow the conversation there.' },
];
export const faqJsonLd = () => ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: FAQS.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});
