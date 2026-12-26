import {getCustomerSession} from './customer-account';
import {activeMembership} from './product-types-server';

/**
 * Member-only product gate for storefront surfaces. The product page and
 * checkout already gate; every other surface that can reveal a
 * memberOnly product (cart revalidation, wishlist, recover, reviews,
 * discount preview, product-types, back-in-stock, metadata) must use
 * this same check: a signed-in customer session for THIS store whose
 * email holds an active membership. A typed email alone proves nothing.
 */
export async function sessionIsMember(storeId: string): Promise<boolean> {
  const sess: any = await getCustomerSession(storeId).catch(() => null);
  if (!sess?.email) return false;
  return !!(await activeMembership(storeId, sess.email).catch(() => null));
}

/** For surfaces keyed by an already-authenticated/owned email (account
 *  wishlist/reorder, signed recovery link): membership by that email. */
export async function emailIsMember(storeId: string, email: string): Promise<boolean> {
  if (!email) return false;
  return !!(await activeMembership(storeId, email).catch(() => null));
}
