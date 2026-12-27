import {NextResponse} from 'next/server';
import type {ZodTypeAny, z} from 'zod';
import {validate, type FieldErrors} from './validation';
import {readJsonCapped} from './capped-body';

/**
 * Server side of form validation. Usage in any API route:
 *
 *   const p = await parseBody(req, signupSchema);
 *   if (!p.success) return p.response;   // 400 {error, fieldErrors}
 *   const {name, email, password} = p.data;
 *
 * The response keeps the existing `error` string every current client reads,
 * and adds `fieldErrors` so forms can show each message under its field.
 */
export type ParseBodyResult<T> =
  | {success: true; data: T}
  | {success: false; response: NextResponse; errors: FieldErrors};

export async function parseBody<T extends ZodTypeAny>(
  req: Request, schema: T,
): Promise<ParseBodyResult<z.infer<T>>> {
  const body = await readJsonCapped(req, 262144); // streamed cap: zod caps run too late otherwise
  const p = validate(schema, body);
  if (p.success) return {success: true, data: p.data};
  return {
    success: false,
    errors: p.errors,
    response: NextResponse.json(
      {error: p.firstError, fieldErrors: p.errors}, {status: 400}),
  };
}

/** Same 400 shape for validation that is not schema-based. */
export function fieldErrorResponse(field: string, message: string, status = 400) {
  return NextResponse.json(
    {error: message, fieldErrors: {[field]: message}}, {status});
}
