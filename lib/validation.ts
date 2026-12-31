import {z, type ZodError, type ZodTypeAny} from 'zod';

/**
 * Shared form validation for Storvia — ONE source of truth used by both the
 * browser forms (components/form-validation.tsx) and the API routes
 * (lib/validation-server.ts), so client and server can never disagree.
 *
 * Rules mirror the existing server checks exactly (signup name 2-80, email
 * max 254 lower-cased, password 8+ and <=72 BYTES because bcrypt truncates
 * past 72 bytes, OTP 6 digits, checkout name/address/city minimums, ...).
 * Messages are user-facing and shown under the offending field.
 */

export const emailSchema = z.string().trim().toLowerCase()
  .min(1, 'Email is required.').max(254, 'Email is too long.')
  .email('Enter a valid email address.');

export const passwordSchema = z.string()
  .min(8, 'Password must be at least 8 characters.')
  .refine(v => new TextEncoder().encode(v).length <= 72,
    'Password is too long (max 72 bytes).');

export const otpSchema = z.string().trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code.');

export const slugSchema = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Use lowercase letters, numbers and hyphens only.')
  .min(3, 'At least 3 characters.').max(50, 'At most 50 characters.');

/** Pakistani / international phone: digits, +, spaces, dashes, 7-15 digits. */
export const phoneSchema = z.string().trim().max(40, 'Phone is too long.')
  .refine(v => {
    if (v === '') return true;
    if (!/^\+?[\d\s()-]+$/.test(v)) return false;
    const digits = v.replace(/\D/g, '').length;
    return digits >= 7 && digits <= 15;
  }, 'Enter a valid phone number.');

/**
 * Numeric form input. NOT z.coerce.number(): coercion turns '' / null / []
 * into 0 and true into 1, so a blank price or stock silently validated as
 * zero. Only a real number or a plain numeric string counts; blank and
 * anything else fail with the field's own message (not zod's raw
 * "Expected number, received nan").
 */
/** Plain numeric string -> number, else null. dec29-next60: overflow /
 *  underflow strings manufactured values past every corrupt guard —
 *  "999…9" (400 digits) is Infinity (gift balance spendable, discount
 *  usageLimit unlimited, maxDiscount cap dropped) and "0.000…1" is 0
 *  (shippingFee free, codMaxOrder unbounded, windowDays unlimited).
 *  A non-finite result, or a nonzero string that underflows to 0, is
 *  corrupt — never the unbounded/free side. Legit 0/"0.00" stays 0. */
function strictNumericString(v: string): number | null {
  const s = v.trim();
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  if (n === 0 && /[1-9]/.test(s)) return null;
  return n;
}
function numericInput<T extends ZodTypeAny>(inner: T) {
  return z.preprocess(v => {
    // null/undefined pass through: the inner schema decides whether the
    // field is optional/nullable/defaulted. Everything else wrong-typed
    // (true, [], {}, '') is NaN and fails — never manufactured 0/1.
    if (v === null || v === undefined) return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (typeof v === 'string') return strictNumericString(v) ?? NaN;
    return NaN;
  }, inner);
}
/** Strict numeric field for API write paths (next50): replaces
 *  z.coerce.number(), which turned null/''/[] into 0 (free product,
 *  free shipping, perpetual API key) and true into 1. Real numbers and
 *  plain numeric strings (dashboard forms) still count. */
export const strictNumber = numericInput;
/** Raw-value twin for non-zod routes: number | numeric string, else null. */
export function parseStrictNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return strictNumericString(v); // dec29-next60 overflow/underflow
  return null;
}
/** Strict date field: ISO/datetime-local string or Date only.
 *  z.coerce.date() turned true/0/[] into the epoch, so a scheduled
 *  product/page/preorder published instantly. ''/null = unset. */
export const strictDate = () => z.preprocess(v => {
  if (v === '' || v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'string' && v.trim()) return new Date(v.trim());
  return new Date(NaN);
}, z.date().nullable().optional());
/** Raw-value twin: Date | date string, else null (caller rejects). */
export function parseStrictDate(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'string' && v.trim()) {
    const d = new Date(v.trim());
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Present-but-not-a-plain-number (next51): the boolean/NaN guards in the
 *  stored-JSON normalizers passed arrays/objects/hex/exponent strings —
 *  Number([])=0, Number([5])=5, Number('0x10')=16, Number('  ')=0 — so a
 *  corrupt shippingFee:[] read as free shipping and codMaxOrder:[] as
 *  unbounded COD. Absent/blank (''/null/undefined) is NOT bad: legacy
 *  defaults/null still apply. A whitespace-only string IS bad (present
 *  value, manufactured 0). dec29-next59: a present NEGATIVE is bad too —
 *  every caller is a non-negative money/bound field (shipping/COD/market/
 *  tax-region/gift-wrap/min-order), writers reject negatives (moneySchema
 *  min 0), and clamp-to-0 readers landed sign-flipped values on the
 *  free/unbounded side (rate price:-250 free, codMaxOrder:-5 unbounded)
 *  instead of the corrupt side above. 0 stays legit (free rate, no bound). */
export function badNumericValue(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return false;
  const n = parseStrictNumber(v);
  return n === null || n < 0;
}
/** Off-string variants (next51): active:" FALSE "/"off"/"no" resurrected
 *  disabled shipping rates/markets/variants because readers matched only
 *  exact false/'false'/0/'0'. Trim/case-fold, plus off/no. Directional
 *  use only: where OFF is the safe side (active/enabled/paused flags).
 *  Restrictive discount-scope flags keep exact-false semantics — there,
 *  broadening "off" would lift a restriction (lib/discounts.ts). */
export function isOffValue(v: unknown): boolean {
  if (v === false || v === 0) return true;
  if (typeof v !== 'string') return false;
  const s = v.trim().toLowerCase();
  return s === 'false' || s === '0' || s === 'off' || s === 'no';
}
/** On-string variants: " TRUE "/"1" (trim/case). 'yes'/'on' deliberately
 *  NOT on — unknown present values keep each reader's corrupt side. */
export function isOnValue(v: unknown): boolean {
  if (v === true || v === 1) return true;
  if (typeof v !== 'string') return false;
  const s = v.trim().toLowerCase();
  return s === 'true' || s === '1';
}

export const moneySchema = numericInput(
  z.number({invalid_type_error: 'Enter a valid amount.'})
    .finite('Enter a valid amount.').min(0, 'Amount cannot be negative.')
    .max(100_000_000, 'Amount is too large.'),
);

/** Optional money: a blank field means "not set", never 0. */
export const optionalMoneySchema = z.preprocess(
  v => (v === '' || v === null || v === undefined ||
    (typeof v === 'string' && v.trim() === '')) ? undefined : v,
  moneySchema.optional(),
);

export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.')
    .max(80, 'Name is too long.'),
  email: emailSchema,
  password: passwordSchema,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.'),
});

