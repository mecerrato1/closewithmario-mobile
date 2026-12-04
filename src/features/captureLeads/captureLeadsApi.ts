// Client for the website's Capture Leads API (/api/crm/lead-capture). The website owns all
// the rules; this only sends requests and turns failures into messages a person can act on.
import type { CaptureDetail, CaptureLeadSource, CaptureOverview, CaptureRealtorAdd } from './captureLeadsTypes';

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
  const text =
    body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error.trim()
      : '';
  if (status === 401) return new CaptureLeadsError(text || FALLBACK.signin, 'signin', status);
  if (status === 403) return new CaptureLeadsError(text || FALLBACK.not_officer, 'not_officer', status);
  if (status >= 500) return new CaptureLeadsError(text || FALLBACK.retryable, 'retryable', status);
  return new CaptureLeadsError(text || FALLBACK.rejected, 'rejected', status);
}

export type CaptureFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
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
  markContacted(
    eventId: string,
    leads: { leadSource: CaptureLeadSource; leadId: string }[]
  ): Promise<{ updated: number; skipped: number }>;
  /** Every Realtor this officer's Realtor QR added, newest first, one entry per Realtor. */
  realtorAdds(): Promise<CaptureRealtorAdd[]>;
};

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Keeps only well-formed entries, so one odd row can't break the screen. */
export function parseRealtorAdds(value: unknown): CaptureRealtorAdd[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const realtorId = text(row.realtorId);
    if (!realtorId) return [];
    const place = text(row.place).trim();
    return [
      {
        realtorId,
        name: text(row.name).trim() || 'Realtor',
        addedAt: text(row.addedAt),
        place: place || null,
        created: row.created === true,
      },
    ];
  });
}

/** Reads the overview, tolerating an older server that has no Realtor QR fields. */
export function parseOverview(body: CaptureOverview): CaptureOverview {
  const raw = body as CaptureOverview & Record<string, unknown>;
  const connectUrl = text(raw.connectUrl).trim();
  return {
    ...body,
    connectUrl: /^https?:\/\//i.test(connectUrl) ? connectUrl : undefined,
    recentRealtors: parseRealtorAdds(raw.recentRealtors),
    recentRealtorsUnavailable: raw.recentRealtorsUnavailable === true,
  };
}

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
    overview: async () => parseOverview(await send<CaptureOverview>(`${url}?action=overview`)),
    detail: (eventId) => send<CaptureDetail>(`${url}?action=event&eventId=${encodeURIComponent(eventId)}`),
    saveEvent: (body) => post<{ id: string }>(body),
    cancelEvent: (eventId) => post({ action: 'cancel-event', eventId }),
    resolveCheckin: (input) => post({ action: 'resolve-checkin', ...input }),
    markContacted: async (eventId, leads) => {
      const result = await post<{ updated?: unknown; skipped?: unknown }>({ action: 'mark-contacted', eventId, leads });
      return { updated: Number(result.updated || 0), skipped: Number(result.skipped || 0) };
    },
    realtorAdds: async () => parseRealtorAdds((await send<{ realtors?: unknown }>(`${url}?action=realtor-adds`)).realtors),
  };
}
