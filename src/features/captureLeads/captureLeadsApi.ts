// Client for the website's Capture Leads API (/api/crm/lead-capture). The website owns all
// the rules; this only sends requests and turns failures into messages a person can act on.
import type { CaptureDetail, CaptureLeadSource, CaptureOverview } from './captureLeadsTypes';

export const CAPTURE_LEADS_PATH = '/api/crm/lead-capture';

export type CaptureErrorKind = 'signin' | 'not_officer' | 'retryable' | 'rejected';

export class CaptureLeadsError extends Error {
  constructor(message: string, readonly kind: CaptureErrorKind, readonly status: number | null) {
    super(message);
    this.name = 'CaptureLeadsError';
  }
  get retryable() {
    return this.kind === 'retryable';
  }
}

const FALLBACK = {
  signin: 'Sign in again to use Capture Leads.',
  not_officer: 'Capture Leads is only for loan officers.',
  retryable: 'Capture Leads is temporarily unavailable. Try again.',
  rejected: 'Something went wrong. Try again.',
  offline: 'Could not reach the server. Check your connection and try again.',
} as const;

/** The server's own words when it sent any, else a plain fallback for the status. */
export function captureErrorFrom(status: number, body: unknown): CaptureLeadsError {
  const text = body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
    ? (body as { error: string }).error.trim()
    : '';
  if (status === 401) return new CaptureLeadsError(text || FALLBACK.signin, 'signin', status);
  if (status === 403) return new CaptureLeadsError(text || FALLBACK.not_officer, 'not_officer', status);
  if (status >= 500) return new CaptureLeadsError(text || FALLBACK.retryable, 'retryable', status);
  return new CaptureLeadsError(text || FALLBACK.rejected, 'rejected', status);
}

export type CaptureFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export type CaptureLeadsApi = {
  overview(): Promise<CaptureOverview>;
  detail(eventId: string): Promise<CaptureDetail>;
  saveEvent(body: Record<string, unknown>): Promise<{ id: string }>;
  cancelEvent(eventId: string): Promise<unknown>;
  resolveCheckin(input: {
    checkinId: string;
    decision: 'link' | 'create' | 'dismiss';
    leadSource?: CaptureLeadSource;
    leadId?: string;
  }): Promise<unknown>;
  markContacted(eventId: string, leads: { leadSource: CaptureLeadSource; leadId: string }[]): Promise<{ updated: number; skipped: number }>;
};

/** `fetcher` must add the signed-in user's Bearer token (the app's authenticatedFetch does). */
export function createCaptureLeadsApi(fetcher: CaptureFetch, baseUrl: string): CaptureLeadsApi {
  const url = `${baseUrl.replace(/\/$/, '')}${CAPTURE_LEADS_PATH}`;

  async function send<T>(target: string, init?: Parameters<CaptureFetch>[1]): Promise<T> {
    let response: Awaited<ReturnType<CaptureFetch>>;
    try {
      response = await fetcher(target, init);
    } catch (error) {
      // The app's fetch helper throws this when the session can't be refreshed.
      if (error instanceof Error && /sign in again/i.test(error.message)) {
        throw new CaptureLeadsError(error.message, 'signin', 401);
      }
      throw new CaptureLeadsError(FALLBACK.offline, 'retryable', null);
    }
    const body = await response.json().catch(() => null);
    if (!response.ok) throw captureErrorFrom(response.status, body);
    if (!body || typeof body !== 'object') throw new CaptureLeadsError(FALLBACK.retryable, 'retryable', response.status);
    return body as T;
  }

  const post = <T>(body: Record<string, unknown>) =>
    send<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  return {
    overview: () => send<CaptureOverview>(`${url}?action=overview`),
    detail: (eventId) => send<CaptureDetail>(`${url}?action=event&eventId=${encodeURIComponent(eventId)}`),
    saveEvent: (body) => post<{ id: string }>(body),
    cancelEvent: (eventId) => post({ action: 'cancel-event', eventId }),
    resolveCheckin: (input) => post({ action: 'resolve-checkin', ...input }),
    markContacted: async (eventId, leads) => {
      const result = await post<{ updated?: unknown; skipped?: unknown }>({ action: 'mark-contacted', eventId, leads });
      return { updated: Number(result.updated || 0), skipped: Number(result.skipped || 0) };
    },
  };
}
