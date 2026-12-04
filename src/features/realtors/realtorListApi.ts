// "Remove from my list": the website takes the Realtor off the signed-in loan officer's own
// Realtors list. The shared Realtor record stays in the directory and on leads. The app never
// deletes realtors or realtor_assignments rows itself for this.
export const REMOVE_REALTOR_PATH = '/api/delete-realtor';

export type RemoveRealtorErrorKind = 'signin' | 'not_on_list' | 'forbidden' | 'retryable' | 'rejected';

export type RemoveRealtorResult =
  | { ok: true; message: string }
  | { ok: false; kind: RemoveRealtorErrorKind; message: string; status: number | null; retryable: boolean };

export type RemoveRealtorFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const FALLBACK = {
  signin: 'Sign in again to change your Realtors list.',
  not_on_list: 'This Realtor is not on your list.',
  forbidden: 'Only loan officers have a Realtors list.',
  retryable: 'Could not remove this Realtor. Try again.',
  rejected: 'Could not remove this Realtor. Try again.',
  offline: 'Could not reach the server. Check your connection and try again.',
} as const;

const serverText = (body: unknown) =>
  body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
    ? (body as { error: string }).error.trim()
    : '';

function failure(kind: RemoveRealtorErrorKind, message: string, status: number | null): RemoveRealtorResult {
  return { ok: false, kind, message, status, retryable: kind === 'retryable' };
}

/** `fetcher` must add the signed-in user's Bearer token (the app's authenticatedFetch does). */
export async function removeRealtorFromMyList(
  realtorId: string,
  fetcher: RemoveRealtorFetch,
  baseUrl: string
): Promise<RemoveRealtorResult> {
  let response: Awaited<ReturnType<RemoveRealtorFetch>>;
  try {
    response = await fetcher(`${baseUrl.replace(/\/$/, '')}${REMOVE_REALTOR_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Only these two fields: the server takes the officer from the sign-in token.
      body: JSON.stringify({ realtorId, scope: 'my-list' }),
    });
  } catch (error) {
    // The app's fetch helper throws this when the session can't be refreshed.
    if (error instanceof Error && /sign in again/i.test(error.message)) return failure('signin', error.message, 401);
    return failure('retryable', FALLBACK.offline, null);
  }
  const body = await response.json().catch(() => null);
  const text = serverText(body);
  if (response.ok) {
    const message = body && typeof body === 'object' ? (body as { message?: unknown }).message : null;
    return { ok: true, message: typeof message === 'string' && message.trim() ? message.trim() : 'Removed from your list' };
  }
  const status = response.status;
  if (status === 401) return failure('signin', text || FALLBACK.signin, status);
  if (status === 403) return failure('forbidden', text || FALLBACK.forbidden, status);
  if (status === 404) return failure('not_on_list', text || FALLBACK.not_on_list, status);
  if (status >= 500) return failure('retryable', text || FALLBACK.retryable, status);
  return failure('rejected', text || FALLBACK.rejected, status);
}