export const otpRequestSchema = z.object({
  email: emailSchema,
  purpose: z.enum(['verify', 'login', 'reset']).optional(),
});

export const otpVerifySchema = z.object({email: emailSchema, code: otpSchema});

export const resetPasswordSchema = z.object({
  email: emailSchema, code: otpSchema, password: passwordSchema,
});

export const newsletterSchema = z.object({email: emailSchema});

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, 'Store name must be at least 2 characters.')
    .max(80, 'Store name is too long.'),
  slug: z.union([z.literal(''), slugSchema]).optional().default(''),
  category: z.string().trim().min(1).max(50).optional().default('General'),
});

export const productSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.')
    .max(200, 'Title is too long.'),
  description: z.string().max(5000).optional().default(''),
  price: moneySchema,
  compareAtPrice: optionalMoneySchema,
  stock: numericInput(
    z.number({invalid_type_error: 'Enter the stock quantity.'})
      .int('Stock must be a whole number.')
      .min(0, 'Stock cannot be negative.').max(1_000_000)),
  status: z.enum(['active', 'draft', 'archived']).optional().default('active'),
}).refine(d => d.compareAtPrice === undefined || d.compareAtPrice >= d.price,
  {message: 'Compare-at price must be at least the price.', path: ['compareAtPrice']});

export const discountSchema = z.object({
  code: z.string().trim().toUpperCase()
    .regex(/^[A-Z0-9_-]{3,50}$/, 'Code: 3-50 letters, numbers, - or _.'),
  type: z.enum(['percent', 'fixed']),
  value: numericInput(
    z.number({invalid_type_error: 'Enter a discount value.'})
      .finite('Enter a discount value.')
      .positive('Value must be more than 0.')),
  // Blank/absent min order means "no minimum" (0), as the form promises.
  minOrder: z.preprocess(
    v => (v === '' || v === null || v === undefined ||
      (typeof v === 'string' && v.trim() === '')) ? 0 : v,
    moneySchema),
}).refine(d => d.type !== 'percent' || d.value <= 100,
  {message: 'Percent discount cannot exceed 100%.', path: ['value']});

export const checkoutSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(120),
  email: emailSchema,
  phone: phoneSchema.optional().default(''),
  address: z.string().trim().min(5, 'Enter your full address.').max(500),
  city: z.string().trim().min(2, 'Enter your city.').max(120),
  country: z.string().trim().max(100).optional().default(''),
  note: z.string().max(500).optional().default(''),
  discountCode: z.string().max(50).optional().default(''),
  giftCardCode: z.string().max(50).optional().default(''),
  paymentMethod: z.enum(['cod', 'bank_transfer']).optional(),
  items: z.array(z.object({
    productId: z.string().min(1),
    variantId: z.string().optional(),
    quantity: z.number().int().min(1).max(99),
  })).min(1, 'Your cart is empty.').max(50),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** field name -> first error message for that field (for inline display). */
export type FieldErrors = Record<string, string>;

export function fieldErrors(error: ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export type ValidationResult<T> =
  | {success: true; data: T; errors: FieldErrors}
  | {success: false; data: undefined; errors: FieldErrors; firstError: string};

/** Validate unknown input (form state or request JSON) against a schema. */
export function validate<T extends ZodTypeAny>(
  schema: T, input: unknown,
): ValidationResult<z.infer<T>> {
  const p = schema.safeParse(input);
  if (p.success) return {success: true, data: p.data, errors: {}};
  const errors = fieldErrors(p.error);
  return {success: false, data: undefined, errors,
    firstError: Object.values(errors)[0] ?? 'Check the form and try again.'};
}

/** Validate a single field value (on blur / while typing after touch). */
export function validateField<T extends ZodTypeAny>(
  schema: T, field: string, value: unknown, allValues?: Record<string, unknown>,
): string {
  // Prefer the field's own sub-schema when the schema is a plain object.
  const shape = (schema as any)?.shape as Record<string, ZodTypeAny> | undefined;
  if (shape?.[field]) {
    const p = shape[field].safeParse(value);
    return p.success ? '' : (p.error.issues[0]?.message ?? 'Invalid value.');
  }
  const p = schema.safeParse({...allValues, [field]: value});
  if (p.success) return '';
  return fieldErrors(p.error)[field] ?? '';
}
