/**
 * Moving a lead to Nurturing must go through the website's Nurturing action:
 * the database refuses a direct status change to 'nurturing'. The action saves
 * the status, an internal "Moved to Nurturing" note with the reason, and the
 * follow-up schedule together.
 */
export type NurtureSource = 'organic' | 'meta';

export type NurtureLeadFields = {
  status: 'nurturing';
  is_tracked: false;
  tracking_reason: null;
  status_updated_at: string;
  last_touched_at: string;
};

export const NURTURE_REASON_MIN = 3;
export const NURTURE_REASON_MAX = 1000;
const FALLBACK_ERROR = 'Could not save Nurturing. Refresh the lead before trying again.';
const UNCONFIRMED_ERROR = 'Could not confirm the save. Refresh the lead before trying again.';

/** Null when the reason can be sent, otherwise what to tell the person. */
export function nurtureReasonProblem(reason: string): string | null {
  const length = reason.trim().length;
  if (length < NURTURE_REASON_MIN) return 'Enter a short reason (at least 3 characters).';
  if (length > NURTURE_REASON_MAX) return 'Keep the reason under 1,000 characters.';
  return null;
}

export function nurtureRequestBody(leadId: string, source: NurtureSource, reason: string) {
  return { action: 'nurture', leadId, source, reason: reason.trim() };
}

/** Accepts the server's answer only when it confirms this exact lead is now Nurturing. */
export function readNurtureReply(
  ok: boolean,
  body: unknown,
  leadId: string,
  source: NurtureSource
): { lead: NurtureLeadFields } | { error: string } {
  const value = (body && typeof body === 'object' ? body : {}) as Record<string, any>;
  if (!ok) {
    return { error: typeof value.error === 'string' && value.error.trim() ? value.error : FALLBACK_ERROR };
  }
  const lead = value.lead;
  if (
    value.leadId !== leadId ||
    value.leadSource !== source ||
    !lead ||
    lead.status !== 'nurturing' ||
    lead.is_tracked !== false ||
    lead.tracking_reason !== null ||
    typeof lead.status_updated_at !== 'string' ||
    typeof lead.last_touched_at !== 'string'
  ) {
    return { error: UNCONFIRMED_ERROR };
  }
  return {
    lead: {
      status: 'nurturing',
      is_tracked: false,
      tracking_reason: null,
      status_updated_at: lead.status_updated_at,
      last_touched_at: lead.last_touched_at,
    },
  };
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  json(): Promise<unknown>;
}>;

export async function saveLeadNurture(
  fetcher: Fetch,
  baseUrl: string,
  leadId: string,
  source: NurtureSource,
  reason: string
) {
  try {
    const response = await fetcher(`${baseUrl}/api/leads/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nurtureRequestBody(leadId, source, reason)),
    });
    return readNurtureReply(response.ok, await response.json().catch(() => null), leadId, source);
  } catch {
    return { error: 'Could not reach the server. Check your connection and try again.' };
  }
}
