// Account-deletion erasure identity (dec30-next103).
//
// Delete-account erased rows keyed to the EXACT session-email spelling,
// while the rest of the platform treats alias spellings as the same
// mailbox (a.b@gmail.com / ab+tag@gmail.com / ab@googlemail.com /
// ab@gmail.com. all deliver to ab@gmail.com, and OTP registration with
// any spelling lands in that mailbox). Rows stored under an alias
// spelling therefore survived deletion: an ACTIVE membership row
// resurrected member pricing on re-registering with the alias spelling,
// a subscription kept its manage-token hash and cron kept creating
// renewal orders for a deleted account, and download grants,
// subscriber/stock-alert/abandoned rows, queued mail and order /
// return / review PII under the alias spelling were retained.
//
// Erasure must use the same canonical mailbox identity as the abuse
// legs: candidate-fetch every stored spelling that could canonicalise
// to the deleted mailbox, decide by exact canonical compare, erase by
// id. Merging alias spellings here only ever erases the deleter's own
// mailbox rows — dots stay significant outside Gmail, so a distinct
// mailbox (a.b@outlook.com vs ab@outlook.com) is never touched.
import { emailCandidateWhere, sameEmailIdentity } from './email-identity';
import { collectCandidates } from './candidate-scan';

/** emailCandidateWhere clauses remapped onto another email-shaped field
 *  (customerEmail, authorEmail, recipientEmail, toEmail…). Never an
 *  empty array: an empty Prisma OR is a matches-all risk. */
export function candidateWhereFor(field: string, email: string): any[] {
  return emailCandidateWhere(email).map((clause: any) => ({ [field]: clause.email }));
}

/** Ids of every row whose `field` is an alias spelling of `email`.
 *  truncated=true means the candidate bound was hit: the caller MUST
 *  fail closed (refuse the deletion) rather than claim an erasure it
 *  did not perform. */
export async function erasureIds(
  fetchPage: (skip: number, take: number) => Promise<any[]>,
  email: string,
  field: string,
): Promise<{ ids: string[]; truncated: boolean }> {
  const scan = await collectCandidates(fetchPage,
    (row: any) => sameEmailIdentity(row?.[field], email));
  return { ids: scan.rows.map((r: any) => r.id).filter(Boolean), truncated: scan.truncated };
}
