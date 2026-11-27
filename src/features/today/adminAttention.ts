// The website's "Needs admin": Meta lead problems from the last 48 hours
// (GET /api/crm/delivery-exceptions?view=attention). The server decides what is listed.

export const ADMIN_ATTENTION_PATH = '/api/crm/delivery-exceptions?view=attention';

export type AdminAttentionKind = 'missed_response' | 'unconfirmed' | 'unassigned' | 'delivery_failed';

export type AdminAttentionItem = {
  kind: AdminAttentionKind;
  /** Null when a Meta lead never arrived, so there is nothing to open. */
  leadId: string | null;
  name: string;
  officerName: string | null;
  at: string;
  textTracked: boolean | null;
};

export type AdminAttention = { counts: Record<AdminAttentionKind, number>; items: AdminAttentionItem[] };

const SECTIONS: { kind: AdminAttentionKind; heading: string; one: string; many: string }[] = [
  { kind: 'missed_response', heading: 'First call is past due', one: 'first call past due', many: 'first calls past due' },
  { kind: 'unconfirmed', heading: 'Make sure the loan officer knows', one: 'assignment to confirm', many: 'assignments to confirm' },
  { kind: 'unassigned', heading: 'New leads with no loan officer', one: 'unassigned lead', many: 'unassigned leads' },
  { kind: 'delivery_failed', heading: 'Meta lead deliveries that failed', one: 'failed delivery', many: 'failed deliveries' },
];

/** Null for anything else, including an older server's answer, so it never reads as "nothing to do". */
export function parseAdminAttention(body: unknown): AdminAttention | null {
  const value = body as Partial<AdminAttention> | null;
  if (!value || !Array.isArray(value.items) || !value.counts) return null;
  if (!SECTIONS.every(({ kind }) => typeof value.counts?.[kind] === 'number')) return null;
  return { counts: value.counts, items: value.items };
}

export function attentionSections(data: AdminAttention) {
  return SECTIONS.filter(({ kind }) => data.counts[kind] > 0).map((section) => {
    const count = data.counts[section.kind];
    const items = data.items.filter((item) => item.kind === section.kind);
    return {
      kind: section.kind,
      heading: count > items.length ? `${section.heading} · newest ${items.length} of ${count}` : section.heading,
      summary: `${count} ${count === 1 ? section.one : section.many}`,
      items,
    };
  });
}

export type AdminAttentionState = { data: AdminAttention | null; loading: boolean; failed: boolean };

/** The line under the card's title. */
export function attentionSummary({ data, loading, failed }: AdminAttentionState): string {
  const waiting = data ? attentionSections(data).map((section) => section.summary).join(' · ') : '';
  if (failed) {
    return data
      ? `Could not be refreshed, so this may be out of date.${waiting ? ` ${waiting}` : ''}`
      : 'Could not be checked.';
  }
  if (waiting) return waiting;
  if (data) return 'No urgent Meta lead items in the last 48 hours.';
  return loading ? 'Checking administrator items…' : 'Not checked yet.';
}

export function attentionDetail(item: AdminAttentionItem): string {
  const when = Number.isFinite(Date.parse(item.at))
    ? new Date(item.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;
  const text = item.kind === 'unconfirmed'
    ? item.textTracked ? 'Text not confirmed delivered' : 'No tracked text'
    : null;
  return [item.officerName ? `→ ${item.officerName}` : null, text, when].filter(Boolean).join(' · ');
}
